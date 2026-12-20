/**
 * Command Loader - Separate module to avoid circular dependencies
 *
 * Hot-reload capable.  `loadCommands()` builds a Map<name|alias, command>.
 * `watchCommands(callback)` watches the commands/ tree and re-loads fresh
 * copies of any changed .js file, then hands the rebuilt Map to the callback
 * so the bot picks up edits WITHOUT restarting the server.
 *
 * - No extra dependency: uses Node's built-in fs.watch (recursive).
 *   (Node >= 20 supports recursive watching on Linux/macOS; the repo's
 *   `engines` already require Node >= 20.)
 * - Command files contain ONLY command code (requires, helpers and a
 *   `const commands = [ ... ]` array) — no `module.exports` line and no
 *   byName boilerplate. This loader compiles each file in memory with
 *   the export appended internally, attaches `.byName`, and caches the
 *   resulting array so every consumer shares the same instances.
 *   Already-exporting files (e.g. obfuscated build output, where the
 *   obfuscator appends the export before renaming variables) are used
 *   as-is. Direct consumers use loadCategoryCommands('owner').byName.x
 *   instead of requiring a category file.
 * - On change we clear the category cache for the entire commands
 *   subtree, so the edited file is re-read from disk.
 * - Events are debounced (filesystem watchers often fire bursts).
 * - Safe while a command is mid-execution: the live Map is mutated in-place
 *   (same instance) so in-flight handlers keep working; the next call just
 *   resolves to the new version.
 *
 * ── Load-result contract (for handler.js and other consumers) ─────────────
 * The Map returned by loadCommands()/reloadCommands() carries three
 * non-enumerable properties:
 *
 *   map.loadErrors    Array<{ file, message }> — one entry per file (or
 *                     category folder, or the commands root itself) that
 *                     failed to load. EMPTY means the load was complete.
 *                     A non-empty array means the Map is PARTIAL: callers
 *                     must not swap it in over a previously good command
 *                     set, or the failed files' commands will vanish until
 *                     the next successful reload.
 *   map.commandCount  Number of real command names in the Map.
 *   map.aliasCount    Number of alias keys in the Map.
 *
 * commandCount/aliasCount are accessor properties: they are RECOMPUTED from
 * the Map's current entries on every read, so a consumer that copies entries
 * into a long-lived Map (commands.clear(); for (...) commands.set(...))
 * still sees honest counts afterwards without copying the counts across.
 * They also accept assignment (writable) for consumers that prefer to set
 * them explicitly from a fresh load; the assigned value is ignored because
 * the next read recomputes from the actual entries, which is always at
 * least as accurate. Both are configurable, so they can be redefined.
 *
 * watchCommands() enforces the contract itself: its callback is invoked
 * ONLY when a reload completes with zero load errors. On a partial load it
 * logs the failures and keeps the previous command set live. A consumer may
 * still defensively check `fresh.loadErrors?.length` in the callback; with
 * this loader that check will simply never trigger.
 */

const fs = require('fs');
const path = require('path');
const Module = require('module');

// This file lives in utils/commands/, so the bot's commands/ dir is two levels up.
const COMMANDS_PATH = path.join(__dirname, '..', '..', 'commands');

// Only consider these roots; skip our own transient/temp files if any.
const SCRIPT_EXT = '.js';

// ── Helpers ────────────────────────────────────────────────────────────────

// Normalise the optional path override accepted by the public functions.
// Default behaviour (no argument) is exactly the historical one: the bot's
// own commands/ directory. The override exists so tests (and tooling) can
// load a fixture tree without touching the real commands.
function resolveCommandsPath(commandsPath) {
  return commandsPath ? path.resolve(String(commandsPath)) : COMMANDS_PATH;
}

// List of category folders currently present (each holds commands).
function listCategories(commandsPath) {
  const root = resolveCommandsPath(commandsPath);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root);
}

// Loaded category arrays, keyed by resolved file path. The mtime/size
// stamp lets an edited file reload while unchanged files keep returning
// the SAME instances (antidelete/tictactoe state identity).
const categoryCache = new Map(); // file -> { mtimeMs, size, exported }
const categoryLoading = new Set(); // re-entrancy / cycle guard

// Clear the category cache (+ require cache) for the commands subtree.
function clearCommandCache(commandsPath) {
  aliasScanCache = null;
  const root = resolveCommandsPath(commandsPath);
  // require.cache keys are realpaths; match both spellings so a symlinked
  // commands dir (e.g. /tmp on some platforms) still clears correctly.
  const prefixes = new Set([root]);
  try { prefixes.add(fs.realpathSync(root)); } catch (_) { /* root may not exist */ }
  for (const file of [...categoryCache.keys()]) {
    for (const prefix of prefixes) {
      if (file.startsWith(prefix + path.sep)) { categoryCache.delete(file); break; }
    }
  }
  for (const id of Object.keys(require.cache)) {
    if (!id.endsWith(SCRIPT_EXT)) continue;
    for (const prefix of prefixes) {
      if (id.startsWith(prefix + path.sep)) {
        delete require.cache[id];
        break;
      }
    }
  }
}

// Attach loadErrors + live counts to a command Map (see contract above).
function annotateCommandMap(commands, loadErrors) {
  const countEntries = () => {
    let commandCount = 0, aliasCount = 0;
    for (const [key, cmd] of commands) {
      if (cmd && key === cmd.name) commandCount++; else aliasCount++;
    }
    return { commandCount, aliasCount };
  };

  Object.defineProperties(commands, {
    loadErrors: {
      value: loadErrors,
      enumerable: false,
      writable: true,
      configurable: true,
    },
    commandCount: {
      enumerable: false,
      configurable: true,
      get: () => countEntries().commandCount,
      // Writable so consumers may assign from a fresh load without throwing
      // (strict mode included); reads always recompute from live entries.
      set: () => {},
    },
    aliasCount: {
      enumerable: false,
      configurable: true,
      get: () => countEntries().aliasCount,
      set: () => {},
    },
  });

  return commands;
}



// ── Name/alias resolution without an alias table ────────────────────────
// Aliases live ONLY in each command object's own `aliases: [...]` array
// in its category file. To resolve an alias (e.g. a legacy stored long
// name) back to the long main name without executing every category
// file (heavy requires, timers), scan the category files' literal
// `name: 'x', aliases: [...]` pairs. Cached; re-scanned when a category
// file's mtime changes (checked at most every few seconds).
let aliasScanCache = null; // { stamp, checkedAt, map: Map<name|alias, mainName> }

function isHotReloadEnabled(env = process.env) {
  const explicit = String(env.JUNE_HOT_RELOAD || '').trim().toLowerCase();
  if (/^(1|true|yes|on)$/.test(explicit)) return true;
  if (/^(0|false|no|off)$/.test(explicit)) return false;
  // Re-requiring whole category files leaks old module instances, timers
  // and native-library state. That is useful while developing, but on a
  // 512MB Heroku/Render instance it can be the difference between running
  // and an R14/OOM restart, so production defaults to no watcher.
  return !(
    String(env.NODE_ENV || '').toLowerCase() === 'production' ||
    env.DYNO ||
    env.RENDER ||
    env.RENDER_SERVICE_ID ||
    env.P_SERVER_UUID
  );
}

function scanCommandNames(commandsPath) {
  const root = resolveCommandsPath(commandsPath);
  const now = Date.now();
  if (aliasScanCache && aliasScanCache.root === root) {
    // With hot-reload disabled (production/Heroku/Render) command files
    // cannot change under a running process, so never re-stat/re-read
    // the 22 category files just to rebuild the same alias map.
    if (root === COMMANDS_PATH && !isHotReloadEnabled()) return aliasScanCache.map;
    if (now - aliasScanCache.checkedAt < 5000) return aliasScanCache.map;
  }
  let stamp = '';
  const files = [];
  try {
    for (const category of fs.readdirSync(root).sort()) {
      const dir = path.join(root, category);
      let entries = [];
      try { entries = fs.readdirSync(dir).filter((f) => f.endsWith(SCRIPT_EXT)); } catch (_) { continue; }
      for (const file of entries) {
        const full = path.join(dir, file);
        try { stamp += `${full}:${fs.statSync(full).mtimeMs};`; files.push(full); } catch (_) { /* vanished */ }
      }
    }
  } catch (_) { /* commands dir missing: empty map */ }
  if (aliasScanCache && aliasScanCache.root === root && aliasScanCache.stamp === stamp) {
    aliasScanCache.checkedAt = now;
    return aliasScanCache.map;
  }
  const map = new Map();
  const pairRe = /name:\s*'([a-z0-9][a-z0-9-]*)',\s*\n\s*aliases:\s*\[([^\]]*)\]/g;
  for (const full of files) {
    let src = '';
    try { src = fs.readFileSync(full, 'utf8'); } catch (_) { continue; }
    for (const match of src.matchAll(pairRe)) {
      const [, name, aliasList] = match;
      if (!map.has(name)) map.set(name, name);
      for (const a of aliasList.matchAll(/'([^']+)'/g)) {
        const alias = a[1].toLowerCase();
        if (!map.has(alias)) map.set(alias, name);
      }
    }
  }
  aliasScanCache = { root, stamp, checkedAt: now, map };
  return map;
}

// Resolve any typed/stored form (long main name or any alias, e.g. the
// short easy-typing form) to the command's long main name. Unknown names
// pass through normalised, so callers can store/compare them as-is.
function resolveCommandName(name, commandsPath) {
  const key = String(name || '').trim().toLowerCase().replace(/^[.!#]+/, '');
  if (!key) return '';
  try {
    return scanCommandNames(commandsPath).get(key) || key;
  } catch (_) {
    return key;
  }
}

// ── Simple help metadata ────────────────────────────────────────────────
// Every command must be explainable in plain words: a short description
// and a usage line showing how to use it (".weather <city>"). Command
// files should declare both; this is the safety net for any that do not,
// and it normalises fancy/long metadata into the plain style.
let cleanHelpText = null;
try {
  ({ cleanHelpText } = require('./helpText'));
} catch (_) {
  cleanHelpText = null;
}

function plainMetaText(value) {
  let text = String(value ?? '');
  if (typeof cleanHelpText === 'function') {
    try { text = cleanHelpText(text); } catch (_) { /* keep raw */ }
  }
  return text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/[*`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHelpMetadata(command) {
  if (!command || !command.name) return command;
  const name = String(command.name).trim();

  let description = plainMetaText(command.description);
  if (!description) {
    description = `Use the ${name.replace(/[-_]+/g, ' ')} command`;
  }
  if (description.length > 100) description = `${description.slice(0, 97).trimEnd()}...`;
  command.description = description;

  let usage = plainMetaText(command.usage).replace(/^\.+/, '');
  if (!usage) {
    usage = name;
  } else if (!new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(usage)) {
    usage = `${name} ${usage}`;
  }
  command.usage = `.${usage}`;

  if (!Array.isArray(command.aliases)) {
    command.aliases = command.aliases ? [String(command.aliases)] : [];
  } else {
    command.aliases = command.aliases.map((a) => String(a).trim()).filter(Boolean);
  }
  return command;
}


// ── Category file loading (no module.exports in command files) ─────────
// A category file is pure command code ending in `const commands = [...]`.
// We compile it in memory with the export appended internally; the file
// on disk never carries an export line. The appended line is guarded:
// if the file already exported something (obfuscated build output, where
// the obfuscator appends `module.exports = commands` BEFORE renaming
// variables, or a plain already-exporting fixture), that export wins and
// the guard is a no-op — including when `commands` was renamed away.
const EXPORT_SNIPPET =
  '\n;if (typeof commands !== "undefined" && ' +
  '(!module.exports || (typeof module.exports === "object" && ' +
  '!Array.isArray(module.exports) && Object.keys(module.exports).length === 0))) ' +
  'module.exports = commands;\n';

// Attach .byName (long name, short alias, every other alias -> same
// command instance). Done here so category files need no boilerplate.
// A `commands.helpers` property set by the file itself is preserved.
function attachByName(exported) {
  if (!Array.isArray(exported)) return exported;
  const byName = {};
  for (const command of exported) {
    if (!command || !command.name) continue;
    for (const key of [command.name, ...(command.aliases || [])]) {
      if (key && !(key in byName)) byName[key] = command;
    }
  }
  exported.byName = byName;
  return exported;
}

// Compile one command file and return its exported value (usually the
// commands array, with .byName attached). Cached by path + mtime/size:
// repeated calls return the SAME instances until the file changes or
// clearCommandCache()/reloadCommands() runs. Throws on load failure
// (callers collect it into loadErrors); failures are not cached.
function loadCategoryFile(fullPath) {
  const file = path.resolve(String(fullPath));
  const stat = fs.statSync(file);
  const cached = categoryCache.get(file);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.exported;
  }
  if (categoryLoading.has(file)) {
    throw new Error(`Circular command category load: ${file}`);
  }
  const source = fs.readFileSync(file, 'utf8');
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = Module._nodeModulePaths(path.dirname(file));
  categoryLoading.add(file);
  try {
    mod._compile(source + EXPORT_SNIPPET, file);
  } finally {
    categoryLoading.delete(file);
  }
  const exported = attachByName(mod.exports);
  categoryCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, exported });
  return exported;
}

// Load one category's commands array (with .byName) for direct
// consumers that need a command's helper functions/state, e.g.
//   loadCategoryCommands('owner').byName.antidelete
// Accepts a category name ('owner', 'app-state'), a path relative to
// the commands root ('owner/owner.js'), or an absolute file path.
// Re-entrant: a category file may call this for another category while
// it is itself loading; the other category loads fully and is cached,
// so loadCommands() later reuses the same instances.
function loadCategoryCommands(categoryOrFile, commandsPath) {
  const root = resolveCommandsPath(commandsPath);
  const wanted = String(categoryOrFile || '');
  let file = null;
  if (path.isAbsolute(wanted)) {
    file = wanted;
  } else if (wanted.endsWith(SCRIPT_EXT) || wanted.includes('/') || wanted.includes(path.sep)) {
    file = path.join(root, wanted);
  } else {
    let category = wanted;
    try {
      const match = fs.readdirSync(root).find(
        (entry) => entry.toLowerCase() === wanted.toLowerCase()
      );
      if (match) category = match;
    } catch (_) { /* root missing: fall through to the join below */ }
    const dir = path.join(root, category);
    const preferred = path.join(dir, `${category.toLowerCase()}${SCRIPT_EXT}`);
    if (fs.existsSync(preferred)) {
      file = preferred;
    } else {
      const jsFiles = fs.readdirSync(dir).filter((f) => f.endsWith(SCRIPT_EXT)).sort();
      if (!jsFiles.length) throw new Error(`No command file in category "${wanted}"`);
      file = path.join(dir, jsFiles[0]);
    }
  }
  return loadCategoryFile(file);
}

// Load all commands from disk (category files compiled by loadCategoryFile).
//
// @param {string} [commandsPath]  optional commands root (tests/tooling);
//                                 defaults to the bot's commands/ directory.
// @returns {Map} name|alias -> command, annotated per the contract above.
//                Per-file failures do not throw; they are collected into
//                map.loadErrors and the returned Map may be partial.
function loadCommands(commandsPath) {
  const commands = new Map();
  const loadErrors = [];
  const root = resolveCommandsPath(commandsPath);

  if (!fs.existsSync(root)) {
    console.log('Commands directory not found');
    loadErrors.push({ file: root, message: 'Commands directory not found' });
    return annotateCommandMap(commands, loadErrors);
  }

  let categories;
  try {
    categories = fs.readdirSync(root);
  } catch (error) {
    console.error('Error reading commands directory:', error.message);
    loadErrors.push({ file: root, message: error.message });
    return annotateCommandMap(commands, loadErrors);
  }

  categories.forEach(category => {
    const categoryPath = path.join(root, category);
    let stat;
    try {
      stat = fs.statSync(categoryPath);
    } catch (error) {
      // May have been deleted mid-scan. Record it: treating the load as
      // partial keeps the previous command set live instead of swapping in
      // a Map that is missing this whole category.
      loadErrors.push({ file: category, message: error.message });
      return;
    }
    if (stat.isDirectory()) {
      let files = [];
      try {
        files = fs.readdirSync(categoryPath).filter(f => f.endsWith(SCRIPT_EXT));
      } catch (error) {
        loadErrors.push({ file: category, message: error.message });
        return;
      }

      files.forEach(file => {
        const fullPath = path.join(categoryPath, file);
        try {
          const exported = loadCategoryFile(fullPath);
          const cmds = Array.isArray(exported) ? exported : [exported];
          cmds.forEach(command => {
            if (command && command.name) {
              // The containing folder is the single source of truth for the
              // category. Trusting a hand-written `category:` field let files
              // drift into the wrong menu section (e.g. general/antibug.js
              // declaring `owner`), and a *missing* field produced the
              // "UNDEFINED-CMD" section in .menu.
              command.category = category;
              // Names and aliases are final in the command objects
              // themselves (long main name, short form in aliases);
              // there is no separate alias table to apply.
              normalizeHelpMetadata(command);

              // Registration is last-write-wins, so a duplicate name silently
              // replaces an earlier command. Surface it instead of hiding it.
              const prior = commands.get(command.name);
              if (prior && prior.name === command.name) {
                console.warn(
                  `[ COMMANDS ] Duplicate name "${command.name}": ` +
                  `${category}/${file} overrides ${prior.__source || 'earlier command'}`
                );
              }
              command.__source = `${category}/${file}`;
              commands.set(command.name, command);

              if (command.aliases) {
                command.aliases.forEach(alias => {
                  const clash = commands.get(alias);
                  // A command listing its own name in `aliases` is harmless
                  // (it just re-points the same key at the same object).
                  if (clash === command) return;
                  if (clash && clash.name === alias) {
                    console.warn(
                      `[ COMMANDS ] Alias "${alias}" of ${category}/${file} ` +
                      `shadows the real command "${alias}" (${clash.__source}) — alias skipped`
                    );
                    return; // never let an alias bury a first-class command
                  }
                  if (clash) {
                    console.warn(
                      `[ COMMANDS ] Duplicate alias "${alias}" of ${category}/${file} ` +
                      `already belongs to ${clash.__source || clash.name} — alias skipped`
                    );
                    return; // preserve the first command mapped to this alias
                  }
                  commands.set(alias, command);
                });
              }
            }
          });
        } catch (error) {
          console.error(`Error loading command ${file}:`, error.message);
          loadErrors.push({ file: `${category}/${file}`, message: error.message });
        }
      });
    }
  });

  return annotateCommandMap(commands, loadErrors);
}

// Rebuild the command map from disk, clearing the cache first so edits are
// picked up. Returns the fresh Map (check map.loadErrors before swapping).
function reloadCommands(commandsPath) {
  clearCommandCache(commandsPath);
  return loadCommands(commandsPath);
}

// ── Watcher ────────────────────────────────────────────────────────────────

/**
 * Watch the commands/ tree for changes and hot-reload.
 *
 * The callback is invoked ONLY on a complete reload (zero load errors).
 * A partial reload (e.g. a file saved mid-edit with a syntax error) is
 * logged and discarded, so the previously loaded command set stays live.
 *
 * @param {(freshCommands: Map) => void} callback  called with the rebuilt Map
 *        whenever a .js command file changes (debounced) and the rebuild
 *        loaded every file successfully.
 * @param {object} [opts]
 * @param {number} [opts.debounceMs=250]           ms to wait after the last event
 * @param {string} [opts.commandsPath]             commands root to watch/load
 *                                                 (tests/tooling; defaults to
 *                                                 the bot's commands/ dir)
 * @returns {{ close: () => void }}  a handle to stop watching.
 */
function watchCommands(callback, opts = {}) {
  if (opts.enabled !== true && !isHotReloadEnabled()) {
    return { close() {}, disabled: true };
  }
  const debounceMs = typeof opts.debounceMs === 'number' ? opts.debounceMs : 250;
  const root = resolveCommandsPath(opts.commandsPath);
  let timer = null;
  let watcher = null;

  const reload = (changedFile) => {
    try {
      const fresh = reloadCommands(root);
      if (fresh.loadErrors && fresh.loadErrors.length > 0) {
        console.error(
          `[ COMMANDS ] Hot-reload discarded: ${fresh.loadErrors.length} file(s) failed to load ` +
          `(${fresh.loadErrors.map(e => e.file).join(', ')}); keeping the previous command set ` +
          `(changed: ${changedFile})`
        );
        return; // never swap in a partial/empty command set
      }
      if (typeof callback === 'function') callback(fresh);
      console.log(
        `[ COMMANDS ] Hot-reloaded ${fresh.commandCount} command${fresh.commandCount === 1 ? '' : 's'}` +
        `${fresh.aliasCount ? ` (+${fresh.aliasCount} aliases)` : ''} ` +
        `(changed: ${changedFile})`
      );
    } catch (error) {
      console.error('[ COMMANDS ] Hot-reload failed:', error.message);
      // Keep the previous command set intact on failure.
    }
  };

  const scheduleReload = (changedFile) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => reload(changedFile), debounceMs);
  };

  try {
    // fs.watch with recursive:true works on Node >= 20 for Linux/macOS.
    watcher = fs.watch(root, { recursive: true }, (eventType, filename) => {
      if (!filename) return;
      const name = String(filename);
      // Only react to .js files under the commands tree.
      if (!name.endsWith(SCRIPT_EXT)) return;
      // Skip our own reference/backup files if users keep them in commands/.
      const lower = name.toLowerCase();
      if (lower.includes('.obfuscated.') || lower.includes('.backup')) return;
      scheduleReload(name);
    });
  } catch (err) {
    // Fallback: recursive watch not supported (e.g. older Node/plattform).
    // Watch the top-level categories individually.
    console.warn('[ COMMANDS ] Recursive watch unavailable, falling back to per-folder watch:', err.message);
    const watchers = [];
    for (const category of listCategories(root)) {
      const dirPath = path.join(root, category);
      try {
        const w = fs.watch(dirPath, (eventType, filename) => {
          const name = String(filename || '');
          if (name.endsWith(SCRIPT_EXT)) scheduleReload(`${category}/${name}`);
        });
        watchers.push(w);
      } catch (_) { /* ignore unreadable folders */ }
    }
    return {
      close() {
        if (timer) clearTimeout(timer);
        for (const w of watchers) try { w.close(); } catch (_) {}
      },
    };
  }

  watcher.on('error', (err) => {
    console.error('[ COMMANDS ] Watcher error:', err.message);
  });

  return {
    close() {
      if (timer) clearTimeout(timer);
      if (watcher) try { watcher.close(); } catch (_) {}
    },
  };
}

module.exports = { loadCommands, loadCategoryCommands, loadCategoryFile, watchCommands, reloadCommands, clearCommandCache, normalizeHelpMetadata, scanCommandNames, resolveCommandName, isHotReloadEnabled, COMMANDS_PATH };
