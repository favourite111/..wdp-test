// Media API helpers only (downloaders + media fetching).
// AI/text/stalker APIs: utils/ai/api.js. Shared client: utils/apiClient.js.
const https = require('https');
const { axios, api, USER_AGENT, safeErrorMessage } = require('../apiClient');
const { maxMediaBytes, envInt } = require('../runtime/memory');

// YouTube responses can exceed Node's default 16 KiB header limit. Restrict
// the larger limit to YouTube requests used by yt-search.
const YOUTUBE_MAX_HEADER_SIZE = 64 * 1024;
const originalHttpsRequest = https.request;
if (!originalHttpsRequest.__juneYoutubeHeaderLimit) {
  const requestWithYoutubeHeaderLimit = function (options, ...args) {
    if (options && typeof options === 'object' && !(options instanceof URL)) {
      const hostname = String(options.hostname || options.host || '')
        .replace(/:\d+$/, '')
        .toLowerCase();
      if (hostname === 'youtube.com' || hostname.endsWith('.youtube.com')) {
        options = {
          ...options,
          maxHeaderSize: Math.max(Number(options.maxHeaderSize) || 0, YOUTUBE_MAX_HEADER_SIZE),
        };
      }
    }
    return originalHttpsRequest.call(this, options, ...args);
  };
  Object.defineProperty(requestWithYoutubeHeaderLimit, '__juneYoutubeHeaderLimit', { value: true });
  https.request = requestWithYoutubeHeaderLimit;
}

const DOWNLOAD_HEADERS = {
  timeout: 60000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*'
  }
};
const APISSUPREME_MEDIA_API_BASE = 'https://apissupreme.vercel.app/media';
const APISSUPREME_MEDIA_API_KEY = 'supreme';

// Pulls the 11-char video ID out of any YouTube URL (or accepts a bare ID)
const extractYouTubeId = (input) => {
  if (!input) return null;
  const s = String(input).trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/
  );
  return m ? m[1] : null;
};

const tryRequest = async (getter, attempts = 3) => {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await getter();
    } catch (err) {
      lastError = err;
      if (err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') throw err;
      if (attempt < attempts) await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
};

const getYouTubeMediaDownload = async (youtubeUrl, mediaType, options = {}) => {
  const id = extractYouTubeId(youtubeUrl);
  if (!id) throw new Error('invalid YouTube URL / video ID');

  const normalizedUrl = /^https?:\/\//i.test(String(youtubeUrl).trim())
    ? String(youtubeUrl).trim()
    : `https://youtube.com/watch?v=${id}`;
  const route = mediaType === 'audio' ? 'ytmp3' : 'ytmp4';

  const httpGet = typeof options.httpGet === 'function' ? options.httpGet : (u, o) => axios.get(u, o);
  const timeout = Number(options.timeout) > 0 ? Number(options.timeout) : 30000;
  const attempts = Number(options.attempts) > 0 ? Number(options.attempts) : 2;
  try {
    const response = await tryRequest(() =>
      httpGet(`${APISSUPREME_MEDIA_API_BASE}/${route}`, {
        ...DOWNLOAD_HEADERS,
        timeout,
        ...(options.signal ? { signal: options.signal } : {}),
        params: { apikey: APISSUPREME_MEDIA_API_KEY, url: normalizedUrl },
      }),
      attempts
    );
    const data = response?.data;
    const result = data?.result && typeof data.result === 'object' ? data.result : {};
    const nested = data?.data && typeof data.data === 'object' ? data.data : {};
    const download = [
      data?.downloadUrl, data?.download, data?.url,
      typeof data?.result === 'string' ? data.result : null,
      result.downloadUrl, result.download, result.url,
      nested.downloadUrl, nested.download, nested.url,
    ].find(value => typeof value === 'string' && /^https?:\/\//i.test(value));
    if (data?.status === false || data?.success === false || !download) {
      throw new Error(data?.error || data?.message || `Supreme ${route} returned no download URL`);
    }
    return {
      download,
      title: data?.title || data?.name || result.title || nested.title || null,
      thumbnail: data?.thumbnail || result.thumbnail || nested.thumbnail || null,
      duration: data?.duration ?? result.duration ?? nested.duration,
      source: 'apissupreme',
    };
  } catch (error) {
    throw new Error(`Supreme YouTube ${mediaType} download failed: ${error?.message || error}`);
  }
};

// CypherX (media.cypherx.site) — FALLBACK ONLY downloader: existing
// downloaders stay primary, callers use this only after their own path
// failed. No key needed or hardcoded; CYPHERX_API_BASE overrides the
// base, CYPHERX_TIMEOUT_MS the 90s timeout. The resolved file is
// downloaded here, capped at maxMediaBytes() (48MB default).
const CYPHERX_BASE = 'https://media.cypherx.site';
const CYPHERX_TYPES = new Set(['audio', 'video', 'videohd', 'videofhd', 'video2k', 'video4k', 'auto']);
const isHttpUrl = (v) => typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v.trim());

function cypherxBase() {
  const raw = String(process.env.CYPHERX_API_BASE || '').trim().replace(/\/+$/, '');
  return isHttpUrl(raw) ? raw : CYPHERX_BASE;
}
const cypherxTimeoutMs = () => envInt('CYPHERX_TIMEOUT_MS', 90000, { min: 5000, max: 300000 });

// GET {base}/download?url=&type= -> result.download_url, then the file.
// Returns { buffer, title, author, thumbnail, downloadUrl, type,
// quality, contentType }; throws on bad input, API refusal, or an
// empty/oversized/non-media file. `httpGet` is a test seam.
async function cypherxDownload(url, type = 'auto', { httpGet = (u, o) => axios.get(u, o), timeout: timeoutOverride, signal } = {}) {
  const link = String(url || '').trim();
  if (!isHttpUrl(link)) throw new Error('CypherX fallback needs an http(s) link');
  const kind = CYPHERX_TYPES.has(String(type).toLowerCase()) ? String(type).toLowerCase() : 'auto';
  const timeout = Number(timeoutOverride) > 0 ? Number(timeoutOverride) : cypherxTimeoutMs();
  const signalOpt = signal ? { signal } : {};
  const apiResponse = await httpGet(`${cypherxBase()}/download`, {
    params: { url: link, type: kind }, timeout, ...signalOpt,
    headers: { Accept: 'application/json' },
    maxContentLength: 2 * 1024 * 1024, maxBodyLength: 2 * 1024 * 1024,
  });
  const body = apiResponse?.data || {};
  const result = body.result || {};
  const downloadUrl = result.download_url || result.downloadUrl || null;
  if (body.success !== true || !isHttpUrl(downloadUrl)) {
    throw new Error('CypherX returned no downloadable file');
  }
  const cap = maxMediaBytes();
  const file = await httpGet(downloadUrl, {
    responseType: 'arraybuffer', timeout, maxRedirects: 5, ...signalOpt,
    maxContentLength: cap, maxBodyLength: cap, headers: { Accept: '*/*' },
  });
  const buffer = Buffer.isBuffer(file?.data) ? file.data : Buffer.from(file?.data || []);
  if (!buffer.length) throw new Error('CypherX file was empty');
  if (buffer.length > cap) throw new Error('CypherX file is larger than the media limit');
  const contentType = String(file?.headers?.['content-type'] || file?.headers?.['Content-Type'] || '').toLowerCase();
  if (/^(text\/html|application\/json)/.test(contentType)) throw new Error('CypherX file was not media');
  return {
    buffer,
    title: typeof result.title === 'string' ? result.title.trim() : '',
    author: typeof result.author === 'string' ? result.author.trim() : '',
    thumbnail: isHttpUrl(result.thumbnail) ? result.thumbnail : null,
    downloadUrl,
    type: typeof result.type === 'string' ? result.type.toLowerCase() : kind,
    quality: result.quality || null,
    contentType,
  };
}


// ---- Fast YouTube audio (.play/.play2) ----
// Old path stacked worst cases: Supreme resolve 2 attempts x 60s, then
// CypherX 90s API + 90s file, then Baileys downloaded the file twice
// (audio {url} + document {url}) — minutes before anything arrived.
// Now: primary Supreme resolve (12s, 1 attempt) + file download (45s)
// starts immediately; CypherX (fallback only) starts when the primary
// fails OR after a 20s hedge, whichever is first; first success wins
// and the loser is aborted. Hard total budget 90s. The winner's single
// buffer is reused for the audio + document copy by the caller.
// Resolved download URLs are cached 5 min (max 32, URLs only — no
// buffers held) and concurrent requests for one video share one fetch.
const AUDIO_RESOLVE_TIMEOUT_MS = 12000;
const AUDIO_FILE_TIMEOUT_MS = 45000;
const AUDIO_FALLBACK_TIMEOUT_MS = 40000;
const AUDIO_TOTAL_TIMEOUT_MS = 90000;
const resolvedAudioCache = new Map(); // videoId -> { download, title, at }
const audioInFlight = new Map(); // videoId -> Promise
const AUDIO_CACHE_TTL_MS = 5 * 60 * 1000;
const AUDIO_CACHE_MAX = 32;
const audioHedgeMs = () => envInt('JUNE_PLAY_HEDGE_MS', 20000, { min: 1000, max: 60000 });

async function downloadAudioBuffer(audioUrl, options = {}) {
  if (!audioUrl || typeof audioUrl !== 'string') {
    throw new Error('audio download URL is missing');
  }
  const timeout = Number(options.timeout) > 0 ? Number(options.timeout) : 60000;
  const httpGet = typeof options.httpGet === 'function' ? options.httpGet : (u, o) => axios.get(u, o);
  const response = await httpGet(audioUrl, {
    responseType: 'arraybuffer',
    timeout,
    ...(options.signal ? { signal: options.signal } : {}),
    headers: DOWNLOAD_HEADERS.headers,
    maxContentLength: maxMediaBytes(),
    maxBodyLength: maxMediaBytes(),
  });
  const buffer = Buffer.isBuffer(response?.data) ? response.data : Buffer.from(response?.data || []);
  if (!buffer.length) throw new Error('audio download returned an empty file');
  const contentType = String(response?.headers?.['content-type'] || '').toLowerCase();
  if (/^(text\/html|application\/json)/.test(contentType)) {
    throw new Error('audio download was not media');
  }
  return buffer;
}

function cacheResolvedAudio(videoId, entry) {
  if (!videoId || !entry?.download) return;
  resolvedAudioCache.delete(videoId);
  resolvedAudioCache.set(videoId, { ...entry, at: Date.now() });
  while (resolvedAudioCache.size > AUDIO_CACHE_MAX) {
    resolvedAudioCache.delete(resolvedAudioCache.keys().next().value);
  }
}
function cachedResolvedAudio(videoId) {
  const hit = videoId && resolvedAudioCache.get(videoId);
  if (!hit) return null;
  if (Date.now() - hit.at > AUDIO_CACHE_TTL_MS) {
    resolvedAudioCache.delete(videoId);
    return null;
  }
  return hit;
}

// options (test seams + tuning): hedgeMs, totalTimeoutMs,
// resolveTimeoutMs, fileTimeoutMs, fallbackTimeoutMs,
// primaryResolve(url, {signal, timeout}), primaryDownload(url, {signal, timeout}),
// fallbackDownload(url, {signal, timeout, httpGet}), fallbackHttpGet, noCache.
// Resolves { buffer, title, source: 'apissupreme'|'cypherx' }.
// On total failure throws with error.cypherTried = true (CypherX was
// already tried — callers must not run it a second time).
async function getYouTubeAudioFast(youtubeUrl, options = {}) {
  const videoId = extractYouTubeId(youtubeUrl);
  if (!videoId) throw new Error('invalid YouTube URL / video ID');
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  if (!options.noCache && audioInFlight.has(videoId)) return audioInFlight.get(videoId);

  const hedgeMs = Number(options.hedgeMs) >= 0 ? Number(options.hedgeMs) : audioHedgeMs();
  const totalMs = Number(options.totalTimeoutMs) > 0 ? Number(options.totalTimeoutMs) : AUDIO_TOTAL_TIMEOUT_MS;
  const resolveMs = Number(options.resolveTimeoutMs) > 0 ? Number(options.resolveTimeoutMs) : AUDIO_RESOLVE_TIMEOUT_MS;
  const fileMs = Number(options.fileTimeoutMs) > 0 ? Number(options.fileTimeoutMs) : AUDIO_FILE_TIMEOUT_MS;
  const fallbackMs = Number(options.fallbackTimeoutMs) > 0 ? Number(options.fallbackTimeoutMs) : AUDIO_FALLBACK_TIMEOUT_MS;
  const primaryResolve = options.primaryResolve ||
    ((u, o) => getYouTubeMediaDownload(u, 'audio', { attempts: 1, ...o }));
  const primaryDownload = options.primaryDownload ||
    ((u, o) => downloadAudioBuffer(u, o));
  const fallbackDownload = options.fallbackDownload ||
    ((u, o) => cypherxDownload(u, 'audio', {
      timeout: o.timeout, signal: o.signal,
      ...(options.fallbackHttpGet ? { httpGet: options.fallbackHttpGet } : {}),
    }));

  const run = (async () => {
    const primaryAbort = new AbortController();
    const fallbackAbort = new AbortController();
    let fallbackStarted = false;
    let hedgeTimer = null;
    let totalTimer = null;

    const primary = (async () => {
      const cached = options.noCache ? null : cachedResolvedAudio(videoId);
      if (cached) {
        try {
          const buffer = await primaryDownload(cached.download, {
            signal: primaryAbort.signal, timeout: fileMs,
          });
          return { buffer, title: cached.title || null, source: 'apissupreme' };
        } catch (error) {
          if (primaryAbort.signal.aborted) throw error;
          resolvedAudioCache.delete(videoId); // stale URL: resolve fresh below
        }
      }
      const data = await primaryResolve(url, { signal: primaryAbort.signal, timeout: resolveMs });
      const download = typeof data?.download === 'string' && /^https?:\/\//i.test(data.download)
        ? data.download : null;
      if (!download) throw new Error('Supreme returned no audio download URL');
      cacheResolvedAudio(videoId, { download, title: data.title || null });
      const buffer = await primaryDownload(download, {
        signal: primaryAbort.signal, timeout: fileMs,
      });
      return { buffer, title: data.title || null, source: 'apissupreme' };
    })();

    let startFallback;
    const fallback = new Promise((resolve, reject) => {
      startFallback = () => {
        if (fallbackStarted) return;
        fallbackStarted = true;
        if (hedgeTimer) clearTimeout(hedgeTimer);
        fallbackDownload(url, { signal: fallbackAbort.signal, timeout: fallbackMs })
          .then((r) => resolve({ buffer: r.buffer, title: r.title || null, source: 'cypherx' }), reject);
      };
    });
    // CypherX stays fallback: only on primary failure or after the hedge.
    hedgeTimer = setTimeout(startFallback, hedgeMs);
    if (hedgeTimer.unref) hedgeTimer.unref();

    try {
      const winner = await new Promise((resolve, reject) => {
        let primaryError = null;
        let fallbackError = null;
        const maybeReject = () => {
          if (primaryError && fallbackError) {
            reject(new Error(
              `primary: ${primaryError.message || primaryError}; fallback: ${fallbackError.message || fallbackError}`,
            ));
          }
        };
        primary.then(resolve, (error) => {
          primaryError = error;
          startFallback();
          maybeReject();
        });
        fallback.then(resolve, (error) => {
          fallbackError = error;
          maybeReject();
        });
        totalTimer = setTimeout(() => {
          const error = new Error('audio download timed out');
          error.code = 'JUNE_PLAY_TIMEOUT';
          reject(error);
        }, totalMs);
        if (totalTimer.unref) totalTimer.unref();
      });
      // Stop the loser so it cannot keep downloading in the background.
      if (winner.source === 'cypherx') primaryAbort.abort();
      else fallbackAbort.abort();
      return winner;
    } catch (error) {
      primaryAbort.abort();
      fallbackAbort.abort();
      const combined = new Error(`audio download failed: ${error?.message || error}`);
      combined.cypherTried = fallbackStarted;
      throw combined;
    } finally {
      if (hedgeTimer) clearTimeout(hedgeTimer);
      if (totalTimer) clearTimeout(totalTimer);
      // Losers must never surface as unhandled rejections.
      primary.catch(() => {});
      fallback.catch(() => {});
    }
  })();

  if (!options.noCache) {
    audioInFlight.set(videoId, run);
    run.then(
      () => audioInFlight.delete(videoId),
      () => audioInFlight.delete(videoId),
    );
  }
  return run;
}

const MediaAPIs = {
  safeErrorMessage,
  extractYouTubeId,

  // YouTube download (Supreme) + CypherX fallback downloader
  getSupremeYouTubeAudioByUrl: async (youtubeUrl, options) => getYouTubeMediaDownload(youtubeUrl, 'audio', options),
  getSupremeYouTubeVideoByUrl: async (youtubeUrl, options) => getYouTubeMediaDownload(youtubeUrl, 'video', options),
  getYouTubeAudioFast,
  cypherxDownload,
  downloadAudioBuffer,

  // Social media downloaders
  igDownload: async (url) => {
    try {
      const response = await api.get('https://api.siputzx.my.id/api/d/igdl', { params: { url } });
      return response.data;
    } catch {
      throw new Error('Failed to download Instagram content');
    }
  },
  getTikTokDownload: async (url) => {
    try {
      const response = await axios.get(`https://api.siputzx.my.id/api/d/tiktok?url=${encodeURIComponent(url)}`, {
        timeout: 15000,
        headers: { 'User-Agent': USER_AGENT }
      });
      if (response.data?.status && response.data?.data) {
        const d = response.data.data;
        const videoUrl =
          d.urls?.[0] ||
          d.video_url ||
          d.url ||
          d.download_url ||
          null;
        const title = d.metadata?.title || 'TikTok Video';
        return { videoUrl, title };
      }
      throw new Error('Invalid API response');
    } catch {
      throw new Error('TikTok download failed');
    }
  },
  getKnightTikTokByUrl: async (url) => {
    const response = await tryRequest(() => axios.get(
      'https://knightbotapi.stream/api/download/tiktok',
      { ...DOWNLOAD_HEADERS, params: { apikey: 'knight', url } }
    ), 2);
    const data = response?.data;
    const result = data?.result;
    if (!data?.success || !result) throw new Error('KnightBot TikTok returned an invalid response');
    const explicitVideo = [result.video_url, result.video, result.hdplay, result.play, result.wmplay]
      .find(value => typeof value === 'string' && /^https?:\/\//i.test(value));
    const download = [result.download, result.dl_url, result.dl]
      .find(value => typeof value === 'string' && /^https?:\/\//i.test(value));
    let downloadLooksLikeAudio = false;
    if (download) {
      let normalized = download;
      try { normalized = decodeURIComponent(download); } catch (_) {}
      downloadLooksLikeAudio = /mime_type=audio_|\.mp3(?:[?#]|$)/i.test(normalized);
    }
    const videoUrl = explicitVideo || (downloadLooksLikeAudio ? null : download);
    const images = Array.isArray(result.images)
      ? result.images.filter(value => typeof value === 'string' && /^https?:\/\//i.test(value))
      : [];
    if (!videoUrl && images.length === 0) throw new Error('KnightBot TikTok returned no media URL');
    return { videoUrl, images, title: result.title || null, source: 'knightbot' };
  },

  // Media fetching (existing image / website screenshot)
  getMeme: async () => {
    try {
      const response = await api.get('https://meme-api.com/gimme');
      return response.data;
    } catch {
      throw new Error('Failed to fetch meme');
    }
  },
  screenshotWebsite: async (url) => {
    try {
      const response = await axios.get(`https://eliteprotech-apis.zone.id/ssweb?url=${encodeURIComponent(url)}`, {
        timeout: 30000,
        responseType: 'arraybuffer',
        headers: { 'User-Agent': USER_AGENT }
      });
      if (response.headers['content-type']?.includes('image')) return Buffer.from(response.data);
      try {
        const data = JSON.parse(Buffer.from(response.data).toString());
        return data.url || data.data?.url || data.image;
      } catch {
        return Buffer.from(response.data);
      }
    } catch {
      throw new Error('Failed to take screenshot');
    }
  },
};

MediaAPIs._clearYouTubeAudioCache = () => { resolvedAudioCache.clear(); audioInFlight.clear(); };
MediaAPIs.cypherxBase = cypherxBase;
MediaAPIs.cypherxTimeoutMs = cypherxTimeoutMs;
module.exports = MediaAPIs;
