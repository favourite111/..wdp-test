// commands/media/media.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
const database = require('../../database');
const { envInt: memoryEnvInt, trimSet: trimMemorySet, maxMediaBytes, streamToBuffer } = require('../../utils/runtime/memory');
const MEDIA_DEDUPE_MAX = memoryEnvInt('JUNE_MEDIA_DEDUPE_MAX', 5000, { min: 100, max: 100000 });
const ffmpegPath = require('../../utils/media/ffmpegPath');
const fs = require('fs');
const path = require('path');
let _webp;
const getWebp = () => (_webp ||= require('node-webpmux'));
const crypto = require('crypto');
let _yts;
const getYts = () => (_yts ||= require('yt-search'));
const MediaAPIs = require('../../utils/media/api');
let _FormData;
const getFormData = () => (_FormData ||= require('form-data'));
const os = require('os');
const { downloadContentFromMessage, downloadMediaMessage } = require('@whiskeysockets/baileys');
// Instagram to Sticker Commands

let _igdl;
const getIgdl = () => (_igdl ||= require('ruhend-scraper').igdl);
const { exec, execFile } = require('child_process');
const { getTempDir, deleteTempFile } = require('../../utils/runtime/tempManager');
const { sendButtons } = require('../../utils/juneButtons');
const { promisify } = require('util');

// Helpers: adultVideoHelpers

const GIFTED_BASE = 'https://api.giftedtech.co.ke/api';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

function getInput(msg, args) {
  return (
    args.join(' ').trim() ||
    msg.quoted?.text?.trim() ||
    msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation?.trim() ||
    ''
  );
}

function isHttpUrl(input) {
  return /^https?:\/\//i.test(input);
}

function safeFileName(title, fallback) {
  const cleaned = String(title || fallback)
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .slice(0, 50);
  return `${cleaned || fallback}.mp4`;
}

const MAX_VIDEO_BYTES = Math.min(64 * 1024 * 1024, maxMediaBytes());

async function downloadVideoBuffer(url, timeout = 120000) {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout,
    maxRedirects: 5,
    maxContentLength: MAX_VIDEO_BYTES,
    maxBodyLength: MAX_VIDEO_BYTES,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'video/mp4,video/*;q=0.9,*/*;q=0.8',
    },
  });
  const buffer = Buffer.from(response.data);
  if (buffer.length < 5000) throw new Error('Received invalid or empty video data');
  if (buffer.length > MAX_VIDEO_BYTES)
    throw new Error('The video is larger than the 64 MB WhatsApp limit');
  return buffer;
}

async function fetchXvideos(url) {
  const response = await axios.get(`${GIFTED_BASE}/download/xvideosdl`, {
    params: {
      apikey: 'gifted',
      url,
    },
    timeout: 30000,
  });
  const result = response.data?.result;
  if (!response.data?.success || !result?.download_url) return null;
  return {
    title: result.title,
    downloadUrl: result.download_url,
  };
}

async function fetchXhamster(url) {
  const response = await axios.get(`${GIFTED_BASE}/download/xhamsterdl`, {
    params: {
      apikey: 'gifted',
      url,
    },
    timeout: 30000,
  });
  const result = response.data?.result || response.data?.data || {};
  const downloadUrl = result.download_url || result.url || result.hd || result.sd;
  if (!response.data?.success || !downloadUrl) return null;
  return {
    title: result.title,
    downloadUrl,
  };
}

async function searchXvideos(query) {
  const response = await axios.get(`${GIFTED_BASE}/search/xvideossearch`, {
    params: {
      apikey: 'gifted',
      query,
    },
    timeout: 20000,
  });
  return (response.data?.success && response.data?.results?.[0]) || null;
}

const adultVideoHelpers = {
  getInput,
  isHttpUrl,
  safeFileName,
  downloadVideoBuffer,
  fetchXvideos,
  fetchXhamster,
  searchXvideos,
};

// CypherX fallback (MediaAPIs.cypherxDownload in utils/media/api.js) — FALLBACK
// ONLY: each command runs its own downloader first, then this on
// failure/no media, sent in the command's own form. Returns true when
// sent; false (never throws) so the caller sends its friendly error.
// kind: 'video'|'audio'|'document-video'|'document-audio'|'document-image'|'image'|'auto'.
// caption: string | (title) => string | undefined = bot name | null = none.
async function tryCypherFallback({
  sock, chatId, msg, extra, url, type = 'video', kind, caption, fileName, documentCopy = false, documentCaption,
}) {
  try {
    if (!url || !/^https?:\/\//i.test(String(url).trim())) return false;
    // Test seam only; production extra never carries an HTTP getter.
    const httpGet = typeof extra?.__cypherxHttpGet === 'function' ? extra.__cypherxHttpGet : undefined;
    const result = await MediaAPIs.cypherxDownload(String(url).trim(), type, httpGet ? { httpGet } : {});
    const botName = database.getBotSetting('botName') || 'June-X Ultra';
    const title = result.title || '';
    let sendKind = kind || (type === 'audio' ? 'audio' : 'video');
    if (sendKind === 'auto') {
      const hint = `${result.type} ${result.contentType} ${result.downloadUrl}`;
      sendKind = /image|photo|\.jpe?g(\?|$)|\.png(\?|$)|\.webp(\?|$)/i.test(hint) ? 'image' : 'video';
    }
    const cleanTitle = (title || 'media').replace(/[^\w\s\-()]/g, '').trim().slice(0, 80) || 'media';
    const ext = sendKind.includes('audio') ? 'mp3' : sendKind === 'image' ? 'jpg' : 'mp4';
    const name = fileName || `${cleanTitle}.${ext}`;
    const captionText =
      caption === null ? null : typeof caption === 'function' ? caption(title, botName) : caption || botName;
    const withCaption = captionText ? { caption: captionText } : {};
    let payload;
    if (sendKind === 'audio') {
      payload = { audio: result.buffer, mimetype: 'audio/mpeg', fileName: name, ptt: false };
    } else if (sendKind === 'document-audio') {
      payload = { document: result.buffer, mimetype: 'audio/mpeg', fileName: name, ...withCaption };
    } else if (sendKind === 'document-video') {
      payload = { document: result.buffer, mimetype: 'video/mp4', fileName: name, ...withCaption };
    } else if (sendKind === 'document-image') {
      payload = { document: result.buffer, mimetype: 'image/jpeg', fileName: name, ...withCaption };
    } else if (sendKind === 'image') {
      payload = { image: result.buffer, ...withCaption };
    } else {
      payload = { video: result.buffer, mimetype: 'video/mp4', fileName: name, ...withCaption };
    }
    await sock.sendMessage(chatId, payload, { quoted: msg });
    if (documentCopy && sendKind === 'audio') {
      // Commands that normally follow playable audio with a document
      // copy (.play/.spotify) keep that form; the copy is optional.
      try {
        await sock.sendMessage(
          chatId,
          {
            document: result.buffer,
            mimetype: 'audio/mpeg',
            fileName: name,
            ...(documentCaption
              ? { caption: typeof documentCaption === 'function' ? documentCaption(title, botName) : documentCaption }
              : {}),
          },
          { quoted: msg },
        );
      } catch (_) { /* playable audio already sent */ }
    }
    return true;
  } catch (error) {
    console.error('[cypherx] fallback failed:', error?.message || error);
    return false;
  }
}

// Helpers for .fb

// Store processed message IDs to prevent duplicates
const processedMessages = new Set();

// Helpers for .hear

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

const GROQ_MODEL = 'whisper-large-v3-turbo';

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

const FOOTER = '> hear  ALICIAH | CASPER TECH';

const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
];

function unwrap(message) {
  let current = message || {};
  for (let depth = 0; depth < 8; depth++) {
    const wrapper = WRAPPERS.find((key) => current[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current;
}

function findAudio(message) {
  const content = unwrap(message);
  if (content.audioMessage) {
    return {
      media: content.audioMessage,
      downloadType: 'audio',
    };
  }
  if (content.documentMessage?.mimetype?.toLowerCase().startsWith('audio/')) {
    return {
      media: content.documentMessage,
      downloadType: 'document',
    };
  }
  return null;
}

function classifyFromMetadata(media) {
  if (media?.ptt) return 'voice-note';
  const mime = String(media?.mimetype || '').toLowerCase();
  if (
    mime.startsWith('audio/mpeg') ||
    mime.startsWith('audio/mp4') ||
    mime.includes('m4a') ||
    mime.includes('aac') ||
    mime.includes('x-ms-wma')
  ) {
    return 'song';
  }
  if (mime.includes('wav') || mime.includes('flac')) return 'speech';
  return 'voice-note';
}

async function downloadAudio(media, downloadType) {
  const stream = await downloadContentFromMessage(media, downloadType);
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > MAX_AUDIO_BYTES) {
      throw new Error('Audio exceeds the 20 MB processing limit.');
    }
    chunks.push(Buffer.from(chunk));
  }
  if (!total) throw new Error('No audio data was received.');
  return Buffer.concat(chunks, total);
}

async function transcribeAudio(buffer, mimetype, apiKey) {
  const mime = mimetype || 'audio/ogg';
  const ext = mime.toLowerCase().includes('mpeg')
    ? 'mp3'
    : mime.toLowerCase().includes('mp4') || mime.toLowerCase().includes('m4a')
      ? 'm4a'
      : 'ogg';
  const form = new (getFormData())();
  form.append(
    'file',
    new Blob([buffer], {
      type: mime,
    }),
    `audio.${ext}`,
  );
  form.append('model', GROQ_MODEL);
  const response = await axios.post(GROQ_URL, form, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    timeout: 120000,
    maxBodyLength: MAX_AUDIO_BYTES + 1024 * 1024,
  });
  return String(response.data?.text || '').trim();
}

// Helpers for .igs

// Function to extract unique media URLs (same as .ig command)
function extractUniqueMedia(mediaData) {
  const uniqueMedia = [];
  const seenUrls = new Set();
  for (const media of mediaData) {
    if (!media.url) continue;
    // Only check for exact URL duplicates
    if (!seenUrls.has(media.url)) {
      seenUrls.add(media.url);
      uniqueMedia.push(media);
    }
  }
  return uniqueMedia;
}

// Extract Instagram CDN URL from proxy JWT token
function extractInstagramUrl(proxyUrl) {
  try {
    // Extract token from URL: https://d.rapidcdn.app/v2?token=JWT_TOKEN&dl=1
    const urlObj = new URL(proxyUrl);
    const token = urlObj.searchParams.get('token');
    if (!token) return null;
    // Decode JWT (it's base64url encoded)
    const parts = token.split('.');
    if (parts.length < 2) return null;
    // Decode payload (second part)
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(),
    );
    // Extract the Instagram CDN URL from payload.url
    if (payload.url && typeof payload.url === 'string' && payload.url.startsWith('http')) {
      return payload.url;
    }
  } catch (e) {
    // If decoding fails, return null (fallback to proxy URL)
  }
  return null;
}

// Pick the best URL from media object (prefers direct Instagram CDN URLs over proxy)
function pickMediaUrl(media) {
  if (!media) return null;
  // Try in order of preference
  const candidates = [
    media.downloadUrl,
    media.url,
    media.original,
    media.mediaUrl,
    media.videoUrl,
    media.imageUrl,
    media.urls?.[0],
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'string' && candidate.startsWith('http')) {
      // If it's a rapidcdn proxy URL, extract the Instagram CDN URL
      if (candidate.includes('rapidcdn.app') && candidate.includes('token=')) {
        const instagramUrl = extractInstagramUrl(candidate);
        if (instagramUrl) {
          return instagramUrl;
        }
      }
      // Otherwise use the URL as-is
      return candidate;
    }
  }
  return null;
}

// Max file size: 50MB (input)
const MAX_INPUT_SIZE = 50 * 1024 * 1024;

// Target sticker size (larger than default)
const TARGET_SIZE = 1024;

// 1024×1024 – produces larger stickers

// Convert buffer to sticker webp with larger target size
async function convertBufferToStickerWebp(inputBuffer, isAnimated, cropSquare) {
  // Check file size
  if (inputBuffer.length > MAX_INPUT_SIZE) {
    throw new Error(
      `File too large: ${(inputBuffer.length / 1024 / 1024).toFixed(2)}MB (max: ${MAX_INPUT_SIZE / 1024 / 1024}MB)`,
    );
  }
  const tmpDir = getTempDir();
  const tempInputBase = path.join(
    tmpDir,
    `igs_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  const tempInput = isAnimated ? `${tempInputBase}.mp4` : `${tempInputBase}.jpg`;
  const tempOutput = path.join(
    tmpDir,
    `igs_out_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`,
  );
  const tempFiles = [tempInput, tempOutput];
  try {
    fs.writeFileSync(tempInput, inputBuffer);
    // Use TARGET_SIZE instead of hardcoded 512
    const size = TARGET_SIZE;
    // Image filters with dynamic size
    const vfCropSquareImg = `crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size}`;
    const vfPadSquareImg = `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
    let ffmpegCommand;
    if (isAnimated) {
      // For videos – try with higher resolution first
      const isLargeVideo = inputBuffer.length > 3 * 1024 * 1024;
      // >3MB threshold
      // Use max 2 seconds, fps=6, moderate quality
      if (cropSquare) {
        ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -t 2 -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size},fps=6" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 30 -compression_level 6 -b:v 80k -max_muxing_queue_size 1024 "${tempOutput}"`;
      } else {
        ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -t 2 -vf "scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000,fps=6" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 30 -compression_level 6 -b:v 80k -max_muxing_queue_size 1024 "${tempOutput}"`;
      }
    } else {
      // For images – higher quality, larger size
      const vf = `${cropSquare ? vfCropSquareImg : vfPadSquareImg},format=rgba`;
      ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -vf "${vf}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 70 -compression_level 6 "${tempOutput}"`;
    }
    await new Promise((resolve, reject) => {
      exec(ffmpegCommand, (error, _stdout, _stderr) => {
        if (error) return reject(error);
        resolve();
      });
    });
    // Check file size and re-encode with more aggressive settings if needed
    let webpBuffer = fs.readFileSync(tempOutput);
    // Progressive compression: start with target size, then reduce if still too large
    let attempts = 0;
    const maxAttempts = 10;
    let currentSize = TARGET_SIZE;
    while (webpBuffer.length > 950 * 1024 && attempts < maxAttempts) {
      attempts++;
      // Reduce size by ~20% each attempt
      currentSize = Math.floor(currentSize * 0.8);
      if (currentSize < 128) currentSize = 128;
      // absolute minimum

      try {
        const tempOutput2 = path.join(
          tmpDir,
          `igs_out${attempts}_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`,
        );
        tempFiles.push(tempOutput2);
        let harsherCmd;
        if (isAnimated) {
          // Reduce quality, fps, bitrate, and duration
          const fps = Math.max(3, 6 - Math.floor(attempts / 2));
          const quality = Math.max(10, 30 - attempts * 2);
          const bitrate = Math.max(30, 80 - attempts * 5);
          const duration = Math.max(1, 2 - attempts * 0.2);
          if (cropSquare) {
            harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -t ${duration} -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=${currentSize}:${currentSize},fps=${fps}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 -b:v ${bitrate}k -max_muxing_queue_size 1024 "${tempOutput2}"`;
          } else {
            harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -t ${duration} -vf "scale=${currentSize}:${currentSize}:force_original_aspect_ratio=decrease,pad=${currentSize}:${currentSize}:(ow-iw)/2:(oh-ih)/2:color=#00000000,fps=${fps}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 -b:v ${bitrate}k -max_muxing_queue_size 1024 "${tempOutput2}"`;
          }
        } else {
          // For images: reduce quality and resolution progressively
          const quality = Math.max(30, 70 - attempts * 5);
          const vf = cropSquare
            ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${currentSize}:${currentSize},format=rgba`
            : `scale=${currentSize}:${currentSize}:force_original_aspect_ratio=decrease,pad=${currentSize}:${currentSize}:(ow-iw)/2:(oh-ih)/2:color=#00000000,format=rgba`;
          harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -vf "${vf}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 "${tempOutput2}"`;
        }
        await new Promise((resolve, reject) => {
          exec(harsherCmd, (error) => (error ? reject(error) : resolve()));
        });
        if (fs.existsSync(tempOutput2)) {
          const newBuffer = fs.readFileSync(tempOutput2);
          webpBuffer = newBuffer;
        }
      } catch (e) {
        // Continue trying even on error
        if (attempts >= maxAttempts) break;
      }
    }
    // Add EXIF metadata
    const img = new (getWebp().Image)();
    await img.load(webpBuffer);
    const json = {
      'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
      'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
      emojis: ['📸'],
    };
    const exifAttr = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]);
    const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([exifAttr, jsonBuffer]);
    exif.writeUIntLE(jsonBuffer.length, 14, 4);
    img.exif = exif;
    let finalBuffer = await img.save(null);
    // Absolute final safety: if still too large, force ultra-mini sticker
    if (finalBuffer.length > 950 * 1024) {
      // Use forceMiniSticker with progressive sizes
      const miniBuffer = await forceMiniSticker(inputBuffer, isAnimated, cropSquare);
      if (miniBuffer) {
        finalBuffer = miniBuffer;
      }
    }
    return finalBuffer;
  } finally {
    // Always cleanup temp files
    tempFiles.forEach((file) => deleteTempFile(file));
  }
}

// Fetch buffer from URL with validation and retry logic
async function fetchBufferFromUrl(url, itemIndex = 0) {
  const maxRetries = 3;
  // Standard headers for first attempt
  const standardHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: '*/*',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  };
  // Instagram headers for retry attempts
  const instagramHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Referer: 'https://www.instagram.com/',
    Origin: 'https://www.instagram.com',
    Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  };
  // Check if buffer contains HTML (blocked response)
  function isHtmlResponse(buffer) {
    if (!buffer || buffer.length < 10) return false;
    const start = buffer.toString('utf8', 0, 100).toLowerCase().trim();
    return start.startsWith('<!doctype html') || start.startsWith('<html');
  }
  // Validate content-type header
  function isValidContentType(contentType) {
    if (!contentType) return true;
    // Allow missing content-type (some servers don't send it)
    const ct = contentType.toLowerCase();
    // Accept image/*, video/*, and application/octet-stream (common for binary media from CDNs)
    return ct.startsWith('image/') || ct.startsWith('video/') || ct === 'application/octet-stream';
  }
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const headers = attempt === 0 ? standardHeaders : instagramHeaders;
      const axiosConfig = {
        responseType: 'arraybuffer',
        headers: headers,
        timeout: 30000,
        maxContentLength: maxMediaBytes(),
        maxBodyLength: maxMediaBytes(),
        decompress: true,
        maxRedirects: 5,
        // Always allow redirects - Instagram URLs often redirect
        validateStatus: (s) => s >= 200 && s < 300,
      };
      const res = await axios.get(url, axiosConfig);
      const buffer = Buffer.from(res.data);
      // Validate content-type header
      const contentType = res.headers['content-type'];
      if (!isValidContentType(contentType)) {
        throw new Error(`Invalid content-type: ${contentType} (expected image/* or video/*)`);
      }
      // Check if response is HTML (blocked)
      if (isHtmlResponse(buffer)) {
        throw new Error('Response is HTML (blocked/login required)');
      }
      // Success - return valid media buffer
      return buffer;
    } catch (error) {
      lastError = error;
      // If last attempt, try stream mode as fallback
      if (attempt === maxRetries - 1) {
        try {
          const headers = instagramHeaders;
          const res = await axios.get(url, {
            responseType: 'stream',
            headers: headers,
            timeout: 40000,
            maxContentLength: maxMediaBytes(),
            maxBodyLength: maxMediaBytes(),
            maxRedirects: 5,
            validateStatus: (s) => s >= 200 && s < 300,
          });
          const buffer = await streamToBuffer(res.data);
          // Validate stream response too
          const contentType = res.headers['content-type'];
          if (!isValidContentType(contentType)) {
            throw new Error(`Invalid content-type: ${contentType}`);
          }
          if (isHtmlResponse(buffer)) {
            throw new Error('Stream response is HTML (blocked/login required)');
          }
          return buffer;
        } catch (streamError) {
          throw new Error(
            `Failed to download media after ${maxRetries} attempts: ${lastError?.message || lastError}`,
          );
        }
      }
      // Wait a bit before retry (exponential backoff)
      if (attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 500));
      }
    }
  }
  throw new Error(
    `Failed to download media after ${maxRetries} attempts: ${lastError?.message || lastError}`,
  );
}

// Extreme fallback to force very small stickers when needed (now starts from 512 and goes down)
async function forceMiniSticker(inputBuffer, isVideo, cropSquare) {
  const tmpDir = getTempDir();
  const tempFiles = [];
  try {
    // Try multiple sizes progressively, starting from 512 (which is still larger than old fallback)
    const sizes = [512, 400, 320, 256, 200, 180, 160];
    for (const size of sizes) {
      const tempInput = path.join(tmpDir, `mini_${size}_${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`);
      const tempOutput = path.join(tmpDir, `mini_out_${size}_${Date.now()}.webp`);
      tempFiles.push(tempInput, tempOutput);
      try {
        fs.writeFileSync(tempInput, inputBuffer);
        const vf = cropSquare
          ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size}${isVideo ? ',fps=3' : ''}`
          : `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000${isVideo ? ',fps=3' : ''}`;
        const cmd = `"${ffmpegPath()}" -y -i "${tempInput}" ${isVideo ? '-t 0.5' : ''} -vf "${vf}" -c:v libwebp -preset default -loop 0 -pix_fmt yuva420p -quality ${isVideo ? 15 : 30} -compression_level 6 -b:v 30k "${tempOutput}"`;
        await new Promise((resolve, reject) => {
          exec(cmd, (error) => (error ? reject(error) : resolve()));
        });
        if (fs.existsSync(tempOutput)) {
          const smallWebp = fs.readFileSync(tempOutput);
          if (smallWebp.length <= 950 * 1024) {
            // Add metadata
            const img = new (getWebp().Image)();
            await img.load(smallWebp);
            const json = {
              'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
              'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
              emojis: ['📸'],
            };
            const exifAttr = Buffer.from([
              0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
              0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
            ]);
            const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
            const exif = Buffer.concat([exifAttr, jsonBuffer]);
            exif.writeUIntLE(jsonBuffer.length, 14, 4);
            img.exif = exif;
            const finalBuffer = await img.save(null);
            return finalBuffer;
          }
        }
      } catch (e) {
        // Continue to next size
      }
    }
    return null;
  } finally {
    // Always cleanup temp files
    tempFiles.forEach((file) => deleteTempFile(file));
  }
}

// Main command handler
async function igsCommand(sock, msg, args, extra, crop = false) {
  try {
    const text =
      msg.message?.conversation || msg.message?.extendedTextMessage?.text || args.join(' ');
    const urlMatch = text.match(/https?:\/\/\S+/);
    if (!urlMatch) {
      return extra.reply(`Send an Instagram post/reel link.\nUsage:\n.igs <url>\n.igsc <url>`);
    }
    await sock.sendMessage(extra.from, {
      react: {
        text: '📥',
        key: msg.key,
      },
    });
    const downloadData = await getIgdl()(urlMatch[0]).catch(() => null);
    if (!downloadData || !downloadData.data) {
      return extra.reply('❌ Failed to fetch media from Instagram link.');
    }
    // Get all media items from scraper - process in order without URL deduplication
    const mediaData = downloadData.data || [];
    const rawItems = mediaData.filter((m) => m && pickMediaUrl(m));
    // Limit to maximum 10 items for stickers
    const items = rawItems.slice(0, 10);
    if (items.length === 0) {
      return extra.reply('❌ No media found at the provided link.');
    }
    const maxItems = items.length;
    let successCount = 0;
    let failCount = 0;
    let skippedCount = 0;
    const seenHashes = new Set();
    // Track content hashes to prevent sending duplicates

    // Process all items sequentially
    for (let i = 0; i < maxItems; i++) {
      try {
        const media = items[i];
        // Pick the best URL from media object
        const mediaUrl = pickMediaUrl(media);
        if (!mediaUrl) {
          skippedCount++;
          continue;
        }
        const isVideo = media?.type === 'video' || /\.(mp4|mov|avi|mkv|webm)$/i.test(mediaUrl);
        const buffer = await fetchBufferFromUrl(mediaUrl, i);
        // Check if we've already sent this exact content (by hash)
        const contentHash = crypto.createHash('md5').update(buffer).digest('hex');
        if (seenHashes.has(contentHash)) {
          // Skip sending duplicate content, but continue processing other items
          skippedCount++;
          continue;
        }
        seenHashes.add(contentHash);
        let stickerBuffer = await convertBufferToStickerWebp(buffer, isVideo, crop);
        // Ensure final size under 1MB; keep trying until it works
        let finalSticker = stickerBuffer;
        if (finalSticker.length > 950 * 1024) {
          try {
            const fallback = await forceMiniSticker(buffer, isVideo, crop);
            if (fallback) {
              finalSticker = fallback;
            }
          } catch (e) {
            // Silently continue
          }
        }
        // If still too large, try one more ultra-aggressive compression
        if (finalSticker.length > 950 * 1024) {
          const tmpDir = getTempDir();
          const tempInput2 = path.join(
            tmpDir,
            `ultra_${Date.now()}_${i}.${isVideo ? 'mp4' : 'jpg'}`,
          );
          const tempOutputUltra = path.join(tmpDir, `ultra_out_${Date.now()}_${i}.webp`);
          const ultraTempFiles = [tempInput2, tempOutputUltra];
          try {
            fs.writeFileSync(tempInput2, buffer);
            const ultraSize = 180;
            const vfUltra = crop
              ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${ultraSize}:${ultraSize}${isVideo ? ',fps=3' : ''}`
              : `scale=${ultraSize}:${ultraSize}:force_original_aspect_ratio=decrease,pad=${ultraSize}:${ultraSize}:(ow-iw)/2:(oh-ih)/2:color=#00000000${isVideo ? ',fps=3' : ''}`;
            const ultraCmd = `"${ffmpegPath()}" -y -i "${tempInput2}" ${isVideo ? '-t 0.5' : ''} -vf "${vfUltra}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${isVideo ? 12 : 25} -compression_level 6 -b:v 25k -max_muxing_queue_size 1024 "${tempOutputUltra}"`;
            await new Promise((resolve, reject) => {
              exec(ultraCmd, (error) => (error ? reject(error) : resolve()));
            });
            if (fs.existsSync(tempOutputUltra)) {
              const ultraWebp = fs.readFileSync(tempOutputUltra);
              const imgUltra = new (getWebp().Image)();
              await imgUltra.load(ultraWebp);
              const jsonUltra = {
                'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
                'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
                emojis: ['📸'],
              };
              const exifAttrUltra = Buffer.from([
                0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
                0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
              ]);
              const jsonBufferUltra = Buffer.from(JSON.stringify(jsonUltra), 'utf8');
              const exifUltra = Buffer.concat([exifAttrUltra, jsonBufferUltra]);
              exifUltra.writeUIntLE(jsonBufferUltra.length, 14, 4);
              imgUltra.exif = exifUltra;
              finalSticker = await imgUltra.save(null);
            }
          } catch (e) {
            // Silently continue
          } finally {
            // Always cleanup ultra temp files
            ultraTempFiles.forEach((file) => deleteTempFile(file));
          }
        }
        // Send the sticker
        try {
          await sock.sendMessage(
            extra.from,
            {
              sticker: finalSticker,
            },
            {
              quoted: msg,
            },
          );
          successCount++;
        } catch (sendErr) {
          failCount++;
        }
        // Small delay to avoid rate limiting (process sequentially)
        if (i < maxItems - 1) {
          await new Promise((r) => setTimeout(r, 800));
        }
      } catch (perItemErr) {
        failCount++;
      }
    }
    // Optional: send summary if multiple items were processed
    if (maxItems > 1) {
      const summary = `✅ Stickers: ${successCount} sent | ❌ Failed: ${failCount} | ⏭️ Skipped: ${skippedCount}`;
      await extra.reply(summary);
    }
  } catch (err) {
    console.error('Error in igs command:', err);
    await extra.reply('❌ Failed to create sticker from Instagram link.');
  }
}

// Helpers for .igsc

// Extract Instagram CDN URL from proxy JWT token
const igscExtractInstagramUrl = extractInstagramUrl;

// Pick the best URL from media object (prefers direct Instagram CDN URLs over proxy)
function igscPickMediaUrl(media) {
  if (!media) return null;
  // Try in order of preference
  const candidates = [
    media.downloadUrl,
    media.url,
    media.original,
    media.mediaUrl,
    media.videoUrl,
    media.imageUrl,
    media.urls?.[0],
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'string' && candidate.startsWith('http')) {
      // If it's a rapidcdn proxy URL, extract the Instagram CDN URL
      if (candidate.includes('rapidcdn.app') && candidate.includes('token=')) {
        const instagramUrl = igscExtractInstagramUrl(candidate);
        if (instagramUrl) {
          return instagramUrl;
        }
      }
      // Otherwise use the URL as-is
      return candidate;
    }
  }
  return null;
}

// Max file size: 50MB
const MAX_FILE_SIZE = 50 * 1024 * 1024;

// Convert buffer to sticker webp
async function igscConvertBufferToStickerWebp(inputBuffer, isAnimated, cropSquare) {
  // Check file size
  if (inputBuffer.length > MAX_FILE_SIZE) {
    throw new Error(
      `File too large: ${(inputBuffer.length / 1024 / 1024).toFixed(2)}MB (max: ${MAX_FILE_SIZE / 1024 / 1024}MB)`,
    );
  }
  const tmpDir = getTempDir();
  const tempInputBase = path.join(
    tmpDir,
    `igs_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  const tempInput = isAnimated ? `${tempInputBase}.mp4` : `${tempInputBase}.jpg`;
  const tempOutput = path.join(
    tmpDir,
    `igs_out_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`,
  );
  const tempFiles = [tempInput, tempOutput];
  try {
    fs.writeFileSync(tempInput, inputBuffer);
    // Image filters
    const vfCropSquareImg = 'crop=min(iw\\,ih):min(iw\\,ih),scale=512:512';
    const vfPadSquareImg =
      'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000';
    let ffmpegCommand;
    if (isAnimated) {
      // For videos/GIFs - aggressive compression from start
      const isLargeVideo = inputBuffer.length > 3 * 1024 * 1024;
      // >3MB threshold lowered
      // Always use max 2 seconds, lower fps, lower quality
      if (cropSquare) {
        ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -t 2 -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=512:512,fps=6" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 25 -compression_level 6 -b:v 60k -max_muxing_queue_size 1024 "${tempOutput}"`;
      } else {
        ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -t 2 -vf "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,fps=6" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 25 -compression_level 6 -b:v 60k -max_muxing_queue_size 1024 "${tempOutput}"`;
      }
    } else {
      // For images - lower quality
      const vf = `${cropSquare ? vfCropSquareImg : vfPadSquareImg},format=rgba`;
      ffmpegCommand = `"${ffmpegPath()}" -y -i "${tempInput}" -vf "${vf}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 60 -compression_level 6 "${tempOutput}"`;
    }
    await new Promise((resolve, reject) => {
      exec(ffmpegCommand, (error, _stdout, _stderr) => {
        if (error) return reject(error);
        resolve();
      });
    });
    // Check file size and re-encode with more aggressive settings if needed
    let webpBuffer = fs.readFileSync(tempOutput);
    // Progressive compression: keep reducing until under 1MB
    let attempts = 0;
    const maxAttempts = 8;
    // Increased attempts
    while (webpBuffer.length > 950 * 1024 && attempts < maxAttempts) {
      attempts++;
      try {
        const tempOutput2 = path.join(
          tmpDir,
          `igs_out${attempts}_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`,
        );
        tempFiles.push(tempOutput2);
        let harsherCmd;
        if (isAnimated) {
          // Progressively reduce more aggressively
          const fps = Math.max(3, 6 - attempts);
          const quality = Math.max(10, 25 - attempts * 3);
          const bitrate = Math.max(30, 60 - attempts * 5);
          const duration = Math.max(0.5, 2 - attempts * 0.25);
          const size = attempts <= 2 ? 512 : attempts <= 4 ? 400 : attempts <= 6 ? 320 : 256;
          if (cropSquare) {
            harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -t ${duration} -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size},fps=${fps}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 -b:v ${bitrate}k -max_muxing_queue_size 1024 "${tempOutput2}"`;
          } else {
            harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -t ${duration} -vf "scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000,fps=${fps}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 -b:v ${bitrate}k -max_muxing_queue_size 1024 "${tempOutput2}"`;
          }
        } else {
          // For images: reduce quality and resolution progressively
          const quality = Math.max(30, 60 - attempts * 5);
          const size =
            attempts === 1
              ? 512
              : attempts === 2
                ? 400
                : attempts === 3
                  ? 320
                  : attempts === 4
                    ? 256
                    : 200;
          const vf = cropSquare
            ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size},format=rgba`
            : `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000,format=rgba`;
          harsherCmd = `"${ffmpegPath()}" -y -i "${tempInput}" -vf "${vf}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${quality} -compression_level 6 "${tempOutput2}"`;
        }
        await new Promise((resolve, reject) => {
          exec(harsherCmd, (error) => (error ? reject(error) : resolve()));
        });
        if (fs.existsSync(tempOutput2)) {
          const newBuffer = fs.readFileSync(tempOutput2);
          webpBuffer = newBuffer;
        }
      } catch (e) {
        // Continue trying even on error
        if (attempts >= maxAttempts) break;
      }
    }
    const img = new (getWebp().Image)();
    await img.load(webpBuffer);
    const json = {
      'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
      'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
      emojis: ['📸'],
    };
    const exifAttr = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]);
    const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([exifAttr, jsonBuffer]);
    exif.writeUIntLE(jsonBuffer.length, 14, 4);
    img.exif = exif;
    let finalBuffer = await img.save(null);
    // Absolute final safety: if still too large, force ultra-mini sticker
    if (finalBuffer.length > 950 * 1024) {
      try {
        // Try progressively smaller sizes until under 1MB
        const sizes = [256, 200, 180, 160, 128];
        for (const size of sizes) {
          const tempOutput3 = path.join(
            tmpDir,
            `igs_mini_${size}_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`,
          );
          tempFiles.push(tempOutput3);
          const vfSmall = cropSquare
            ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size}${isAnimated ? ',fps=3' : ''}`
            : `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000${isAnimated ? ',fps=3' : ''}`;
          const cmdSmall = `"${ffmpegPath()}" -y -i "${tempInput}" ${isAnimated ? '-t 0.5' : ''} -vf "${vfSmall}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${isAnimated ? 15 : 30} -compression_level 6 -b:v 30k -max_muxing_queue_size 1024 "${tempOutput3}"`;
          await new Promise((resolve, reject) => {
            exec(cmdSmall, (error) => (error ? reject(error) : resolve()));
          });
          if (fs.existsSync(tempOutput3)) {
            const smallWebp = fs.readFileSync(tempOutput3);
            const img2 = new (getWebp().Image)();
            await img2.load(smallWebp);
            const json2 = {
              'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
              'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
              emojis: ['📸'],
            };
            const exifAttr2 = Buffer.from([
              0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
              0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
            ]);
            const jsonBuffer2 = Buffer.from(JSON.stringify(json2), 'utf8');
            const exif2 = Buffer.concat([exifAttr2, jsonBuffer2]);
            exif2.writeUIntLE(jsonBuffer2.length, 14, 4);
            img2.exif = exif2;
            const newFinalBuffer = await img2.save(null);
            if (newFinalBuffer.length <= 950 * 1024) {
              finalBuffer = newFinalBuffer;
              break;
            }
          }
        }
      } catch {}
    }
    return finalBuffer;
  } finally {
    // Always cleanup temp files
    tempFiles.forEach((file) => deleteTempFile(file));
  }
}

// Fetch buffer from URL with validation and retry logic
const igscFetchBufferFromUrl = fetchBufferFromUrl;

// Extreme fallback to force very small stickers when needed
async function igscForceMiniSticker(inputBuffer, isVideo, cropSquare) {
  const tmpDir = getTempDir();
  const tempFiles = [];
  try {
    // Try multiple sizes progressively
    for (const size of [256, 200, 180, 160]) {
      const tempInput = path.join(tmpDir, `mini_${size}_${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`);
      const tempOutput = path.join(tmpDir, `mini_out_${size}_${Date.now()}.webp`);
      tempFiles.push(tempInput, tempOutput);
      try {
        fs.writeFileSync(tempInput, inputBuffer);
        const vf = cropSquare
          ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${size}:${size}${isVideo ? ',fps=3' : ''}`
          : `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000${isVideo ? ',fps=3' : ''}`;
        const cmd = `"${ffmpegPath()}" -y -i "${tempInput}" ${isVideo ? '-t 0.5' : ''} -vf "${vf}" -c:v libwebp -preset default -loop 0 -pix_fmt yuva420p -quality ${isVideo ? 15 : 30} -compression_level 6 -b:v 30k "${tempOutput}"`;
        await new Promise((resolve, reject) => {
          exec(cmd, (error) => (error ? reject(error) : resolve()));
        });
        if (fs.existsSync(tempOutput)) {
          const smallWebp = fs.readFileSync(tempOutput);
          if (smallWebp.length <= 950 * 1024) {
            // Add metadata
            const img = new (getWebp().Image)();
            await img.load(smallWebp);
            const json = {
              'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
              'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
              emojis: ['📸'],
            };
            const exifAttr = Buffer.from([
              0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
              0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
            ]);
            const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
            const exif = Buffer.concat([exifAttr, jsonBuffer]);
            exif.writeUIntLE(jsonBuffer.length, 14, 4);
            img.exif = exif;
            const finalBuffer = await img.save(null);
            return finalBuffer;
          }
        }
      } catch (e) {
        // Continue to next size
      }
    }
    return null;
  } finally {
    // Always cleanup temp files
    tempFiles.forEach((file) => deleteTempFile(file));
  }
}

// Main command handler
async function igscIgsCommand(sock, msg, args, extra, crop = false) {
  try {
    const text =
      msg.message?.conversation || msg.message?.extendedTextMessage?.text || args.join(' ');
    const urlMatch = text.match(/https?:\/\/\S+/);
    if (!urlMatch) {
      return extra.reply(`Send an Instagram post/reel link.\nUsage:\n.igs <url>\n.igsc <url>`);
    }
    await sock.sendMessage(extra.from, {
      react: {
        text: '📥',
        key: msg.key,
      },
    });
    const downloadData = await getIgdl()(urlMatch[0]).catch(() => null);
    if (!downloadData || !downloadData.data) {
      return extra.reply('❌ Failed to fetch media from Instagram link.');
    }
    // Get all media items from scraper - process in order without URL deduplication
    // The scraper returns items in sequence, so we should process them as-is
    const mediaData = downloadData.data || [];
    const rawItems = mediaData.filter((m) => m && igscPickMediaUrl(m));
    // #region agent log
    const extractedUrls = rawItems.slice(0, 3).map((m, i) => igscPickMediaUrl(m));
    console.log(
      `[DEBUG] Extracted ${rawItems.length} items. First 3 URLs after extraction:`,
      extractedUrls.map((u, i) => `Item${i + 1}=${u?.substring(0, 80)}`),
    );
    fetch('http://127.0.0.1:7242/ingest/44c87b60-b6ab-47d5-9224-5cb012ce57ee', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        location: 'igsc.js:430',
        message: 'Items extracted',
        data: {
          totalItems: mediaData.length,
          filteredItems: rawItems.length,
          firstFewUrls: extractedUrls.map((u) => u?.substring(0, 80)),
        },
        timestamp: Date.now(),
        sessionId: 'debug-session',
        runId: 'run2',
        hypothesisId: 'E',
      }),
    }).catch(() => {});
    // #endregion

    // Limit to maximum 10 items for stickers
    const mediaToDownload = rawItems.slice(0, 10);
    if (mediaToDownload.length === 0) {
      return extra.reply(
        '❌ No valid media found to download. This might be a private post or the scraper failed.',
      );
    }
    let successCount = 0;
    let failCount = 0;
    const seenHashes = new Set();
    // Track content hashes to prevent sending duplicates

    // Download all media and convert to stickers (SAME LOOP STRUCTURE AS .ig)
    for (let i = 0; i < mediaToDownload.length; i++) {
      try {
        const media = mediaToDownload[i];
        // Pick the best URL from media object
        const mediaUrl = igscPickMediaUrl(media);
        if (!mediaUrl) {
          failCount++;
          continue;
        }
        // Check if URL ends with common video extensions (SAME AS .ig)
        const isVideo =
          /\.(mp4|mov|avi|mkv|webm)$/i.test(mediaUrl) ||
          media.type === 'video' ||
          urlMatch[0].includes('/reel/') ||
          urlMatch[0].includes('/tv/');
        // Download buffer from URL (we need to convert to sticker, unlike .ig which sends URL directly)
        const buffer = await igscFetchBufferFromUrl(mediaUrl, i);
        // Check if we've already sent this exact content (by hash)
        const contentHash = crypto.createHash('md5').update(buffer).digest('hex');
        // #region agent log
        console.log(
          `[DEBUG] Item ${i + 1}: Hash=${contentHash.substring(0, 8)}, size=${buffer.length}, isDuplicate=${seenHashes.has(contentHash)}`,
        );
        fetch('http://127.0.0.1:7242/ingest/44c87b60-b6ab-47d5-9224-5cb012ce57ee', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            location: 'igsc.js:465',
            message: 'Hash check',
            data: {
              item: i + 1,
              hash: contentHash.substring(0, 8),
              bufferSize: buffer.length,
              seenHashesCount: seenHashes.size,
              isDuplicate: seenHashes.has(contentHash),
            },
            timestamp: Date.now(),
            sessionId: 'debug-session',
            runId: 'run2',
            hypothesisId: 'F',
          }),
        }).catch(() => {});
        // #endregion

        if (seenHashes.has(contentHash)) {
          // Skip sending duplicate content, but continue processing other items
          continue;
        }
        seenHashes.add(contentHash);
        // Convert buffer to sticker
        let stickerBuffer = await igscConvertBufferToStickerWebp(buffer, isVideo, crop);
        // Ensure final size under 1MB; keep trying until it works
        let finalSticker = stickerBuffer;
        if (finalSticker.length > 950 * 1024) {
          try {
            const fallback = await igscForceMiniSticker(buffer, isVideo, crop);
            if (fallback) {
              finalSticker = fallback;
            }
          } catch (e) {
            // Silently continue
          }
        }
        // If still too large, try one more ultra-aggressive compression
        if (finalSticker.length > 950 * 1024) {
          const tmpDir = getTempDir();
          const tempInput2 = path.join(
            tmpDir,
            `ultra_${Date.now()}_${i}.${isVideo ? 'mp4' : 'jpg'}`,
          );
          const tempOutputUltra = path.join(tmpDir, `ultra_out_${Date.now()}_${i}.webp`);
          const ultraTempFiles = [tempInput2, tempOutputUltra];
          try {
            fs.writeFileSync(tempInput2, buffer);
            const ultraSize = 180;
            const vfUltra = crop
              ? `crop=min(iw\\,ih):min(iw\\,ih),scale=${ultraSize}:${ultraSize}${isVideo ? ',fps=3' : ''}`
              : `scale=${ultraSize}:${ultraSize}:force_original_aspect_ratio=decrease,pad=${ultraSize}:${ultraSize}:(ow-iw)/2:(oh-ih)/2:color=#00000000${isVideo ? ',fps=3' : ''}`;
            const ultraCmd = `"${ffmpegPath()}" -y -i "${tempInput2}" ${isVideo ? '-t 0.5' : ''} -vf "${vfUltra}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality ${isVideo ? 12 : 25} -compression_level 6 -b:v 25k -max_muxing_queue_size 1024 "${tempOutputUltra}"`;
            await new Promise((resolve, reject) => {
              exec(ultraCmd, (error) => (error ? reject(error) : resolve()));
            });
            if (fs.existsSync(tempOutputUltra)) {
              const ultraWebp = fs.readFileSync(tempOutputUltra);
              const imgUltra = new (getWebp().Image)();
              await imgUltra.load(ultraWebp);
              const jsonUltra = {
                'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
                'sticker-pack-name': database.getBotSetting('packname') || 'Made by',
                emojis: ['📸'],
              };
              const exifAttrUltra = Buffer.from([
                0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
                0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
              ]);
              const jsonBufferUltra = Buffer.from(JSON.stringify(jsonUltra), 'utf8');
              const exifUltra = Buffer.concat([exifAttrUltra, jsonBufferUltra]);
              exifUltra.writeUIntLE(jsonBufferUltra.length, 14, 4);
              imgUltra.exif = exifUltra;
              finalSticker = await imgUltra.save(null);
            }
          } catch (e) {
            // Silently continue
          } finally {
            // Always cleanup ultra temp files
            ultraTempFiles.forEach((file) => deleteTempFile(file));
          }
        }
        // Send the sticker (even if slightly over, WhatsApp might accept it)
        try {
          await sock.sendMessage(
            extra.from,
            {
              sticker: finalSticker,
            },
            {
              quoted: msg,
            },
          );
          successCount++;
        } catch (sendErr) {
          failCount++;
        }
        // Add small delay between downloads to prevent rate limiting (SAME AS .ig)
        if (i < mediaToDownload.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      } catch (mediaError) {
        failCount++;
      }
    }
  } catch (err) {
    console.error('Error in igsc command:', err);
    await extra.reply('❌ Failed to create sticker from Instagram link.');
  }
}

// Helpers for .ig

// Store processed message IDs to prevent duplicates
const instagramProcessedMessages = new Set();

// Function to extract unique media URLs with simple deduplication
const instagramExtractUniqueMedia = extractUniqueMedia;

// Function to validate media URL

// Helpers for .l2

const API_URL = 'https://apis.xcasper.space/api/search/google-lyrics';

const MAX_QUERY_LENGTH = 200;

const MAX_LYRICS_LENGTH = 3500;

// Helpers for .pint

// Store processed message IDs to prevent duplicates
const pinterestProcessedMessages = new Set();

// Helpers for .yta2

// yt-search has no timeout of its own and used to block .play
// unbounded (twice, with an 800ms gap). Cap each attempt at 9s, cache
// results 10 min (max 50 small entries), and share one in-flight
// search between concurrent identical queries.
const ytSearchCache = new Map();
const ytSearchInFlight = new Map();
const YT_SEARCH_TTL_MS = 10 * 60 * 1000;
const YT_SEARCH_TIMEOUT_MS = 9000;

async function searchYouTube(query) {
  const key = typeof query === 'string' ? query.trim().toLowerCase() : JSON.stringify(query);
  const hit = ytSearchCache.get(key);
  if (hit && Date.now() - hit.at < YT_SEARCH_TTL_MS) return hit.result;
  if (ytSearchInFlight.has(key)) return ytSearchInFlight.get(key);
  const run = (async () => {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await Promise.race([
          getYts()(query),
          new Promise((_, reject) => {
            const timer = setTimeout(
              () => reject(new Error('YouTube search timed out')),
              YT_SEARCH_TIMEOUT_MS,
            );
            if (timer.unref) timer.unref();
          }),
        ]);
        const trimmed = Array.isArray(result?.videos)
          ? { ...result, videos: result.videos.slice(0, 10) }
          : result;
        ytSearchCache.delete(key);
        ytSearchCache.set(key, { result: trimmed, at: Date.now() });
        while (ytSearchCache.size > 50) {
          ytSearchCache.delete(ytSearchCache.keys().next().value);
        }
        return trimmed;
      } catch (error) {
        lastError = error;
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    throw lastError || new Error('YouTube search failed');
  })();
  ytSearchInFlight.set(key, run);
  run.then(
    () => ytSearchInFlight.delete(key),
    () => ytSearchInFlight.delete(key),
  );
  return run;
}

// Helpers for .porn

const {
  getInput: pornGetInput,
  isHttpUrl: pornIsHttpUrl,
  safeFileName: pornSafeFileName,
  downloadVideoBuffer: pornDownloadVideoBuffer,
  fetchXvideos: pornFetchXvideos,
  fetchXhamster: pornFetchXhamster,
  searchXvideos: pornSearchXvideos,
} = adultVideoHelpers;

function detectSite(url) {
  if (/xvideos\.com/i.test(url)) return 'xvideos';
  if (/xhamster\.(com|desi)/i.test(url)) return 'xhamster';
  return null;
}

// Helpers for .ptv

const MAX_DURATION = 60;

// seconds — WhatsApp PTV cap
const SIZE = 480;

// square edge in pixels

// Probe a video file's duration in seconds via ffmpeg
function probeDuration(filePath) {
  return new Promise((resolve) => {
    execFile(ffmpegPath(), ['-i', filePath], (_err, _stdout, stderr) => {
      const m = (stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!m) return resolve(0);
      resolve(+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
    });
  });
}

// Helpers for .sha

const execAsync = promisify(exec);

// unwrap wrapped messages (ephemeral / viewOnce / etc.)
function unwrapMessage(message) {
  let m = message;
  for (let i = 0; i < 5 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message ||
      m.editedMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

// extract button response id + display text from any known format
function extractButtonResponse(rawMessage) {
  const m = unwrapMessage(rawMessage);
  if (!m)
    return {
      id: null,
      text: null,
    };
  if (m.buttonsResponseMessage) {
    return {
      id: m.buttonsResponseMessage.selectedButtonId || null,
      text: m.buttonsResponseMessage.selectedDisplayText || null,
    };
  }
  if (m.templateButtonReplyMessage) {
    return {
      id: m.templateButtonReplyMessage.selectedId || null,
      text: m.templateButtonReplyMessage.selectedDisplayText || null,
    };
  }
  if (m.interactiveResponseMessage) {
    const nf = m.interactiveResponseMessage.nativeFlowResponseMessage;
    if (nf?.paramsJson) {
      try {
        const p = JSON.parse(nf.paramsJson);
        return {
          id: p.id || null,
          text: p.display_text || m.interactiveResponseMessage.body?.text || null,
        };
      } catch {}
    }
    return {
      id: null,
      text: m.interactiveResponseMessage.body?.text || null,
    };
  }
  if (m.listResponseMessage) {
    return {
      id: m.listResponseMessage.singleSelectReply?.selectedRowId || null,
      text: m.listResponseMessage.title || null,
    };
  }
  return {
    id: null,
    text: null,
  };
}

// ffmpeg: extract 15s mono MP3 clip
async function extractAudioClip(buffer, durationSec = 15) {
  const tmpDir = path.join(process.cwd(), 'tmp', 'shazam');
  if (!fs.existsSync(tmpDir))
    fs.mkdirSync(tmpDir, {
      recursive: true,
    });
  const ts = Date.now();
  const inputPath = path.join(tmpDir, `shazam_in_${ts}.ogg`);
  const outputPath = path.join(tmpDir, `shazam_out_${ts}.mp3`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await execAsync(
      `"${ffmpegPath()}" -v quiet -nostats -i "${inputPath}" -t ${durationSec} -ar 44100 -ac 1 -b:a 128k -y "${outputPath}"`,
      {
        timeout: 30000,
      },
    );
    const result = fs.readFileSync(outputPath);
    try {
      fs.unlinkSync(inputPath);
    } catch {}
    try {
      fs.unlinkSync(outputPath);
    } catch {}
    return result;
  } catch {
    try {
      fs.unlinkSync(inputPath);
    } catch {}
    return buffer;
  }
}

// ffmpeg: convert MP3 buffer to OGG/Opus (WhatsApp voice note)
async function convertToOpus(buffer) {
  const tmpDir = path.join(os.tmpdir(), 'shazam_opus');
  if (!fs.existsSync(tmpDir))
    fs.mkdirSync(tmpDir, {
      recursive: true,
    });
  const ts = Date.now();
  const inputPath = path.join(tmpDir, `in_${ts}.mp3`);
  const outputPath = path.join(tmpDir, `out_${ts}.ogg`);
  fs.writeFileSync(inputPath, buffer);
  try {
    await execAsync(
      `"${ffmpegPath()}" -v quiet -nostats -i "${inputPath}" -c:a libopus -b:a 64k -ac 1 -ar 48000 -f ogg -y "${outputPath}"`,
      {
        timeout: 60000,
      },
    );
    return fs.readFileSync(outputPath);
  } finally {
    try {
      fs.unlinkSync(inputPath);
    } catch {}
    try {
      fs.unlinkSync(outputPath);
    } catch {}
  }
}

// multi-API song identification
async function identifySong(audioBuffer) {
  const identifyApis = [
    {
      name: 'AudD',
      identify: async (buf) => {
        const base64 = buf.toString('base64');
        const res = await axios.post(
          'https://api.audd.io/',
          {
            audio: base64,
            return: 'apple_music,spotify',
            api_token: 'test',
          },
          {
            timeout: 30000,
          },
        );
        if (res.data?.status === 'success' && res.data?.result) {
          const r = res.data.result;
          return {
            title: r.title || 'Unknown',
            artist: r.artist || 'Unknown',
            album: r.album || '',
            releaseDate: r.release_date || '',
            label: r.label || '',
            timecode: r.timecode || '',
            songLink: r.song_link || '',
            spotify: r.spotify?.external_urls?.spotify || '',
            appleMusic: r.apple_music?.url || '',
          };
        }
        return null;
      },
    },
    {
      name: 'Keith Shazam',
      identify: async (buf) => {
        const form = new (getFormData())();
        form.append('file', buf, {
          filename: 'audio.mp3',
          contentType: 'audio/mpeg',
        });
        const res = await axios.post(
          'https://apiskeith2-production-ec66.up.railway.app/ai/shazam',
          form,
          {
            headers: form.getHeaders(),
            timeout: 30000,
          },
        );
        const r = res.data?.result || res.data;
        if (r && (r.title || r.track)) {
          return {
            title: r.title || r.track?.title || 'Unknown',
            artist: r.artist || r.track?.subtitle || 'Unknown',
            album: r.album || r.track?.sections?.[0]?.metadata?.[0]?.text || '',
            releaseDate: r.release_date || '',
            label: r.label || '',
            songLink: r.url || r.track?.url || '',
            spotify: '',
            appleMusic: '',
          };
        }
        return null;
      },
    },
    {
      name: 'Ryzen Shazam',
      identify: async (buf) => {
        const form = new (getFormData())();
        form.append('file', buf, {
          filename: 'audio.mp3',
          contentType: 'audio/mpeg',
        });
        const res = await axios.post('https://api.ryzendesu.vip/api/ai/shazam', form, {
          headers: form.getHeaders(),
          timeout: 30000,
        });
        const r = res.data?.result || res.data;
        if (r && (r.title || r.track)) {
          return {
            title: r.title || r.track?.title || 'Unknown',
            artist: r.artist || r.track?.subtitle || 'Unknown',
            album: r.album || '',
            releaseDate: '',
            label: '',
            songLink: r.url || '',
            spotify: '',
            appleMusic: '',
          };
        }
        return null;
      },
    },
  ];
  for (const api of identifyApis) {
    try {
      const result = await api.identify(audioBuffer);
      if (result) {
        return result;
      }
    } catch (err) {
      console.log(`[SHAZAM] ${api.name} failed: ${err.message}`);
    }
  }
  return null;
}

// resolve quoted media
function resolveQuotedMsg(msg) {
  const inner = unwrapMessage(msg.message) || {};
  const ctx =
    inner.extendedTextMessage?.contextInfo ||
    inner.audioMessage?.contextInfo ||
    inner.videoMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  return {
    key: {
      remoteJid: msg.key.remoteJid,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: ctx.quotedMessage,
  };
}

function getMediaType(msgObj) {
  const m = unwrapMessage(msgObj?.message) || {};
  if (m.audioMessage)
    return {
      type: 'audio',
      ext: 'ogg',
    };
  if (m.videoMessage)
    return {
      type: 'video',
      ext: 'mp4',
    };
  return null;
}

// YouTube search
async function shazamSearchYouTube(query) {
  const result = await getYts()(`${query} official audio`);
  if (!result?.videos?.length) throw new Error('No YouTube results found');
  return result.videos[0];
}

// YouTube audio download (via Supreme API)
async function shazamDownloadAudio(videoUrl) {
  const res = await MediaAPIs.getSupremeYouTubeAudioByUrl(videoUrl);
  if (res?.download)
    return {
      result: res.download,
      title: res.title,
    };
  throw new Error('Supreme API returned no audio download URL');
}

function shazamSafeFileName(str) {
  return (
    String(str)
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'song'
  );
}

// Helpers for .snap

const snapchatUserAgent =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

function isValidSnapchatUrl(url) {
  return /^https?:\/\/(?:www\.)?snapchat\.com\/spotlight\/[a-zA-Z0-9_-]+/i.test(url);
}

async function getDownloadUrl(url) {
  const services = [
    async () => {
      const response = await axios.get('https://api.tiklydown.eu.org/api/download', {
        params: {
          url,
        },
        timeout: 15000,
      });
      return response.data?.videoUrl;
    },
    async () => {
      const response = await axios.post(
        'https://ssstik.io/api',
        {
          url,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        },
      );
      return response.data?.downloadUrl;
    },
    async () => {
      const response = await axios.get('https://savetik.co/api/ajaxSearch', {
        params: {
          text: url,
          lang: 'en',
        },
        timeout: 15000,
      });
      return response.data?.links?.[0]?.a;
    },
    async () => {
      const response = await axios.get('https://www.tikwm.com/api/', {
        params: {
          url,
          hd: 1,
        },
        timeout: 15000,
      });
      return response.data?.data?.play;
    },
    async () => {
      const response = await axios.get(
        'https://api16-normal-c-useast1a.tiktokv.com/aweme/v1/feed/',
        {
          params: {
            aweme_id: url.split('/').pop().split('?')[0],
          },
          headers: {
            'User-Agent': 'TikTok 26.2.0 rv:262018 (iPhone; iOS 14.4.2; en_US) Cronet',
          },
          timeout: 15000,
        },
      );
      return response.data?.aweme_list?.[0]?.video?.play_addr?.url_list?.[0];
    },
    async () => {
      const response = await axios.post(
        'https://musicallydown.com/download',
        `video_url=${encodeURIComponent(url)}`,
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': snapchatUserAgent,
          },
          timeout: 15000,
        },
      );
      const match = String(response.data).match(/href=["']([^"']+\.mp4[^"']*)["']/i);
      return match?.[1] ? new URL(match[1], 'https://musicallydown.com').href : null;
    },
  ];
  for (const service of services) {
    try {
      const downloadUrl = await service();
      if (downloadUrl) return downloadUrl;
    } catch {
      // Try the next provider.
    }
  }
  return null;
}

async function downloadVideo(url) {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 60000,
    maxRedirects: 5,
    maxContentLength: 48 * 1024 * 1024,
    maxBodyLength: 48 * 1024 * 1024,
    headers: {
      'User-Agent': snapchatUserAgent,
      Accept: 'video/mp4,video/*;q=0.9,*/*;q=0.8',
    },
  });
  const buffer = Buffer.from(response.data);
  if (buffer.length < 5000) throw new Error('Received invalid or empty video data');
  return buffer;
}

// Helpers for .play

const songSearchYouTube = searchYouTube;

// Shared .play/.play2 fast path: cached search (or, for a URL, the
// title lookup runs in the background instead of blocking the
// download), then MediaAPIs.getYouTubeAudioFast — primary Supreme
// first, CypherX hedged in after 20s / on failure, one buffer back.
// Throws error.userText for bad input / no results; download failures
// carry error.cypherTried + error.fallbackUrl for the caller.
async function resolvePlayAudio(searchQuery, extra) {
  let videoUrl;
  let title = null;
  let metaTitle = null;
  if (/^https?:\/\//i.test(searchQuery)) {
    const videoId = MediaAPIs.extractYouTubeId(searchQuery);
    if (!videoId) {
      const error = new Error('invalid YouTube URL');
      error.userText = '❌ Please provide a valid YouTube video URL or a song name.';
      throw error;
    }
    videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    // Optional title only — never block the download on it.
    searchYouTube({ videoId })
      .then((metadata) => {
        if (typeof metadata?.title === 'string') metaTitle = metadata.title;
      })
      .catch(() => {});
  } else {
    const searchResult = await songSearchYouTube(searchQuery);
    const videos = Array.isArray(searchResult?.videos) ? searchResult.videos : [];
    const video = videos.find(
      (item) => item && typeof item.url === 'string' && MediaAPIs.extractYouTubeId(item.url),
    );
    if (!video) {
      const error = new Error('no songs found');
      error.userText = '❌ No songs found for that search.';
      throw error;
    }
    videoUrl = video.url;
    title = typeof video.title === 'string' ? video.title.trim() : null;
  }
  try {
    const result = await MediaAPIs.getYouTubeAudioFast(videoUrl, {
      ...(typeof extra?.__cypherxHttpGet === 'function'
        ? { fallbackHttpGet: extra.__cypherxHttpGet }
        : {}),
      ...(extra?.__playFastOptions || {}),
    });
    return {
      buffer: result.buffer,
      title: title || metaTitle || result.title || 'Unknown Title',
      videoUrl,
      source: result.source,
    };
  } catch (error) {
    error.fallbackUrl = videoUrl;
    error.fallbackTitle = title || metaTitle;
    throw error;
  }
}

const safePlayTitle = (title) =>
  String(title || 'Unknown Title')
    .replace(/[^\w\s\-()]/g, '')
    .trim()
    .slice(0, 100) || 'audio';

// Helpers for .sc

const RETRY_DELAY = 3000;

const MAX_RESULTS = 5;

const BASE = 'https://api.nexray.eu.cc';

// Helpers

function extractButtonResponseId(msg) {
  return (
    msg.message?.buttonsResponseMessage?.selectedButtonId ||
    msg.message?.templateButtonReplyMessage?.selectedId ||
    msg.message?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson ||
    null
  );
}

function getResponseSender(msg) {
  return msg.key?.participant || msg.key?.remoteJid;
}

function isSoundCloudUrl(text) {
  return /https?:\/\/(www\.|m\.)?soundcloud\.com\/[^\s]+/i.test(text);
}

async function withRetry(fn, retries = 3, delayMs = RETRY_DELAY) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const isBusy =
        e.message?.toLowerCase().includes('busy') || e.message?.toLowerCase().includes('try again');
      if (i < retries - 1 && isBusy) {
        await new Promise((r) => setTimeout(r, delayMs));
      } else if (!isBusy) {
        throw e;
      }
    }
  }
  throw lastErr;
}

/**
 * Search SoundCloud
 * Response: { status, result: [ { id, title, url, duration, thumbnail,
 *             author: { name, url }, like_count, play_count, release_date } ] }
 */
async function searchSoundCloud(query) {
  return withRetry(async () => {
    const res = await axios.get(`${BASE}/search/soundcloud?q=${encodeURIComponent(query)}`, {
      timeout: 15000,
    });
    if (!res.data?.status || !Array.isArray(res.data?.result) || !res.data.result.length) {
      throw new Error('No results found');
    }
    return res.data.result.slice(0, MAX_RESULTS);
  });
}

/**
 * Download SoundCloud track by its URL
 * Response: { status, result: { title, download_url, thumbnail, duration, ... } }
 */
async function downloadSoundCloud(trackUrl) {
  return withRetry(async () => {
    console.log('[soundcloud] downloading:', trackUrl);
    const res = await axios.get(
      `${BASE}/downloader/soundcloud?url=${encodeURIComponent(trackUrl)}`,
      {
        timeout: 30000,
      },
    );
    const result = res.data?.result;
    if (!res.data?.status || !result?.download_url) {
      throw new Error('Download API returned no URL');
    }
    console.log('[soundcloud] delivering:', result.title);
    return {
      downloadUrl: result.download_url,
      title: result.title || '',
      thumbnail: result.thumbnail || '',
      duration: result.duration || '',
    };
  });
}

/**
 * Track-selection buttons — one per search result
 * ID: <prefix>sctrack_<index>_<dateNow>
 */
function getTrackButtons(tracks, dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return tracks.map((track, i) => ({
    id: `${prefix}sctrack_${i}_${dateNow}`,
    text: `${i + 1}. ${track.title.substring(0, 22)}${track.title.length > 22 ? '…' : ''}`,
  }));
}

/**
 * Format buttons after a track is chosen
 * ID: <prefix>scfmt_<format>_<dateNow>
 */
function getFormatButtons(dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return [
    {
      id: `${prefix}scfmt_audio_${dateNow}`,
      text: '🎶 Audio',
    },
    {
      id: `${prefix}scfmt_audiodoc_${dateNow}`,
      text: '📄 Audio Document',
    },
  ];
}

// Helpers for .sp

const spotifyRetryDelay = 3000;

// Helpers

async function spotifyWithRetry(fn, retries = 3, delayMs = spotifyRetryDelay) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const isBusy =
        e.message?.toLowerCase().includes('busy') || e.message?.toLowerCase().includes('try again');
      if (i < retries - 1 && isBusy) {
        await new Promise((r) => setTimeout(r, delayMs));
      } else if (!isBusy) {
        throw e;
      }
    }
  }
  throw lastErr;
}

/**
 * Search Spotify — returns the top track
 */
async function searchSpotify(query) {
  return spotifyWithRetry(async () => {
    const res = await axios.get(
      `https://api.nexray.eu.cc/search/spotify?q=${encodeURIComponent(query)}`,
      {
        timeout: 15000,
      },
    );
    if (!res.data?.status || !Array.isArray(res.data?.result) || !res.data.result.length) {
      throw new Error('No results found');
    }
    return res.data.result[0];
  });
}

/**
 * Download by query
 * Resolves to: { downloadUrl, title, artist, album, duration, thumbnail }
 */
async function downloadSpotify(exactQuery, signal) {
  return spotifyWithRetry(async () => {
    const res = await axios.get(
      `https://api.nexray.eu.cc/downloader/spotifyplay?q=${encodeURIComponent(exactQuery)}`,
      {
        timeout: 30000,
        ...(signal ? { signal } : {}),
      },
    );
    const result = res.data?.result;
    if (!res.data?.status || !result?.download_url) {
      throw new Error('Download API returned no URL');
    }
    return {
      downloadUrl: result.download_url,
      title: result.title || '',
      artist: result.artist || '',
      album: result.album || '',
      duration: result.duration || '',
      thumbnail: result.thumbnail || '',
    };
  });
}

// Try "Artist - Title", then title only, then the raw user query —
// staggered 7s apart and raced (first success wins, losers aborted)
// instead of up to 3 sequential 90s attempts.
async function resolveDownload(track, rawQuery) {
  const attempts = [...new Set([`${track.artist} - ${track.title}`, `${track.title}`, rawQuery])];
  return new Promise((resolve, reject) => {
    const controllers = attempts.map(() => new AbortController());
    let started = 0;
    let failed = 0;
    let lastErr;
    let done = false;
    const timer = setInterval(() => startNext(), 7000);
    if (timer.unref) timer.unref();
    function startNext() {
      if (done || started >= attempts.length) return;
      const index = started++;
      downloadSpotify(attempts[index], controllers[index].signal).then(
        (value) => {
          if (done) return;
          done = true;
          clearInterval(timer);
          controllers.forEach((c, i) => { if (i !== index) c.abort(); });
          resolve(value);
        },
        (e) => {
          lastErr = e;
          failed += 1;
          if (done) return;
          if (failed >= attempts.length) {
            done = true;
            clearInterval(timer);
            reject(lastErr);
          } else {
            startNext();
          }
        },
      );
    }
    startNext();
  });
}

// Helpers for .sp2

const spotify2RetryDelay = 3000;

const spotify2MaxResults = 5;

// Helpers

const spotify2ExtractButtonResponseId = extractButtonResponseId;

function spotify2GetResponseSender(msg) {
  return msg.key?.participant || msg.key?.remoteJid;
}

async function spotify2WithRetry(fn, retries = 3, delayMs = spotify2RetryDelay) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const isBusy =
        e.message?.toLowerCase().includes('busy') || e.message?.toLowerCase().includes('try again');
      if (i < retries - 1 && isBusy) {
        await new Promise((r) => setTimeout(r, delayMs));
      } else if (!isBusy) {
        throw e;
      }
    }
  }
  throw lastErr;
}

async function spotify2SearchSpotify(query) {
  return spotify2WithRetry(async () => {
    const res = await axios.get(
      `https://api.nexray.eu.cc/search/spotify?q=${encodeURIComponent(query)}`,
      {
        timeout: 15000,
      },
    );
    if (!res.data?.status || !Array.isArray(res.data?.result) || !res.data.result.length) {
      throw new Error('No results found');
    }
    return res.data.result.slice(0, spotify2MaxResults);
  });
}

async function spotify2DownloadSpotify(spotifyUrl) {
  return spotify2WithRetry(async () => {
    const res = await axios.get(
      `https://api.nexray.eu.cc/downloader/spotifyplay?q=${encodeURIComponent(spotifyUrl)}`,
      {
        timeout: 30000,
      },
    );
    const result = res.data?.result;
    if (!res.data?.status || !result?.download_url) {
      throw new Error('Download API returned no URL');
    }
    return {
      downloadUrl: result.download_url,
      title: result.title || '',
      artist: result.artist || '',
      album: result.album || '',
      duration: result.duration || '',
      thumbnail: result.thumbnail || '',
    };
  });
}

function spotify2GetTrackButtons(tracks, dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return tracks.map((track, i) => ({
    id: `${prefix}sptrack_${i}_${dateNow}`,
    text: `${i + 1}. ${track.title.substring(0, 22)}${track.title.length > 22 ? '…' : ''}`,
  }));
}

function spotify2GetFormatButtons(dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return [
    {
      id: `${prefix}spfmt_audio_${dateNow}`,
      text: '🎶 Audio',
    },
    {
      id: `${prefix}spfmt_audiodoc_${dateNow}`,
      text: '📄 Audio Document',
    },
  ];
}

// Helpers for .tt2

const tiktokProcessedMessages = new Set();

const tiktokPattern = /https?:\/\/(?:(?:www|vm|vt|m)\.)?tiktok\.com\/\S+/i;

// Helpers for .tt

const ttProcessedMessages = new Set();

const ttTiktokPattern = /https?:\/\/(?:(?:www|vm|vt|m)\.)?tiktok\.com\/\S+/i;

// Helpers for .tw

const twitterRetryDelay = 3000;

const twitterBASE = 'https://api.hostify.indevs.in';

// Helpers

const twitterExtractButtonResponseId = extractButtonResponseId;

function twitterGetResponseSender(msg) {
  return msg.key?.participant || msg.key?.remoteJid;
}

function isTwitterUrl(text) {
  return /https?:\/\/(www\.)?(twitter\.com|x\.com)\/[^\s]+/i.test(text);
}

async function twitterWithRetry(fn, retries = 3, delayMs = twitterRetryDelay) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const isBusy =
        e.message?.toLowerCase().includes('busy') || e.message?.toLowerCase().includes('try again');
      if (i < retries - 1 && isBusy) {
        await new Promise((r) => setTimeout(r, delayMs));
      } else if (!isBusy) {
        throw e;
      }
    }
  }
  throw lastErr;
}

/**
 * Fetch Twitter/X media info
 * Returns: { title, results: [{ id, type, thumbnail, url, proxy_link }] }
 */
async function fetchTwitterMedia(twitterUrl) {
  return twitterWithRetry(async () => {
    console.log('[twitter] fetching:', twitterUrl);
    const res = await axios.get(`${twitterBASE}/api/downloader/x`, {
      params: {
        url: twitterUrl,
      },
      timeout: 60000,
    });
    if (!res.data?.success || !res.data?.result?.success) {
      throw new Error('API returned success: false');
    }
    const r = res.data.result;
    if (!Array.isArray(r.results) || !r.results.length) {
      throw new Error('No media found in this tweet');
    }
    console.log('[twitter] found', r.results.length, 'media item(s):', r.title);
    return {
      title: r.title || '',
      results: r.results,
    };
  });
}

/**
 * Quality/item selection buttons — one per result item
 * ID: <prefix>tw_item_<index>_<dateNow>
 */
function getItemButtons(results, dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return results.map((item, i) => ({
    id: `${prefix}tw_item_${i}_${dateNow}`,
    text: `${item.type === 'video' ? '🎬' : '🖼️'} ${item.type === 'video' ? 'Video' : 'Image'} #${item.id}`,
  }));
}

/**
 * Send-as buttons for video
 * ID: <prefix>tw_vfmt_<format>_<index>_<dateNow>
 */
function getVideoFormatButtons(index, dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return [
    {
      id: `${prefix}tw_vfmt_video_${index}_${dateNow}`,
      text: '🎬 Video',
    },
    {
      id: `${prefix}tw_vfmt_videodoc_${index}_${dateNow}`,
      text: '📄 Video Document',
    },
  ];
}

/**
 * Send-as buttons for image
 * ID: <prefix>tw_ifmt_<format>_<index>_<dateNow>
 */
function getImageFormatButtons(index, dateNow) {
  const prefix = database.getBotSetting('prefix') || '.';
  return [
    {
      id: `${prefix}tw_ifmt_image_${index}_${dateNow}`,
      text: '🖼️ Image',
    },
    {
      id: `${prefix}tw_ifmt_imagedoc_${index}_${dateNow}`,
      text: '📄 Image Document',
    },
  ];
}

// Shared download + send helper

async function downloadAndSend({ sock, from, msg, item, title, fmtId, prefix, dateNow }) {
  const isVideo = item.type === 'video';
  // Parse format type from button ID
  // Video ID: tw_vfmt_<video|videodoc>_<index>_<dateNow>
  // Image ID: tw_ifmt_<image|imagedoc>_<index>_<dateNow>
  const parts = fmtId.replace(prefix, '').split('_');
  const formatType = parts[2];
  // video | videodoc | image | imagedoc

  const ext = isVideo ? 'mp4' : 'jpg';
  const tempDir = path.join(__dirname, 'temp');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
  const filePath = path.join(tempDir, `tw_${dateNow}.${ext}`);
  // Try direct URL first, fall back to proxy_link
  let downloadUrl = item.url;
  try {
    const stream = await axios({
      method: 'get',
      url: downloadUrl,
      responseType: 'stream',
      timeout: 120000,
    });
    const writer = fs.createWriteStream(filePath);
    stream.data.pipe(writer);
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });
  } catch {
    console.warn('[twitter] direct URL failed, trying proxy_link');
    downloadUrl = item.proxy_link;
    const stream = await axios({
      method: 'get',
      url: downloadUrl,
      responseType: 'stream',
      timeout: 120000,
    });
    const writer = fs.createWriteStream(filePath);
    stream.data.pipe(writer);
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
    throw new Error('Download failed — file is empty');
  }
  const cleanTitle = (title || 'twitter_media').replace(/[^\w\s.-]/gi, '').substring(0, 80);
  if (formatType === 'video') {
    await sock.sendMessage(
      from,
      {
        video: {
          url: filePath,
        },
        mimetype: 'video/mp4',
        caption: `🐦 ${title.substring(0, 200)}\n> ${database.getBotSetting('botName')}`,
      },
      {
        quoted: msg,
      },
    );
  } else if (formatType === 'videodoc') {
    await sock.sendMessage(
      from,
      {
        document: {
          url: filePath,
        },
        mimetype: 'video/mp4',
        fileName: `${cleanTitle}.mp4`,
        caption: `🐦 ${title.substring(0, 200)}\n> ${database.getBotSetting('botName')}`,
      },
      {
        quoted: msg,
      },
    );
  } else if (formatType === 'image') {
    await sock.sendMessage(
      from,
      {
        image: {
          url: filePath,
        },
        caption: `🐦 ${title.substring(0, 200)}\n> ${database.getBotSetting('botName')}`,
      },
      {
        quoted: msg,
      },
    );
  } else if (formatType === 'imagedoc') {
    await sock.sendMessage(
      from,
      {
        document: {
          url: filePath,
        },
        mimetype: 'image/jpeg',
        fileName: `${cleanTitle}.jpg`,
        caption: `🐦 ${title.substring(0, 200)}\n> ${database.getBotSetting('botName')}`,
      },
      {
        quoted: msg,
      },
    );
  }
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

// Helpers for .v2

const fetchAudio = async (videoUrl) => {
  const result = await MediaAPIs.getSupremeYouTubeAudioByUrl(videoUrl);
  if (result && result.download) return result;
  throw new Error('audio: no download URL returned');
};

const fetchVideo = async (videoUrl) => {
  const result = await MediaAPIs.getSupremeYouTubeVideoByUrl(videoUrl);
  if (result && result.download) return result;
  throw new Error('video: no download URL returned');
};

// Tries each source link until one sends successfully. Returns true on success.
const sendWithFallback = async (sock, chatId, msg, sources, buildContent) => {
  for (const src of sources) {
    try {
      await sock.sendMessage(chatId, buildContent(src), {
        quoted: msg,
      });
      return true;
    } catch (e) {
      continue;
    }
  }
  return false;
};

// Helpers for .yts

// installs the YouTube-only HTTP header-size override

// yt-search occasionally throws "title.trim is not a function" (or similar)
// internally when YouTube returns a malformed/shelf-type result (Mix, Shorts,
// promoted content, etc). This wrapper retries once and never lets that
// crash escape unhandled.
async function safeSearch(query, attempt = 1) {
  try {
    return await getYts()(query);
  } catch (err) {
    console.error(`[ytsearch] getYts()() failed (attempt ${attempt}): ${MediaAPIs.safeErrorMessage(err)}`);
    if (attempt < 2) {
      // Small delay then retry once — often transient / a single bad shelf item
      await new Promise((r) => setTimeout(r, 800));
      return safeSearch(query, attempt + 1);
    }
    throw err;
  }
}

// Helpers for .tgv (Telegram video/reel download)
//
// No API keys and no third-party downloader service: a public Telegram
// post has a public embed page (https://t.me/<channel>/<id>?embed=1)
// whose HTML carries the direct CDN video/photo URL (the
// tgme_widget_message_video <video src>, og:video meta on the normal
// page, tgme_widget_message_photo_wrap / og:image for photos). When
// the embed exposes nothing we also parse the public preview pages
// (https://t.me/s/<channel>/<id> and https://t.me/s/<channel>,
// matching the exact data-post="<channel>/<id>" block so a neighbouring
// post's media is never sent), then the normal post page's og tags.
// Some channels/users restrict preview entirely (embed answers
// "Channel with username @x not found", preview has no data-post
// entries): those posts are not publicly downloadable without login
// and are reported as such, not as a generic failure. Media downloads
// use the same capped streaming helper the other downloaders use, so
// a huge file cannot OOM a 512MB host. Private posts
// (t.me/c/<id>/<post>) need a logged-in Telegram account, which the
// bot does not have; they are attempted the same way and reported
// honestly when Telegram refuses.

const TGV_RESERVED_PATHS = new Set([
  'joinchat', 'addstickers', 'share', 'proxy', 'socks', 'iv', 'login',
  'setlanguage', 'addtheme', 'confirmphone', 'bg', 'nft', 'wallet',
]);

function tgvError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// Accepts t.me/<channel>/<id>, t.me/<channel>/s/<id>,
// t.me/s/<channel>/<id>, telegram.me / telegram.dog equivalents of all
// of those, t.me/c/<internal-id>/<id> (private), and
// tg://resolve?domain=..&post=.. / tg://privatepost?channel=..&post=...
// Also finds the first Telegram link inside surrounding text (args or
// a quoted message). Returns null for anything that is not a post link.
function parseTelegramPostLink(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  const tokenMatch = text.match(
    /(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>"']+|tg:\/\/[^\s<>"']+/i,
  );
  const token = (tokenMatch ? tokenMatch[0] : text).replace(/[)\].,!?]+$/, '');

  let url;
  try {
    url = new URL(/^tg:\/\//i.test(token) ? token : `https://${token.replace(/^https?:\/\//i, '')}`);
  } catch (_) {
    return null;
  }

  if (url.protocol === 'tg:') {
    const domain = url.searchParams.get('domain');
    const post = url.searchParams.get('post');
    const channelId = url.searchParams.get('channel');
    if (url.hostname === 'resolve' && domain && /^\d+$/.test(post || '')) {
      return buildTelegramPostLink(domain, post, false);
    }
    if (url.hostname === 'privatepost' && /^\d+$/.test(channelId || '') && /^\d+$/.test(post || '')) {
      return buildTelegramPostLink(channelId, post, true);
    }
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (
    !['t.me', 'www.t.me', 'telegram.me', 'www.telegram.me', 'telegram.dog', 'www.telegram.dog']
      .includes(host)
  ) {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch (_) { return part; }
  });
  // t.me/s/<channel>/<id> is the public-preview spelling of a post.
  if (parts[0]?.toLowerCase() === 's') parts.shift();
  // t.me/c/<internal-id>/<post> is a private group/channel post.
  if (parts[0] === 'c') {
    if (parts.length !== 3 || !/^\d+$/.test(parts[1]) || !/^\d+$/.test(parts[2])) return null;
    return buildTelegramPostLink(parts[1], parts[2], true);
  }
  // t.me/<channel>/s/<id> is the same preview post link with the
  // preview marker after the channel name (some clients share it so).
  if (parts.length === 3 && parts[1].toLowerCase() === 's') {
    parts.splice(1, 1);
  }
  if (parts.length !== 2) return null;
  const [channel, postId] = parts;
  if (!/^\d+$/.test(postId)) return null;
  return buildTelegramPostLink(channel, postId, false);
}

function buildTelegramPostLink(channel, postId, isPrivate) {
  if (isPrivate) {
    if (!/^\d+$/.test(String(channel))) return null;
    return {
      type: 'private',
      channel: String(channel),
      postId: String(postId),
      pageUrl: `https://t.me/c/${channel}/${postId}`,
      embedUrl: `https://t.me/c/${channel}/${postId}?embed=1`,
    };
  }
  const name = String(channel || '');
  if (!/^[A-Za-z][A-Za-z0-9_]{2,}$/.test(name)) return null;
  if (TGV_RESERVED_PATHS.has(name.toLowerCase())) return null;
  return {
    type: 'public',
    channel: name,
    postId: String(postId),
    pageUrl: `https://t.me/${name}/${postId}`,
    embedUrl: `https://t.me/${name}/${postId}?embed=1`,
    previewUrl: `https://t.me/s/${name}/${postId}`,
    channelPreviewUrl: `https://t.me/s/${name}`,
  };
}

function decodeTelegramHtmlEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function telegramMetaContent(html, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${escaped}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeTelegramHtmlEntities(match[1]);
  }
  return null;
}

// Parse a Telegram embed/post page. Returns { videoUrl, photoUrl,
// hasVideo, notFound }. og:image is only treated as the post photo when
// the page shows a photo wrap and no video — on video posts og:image is
// just the thumbnail and sending it would be misleading.
function parseTelegramEmbedHtml(html) {
  const page = String(html || '');
  const notFound =
    /tgme_widget_message_error/i.test(page) ||
    /err_message/i.test(page) ||
    /post not found/i.test(page) ||
    /message not found/i.test(page) ||
    /channel with username[^<]*not found/i.test(page) ||
    /<title>[^<]*not found/i.test(page);
  const hasVideo = /tgme_widget_message_video/i.test(page);

  let videoUrl =
    telegramMetaContent(page, 'og:video:secure_url') ||
    telegramMetaContent(page, 'og:video:url') ||
    telegramMetaContent(page, 'og:video');
  if (!videoUrl) {
    const videoTag = page.match(/<video\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (videoTag) videoUrl = decodeTelegramHtmlEntities(videoTag[1]);
  }
  if (!videoUrl) {
    const sourceTag = page.match(/<source\b[^>]*\bsrc=["']([^"']+\.mp4[^"']*)["']/i);
    if (sourceTag) videoUrl = decodeTelegramHtmlEntities(sourceTag[1]);
  }
  if (videoUrl && !/^https?:\/\//i.test(videoUrl)) videoUrl = null;

  let photoUrl = null;
  if (!videoUrl && !hasVideo) {
    const photoWrap = page.match(
      /tgme_widget_message_photo_wrap[^>]*style=["'][^"']*background-image:\s*url\(['"]?([^'")]+)['"]?\)/i,
    );
    if (photoWrap) photoUrl = decodeTelegramHtmlEntities(photoWrap[1]);
    if (!photoUrl) {
      const photoImg = page.match(
        /<img\b[^>]*class=["'][^"']*tgme_widget_message_photo[^"']*["'][^>]*\bsrc=["']([^"']+)["']/i,
      );
      if (photoImg) photoUrl = decodeTelegramHtmlEntities(photoImg[1]);
    }
    if (!photoUrl && /tgme_widget_message_photo/i.test(page)) {
      photoUrl = telegramMetaContent(page, 'og:image');
    }
    if (photoUrl && !/^https?:\/\//i.test(photoUrl)) photoUrl = null;
  }

  return { videoUrl: videoUrl || null, photoUrl: photoUrl || null, hasVideo, notFound };
}

// Parse a public preview page (t.me/s/<channel>[/<id>]), which lists
// many posts. Only the exact data-post="<channel>/<id>" block is
// read, so media from a neighbouring post is never returned. Returns
// null when that post is not on the page; the caller distinguishes
// "preview restricted" (no data-post entries at all) from "post not
// in the preview list" (other posts present).
function parseTelegramPreviewHtml(html, channel, postId) {
  const page = String(html || '');
  const wanted = `${channel}/${postId}`.toLowerCase();
  const marker = /data-post=["']([^"']+)["']/gi;
  let match;
  let blockStart = -1;
  let blockEnd = page.length;
  while ((match = marker.exec(page)) !== null) {
    if (blockStart >= 0) {
      blockEnd = match.index;
      break;
    }
    if (match[1].toLowerCase() === wanted) blockStart = match.index;
  }
  if (blockStart < 0) return null;
  const block = page.slice(blockStart, Math.min(blockEnd, blockStart + 200000));
  return { ...parseTelegramEmbedHtml(block), foundPost: true, notFound: false };
}

async function fetchTelegramPage(url, httpGet) {
  const response = await httpGet(url, {
    timeout: 20000,
    maxRedirects: 5,
    responseType: 'text',
    maxContentLength: 2 * 1024 * 1024,
    maxBodyLength: 2 * 1024 * 1024,
    headers: {
      'User-Agent': USER_AGENT,
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://t.me/',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
    },
    validateStatus: (status) => status >= 200 && status < 500,
  });
  return { status: response.status, html: String(response.data || '') };
}

// Resolve a parsed post link to { kind: 'video'|'photo', mediaUrl }.
// Tries, in order: embed page, /s/ preview page for the post, channel
// preview list, normal post page og tags. Throws coded errors:
// 'private' | 'not-public' | 'not-found' | 'no-media' |
// 'download-failed'. httpGet is injectable for tests (axios.get shape).
async function fetchTelegramPostMedia(link, httpGet = axios.get) {
  let anyResponse = false;
  let lastNetworkError = null;
  const attempts = [];
  const tryPage = async (url, parse) => {
    try {
      const page = await fetchTelegramPage(url, httpGet);
      anyResponse = true;
      const parsed = { ...parse(page.html), status: page.status };
      attempts.push(parsed);
      return parsed;
    } catch (error) {
      lastNetworkError = error;
      return null;
    }
  };
  const mediaOf = (parsed) =>
    parsed?.videoUrl
      ? { kind: 'video', mediaUrl: parsed.videoUrl }
      : parsed?.photoUrl
        ? { kind: 'photo', mediaUrl: parsed.photoUrl }
        : null;
  const parsePreview = (html) => {
    const parsed = parseTelegramPreviewHtml(html, link.channel, link.postId);
    if (parsed) return parsed;
    return {
      videoUrl: null,
      photoUrl: null,
      hasVideo: false,
      notFound: false,
      foundPost: false,
      // No data-post entries at all = Telegram is not showing this
      // channel/user's posts publicly (preview restricted).
      previewRestricted: !/data-post=/i.test(html),
    };
  };

  const embed = await tryPage(link.embedUrl, parseTelegramEmbedHtml);
  if (mediaOf(embed)) return mediaOf(embed);

  if (link.type === 'public') {
    const preview = await tryPage(link.previewUrl, parsePreview);
    if (mediaOf(preview)) return mediaOf(preview);
    // The channel preview list is only worth a second request when
    // the post preview page actually listed posts (ours may be among
    // them) or could not be reached; a restricted preview will just
    // refuse again.
    if (!preview || (!preview.foundPost && !preview.previewRestricted)) {
      const channelPreview = await tryPage(link.channelPreviewUrl, parsePreview);
      if (mediaOf(channelPreview)) return mediaOf(channelPreview);
    }
    // Some posts only expose og:video on the normal page.
    const page = await tryPage(link.pageUrl, parseTelegramEmbedHtml);
    if (mediaOf(page)) return mediaOf(page);
  }

  if (!anyResponse) {
    throw tgvError(
      'download-failed',
      `Could not reach Telegram: ${lastNetworkError?.message || lastNetworkError || 'network error'}`,
    );
  }
  if (link.type === 'private') {
    throw tgvError(
      'private',
      'That is a private Telegram post — it needs a logged-in Telegram account, so I cannot download it. Public channel/group post links work.',
    );
  }
  if (attempts.some((parsed) => parsed.hasVideo)) {
    throw tgvError(
      'download-failed',
      'That post has a video but Telegram did not expose a downloadable file for it. Please try again later.',
    );
  }
  if (attempts.some((parsed) => parsed.foundPost)) {
    throw tgvError('no-media', 'That Telegram post has no video or photo to download.');
  }
  if (attempts.some((parsed) => parsed.previewRestricted)) {
    throw tgvError(
      'not-public',
      'That Telegram post is not publicly downloadable — Telegram is not showing it in public preview (the preview is restricted, or the post is private or deleted), so I cannot fetch it without a logged-in Telegram account. Send a public channel post link, or forward the video here.',
    );
  }
  if (attempts.some((parsed) => parsed.notFound || parsed.status === 404)) {
    throw tgvError(
      'not-found',
      'That Telegram post was not found — it may be private, deleted, or the link is wrong. Only public posts can be downloaded.',
    );
  }
  throw tgvError('no-media', 'That Telegram post has no video or photo to download.');
}

// Stream the media into a capped Buffer (same limits as .tt & friends).
async function downloadTelegramMedia(mediaUrl, httpGet = axios.get) {
  let response;
  try {
    response = await httpGet(mediaUrl, {
      timeout: 120000,
      maxRedirects: 5,
      responseType: 'stream',
      maxContentLength: MAX_VIDEO_BYTES,
      maxBodyLength: MAX_VIDEO_BYTES,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'video/mp4,video/*,image/*;q=0.9,*/*;q=0.8',
        Referer: 'https://t.me/',
      },
    });
  } catch (error) {
    if (/maxContentLength|max body length/i.test(String(error?.message || ''))) {
      throw tgvError(
        'too-large',
        `That Telegram video is too large to send here (over ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))}MB).`,
      );
    }
    throw tgvError('download-failed', `Telegram download failed: ${error?.message || error}`);
  }
  try {
    const buffer = await streamToBuffer(response.data, MAX_VIDEO_BYTES);
    if (!buffer.length) throw tgvError('download-failed', 'Telegram sent an empty file.');
    return buffer;
  } catch (error) {
    if (error?.code === 'JUNE_MEDIA_TOO_LARGE') {
      throw tgvError(
        'too-large',
        `That Telegram video is too large to send here (over ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))}MB).`,
      );
    }
    throw error;
  }
}

// media commands

const commands = [
  // ---- .facebook (fb) ----
  {
    name: 'facebook',
    aliases: ['fb', 'fbdl', 'facebookdl', 'fbvideo'],
    description: 'Download Facebook videos',
    usage: '.facebook <Facebook URL>',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      let fbUrl = '';
      let fbSent = false;
      const fbFallback = () =>
        !fbSent &&
        tryCypherFallback({
          sock, chatId, msg, extra, url: fbUrl, type: 'video',
          caption: (title, botName) => `> ${botName}`,
        });
      try {
        // Prevent duplicate processing
        if (processedMessages.has(msg.key.id)) return;
        processedMessages.add(msg.key.id);
        trimMemorySet(processedMessages, MEDIA_DEDUPE_MAX);
        setTimeout(() => processedMessages.delete(msg.key.id), 5 * 60 * 1000).unref?.();
        const url = args.join(' ').trim();
        fbUrl = url;
        if (!url) {
          return await sock.sendMessage(
            chatId,
            {
              text: 'Please provide a Facebook link for the video.',
            },
            {
              quoted: msg,
            },
          );
        }
        const fbPatterns = [
          /https?:\/\/(?:www\.)?facebook\.com\//,
          /https?:\/\/fb\.watch\//,
          /https?:\/\/m\.facebook\.com\//,
          /https?:\/\/web\.facebook\.com\//,
          /https?:\/\/(?:www\.)?facebook\.com\/share\//,
        ];
        const isValidUrl = fbPatterns.some((pattern) => pattern.test(url));
        if (!isValidUrl) {
          return await sock.sendMessage(
            chatId,
            {
              text: 'That is not a valid Facebook link. Please provide a valid Facebook video link.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '↘️',
            key: msg.key,
          },
        });
        try {
          const apiResponse = await axios.get(
            `https://apissupreme.vercel.app/media/facebook?apikey=supreme&url=${encodeURIComponent(url)}`,
          );
          const data = apiResponse.data;
          const videoUrl = data?.data?.videos?.hd || data?.data?.videos?.sd;
          if (data && data.status && videoUrl) {
            const caption = data.data.title
              ? `> ${database.getBotSetting('botName')}`
              : database.getBotSetting('botName');
            await sock.sendMessage(
              chatId,
              {
                video: {
                  url: videoUrl,
                },
                mimetype: 'video/mp4',
                caption: caption,
              },
              {
                quoted: msg,
              },
            );
            fbSent = true;
            await sock.sendMessage(chatId, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } else if (await fbFallback()) {
            await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
          } else {
            await sock.sendMessage(chatId, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            return await sock.sendMessage(
              chatId,
              {
                text: 'Failed to fetch video. Please check the link or try again later.',
              },
              {
                quoted: msg,
              },
            );
          }
        } catch (error) {
          console.error('[facebook]', error.message || error);
          if (await fbFallback()) {
            await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
            return;
          }
          await sock.sendMessage(chatId, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          await sock.sendMessage(
            chatId,
            {
              text: 'Failed to download the Facebook video. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('[facebook]', error.message || error);
        if (await fbFallback()) return;
        await sock.sendMessage(
          chatId,
          {
            text: 'An unexpected error occurred. Please try again.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .hear ----
  {
    name: 'hear',
    aliases: ['listen', 'transcribe', 'transcribeaudio'],
    description: 'Transcribe attached or replied-to audio and distinguish likely songs from speech',
    usage: '.hear (attach or reply to a voice note/audio file)',
    async execute(sock, msg, args, extra) {
      const { from, prefix = '.', reply, react } = extra;
      const respond =
        typeof reply === 'function'
          ? reply
          : (text) =>
              sock.sendMessage(
                from || msg.key?.remoteJid,
                {
                  text,
                },
                {
                  quoted: msg,
                },
              );
      const chatId = from || msg.key?.remoteJid;
      const apiKey = process.env.GROQ_API_KEY;
      if (!apiKey) {
        return respond(
          `🎧 *Hear is not set up yet:* audio transcription requires a Groq API key. Set GROQ_API_KEY in the bot environment, then restart the bot. Get a key at console.groq.com.\n\n${FOOTER}`,
        );
      }
      const ownAudio = findAudio(msg.message);
      const outer = unwrap(msg.message);
      const contextInfo =
        outer.extendedTextMessage?.contextInfo ||
        outer.imageMessage?.contextInfo ||
        outer.videoMessage?.contextInfo ||
        outer.documentMessage?.contextInfo ||
        outer.audioMessage?.contextInfo;
      const quotedAudio = findAudio(contextInfo?.quotedMessage);
      const selected = ownAudio || quotedAudio;
      if (!selected) {
        return respond(
          `🎧 *Hear*\n\n📝 *Usage:* Attach an audio file or reply to a voice note/audio file with:\n\`${prefix}hear\`\n\nI transcribe speech and lyrics, and use audio metadata to distinguish likely songs from voice notes. A separate "send audio, then ask" history lookup is unavailable here.\n\n${FOOTER}`,
        );
      }
      try {
        if (typeof react === 'function') await react('🎧');
        else
          await sock
            .sendMessage(chatId, {
              react: {
                text: '🎧',
                key: msg.key,
              },
            })
            .catch(() => {});
        const buffer = await downloadAudio(selected.media, selected.downloadType);
        const type = classifyFromMetadata(selected.media);
        const transcript = await transcribeAudio(buffer, selected.media.mimetype, apiKey);
        if (typeof react === 'function') await react('✅');
        else
          await sock
            .sendMessage(chatId, {
              react: {
                text: '✅',
                key: msg.key,
              },
            })
            .catch(() => {});
        if (type === 'song') {
          if (transcript) {
            return respond(
              `🎵 *That sounds like a song.*\n\n🎤 *Lyrics:*\n"${transcript}"\n\n${FOOTER}`,
            );
          }
          return respond(
            `🎵 *That sounds like a song, not a voice note.*\n\nI couldn't catch any lyrics; it may be instrumental.\n\n${FOOTER}`,
          );
        }
        const label = type === 'voice-note' ? 'Voice note' : 'Audio';
        if (!transcript) {
          return respond(
            `🎧 *${label}:* I heard it but could not make out the words. Try sending it again, more clearly.\n\n${FOOTER}`,
          );
        }
        return respond(`🎧 *${label}:*\n\n"${transcript}"\n\n${FOOTER}`);
      } catch (error) {
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        } else
          await sock
            .sendMessage(chatId, {
              react: {
                text: '❌',
                key: msg.key,
              },
            })
            .catch(() => {});
        const message =
          error?.message === 'Audio exceeds the 20 MB processing limit.'
            ? error.message
            : 'I could not process that audio. Please try again with a shorter, supported audio file.';
        return respond(`❌ *Hear failed:* ${message}\n\n${FOOTER}`);
      }
    },
  },

  // ---- .igs ----
  {
    name: 'igs',
    aliases: ['igsticker', 'igstk', 'instasticker'],
    description:
      'Convert Instagram post/reel to sticker (maintains aspect ratio with padding) - now produces large...',
    usage: '.igs <Instagram URL>',
    async execute(sock, msg, args, extra) {
      await igsCommand(sock, msg, args, extra, false);
    },
  },

  // ---- .igsc ----
  {
    name: 'igsc',
    aliases: ['igstickercrop', 'igcropstk', 'instacrop'],
    description: 'Convert Instagram post/reel to cropped square sticker',
    usage: '.igsc <Instagram URL>',
    async execute(sock, msg, args, extra) {
      await igscIgsCommand(sock, msg, args, extra, true);
    },
  },

  // ---- .instagram (ig) ----
  {
    name: 'instagram',
    aliases: ['ig', 'insta', 'igdl', 'reels', 'igvideo'],
    description: 'Download Instagram photos/videos/reels',
    usage: '.instagram <link>',
    async execute(sock, msg, args, extra) {
      let igUrl = '';
      let igSent = 0;
      const igFallback = () =>
        igSent === 0 &&
        tryCypherFallback({
          sock, chatId: extra.from, msg, extra, url: igUrl, type: 'auto', kind: 'auto',
          caption: (title, botName) => `*DOWNLOADED BY ${botName.toUpperCase()}*`,
        });
      try {
        const chatId = extra.from;
        // Check if message has already been processed
        if (instagramProcessedMessages.has(msg.key.id)) {
          return;
        }
        // Add message ID to processed set
        instagramProcessedMessages.add(msg.key.id);
        trimMemorySet(instagramProcessedMessages, MEDIA_DEDUPE_MAX);
        // Clean up old message IDs after 5 minutes
        setTimeout(
          () => {
            instagramProcessedMessages.delete(msg.key.id);
          },
          5 * 60 * 1000,
        ).unref?.();
        const text =
          msg.message?.conversation || msg.message?.extendedTextMessage?.text || args.join(' ');
        if (!text) {
          return extra.reply('Please provide an Instagram link for the video.');
        }
        // Check for various Instagram URL formats
        const instagramPatterns = [
          /https?:\/\/(?:www\.)?instagram\.com\//,
          /https?:\/\/(?:www\.)?instagr\.am\//,
          /https?:\/\/(?:www\.)?instagram\.com\/p\//,
          /https?:\/\/(?:www\.)?instagram\.com\/reel\//,
          /https?:\/\/(?:www\.)?instagram\.com\/tv\//,
        ];
        const isValidUrl = instagramPatterns.some((pattern) => pattern.test(text));
        if (!isValidUrl) {
          return extra.reply(
            'That is not a valid Instagram link. Please provide a valid Instagram post, reel, or video link.',
          );
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '📥',
            key: msg.key,
          },
        });
        igUrl = (text.match(/https?:\/\/[^\s]+/i) || [text])[0];
        const downloadData = await getIgdl()(text);
        if (!downloadData || !downloadData.data || downloadData.data.length === 0) {
          if (await igFallback()) return;
          return extra.reply(
            '❌ No media found at the provided link. The post might be private or the link is invalid.',
          );
        }
        const mediaData = downloadData.data;
        // Simple deduplication - just remove exact URL duplicates
        const uniqueMedia = instagramExtractUniqueMedia(mediaData);
        // Limit to maximum 20 unique media items
        const mediaToDownload = uniqueMedia.slice(0, 20);
        if (mediaToDownload.length === 0) {
          if (await igFallback()) return;
          return extra.reply(
            '❌ No valid media found to download. This might be a private post or the scraper failed.',
          );
        }
        // Download all media silently without status messages
        for (let i = 0; i < mediaToDownload.length; i++) {
          try {
            const media = mediaToDownload[i];
            const mediaUrl = media.url;
            // Check if URL ends with common video extensions
            const isVideo =
              /\.(mp4|mov|avi|mkv|webm)$/i.test(mediaUrl) ||
              media.type === 'video' ||
              text.includes('/reel/') ||
              text.includes('/tv/');
            // One caption for the whole album: first item only, and
            // no common-footer caption invented on the rest.
            const albumCaption =
              i === 0
                ? {
                    caption: `*DOWNLOADED BY ${database.getBotSetting('botName').toUpperCase()}*`,
                  }
                : { __skipCommonFooter: true };
            if (isVideo) {
              await sock.sendMessage(
                chatId,
                {
                  video: {
                    url: mediaUrl,
                  },
                  mimetype: 'video/mp4',
                  ...albumCaption,
                },
                {
                  quoted: msg,
                },
              );
            } else {
              await sock.sendMessage(
                chatId,
                {
                  image: {
                    url: mediaUrl,
                  },
                  ...albumCaption,
                },
                {
                  quoted: msg,
                },
              );
            }
            igSent += 1;
            // Add small delay between downloads to prevent rate limiting
            if (i < mediaToDownload.length - 1) {
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
          } catch (mediaError) {
            console.error(`Error downloading media ${i + 1}:`, mediaError);
          }
        }
        // Album sent nothing at all: one CypherX file beats an error.
        if (igSent === 0 && (await igFallback())) return;
        if (igSent === 0) {
          return extra.reply(
            '❌ No media found at the provided link. The post might be private or the link is invalid.',
          );
        }
      } catch (error) {
        console.error('Error in Instagram command:', error);
        if (await igFallback()) return;
        await extra.reply(
          '❌ An error occurred while processing the Instagram request. Please try again.',
        );
      }
    },
  },

  // ---- .lyrics (lyr) ----
  {
    name: 'lyrics',
    aliases: ['lyr', 'lyric', 'lirik', 'songlyrics'],
    description: 'Get lyrics of a song',
    usage: '.lyrics <song name>',
    async execute(sock, msg, args) {
      const jid = msg.key.remoteJid;
      if (args.length === 0) {
        return await sock.sendMessage(jid, {
          text: `❌ Please provide a song name!\n\nExample: ${database.getBotSetting('prefix')}lyrics Despacito`,
        });
      }
      const query = args.join(' ');
      try {
        const res = await axios.get(
          `https://api.nexray.eu.cc/search/lyrics?q=${encodeURIComponent(query)}`,
          {
            timeout: 15000,
          },
        );
        const r = res.data?.result;
        const l = r?.lyrics;
        let lyrics = typeof l === 'string' ? l : l?.plain_lyrics || '';
        if (!res.data?.status || !r || !lyrics || lyrics === '-') {
          return await sock.sendMessage(jid, {
            text: '❌ Could not find lyrics for that song. Try a different song name or spelling.',
          });
        }
        lyrics = lyrics.trim();
        if (lyrics.length > 4000) {
          lyrics =
            lyrics.substring(0, 4000) + '...\n\n_Lyrics truncated — showing first part only_';
        }
        const title = r.title || l?.track_name || l?.name || 'Unknown Title';
        const artist = r.artist || l?.artist_name || 'Unknown Artist';
        const album = l?.album_name;
        const caption =
          `🎵 *${title}*\n` +
          `👤 *Artist:* ${artist}\n` +
          (album ? `💿 *Album:* ${album}\n` : '') +
          `\n📝 *Lyrics:*\n${lyrics}\n\n` +
          `_Fetched by ${database.getBotSetting('botName')}_`;
        if (r.thumbnail) {
          await sock.sendMessage(
            jid,
            {
              image: {
                url: r.thumbnail,
              },
              caption,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: caption,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('Lyrics command error:', error);
        await sock.sendMessage(jid, {
          text: '❌ An error occurred while fetching lyrics!',
        });
      }
    },
  },

  // ---- .lyrics2 (l2) ----
  {
    name: 'lyrics2',
    aliases: ['l2', 'songtext2', 'lyricssearch2'],
    description: 'Search for song lyrics, including synced lyrics when available',
    usage: '.lyrics2 <song title> [by artist]',
    async execute(sock, msg, args, extra) {
      const { from, prefix = '.' } = extra || {};
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      if (!query) {
        return extra.reply(
          `📝 *LYRICS SEARCH V2*\n\n` +
            `Usage: ${prefix}lyrics2 <song title> [by artist]\n` +
            `Examples:\n` +
            `• ${prefix}lyrics2 Faded by Alan Walker\n` +
            `• ${prefix}lyrics2 Shape of You\n` +
            `• ${prefix}lyrics2 Bohemian Rhapsody`,
        );
      }
      if (query.length > MAX_QUERY_LENGTH) {
        return extra.reply(`Please keep the song search under ${MAX_QUERY_LENGTH} characters.`);
      }
      try {
        const response = await axios.get(API_URL, {
          params: {
            q: query,
          },
          timeout: 10000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const data = response.data;
        if (
          !data ||
          data.success !== true ||
          typeof data.lyrics !== 'string' ||
          !data.lyrics.trim()
        ) {
          return extra.reply(
            `❌ No lyrics found for: "${query}"\nTry checking the spelling or adding the artist name.`,
          );
        }
        const title =
          typeof data.title === 'string' && data.title.trim()
            ? data.title.trim().slice(0, 160)
            : 'Song';
        const artist =
          typeof data.artist === 'string' && data.artist.trim()
            ? data.artist.trim().slice(0, 160)
            : 'Unknown';
        const source =
          typeof data.source === 'string' && data.source.trim()
            ? data.source.trim().slice(0, 100)
            : 'Unknown';
        let lyrics =
          typeof data.syncedLyrics === 'string' && data.syncedLyrics.trim()
            ? data.syncedLyrics
            : data.lyrics;
        const truncated = lyrics.length > MAX_LYRICS_LENGTH;
        if (truncated) lyrics = `${lyrics.slice(0, MAX_LYRICS_LENGTH)}\n\n... (lyrics truncated)`;
        const additionalSources =
          Number.isFinite(data.totalSources) && data.totalSources > 1
            ? ` + ${Math.floor(data.totalSources) - 1} more sources`
            : '';
        const result =
          `🎵 *${title}*\n` +
          `🎤 *Artist:* ${artist}\n` +
          `📡 *Source:* ${source}${additionalSources}\n\n` +
          `📖 *Lyrics:*\n━━━━━━━━━━━━━━━━━━━━━━\n${lyrics}\n━━━━━━━━━━━━━━━━━━━━━━`;
        const finalText = truncated ? `${result}\n\n⚠️ *Lyrics truncated due to length*` : result;
        // Artwork URLs are provider-controlled; avoid making Baileys fetch an untrusted URL.
        await sock.sendMessage(
          from,
          {
            text: finalText,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[lyrics2] search failed:', error?.message || 'unknown error');
        return extra.reply('❌ Could not search lyrics right now. Please try again later.');
      }
    },
  },

  // ---- .pinterest (pint) ----
  {
    name: 'pinterest',
    aliases: ['pint', 'pindl', 'pinterestdl', 'pinsearch'],
    description: 'Search Pinterest images or download a Pinterest URL',
    usage: '.pinterest pin <search terms> | .pinterest <Pinterest URL>',
    async execute(sock, msg, args, extra) {
      let pinUrl = '';
      let pinSent = false;
      const pinFallback = (caption) =>
        !pinSent &&
        tryCypherFallback({
          sock, chatId: extra.from, msg, extra, url: pinUrl, type: 'auto', kind: 'auto',
          ...(caption ? { caption } : {}),
        });
      try {
        // Check if message has already been processed
        if (pinterestProcessedMessages.has(msg.key.id)) {
          return;
        }
        // Add message ID to processed set
        pinterestProcessedMessages.add(msg.key.id);
        trimMemorySet(pinterestProcessedMessages, MEDIA_DEDUPE_MAX);
        // Clean up old message IDs after 5 minutes
        setTimeout(
          () => {
            pinterestProcessedMessages.delete(msg.key.id);
          },
          5 * 60 * 1000,
        ).unref?.();
        const text =
          args.join(' ').trim() ||
          msg.message?.conversation ||
          msg.message?.extendedTextMessage?.text ||
          '';
        if (!args.length) {
          return await extra.reply(
            '📌 *Pinterest Search / Downloader*\n\n' +
              `Search: ${database.getBotSetting('prefix') || '.'}pin <search terms>\n` +
              `Download: ${database.getBotSetting('prefix') || '.'}pinterest <Pinterest URL>\n\n` +
              'Example: .pin sunset landscape',
          );
        }
        // Extract URL from text - match Pinterest pin URLs (including pin.it shortened URLs)
        let urlMatch = text.match(/https?:\/\/[^\s]*pinterest[^\s]*\/pin\/[^\s]+/i);
        // Also match pin.it shortened URLs
        if (!urlMatch) {
          urlMatch = text.match(/https?:\/\/pin\.it\/[^\s]+/i);
        }
        // Match pin.it without https
        if (!urlMatch) {
          urlMatch = text.match(/pin\.it\/[^\s]+/i);
        }
        if (!urlMatch) {
          const query = text.trim();
          await sock.sendMessage(extra.from, {
            react: {
              text: '📌',
              key: msg.key,
            },
          });
          let searchResponse;
          try {
            searchResponse = await axios.get('https://apis.xcasper.space/api/search/pinterest', {
              params: {
                q: query,
              },
              timeout: 15000,
            });
          } catch (error) {
            console.error('[pinterest search] API error:', error.message || error);
            return await extra.reply(
              '❌ Pinterest search is unavailable right now. Please try again later.',
            );
          }
          const payload = searchResponse.data || {};
          const images = (Array.isArray(payload.images) ? payload.images : [])
            .filter(
              (image) =>
                typeof image?.imageUrl === 'string' && /^https?:\/\//i.test(image.imageUrl),
            )
            .slice(0, 5);
          if (!payload.success || images.length === 0) {
            return await extra.reply(`❌ No Pinterest images found for: "${query}"`);
          }
          const totalFound = Number(payload.totalPinsFound) || images.length;
          for (let i = 0; i < images.length; i++) {
            const image = images[i];
            const caption = [
              i === 0
                ? `📌 *Pinterest Search:* "${query}"`
                : `📌 *Image ${i + 1}/${images.length}*`,
              i === 0 ? `📊 *Found:* ${totalFound} · *Showing:* ${images.length}` : '',
              image.name && image.name !== 'Untitled' ? `📝 ${image.name}` : '',
              image.source && image.source !== 'Uploaded by user'
                ? `📡 Source: ${image.source}`
                : '',
            ]
              .filter(Boolean)
              .join('\n');
            try {
              await sock.sendMessage(
                extra.from,
                {
                  image: {
                    url: image.imageUrl,
                  },
                  caption,
                  // Album: common footer on the first image only.
                  ...(i > 0 ? { __skipCommonFooter: true } : {}),
                },
                {
                  quoted: msg,
                },
              );
            } catch (error) {
              console.error('[pinterest search] image send failed:', error.message || error);
              if (i === 0)
                return await extra.reply('❌ Pinterest returned an image that could not be sent.');
            }
            if (i < images.length - 1) await new Promise((resolve) => setTimeout(resolve, 500));
          }
          return;
        }
        const pinterestUrl = urlMatch[0].startsWith('http') ? urlMatch[0] : `https://${urlMatch[0]}`;
        pinUrl = pinterestUrl;
        await sock.sendMessage(extra.from, {
          react: {
            text: '📥',
            key: msg.key,
          },
        });
        // Call Pinterest API
        const apiUrl = `https://api.nexray.web.id/downloader/pinterest?url=${encodeURIComponent(pinterestUrl)}`;
        let response;
        try {
          response = await axios.get(apiUrl, {
            timeout: 30000,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          });
        } catch (error) {
          console.error('Pinterest API Error:', error);
          if (await pinFallback()) return;
          if (error.response) {
            const status = error.response.status;
            if (status === 400) {
              return await extra.reply(
                '❌ Bad Request: Invalid Pinterest URL. Please check the link.',
              );
            } else if (status === 429) {
              return await extra.reply('❌ Rate limit exceeded. Please try again later.');
            } else if (status === 500) {
              return await extra.reply('❌ Server error. Please try again later.');
            }
          }
          return await extra.reply('❌ Failed to fetch Pinterest content. Please try again.');
        }
        if (!response.data || !response.data.status || !response.data.result) {
          if (await pinFallback()) return;
          return await extra.reply(
            '❌ Invalid response from API. The pin might not exist or be private.',
          );
        }
        const pinData = response.data.result;
        // Log full response for debugging videos
        console.log('Pinterest API Response:', JSON.stringify(pinData, null, 2));
        // Check for both image and video fields (videos might have different field name)
        // If video field exists, it's definitely a video
        const isVideo = !!pinData.video;
        const imageUrl = pinData.video || pinData.image || pinData.url;
        const thumbnail = pinData.thumbnail;
        const title = pinData.title || 'Pinterest Pin';
        const author = pinData.author || 'Unknown';
        console.log('Media URL found:', imageUrl);
        console.log('Is video check:', {
          hasVideoField: !!pinData.video,
          hasImageField: !!pinData.image,
          isVideo: isVideo,
          url: imageUrl,
        });
        // Debug: log the response structure if no media URL found
        if (!imageUrl) {
          console.error('Pinterest API response structure:', JSON.stringify(pinData, null, 2));
          if (await pinFallback()) return;
          return await extra.reply(
            '❌ No media URL found in API response. The pin might be a video or have a different format.',
          );
        }
        // Build caption
        let caption = `📌 *${title}*\n\n`;
        if (author && author !== 'Unknown') {
          caption += `👤 Author: ${author}\n`;
        }
        caption += `\n*Downloaded by ${database.getBotSetting('botName')}*`;
        // Send only the main media (not thumbnail separately to avoid duplicates)
        if (isVideo) {
          // Download video as buffer (Pinterest tokenized URLs need to be downloaded)
          try {
            const videoResponse = await axios.get(imageUrl, {
              responseType: 'arraybuffer',
              timeout: 120000,
              // 2 minutes for video download
              maxContentLength: maxMediaBytes(),
              // 100MB limit
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                Accept: 'video/mp4,video/*,*/*',
                Referer: 'https://www.pinterest.com/',
              },
            });
            const videoBuffer = Buffer.from(videoResponse.data);
            if (!videoBuffer || videoBuffer.length === 0) {
              throw new Error('Empty video buffer');
            }
            // Basic validation - just check size
            if (videoBuffer.length < 100) {
              throw new Error('Video buffer too small, likely corrupted');
            }
            console.log(
              `Video downloaded successfully: ${(videoBuffer.length / 1024 / 1024).toFixed(2)}MB`,
            );
            // Send video buffer - let WhatsApp auto-detect mimetype
            await sock.sendMessage(
              extra.from,
              {
                video: videoBuffer,
                caption: caption,
              },
              {
                quoted: msg,
              },
            );
            pinSent = true;
          } catch (videoError) {
            console.error('Video download/send error:', videoError.message);
            if (await pinFallback(caption)) return;
            return await extra.reply(
              '❌ Failed to download or send video. The video might be expired or require authentication.',
            );
          }
        } else {
          // For images, use the main image URL (not thumbnail)
          await sock.sendMessage(
            extra.from,
            {
              image: {
                url: imageUrl,
              },
              caption: caption,
            },
            {
              quoted: msg,
            },
          );
          pinSent = true;
        }
      } catch (error) {
        console.error('Error in pinterest command:', error);
        if (await pinFallback()) return;
        return await extra.reply(`❌ Error: ${error.message || 'Unknown error occurred'}`);
      }
    },
  },

  // ---- .play2 (yta2) ----
  {
    name: 'play2',
    aliases: ['yta2', 'song2', 'playaudio2'],
    description: 'Download audio from YouTube (audio format)',
    usage: '.play2 <song name or URL>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      const play2Fallback = (error) =>
        tryCypherFallback({
          sock, chatId, msg, extra, url: error?.fallbackUrl || '', type: 'audio',
          ...(error?.fallbackTitle
            ? { fileName: `${safePlayTitle(error.fallbackTitle)}.mp3` }
            : {}),
        });
      try {
        const searchQuery = Array.isArray(args) ? args.join(' ').trim() : String(args ?? '').trim();
        if (!searchQuery) {
          return await sock.sendMessage(
            chatId,
            { text: '🎵 Please provide a song name or YouTube URL.' },
            { quoted: msg },
          );
        }
        // Immediate feedback; do not block the download on the react RTT.
        sock
          .sendMessage(chatId, { react: { text: '🎼', key: msg.key } })
          .catch(() => {});
        const { buffer, title } = await resolvePlayAudio(searchQuery, extra);
        await sock.sendMessage(
          chatId,
          {
            audio: buffer,
            mimetype: 'audio/mpeg',
            fileName: `${safePlayTitle(title)}.mp3`,
            ptt: false,
          },
          { quoted: msg },
        );
      } catch (error) {
        if (error?.userText) {
          return await sock.sendMessage(chatId, { text: error.userText }, { quoted: msg });
        }
        console.error(`[play2] download failed: ${MediaAPIs.safeErrorMessage(error)}`);
        // getYouTubeAudioFast already hedged CypherX in; only fall back
        // here if it somehow never ran.
        if (!error?.cypherTried && (await play2Fallback(error))) return;
        try {
          await sock.sendMessage(
            chatId,
            { text: '❌ Download failed. Please try again later.' },
            { quoted: msg },
          );
        } catch (replyError) {
          console.error(
            `[play2] could not send failure reply: ${MediaAPIs.safeErrorMessage(replyError)}`,
          );
        }
      }
    },
  },

  // ---- .porn ----
  {
    name: 'porn',
    aliases: ['pornhub', 'porno', 'adultvid', '18plus', 'adultvideo'],
    description: 'Download adult videos by name or supported URL',
    usage: '.porn <name or URL>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const input = pornGetInput(msg, args);
      if (!input) {
        return sock.sendMessage(
          jid,
          {
            text: `Usage: ${extra.prefix || database.getBotSetting('prefix') || '.'}porn <name or URL>\nSupports XVideos and XHamster.`,
          },
          {
            quoted: msg,
          },
        );
      }
      let fallbackUrl = pornIsHttpUrl(input) ? input : '';
      const pornFallback = () =>
        tryCypherFallback({
          sock, chatId: jid, msg, extra, url: fallbackUrl, type: 'video',
          caption: (title, botName) => `${title || 'Adult video'}\n${botName}`,
        });
      try {
        let result;
        if (pornIsHttpUrl(input)) {
          const site = detectSite(input);
          if (!site) {
            return sock.sendMessage(
              jid,
              {
                text: 'Unsupported URL. Use an XVideos or XHamster URL.',
              },
              {
                quoted: msg,
              },
            );
          }
          result =
            site === 'xvideos' ? await pornFetchXvideos(input) : await pornFetchXhamster(input);
        } else {
          const hit = await pornSearchXvideos(input);
          if (hit?.url) fallbackUrl = hit.url;
          result = hit?.url ? await pornFetchXvideos(hit.url) : null;
        }
        if (!result?.downloadUrl) {
          if (await pornFallback()) return;
          return sock.sendMessage(
            jid,
            {
              text: 'No video was found. Try a different name or direct URL.',
            },
            {
              quoted: msg,
            },
          );
        }
        const video = await pornDownloadVideoBuffer(result.downloadUrl);
        const details = [result.title || 'Adult video', result.duration].filter(Boolean).join('\n');
        await sock.sendMessage(
          jid,
          {
            video,
            caption: `${details}\n${database.getBotSetting('botName') || 'JuneX-Ultra'}`,
            mimetype: 'video/mp4',
            fileName: pornSafeFileName(result.title, 'adult-video'),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[PORN] Download error:', error);
        if (await pornFallback()) return;
        await sock.sendMessage(
          jid,
          {
            text: `Download failed: ${error.message || 'Unknown error'}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .ptv ----
  {
    name: 'ptv',
    aliases: ['videonote', 'vn', 'tovideonote', 'circlevid', 'roundvideo'],
    description: 'Convert a video to a WhatsApp video note (round/PTV)',
    usage: '.ptv (reply to a video, gif, or sticker)',
    async execute(sock, msg, _args, extra) {
      const chatId = extra?.from || msg.key.remoteJid;
      const ts = Date.now();
      const inputFile = path.join(getTempDir(), `ptv_in_${ts}.tmp`);
      const outputFile = path.join(getTempDir(), `ptv_out_${ts}.mp4`);
      try {
        await sock.sendMessage(chatId, {
          react: {
            text: '🎥',
            key: msg.key,
          },
        });
        // Find the source video
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const quoted = ctx?.quotedMessage;
        const ownVideo = msg.message?.videoMessage;
        const quotedVid = quoted?.videoMessage;
        const quotedGif = quotedVid?.gifPlayback ? quotedVid : null;
        const sourceMsg = quotedVid
          ? {
              key: {
                remoteJid: ctx.remoteJid || chatId,
                fromMe: false,
                id: ctx.stanzaId,
                participant: ctx.participant,
              },
              message: quoted,
            }
          : ownVideo
            ? msg
            : null;
        if (!sourceMsg) {
          await sock.sendMessage(chatId, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return sock.sendMessage(
            chatId,
            {
              text: '❌ Reply to a *video* (or gif) with `.ptv` to convert it to a video note.',
            },
            {
              quoted: msg,
            },
          );
        }
        const buf = await downloadMediaMessage(
          sourceMsg,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!buf || buf.length === 0) throw new Error('Failed to download the video.');
        fs.writeFileSync(inputFile, buf);
        // Check duration; cap to 60s if longer
        const duration = await probeDuration(inputFile);
        const trimArgs = duration > MAX_DURATION ? ['-t', String(MAX_DURATION)] : [];
        // ffmpeg: scale-then-crop to square, H.264, AAC, faststart
        // The filter:
        //   scale: fit shortest edge to SIZE (preserve aspect, no upscale beyond)
        //   crop:  center-crop to SIZE x SIZE (square)
        const vfilter = `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=increase,crop=${SIZE}:${SIZE}`;
        const ffArgs = [
          '-y',
          '-i',
          inputFile,
          ...trimArgs,
          '-vf',
          vfilter,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '28',
          '-pix_fmt',
          'yuv420p',
          '-r',
          '30',
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-ac',
          '2',
          '-ar',
          '44100',
          '-movflags',
          '+faststart',
          '-f',
          'mp4',
          outputFile,
        ];
        await new Promise((resolve, reject) => {
          execFile(ffmpegPath(), ffArgs, (error, _stdout, stderr) => {
            if (error) {
              const tail = (stderr || '').split('\n').slice(-4).join(' ').trim();
              return reject(new Error(`FFmpeg failed: ${tail || error.message}`));
            }
            resolve();
          });
        });
        if (!fs.existsSync(outputFile) || fs.statSync(outputFile).size === 0) {
          throw new Error('Conversion produced an empty file.');
        }
        const outBuf = fs.readFileSync(outputFile);
        // Send as WhatsApp PTV (video note)
        await sock.sendMessage(
          chatId,
          {
            video: outBuf,
            ptv: true,
            mimetype: 'video/mp4',
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[PTV] Error:', error);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await sock.sendMessage(
          chatId,
          {
            text: `🚫 PTV error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      } finally {
        [inputFile, outputFile].forEach((f) => {
          try {
            if (fs.existsSync(f)) fs.unlinkSync(f);
          } catch (_) {}
        });
      }
    },
  },

  // ---- .shazam (sha) ----
  {
    name: 'shazam',
    aliases: ['sha', 'whatsong', 'findsong', 'identify', 'musicid', 'songid'],
    description: 'Identify a song from audio. Reply to audio/voice note or search by name.',
    usage: '.shazam - reply to audio | .shazam <song name> - text search',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      // Text search mode
      if (args.length > 0) {
        const searchQuery = args.join(' ');
        await sock.sendMessage(from, {
          react: {
            text: '🔍',
            key: msg.key,
          },
        });
        try {
          const results = await getYts()(searchQuery);
          if (!results?.videos?.length) {
            return extra.reply(`❌ No results found for *"${searchQuery}"*`);
          }
          const top = results.videos.slice(0, 5);
          let text = `🎵 *Search Results for:* "${searchQuery}"\n\n`;
          top.forEach((v, i) => {
            text += `${i + 1}. *${v.title}*\n`;
            text += `   👤 ${v.author.name}\n`;
            text += `   ⏱️ ${v.timestamp} | 👁️ ${v.views?.toLocaleString() || 'N/A'}\n`;
            text += `   🔗 ${v.url}\n\n`;
          });
          await sock.sendMessage(
            from,
            {
              text,
            },
            {
              quoted: msg,
            },
          );
          await sock.sendMessage(from, {
            react: {
              text: '✅',
              key: msg.key,
            },
          });
        } catch (err) {
          await sock.sendMessage(from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          await extra.reply(`❌ Search failed: ${err.message}`);
        }
        return;
      }
      // Audio identification mode
      let targetMsg = msg;
      let mediaInfo = getMediaType(msg);
      if (!mediaInfo) {
        const quoted = resolveQuotedMsg(msg);
        if (quoted) {
          mediaInfo = getMediaType(quoted);
          if (mediaInfo) targetMsg = quoted;
        }
      }
      if (!mediaInfo) {
        return extra.reply(
          `🎵 *SHAZAM* \n` +
            `⏭️ *.shazam* Reply to audio/video to identify\n` +
            `⚡ *.shazam <song name>* Search by text\n` +
            `🌠 *🎵 Powered by SHAZAM*`,
        );
      }
      await sock.sendMessage(from, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      try {
        // Download
        const buffer = await downloadMediaMessage(
          targetMsg,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!buffer || buffer.length === 0) throw new Error('Failed to download media');
        await sock.sendMessage(from, {
          react: {
            text: '📥',
            key: msg.key,
          },
        });
        // Extract 15s clip via ffmpeg
        const clip = await extractAudioClip(buffer, 15);
        // Identify song
        const songInfo = await identifySong(clip);
        if (!songInfo) {
          await sock.sendMessage(from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply(
            `❌ *Song not identified*\n\n` +
              `Could not recognize this audio.\n\n` +
              `*Tips:*\n` +
              `• Use clear audio (not distorted)\n` +
              `• 10–15 seconds of the main melody\n` +
              `• Avoid excessive background noise`,
          );
        }
        // Build result text
        let resultText = `🎶 *Song Identified!*\n\n`;
        resultText += `📝 *Title:*    ${songInfo.title}\n`;
        resultText += `🎤 *Artist:*   ${songInfo.artist}\n`;
        if (songInfo.album) resultText += `💿 *Album:*    ${songInfo.album}\n`;
        if (songInfo.releaseDate) resultText += `📅 *Released:* ${songInfo.releaseDate}\n`;
        if (songInfo.label) resultText += `🏷️ *Label:*    ${songInfo.label}\n`;
        if (songInfo.timecode) resultText += `⏱️ *Timecode:* ${songInfo.timecode}\n`;
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        console.log(`[SHAZAM] Identified: ${songInfo.artist} - ${songInfo.title}`);
        // Build buttons
        const dateNow = Date.now();
        const ytQuery = encodeURIComponent(`${songInfo.title} ${songInfo.artist}`);
        const ytUrl = `https://www.youtube.com/results?search_query=${ytQuery}`;
        const formats = [
          {
            mode: 'audio',
            id: `shazam_audio_${dateNow}`,
            text: '🎵 Audio (MP3)',
          },
          {
            mode: 'doc',
            id: `shazam_doc_${dateNow}`,
            text: '📄 Document (MP3)',
          },
          {
            mode: 'ptt',
            id: `shazam_ptt_${dateNow}`,
            text: '🎙️ Voice Note',
          },
        ];
        const allButtons = [
          ...formats.map((f) => ({
            id: f.id,
            text: f.text,
          })),
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: '▶️ YouTube Search',
              url: ytUrl,
            }),
          },
        ];
        try {
          await sendButtons(
            sock,
            from,
            {
              text: resultText,
              footer: '🎵 Powered by Shazam',
              buttons: allButtons,
            },
            {
              quoted: msg,
            },
          );
        } catch (_) {
          // Fallback: plain text, no buttons available
          let plain = resultText;
          plain += `\n🔗 *YouTube:* ${ytUrl}`;
          plain += `\n\n▶️ *To download:* \`.play ${songInfo.title} ${songInfo.artist}\``;
          await sock.sendMessage(
            from,
            {
              text: plain,
            },
            {
              quoted: msg,
            },
          );
        }
        // Listen for format button taps
        let busy = false;
        let cachedMp3 = null;
        let cleanupTimer;
        const handleFormatTap = async (event) => {
          const list = event?.messages || [];
          for (const m of list) {
            if (!m?.message) continue;
            const { id: selectedId, text: selectedText } = extractButtonResponse(m.message);
            if (!selectedId && !selectedText) continue;
            console.log(`[SHAZAM] tap id=${selectedId} text=${selectedText}`);
            const chosen = formats.find(
              (f) => selectedId === f.id || (!selectedId && selectedText === f.text),
            );
            if (!chosen) continue;
            // Ignore taps while a download is already running
            if (busy) return;
            busy = true;
            await sock.sendMessage(from, {
              react: {
                text: '🔍',
                key: msg.key,
              },
            });
            try {
              // Download MP3 once, reuse for other formats
              if (!cachedMp3) {
                const searchTerm = `${songInfo.title} ${songInfo.artist}`;
                const video = await shazamSearchYouTube(searchTerm);
                await sock.sendMessage(from, {
                  react: {
                    text: '⬇️',
                    key: msg.key,
                  },
                });
                const apiData = await shazamDownloadAudio(video.url);
                cachedMp3 = await MediaAPIs.downloadAudioBuffer(apiData.result);
              }
              await sock.sendMessage(from, {
                react: {
                  text: '📤',
                  key: msg.key,
                },
              });
              const fileName = `${shazamSafeFileName(`${songInfo.artist} - ${songInfo.title}`)}.mp3`;
              if (chosen.mode === 'audio') {
                await sock.sendMessage(
                  from,
                  {
                    audio: cachedMp3,
                    mimetype: 'audio/mpeg',
                  },
                  {
                    quoted: m,
                  },
                );
              } else if (chosen.mode === 'doc') {
                await sock.sendMessage(
                  from,
                  {
                    document: cachedMp3,
                    mimetype: 'audio/mpeg',
                    fileName,
                  },
                  {
                    quoted: m,
                  },
                );
              } else if (chosen.mode === 'ptt') {
                const opus = await convertToOpus(cachedMp3);
                await sock.sendMessage(
                  from,
                  {
                    audio: opus,
                    mimetype: 'audio/ogg; codecs=opus',
                    ptt: true,
                  },
                  {
                    quoted: m,
                  },
                );
              }
              await sock.sendMessage(from, {
                react: {
                  text: '✅',
                  key: msg.key,
                },
              });
            } catch (err) {
              console.error('[SHAZAM download]', err.message);
              await sock.sendMessage(from, {
                react: {
                  text: '❌',
                  key: msg.key,
                },
              });
              await sock.sendMessage(
                from,
                {
                  text: `❌ Download failed: ${err.message}\n\n_Try: \`.play ${songInfo.title} ${songInfo.artist}\`_`,
                },
                {
                  quoted: m,
                },
              );
            } finally {
              busy = false;
            }
            return;
          }
        };
        sock.ev.on('messages.upsert', handleFormatTap);
        // Auto-remove listener after 10 minutes to avoid memory leak
        cleanupTimer = setTimeout(
          () => {
            sock.ev.off('messages.upsert', handleFormatTap);
            cachedMp3 = null;
          },
          10 * 60 * 1000,
        );
      } catch (err) {
        await sock.sendMessage(from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errMsg = 'Failed to identify the song.';
        if (err.message?.includes('download') || err.message?.includes('media')) {
          errMsg = 'Failed to download media. Try again in a moment.';
        } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
          errMsg = 'Request timed out. Try a shorter or clearer clip.';
        } else if (err.response?.status === 404) {
          errMsg = 'Song not found in the Shazam database.';
        } else if (err.response?.status >= 500) {
          errMsg = 'Shazam service is temporarily unavailable.';
        }
        await extra.reply(`❌ *Shazam Error*\n\n${errMsg}`);
      }
    },
  },

  // ---- .snapchat (snap) ----
  {
    name: 'snapchat',
    aliases: ['snap', 'snapdl', 'spotlightdl'],
    description: 'Download Snapchat Spotlight videos',
    usage: '.snapchat <Spotlight URL>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      const url = args[0]?.trim();
      if (!url) {
        return sock.sendMessage(
          jid,
          {
            text: `Usage: ${prefix}snapchat <Snapchat Spotlight URL>`,
          },
          {
            quoted: msg,
          },
        );
      }
      if (!isValidSnapchatUrl(url)) {
        return sock.sendMessage(
          jid,
          {
            text: 'Please provide a valid Snapchat Spotlight URL.',
          },
          {
            quoted: msg,
          },
        );
      }
      const snapFallback = () =>
        tryCypherFallback({
          sock, chatId: jid, msg, extra, url, type: 'video',
          caption: (title, botName) => `Snapchat Spotlight\n${botName}`,
        });
      try {
        const downloadUrl = await getDownloadUrl(url);
        if (!downloadUrl) {
          if (await snapFallback()) return;
          return sock.sendMessage(
            jid,
            {
              text: 'No Snapchat download service returned a video.',
            },
            {
              quoted: msg,
            },
          );
        }
        const video = await downloadVideo(downloadUrl);
        await sock.sendMessage(
          jid,
          {
            video,
            caption: `Snapchat Spotlight\n${database.getBotSetting('botName') || 'JuneX-Ultra'}`,
            mimetype: 'video/mp4',
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[SNAPCHAT] Download error:', error);
        if (await snapFallback()) return;
        await sock.sendMessage(
          jid,
          {
            text: `Download failed: ${error.message || 'Unknown error'}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .play ----
  {
    name: 'play',
    aliases: ['song', 'yta', 'ytmp3', 'song3', 'playsong'],
    description: 'Download audio from YouTube',
    usage: '.play <song name or YouTube URL>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      const playFallback = (error) =>
        tryCypherFallback({
          sock, chatId, msg, extra, url: error?.fallbackUrl || '', type: 'audio',
          documentCopy: true,
          ...(error?.fallbackTitle
            ? { fileName: `${safePlayTitle(error.fallbackTitle)}.mp3` }
            : {}),
        });
      try {
        const searchQuery = Array.isArray(args) ? args.join(' ').trim() : String(args ?? '').trim();
        if (!searchQuery) {
          return await sock.sendMessage(
            chatId,
            { text: '🎵 Please provide a song name or YouTube URL.' },
            { quoted: msg },
          );
        }
        // Immediate feedback; do not block the download on the react RTT.
        sock
          .sendMessage(chatId, { react: { text: '🎼', key: msg.key } })
          .catch(() => {});
        const { buffer, title } = await resolvePlayAudio(searchQuery, extra);
        const fileName = `${safePlayTitle(title)}.mp3`;
        await sock.sendMessage(
          chatId,
          { audio: buffer, mimetype: 'audio/mpeg', fileName, ptt: false },
          { quoted: msg },
        );
        // Document copy reuses the same buffer (no second download);
        // sending the playable audio is the success condition.
        try {
          await sock.sendMessage(
            chatId,
            { document: buffer, mimetype: 'audio/mpeg', fileName },
            { quoted: msg },
          );
        } catch (documentError) {
          console.error(
            `[play] optional document copy failed: ${MediaAPIs.safeErrorMessage(documentError)}`,
          );
        }
      } catch (error) {
        if (error?.userText) {
          return await sock.sendMessage(chatId, { text: error.userText }, { quoted: msg });
        }
        console.error(`[play] download failed: ${MediaAPIs.safeErrorMessage(error)}`);
        // getYouTubeAudioFast already hedged CypherX in; only fall back
        // here if it somehow never ran.
        if (!error?.cypherTried && (await playFallback(error))) return;
        try {
          await sock.sendMessage(
            chatId,
            { text: '❌ Download failed. Please try again later.' },
            { quoted: msg },
          );
        } catch (replyError) {
          console.error(
            `[play] could not send failure reply: ${MediaAPIs.safeErrorMessage(replyError)}`,
          );
        }
      }
    },
  },

  // ---- .soundcloud (sc) ----
  {
    name: 'soundcloud',
    aliases: ['sc', 'scdl', 'scplay', 'soundclouddl'],
    description: 'Search and download SoundCloud tracks',
    usage: '.soundcloud <track name | soundcloud link>',
    async execute(sock, msg, args, extra) {
      if (!args.length) {
        return extra.reply(
          `🎧 *SoundCloud Downloader*\n\n` +
            `*Usage:*\n` +
            `• \`.soundcloud faded\` — search by name\n` +
            `• \`.soundcloud https://soundcloud.com/...\` — download via link\n` +
            `• Reply to a message with \`.soundcloud\` — use replied text as query`,
        );
      }
      let query = args.join(' ').trim();
      if (!query) {
        const quoted = extra?.quoted;
        query = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
      }
      if (!query) {
        return extra.reply(
          '🎧 Provide a track name or SoundCloud link.\nExample: `.soundcloud Faded`',
        );
      }
      if (query.length > 200) {
        return extra.reply('📝 Query too long! Max 200 chars.');
      }
      const from = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const originalSender = msg.key.participant || msg.key.remoteJid;
      // Direct SoundCloud URL — skip search, straight to format buttons
      if (isSoundCloudUrl(query)) {
        await sock.sendMessage(from, {
          react: {
            text: '🔗',
            key: msg.key,
          },
        });
        const fmtDateNow = Date.now();
        await sendButtons(
          sock,
          from,
          {
            title: `🎧 SOUNDCLOUD LINK`,
            text: `⿻ *Link:* ${query}\n\n` + `*Select download format:*`,
            footer: `Made by ${database.getBotSetting('botName')}`,
            buttons: getFormatButtons(fmtDateNow),
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        // Listen for format — persistent, no expiry, multi-tap
        const handleDirectFormat = async (event) => {
          const fmtMsg = event.messages[0];
          if (!fmtMsg?.message) return;
          const fmtId = extractButtonResponseId(fmtMsg);
          if (!fmtId) return;
          if (!fmtId.includes('scfmt_') || !fmtId.includes(`_${fmtDateNow}`)) return;
          if (fmtMsg.key?.remoteJid !== from) return;
          const fmtSender = getResponseSender(fmtMsg);
          if (from.endsWith('@g.us') && fmtSender !== originalSender) return;
          // ✅ No sock.ev.off — multi-tap
          const formatType = fmtId.replace(prefix, '').split('_')[1];
          await sock.sendMessage(from, {
            react: {
              text: '⏬',
              key: msg.key,
            },
          });
          try {
            const apiData = await downloadSoundCloud(query);
            const tempDir = path.join(__dirname, 'temp');
            if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
            const filePath = path.join(tempDir, `sc_${fmtDateNow}.mp3`);
            const audioStream = await axios({
              method: 'get',
              url: apiData.downloadUrl,
              responseType: 'stream',
              timeout: 120000,
            });
            const writer = fs.createWriteStream(filePath);
            audioStream.data.pipe(writer);
            await new Promise((resolve, reject) => {
              writer.on('finish', resolve);
              writer.on('error', reject);
            });
            if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
              throw new Error('Download failed — file is empty');
            }
            const cleanTitle = (apiData.title || '').replace(/[^\w\s.-]/gi, '').substring(0, 100);
            if (formatType === 'audio') {
              await sock.sendMessage(
                from,
                {
                  audio: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                },
                {
                  quoted: fmtMsg,
                },
              );
            } else if (formatType === 'audiodoc') {
              await sock.sendMessage(
                from,
                {
                  document: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                  fileName: `${cleanTitle}.mp3`,
                  caption: `🎧 ${apiData.title}\n> ${database.getBotSetting('botName')}`,
                },
                {
                  quoted: fmtMsg,
                },
              );
            }
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            await sock.sendMessage(from, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } catch (error) {
            console.error('[soundcloud] link download error:', error.message);
            if (
              await tryCypherFallback({
                sock, chatId: from, msg: fmtMsg, extra, url: query, type: 'audio',
                kind: formatType === 'audiodoc' ? 'document-audio' : 'audio',
                caption: (title, botName) => `🎧 ${title}\n> ${botName}`,
              })
            ) return;
            await sock.sendMessage(from, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            await sock.sendMessage(
              from,
              {
                text: `🚫 Error: ${error.message}\n\n_Try again later._`,
              },
              {
                quoted: fmtMsg,
              },
            );
          }
        };
        sock.ev.on('messages.upsert', handleDirectFormat);
        // ✅ No setTimeout — no expiry
        return;
      }
      // Search flow
      await sock.sendMessage(from, {
        react: {
          text: '🔍',
          key: msg.key,
        },
      });
      let tracks;
      try {
        tracks = await searchSoundCloud(query);
      } catch (e) {
        console.error('[soundcloud] search error:', e.message);
        return extra.reply(`❌ Search failed: ${e.message}`);
      }
      const dateNow = Date.now();
      // Build track list using actual response fields: author.name, like_count, play_count
      const trackList = tracks
        .map(
          (t, i) =>
            `*${i + 1}.* ${t.title}\n` +
            `    🎤 ${t.author?.name || 'N/A'}  •  ⏱ ${t.duration || 'N/A'}\n` +
            `    ❤️ ${t.like_count || '0'}  •  ▶️ ${t.play_count || '0'}`,
        )
        .join('\n\n');
      // Step 2: Send track-selection buttons
      await sendButtons(
        sock,
        from,
        {
          title: `🎧 SOUNDCLOUD SEARCH`,
          text: `*Query:* _${query}_\n\n` + `${trackList}\n\n` + `*Select a track to download:*`,
          footer: `Made by ${database.getBotSetting('botName')}`,
          buttons: getTrackButtons(tracks, dateNow),
        },
        {
          quoted: msg,
        },
      );
      await sock.sendMessage(from, {
        react: {
          text: '✅',
          key: msg.key,
        },
      });
      // Step 3: Track selection — persistent, multi-tap
      const handleTrackSelect = async (event) => {
        const messageData = event.messages[0];
        if (!messageData?.message) return;
        const selectedId = extractButtonResponseId(messageData);
        if (!selectedId) return;
        if (!selectedId.includes('sctrack_') || !selectedId.includes(`_${dateNow}`)) return;
        if (messageData.key?.remoteJid !== from) return;
        const responseSender = getResponseSender(messageData);
        if (from.endsWith('@g.us') && responseSender !== originalSender) return;
        // ✅ No sock.ev.off — allows picking different tracks repeatedly

        const match = selectedId.replace(prefix, '').match(/^sctrack_(\d+)_/);
        if (!match) return;
        const track = tracks[parseInt(match[1])];
        if (!track) return;
        // Step 4: Format buttons
        const fmtDateNow = Date.now();
        await sendButtons(
          sock,
          from,
          {
            title: `🎧 ${track.title}`,
            text:
              `⿻ *Title:*    ${track.title}\n` +
              `⿻ *Artist:*   ${track.author?.name || 'N/A'}\n` +
              `⿻ *Duration:* ${track.duration || 'N/A'}\n` +
              `⿻ *Likes:*    ${track.like_count || '0'}\n` +
              `⿻ *Plays:*    ${track.play_count || '0'}\n` +
              `⿻ *Released:* ${track.release_date || 'N/A'}\n` +
              `⿻ *Link:*     ${track.url || 'N/A'}\n\n` +
              `*Select download format:*`,
            footer: `Made by ${database.getBotSetting('botName')}`,
            buttons: getFormatButtons(fmtDateNow),
          },
          {
            quoted: messageData,
          },
        );
        await sock.sendMessage(from, {
          react: {
            text: '⬇️',
            key: msg.key,
          },
        });
        // Step 5: Format selection — persistent, multi-tap
        const handleFormatSelect = async (fmtEvent) => {
          const fmtMsg = fmtEvent.messages[0];
          if (!fmtMsg?.message) return;
          const fmtId = extractButtonResponseId(fmtMsg);
          if (!fmtId) return;
          if (!fmtId.includes('scfmt_') || !fmtId.includes(`_${fmtDateNow}`)) return;
          if (fmtMsg.key?.remoteJid !== from) return;
          const fmtSender = getResponseSender(fmtMsg);
          if (from.endsWith('@g.us') && fmtSender !== originalSender) return;
          // ✅ No sock.ev.off — multi-tap allowed

          const formatType = fmtId.replace(prefix, '').split('_')[1];
          await sock.sendMessage(from, {
            react: {
              text: '⏬',
              key: msg.key,
            },
          });
          // Step 6: Download & send
          try {
            if (!track.url || !isSoundCloudUrl(track.url)) {
              throw new Error('Track has no valid SoundCloud URL');
            }
            const apiData = await downloadSoundCloud(track.url);
            const tempDir = path.join(__dirname, 'temp');
            if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
            const filePath = path.join(tempDir, `sc_${fmtDateNow}.mp3`);
            const audioStream = await axios({
              method: 'get',
              url: apiData.downloadUrl,
              responseType: 'stream',
              timeout: 120000,
            });
            const writer = fs.createWriteStream(filePath);
            audioStream.data.pipe(writer);
            await new Promise((resolve, reject) => {
              writer.on('finish', resolve);
              writer.on('error', reject);
            });
            if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
              throw new Error('Download failed — file is empty');
            }
            const rawTitle = apiData.title || track.title || '';
            const cleanTitle = rawTitle.replace(/[^\w\s.-]/gi, '').substring(0, 100);
            if (formatType === 'audio') {
              await sock.sendMessage(
                from,
                {
                  audio: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                },
                {
                  quoted: fmtMsg,
                },
              );
            } else if (formatType === 'audiodoc') {
              await sock.sendMessage(
                from,
                {
                  document: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                  fileName: `${cleanTitle}.mp3`,
                  caption: `🎧 ${rawTitle}\n> ${database.getBotSetting('botName')}`,
                },
                {
                  quoted: fmtMsg,
                },
              );
            }
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            await sock.sendMessage(from, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } catch (error) {
            console.error('[soundcloud] download error:', error.message);
            if (
              await tryCypherFallback({
                sock, chatId: from, msg: fmtMsg, extra, url: track.url, type: 'audio',
                kind: formatType === 'audiodoc' ? 'document-audio' : 'audio',
                caption: (title, botName) => `🎧 ${title || track.title || ''}\n> ${botName}`,
              })
            ) return;
            await sock.sendMessage(from, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            await sock.sendMessage(
              from,
              {
                text: `🚫 Error: ${error.message}\n\n_Try again later._`,
              },
              {
                quoted: fmtMsg,
              },
            );
          }
        };
        sock.ev.on('messages.upsert', handleFormatSelect);
      };
      sock.ev.on('messages.upsert', handleTrackSelect);
    },
  },

  // ---- .spotify (sp) ----
  {
    name: 'spotify',
    aliases: ['sp', 'spdl', 'spplay', 'spotifydl'],
    description: 'Search and download Spotify songs',
    usage: '.spotify <song name>',
    async execute(sock, msg, args, extra) {
      let query = (args || []).join(' ').trim();
      if (!query) {
        const quoted = extra?.quoted;
        query = (quoted?.conversation || quoted?.extendedTextMessage?.text || '').trim();
      }
      if (!query) {
        return extra.reply(
          `🎵 *Spotify Downloader*\n\n` +
            `*Usage:*\n` +
            `• \`.spotify faded\` — search + send\n` +
            `• Reply to a message with \`.spotify\` — use replied text as query`,
        );
      }
      if (query.length > 100) return extra.reply('📝 Song name too long! Max 100 chars.');
      const from = extra.from;
      let filePath;
      let track = null;
      let audioSent = false;
      try {
        await sock
          .sendMessage(from, {
            react: {
              text: '🔍',
              key: msg.key,
            },
          })
          .catch(() => {});
        // Step 1: Search (top result)
        track = await searchSpotify(query);
        await sock
          .sendMessage(from, {
            react: {
              text: '⬇️',
              key: msg.key,
            },
          })
          .catch(() => {});
        // Step 2: Get download link
        const apiData = await resolveDownload(track, query);
        // Step 3: Download file
        const tempDir = path.join(__dirname, 'temp');
        if (!fs.existsSync(tempDir))
          fs.mkdirSync(tempDir, {
            recursive: true,
          });
        filePath = path.join(tempDir, `sp_${Date.now()}.mp3`);
        const audioStream = await axios({
          method: 'get',
          url: apiData.downloadUrl,
          responseType: 'stream',
          timeout: 120000,
        });
        const writer = fs.createWriteStream(filePath);
        audioStream.data.pipe(writer);
        await new Promise((resolve, reject) => {
          writer.on('finish', resolve);
          writer.on('error', reject);
          audioStream.data.on('error', reject);
        });
        if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
          throw new Error('Download failed — file is empty');
        }
        const audioBuffer = fs.readFileSync(filePath);
        const rawTitle = apiData.title || track.title || 'spotify';
        const cleanTitle =
          rawTitle
            .replace(/[^\w\s.-]/gi, '')
            .trim()
            .substring(0, 100) || 'spotify';
        // Step 4: Send
        await sock.sendMessage(
          from,
          {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
          },
          {
            quoted: msg,
          },
        );
        audioSent = true;
        await sock.sendMessage(
          from,
          {
            document: audioBuffer,
            mimetype: 'audio/mpeg',
            fileName: `${cleanTitle}.mp3`,
            caption: `> ${database.getBotSetting('botName')}`,
          },
          {
            quoted: msg,
          },
        );
        await sock
          .sendMessage(from, {
            react: {
              text: '✅',
              key: msg.key,
            },
          })
          .catch(() => {});
      } catch (error) {
        console.error('[spotify] error:', error);
        if (
          !audioSent &&
          (await tryCypherFallback({
            sock, chatId: from, msg, extra,
            url: track?.url || (/^https?:\/\//i.test(query) ? query : ''),
            type: 'audio', documentCopy: true,
            documentCaption: (title, botName) => `> ${botName}`,
          }))
        ) {
          await sock.sendMessage(from, { react: { text: '✅', key: msg.key } }).catch(() => {});
          return;
        }
        await sock
          .sendMessage(from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          })
          .catch(() => {});
        await sock
          .sendMessage(
            from,
            {
              text: `🚫 Error: ${error.message}\n\n_Try again later._`,
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      } finally {
        if (filePath && fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch (_) {}
        }
      }
    },
  },

  // ---- .spotify2 (sp2) ----
  {
    name: 'spotify2',
    aliases: ['sp2', 'spdl2', 'spplay2', 'spotifydl2'],
    description: 'Search and download Spotify songs',
    usage: '.spotify2 sp <song name>',
    async execute(sock, msg, args, extra) {
      if (!args.length) {
        return extra.reply(
          `🎵 *Spotify Downloader*\n\n` +
            `*Usage:*\n` +
            `• \`.spotify faded\` — search + download\n` +
            `• Reply to a message with \`.spotify\` — use replied text as query`,
        );
      }
      let query = args.join(' ').trim();
      if (!query) {
        const quoted = extra?.quoted;
        query = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
      }
      if (!query) {
        return extra.reply('🎵 Provide a song name.\nExample: `.spotify Faded`');
      }
      if (query.length > 100) {
        return extra.reply('📝 Song name too long! Max 100 chars.');
      }
      const from = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const originalSender = msg.key.participant || msg.key.remoteJid;
      await sock.sendMessage(from, {
        react: {
          text: '🔍',
          key: msg.key,
        },
      });
      // Step 1: Search
      let tracks;
      try {
        tracks = await spotify2SearchSpotify(query);
      } catch (e) {
        console.error('[spotify] search error:', e.message);
        return extra.reply(`❌ Search failed: ${e.message}`);
      }
      const dateNow = Date.now();
      const trackList = tracks
        .map(
          (t, i) =>
            `*${i + 1}.* ${t.title}\n` +
            `    ⏱ ${t.duration}  •  🔥 ${t.popularity ?? 'N/A'}  •  💿 ${t.album}`,
        )
        .join('\n\n');
      // Step 2: Send track-selection buttons
      await sendButtons(
        sock,
        from,
        {
          title: `🎵 SPOTIFY SEARCH`,
          text: `*Query:* _${query}_\n\n` + `${trackList}\n\n` + `*Select a track to download:*`,
          footer: `Made by ${database.getBotSetting('botName')}`,
          buttons: spotify2GetTrackButtons(tracks, dateNow),
        },
        {
          quoted: msg,
        },
      );
      await sock.sendMessage(from, {
        react: {
          text: '✅',
          key: msg.key,
        },
      });
      // Step 3: Listen for track selection — persistent, multi-tap
      const handleTrackSelect = async (event) => {
        const messageData = event.messages[0];
        if (!messageData?.message) return;
        const selectedId = spotify2ExtractButtonResponseId(messageData);
        if (!selectedId) return;
        if (!selectedId.includes(`sptrack_`) || !selectedId.includes(`_${dateNow}`)) return;
        if (messageData.key?.remoteJid !== from) return;
        const responseSender = spotify2GetResponseSender(messageData);
        if (from.endsWith('@g.us') && responseSender !== originalSender) return;
        // ✅ No sock.ev.off — allows picking different tracks repeatedly

        const match = selectedId.replace(prefix, '').match(/^sptrack_(\d+)_/);
        if (!match) return;
        const trackIndex = parseInt(match[1]);
        const track = tracks[trackIndex];
        if (!track) return;
        // Step 4: Send format-selection buttons
        const fmtDateNow = Date.now();
        await sendButtons(
          sock,
          from,
          {
            title: `🎵 ${track.title}`,
            text:
              `⿻ *Title:*    ${track.title}\n` +
              `⿻ *Artist:*   ${track.artist}\n` +
              `⿻ *Album:*    ${track.album}\n` +
              `⿻ *Duration:* ${track.duration}\n` +
              `⿻ *Released:* ${track.release_date || 'N/A'}\n` +
              `⿻ *Link:*     ${track.url}\n\n` +
              `*Select download format:*`,
            footer: `Made by ${database.getBotSetting('botName')}`,
            buttons: spotify2GetFormatButtons(fmtDateNow),
          },
          {
            quoted: messageData,
          },
        );
        await sock.sendMessage(from, {
          react: {
            text: '⬇️',
            key: msg.key,
          },
        });
        // Step 5: Listen for format selection — persistent, multi-tap
        const handleFormatSelect = async (fmtEvent) => {
          const fmtMsg = fmtEvent.messages[0];
          if (!fmtMsg?.message) return;
          const fmtId = spotify2ExtractButtonResponseId(fmtMsg);
          if (!fmtId) return;
          if (!fmtId.includes(`spfmt_`) || !fmtId.includes(`_${fmtDateNow}`)) return;
          if (fmtMsg.key?.remoteJid !== from) return;
          const fmtSender = spotify2GetResponseSender(fmtMsg);
          if (from.endsWith('@g.us') && fmtSender !== originalSender) return;
          // ✅ No sock.ev.off — allows re-downloading in different formats

          await sock.sendMessage(from, {
            react: {
              text: '⏬',
              key: msg.key,
            },
          });
          // Step 6: Download & send
          try {
            const formatType = fmtId.replace(prefix, '').split('_')[1];
            const exactQuery = `${track.artist} - ${track.title}`;
            const apiData = await spotify2DownloadSpotify(exactQuery);
            const tempDir = path.join(__dirname, 'temp');
            if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
            const filePath = path.join(tempDir, `sp_${fmtDateNow}.mp3`);
            const audioStream = await axios({
              method: 'get',
              url: apiData.downloadUrl,
              responseType: 'stream',
              timeout: 120000,
            });
            const writer = fs.createWriteStream(filePath);
            audioStream.data.pipe(writer);
            await new Promise((resolve, reject) => {
              writer.on('finish', resolve);
              writer.on('error', reject);
            });
            if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
              throw new Error('Download failed — file is empty');
            }
            const rawTitle = apiData.title || track.title || '';
            const cleanTitle = rawTitle.replace(/[^\w\s.-]/gi, '').substring(0, 100);
            if (formatType === 'audio') {
              await sock.sendMessage(
                from,
                {
                  audio: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                },
                {
                  quoted: fmtMsg,
                },
              );
            } else if (formatType === 'audiodoc') {
              await sock.sendMessage(
                from,
                {
                  document: {
                    url: filePath,
                  },
                  mimetype: 'audio/mpeg',
                  fileName: `${cleanTitle}.mp3`,
                  caption: `> ${database.getBotSetting('botName')}`,
                },
                {
                  quoted: fmtMsg,
                },
              );
            }
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            await sock.sendMessage(from, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } catch (error) {
            console.error('[spotify] download error:', error.message);
            const formatType2 = fmtId.replace(prefix, '').split('_')[1];
            if (
              await tryCypherFallback({
                sock, chatId: from, msg: fmtMsg, extra, url: track.url, type: 'audio',
                kind: formatType2 === 'audiodoc' ? 'document-audio' : 'audio',
                caption: (title, botName) => `> ${botName}`,
              })
            ) return;
            await sock.sendMessage(from, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            await sock.sendMessage(
              from,
              {
                text: `🚫 Error: ${error.message}\n\n_Try again later._`,
              },
              {
                quoted: fmtMsg,
              },
            );
          }
        };
        sock.ev.on('messages.upsert', handleFormatSelect);
      };
      sock.ev.on('messages.upsert', handleTrackSelect);
    },
  },

  // ---- .tiktok2 (tt2) ----
  {
    name: 'tiktok2',
    aliases: ['tt2', 'ttdl2', 'tiktokdl2', 'tiktokvideo2'],
    description: 'Download TikTok videos without watermark',
    usage: '.tiktok2 tiktok <TikTok URL>',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      let ttUrl = '';
      let ttSent = false;
      const ttFallback = () =>
        !ttSent && tryCypherFallback({ sock, chatId: from, msg, extra, url: ttUrl, type: 'video' });
      try {
        if (tiktokProcessedMessages.has(msg.key.id)) return;
        tiktokProcessedMessages.add(msg.key.id);
        trimMemorySet(tiktokProcessedMessages, MEDIA_DEDUPE_MAX);
        setTimeout(() => tiktokProcessedMessages.delete(msg.key.id), 5 * 60 * 1000).unref?.();
        const url = args.join(' ').trim();
        ttUrl = url;
        if (!url) {
          return await sock.sendMessage(
            from,
            {
              text: `❌ Please provide a TikTok URL.\n\nUsage: \`${database.getBotSetting('prefix') || '.'}tiktok <URL>\``,
            },
            {
              quoted: msg,
            },
          );
        }
        if (!tiktokPattern.test(url)) {
          return await sock.sendMessage(
            from,
            {
              text: '❌ Invalid TikTok URL. Please send a valid TikTok video link.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        let videoUrl = null;
        let imageUrls = [];
        let primaryError = null;
        try {
          const apiResponse = await axios.get(
            `https://tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`,
            {
              timeout: 15000,
              headers: {
                'User-Agent': 'Mozilla/5.0',
              },
            },
          );
          const body = apiResponse.data || {};
          const data = body.data;
          if (body.code === 0 && data) {
            videoUrl = data.hdplay || data.play || data.wmplay || null;
          }
          if (!videoUrl) primaryError = body.msg || 'Primary TikTok API returned no video URL';
        } catch (error) {
          primaryError = error.message || 'Primary TikTok API failed';
          console.error('[tiktok] Primary API error:', primaryError);
        }
        if (!videoUrl) {
          try {
            const fallback = await MediaAPIs.getKnightTikTokByUrl(url);
            videoUrl = fallback.videoUrl;
            imageUrls = fallback.images || [];
          } catch (error) {
            console.error('[tiktok] KnightBot fallback failed:', error.message || error);
          }
        }
        const botName = database.getBotSetting('botName') || 'JuneX-Ultra';
        if (!videoUrl && imageUrls.length) {
          for (const [index, imageUrl] of imageUrls.slice(0, 10).entries()) {
            await sock.sendMessage(
              from,
              {
                image: {
                  url: imageUrl,
                },
                ...(index === 0
                  ? {
                      caption: botName,
                    }
                  : { __skipCommonFooter: true }),
              },
              {
                quoted: msg,
              },
            );
          }
          ttSent = true;
          await sock.sendMessage(from, {
            react: {
              text: '✅',
              key: msg.key,
            },
          });
          return;
        }
        if (!videoUrl) {
          if (await ttFallback()) {
            await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            return;
          }
          console.error('[tiktok] Both download APIs failed:', primaryError || 'no media URL');
          await sock.sendMessage(from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return await sock.sendMessage(
            from,
            {
              text: '❌ Failed to fetch video. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(
          from,
          {
            video: {
              url: videoUrl,
            },
            mimetype: 'video/mp4',
            caption: botName,
          },
          {
            quoted: msg,
          },
        );
        ttSent = true;
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[tiktok] command error:', error.message || error);
        if (await ttFallback()) {
          await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
          return;
        }
        await sock.sendMessage(from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await sock.sendMessage(
          from,
          {
            text: '❌ An unexpected error occurred. Please try again.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .trim ----
  {
    name: 'trim',
    aliases: ['trimvid', 'trimaudio', 'cut', 'cutmedia'],
    description: 'Trim an audio or video file to a specific time range',
    usage: '.trim <start> <end> (reply to an audio or video)',
    async execute(sock, msg, args) {
      const chatId = msg.key.remoteJid;
      const inputPath = path.join(getTempDir(), `input_${Date.now()}`);
      const outputPath = path.join(getTempDir(), `trim_${Date.now()}`);
      try {
        await sock.sendMessage(chatId, {
          react: {
            text: '✂️',
            key: msg.key,
          },
        });
        if (!args || args.length < 2) {
          return sock.sendMessage(
            chatId,
            {
              text: '❌ Reply to an audio or video file with start and end time.\n\nExample: `.trim 0:10 0:30`',
            },
            {
              quoted: msg,
            },
          );
        }
        const [startTime, endTime] = args;
        const timeRegex = /^(\d{1,2}:)?[0-5]?\d:[0-5]?\d$/;
        if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
          return sock.sendMessage(
            chatId,
            {
              text: '⚠️ Invalid time format. Use MM:SS or HH:MM:SS\nExample: `.trim 0:30 1:45`',
            },
            {
              quoted: msg,
            },
          );
        }
        const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
        if (!contextInfo?.quotedMessage) {
          return sock.sendMessage(
            chatId,
            {
              text: '❌ Please reply to an audio or video file with this command.',
            },
            {
              quoted: msg,
            },
          );
        }
        const quotedMsg = contextInfo.quotedMessage;
        const audioMsg = quotedMsg.audioMessage;
        const videoMsg = quotedMsg.videoMessage;
        if (!audioMsg && !videoMsg) {
          return sock.sendMessage(
            chatId,
            {
              text: '❌ Unsupported media type. Please reply to an audio or video file.',
            },
            {
              quoted: msg,
            },
          );
        }
        const fullQuotedMessage = {
          key: {
            remoteJid: contextInfo.remoteJid || chatId,
            fromMe: false,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant,
          },
          message: quotedMsg,
        };
        const mediaBuffer = await downloadMediaMessage(
          fullQuotedMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!mediaBuffer || mediaBuffer.length === 0) {
          return sock.sendMessage(
            chatId,
            {
              text: '❌ Failed to download the media. Please try again.',
            },
            {
              quoted: msg,
            },
          );
        }
        const isAudio = !!audioMsg;
        // Write with a neutral extension so ffmpeg probes the real format
        const inputFile = inputPath + (isAudio ? '.tmp' : '.tmp');
        const outputFile = outputPath + (isAudio ? '.mp3' : '.mp4');
        fs.writeFileSync(inputFile, mediaBuffer);
        // Build ffmpeg args
        // Audio: always re-encode to MP3 — avoids any codec/container mismatch
        //        (WhatsApp voice notes can be AAC in MP4, Opus in OGG, etc.)
        // Video: copy video stream as-is, re-encode audio to AAC to avoid mismatch
        const ffmpegArgs = isAudio
          ? [
              '-y',
              '-i',
              inputFile,
              '-ss',
              startTime,
              '-to',
              endTime,
              '-vn',
              // no video
              '-c:a',
              'libmp3lame',
              // always re-encode → no container mismatch
              '-q:a',
              '2',
              // VBR quality ~190 kbps
              outputFile,
            ]
          : [
              '-y',
              '-i',
              inputFile,
              '-ss',
              startTime,
              '-to',
              endTime,
              '-c:v',
              'copy',
              // copy video stream (fast, no quality loss)
              '-c:a',
              'aac',
              // re-encode audio to AAC for MP4 compatibility
              '-b:a',
              '128k',
              '-movflags',
              '+faststart',
              outputFile,
            ];
        await new Promise((resolve, reject) => {
          execFile(ffmpegPath(), ffmpegArgs, (error, _stdout, stderr) => {
            deleteTempFile(inputFile);
            if (error) {
              console.error('[Trim] FFmpeg stderr:', stderr);
              return reject(
                new Error(
                  `FFmpeg failed: ${stderr?.split('\n').slice(-4).join(' ').trim() || error.message}`,
                ),
              );
            }
            resolve();
          });
        });
        if (!fs.existsSync(outputFile) || fs.statSync(outputFile).size === 0) {
          throw new Error('Trim produced an empty file — check the time range.');
        }
        await sock.sendMessage(
          chatId,
          {
            text: `_✂️ Trimmed clip ready!_`,
          },
          {
            quoted: msg,
          },
        );
        const trimmedBuffer = fs.readFileSync(outputFile);
        const messageContent = isAudio
          ? {
              audio: trimmedBuffer,
              mimetype: 'audio/mpeg',
              fileName: 'trimmed.mp3',
            }
          : {
              video: trimmedBuffer,
              mimetype: 'video/mp4',
              fileName: 'trimmed.mp4',
            };
        await sock.sendMessage(chatId, messageContent, {
          quoted: msg,
        });
      } catch (error) {
        console.error('[Trim] Error:', error);
        return sock.sendMessage(
          chatId,
          {
            text: `🚫 Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      } finally {
        // Clean up any leftover temp files
        [`${inputPath}.tmp`, `${outputPath}.mp3`, `${outputPath}.mp4`].forEach((f) => {
          try {
            if (fs.existsSync(f)) fs.unlinkSync(f);
          } catch (_) {}
        });
      }
    },
  },

  // ---- .tt ----
  {
    name: 'tt',
    aliases: ['tik', 'tiktok', 'tiktokdl'],
    description: 'Download TikTok videos without watermark',
    usage: '.tt tiktok <TikTok URL>',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      let ttUrl = '';
      let ttSent = false;
      const ttFallback = () =>
        !ttSent && tryCypherFallback({ sock, chatId: from, msg, extra, url: ttUrl, type: 'video' });
      try {
        if (ttProcessedMessages.has(msg.key.id)) return;
        ttProcessedMessages.add(msg.key.id);
        trimMemorySet(ttProcessedMessages, MEDIA_DEDUPE_MAX);
        setTimeout(() => ttProcessedMessages.delete(msg.key.id), 5 * 60 * 1000).unref?.();
        const url = args.join(' ').trim();
        ttUrl = url;
        if (!url) {
          return await sock.sendMessage(
            from,
            {
              text: `❌ Please provide a TikTok URL.\n\nUsage: \`${database.getBotSetting('prefix') || '.'}tiktok <URL>\``,
            },
            {
              quoted: msg,
            },
          );
        }
        if (!ttTiktokPattern.test(url)) {
          return await sock.sendMessage(
            from,
            {
              text: '❌ Invalid TikTok URL. Please send a valid TikTok video link.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        let videoUrl = null;
        let imageUrls = [];
        let primaryError = null;
        try {
          const apiResponse = await axios.get(
            `https://tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`,
            {
              timeout: 15000,
              headers: {
                'User-Agent': 'Mozilla/5.0',
              },
            },
          );
          const body = apiResponse.data || {};
          const data = body.data;
          if (body.code === 0 && data) {
            videoUrl = data.hdplay || data.play || data.wmplay || null;
          }
          if (!videoUrl) primaryError = body.msg || 'Primary TikTok API returned no video URL';
        } catch (error) {
          primaryError = error.message || 'Primary TikTok API failed';
          console.error('[tiktok] Primary API error:', primaryError);
        }
        if (!videoUrl) {
          try {
            const fallback = await MediaAPIs.getKnightTikTokByUrl(url);
            videoUrl = fallback.videoUrl;
            imageUrls = fallback.images || [];
          } catch (error) {
            console.error('[tiktok] KnightBot fallback failed:', error.message || error);
          }
        }
        const botName = database.getBotSetting('botName') || 'JuneX-Ultra';
        if (!videoUrl && imageUrls.length) {
          for (const [index, imageUrl] of imageUrls.slice(0, 10).entries()) {
            await sock.sendMessage(
              from,
              {
                image: {
                  url: imageUrl,
                },
                ...(index === 0
                  ? {
                      caption: botName,
                    }
                  : { __skipCommonFooter: true }),
              },
              {
                quoted: msg,
              },
            );
          }
          ttSent = true;
          await sock.sendMessage(from, {
            react: {
              text: '✅',
              key: msg.key,
            },
          });
          return;
        }
        if (!videoUrl) {
          if (await ttFallback()) {
            await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            return;
          }
          console.error('[tiktok] Both download APIs failed:', primaryError || 'no media URL');
          await sock.sendMessage(from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return await sock.sendMessage(
            from,
            {
              text: '❌ Failed to fetch video. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(
          from,
          {
            video: {
              url: videoUrl,
            },
            mimetype: 'video/mp4',
            caption: botName,
          },
          {
            quoted: msg,
          },
        );
        ttSent = true;
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[tiktok] command error:', error.message || error);
        if (await ttFallback()) {
          await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
          return;
        }
        await sock.sendMessage(from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await sock.sendMessage(
          from,
          {
            text: '❌ An unexpected error occurred. Please try again.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .tgv (tgr) ----
  {
    name: 'tgv',
    aliases: ['tgr', 'tgreel', 'treel'],
    description: 'Download a Telegram video/reel from a public post link',
    usage: '.tgv <telegram link>',
    // Parser/fetcher seams for tests (mocked HTTP, fixture HTML).
    parseTelegramPostLink,
    parseTelegramEmbedHtml,
    parseTelegramPreviewHtml,
    fetchTelegramPostMedia,
    downloadTelegramMedia,
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const react = async (text) => {
        try {
          await sock.sendMessage(from, { react: { text, key: msg.key } });
        } catch (_) { /* reaction is optional */ }
      };
      const input = getInput(msg, args);
      if (!input) {
        return extra.reply(
          `📥 *Telegram Video Downloader*\n\n` +
            `Send a public Telegram post link and I will download its video.\n\n` +
            `Usage: *${prefix}tgv https://t.me/channel/123*\n` +
            `Also works: *${prefix}tgr <link>*`,
        );
      }
      const link = parseTelegramPostLink(input);
      if (!link) {
        return extra.reply(
          `❌ That is not a Telegram post link.\n\n` +
            `Send a link like *https://t.me/channel/123*:\n` +
            `*${prefix}tgv https://t.me/channel/123*`,
        );
      }
      // Test seam only; production extra never carries an HTTP getter.
      const httpGet = typeof extra.__tgvHttpGet === 'function' ? extra.__tgvHttpGet : axios.get;
      await react('⏳');
      try {
        const { kind, mediaUrl } = await fetchTelegramPostMedia(link, httpGet);
        const buffer = await downloadTelegramMedia(mediaUrl, httpGet);
        const botName = database.getBotSetting('botName') || 'June-X Ultra';
        // One clean caption: the brand once, same as .tt. The central
        // footer/caption dedupe handles the rest.
        if (kind === 'photo') {
          await sock.sendMessage(
            from,
            { image: buffer, caption: botName },
            { quoted: msg },
          );
        } else {
          await sock.sendMessage(
            from,
            { video: buffer, mimetype: 'video/mp4', caption: botName },
            { quoted: msg },
          );
        }
        await react('✅');
      } catch (error) {
        console.error('[tgv] download error:', error?.message || error);
        await react('❌');
        const friendly = {
          private: `🔒 ${error.message}`,
          'not-public': `🔒 ${error.message}`,
          'not-found': `❌ ${error.message}`,
          'no-media': `❌ ${error.message}`,
          'too-large': `❌ ${error.message}`,
          'download-failed':
            '❌ Failed to download that Telegram video. Please check the link is a public post and try again.',
        }[error?.code];
        return extra.reply(
          friendly ||
            '❌ Failed to download that Telegram video. Please try again later.',
        );
      }
    },
  },

  // ---- .twitter (tw) ----
  {
    name: 'twitter',
    aliases: ['tw', 'xdl', 'twdl', 'xdown', 'twitterdl'],
    description: 'Download Twitter/X videos and images',
    usage: '.twitter <tweet url>',
    async execute(sock, msg, args, extra) {
      if (!args.length) {
        return extra.reply(
          `🐦 *Twitter/X Downloader*\n\n` +
            `*Usage:*\n` +
            `• \`.twitter https://twitter.com/user/status/...\` — download media\n` +
            `• \`.twitter https://x.com/user/status/...\` — also works\n` +
            `• Reply to a message with \`.twitter\` — use replied text as link`,
        );
      }
      let query = args.join(' ').trim();
      if (!query) {
        const quoted = extra?.quoted;
        query = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
      }
      if (!query) {
        return extra.reply(
          '🐦 Provide a Twitter/X tweet URL.\nExample: `.twitter https://x.com/user/status/123`',
        );
      }
      if (!isTwitterUrl(query)) {
        return extra.reply('❌ Invalid URL. Please provide a valid Twitter/X tweet link.');
      }
      const from = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const originalSender = msg.key.participant || msg.key.remoteJid;
      await sock.sendMessage(from, {
        react: {
          text: '🔍',
          key: msg.key,
        },
      });
      // Step 1: Fetch tweet media info
      let mediaInfo;
      try {
        mediaInfo = await fetchTwitterMedia(query);
      } catch (e) {
        console.error('[twitter] fetch error:', e.message);
        if (
          await tryCypherFallback({
            sock, chatId: from, msg, extra, url: query, type: 'auto', kind: 'auto',
            caption: (title, botName) => `🐦 ${String(title || '').substring(0, 200)}\n> ${botName}`.trim(),
          })
        ) return;
        return extra.reply(`❌ Failed: ${e.message}`);
      }
      const { title, results } = mediaInfo;
      const dateNow = Date.now();
      // Step 2: Single item — skip selection, go straight to send-as
      if (results.length === 1) {
        const item = results[0];
        const fmtDateNow = Date.now();
        const isVideo = item.type === 'video';
        await sendButtons(
          sock,
          from,
          {
            title: `🐦 TWITTER DOWNLOADER`,
            text:
              `⿻ *Tweet:* ${title.substring(0, 200)}\n\n` +
              `⿻ *Type:* ${isVideo ? '🎬 Video' : '🖼️ Image'}\n\n` +
              `*Select how to receive:*`,
            footer: `Made by ${database.getBotSetting('botName')}`,
            buttons: isVideo
              ? getVideoFormatButtons(0, fmtDateNow)
              : getImageFormatButtons(0, fmtDateNow),
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        // Listen for format — persistent, multi-tap
        const handleSingleFormat = async (event) => {
          const fmtMsg = event.messages[0];
          if (!fmtMsg?.message) return;
          const fmtId = twitterExtractButtonResponseId(fmtMsg);
          if (!fmtId) return;
          if (!fmtId.includes(`_0_${fmtDateNow}`)) return;
          if (fmtMsg.key?.remoteJid !== from) return;
          const fmtSender = twitterGetResponseSender(fmtMsg);
          if (from.endsWith('@g.us') && fmtSender !== originalSender) return;
          // ✅ No sock.ev.off — multi-tap
          await sock.sendMessage(from, {
            react: {
              text: '⏬',
              key: msg.key,
            },
          });
          try {
            await downloadAndSend({
              sock,
              from,
              msg: fmtMsg,
              item,
              title,
              fmtId,
              prefix,
              dateNow: fmtDateNow,
            });
            await sock.sendMessage(from, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } catch (error) {
            console.error('[twitter] send error:', error.message);
            const fmtKind = fmtId.replace(prefix, '').split('_')[2];
            if (
              await tryCypherFallback({
                sock, chatId: from, msg: fmtMsg, extra, url: query,
                type: isVideo ? 'video' : 'auto',
                kind: fmtKind === 'videodoc' ? 'document-video'
                  : fmtKind === 'imagedoc' ? 'document-image'
                  : isVideo ? 'video' : 'image',
                caption: (t, botName) => `🐦 ${String(title || t || '').substring(0, 200)}\n> ${botName}`,
              })
            ) return;
            await sock.sendMessage(from, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            await sock.sendMessage(
              from,
              {
                text: `🚫 Error: ${error.message}\n\n_Try again later._`,
              },
              {
                quoted: fmtMsg,
              },
            );
          }
        };
        sock.ev.on('messages.upsert', handleSingleFormat);
        // ✅ No setTimeout — no expiry
        return;
      }
      // Step 3: Multiple items — show item selection buttons
      const itemList = results
        .map(
          (item, i) => `*${i + 1}.* ${item.type === 'video' ? '🎬 Video' : '🖼️ Image'} #${item.id}`,
        )
        .join('\n');
      await sendButtons(
        sock,
        from,
        {
          title: `🐦 TWITTER DOWNLOADER`,
          text:
            `⿻ *Tweet:* ${title.substring(0, 200)}\n\n` +
            `${itemList}\n\n` +
            `*Select media to download:*`,
          footer: `Made by ${database.getBotSetting('botName')}`,
          buttons: getItemButtons(results, dateNow),
        },
        {
          quoted: msg,
        },
      );
      await sock.sendMessage(from, {
        react: {
          text: '✅',
          key: msg.key,
        },
      });
      // Step 4: Item selection — persistent, multi-tap
      const handleItemSelect = async (event) => {
        const messageData = event.messages[0];
        if (!messageData?.message) return;
        const selectedId = twitterExtractButtonResponseId(messageData);
        if (!selectedId) return;
        if (!selectedId.includes('tw_item_') || !selectedId.includes(`_${dateNow}`)) return;
        if (messageData.key?.remoteJid !== from) return;
        const responseSender = twitterGetResponseSender(messageData);
        if (from.endsWith('@g.us') && responseSender !== originalSender) return;
        // ✅ No sock.ev.off — allows picking different items
        const match = selectedId.replace(prefix, '').match(/^tw_item_(\d+)_/);
        if (!match) return;
        const itemIndex = parseInt(match[1]);
        const item = results[itemIndex];
        if (!item) return;
        const isVideo = item.type === 'video';
        const fmtDateNow = Date.now();
        // Step 5: Send-as format buttons
        await sendButtons(
          sock,
          from,
          {
            title: `🐦 ${isVideo ? '🎬 VIDEO' : '🖼️ IMAGE'} — SEND AS`,
            text:
              `⿻ *Type:*  ${isVideo ? '🎬 Video' : '🖼️ Image'}\n` +
              `⿻ *Item:*  #${item.id}\n\n` +
              `*Select how to receive:*`,
            footer: `Made by ${database.getBotSetting('botName')}`,
            buttons: isVideo
              ? getVideoFormatButtons(itemIndex, fmtDateNow)
              : getImageFormatButtons(itemIndex, fmtDateNow),
          },
          {
            quoted: messageData,
          },
        );
        await sock.sendMessage(from, {
          react: {
            text: '⬇️',
            key: msg.key,
          },
        });
        // Step 6: Format selection — persistent, multi-tap
        const handleFormatSelect = async (event) => {
          const fmtMsg = event.messages[0];
          if (!fmtMsg?.message) return;
          const fmtId = twitterExtractButtonResponseId(fmtMsg);
          if (!fmtId) return;
          if (!fmtId.includes(`_${itemIndex}_${fmtDateNow}`)) return;
          if (fmtMsg.key?.remoteJid !== from) return;
          const fmtSender = twitterGetResponseSender(fmtMsg);
          if (from.endsWith('@g.us') && fmtSender !== originalSender) return;
          // ✅ No sock.ev.off — multi-tap
          await sock.sendMessage(from, {
            react: {
              text: '⏬',
              key: msg.key,
            },
          });
          try {
            await downloadAndSend({
              sock,
              from,
              msg: fmtMsg,
              item,
              title,
              fmtId,
              prefix,
              dateNow: fmtDateNow,
            });
            await sock.sendMessage(from, {
              react: {
                text: '✅',
                key: msg.key,
              },
            });
          } catch (error) {
            console.error('[twitter] download error:', error.message);
            await sock.sendMessage(from, {
              react: {
                text: '❌',
                key: msg.key,
              },
            });
            await sock.sendMessage(
              from,
              {
                text: `🚫 Error: ${error.message}\n\n_Try again later._`,
              },
              {
                quoted: fmtMsg,
              },
            );
          }
        };
        sock.ev.on('messages.upsert', handleFormatSelect);
      };
      sock.ev.on('messages.upsert', handleItemSelect);
    },
  },

  // ---- .video (ytv) ----
  {
    name: 'video',
    aliases: ['ytv', 'ytmp4', 'ytdl'],
    description: 'Download video from YouTube',
    usage: '.video <video name or URL>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      let fallbackUrl = '';
      let fallbackTitle = null;
      const videoFallback = () =>
        tryCypherFallback({
          sock, chatId, msg, extra, url: fallbackUrl, type: 'video',
          caption: (title) => `_${fallbackTitle || title || 'Unknown Title'}_`,
        });
      try {
        const searchQuery = args.join(' ').trim();
        if (!searchQuery) {
          return await sock.sendMessage(
            chatId,
            {
              text: '🎬 Please provide a video name or YouTube URL.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '🎬',
            key: msg.key,
          },
        });
        const isUrl = searchQuery.startsWith('http://') || searchQuery.startsWith('https://');
        let videoUrl = searchQuery;
        let title = null;
        // --- Metadata extraction (yts, best-effort) ---
        if (!isUrl) {
          const { videos } = await getYts()(searchQuery);
          if (!videos || videos.length === 0) {
            return await sock.sendMessage(
              chatId,
              {
                text: '❌ No videos found for that search.',
              },
              {
                quoted: msg,
              },
            );
          }
          const found = videos[0];
          videoUrl = found.url;
          title = found.title;
        } else {
          try {
            const ytId = MediaAPIs.extractYouTubeId(videoUrl);
            if (ytId) {
              const result = await getYts()({
                videoId: ytId,
              });
              if (result && result.title) {
                title = result.title;
              }
            }
          } catch (e) {}
        }
        fallbackUrl = videoUrl;
        fallbackTitle = title;
        // --- Video download via Supreme API ---
        const videoData = await MediaAPIs.getSupremeYouTubeVideoByUrl(videoUrl);
        if (!videoData || !videoData.download) {
          if (await videoFallback()) return;
          return await sock.sendMessage(
            chatId,
            {
              text: '❌ Failed to fetch video. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
        const finalTitle = title || videoData.title || 'Unknown Title';
        const safeTitle = finalTitle.replace(/[^\w\s\-()]/g, '').trim() || 'video';
        // `fallback` is optional (not set by the video APIs today, kept for parity with audio)
        const sources = [...new Set([videoData.download, videoData.fallback].filter(Boolean))];
        let sent = false;
        let lastErr;
        // --- Send as VIDEO (playable in-chat) ---
        for (const src of sources) {
          try {
            await sock.sendMessage(
              chatId,
              {
                video: {
                  url: src,
                },
                mimetype: 'video/mp4',
                fileName: `${safeTitle}.mp4`,
                caption: `_${finalTitle}_`,
              },
              {
                quoted: msg,
              },
            );
            sent = true;
            break;
          } catch (err) {
            lastErr = err;
          }
        }
        // --- Fallback: send as DOCUMENT if the inline video send failed (e.g. too large) ---
        if (!sent) {
          for (const src of sources) {
            try {
              await sock.sendMessage(
                chatId,
                {
                  document: {
                    url: src,
                  },
                  mimetype: 'video/mp4',
                  fileName: `${safeTitle}.mp4`,
                  caption: `_${finalTitle}_`,
                },
                {
                  quoted: msg,
                },
              );
              sent = true;
              break;
            } catch (err) {
              lastErr = err;
            }
          }
        }
        if (!sent) throw lastErr || new Error('video send failed');
      } catch (error) {
        console.error('Error in video command:', error);
        if (await videoFallback()) return;
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: '❌ Download failed. Please try again later.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .video2 (v2) ----
  {
    name: 'video2',
    aliases: ['v2', 'ytboth', 'mp3mp4', 'ytboth2'],
    description: 'Download both MP3 and MP4 from YouTube',
    usage: '.video2 <video name or URL>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      let fallbackUrl = '';
      let fallbackTitle = null;
      let video2AnySent = false;
      const video2Fallback = (which) =>
        tryCypherFallback({
          sock, chatId, msg, extra, url: fallbackUrl,
          type: which === 'audio' ? 'audio' : 'video',
          caption: (title) => `_${fallbackTitle || title || 'Unknown Title'}_`,
        });
      try {
        const searchQuery = args.join(' ').trim();
        if (!searchQuery) {
          return await sock.sendMessage(
            chatId,
            {
              text: '📥 Please provide a video name or YouTube URL.',
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '📥',
            key: msg.key,
          },
        });
        const isUrl = searchQuery.startsWith('http://') || searchQuery.startsWith('https://');
        let videoUrl = searchQuery;
        let title = null;
        // --- Metadata extraction (yts, best-effort) ---
        if (!isUrl) {
          const { videos } = await getYts()(searchQuery);
          if (!videos || videos.length === 0) {
            return await sock.sendMessage(
              chatId,
              {
                text: '❌ No videos found for that search.',
              },
              {
                quoted: msg,
              },
            );
          }
          const found = videos[0];
          videoUrl = found.url;
          title = found.title;
        } else {
          try {
            const ytId = MediaAPIs.extractYouTubeId(videoUrl);
            if (ytId) {
              const result = await getYts()({
                videoId: ytId,
              });
              if (result && result.title) {
                title = result.title;
              }
            }
          } catch (e) {}
        }
        fallbackUrl = videoUrl;
        fallbackTitle = title;
        // --- Fetch MP3 + MP4 links in parallel ---
        const [audioRes, videoRes] = await Promise.allSettled([
          fetchAudio(videoUrl),
          fetchVideo(videoUrl),
        ]);
        const audioData = audioRes.status === 'fulfilled' ? audioRes.value : null;
        const videoData = videoRes.status === 'fulfilled' ? videoRes.value : null;
        if (!audioData && !videoData) {
          // Both primary halves failed: CypherX video, then audio.
          const gotVideo = await video2Fallback('video');
          const gotAudio = await video2Fallback('audio');
          if (gotVideo && gotAudio) return;
          if (gotVideo || gotAudio) {
            return await sock.sendMessage(
              chatId,
              { text: `⚠️ Could not send: ${gotVideo ? 'audio' : 'video'}.` },
              { quoted: msg },
            );
          }
          return await sock.sendMessage(
            chatId,
            {
              text: '❌ Failed to fetch audio and video. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
        const finalTitle = title || videoData?.title || audioData?.title || 'Unknown Title';
        const safeTitle = finalTitle.replace(/[^\w\s\-()]/g, '').trim() || 'media';
        // One caption: the title rides on the video caption below.
        // A separate title text message first showed the same title
        // (plus the common footer) twice. Only when there is no video
        // to caption does the title go out as its own text.
        if (!videoData) {
          await sock.sendMessage(chatId, {
            text: `_${finalTitle}_`,
          });
        }
        const failed = [];
        // --- Send MP4 (inline video, document fallback) ---
        if (videoData) {
          const vSources = [...new Set([videoData.download, videoData.fallback].filter(Boolean))];
          let ok = await sendWithFallback(sock, chatId, msg, vSources, (src) => ({
            video: {
              url: src,
            },
            mimetype: 'video/mp4',
            fileName: `${safeTitle}.mp4`,
            caption: `_${finalTitle}_`,
          }));
          if (!ok) {
            ok = await sendWithFallback(sock, chatId, msg, vSources, (src) => ({
              document: {
                url: src,
              },
              mimetype: 'video/mp4',
              fileName: `${safeTitle}.mp4`,
              caption: `_${finalTitle}_`,
            }));
          }
          if (!ok) failed.push('video');
          else video2AnySent = true;
        } else {
          failed.push('video');
        }
        // --- Send MP3 (playable audio) ---
        if (audioData) {
          const aSources = [...new Set([audioData.download, audioData.fallback].filter(Boolean))];
          const ok = await sendWithFallback(sock, chatId, msg, aSources, (src) => ({
            audio: {
              url: src,
            },
            mimetype: 'audio/mpeg',
            fileName: `${safeTitle}.mp3`,
            ptt: false,
          }));
          if (!ok) failed.push('audio');
          else video2AnySent = true;
        } else {
          failed.push('audio');
        }
        // Only the missing half goes to CypherX; a half that already
        // sent is never re-sent.
        for (const which of [...failed]) {
          if (await video2Fallback(which)) failed.splice(failed.indexOf(which), 1);
        }
        if (failed.length) {
          await sock.sendMessage(
            chatId,
            {
              text: `⚠️ Could not send: ${failed.join(' & ')}.`,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('Error in video2 command:', error);
        if (!video2AnySent && fallbackUrl) {
          const gotVideo = await video2Fallback('video');
          const gotAudio = await video2Fallback('audio');
          if (gotVideo || gotAudio) return;
        }
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: '❌ Download failed. Please try again later.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .video3 (vid3) ----
  {
    name: 'video3',
    aliases: ['vid3', 'ytv3', 'mp4doc', 'ytdoc'],
    description: 'Download a YouTube video and send as document (MP4)',
    usage: '.video3 <youtube url or search>',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const query = args.join(' ').trim();
      if (!query) {
        return extra.reply(
          `Usage: ${database.getBotSetting('prefix') || '.'}video3 <youtube url or search>`,
        );
      }
      await extra.react('⏳');
      let filePath;
      let fallbackUrl = /^https?:\/\//i.test(query) ? query : '';
      let fallbackTitle = null;
      try {
        // Step 1: resolve video via yt-search
        const search = await getYts()(query);
        const video = search?.videos?.[0];
        if (!video) throw new Error('No results found for that query');
        const { title, url: videoUrl } = video;
        fallbackUrl = videoUrl;
        fallbackTitle = title;
        // Step 2: fetch download URL from API
        const videoData = await MediaAPIs.getSupremeYouTubeVideoByUrl(videoUrl);
        const downloadUrl = videoData?.download;
        if (!downloadUrl) throw new Error('API did not return a download URL');
        // Step 3: stream MP4 to temp file
        filePath = path.join(os.tmpdir(), `video3-${Date.now()}.mp4`);
        const { data: stream } = await axios.get(downloadUrl, {
          responseType: 'stream',
          timeout: 180_000,
          maxRedirects: 5,
        });
        await new Promise((resolve, reject) => {
          const writer = fs.createWriteStream(filePath);
          stream.pipe(writer);
          writer.on('finish', resolve);
          writer.on('error', reject);
          stream.on('error', reject);
        });
        const stat = fs.statSync(filePath);
        if (!stat || stat.size === 0) throw new Error('Download failed — file is empty');
        // Step 4: send as document
        const safeTitle = title
          .replace(/[<>:"/\\|?*]/g, '')
          .trim()
          .slice(0, 80);
        await sock.sendMessage(
          chatId,
          {
            document: fs.readFileSync(filePath),
            mimetype: 'video/mp4',
            fileName: `${safeTitle}.mp4`,
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (err) {
        console.error('[video3]', err.message);
        if (
          await tryCypherFallback({
            sock, chatId, msg, extra, url: fallbackUrl, type: 'video',
            kind: 'document-video', caption: null,
            ...(fallbackTitle
              ? { fileName: `${fallbackTitle.replace(/[<>:"/\\|?*]/g, '').trim().slice(0, 80)}.mp4` }
              : {}),
          })
        ) {
          await extra.react('✅');
          return;
        }
        await extra.react('❌');
        await extra.reply(`❌ ${err.message}`);
      } finally {
        try {
          if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {
          /* ignore cleanup errors */
        }
      }
    },
  },

  // ---- .xvideos (xvdl) ----
  {
    name: 'xvideos',
    aliases: ['xvdl', 'xnxx', 'xvid', 'xvideosdl'],
    description: 'Download or search XVideos videos',
    usage: '.xvideos <URL or name>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const input = pornGetInput(msg, args);
      if (!input) {
        return sock.sendMessage(
          jid,
          {
            text: `Usage: ${extra.prefix || database.getBotSetting('prefix') || '.'}xvideos <URL or name>`,
          },
          {
            quoted: msg,
          },
        );
      }
      let fallbackUrl = pornIsHttpUrl(input) ? input : '';
      const xvFallback = () =>
        tryCypherFallback({
          sock, chatId: jid, msg, extra, url: fallbackUrl, type: 'video',
          caption: (title, botName) => `${title || 'XVideos video'}\n${botName}`,
        });
      try {
        let videoUrl = input;
        let title;
        if (!pornIsHttpUrl(input)) {
          const hit = await pornSearchXvideos(input);
          if (!hit?.url)
            return sock.sendMessage(
              jid,
              {
                text: 'No XVideos result was found.',
              },
              {
                quoted: msg,
              },
            );
          videoUrl = hit.url;
          fallbackUrl = hit.url;
        }
        const result = await pornFetchXvideos(videoUrl);
        if (!result?.downloadUrl) {
          if (await xvFallback()) return;
          return sock.sendMessage(
            jid,
            {
              text: 'No downloadable XVideos video was found for that URL.',
            },
            {
              quoted: msg,
            },
          );
        }
        title = result.title;
        const video = await pornDownloadVideoBuffer(result.downloadUrl);
        await sock.sendMessage(
          jid,
          {
            video,
            caption: `${title || 'XVideos video'}\n${database.getBotSetting('botName') || 'JuneX-Ultra'}`,
            mimetype: 'video/mp4',
            fileName: pornSafeFileName(title, 'xvideos'),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[XVIDEOS] Download error:', error);
        if (await xvFallback()) return;
        await sock.sendMessage(
          jid,
          {
            text: `Download failed: ${error.message || 'Unknown error'}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .ytsearch (yts) ----
  {
    name: 'ytsearch',
    aliases: ['yts', 'youtubesearch', 'searchyt'],
    description: 'Search YouTube videos',
    usage: '.ytsearch <query>',
    async execute(sock, msg, args, extra) {
      const query = args.join(' ');
      if (!query) {
        return extra.reply(
          '☆━━━━━━━━━━━━━━━☆\n' +
            '   ★ YOUTUBE SEARCH ★\n' +
            '☆━━━━━━━━━━━━━━━☆\n\n' +
            '◈ Usage  : .ytsearch <query>\n\n' +
            '◉ Examples:\n' +
            '  ▸ .ytsearch Godzilla\n' +
            '  ▸ .ytsearch latest songs',
        );
      }
      await extra.react('☆');
      let searchResults;
      try {
        searchResults = await safeSearch(query);
      } catch (err) {
        console.error(`[ytsearch] final failure after retry: ${MediaAPIs.safeErrorMessage(err)}`);
        return extra.reply(
          '☆━━━━━━━━━━━━━━━☆\n' +
            '       ★ ERROR ★\n' +
            '☆━━━━━━━━━━━━━━━☆\n' +
            '◈ YouTube search is glitching right now.\n' +
            '▸ Try rephrasing the query or search again shortly.',
        );
      }
      try {
        const rawVideos = Array.isArray(searchResults?.videos) ? searchResults.videos : [];
        // Sanitize every entry — coerce/validate before touching any field,
        // so a malformed item can never crash string/number methods.
        const videos = rawVideos
          .filter((v) => v && typeof v.title === 'string' && v.title.trim().length > 0 && v.url)
          .slice(0, 15)
          .map((v) => ({
            title: v.title.trim(),
            url: String(v.url),
            timestamp: typeof v.timestamp === 'string' ? v.timestamp : 'N/A',
            views: typeof v.views === 'number' ? v.views.toLocaleString() : 'N/A',
            ago: typeof v.ago === 'string' ? v.ago : 'N/A',
            thumbnail: v.thumbnail || v.image || null,
          }));
        if (videos.length === 0) {
          return extra.reply(
            '◈ No results found for:\n' + `  "${query}"\n\n` + '▸ Try different keywords.',
          );
        }
        let resultMessage = `☆━━━━━━━━━━━━━━━☆\n`;
        resultMessage += ` ★ YOUTUBE SEARCH ★\n`;
        resultMessage += `☆━━━━━━━━━━━━━━━☆\n`;
        resultMessage += `◈ Query » ${query}\n\n`;
        videos.forEach((video, index) => {
          const num = String(index + 1).padStart(2, '0');
          resultMessage += `◆ ${num}. ${video.title}\n`;
          resultMessage += `  ◈ ${video.url}\n`;
          resultMessage += `  ◇ Duration : ${video.timestamp}\n`;
          resultMessage += `  ◇ Views    : ${video.views}\n`;
          resultMessage += `  ◇ Uploaded : ${video.ago}\n`;
          resultMessage += `  ·  ·  ·  ·  ·  ·  ·\n`;
        });
        resultMessage += `\n☆━━━━━━━━━━━━━━━☆\n`;
        resultMessage += `◉ #play <url>  » audio\n`;
        resultMessage += `◉ #video <url> » video\n`;
        resultMessage += `☆━━━━━━━━━━━━━━━☆`;
        const thumbnail = videos[0].thumbnail;
        if (thumbnail) {
          await sock.sendMessage(
            msg.key.remoteJid,
            {
              image: {
                url: thumbnail,
              },
              caption: resultMessage,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await extra.reply(resultMessage);
        }
      } catch (error) {
        console.error(`[ytsearch] result formatting failed: ${MediaAPIs.safeErrorMessage(error)}`);
        extra.reply(
          `☆━━━━━━━━━━━━━━━☆\n` +
            `       ★ ERROR ★\n` +
            `☆━━━━━━━━━━━━━━━☆\n` +
            '◈ The search results could not be displayed. Please try again.',
        );
      }
    },
  },
];

commands.helpers = { adultVideoHelpers };
