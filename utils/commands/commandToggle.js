/**
 * Command Toggle — runtime command disable/enable.
 *
 * Backed by SQLite bot_settings via database.js (key: 'disabledCommands',
 * stored as a JSON array of canonical command names) so the list
 * survives restarts and reconnects.
 *
 * Stored names are the LONG main names; short aliases (and
 * any other alias) stored by older versions are resolved on read
 * through the aliases written in the command objects themselves
 * (see commandLoader.resolveCommandName — there is no alias table),
 * so a command disabled as "abw" stays disabled as "antibadword",
 * and .disable/.enable accept either form.
 *
 * Enforcement lives in handler.js: the dispatch gate asks isDisabled() and
 * refuses non-owner/non-sudo callers. Owner and sudo can always run
 * everything (including .enable), so a disabled command can never lock
 * the bot's owner out of the bot.
 */
const db = require('../../database');
// Lazy require: category files require this module while the loader is
// loading them, so requiring the loader at top level could cycle.
const resolveName = (name) => {
  try { return require('./commandLoader').resolveCommandName(name); }
  catch (_) { return String(name || '').trim().toLowerCase().replace(/^[.!#]+/, ''); }
};

const KEY = 'disabledCommands';

// Commands that can never be disabled — turning these off would leave no
// way to manage the feature from chat itself. Main names are the short
// disable/enable; the short aliases (dis/ena) resolve to them.
const PROTECTED = ['disable', 'enable'];

const readList = () => {
  try {
    const v = db.getBotSetting(KEY);
    // Resolve on read: legacy stored short aliases map to the long
    // main name, duplicates collapse.
    return Array.isArray(v)
      ? [...new Set(v.map(x => resolveName(x)).filter(Boolean))]
      : [];
  } catch (_) {
    return [];
  }
};

const writeList = (list) => {
  try {
    db.setBotSetting(KEY, [...new Set(list.map(x => resolveName(x)).filter(Boolean))]);
    return true;
  } catch (_) {
    return false;
  }
};

const getAll = () => readList().sort();

const isDisabled = (name) => {
  const key = resolveName(name);
  return !!key && readList().includes(key);
};

const isProtected = (name) => PROTECTED.includes(resolveName(name));

/** Marks a command disabled. Idempotent. @returns {boolean} success */
const disable = (name) => {
  const key = resolveName(name);
  if (!key || isProtected(key)) return false;
  const list = readList();
  if (list.includes(key)) return true; // already disabled
  return writeList([...list, key]);
};

/** Marks a command enabled. Idempotent. @returns {boolean} success */
const enable = (name) => {
  const key = resolveName(name);
  if (!key) return false;
  const list = readList();
  if (!list.includes(key)) return true; // already enabled
  return writeList(list.filter(x => x !== key));
};

/** Re-enables every disabled command. @returns {number} how many were re-enabled */
const enableAll = () => {
  const list = readList();
  writeList([]);
  return list.length;
};

module.exports = { KEY, PROTECTED, getAll, isDisabled, isProtected, disable, enable, enableAll };
