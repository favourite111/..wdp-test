'use strict';

/**
 * Small memory-safety helpers for 512MB hosts (Heroku/Render).
 *
 * This module deliberately has no heavy dependencies. Cache owners can
 * register a cleaner; index.js's watchdog invokes all cleaners when RSS
 * crosses its threshold. Cleaners should return the number of entries
 * they removed (or a plain object of counts) and must never throw.
 */

function envInt(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(String(process.env[name] || ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function trimMap(map, maxEntries) {
  if (!(map instanceof Map)) return 0;
  const limit = Math.max(0, Math.floor(Number(maxEntries) || 0));
  let removed = 0;
  while (map.size > limit) {
    map.delete(map.keys().next().value);
    removed += 1;
  }
  return removed;
}

function trimSet(set, maxEntries) {
  if (!(set instanceof Set)) return 0;
  const limit = Math.max(0, Math.floor(Number(maxEntries) || 0));
  let removed = 0;
  while (set.size > limit) {
    set.delete(set.values().next().value);
    removed += 1;
  }
  return removed;
}

// Keep the registry on globalThis so separately loaded category modules
// (and a hot-reloaded copy of this helper) register into the same place.
function cleanerRegistry() {
  if (!(globalThis.__JUNE_MEMORY_CLEANERS instanceof Map)) {
    globalThis.__JUNE_MEMORY_CLEANERS = new Map();
  }
  return globalThis.__JUNE_MEMORY_CLEANERS;
}

function registerMemoryCleaner(name, cleaner) {
  if (!name || typeof cleaner !== 'function') return () => {};
  const registry = cleanerRegistry();
  registry.set(String(name), cleaner);
  return () => {
    if (registry.get(String(name)) === cleaner) registry.delete(String(name));
  };
}

function runMemoryCleaners() {
  const summary = {};
  let total = 0;
  for (const [name, cleaner] of cleanerRegistry()) {
    try {
      const result = cleaner();
      if (typeof result === 'number' && Number.isFinite(result)) {
        summary[name] = result;
        total += result;
      } else if (result && typeof result === 'object') {
        summary[name] = result;
        for (const value of Object.values(result)) {
          if (typeof value === 'number' && Number.isFinite(value)) total += value;
        }
      } else {
        summary[name] = 0;
      }
    } catch (_) {
      summary[name] = 0;
    }
  }
  return { total, summary };
}

function maxMediaBytes() {
  return envInt('JUNE_MAX_MEDIA_MB', 48, { min: 1, max: 256 }) * 1024 * 1024;
}

/**
 * Cap axios response/request bodies process-wide. Most arraybuffer media
 * downloads in commands do not set their own limit; without this, one
 * oversized URL can allocate several copies of a huge Buffer and OOM a
 * 512MB dyno. Callers can still pass a smaller explicit limit, or raise
 * JUNE_MAX_MEDIA_MB on a larger host.
 */
function configureAxiosMemoryLimits(axios) {
  if (!axios?.defaults) return 0;
  const limit = maxMediaBytes();
  axios.defaults.maxContentLength = limit;
  axios.defaults.maxBodyLength = limit;
  return limit;
}

/**
 * Read a Baileys media stream into a Buffer with a hard byte cap. Throws
 * instead of continuing to allocate when the stream exceeds the cap.
 */
async function streamToBuffer(stream, maxBytes = maxMediaBytes()) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) {
      try { stream?.destroy?.(); } catch (_) {}
      const error = new Error(
        `Media is too large for this host (over ${Math.round(maxBytes / (1024 * 1024))}MB). ` +
          'Raise JUNE_MAX_MEDIA_MB only if the instance has enough RAM.',
      );
      error.code = 'JUNE_MEDIA_TOO_LARGE';
      throw error;
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, total);
}

module.exports = {
  envInt,
  trimMap,
  trimSet,
  registerMemoryCleaner,
  runMemoryCleaners,
  maxMediaBytes,
  configureAxiosMemoryLimits,
  streamToBuffer,
};
