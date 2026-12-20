'use strict';

/**
 * SQLite-backed group activity statistics.
 *
 * Public functions remain synchronous for compatibility with handler.js and
 * existing commands. Message activity is cached in memory and only dirty
 * group/day records are flushed to the main SQLite database every five seconds.
 *
 * This module intentionally has no file-based storage path. It never reads,
 * writes, imports, or falls back to a standalone statistics file.
 */

const database = require('../../database');
const { envInt: memoryEnvInt, registerMemoryCleaner } = require('./memory');

const FLUSH_INTERVAL_MS = 5_000;

// Map<groupId, Map<YYYY-MM-DD, { total, users, hours }>>
const cache = new Map();
// Map<groupId, Set<YYYY-MM-DD>> — records awaiting the next SQLite save.
const dirtyDays = new Map();
// Only needed for the tiny startup window before database.ready resolves.
const preReadyDays = new Map();
const fullyLoadedGroups = new Set();
const MAX_GROUPS = memoryEnvInt('JUNE_GROUPSTATS_MAX_GROUPS', 100, { min: 10, max: 5000 });
const MAX_CACHE_DAYS = memoryEnvInt('JUNE_GROUPSTATS_CACHE_DAYS', 14, { min: 1, max: 365 });

let databaseReady = false;
let flushInProgress = false;
let lastDatabaseErrorAt = 0;
let lastTrimAt = 0;

function todayKey() {
  // Preserve the old utility's UTC date boundary.
  return new Date().toISOString().slice(0, 10);
}

function hourKey() {
  // Preserve the old utility's server-local hour bucket.
  return new Date().getHours().toString();
}

function toCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function normaliseCounterMap(value) {
  const output = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return output;

  for (const [key, count] of Object.entries(value)) {
    const safeCount = toCount(count);
    if (safeCount > 0) output[String(key)] = safeCount;
  }

  return output;
}

function normaliseStat(value) {
  const stat = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    total: toCount(stat.total),
    users: normaliseCounterMap(stat.users),
    hours: normaliseCounterMap(stat.hours),
  };
}

function mergeStats(persisted, inMemory) {
  const merged = normaliseStat(persisted);
  const pending = normaliseStat(inMemory);

  merged.total += pending.total;
  for (const [jid, count] of Object.entries(pending.users)) {
    merged.users[jid] = (merged.users[jid] || 0) + count;
  }
  for (const [hour, count] of Object.entries(pending.hours)) {
    merged.hours[hour] = (merged.hours[hour] || 0) + count;
  }

  return merged;
}

function normaliseGroupId(groupId) {
  return String(groupId || '');
}

function normaliseDate(date) {
  return String(date || '');
}

function getGroupDays(groupId) {
  const id = normaliseGroupId(groupId);
  let days = cache.get(id);
  if (!days) {
    days = new Map();
    cache.set(id, days);
  } else {
    // LRU touch: recently active groups survive eviction.
    cache.delete(id);
    cache.set(id, days);
  }
  return days;
}

function trimGroupDays(groupId) {
  const id = normaliseGroupId(groupId);
  const days = cache.get(id);
  if (!days || days.size <= MAX_CACHE_DAYS) return 0;
  const dirty = dirtyDays.get(id) || new Set();
  const dates = [...days.keys()].sort();
  let removed = 0;
  for (const date of dates) {
    if (days.size <= MAX_CACHE_DAYS) break;
    if (dirty.has(date)) continue; // never evict unsaved activity
    days.delete(date);
    fullyLoadedGroups.delete(id);
    removed += 1;
  }
  return removed;
}

function trimGroupStatsCache(maxGroups = MAX_GROUPS) {
  // Persist first so eviction cannot lose activity. Groups that remain
  // dirty (database unavailable) are kept even if that exceeds the cap.
  try { flushGroupStats(); } catch (_) {}
  let removed = 0;
  for (const groupId of [...cache.keys()]) {
    removed += trimGroupDays(groupId);
    if (cache.size <= maxGroups) continue;
    if (dirtyDays.has(groupId) || preReadyDays.has(groupId)) continue;
    cache.delete(groupId);
    fullyLoadedGroups.delete(groupId);
    removed += 1;
  }
  return removed;
}

registerMemoryCleaner('groupstats', () => trimGroupStatsCache(Math.floor(MAX_GROUPS / 2)));

function markDay(map, groupId, date) {
  const id = normaliseGroupId(groupId);
  const day = normaliseDate(date);
  let dates = map.get(id);
  if (!dates) {
    dates = new Set();
    map.set(id, dates);
  }
  dates.add(day);
}

function reportDatabaseError(error) {
  // Do not turn one SQLite outage into a console line for every group message.
  const now = Date.now();
  if (now - lastDatabaseErrorAt < 60_000) return;
  lastDatabaseErrorAt = now;
  console.error('[groupStats] SQLite error:', error?.message || error);
}

function loadDay(groupId, date) {
  const id = normaliseGroupId(groupId);
  const day = normaliseDate(date);
  const days = getGroupDays(id);

  if (days.has(day)) return days.get(day);
  if (!databaseReady) return null;

  try {
    const stored = database.getGroupStat(id, day);
    if (stored === null) return null;

    const stat = normaliseStat(stored);
    days.set(day, stat);
    trimGroupDays(id);
    return stat;
  } catch (error) {
    reportDatabaseError(error);
    return null;
  }
}

function ensureDay(groupId, date) {
  const id = normaliseGroupId(groupId);
  const day = normaliseDate(date);
  const existing = loadDay(id, day);
  if (existing) return existing;

  const stat = { total: 0, users: {}, hours: {} };
  getGroupDays(id).set(day, stat);
  trimGroupDays(id);
  if (!databaseReady) markDay(preReadyDays, id, day);
  return stat;
}

function loadAllGroupDays(groupId) {
  const id = normaliseGroupId(groupId);
  const days = getGroupDays(id);

  if (!databaseReady || fullyLoadedGroups.has(id)) return days;

  try {
    const rows = [...database.getAllGroupStats(id)]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    for (const row of rows.slice(0, MAX_CACHE_DAYS)) {
      const day = normaliseDate(row.date);
      // Keep a newer in-memory record if messages have arrived since startup.
      if (!days.has(day)) days.set(day, normaliseStat(row.data));
    }
    if (rows.length <= MAX_CACHE_DAYS) fullyLoadedGroups.add(id);
    trimGroupDays(id);
  } catch (error) {
    reportDatabaseError(error);
  }

  return days;
}

function reconcilePreReadyDays() {
  if (!databaseReady || preReadyDays.size === 0) return;

  for (const [groupId, dates] of preReadyDays) {
    const days = getGroupDays(groupId);

    for (const date of dates) {
      const inMemory = days.get(date);
      if (!inMemory) continue;

      try {
        const stored = database.getGroupStat(groupId, date);
        if (stored !== null) days.set(date, mergeStats(stored, inMemory));
      } catch (error) {
        reportDatabaseError(error);
      }
    }
  }

  preReadyDays.clear();
}

function flushGroupStats() {
  if (!databaseReady || flushInProgress || dirtyDays.size === 0) return 0;

  flushInProgress = true;
  let saved = 0;

  try {
    for (const [groupId, dates] of [...dirtyDays.entries()]) {
      const days = getGroupDays(groupId);

      for (const date of [...dates]) {
        const stat = days.get(date);
        if (!stat) {
          dates.delete(date);
          continue;
        }

        try {
          database.saveGroupStat(groupId, date, stat);
          dates.delete(date);
          saved += 1;
        } catch (error) {
          // Keep the record dirty; the next scheduled flush retries it.
          reportDatabaseError(error);
        }
      }

      if (dates.size === 0) dirtyDays.delete(groupId);
    }
  } finally {
    flushInProgress = false;
  }

  return saved;
}

// ── Public API ────────────────────────────────────────────────────────────────

function addMessage(groupId, senderId) {
  const id = normaliseGroupId(groupId);
  const sender = String(senderId || '');
  if (!id || !sender) return;

  const date = todayKey();
  const stat = ensureDay(id, date);

  stat.total += 1;
  stat.users[sender] = (stat.users[sender] || 0) + 1;

  const hour = hourKey();
  stat.hours[hour] = (stat.hours[hour] || 0) + 1;

  markDay(dirtyDays, id, date);
  if (cache.size > MAX_GROUPS && Date.now() - lastTrimAt > 60_000) {
    lastTrimAt = Date.now();
    trimGroupStatsCache();
  }
}

function getStats(groupId) {
  return loadDay(groupId, todayKey());
}

function allStatsForTotals(groupId) {
  const id = normaliseGroupId(groupId);
  if (!databaseReady) return [...loadAllGroupDays(id).values()];
  try {
    // Read historical rows transiently for the totals instead of retaining
    // every day in RAM. Cached (possibly dirty) days replace DB rows.
    const byDate = new Map();
    for (const row of database.getAllGroupStats(id)) {
      byDate.set(normaliseDate(row.date), normaliseStat(row.data));
    }
    for (const [date, stat] of getGroupDays(id)) byDate.set(date, stat);
    return [...byDate.values()];
  } catch (error) {
    reportDatabaseError(error);
    return [...loadAllGroupDays(id).values()];
  }
}

function getActiveUsers(groupId, limit = 15) {
  const totals = {};

  for (const stat of allStatsForTotals(groupId)) {
    for (const [jid, count] of Object.entries(stat.users || {})) {
      totals[jid] = (totals[jid] || 0) + toCount(count);
    }
  }

  const safeLimit = Math.max(0, Math.floor(Number(limit) || 0));
  return Object.entries(totals)
    .map(([jid, count]) => ({ jid, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, safeLimit);
}

function getInactiveUsers(groupId, allParticipants) {
  const active = new Set();

  for (const stat of allStatsForTotals(groupId)) {
    for (const jid of Object.keys(stat.users || {})) active.add(jid);
  }

  return Array.isArray(allParticipants)
    ? allParticipants.filter(jid => !active.has(jid))
    : [];
}

// Same debounce as the previous implementation, but the destination is the
// main SQLite database instead of a standalone JSON file.
setInterval(() => {
  flushGroupStats();
  if (cache.size > MAX_GROUPS) trimGroupStatsCache();
}, FLUSH_INTERVAL_MS).unref();

// index.js already calls this hook before it closes SQLite during graceful
// shutdown. The prepended exit listener is a small fallback for direct exits.
global.__JUNE_FLUSH_GROUP_STATS = flushGroupStats;
process.prependListener('exit', flushGroupStats);

database.ready
  .then(() => {
    databaseReady = true;
    reconcilePreReadyDays();
    flushGroupStats();
  })
  .catch(() => {
    // index.js owns startup-failure reporting; keep this utility silent here.
  });

module.exports = {
  addMessage,
  getStats,
  getActiveUsers,
  getInactiveUsers,
  flush: flushGroupStats,
  flushGroupStats,
  trimGroupStatsCache,
  _cache: cache,
};
