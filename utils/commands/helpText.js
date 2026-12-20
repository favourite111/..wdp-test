'use strict';

/**
 * Plain, simple command-list text for .help. (.menu keeps its original
 * fancy styles and does not use this.)
 *
 * The bot has 300+ commands, so a full ".name - description" list grouped
 * by category is split into several short messages (default max ~3500
 * characters each) instead of one huge fancy card. That keeps every
 * message well inside WhatsApp limits and readable on any phone.
 */

function uniqueCommands(commands) {
  const seen = new Set();
  const out = [];
  if (!commands) return out;
  const entries = commands instanceof Map ? commands.entries() : Object.entries(commands);
  for (const [key, cmd] of entries) {
    if (!cmd || !cmd.name) continue;
    // Map holds aliases too; only the canonical name entry counts once.
    if (commands instanceof Map && key !== cmd.name) continue;
    const id = String(cmd.name).toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(cmd);
  }
  return out;
}

function plainDescription(cmd) {
  const raw = String(cmd?.description || '').trim();
  if (raw) return raw.replace(/\s+/g, ' ');
  const name = String(cmd?.name || 'command').replace(/[-_]+/g, ' ');
  return `Use the ${name} command`;
}

function groupByCategory(commands) {
  const groups = new Map();
  for (const cmd of uniqueCommands(commands)) {
    const category = String(cmd.category || 'other').toLowerCase();
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(cmd);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }
  return new Map([...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

function categoryTitle(category) {
  const text = String(category || 'other').replace(/[-_]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : 'Other';
}

/**
 * Build the plain command list as an array of message-sized chunks.
 * options: { prefix, category, maxLength }
 */
function buildCommandListChunks(commands, options = {}) {
  const prefix = typeof options.prefix === 'string' && options.prefix ? options.prefix : '.';
  const maxLength = Number.isFinite(options.maxLength) && options.maxLength > 200
    ? options.maxLength
    : 3500;
  const wanted = options.category ? String(options.category).toLowerCase() : null;

  const groups = groupByCategory(commands);
  const total = uniqueCommands(commands).length;

  const lines = [];
  if (wanted) {
    lines.push(`${categoryTitle(wanted)} commands`);
  } else {
    lines.push(`Commands (${total})`);
  }
  lines.push(`Use ${prefix}help <command> to see how to use a command.`);
  if (!wanted) lines.push(`Use ${prefix}help <category> to see one category only.`);
  lines.push('');

  let shown = 0;
  for (const [category, list] of groups) {
    if (wanted && category !== wanted) continue;
    lines.push(`${categoryTitle(category)}:`);
    for (const cmd of list) {
      lines.push(`${prefix}${cmd.name} - ${plainDescription(cmd)}`);
      shown++;
    }
    lines.push('');
  }

  if (shown === 0) {
    return [wanted
      ? `No commands found in category: ${wanted}\nUse ${prefix}menu to see all commands.`
      : 'No commands are loaded right now.'];
  }

  // Pack lines into chunks without splitting a line.
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length > maxLength && current) {
      chunks.push(current.trimEnd());
      current = line;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current.trimEnd());
  return chunks;
}

function listCategories(commands) {
  return [...groupByCategory(commands).keys()];
}


// --- one-command help ------------------------------------------------------
// Simple ".help <command>" how-to-use stays plain even though command
// replies are delivered exactly as produced. cleanHelpText only tidies
// help *metadata* (name/description/usage): it drops box borders,
// decorative brackets and emojis, folds fancy-font glyphs that NFKC
// maps back to ASCII, and removes WhatsApp markdown markers at word
// boundaries. Arrows and other meaningful symbols are kept. It is
// never applied to a command reply.
function cleanHelpText(value) {
  if (typeof value !== 'string') return value;
  let text = '';
  for (const ch of value) {
    if (ch.codePointAt(0) > 0x7f) {
      const decomposed = ch.normalize('NFKC');
      if (/^[A-Za-z0-9]+$/.test(decomposed)) {
        text += decomposed;
        continue;
      }
    }
    text += ch;
  }
  return text
    .replace(/[\u2500-\u259F]/g, '')
    .replace(/[\u300E\u300F\u3010\u3011\u3016\u3017\u3014\u3015\u2770\u2771\u27E6\u27E7]/g, '')
    .replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}\uFE0E\uFE0F\u20E3]/gu, (ch) =>
      ['\u2713', '\u2714'].includes(ch) ? ch : '')
    .replace(/(?<![\w*])\*\*(?=\S)([^*\n]*?\S)\*\*(?![\w*])/g, '$1')
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1')
    .replace(/(?<![\w])_(?=\S)([^_\n]*?\S)_(?![\w])/g, '$1')
    .replace(/(?<![\w~])~(?=\S)([^~\n]*?\S)~(?![\w~])/g, '$1')
    .replace(/^[\s|•·➥➜>-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXAMPLE_VALUES = {
  city: 'Nairobi',
  town: 'Nairobi',
  country: 'Kenya',
  user: '@user',
  username: '@user',
  mention: '@user',
  number: '254700000000',
  phone: '254700000000',
  phonenumber: '254700000000',
  msisdn: '254700000000',
  text: 'hello',
  message: 'hello',
  query: 'hello',
  search: 'hello',
  caption: 'hello',
  name: 'John',
  lang: 'en',
  language: 'en',
  url: 'https://example.com',
  link: 'https://example.com',
  amount: '100',
  price: '100',
  count: '5',
  num: '5',
  quantity: '5',
  id: '12345',
};

const ARG_PHRASES = {
  city: 'a city name',
  town: 'a town name',
  country: 'a country name',
  user: 'a user',
  username: 'a username',
  mention: 'a user',
  number: 'a phone number',
  phone: 'a phone number',
  phonenumber: 'a phone number',
  text: 'some text',
  message: 'a message',
  query: 'a search term',
  search: 'a search term',
  caption: 'a caption',
  name: 'a name',
  lang: 'a language code',
  language: 'a language code',
  url: 'a link',
  link: 'a link',
  amount: 'an amount',
};

function cleanPrefix(prefix) {
  return typeof prefix === 'string' && prefix.trim() ? prefix.trim() : '.';
}

function cleanCommandName(value) {
  if (typeof value !== 'string') return '';
  return cleanHelpText(value).trim().replace(/^[^\w]+/, '').split(/\s+/)[0] || '';
}

// Split a usage form into tokens, keeping <...>, [...] and (...) together.
function tokenizeUsage(form) {
  return form.match(/<[^>]+>|\[[^\]]+\]|\([^)]*\)|\S+/g) || [];
}

function isArgToken(token) {
  return (
    /^<.+>$/.test(token) ||
    /^\[.+\]$/.test(token) ||
    /^\{.+\}$/.test(token) ||
    /^@[\w]+$/.test(token)
  );
}

function argNameOf(token) {
  return token
    .replace(/^[@<[{]+/, '')
    .replace(/[>\]}]+$/, '')
    .replace(/\.{3}$/, '')
    .split(/[|/]/)[0]
    .trim()
    .toLowerCase();
}

function exampleValueFor(token) {
  const inner = token.replace(/^[@<[{]+/, '').replace(/[>\]}]+$/, '').trim();
  // Alternatives like [24h|7d|30d] or <on|off>: use the first option.
  if (/[|/]/.test(inner) && !inner.includes(' ')) {
    return inner.split(/[|/]/)[0];
  }
  const name = argNameOf(token);
  if (EXAMPLE_VALUES[name]) return EXAMPLE_VALUES[name];
  const firstPart = name.split(/[-_ ]/)[0];
  if (EXAMPLE_VALUES[firstPart]) return EXAMPLE_VALUES[firstPart];
  if (token.startsWith('@')) return '@user';
  return name || 'value';
}

/**
 * Parse command.usage into display forms using the given prefix.
 * Handles usage with or without a leading dot/prefix, and multi-form
 * usage separated by " | ". Returns [{ display, tokens, args }].
 */
function parseUsageForms(command, prefix) {
  const name = cleanCommandName(command && command.name);
  const usage = command && typeof command.usage === 'string' ? command.usage : '';
  const forms = usage
    .split(/\s+\|\s+/)
    .map((form) => cleanHelpText(form).trim())
    .filter(Boolean);

  if (!forms.length) {
    if (!name) return [];
    return [{ display: prefix + name, tokens: [prefix + name], args: [] }];
  }

  return forms.map((form) => {
    const tokens = tokenizeUsage(form);
    const head = cleanCommandName(tokens[0]) || name;
    const rest = tokens.slice(1);
    const displayTokens = [prefix + head, ...rest];
    return {
      display: displayTokens.join(' '),
      tokens: displayTokens,
      args: rest.filter(isArgToken),
    };
  });
}

function exampleForForm(form) {
  const parts = [];
  for (const token of form.tokens) {
    if (/^\(.*\)$/.test(token)) continue; // "(reply to a message)" etc.
    if (isArgToken(token)) {
      parts.push(exampleValueFor(token));
    } else if (/^[\w.-]+(\/[\w.-]+)+$/.test(token) && parts.length) {
      parts.push(token.split('/')[0]); // bare alternatives: on/off -> on
    } else {
      parts.push(token);
    }
  }
  return parts.join(' ');
}

function fallbackDescription(name) {
  const words = name
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  if (!words) return 'Bot command';
  return words.charAt(0).toUpperCase() + words.slice(1) + ' command';
}

/**
 * Plain one-command help, e.g.:
 *   .weather <city> - Get weather for a city
 *   Example: .weather Nairobi
 *   Aliases: .w, .clima
 * The long name is the main name; the short form is listed as an
 * alias (both work when typed).
 * The example line appears only when the usage takes arguments, and the
 * aliases line only when there are aliases besides the name itself.
 */
function formatCommandHelp(command, prefix = '.') {
  try {
    if (!command || typeof command !== 'object') return '';
    const pfx = cleanPrefix(prefix);
    const name = cleanCommandName(command.name);
    const forms = parseUsageForms(command, pfx);
    if (!forms.length) return '';

    let description = '';
    if (typeof command.description === 'string') {
      description = cleanHelpText(command.description)
        .replace(/\s*\n\s*/g, ' ')
        .trim()
        .replace(/\.$/, '');
    }
    if (!description) description = fallbackDescription(name);

    const lines = [forms[0].display + ' - ' + description];

    const formWithArgs = forms.find((form) => form.args.length > 0);
    if (formWithArgs) lines.push('Example: ' + exampleForForm(formWithArgs));

    const rawAliases = Array.isArray(command.aliases)
      ? command.aliases
      : typeof command.aliases === 'string'
        ? [command.aliases]
        : [];
    const seen = new Set([name.toLowerCase()]);
    const aliases = [];
    for (const raw of rawAliases) {
      const alias = cleanCommandName(raw);
      if (!alias || seen.has(alias.toLowerCase())) continue;
      seen.add(alias.toLowerCase());
      aliases.push(pfx + alias);
    }
    if (aliases.length) lines.push('Aliases: ' + aliases.join(', '));

    return lines.join('\n');
  } catch (_) {
    return '';
  }
}

/**
 * Plain usage error, e.g. "Please give a city name. Example: .weather Nairobi".
 * `what` is an optional phrase like "a city name"; when omitted it is
 * derived from the command's first argument.
 */
function simpleUsageError(command, prefix = '.', what) {
  try {
    if (!command || typeof command !== 'object') return 'Please try again.';
    const pfx = cleanPrefix(prefix);
    const forms = parseUsageForms(command, pfx);
    if (!forms.length) return 'Please try again.';

    const formWithArgs = forms.find((form) => form.args.length > 0);
    if (!formWithArgs) return 'Usage: ' + forms[0].display;

    let phrase = typeof what === 'string' ? what.trim().replace(/\.$/, '') : '';
    if (!phrase) {
      const arg = argNameOf(formWithArgs.args[0]);
      phrase =
        ARG_PHRASES[arg] ||
        ARG_PHRASES[arg.split(/[-_ ]/)[0]] ||
        (/^[aeiou]/i.test(arg) ? 'an ' : 'a ') + (arg || 'value');
    }
    return 'Please give ' + phrase + '. Example: ' + exampleForForm(formWithArgs);
  } catch (_) {
    return 'Please try again.';
  }
}

module.exports = {
  uniqueCommands,
  plainDescription,
  groupByCategory,
  buildCommandListChunks,
  listCategories,
  cleanHelpText,
  formatCommandHelp,
  simpleUsageError,
};
