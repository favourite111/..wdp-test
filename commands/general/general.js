// commands/general/general.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const crypto = require('crypto');
const fsPromises = require('fs/promises');
let _webp;
const getWebp = () => (_webp ||= require('node-webpmux'));
const ffmpegPath = require('../../utils/media/ffmpegPath');
const database = require('../../database');
const { envInt: memoryEnvInt, trimMap: trimMemoryMap, streamToBuffer } = require('../../utils/runtime/memory');
const os = require('os');
/**
 * APK Downloader - Search and download APKs from Aptoide
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');
/**
 * QR Code Generator Command
 */

let _qrcode;
const getQrcode = () => (_qrcode ||= require('qrcode'));
/**
 * SSWeb - Screenshot Website Command
 */

const MediaAPIs = require('../../utils/media/api');
let _sharp;
const getSharp = () => (_sharp ||= require('sharp'));
const { execFile, spawn, exec, execSync } = require('child_process');
const { promisify } = require('util');
const {
  downloadMediaMessage,
  normalizeMessageContent,
  hkdf,
  downloadEncryptedContent,
  getUrlFromDirectPath,
  generateMessageID,
  generateWAMessageFromContent,
  unixTimestampSeconds,
  MEDIA_PATH_MAP,
  MEDIA_HKDF_KEY_MAPPING,
  jidDecode,
  downloadContentFromMessage,
} = require('@whiskeysockets/baileys');
const {
  createTempFilePath,
  deleteTempFile,
  getTempDir,
} = require('../../utils/runtime/tempManager');
const { writeExifVid } = require('../../utils/media/exif');
const { loadCommands } = require('../../utils/commands/commandLoader');
const { sendButtons } = require('../../utils/juneButtons');
const { SESSION_DIR, assessCreds } = require('../../utils/store/juneAuth');
/**
 * Check WhatsApp — sock.onWhatsApp(...phones)
 * LIDs are not accepted by onWhatsApp in Baileys 7; we always query by phone.
 * After a hit, we try the live LID map and persist it to SQLite.
 */

const {
  jidUser,
  rememberLidMapping,
  getLidMappingValue,
  tryFetchProfilePictureUrl,
  displayUserTag,
  resolvePhone,
  rememberParticipantLidMapping,
} = require('../../utils/jidHelper');
/**
 * Fancy Text Command
 * Converts text to all 35 Unicode font/style variations locally — no API needed.
 * Reply to the output with a bare number or .fancy <number> to get that style alone.
 */

const { FONTS, applyFont } = require('../../utils/text/fontConverter');
// commands/admin/groupstats.js

const { getStats } = require('../../utils/runtime/groupstats');
const { buildCommandListChunks, listCategories } = require('../../utils/commands/helpText');
const { resolveRequestPaymentFrom, sendPaymentMenu } = require('../../utils/menuPayment');
// Report Command

const { resolveQuoted } = require('../../utils/media/quotedMedia');
let _Jimp;
const getJimp = () => (_Jimp ||= require('jimp').Jimp);
const { webp2png, webp2mp4, webpWithAudio2mp4 } = require('../../utils/media/webp2mp4');
const { randomUUID } = crypto;
const { tgsToWebp } = require('../../utils/media/tgsToWebp');

// Helpers for .as

const run = promisify(execFile);

const MAX_INPUT_BYTES = 50 * 1024 * 1024;

const MAX_STICKER_BYTES = 1024 * 1024;

const MAX_AUDIO_SECONDS = 10;

// JuneX Baileys rejects sound stickers over 10 seconds.
const STICKER_SIZE = 512;

const SESSION_TTL_MS = 60 * 1000;

const MAX_SESSIONS = 80;

const SCALE = `scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,format=rgba,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`;

const sessions =
  globalThis.__juneStickerAudioSessions || (globalThis.__juneStickerAudioSessions = new Map());

// Boxed panel. Only the left edge is closed so it never misaligns in WhatsApp's proportional font.
const BOX_TOP = '╭━━━━━━━━━━━━━━━━━━━━';

const BOX_MID = '┣━━━━━━━━━━━━━━━━━━━━';

const BOX_BOT = '╰━━━━━━━━━━━━━━━━━━━━';

function panel(title, lines = []) {
  const body = Array.isArray(lines) ? lines : [lines];
  return [BOX_TOP, `┃ ${title}`, BOX_MID, ...body.map((line) => `┃ ${line}`), BOX_BOT].join('\n');
}

function clearSession(key) {
  const session = sessions.get(key);
  if (session?.timer) clearTimeout(session.timer);
  sessions.delete(key);
}

function pruneSessions() {
  const now = Date.now();
  for (const [key, session] of sessions) {
    if (session.expiresAt <= now) clearSession(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    clearSession(oldestKey);
  }
}

function setSession(key, session, sock, chat, msg) {
  clearSession(key);
  pruneSessions();
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  session.timer = setTimeout(() => {
    if (sessions.get(key) !== session) return;
    sessions.delete(key);
    sock
      .sendMessage(
        chat,
        {
          text: panel('◷ *SESSION EXPIRED*', [
            '✘ Your sound-sticker session timed out.',
            '➤ Send the image or sticker again to start over.',
          ]),
        },
        {
          quoted: msg,
        },
      )
      .catch(() => {});
  }, SESSION_TTL_MS);
  session.timer.unref?.();
  sessions.set(key, session);
}

function normalizeContent(message) {
  return normalizeMessageContent(message) || message || {};
}

function getQuotedContext(msg) {
  const content = normalizeContent(msg.message);
  for (const value of Object.values(content)) {
    const context = value?.contextInfo;
    if (context?.quotedMessage) return context;
  }
  return null;
}

function mediaKind(content) {
  const normalized = normalizeContent(content);
  for (const [type, kind] of [
    ['stickerMessage', 'sticker'],
    ['imageMessage', 'image'],
    ['videoMessage', 'video'],
    ['audioMessage', 'audio'],
    ['documentMessage', 'document'],
  ]) {
    const media = normalized[type];
    if (!media) continue;
    if (kind !== 'document')
      return {
        kind,
        media,
      };
    const mime = String(media.mimetype || '').toLowerCase();
    if (mime.startsWith('image/'))
      return {
        kind: 'image',
        media,
      };
    if (mime.startsWith('video/'))
      return {
        kind: 'video',
        media,
      };
    if (mime.startsWith('audio/'))
      return {
        kind: 'audio',
        media,
      };
  }
  return null;
}

function getMediaTarget(sock, msg) {
  const direct = mediaKind(msg.message);
  if (direct)
    return {
      ...direct,
      target: msg,
    };
  const context = getQuotedContext(msg);
  if (!context?.quotedMessage) return null;
  const quoted = mediaKind(context.quotedMessage);
  if (!quoted) return null;
  const target = {
    key: {
      remoteJid: msg.key.remoteJid,
      id: context.stanzaId,
      participant: context.participant,
      remoteJidAlt: msg.key.remoteJidAlt,
    },
    message: context.quotedMessage,
  };
  return {
    ...quoted,
    target,
  };
}

async function downloadMedia(sock, target) {
  const data = await downloadMediaMessage(
    target,
    'buffer',
    {},
    {
      logger: sock.logger || undefined,
      reuploadRequest: sock.updateMediaMessage,
    },
  );
  if (!Buffer.isBuffer(data) || data.length === 0)
    throw new Error('WhatsApp returned empty media. Try forwarding or re-sending it.');
  if (data.length > MAX_INPUT_BYTES) {
    throw new Error(
      `Media is too large (${(data.length / 1024 / 1024).toFixed(1)} MB). The limit is 50 MB.`,
    );
  }
  return data;
}

function tempPath(prefix, extension) {
  return createTempFilePath(prefix, extension);
}

async function transcode(input, inputExt, outputExt, args, prefix) {
  const inputPath = tempPath(prefix, inputExt);
  const outputPath = tempPath(prefix, outputExt);
  try {
    await fsPromises.writeFile(inputPath, input);
    let result;
    try {
      result = await run(
        ffmpegPath(),
        ['-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath, ...args, outputPath],
        {
          timeout: 120000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        },
      );
    } catch (error) {
      const details = String(error?.stderr || error?.message || 'ffmpeg failed')
        .trim()
        .split(/\r?\n/, 1)[0];
      throw new Error(details.slice(0, 220));
    }
    const data = await fsPromises.readFile(outputPath);
    if (!data.length) throw new Error('FFmpeg produced an empty media file.');
    return {
      data,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
    };
  } finally {
    deleteTempFile(inputPath);
    deleteTempFile(outputPath);
  }
}

async function imageToWebp(input) {
  for (const quality of [80, 60, 40]) {
    const result = await transcode(
      input,
      'img',
      'webp',
      [
        '-frames:v',
        '1',
        '-vf',
        SCALE,
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-q:v',
        String(quality),
        '-compression_level',
        '6',
        '-an',
      ],
      'stickeraudio-image',
    );
    await assertStickerDimensions(result.data);
    if (result.data.length <= MAX_STICKER_BYTES) return result.data;
  }
  throw new Error('The image is too detailed for a WhatsApp sticker. Try a smaller image.');
}

async function videoToWebp(input) {
  let last;
  for (const [fps, quality] of [
    [10, 45],
    [8, 36],
    [6, 25],
    [5, 16],
  ]) {
    last = await transcode(
      input,
      'mp4',
      'webp',
      [
        '-t',
        String(MAX_AUDIO_SECONDS),
        '-map',
        '0:v:0',
        '-vf',
        `fps=${fps},${SCALE}`,
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-compression_level',
        '6',
        '-q:v',
        String(quality),
        '-loop',
        '0',
        '-an',
      ],
      'stickeraudio-video',
    );
    await assertStickerDimensions(last.data);
    if (last.data.length <= MAX_STICKER_BYTES) return last.data;
  }
  throw new Error(
    'This video is too detailed for a WhatsApp sticker. Try a shorter or simpler clip.',
  );
}

async function assertStickerDimensions(buffer) {
  const image = new (getWebp().Image)();
  await image.load(buffer);
  if (image.width !== STICKER_SIZE || image.height !== STICKER_SIZE) {
    throw new Error(
      `Audio sticker encoder produced ${image.width}x${image.height}; expected ${STICKER_SIZE}x${STICKER_SIZE}.`,
    );
  }
  return true;
}

function getInputExtension(kind, mime) {
  if (kind === 'video') return 'mp4';
  if (kind === 'sticker') return 'webp';
  const subtype =
    String(mime || '')
      .toLowerCase()
      .split('/')[1]
      ?.split(';')[0] || '';
  const known = {
    jpeg: 'jpg',
    '3gpp': '3gp',
    'x-m4a': 'm4a',
    mpeg: 'mp3',
    ogg: 'ogg',
    webm: 'webm',
    wav: 'wav',
    mp4: 'm4a',
    png: 'png',
  };
  return known[subtype] || (kind === 'image' ? 'jpg' : 'bin');
}

async function audioToOgg(input, kind, mime, fallbackSeconds = 0) {
  const result = await transcode(
    input,
    getInputExtension(kind, mime),
    'ogg',
    [
      '-map',
      '0:a:0',
      '-vn',
      '-t',
      String(MAX_AUDIO_SECONDS),
      '-af',
      'aresample=48000:async=1:first_pts=0',
      '-c:a',
      'libopus',
      '-b:a',
      '48k',
      '-vbr',
      'on',
      '-compression_level',
      '10',
      '-ac',
      '1',
      '-ar',
      '48000',
      '-avoid_negative_ts',
      'make_zero',
      '-f',
      'ogg',
      '-progress',
      'pipe:1',
      '-nostats',
    ],
    'stickeraudio-audio',
  );
  if (result.data.length < 200) throw new Error('Audio is empty or too short.');
  const times = [...result.stdout.matchAll(/out_time_us=(\d+)/g)];
  const parsed = times.length ? Number(times[times.length - 1][1]) / 1_000_000 : 0;
  const measured = Number.isFinite(parsed) && parsed > 0 ? parsed : Number(fallbackSeconds || 0);
  const seconds = Math.max(
    1,
    Math.min(MAX_AUDIO_SECONDS, Math.round(measured || MAX_AUDIO_SECONDS)),
  );
  return {
    data: result.data,
    seconds,
  };
}

async function addStickerExif(buffer, packname, author) {
  const image = new (getWebp().Image)();
  await image.load(buffer);
  const metadata = {
    'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
    'sticker-pack-name': packname,
    'sticker-pack-publisher': author,
    emojis: ['🎵'],
  };
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const body = Buffer.from(JSON.stringify(metadata), 'utf8');
  const exif = Buffer.concat([header, body]);
  exif.writeUIntLE(body.length, 14, 4);
  image.exif = exif;
  return image.save(null);
}

function parseStickerMetadata(args) {
  const defaults = database.getBotSetting('packname') || 'June X';
  const defaultAuthor = database.getBotSetting('author') || '';
  const [pack, author] = String(args || '')
    .split('|')
    .map((part) => part.trim());
  return {
    packname: pack || defaults,
    author: author || defaultAuthor,
  };
}

async function sendAudioSticker(sock, chat, sticker, audio, seconds, quoted) {
  // JuneX Baileys handles the audioStickerMessage protobuf envelope natively.
  await sock.sendMessage(
    chat,
    {
      audioSticker: {
        sticker,
        audio,
        seconds,
        emojis: '🎵',
      },
    },
    {
      quoted,
    },
  );
}

const stickeraudioHelpers = {
  audioToOgg,
  addStickerExif,
  parseStickerMetadata,
  sendAudioSticker,
};

// Helpers for .stp

MEDIA_HKDF_KEY_MAPPING['sticker-pack'] = 'Sticker Pack';

MEDIA_HKDF_KEY_MAPPING['thumbnail-sticker-pack'] = 'Sticker Pack Thumbnail';

MEDIA_PATH_MAP['sticker-pack'] = '/mms/sticker-pack';

MEDIA_PATH_MAP['thumbnail-sticker-pack'] = '/mms/sticker-pack';

const INFO_ZIP = 'WhatsApp Sticker Pack Keys';

const INFO_THUMB = 'WhatsApp Sticker Pack Thumbnail Keys';

function unwrapMessage(msg) {
  let m = msg;
  if (!m) return null;
  if (m.ephemeralMessage) m = m.ephemeralMessage.message;
  if (m?.viewOnceMessageV2) m = m.viewOnceMessageV2.message;
  if (m?.viewOnceMessage) m = m.viewOnceMessage.message;
  if (m?.documentWithCaptionMessage) m = m.documentWithCaptionMessage.message;
  return m || null;
}

function getQuotedStickerPack(msg) {
  const contextInfo =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    msg.message?.documentMessage?.contextInfo;
  const quoted = contextInfo?.quotedMessage;
  if (!quoted) return null;
  return unwrapMessage(quoted)?.stickerPackMessage || null;
}

async function deriveKeys(mediaKey, info) {
  const key = Buffer.isBuffer(mediaKey) ? mediaKey : Buffer.from(mediaKey);
  const expanded = await hkdf(key, 112, {
    info,
  });
  return {
    iv: expanded.slice(0, 16),
    cipherKey: expanded.slice(16, 48),
    macKey: expanded.slice(48, 80),
  };
}

async function downloadEncrypted(directPath, mediaKey, info) {
  if (!directPath || !mediaKey) throw new Error('Missing media path or key');
  const keys = await deriveKeys(mediaKey, info);
  const stream = await downloadEncryptedContent(getUrlFromDirectPath(directPath), keys);
  return streamToBuffer(stream);
}

function encodeUploadB64(fileEncSha256) {
  return encodeURIComponent(
    Buffer.from(fileEncSha256)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, ''),
  );
}

async function encryptMedia(plaintext, info, mediaKey = crypto.randomBytes(32)) {
  const { iv, cipherKey, macKey } = await deriveKeys(mediaKey, info);
  const aes = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const enc = Buffer.concat([aes.update(plaintext), aes.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(enc).digest().slice(0, 10);
  const encFile = Buffer.concat([enc, mac]);
  return {
    mediaKey,
    fileSha256: crypto.createHash('sha256').update(plaintext).digest(),
    fileEncSha256: crypto.createHash('sha256').update(encFile).digest(),
    fileLength: plaintext.length,
    encFile,
  };
}

async function uploadEncrypted(sock, encFile, mmsPath, fileEncSha256) {
  const paths = Array.isArray(mmsPath) ? mmsPath : [mmsPath];
  const hash = fileEncSha256 || crypto.createHash('sha256').update(encFile).digest();
  const fileEncSha256B64 = encodeUploadB64(hash);
  let lastErr;
  let uploadInfo = await sock.refreshMediaConn(true);
  for (const pathName of paths) {
    uploadInfo = await sock.refreshMediaConn(false);
    for (const { hostname } of uploadInfo.hosts || []) {
      try {
        const auth = encodeURIComponent(uploadInfo.auth);
        const url = `https://${hostname}/mms/${pathName}/${fileEncSha256B64}?auth=${auth}&token=${fileEncSha256B64}`;
        const res = await fetch(url, {
          method: 'POST',
          body: encFile,
          headers: {
            'Content-Type': 'application/octet-stream',
            Origin: 'https://web.whatsapp.com',
          },
        });
        const text = await res.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = undefined;
        }
        const directPath = parsed?.direct_path || parsed?.directPath;
        if (parsed?.url || directPath) {
          return {
            mediaUrl: parsed.url,
            directPath,
          };
        }
        lastErr = new Error(
          `upload ${pathName}@${hostname} HTTP ${res.status}: ${text.slice(0, 180)}`,
        );
        uploadInfo = await sock.refreshMediaConn(true);
      } catch (e) {
        lastErr = e;
      }
    }
  }
  throw lastErr || new Error('Media upload failed on all hosts');
}

function extractZip(zipBuf) {
  const AdmZip = require('adm-zip');
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length > 100 * 1024 * 1024) {
    return Promise.reject(new Error('Sticker pack archive is missing or exceeds 100 MB'));
  }
  try {
    const archive = new AdmZip(zipBuf);
    const entries = archive.getEntries();
    if (entries.length > 2000) throw new Error('Sticker pack archive contains too many files');
    const files = new Map();
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      if (entry.header.size > 20 * 1024 * 1024) {
        throw new Error(`Sticker pack entry is too large: ${entry.entryName}`);
      }
      files.set(entry.entryName, entry.getData());
    }
    return Promise.resolve(files);
  } catch (error) {
    return Promise.reject(error);
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const list = Array.isArray(entries)
    ? entries
    : [...entries.entries()].map(([name, data]) => ({
        name,
        data,
      }));
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of list) {
    const nameBuf = Buffer.from(name, 'utf8');
    const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const crc = crc32(payload);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(payload.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(0, 12);
    cen.writeUInt16LE(0, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(payload.length, 20);
    cen.writeUInt32LE(payload.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, payload);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, centralBuf, end]);
}

function buildWebpExif({ packId, packName, publisher, emojis }) {
  const json = {
    'sticker-pack-id': packId,
    'sticker-pack-name': packName,
    'sticker-pack-publisher': publisher || '',
    emojis: Array.isArray(emojis) && emojis.length ? emojis : ['🙂'],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  return exif;
}

function parseWebpEmojis(exifBuf) {
  if (!exifBuf?.length) return null;
  try {
    const raw = exifBuf.toString('utf8');
    const i = raw.indexOf('{');
    if (i < 0) return null;
    const parsed = JSON.parse(raw.slice(i));
    return Array.isArray(parsed.emojis) ? parsed.emojis : null;
  } catch {
    return null;
  }
}

async function rewriteWebpPackExif(webpBuf, { packId, packName, publisher, emojis }) {
  const img = new (getWebp().Image)();
  await img.load(webpBuf);
  const kept = emojis || parseWebpEmojis(img.exif) || ['🙂'];
  img.exif = buildWebpExif({
    packId,
    packName,
    publisher,
    emojis: kept,
  });
  return img.save(null);
}

async function rebrandPackZip(zipBuf, stickers, { packId, packName, publisher }) {
  const files = await extractZip(zipBuf);
  const out = [];
  const byName = new Map((stickers || []).map((s) => [s.fileName, s]));
  for (const [fileName, data] of files) {
    if (/\.webp$/i.test(fileName)) {
      const metaS = byName.get(fileName);
      try {
        const rewritten = await rewriteWebpPackExif(data, {
          packId,
          packName,
          publisher,
          emojis: metaS?.emojis,
        });
        out.push({
          name: fileName,
          data: rewritten,
        });
      } catch (e) {
        console.warn(`[takepack] EXIF rewrite failed for ${fileName}:`, e.message);
        out.push({
          name: fileName,
          data,
        });
      }
    } else {
      out.push({
        name: fileName,
        data,
      });
    }
  }
  return createZip(out);
}

async function loadPackFromMessage(pack) {
  if (!pack?.directPath || !pack?.mediaKey) {
    throw new Error('Sticker pack media is incomplete (missing directPath/mediaKey)');
  }
  const zipBuf = await downloadEncrypted(pack.directPath, pack.mediaKey, INFO_ZIP);
  if (!zipBuf?.length) throw new Error('Downloaded pack zip is empty');
  let thumbBuf = null;
  if (pack.thumbnailDirectPath && pack.mediaKey) {
    try {
      thumbBuf = await downloadEncrypted(pack.thumbnailDirectPath, pack.mediaKey, INFO_THUMB);
    } catch (e) {
      console.warn('[takepack] thumbnail download failed:', e.message);
    }
  }
  const stickerPackId = pack.stickerPackId || generateMessageID();
  return {
    meta: {
      stickerPackId,
      name: pack.name || 'Sticker Pack',
      publisher: pack.publisher || '',
      packDescription: pack.packDescription || '',
      trayIconFileName: pack.trayIconFileName || `${stickerPackId}.png`,
      stickers: (pack.stickers || []).map((s) => ({
        fileName: s.fileName || '',
        isAnimated: !!s.isAnimated,
        emojis: Array.isArray(s.emojis) ? s.emojis : [],
        accessibilityLabel: s.accessibilityLabel || '',
        isLottie: !!s.isLottie,
        mimetype: s.mimetype || 'image/webp',
      })),
      stickerPackOrigin: pack.stickerPackOrigin ?? 2,
      imageDataHash: pack.imageDataHash || null,
    },
    zipBuf,
    thumbBuf,
  };
}

async function makeTrayIconPng(sourceBuf) {
  let _sharp;
const getSharp = () => (_sharp ||= require('sharp'));
  return getSharp()(sourceBuf, {
    pages: 1,
    animated: false,
  })
    .resize(252, 252, {
      fit: 'contain',
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0,
      },
    })
    .png({
      compressionLevel: 9,
    })
    .toBuffer();
}

async function ensureTrayInZip(zipBuf, trayIconFileName, meta = {}) {
  const files = await extractZip(zipBuf);
  if (files.get(trayIconFileName)?.length) return zipBuf;
  let trayPng = null;
  const existingPng = [...files.entries()].find(([n, d]) => /\.png$/i.test(n) && d?.length);
  if (existingPng) {
    try {
      trayPng = await makeTrayIconPng(existingPng[1]);
    } catch {
      trayPng = existingPng[1];
    }
  }
  if (!trayPng?.length) {
    const stickerName =
      meta.stickers?.[0]?.fileName || [...files.keys()].find((n) => /\.webp$/i.test(n));
    const src = stickerName ? files.get(stickerName) : null;
    if (src?.length) {
      try {
        trayPng = await makeTrayIconPng(src);
      } catch (e) {
        console.warn('[telepack] tray PNG from webp failed:', e.message);
      }
    }
  }
  if (!trayPng?.length) return zipBuf;
  files.set(trayIconFileName, trayPng);
  return createZip(
    [...files.entries()].map(([name, data]) => ({
      name,
      data,
    })),
  );
}

async function resolveCoverBuffer(zipBuf, thumbBuf, meta) {
  let _sharp;
const getSharp = () => (_sharp ||= require('sharp'));
  const files = await extractZip(zipBuf);
  const candidates = [
    meta.trayIconFileName,
    [...files.keys()].find((n) => /\.png$/i.test(n)),
    meta.stickers?.[0]?.fileName,
    [...files.keys()].find((n) => /\.webp$/i.test(n)),
  ].filter(Boolean);
  for (const fname of candidates) {
    const raw = files.get(fname);
    if (!raw?.length) continue;
    try {
      return await getSharp()(raw, {
        pages: 1,
        animated: false,
      })
        .resize(252, 252, {
          fit: 'cover',
        })
        .jpeg({
          quality: 80,
        })
        .toBuffer();
    } catch {
      // next
    }
  }
  if (thumbBuf?.length) {
    try {
      return await getSharp()(thumbBuf)
        .resize(252, 252, {
          fit: 'cover',
        })
        .jpeg({
          quality: 80,
        })
        .toBuffer();
    } catch {
      // fall through
    }
  }
  return getSharp()({
    create: {
      width: 252,
      height: 252,
      channels: 3,
      background: {
        r: 40,
        g: 40,
        b: 40,
      },
    },
  })
    .jpeg({
      quality: 60,
    })
    .toBuffer();
}

async function sendPackPayload(sock, jid, { meta, zipBuf, thumbBuf }, opts = {}) {
  const forceNewId = opts.newPackId === true || opts.rebrandStickers === true;
  const stickerPackId = forceNewId
    ? generateMessageID()
    : meta.stickerPackId || generateMessageID();
  const stickers = meta.stickers || [];
  const requestedName = opts.name == null ? '' : String(opts.name).trim();
  const sourceName = meta.name == null ? '' : String(meta.name).trim();
  const packName = requestedName || sourceName || 'Sticker Pack';
  const requestedPublisher = opts.publisher == null ? '' : String(opts.publisher).trim();
  const sourcePublisher = meta.publisher == null ? '' : String(meta.publisher).trim();
  // WhatsApp rejects sticker packs with an empty publisher. Never pass an
  // empty or whitespace-only value, even when a caller explicitly supplies it.
  const packPublisher = requestedPublisher || sourcePublisher || 'WhatsApp Stickers';
  let finalZip = zipBuf;
  if (opts.rebrandStickers) {
    finalZip = await rebrandPackZip(zipBuf, stickers, {
      packId: stickerPackId,
      packName,
      publisher: packPublisher,
    });
  }
  const trayIconFileName = forceNewId
    ? `${stickerPackId}.png`
    : meta.trayIconFileName && /\.png$/i.test(meta.trayIconFileName)
      ? meta.trayIconFileName
      : `${stickerPackId}.png`;
  finalZip = await ensureTrayInZip(finalZip, trayIconFileName, {
    stickers,
  });
  // Some loader images inject a sendStickerPack wrapper with a different
  // argument contract. It rejects valid payloads with "needs a name and a
  // publisher" before reaching WhatsApp. Use the repository's own encrypted
  // upload + relay implementation by default; the injected API is opt-in for
  // environments that explicitly verify compatibility.
  const useInjectedStickerPackApi = process.env.USE_NATIVE_STICKER_PACK_API === '1';
  if (useInjectedStickerPackApi && typeof sock.sendStickerPack === 'function') {
    const files = await extractZip(finalZip);
    const webpEntries = [...files.entries()].filter(([name]) => /\.webp$/i.test(name));
    const packStickers = stickers.length
      ? stickers.map((sticker, index) => {
          const fileName = sticker.fileName || webpEntries[index]?.[0];
          const data = fileName ? files.get(fileName) : undefined;
          if (!data)
            throw new Error(`Sticker pack ZIP is missing sticker file ${fileName || index + 1}`);
          return {
            data,
            fileName,
            isAnimated: !!sticker.isAnimated,
            emojis: Array.isArray(sticker.emojis) ? sticker.emojis : [],
            accessibilityLabel: sticker.accessibilityLabel || '',
            isLottie: !!sticker.isLottie,
            mimetype: sticker.mimetype || 'image/webp',
          };
        })
      : webpEntries.map(([fileName, data]) => ({
          data,
          fileName,
          mimetype: 'image/webp',
        }));
    const trayIcon = files.get(trayIconFileName);
    if (!trayIcon?.length)
      throw new Error(`Sticker pack ZIP is missing tray icon ${trayIconFileName}`);
    const originNames = ['FIRST_PARTY', 'THIRD_PARTY', 'USER_CREATED'];
    const origin = originNames[meta.stickerPackOrigin ?? 2] || 'USER_CREATED';
    const result = await sock.sendStickerPack(jid, {
      stickerPackId,
      name: packName,
      publisher: packPublisher,
      description: meta.packDescription || undefined,
      stickers: packStickers,
      trayIcon,
      trayIconFileName,
      origin,
    });
    return {
      ...meta,
      name: packName,
      publisher: packPublisher,
      stickerPackId: result?.stickerPackId || stickerPackId,
      total: packStickers.length,
    };
  }
  const cover = await resolveCoverBuffer(finalZip, thumbBuf, {
    ...meta,
    trayIconFileName,
    stickers,
  });
  const mediaKey = crypto.randomBytes(32);
  const [zipEnc, thumbEnc] = await Promise.all([
    encryptMedia(finalZip, INFO_ZIP, mediaKey),
    encryptMedia(cover, INFO_THUMB, mediaKey),
  ]);
  const [zipUp, thumbUp] = await Promise.all([
    uploadEncrypted(sock, zipEnc.encFile, ['sticker-pack', 'sticker'], zipEnc.fileEncSha256),
    uploadEncrypted(sock, thumbEnc.encFile, ['sticker-pack', 'image'], thumbEnc.fileEncSha256),
  ]);
  if (!zipUp.directPath) throw new Error('Pack zip upload returned no directPath');
  if (!thumbUp.directPath) throw new Error('Pack thumbnail upload returned no directPath');
  const stickerPackMessage = {
    name: packName,
    publisher: packPublisher,
    stickerPackId,
    packDescription: meta.packDescription || undefined,
    stickerPackOrigin: meta.stickerPackOrigin ?? 2,
    stickerPackSize: zipEnc.fileLength,
    stickers: stickers.map((s) => ({
      fileName: s.fileName,
      isAnimated: !!s.isAnimated,
      emojis: Array.isArray(s.emojis) ? s.emojis : [],
      accessibilityLabel: s.accessibilityLabel || '',
      isLottie: !!s.isLottie,
      mimetype: s.mimetype || 'image/webp',
    })),
    fileSha256: zipEnc.fileSha256,
    fileEncSha256: zipEnc.fileEncSha256,
    mediaKey: zipEnc.mediaKey,
    directPath: zipUp.directPath,
    fileLength: zipEnc.fileLength,
    mediaKeyTimestamp: unixTimestampSeconds(),
    trayIconFileName,
    imageDataHash: crypto.createHash('sha256').update(cover).digest('base64'),
    thumbnailDirectPath: thumbUp.directPath,
    thumbnailSha256: thumbEnc.fileSha256,
    thumbnailEncSha256: thumbEnc.fileEncSha256,
    thumbnailHeight: 252,
    thumbnailWidth: 252,
  };
  const full = generateWAMessageFromContent(
    jid,
    {
      messageContextInfo: {
        messageSecret: crypto.randomBytes(32),
      },
      stickerPackMessage,
    },
    {},
  );
  await sock.relayMessage(jid, full.message, {
    messageId: full.key.id,
  });
  return {
    ...meta,
    name: packName,
    publisher: packPublisher,
    stickerPackId,
    total: stickers.length,
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const stickerpackHelpers = {
  createZip,
  sendPackPayload,
  sleep,
  rewriteWebpPackExif,
};

// Helpers for .ali

const botStartTime = Date.now() - Math.floor(process.uptime() * 1000);

const detectPlatform = () => {
  if (process.env.JHP_PLATFORM) return '🚴 𝗝.𝗛.𝗣';
  if (process.env.DYNO) return '☁️ Heroku';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) return '🚉 Railway';
  if (process.env.REPLIT_SLUG || process.env.REPL_ID) return '🔵 Replit';
  if (process.env.P_SERVER_UUID) return '🖥️ Panel';
  switch (os.platform()) {
    case 'win32':
      return '🪟 Windows';
    case 'darwin':
      return '🍎 macOS';
    case 'linux':
      return '🐧 Linux';
    default:
      return '❓ Unknown';
  }
};

const formatUptime = (ms) => {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
};

// Helpers for .apk

// Per-chat rate limiting
const downloadRequests = new Map();

const COOLDOWN_MS = 5000;

// Helpers for .attp

const PROJECT_ROOT = path.join(__dirname, '../..');

// Bundled font first (works on any host), then common system paths
const FONT_CANDIDATES = [
  path.join(PROJECT_ROOT, 'assets', 'fonts', 'DejaVuSans-Bold.ttf'),
  path.join(PROJECT_ROOT, 'assets', 'fonts', 'font.ttf'),
  path.join(PROJECT_ROOT, 'assets', 'DejaVuSans-Bold.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  '/usr/share/fonts/noto/NotoSans-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  'C:/Windows/Fonts/arialbd.ttf',
];

function findFont() {
  for (const p of FONT_CANDIDATES) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function renderBlinkingVideoWithFfmpeg(text) {
  return new Promise((resolve, reject) => {
    const fontPath = findFont();
    if (!fontPath) {
      console.warn(
        '[ATTP] No font file found, falling back to ffmpeg default font (may fail). Add assets/fonts/DejaVuSans-Bold.ttf',
      );
    }
    const escapeDrawtextText = (s) =>
      s
        .replace(/\\/g, '\\\\')
        .replace(/:/g, '\\:')
        .replace(/,/g, '\\,')
        .replace(/'/g, "\\'")
        .replace(/\[/g, '\\[')
        .replace(/\]/g, '\\]')
        .replace(/%/g, '\\%');
    const safeText = escapeDrawtextText(text);
    // Escape font path for the filter (handles Windows drive letters too)
    const safeFontPath = fontPath ? fontPath.replace(/\\/g, '/').replace(/:/g, '\\:') : null;
    const fontPart = safeFontPath ? `fontfile='${safeFontPath}':` : '';
    // Blink cycle length (seconds) and fast delay ~0.1s per color
    const cycle = 0.3;
    const dur = 1.8;
    // 6 cycles

    const base = `text='${safeText}':borderw=2:bordercolor=black@0.6:fontsize=56:x=(w-text_w)/2:y=(h-text_h)/2`;
    const drawRed = `drawtext=${fontPart}${base}:fontcolor=red:enable='lt(mod(t\\,${cycle})\\,0.1)'`;
    const drawBlue = `drawtext=${fontPart}${base}:fontcolor=blue:enable='between(mod(t\\,${cycle})\\,0.1\\,0.2)'`;
    const drawGreen = `drawtext=${fontPart}${base}:fontcolor=green:enable='gte(mod(t\\,${cycle})\\,0.2)'`;
    const filter = `${drawRed},${drawBlue},${drawGreen}`;
    const args = [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=512x512:d=${dur}:r=20`,
      '-vf',
      filter,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart+frag_keyframe+empty_moov',
      '-t',
      String(dur),
      '-f',
      'mp4',
      'pipe:1',
    ];
    const ff = spawn(ffmpegPath(), args);
    const chunks = [];
    const errors = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.stderr.on('data', (e) => errors.push(e));
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) return resolve(Buffer.concat(chunks));
      const errText = Buffer.concat(errors).toString();
      reject(new Error(errText.slice(-500) || `ffmpeg exited with code ${code}`));
    });
  });
}

// Helpers for .info

const botinfoBotStartTime = Date.now() - Math.floor(process.uptime() * 1000);

const botinfoDetectPlatform = () => {
  if (process.env.JHP_PLATFORM) return '🚴 𝗝.𝗛.𝗣';
  if (process.env.DYNO) return '☁️ Heroku';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.REPLIT_SLUG || process.env.REPL_ID) return '🔵 Replit';
  if (process.env.P_SERVER_UUID) return '🖥️ Panel';
  switch (os.platform()) {
    case 'win32':
      return '🪟 Windows';
    case 'darwin':
      return '🍎 macOS';
    case 'linux':
      return '🐧 Linux';
    default:
      return '❓ Unknown';
  }
};

const botinfoFormatUptime = (ms) => {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
};

const formatBytes = (bytes) => {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
};

const formatAgo = (timestamp) => {
  const ms = Number(timestamp);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const remoteLabel = (status) => {
  if (!status?.configured) return 'not set';
  if (status.available) return 'connected';
  return 'unavailable';
};

const getDatabaseLines = () => {
  try {
    const health = database.getDatabaseHealth() || {};
    const engine = health.ok === false ? 'SQLite degraded' : 'SQLite ready';
    let backup = 'none';
    if (health.backupExists && health.backupValid === false) {
      backup = 'invalid';
    } else if (health.backupExists) {
      const ago = formatAgo(health.lastBackup?.timestamp);
      backup = ago ? `ok · ${ago}` : 'ok';
    }
    // Auth is multi-file: count what is actually in the effective session directory.
    let session = 'not linked';
    try {
      const fs = require('fs');
      const dir = SESSION_DIR;
      const credsFile = path.join(dir, 'creds.json');
      if (fs.existsSync(credsFile)) {
        const creds = JSON.parse(fs.readFileSync(credsFile, 'utf8'));
        const keyFiles = fs
          .readdirSync(dir)
          .filter((f) => f.endsWith('.json') && f !== 'creds.json');
        // Keys + paired identity = linked, even if the bundle was saved
        // before Baileys flipped registered:true (see juneAuth.assessCreds).
        const linked = assessCreds(creds).valid;
        session = `${linked ? 'verified' : 'active'} · ${keyFiles.length} key files`;
      }
    } catch (_) {
      session = 'unknown';
    }
    return {
      engine,
      backup,
      postgres: remoteLabel(health.postgres),
      mongo: remoteLabel(health.mongo),
      session,
    };
  } catch (_) {
    return {
      engine: 'SQLite unknown',
      backup: 'unknown',
      postgres: 'unknown',
      mongo: 'unknown',
      session: 'unknown',
    };
  }
};

// Helpers for .run

let botstatusSendButtons;

try {
  ({ sendButtons: botstatusSendButtons } = require('../../utils/juneButtons'));
} catch (_) {
  botstatusSendButtons = null;
}

// ── Helpers

function botstatusFormatUptime(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
}

function botstatusDetectPlatform() {
  if (process.env.HEROKU) return '☁️ Heroku';
  if (process.env.RAILWAY_STATIC_URL) return '🚉 Railway';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.REPLIT_DB_URL || process.env.REPL_ID) return '🔵 Replit';
  if (process.env.P_SERVER_UUID) return '🖥️ Pterodactyl';
  const p = os.platform();
  if (p === 'linux') return '🐧 Linux VPS';
  if (p === 'win32') return '🪟 Windows';
  if (p === 'darwin') return '🍎 macOS';
  return p;
}

// Helpers for .onwa

const MAX_NUMBERS = 8;

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function collectTargets(msg, args) {
  const found = [];
  const lids = [];
  const push = (raw, hint) => {
    if (!raw) return;
    if (String(raw).endsWith('@lid') || String(raw).endsWith('@hosted.lid')) {
      if (!lids.includes(String(raw))) lids.push(String(raw));
      return;
    }
    const digits = digitsOnly(raw);
    if (digits.length < 7 || digits.length > 15) return;
    if (found.some((item) => item.digits === digits)) return;
    found.push({
      digits,
      hint: hint || digits,
    });
  };
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    null;
  for (const jid of ctx?.mentionedJid || []) push(jid, String(jid).split('@')[0]);
  // Reply: prefer the phone-number alt over a raw LID participant
  if (ctx?.participantAlt) push(ctx.participantAlt, 'quoted');
  if (ctx?.participant) push(ctx.participant, 'quoted');
  const blob = (args || []).join(' ');
  for (const chunk of blob.split(/[\s,;]+/)) {
    if (!chunk) continue;
    if (chunk.startsWith('@')) {
      push(chunk.slice(1), chunk);
      continue;
    }
    push(chunk, chunk);
  }
  return {
    found,
    lids,
  };
}

async function resolveLidToPn(sock, extra, lid) {
  const phone = await resolvePhone(sock, lid);
  if (phone) return digitsOnly(phone);
  const participants = extra.groupMetadata?.participants || [];
  const user = jidUser(lid);
  const hit = participants.find((p) => {
    if (!p || typeof p === 'string') return false;
    const ids = [p.id, p.lid, p.userJid].filter(Boolean);
    return ids.includes(lid) || ids.some((id) => jidUser(id) === user);
  });
  if (hit) {
    rememberParticipantLidMapping(hit);
    const pn = hit.phoneNumber || hit.pn;
    if (pn) return digitsOnly(pn);
  }
  return null;
}

async function lookupLid(sock, pnJid) {
  const map = sock.signalRepository?.lidMapping;
  try {
    if (map?.getLIDForPN) {
      const lid = await map.getLIDForPN(pnJid);
      if (lid) return lid;
    }
  } catch (_) {}
  try {
    if (map?.getLIDsForPNs) {
      const rows = await map.getLIDsForPNs([pnJid]);
      const first = Array.isArray(rows) ? rows[0] : null;
      const lid = first?.lid || first?.[pnJid] || null;
      if (lid) return typeof lid === 'string' ? lid : null;
    }
  } catch (_) {}
  const cached = getLidMappingValue(jidUser(pnJid), 'pnToLid');
  return cached ? `${cached}@lid` : null;
}

// Helpers for .cs

// Max file size: 50MB
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const getQuotedMessage = (message) =>
  message.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
  message.message?.buttonsResponseMessage?.contextInfo?.quotedMessage ||
  message.message?.listResponseMessage?.contextInfo?.quotedMessage ||
  null;

const resolveMedia = (message) => {
  const messageType = Object.keys(message.message || {})[0];
  if (
    messageType === 'imageMessage' ||
    messageType === 'stickerMessage' ||
    messageType === 'videoMessage' ||
    messageType === 'documentMessage'
  ) {
    return {
      type: messageType,
      media: message.message[messageType],
    };
  }
  const quoted = getQuotedMessage(message);
  if (!quoted) return null;
  const quotedType = Object.keys(quoted || {})[0];
  if (
    quotedType === 'imageMessage' ||
    quotedType === 'stickerMessage' ||
    quotedType === 'videoMessage' ||
    quotedType === 'documentMessage'
  ) {
    return {
      type: quotedType,
      media: quoted[quotedType],
    };
  }
  return null;
};

// Helpers for .crop

// Max file size: 50MB
const cropMaxFileSize = 50 * 1024 * 1024;

const cropGetQuotedMessage = (message) =>
  message.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
  message.message?.buttonsResponseMessage?.contextInfo?.quotedMessage ||
  message.message?.listResponseMessage?.contextInfo?.quotedMessage ||
  null;

const MEDIA_TYPES = new Set([
  'imageMessage',
  'stickerMessage',
  'videoMessage',
  'documentMessage',
  'gifMessage',
]);

const cropResolveMedia = (message) => {
  const messageType = Object.keys(message.message || {})[0];
  if (MEDIA_TYPES.has(messageType)) {
    return {
      type: messageType,
      media: message.message[messageType],
    };
  }
  const quoted = cropGetQuotedMessage(message);
  if (!quoted) return null;
  const quotedType = Object.keys(quoted || {})[0];
  if (MEDIA_TYPES.has(quotedType)) {
    return {
      type: quotedType,
      media: quoted[quotedType],
    };
  }
  return null;
};

// Helpers for .ddg

const SEARCH_ENDPOINT = 'https://apis.xcasper.space/api/search/duckduckgo';

const MAX_QUERY_LENGTH = 300;

const MAX_RESULTS = 7;

function truncate(value, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
}

function safeResultUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? truncate(url.href, 400) : '';
  } catch {
    return '';
  }
}

// Helpers for .emix
//
// Any two emojis must produce an image, in this order:
//   1. Google Emoji Kitchen static PNGs on gstatic (keyless). A combo
//      only exists under the release-date folder that introduced it and
//      in one left/right order, so probe every known date folder in
//      both orders (batched, deadline-capped). Kitchen has no flag or
//      skin-tone variants: skin tones are stripped to the base emoji
//      and flags skip straight to the fallbacks.
//   2. The keyless levanter API (the old primary), short timeout.
//   3. A local composite: fetch each emoji's own artwork keyless
//      (Noto Emoji 512px PNG, then Twemoji SVG/PNG) and overlap the
//      two on a transparent 512x512 canvas with lazy-loaded sharp
//      (jimp if sharp is unavailable). This always works, so every
//      pair — flags, keycaps, ZWJ sequences, brand-new emoji —
//      returns an image.

// Every Emoji Kitchen release-date folder, newest first (43 drops,
// 2020-10-01 to 2026-04-29). URLs look like:
// https://www.gstatic.com/android/keyboard/emojikitchen/<date>/<cp1>/<cp1>_<cp2>.png
// where each <cp> is the emoji's codepoints as uXXXX joined by '-'.
const EMIX_KITCHEN_DATES = [
  '20260429', '20260202', '20260128', '20251029', '20250731', '20250519',
  '20250501', '20250430', '20250204', '20250130', '20241023', '20241021',
  '20240715', '20240610', '20240530', '20240214', '20240206', '20231128',
  '20231113', '20230821', '20230818', '20230803', '20230426', '20230421',
  '20230418', '20230301', '20230221', '20230216', '20230127', '20230126',
  '20221107', '20221101', '20220823', '20220815', '20220506', '20220406',
  '20220203', '20220110', '20211115', '20210831', '20210521', '20210218',
  '20201001',
];
const EMIX_KITCHEN_BASE = 'https://www.gstatic.com/android/keyboard/emojikitchen';
const EMIX_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const EMIX_MAX_SOURCE_BYTES = 1024 * 1024;
const EMIX_KITCHEN_DEADLINE_MS = 9000;
const EMIX_CACHE_MAX_ENTRIES = 12;
const EMIX_CACHE_MAX_BYTES = 6 * 1024 * 1024;
const emixCache = new Map();
let emixCacheBytes = 0;

function emixGraphemes(text) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return [...segmenter.segment(text)].map((part) => part.segment);
  }
  // Fallback for runtimes without Intl.Segmenter: regional-indicator
  // flag, tag flag, keycap, or a ZWJ chain of emoji + modifiers.
  const pattern =
    /(?:\p{Regional_Indicator}{2}|\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}|[0-9#*]\uFE0F?\u20E3|(?:\p{Extended_Pictographic}|\p{Emoji})(?:\p{Emoji_Modifier}|\uFE0F|\uFE0E)*(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji})(?:\p{Emoji_Modifier}|\uFE0F|\uFE0E)*)*)/gu;
  const parts = text.match(pattern) || [];
  return parts.join('') === text ? parts : [text];
}

function isSingleEmoji(grapheme) {
  if (!grapheme || typeof grapheme !== 'string') return false;
  if (/^[0-9#*]\uFE0F?\u20E3$/u.test(grapheme)) return true; // keycap
  const chars = [...grapheme];
  if (chars.length > 16) return false;
  const cps = chars.map((char) => char.codePointAt(0));
  // A lone skin-tone / hair component or half a flag is not an emoji.
  if (cps.length === 1 && cps[0] >= 0x1f3fb && cps[0] <= 0x1f3ff) return false;
  if (cps.length === 1 && cps[0] >= 0x1f9b0 && cps[0] <= 0x1f9b3) return false;
  const regional = cps.filter((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff).length;
  if (regional) return regional === 2 && cps.length === 2; // flag
  const hasTag = cps.some((cp) => cp >= 0xe0020 && cp <= 0xe007f);
  if (hasTag) {
    // Subdivision flag: black flag + tag sequence + cancel tag.
    return cps[0] === 0x1f3f4 && cps[cps.length - 1] === 0xe007f;
  }
  if (cps[0] === 0x200d || cps[cps.length - 1] === 0x200d) return false;
  let hasEmoji = false;
  for (const char of chars) {
    const cp = char.codePointAt(0);
    if (cp === 0x200d || cp === 0xfe0f || cp === 0xfe0e) continue;
    if (cp === 0x20e3) return false; // combining keycap handled above
    if (!/\p{Emoji}/u.test(char)) return false;
    if (/[0-9#*]/u.test(char)) return false; // only valid as keycap
    if (!(cp >= 0x1f3fb && cp <= 0x1f3ff)) hasEmoji = true;
  }
  return hasEmoji;
}

function parsePair(args) {
  const input = (Array.isArray(args) ? args.join(' ') : String(args ?? '')).trim();
  if (!input || input.length > 80) return null;
  const compact = input.replace(/\s+/gu, '').replace(/＋/gu, '+');
  if (compact.includes('+')) {
    const parts = compact.split('+');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    if (!parts.every((part) => emixGraphemes(part).length === 1 && isSingleEmoji(part))) {
      return null;
    }
    return parts;
  }
  const graphemes = emixGraphemes(compact);
  const pair =
    graphemes.length === 3 && graphemes[1] === '➕'
      ? [graphemes[0], graphemes[2]]
      : graphemes;
  if (pair.length !== 2 || !pair.every(isSingleEmoji)) return null;
  return pair;
}

function emixCodepoints(emoji) {
  // Lowercase hex, zero-padded to 4 (© = 00a9, # = 0023, 😀 = 1f600).
  return [...emoji].map((char) =>
    char.codePointAt(0).toString(16).padStart(4, '0'),
  );
}

function isEmixFlag(emoji) {
  const cps = [...emoji].map((char) => char.codePointAt(0));
  return (
    (cps.length === 2 && cps.every((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff)) ||
    cps.some((cp) => cp >= 0xe0020 && cp <= 0xe007f)
  );
}

// Codepoint variants Kitchen might host this emoji under: as typed
// (skin tones stripped — Kitchen only draws the base emoji), plus the
// FE0F-toggled form, because Kitchen keys are inconsistent about the
// variation selector (❤️ = 2764-fe0f but ☕ = 2615, no fe0f).
function kitchenVariants(emoji) {
  const base = emixCodepoints(emoji).filter(
    (cp) => !(cp >= '1f3fb' && cp <= '1f3ff') && cp !== 'fe0e',
  );
  const variants = [base];
  if (base.includes('fe0f')) {
    variants.push(base.filter((cp) => cp !== 'fe0f'));
  } else if (
    base.length === 1 &&
    parseInt(base[0], 16) < 0x1f000 &&
    !/\p{Emoji_Presentation}/u.test(emoji)
  ) {
    variants.push([...base, 'fe0f']); // ❤ -> 2764-fe0f, ♟ -> 265f-fe0f
  } else if (
    base.includes('200d') &&
    !/\p{Emoji_Presentation}/u.test([...emoji][0])
  ) {
    variants.push([base[0], 'fe0f', ...base.slice(1)]); // 🏳‍🌈 -> 1f3f3-fe0f-200d-1f308
  }
  const seen = new Set();
  return variants.filter((variant) => {
    const key = variant.join('-');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function kitchenUrl(date, leftCps, rightCps) {
  const part = (cps) => cps.map((cp) => `u${cp}`).join('-');
  const left = part(leftCps);
  return `${EMIX_KITCHEN_BASE}/${date}/${left}/${left}_${part(rightCps)}.png`;
}

// Candidate URLs for one variant tier, newest date first, both orders.
function buildKitchenUrls(pair, dates = EMIX_KITCHEN_DATES, variantIndex = [0, 0]) {
  const leftVariants = kitchenVariants(pair[0]);
  const rightVariants = kitchenVariants(pair[1]);
  const left = leftVariants[Math.min(variantIndex[0], leftVariants.length - 1)];
  const right = rightVariants[Math.min(variantIndex[1], rightVariants.length - 1)];
  const urls = [];
  for (const date of dates) {
    urls.push(kitchenUrl(date, left, right));
    if (left.join('-') !== right.join('-')) urls.push(kitchenUrl(date, right, left));
  }
  return urls;
}

function isEmixImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 64) return false;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true; // PNG
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true; // JPEG
  if (buffer.toString('ascii', 0, 4) === 'GIF8') return true;
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 512)).trimStart();
  return head.startsWith('<') && head.includes('<svg');
}

function emixDefaultHttpGet(url, config = {}) {
  return axios.get(url, {
    validateStatus: () => true,
    headers: { 'User-Agent': 'JuneX-Ultra/3.1.2 (emoji-mix)' },
    ...config,
  });
}

// Returns { image, responded }: responded=false means no HTTP response
// at all (offline / host down), which aborts probing early.
async function fetchEmixImage(url, httpGet, { timeout = 5000, maxBytes } = {}) {
  try {
    const response = await httpGet(url, {
      responseType: 'arraybuffer',
      timeout,
      maxContentLength: maxBytes,
      maxBodyLength: maxBytes,
    });
    const status = response?.status ?? 200;
    if (status < 200 || status >= 300) return { image: null, responded: true };
    const data = response?.data;
    const buffer = Buffer.isBuffer(data)
      ? data
      : data instanceof ArrayBuffer || ArrayBuffer.isView(data)
        ? Buffer.from(data)
        : null;
    if (!buffer || buffer.length > maxBytes || !isEmixImageBuffer(buffer)) {
      return { image: null, responded: true };
    }
    return { image: buffer, responded: true };
  } catch {
    return { image: null, responded: false };
  }
}

async function fetchKitchenMix(pair, httpGet = emixDefaultHttpGet, options = {}) {
  if (pair.some(isEmixFlag)) return null; // Kitchen draws no flags
  const deadline = Date.now() + (options.deadlineMs ?? EMIX_KITCHEN_DEADLINE_MS);
  const leftCount = kitchenVariants(pair[0]).length;
  const rightCount = kitchenVariants(pair[1]).length;
  // Variant tiers, most likely first: as-typed, then FE0F toggled on
  // one side, then both. Most emoji have one variant = one tier.
  const tiers = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].filter(([l, r]) => l < leftCount && r < rightCount);
  for (const tier of tiers) {
    const urls = buildKitchenUrls(pair, EMIX_KITCHEN_DATES, tier);
    for (let start = 0; start < urls.length; start += 10) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      const batch = urls.slice(start, start + 10);
      const results = await Promise.all(
        batch.map((url) =>
          fetchEmixImage(url, httpGet, {
            timeout: Math.min(4000, remaining),
            maxBytes: EMIX_MAX_IMAGE_BYTES,
          }),
        ),
      );
      const hit = results.find((result) => result.image);
      if (hit) return hit.image;
      if (results.every((result) => !result.responded)) return null; // host unreachable
    }
  }
  return null;
}

function isSafeEmixImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) return false;
    if (/^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchLevanterMix(pair, httpGet = emixDefaultHttpGet) {
  try {
    const query = encodeURIComponent(`${pair[0]}${pair[1]}`);
    const response = await httpGet(`https://levanter.onrender.com/emix?q=${query}`, {
      timeout: 6000,
      maxContentLength: 3 * 1024 * 1024,
      maxBodyLength: 3 * 1024 * 1024,
    });
    const status = response?.status ?? 200;
    if (status < 200 || status >= 300) return null;
    const data = response?.data;
    if (Buffer.isBuffer(data)) return isEmixImageBuffer(data) ? data : null;
    if (!data?.status || !data.result) return null;
    const result =
      typeof data.result === 'string'
        ? data.result
        : data.result.url || data.result.image || '';
    if (typeof result === 'string' && result.startsWith('data:image/')) {
      const buffer = Buffer.from(result.slice(result.indexOf(',') + 1), 'base64');
      return buffer.length <= EMIX_MAX_IMAGE_BYTES && isEmixImageBuffer(buffer)
        ? buffer
        : null;
    }
    if (typeof result === 'string' && isSafeEmixImageUrl(result)) {
      const { image } = await fetchEmixImage(result, httpGet, {
        timeout: 6000,
        maxBytes: EMIX_MAX_IMAGE_BYTES,
      });
      return image;
    }
    return null;
  } catch {
    return null;
  }
}

// Keyless artwork for a single emoji. Noto Emoji ships 512px PNGs
// and SVGs (emoji_u<cp>_<cp>.png, FE0F dropped, skin tones/flags
// kept; current repo layout is 2D/png + 2D/svg, older png/ kept as
// a candidate); Twemoji ships SVGs and 72px PNGs (<cp>-<cp>.png,
// FE0F dropped unless the sequence contains a ZWJ). Degraded forms
// (no skin tone, first ZWJ component, first codepoint) are tried
// last so even a sequence no set has drawn yet still yields a
// recognisable image.
function emojiImageUrls(emoji, { rasterOnly = false } = {}) {
  const full = emixCodepoints(emoji);
  const noSkin = full.filter((cp) => !(cp >= '1f3fb' && cp <= '1f3ff'));
  const sequences = [full];
  if (noSkin.join('-') !== full.join('-')) sequences.push(noSkin);
  if (full.includes('200d')) sequences.push(full.slice(0, full.indexOf('200d')));
  const first = full[0];
  const firstCp = parseInt(first, 16);
  if (
    full.length > 1 &&
    !(firstCp >= 0x1f1e6 && firstCp <= 0x1f1ff) &&
    !sequences.some((seq) => seq.length === 1 && seq[0] === first)
  ) {
    sequences.push([first]);
  }
  const urls = [];
  const seen = new Set();
  const add = (url) => {
    if (rasterOnly && url.endsWith('.svg')) return;
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  };
  for (const seq of sequences) {
    const noto = seq.filter((cp) => cp !== 'fe0f' && cp !== 'fe0e');
    const notoFile = `emoji_u${noto.join('_')}`;
    add(
      `https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/png/512/${notoFile}.png`,
    );
    add(`https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/svg/${notoFile}.svg`);
    add(
      `https://raw.githubusercontent.com/googlefonts/noto-emoji/main/png/512/${notoFile}.png`,
    );
    const twemoji = seq.includes('200d')
      ? seq
      : seq.filter((cp) => cp !== 'fe0f' && cp !== 'fe0e');
    const twemojiForms = [twemoji.join('-')];
    const unpadded = twemoji.map((cp) => cp.replace(/^0+(?=.)/, '')).join('-');
    if (unpadded !== twemojiForms[0]) twemojiForms.push(unpadded);
    for (const form of twemojiForms) {
      add(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/svg/${form}.svg`);
      add(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/72x72/${form}.png`);
    }
  }
  return urls;
}

async function fetchEmojiImage(emoji, httpGet = emixDefaultHttpGet, options = {}) {
  const deadline = Date.now() + (options.deadlineMs ?? 8000);
  for (const url of emojiImageUrls(emoji, options)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const { image } = await fetchEmixImage(url, httpGet, {
      timeout: Math.min(5000, remaining),
      maxBytes: EMIX_MAX_SOURCE_BYTES,
    });
    if (image) return image;
  }
  return null;
}

function emixTextSvg(emoji) {
  const escaped = emoji
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="430" height="430">' +
    `<text x="215" y="225" font-size="320" text-anchor="middle" ` +
    `dominant-baseline="central" font-family="Noto Color Emoji, Apple Color Emoji, Segoe UI Emoji, sans-serif">${escaped}</text></svg>`
  );
}

// Final fallback: overlap both emojis diagonally on a transparent
// 512x512 canvas so the result reads as one mixed sticker.
async function compositeEmojiMix(pair, deps = {}) {
  const httpGet = deps.httpGet || emixDefaultHttpGet;
  const sources = await Promise.all(
    pair.map(async (emoji) => {
      const image = await fetchEmojiImage(emoji, httpGet, deps);
      return image || Buffer.from(emixTextSvg(emoji));
    }),
  );
  try {
    const sharp = deps.sharp || getSharp();
    const prepared = [];
    for (const source of sources) {
      const head = source.toString('utf8', 0, 512);
      const isSvg = head.trimStart().startsWith('<');
      // Rasterise SVGs at ~512px whatever their declared width is
      // (Twemoji 36, Noto 128, our text fallback 430), staying well
      // under the input-pixel cap.
      const svgWidth = isSvg ? Number(head.match(/<svg[^>]*\swidth="([\d.]+)"/)?.[1]) : 0;
      const density = !isSvg
        ? 72
        : svgWidth > 0
          ? Math.min(1024, Math.max(72, Math.round(36864 / svgWidth)))
          : 1024;
      prepared.push(
        await sharp(source, {
          density,
          limitInputPixels: 4 * 1024 * 1024,
          pages: 1,
        })
          .resize(430, 430, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .png()
          .toBuffer(),
      );
    }
    return await sharp({
      create: {
        width: 512,
        height: 512,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        { input: prepared[0], left: 0, top: 0 },
        { input: prepared[1], left: 82, top: 82 },
      ])
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch (sharpError) {
    // sharp unavailable/broken: same composite through lazy jimp,
    // re-fetching raster artwork if a source came back as SVG.
    const Jimp = deps.jimp || getJimp();
    const rasterSources = [];
    for (let i = 0; i < pair.length; i += 1) {
      if (isEmixImageBuffer(sources[i]) && sources[i][0] !== 0x3c) {
        rasterSources.push(sources[i]);
      } else {
        const image = await fetchEmojiImage(pair[i], httpGet, {
          ...deps,
          rasterOnly: true,
        });
        if (!image) throw sharpError;
        rasterSources.push(image);
      }
    }
    const canvas = new Jimp({ width: 512, height: 512, color: 0x00000000 });
    const offsets = [
      [0, 0],
      [82, 82],
    ];
    for (let i = 0; i < rasterSources.length; i += 1) {
      const img = await Jimp.read(rasterSources[i]);
      const scale = Math.min(430 / img.bitmap.width, 430 / img.bitmap.height);
      img.resize({
        w: Math.max(1, Math.round(img.bitmap.width * scale)),
        h: Math.max(1, Math.round(img.bitmap.height * scale)),
      });
      canvas.composite(
        img,
        offsets[i][0] + Math.floor((430 - img.bitmap.width) / 2),
        offsets[i][1] + Math.floor((430 - img.bitmap.height) / 2),
      );
    }
    return canvas.getBuffer('image/png');
  }
}

function clearEmixCache() {
  emixCache.clear();
  emixCacheBytes = 0;
}

async function resolveEmojiMix(pair, deps = {}) {
  const cacheKey = pair.join('\u0000');
  if (!deps.noCache && emixCache.has(cacheKey)) {
    const cached = emixCache.get(cacheKey);
    emixCache.delete(cacheKey);
    emixCache.set(cacheKey, cached); // refresh LRU position
    return cached;
  }
  const httpGet = deps.httpGet || emixDefaultHttpGet;
  let image = await fetchKitchenMix(pair, httpGet, deps).catch(() => null);
  let source = 'kitchen';
  if (!image) {
    image = await fetchLevanterMix(pair, httpGet).catch(() => null);
    source = 'levanter';
  }
  if (!image) {
    image = await compositeEmojiMix(pair, deps).catch(() => null);
    source = 'composite';
  }
  if (!image || !isEmixImageBuffer(image)) return null;
  const result = { image, source };
  if (!deps.noCache && image.length <= EMIX_CACHE_MAX_BYTES) {
    emixCache.set(cacheKey, result);
    emixCacheBytes += image.length;
    while (
      emixCache.size > EMIX_CACHE_MAX_ENTRIES ||
      emixCacheBytes > EMIX_CACHE_MAX_BYTES
    ) {
      const oldestKey = emixCache.keys().next().value;
      emixCacheBytes -= emixCache.get(oldestKey).image.length;
      emixCache.delete(oldestKey);
    }
  }
  return result;
}

// Helpers for .fan

const NORMAL_LOWER = 'abcdefghijklmnopqrstuvwxyz';

const NORMAL_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const NORMAL_DIGITS = '0123456789';

// ── 13 combining-character styles
const COMBINING_STYLES = [
  {
    label: 'Underline',
    char: '\u0332',
  },
  // a̲b̲c̲
  {
    label: 'Double Underline',
    char: '\u0333',
  },
  // a̳b̳c̳
  {
    label: 'Overline',
    char: '\u0305',
  },
  // a̅b̅c̅
  {
    label: 'Wavy Below',
    char: '\u0330',
  },
  // a̰b̰c̰
  {
    label: 'Dotted Above',
    char: '\u0307',
  },
  // ȧḃċ
  {
    label: 'Ring Above',
    char: '\u030A',
  },
  // åb̊c̊
  {
    label: 'Tilde Above',
    char: '\u0303',
  },
  // ãb̃c̃
  {
    label: 'Tilde Overlay',
    char: '\u0334',
  },
  // a̴b̴c̴
  {
    label: 'Acute Above',
    char: '\u0301',
  },
  // áb́ć
  {
    label: 'Grave Above',
    char: '\u0300',
  },
  // àb̀c̀
  {
    label: 'Circumflex',
    char: '\u0302',
  },
  // âb̂ĉ
  {
    label: 'Diaeresis',
    char: '\u0308',
  },
  // äb̈c̈
  {
    label: 'Slash Through',
    char: '\u0338',
  },
];

// ── Pretty labels for each character-font key
const FONT_LABELS = {
  bold: 'Bold',
  italic: 'Italic',
  bolditalic: 'Bold Italic',
  serif: 'Serif Bold',
  serifitalic: 'Serif Italic',
  serifbolditalic: 'Serif Bold Italic',
  script: 'Script Bold',
  scriptlight: 'Script',
  gothic: 'Gothic',
  gothicbold: 'Gothic Bold',
  mono: 'Monospace',
  double: 'Double Struck',
  circled: 'Circled',
  squared: 'Squared',
  fullwidth: 'Full Width',
  smallcaps: 'Small Caps',
  superscript: 'Superscript',
  inverted: 'Inverted/Flip',
  bubbles: 'Bubbles',
  strikethrough: 'Strikethrough',
  sansserif: 'Sans Serif',
  parenthesized: 'Parenthesized',
};

// ── Helpers
function convertChar(char, font) {
  const lIdx = NORMAL_LOWER.indexOf(char);
  if (lIdx !== -1) {
    const arr = [...font.lower];
    return arr[lIdx] || char;
  }
  const uIdx = NORMAL_UPPER.indexOf(char);
  if (uIdx !== -1) {
    const arr = [...font.upper];
    return arr[uIdx] || char;
  }
  const dIdx = NORMAL_DIGITS.indexOf(char);
  if (dIdx !== -1) {
    const arr = [...font.digits];
    return arr[dIdx] || char;
  }
  return char;
}

function applyFontStyle(text, font) {
  if (font === FONTS.strikethrough) {
    return [...text].map((ch) => (/[\p{L}\p{N}]/u.test(ch) ? `${ch}\u0336` : ch)).join('');
  }
  return [...text].map((ch) => convertChar(ch, font)).join('');
}

function applyCombining(text, combChar) {
  return [...text].map((ch) => (/\s/.test(ch) ? ch : ch + combChar)).join('');
}

function buildLines(input) {
  const lines = [];
  let num = 1;
  // Character-replacement fonts
  for (const [key, font] of Object.entries(FONTS)) {
    if (key === 'normal') continue;
    const label = FONT_LABELS[key] || key;
    lines.push(`*${num}.* ${applyFontStyle(input, font)}  _[${label}]_`);
    num++;
  }
  // Combining-character styles
  for (const style of COMBINING_STYLES) {
    lines.push(`*${num}.* ${applyCombining(input, style.char)}  _[${style.label}]_`);
    num++;
  }
  return lines;
}

// Strip line metadata to return just the styled text
function extractStyledText(line) {
  return line
    .replace(/^\*\d+\.\*\s*/, '')
    .replace(/\s{2}_\[.+?\]_$/, '')
    .trim();
}

const MESSAGE_WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
];

function fancytextUnwrapMessage(message) {
  let current = message?.message || message || {};
  for (let depth = 0; depth < 8; depth++) {
    const wrapper = MESSAGE_WRAPPERS.find((key) => current?.[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current || {};
}

function getQuotedText(msg) {
  const content = fancytextUnwrapMessage(msg);
  const context =
    content?.extendedTextMessage?.contextInfo ||
    content?.imageMessage?.contextInfo ||
    content?.videoMessage?.contextInfo ||
    content?.audioMessage?.contextInfo ||
    content?.documentMessage?.contextInfo ||
    content?.stickerMessage?.contextInfo ||
    content?.messageContextInfo;
  const quoted = fancytextUnwrapMessage(context?.quotedMessage);
  return (
    quoted?.conversation || quoted?.extendedTextMessage?.text || quoted?.imageMessage?.caption || ''
  );
}

function isFancySelectionMessage(text = '') {
  const value = String(text || '');
  if (value.includes('Fancy Styles for:')) return true;
  return value.split('\n').some((line) => /^\s*\*\d+\.\*.*_\[[^\]\r\n]+\]_\s*$/.test(line));
}

async function safeReact(extra, emoji) {
  try {
    if (typeof extra?.react === 'function') await extra.react(emoji);
  } catch (_) {}
}

function sendRawReply(sock, msg, extra, text) {
  const chatId = extra?.from || msg?.key?.remoteJid;
  return sock.sendMessage(
    chatId,
    {
      text,
      __keepFancy: true,
    },
    msg?.key
      ? {
          quoted: msg,
        }
      : undefined,
  );
}

// Helpers for .gp

function toJid(input) {
  if (!input) return null;
  let s = String(input).trim();
  if (s.includes('@')) return s;
  s = s.replace(/[^0-9]/g, '');
  if (!s) return null;
  return `${s}@s.whatsapp.net`;
}

async function downloadBuffer(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 30000,
        headers: {
          'User-Agent': 'WhatsApp/2.24.6.77 A',
        },
      });
      return Buffer.from(response.data);
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
}

// Helpers for .gst

let getsettingsSendButtons;

try {
  ({ sendButtons: getsettingsSendButtons } = require('../../utils/juneButtons'));
} catch (_) {
  getsettingsSendButtons = null;
}

const on = '✅ ON';

const off = '❌ OFF';

const flag = (v) => (v ? on : off);

// Helpers for .g, .img2, .dict, .n2

/**
 * Google Search Command
 */

const fetchJSON = async (url) => (await fetch(url)).json();

const react = (sock, msg, emoji) =>
  sock.sendMessage(msg.key.remoteJid, {
    react: {
      text: emoji,
      key: msg.key,
    },
  });

const send = (sock, msg, text) =>
  sock.sendMessage(
    msg.key.remoteJid,
    {
      text,
    },
    {
      quoted: msg,
    },
  );

// ── Config

// Free Google Search API — no key needed
const BASE = 'https://api.giftedtech.co.ke/api/search/googlesearch?apikey=gifted&q=';

// Helpers for .help

let formatCommandHelp = null;

try {
  ({ formatCommandHelp } = require('../../utils/commands/helpText'));
} catch (_) {
  formatCommandHelp = null;
}

function fallbackHelp(cmd, prefix) {
  const usage = String(cmd.usage || `${prefix}${cmd.name}`).trim();
  const usageLine = usage.startsWith(prefix) ? usage : `${prefix}${usage.replace(/^\./, '')}`;
  const description = String(cmd.description || `Use the ${cmd.name} command`).trim();
  const lines = [`${usageLine} - ${description}`];
  const aliases = (Array.isArray(cmd.aliases) ? cmd.aliases : []).filter(
    (a) => a && String(a).toLowerCase() !== String(cmd.name).toLowerCase(),
  );
  if (aliases.length) lines.push(`Aliases: ${aliases.map((a) => `${prefix}${a}`).join(', ')}`);
  return lines.join('\n');
}

// Helpers for .img

const imageBASE = 'https://apis.keithsite.lol';

const MAX_LIMIT = 10;

const DEFAULT_LIMIT = 5;

const SEND_DELAY = 1500;

const DOWNLOAD_TIMEOUT = 30000;

// ── Helpers

async function imageReact(sock, from, key, emoji) {
  try {
    await sock.sendMessage(from, {
      react: {
        text: emoji,
        key,
      },
    });
  } catch (_) {
    // Reactions are cosmetic and must not abort an image search.
  }
}

function imageSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function searchImages(query, limit) {
  const { data } = await axios.get(`${imageBASE}/search/images`, {
    params: {
      query,
    },
    timeout: 30000,
  });
  if (!data || data.status === false) {
    throw new Error(
      data?.error || data?.err || data?.message || 'Image search service is unavailable',
    );
  }
  const result = data.result ?? data.data ?? data;
  const images = Array.isArray(result)
    ? result
    : Array.isArray(result?.images)
      ? result.images
      : Array.isArray(data.images)
        ? data.images
        : [];
  if (!images.length) throw new Error('No images found');
  return images.slice(0, limit);
}

async function downloadImage(imgUrl) {
  try {
    const response = await axios.get(imgUrl, {
      responseType: 'arraybuffer',
      timeout: DOWNLOAD_TIMEOUT,
      maxContentLength: 15 * 1024 * 1024,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'image/*',
      },
    });
    const buffer = Buffer.from(response.data || []);
    const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
    if (!buffer.length) throw new Error('The image URL returned an empty response');
    if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
      throw new Error(`The URL did not return an image (${contentType})`);
    }
    return buffer;
  } catch (e) {
    console.error('[img] download error:', e.message);
    throw new Error(`Failed to download image: ${e.message}`);
  }
}

// Helpers for .ii

function extractInviteCode(input) {
  if (!input) return null;
  const text = String(input).trim();
  const match = text.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,})/i);
  if (match) return match[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(text)) return text;
  return null;
}

function inviteinfoGetQuotedText(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return '';
  return (
    quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    ''
  );
}

function formatWhen(unix, timeZone) {
  if (!unix) return 'Unknown';
  try {
    return new Date(unix * 1000).toLocaleString('en-GB', {
      timeZone: timeZone || 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (_) {
    return new Date(unix * 1000).toISOString();
  }
}

function displayId(jid) {
  if (!jid) return 'Unknown';
  return jidUser(jid) || String(jid).split('@')[0];
}

async function preferPn(sock, lidOrPn, fallbackPn) {
  if (fallbackPn) return fallbackPn;
  if (!lidOrPn) return null;
  if (!String(lidOrPn).endsWith('@lid')) return lidOrPn;
  const phone = await resolvePhone(sock, lidOrPn);
  if (phone) {
    rememberLidMapping(lidOrPn, phone);
    return phone.includes('@') ? phone : `${phone}@s.whatsapp.net`;
  }
  return lidOrPn;
}

// Helpers for .lid

function isLidJid(value) {
  try {
    const server = jidDecode(String(value || ''))?.server;
    return server === 'lid' || server === 'hosted.lid';
  } catch (_) {
    return false;
  }
}

function isPnJid(value) {
  try {
    const server = jidDecode(String(value || ''))?.server;
    return server === 's.whatsapp.net' || server === 'hosted' || server === 'c.us';
  } catch (_) {
    return false;
  }
}

function asPnJid(value) {
  const user = jidUser(value);
  return user ? `${user}@s.whatsapp.net` : null;
}

function asLidJid(value) {
  const user = jidUser(value);
  return user ? `${user}@lid` : null;
}

function botUsers(sock) {
  const users = new Set();
  for (const value of [sock?.user?.id, sock?.user?.lid, sock?.user?.phoneNumber]) {
    const user = jidUser(value);
    if (user) users.add(user);
  }
  return users;
}

function isBotJid(sock, value) {
  const user = jidUser(value);
  return !!(user && botUsers(sock).has(user));
}

function pairFromJid(value) {
  if (!value)
    return {
      lid: null,
      pn: null,
    };
  return {
    lid: isLidJid(value) ? value : null,
    pn: isPnJid(value) ? value : null,
  };
}

function collectInput(msg, args, extra, sock) {
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    null;
  const mentioned = ctx?.mentionedJid?.[0];
  if (mentioned) {
    return {
      raw: mentioned,
      lid: isLidJid(mentioned) ? mentioned : null,
      pn: isPnJid(mentioned) ? mentioned : null,
      hint: 'mention',
    };
  }
  // Only treat a real quoted message as a target — bare contextInfo.participant
  // is not a reply and can point at the bot.
  if (ctx?.quotedMessage && (ctx.participant || ctx.participantAlt)) {
    return {
      raw: ctx.participantAlt || ctx.participant,
      lid: isLidJid(ctx.participant)
        ? ctx.participant
        : isLidJid(ctx.participantAlt)
          ? ctx.participantAlt
          : null,
      pn: isPnJid(ctx.participantAlt)
        ? ctx.participantAlt
        : isPnJid(ctx.participant)
          ? ctx.participant
          : null,
      hint: 'quoted',
    };
  }
  const raw = (args || []).join(' ').trim();
  if (raw) {
    if (raw.includes('@lid') || raw.includes('@hosted.lid')) {
      return {
        raw,
        lid: raw.includes('@') ? raw : asLidJid(raw),
        pn: null,
        hint: 'arg-lid',
      };
    }
    if (raw.includes('@s.whatsapp.net') || raw.includes('@hosted')) {
      return {
        raw,
        lid: null,
        pn: raw,
        hint: 'arg-pn',
      };
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length >= 14) {
      // LID users are long opaque ids; phone numbers are typically 7–13 digits
      return {
        raw,
        lid: `${digits}@lid`,
        pn: null,
        hint: 'arg-lid',
      };
    }
    if (digits.length >= 7 && digits.length <= 15) {
      return {
        raw,
        lid: null,
        pn: `${digits}@s.whatsapp.net`,
        hint: 'arg-pn',
      };
    }
    return {
      raw,
      lid: null,
      pn: null,
      hint: 'arg-unknown',
    };
  }
  // No target. Prefer the human who typed the command — never the bot.
  // fromMe messages set extra.sender to the bot JID, which is what leaked
  // 234815… when someone typed bare `.lid` on the linked phone.
  const candidates = extra.isGroup
    ? [msg.key?.participantAlt, msg.key?.participant, extra.sender]
    : [msg.key?.remoteJidAlt, extra.from, extra.sender, msg.key?.remoteJid];
  let chosen = null;
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (String(candidate).endsWith('@g.us')) continue;
    if (isBotJid(sock, candidate)) continue;
    chosen = candidate;
    break;
  }
  if (!chosen) {
    return {
      raw: null,
      lid: null,
      pn: null,
      hint: 'need-target',
    };
  }
  const pair = pairFromJid(chosen);
  return {
    raw: chosen,
    lid: pair.lid,
    pn: pair.pn,
    hint: extra.isGroup ? 'sender' : 'chat',
  };
}

function findParticipant(meta, jid) {
  if (!meta?.participants || !jid) return null;
  const user = jidUser(jid);
  return (
    meta.participants.find((p) => {
      if (!p || typeof p === 'string') return false;
      const ids = [p.id, p.lid, p.userJid, p.phoneNumber, p.pn].filter(Boolean);
      return ids.includes(jid) || ids.some((id) => jidUser(id) === user);
    }) || null
  );
}

async function resolvePair(sock, extra, input) {
  const map = sock.signalRepository?.lidMapping;
  let lid = input.lid || null;
  let pn = input.pn && isPnJid(input.pn) ? input.pn : input.pn ? asPnJid(input.pn) : null;
  const sources = [];
  const participant = findParticipant(extra.groupMetadata, lid || pn || input.raw);
  if (participant) {
    rememberParticipantLidMapping(participant);
    if (!lid && (participant.lid || isLidJid(participant.id))) {
      lid = participant.lid || participant.id;
      sources.push('group');
    }
    if (!pn && (participant.phoneNumber || participant.pn || isPnJid(participant.id))) {
      const phone = participant.phoneNumber || participant.pn || participant.id;
      pn = phone.includes('@') ? phone : `${phone}@s.whatsapp.net`;
      sources.push('group');
    }
  }
  if (lid && !pn) {
    try {
      if (map?.getPNForLID) {
        const live = await map.getPNForLID(lid);
        if (live) {
          pn = isPnJid(live) ? live : asPnJid(live);
          sources.push('baileys');
        }
      }
    } catch (_) {}
    if (!pn) {
      const cached = getLidMappingValue(jidUser(lid), 'lidToPn');
      if (cached) {
        pn = asPnJid(cached);
        sources.push('sqlite');
      }
    }
    if (!pn) {
      const phone = await resolvePhone(sock, lid);
      if (phone) {
        pn = asPnJid(phone);
        sources.push('helper');
      }
    }
  }
  if (pn && !lid) {
    try {
      if (map?.getLIDForPN) {
        const live = await map.getLIDForPN(pn);
        if (live) {
          lid = isLidJid(live) ? live : asLidJid(live);
          sources.push('baileys');
        }
      }
    } catch (_) {}
    if (!lid) {
      try {
        if (map?.getLIDsForPNs) {
          const rows = await map.getLIDsForPNs([pn]);
          const first = Array.isArray(rows) ? rows[0] : null;
          const live = first?.lid || null;
          if (live) {
            lid = isLidJid(live) ? live : asLidJid(live);
            sources.push('baileys');
          }
        }
      } catch (_) {}
    }
    if (!lid) {
      const cached = getLidMappingValue(jidUser(pn), 'pnToLid');
      if (cached) {
        lid = asLidJid(cached);
        sources.push('sqlite');
      }
    }
  }
  if (lid && pn) rememberLidMapping(lid, pn);
  return {
    lid,
    pn,
    sources: [...new Set(sources)],
  };
}

// Helpers for .menu

// The menu keeps its original fancy appearance (styles 1-6). Every
// payload carries __keepFancy (index.js strips the flag before sending;
// sendButtons propagates it onto rebuilt content). All command replies
// are delivered exactly as produced.

const MENU_SETTINGS_FILE = path.join(__dirname, '../../data/menuSettings.json');

const menuDetectPlatform = () => {
  if (process.env.JHP_PLATFORM) return '🚴 𝗝.𝗛.𝗣';
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) return '🚉 Railway';
  if (process.env.DYNO) return '☁️ Heroku';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.REPL_ID || process.env.REPL_SLUG) return '🔵 Replit';
  if (process.env.PREFIX && process.env.PREFIX.includes('termux')) return '📱 Termux';
  if (process.env.PORTS && process.env.CYPHERX_HOST_ID) return '🌀 CypherX Platform';
  if (process.env.P_SERVER_UUID) return '🖥️ Panel';
  if (process.env.LXC) return '📦 Linux Container (LXC)';
  switch (os.platform()) {
    case 'win32':
      return '🪟 Windows';
    case 'darwin':
      return '🍎 macOS';
    case 'linux':
      return '🐧 Linux';
    default:
      return '❓ Unknown';
  }
};

function getMenuStyle() {
  // SQLite is the source of truth — .setmenu writes there via database.js.
  // The runtime store and data/menuSettings.json are legacy fallbacks kept
  // so existing deployments do not lose their style on upgrade.
  try {
    const db = require('../../database');
    const stored = db.getMenuSettings ? db.getMenuSettings() : null;
    if (stored && stored.menuStyle) return String(stored.menuStyle);
  } catch {
    /* fall through to the legacy sources below */
  }
  try {
    const runtimeSettings = require('../../utils/settings');
    const fromStore = runtimeSettings.get('menuStyle');
    if (fromStore && fromStore !== '1') return fromStore;
    if (!fs.existsSync(MENU_SETTINGS_FILE)) return fromStore || '3';
    return JSON.parse(fs.readFileSync(MENU_SETTINGS_FILE, 'utf8')).menuStyle || fromStore || '1';
  } catch {
    return '1';
  }
}

function menuFormatUptime() {
  const s = Math.floor(process.uptime());
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
}

function formatMemory(bytes) {
  if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GB';
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
  return (bytes / 1024).toFixed(0) + ' KB';
}

const progressBar = (used, total, size = 10) => {
  const percentage = Math.round((used / total) * size);
  const bar = '█'.repeat(percentage) + '░'.repeat(size - percentage);
  return `[${bar}] ${Math.round((used / total) * 100)}%`;
};

const CATEGORY_ORDER = [
  'general',
  'ai',
  'admin',
  'owner',
  'media',
  'sports',
  'fun',
  'utility',
  'anime',
  'textmaker',
];

const CATEGORY_LABELS = {
  general: 'GEN-CMD',
  ai: 'AI-CMD',
  admin: 'ADM-CMD',
  owner: 'OWN-CMD',
  media: 'MEDIA-CMD',
  sports: 'SPORT-CMD',
  fun: 'FUN-CMD',
  utility: 'UTIL-CMD',
  anime: 'ANIME-CMD',
  textmaker: 'MAKER-CMD',
};

function buildMenuText(categories, extra, totalCount, speed) {
  const prefix = database.getBotSetting('prefix');
  const bot = database.getBotSetting('botName') || 'JuneX-Ultra';
  const ownerName =
    (Array.isArray(database.getOwnerNames())
      ? database.getOwnerNames()[0]
      : database.getOwnerNames()) || 'Bot Owner';
  const hostName = menuDetectPlatform();
  const uptimeFormatted = menuFormatUptime();
  const { getModeLabel } = require('../../utils/botMode');
  const currentMode = getModeLabel();
  const totalMemory = os.totalmem();
  const botUsedMemory = process.memoryUsage().rss;
  const systemUsedMemory = totalMemory - os.freemem();
  const readmore = String.fromCharCode(8206).repeat(4001);
  const ping = Number.isInteger(speed) ? `${speed}` : speed.toFixed(2);
  // Header display toggles, set with:
  //   .setmenu <memory|uptime|plugins|progress> <on|off>
  // Stored in SQLite by database.js. If the lookup fails for any reason we
  // fall back to showing everything, which is the previous behaviour.
  let show = {
    showUptime: true,
    showMemory: true,
    showProgressBar: true,
    showPluginCount: true,
  };
  try {
    const db = require('../../database');
    if (db.getMenuSettings)
      show = {
        ...show,
        ...db.getMenuSettings(),
      };
  } catch {
    /* keep defaults */
  }
  let menu = `┏━━❐◈  ${bot} ◈\n`;
  menu += `┃ *ᴘʀᴇꜰɪx:* [ ${prefix} ]\n`;
  menu += `┃ *ᴏᴡɴᴇʀ:* ${ownerName}\n`;
  menu += `┃ *ᴍᴏᴅᴇ:* ${currentMode}\n`;
  menu += `┃ *ᴘʟᴀᴛꜰᴏʀᴍ:* ${hostName}\n`;
  menu += `┃ *ꜱᴘᴇᴇᴅ:* ${ping} ms\n`;
  if (show.showUptime) menu += `┃ *ᴜᴘᴛɪᴍᴇ:* ${uptimeFormatted}\n`;
  menu += `┃ *Vᴇʀꜱɪᴏɴ:* v${database.VERSION}\n`;
  if (show.showMemory)
    menu += `┃ *ᴜꜱᴀɢᴇ:* ${formatMemory(botUsedMemory)} of ${formatMemory(totalMemory)}\n`;
  if (show.showProgressBar) menu += `┃ *ʀᴀᴍ:* ${progressBar(systemUsedMemory, totalMemory)}\n`;
  if (show.showPluginCount) menu += `┃ *Cᴏᴍᴍᴀɴᴅꜱ:* ${totalCount}\n`;
  menu += `┗❐\n${readmore}\n`;
  const allCategoryKeys = Object.keys(categories).filter((k) => categories[k]?.length > 0);
  const ordered = [
    ...CATEGORY_ORDER.filter((k) => allCategoryKeys.includes(k)),
    ...allCategoryKeys.filter((k) => !CATEGORY_ORDER.includes(k)).sort(),
  ];
  let sectionIndex = 0;
  for (const key of ordered) {
    const cmds = categories[key];
    if (!cmds || cmds.length === 0) continue;
    const label = CATEGORY_LABELS[key] || `${key.toUpperCase()}-CMD`;
    menu += `┏━━❐◈  \`${label}\` ◈\n`;
    for (const cmd of cmds) {
      menu += `┃◈${cmd.name}\n`;
    }
    menu += `┗❐\n`;
    sectionIndex++;
    if (sectionIndex % 3 === 0) {
      menu += `${readmore}\n`;
    } else {
      menu += `\n`;
    }
  }
  return menu;
}

function getThumbnail() {
  // 1) Custom image stored in SQLite via .setmenuimage (source of truth)
  try {
    const db = require('../../database');
    const menuImage = db.getMenuImageSettings ? db.getMenuImageSettings() : null;
    if (menuImage && menuImage.custom && menuImage.imageData) {
      let b64 = String(menuImage.imageData).trim();
      if (b64.startsWith('data:')) b64 = b64.slice(b64.indexOf(',') + 1);
      const buf = Buffer.from(b64, 'base64');
      if (buf && buf.length) return buf;
    }
  } catch (_) {
    /* fall through to defaults */
  }
  // 2) Legacy file-based custom image
  const customPath = path.join(__dirname, '../../data/custom_menu.jpg');
  if (fs.existsSync(customPath)) {
    try {
      return fs.readFileSync(customPath);
    } catch {}
  }
  // 3) Bundled default images
  const defaults = [
    path.join(__dirname, '../../utils/media/menu1.jpg'),
    path.join(__dirname, '../../utils/media/menu2.jpg'),
    path.join(__dirname, '../../utils/media/bot_image.jpg'),
  ];
  const available = defaults.filter((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
  if (!available.length) return null;
  const picked = available[Math.floor(Math.random() * available.length)];
  try {
    return fs.readFileSync(picked);
  } catch {
    return null;
  }
}

// Helpers for .pair

const pairSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Helpers for .ps

const API_ENDPOINT = 'https://apis.xcasper.space/api/search/playstore';

const playstoreMaxQueryLength = 100;

const MAX_FIELD_LENGTH = 180;

function cleanText(value, maxLength = MAX_FIELD_LENGTH) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[*_~`]/g, '')
    .trim()
    .slice(0, maxLength);
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

// Helpers for .poll

// Poll — native WhatsApp poll via sock.sendMessage({ poll })

const MAX_OPTIONS = 12;

const MAX_QUESTION = 255;

const MAX_OPTION = 100;

function parsePollInput(args) {
  const raw = (args || []).join(' ').trim();
  if (!raw)
    return {
      error: 'usage',
    };
  const tokens = raw.split(/\s+/);
  let selectableCount = 1;
  let body = raw;
  const flag = (tokens[0] || '').toLowerCase();
  if (['multi', 'multiple', 'm', '--multi'].includes(flag)) {
    selectableCount = 0;
    // filled after options are known
    body = tokens.slice(1).join(' ').trim();
  }
  if (!body)
    return {
      error: 'usage',
    };
  const parts = body
    .split(/\s*[|\/]\s*/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (parts.length < 3) {
    return {
      error: 'need-options',
    };
  }
  const question = parts[0].slice(0, MAX_QUESTION);
  const seen = new Set();
  const values = [];
  for (const opt of parts.slice(1)) {
    const value = opt.slice(0, MAX_OPTION);
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    values.push(value);
    if (values.length >= MAX_OPTIONS) break;
  }
  if (values.length < 2)
    return {
      error: 'need-options',
    };
  if (selectableCount === 0) selectableCount = values.length;
  return {
    question,
    values,
    selectableCount,
  };
}

// Helpers for .rpr

const REASONS = {
  spam: 3,
  scam: 6,
  fraud: 6,
  offensive: 4,
  insult: 4,
  otp: 5,
  nointerest: 1,
  nosignup: 2,
};

const FALLBACK_HINT =
  'Update the WhatsApp library to junexbaileys 1.4.x — reporting needs `sock.reportSpam`.';

// Helpers for .rs

const STATUS_JID = 'status@broadcast';

// ─── Detect if the replied message is a status
function isStatusReply(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  return ctx && ctx.remoteJid === STATUS_JID;
}

// ─── Build statusJidList: owner + known contacts from bot store
function getStatusJidList(sock) {
  const jids = new Set();
  // Always include owner numbers
  const owners = [].concat(database.getOwners() || []);
  for (const num of owners) {
    const clean = String(num).replace(/\D/g, '');
    if (clean) jids.add(`${clean}@s.whatsapp.net`);
  }
  // Also add any individual contacts from the bot's message store
  try {
    const messages = sock.botStore?.messages;
    if (messages instanceof Map) {
      for (const jid of messages.keys()) {
        if (jid && jid.endsWith('@s.whatsapp.net')) jids.add(jid);
      }
    }
  } catch (_) {}
  return [...jids];
}

// ─── Download status media from the quoted message
async function downloadStatusMedia(quotedMsg) {
  const content = quotedMsg;
  const mediaMap = {
    imageMessage: {
      type: 'image',
      ext: '.jpg',
    },
    videoMessage: {
      type: 'video',
      ext: '.mp4',
    },
    audioMessage: {
      type: 'audio',
      ext: '.mp3',
    },
    stickerMessage: {
      type: 'sticker',
      ext: '.webp',
    },
    documentMessage: {
      type: 'document',
      ext: '.bin',
    },
  };
  for (const [key, { type, ext }] of Object.entries(mediaMap)) {
    if (!content[key]) continue;
    try {
      const stream = await downloadContentFromMessage(content[key], type);
      return {
        buffer: await streamToBuffer(stream),
        type,
        ext,
        mime: content[key].mimetype || '',
        caption: content[key].caption || '',
      };
    } catch (_) {}
  }
  // Text-only status
  const text =
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.ephemeralMessage?.message?.conversation ||
    '';
  if (text)
    return {
      type: 'text',
      text,
    };
  return null;
}

// Helpers for .sep

const setprofileToJid = toJid;

// Helpers for .ts

const rawMessage = {
  pollResultSnapshotMessage: {
    name: '🖥️ *SERVER DISK INFO*\n• *Status:* `Online`\n• *Platform:* `LINUX x64`\n\n• *Uptime:* 00:08:20\n• *Disk:* `15.8 GB / 54.9 GB`\n• *Usage:* `28.7%`\n• *Node:* `v21.7.3`',
    pollVotes: [
      {
        optionName: 'ROOT  ·  12.4 GB Free',
        optionVoteCount: 62,
      },
      {
        optionName: 'HOME  ·  3.4 GB Free',
        optionVoteCount: 28,
      },
      {
        optionName: 'DISK  ·  15.8 GB / 54.9 GB',
        optionVoteCount: 29,
      },
      {
        optionName: 'HEAP  ·  829.4 MB / 871.3 MB',
        optionVoteCount: 95,
      },
    ],
    pollType: 0,
    contextInfo: {
      stanzaId: 'KEITH_MD_DISK_CHECK',
      participant: '0@s.whatsapp.net',
      quotedMessage: {
        extendedTextMessage: {
          text: '⚡ Keith MD • Server Disk Monitor',
        },
      },
    },
  },
};

const additionalNodes = [];

function cloneBufferSafe(val, seen = new WeakMap()) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (val instanceof Uint8Array) return Buffer.from(val.buffer, val.byteOffset, val.byteLength);
  if (seen.has(val)) return seen.get(val);
  if (Array.isArray(val)) {
    const arr = [];
    seen.set(val, arr);
    for (const item of val) arr.push(cloneBufferSafe(item, seen));
    return arr;
  }
  const out = {};
  seen.set(val, out);
  for (const k of Object.keys(val)) {
    out[k] = cloneBufferSafe(val[k], seen);
  }
  return out;
}

// Helpers for .sta, .sat, .stov

const soundStickerConversionsRun = promisify(execFile);

function unwrap(message) {
  let current = message;
  for (let i = 0; i < 6 && current; i++) {
    const normalized = normalizeMessageContent(current) || current;
    if (normalized.stickerMessage || normalized.audioMessage || normalized.imageMessage)
      return normalized;
    current =
      normalized.ephemeralMessage?.message ||
      normalized.viewOnceMessage?.message ||
      normalized.viewOnceMessageV2?.message ||
      normalized.documentWithCaptionMessage?.message;
  }
  return current || {};
}

function soundStickerConversionsResolveQuoted(sock, msg, extra) {
  const commandContent = normalizeMessageContent(msg.message) || msg.message || {};
  const context =
    commandContent.extendedTextMessage?.contextInfo ||
    commandContent.imageMessage?.contextInfo ||
    commandContent.videoMessage?.contextInfo ||
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo;
  const direct = unwrap(msg.message);
  if (direct.stickerMessage)
    return {
      sticker: direct.stickerMessage,
      target: msg,
      context: null,
    };
  let quoted = context?.quotedMessage ? unwrap(context.quotedMessage) : null;
  let target = context?.quotedMessage
    ? {
        key: {
          remoteJid: context.remoteJid || extra.from || msg.key.remoteJid,
          id: context.stanzaId,
          participant: context.participant,
          remoteJidAlt: context.remoteJidAlt || msg.key.remoteJidAlt,
          fromMe: false,
        },
        message: context.quotedMessage,
      }
    : null;
  // WhatsApp quote previews can omit the nested sound payload. WDP's message
  // store retains the original decoded message while it is in the cache.
  if (context?.stanzaId && typeof sock.botStore?.getMessageForKey === 'function') {
    try {
      const peerJids = [
        ...new Set(
          [
            context.remoteJid,
            context.remoteJidAlt,
            msg.key?.remoteJid,
            msg.key?.remoteJidAlt,
            extra.from,
          ].filter((jid) => typeof jid === 'string' && jid),
        ),
      ];
      let bestOriginal = null;
      for (const remoteJid of peerJids) {
        const alternatives = peerJids.filter((jid) => jid !== remoteJid);
        for (const remoteJidAlt of [...alternatives, undefined]) {
          const original = sock.botStore.getMessageForKey({
            remoteJid,
            ...(remoteJidAlt
              ? {
                  remoteJidAlt,
                }
              : {}),
            id: context.stanzaId,
          });
          const originalContent = unwrap(original?.message);
          if (!originalContent.stickerMessage) continue;
          bestOriginal = {
            original,
            originalContent,
          };
          if (originalContent.stickerMessage.audioMessage) break;
        }
        if (bestOriginal?.originalContent?.stickerMessage?.audioMessage) break;
      }
      if (bestOriginal) {
        quoted = {
          ...quoted,
          ...bestOriginal.originalContent,
        };
        target = bestOriginal.original;
      }
    } catch (_) {}
  }
  return quoted?.stickerMessage
    ? {
        sticker: quoted.stickerMessage,
        target,
        context,
      }
    : null;
}

async function bufferFromStream(message) {
  const stream = await downloadContentFromMessage(message, 'audio');
  const result = await streamToBuffer(stream);
  if (!result.length) throw new Error('The sound sticker audio downloaded as an empty file.');
  return result;
}

async function downloadSticker(sock, target) {
  const data = await downloadMediaMessage(
    target,
    'buffer',
    {},
    {
      logger: sock.logger || undefined,
      reuploadRequest: sock.updateMediaMessage,
    },
  );
  if (!Buffer.isBuffer(data) || !data.length)
    throw new Error('Could not download the sticker visual.');
  return data;
}

function audioExtension(mime) {
  const lower = String(mime || '').toLowerCase();
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg')) return 'ogg';
  return 'bin';
}

async function ffmpeg(inputPath, outputPath, args, timeout = 120000) {
  try {
    await soundStickerConversionsRun(
      ffmpegPath(),
      ['-hide_banner', '-loglevel', 'error', '-y', ...args, outputPath],
      {
        timeout,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      },
    );
  } catch (error) {
    const details = String(error?.stderr || error?.message || 'FFmpeg failed')
      .trim()
      .split(/\r?\n/, 1)[0];
    throw new Error(details.slice(0, 220));
  }
  const result = await fsPromises.readFile(outputPath);
  if (!result.length) throw new Error('FFmpeg produced an empty file.');
  return result;
}

async function prepareInputs(sock, msg, extra, needAudio, needVisual = true) {
  const resolved = soundStickerConversionsResolveQuoted(sock, msg, extra);
  if (!resolved) return null;
  const visual = needVisual ? await downloadSticker(sock, resolved.target) : null;
  let audioBuffer = null;
  const audioMessage = resolved.sticker.audioMessage;
  if (needAudio) {
    if (!audioMessage)
      throw new Error(
        'This sticker has no accessible embedded sound. Reply to a sound sticker (not a regular sticker).',
      );
    audioBuffer = await bufferFromStream(audioMessage);
  }
  return {
    ...resolved,
    visual,
    audioBuffer,
    audioMessage,
  };
}

async function convertToMp3(sock, msg, args, extra) {
  const prepared = await prepareInputs(sock, msg, extra, true, false);
  if (!prepared) return extra.reply('Reply to a WhatsApp sound sticker with .sta or .saudiotomp3.');
  const inputExt = audioExtension(prepared.audioMessage.mimetype);
  const inputPath = createTempFilePath('soundsticker-audio', inputExt);
  const outputPath = createTempFilePath('soundsticker-audio', 'mp3');
  try {
    await fsPromises.writeFile(inputPath, prepared.audioBuffer);
    const output = await ffmpeg(inputPath, outputPath, [
      '-i',
      inputPath,
      '-map',
      '0:a:0',
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
    ]);
    await sock.sendMessage(
      extra.from || msg.key.remoteJid,
      {
        audio: output,
        mimetype: 'audio/mpeg',
        fileName: 'sound-sticker.mp3',
        ptt: false,
      },
      {
        quoted: msg,
      },
    );
  } finally {
    deleteTempFile(inputPath);
    deleteTempFile(outputPath);
  }
}

async function convertVisual(sock, msg, args, extra) {
  const prepared = await prepareInputs(sock, msg, extra, false);
  if (!prepared) return extra.reply('Reply to a sticker with .saudiotovisual.');
  const jid = extra.from || msg.key.remoteJid;
  if (prepared.audioMessage) {
    const audioBuffer = await bufferFromStream(prepared.audioMessage);
    const output = await webpWithAudio2mp4(prepared.visual, audioBuffer, {
      audioExt: audioExtension(prepared.audioMessage.mimetype),
      seconds: prepared.audioMessage.seconds,
    });
    await sock.sendMessage(
      jid,
      {
        video: output,
        mimetype: 'video/mp4',
        fileName: 'sound-sticker.mp4',
        gifPlayback: false,
      },
      {
        quoted: msg,
      },
    );
    return;
  }
  console.warn(
    '[saudiotovisual] no embedded audioMessage found on the quoted sticker; converting visual only',
  );
  const animated =
    prepared.sticker.isAnimated === true ||
    prepared.sticker.isVideo === true ||
    prepared.visual.includes(Buffer.from('ANMF'));
  if (animated) {
    const output = await webp2mp4(prepared.visual);
    await sock.sendMessage(
      jid,
      {
        video: output,
        mimetype: 'video/mp4',
        fileName: 'sticker.mp4',
      },
      {
        quoted: msg,
      },
    );
  } else {
    const output = await webp2png(prepared.visual);
    await sock.sendMessage(
      jid,
      {
        image: output,
        mimetype: 'image/png',
      },
      {
        quoted: msg,
      },
    );
  }
}

async function convertToMp4(sock, msg, args, extra) {
  const prepared = await prepareInputs(sock, msg, extra, true);
  if (!prepared) return extra.reply('Reply to a WhatsApp sound sticker with .saudiotomp4.');
  const output = await webpWithAudio2mp4(prepared.visual, prepared.audioBuffer, {
    audioExt: audioExtension(prepared.audioMessage.mimetype),
    seconds: prepared.audioMessage.seconds,
  });
  await sock.sendMessage(
    extra.from || msg.key.remoteJid,
    {
      video: output,
      mimetype: 'video/mp4',
      fileName: 'sound-sticker.mp4',
      gifPlayback: false,
    },
    {
      quoted: msg,
    },
  );
}

function createSoundStickerExecute(name, execute) {
  return async (...args) => {
    try {
      return await execute(...args);
    } catch (error) {
      const [, msg, , extra] = args;
      console.error(`[${name}]`, error?.message || error);
      try {
        await extra?.react?.('❌');
      } catch (_) {}
      return extra?.reply?.(
        `Could not convert this sound sticker: ${error?.message || 'unknown error'}`,
      );
    }
  };
}

// Helpers for .s

const soundSticker = stickeraudioHelpers;

const stickerRun = promisify(execFile);

const stickerMaxInputBytes = 50 * 1024 * 1024;

const stickerMaxStickerBytes = 1024 * 1024;

const MAX_ANIMATION_SECONDS = 3;

const stickerSCALE =
  'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1';

const MEDIA_FIELDS = [
  'stickerMessage',
  'imageMessage',
  'videoMessage',
  'gifMessage',
  'audioMessage',
  'documentMessage',
];

function stickerUnwrapMessage(message) {
  let current = message || {};
  for (let i = 0; i < 8; i += 1) {
    const normalized = normalizeMessageContent(current) || current;
    if (MEDIA_FIELDS.some((field) => normalized[field])) return normalized;
    const nested =
      normalized.ephemeralMessage?.message ||
      normalized.viewOnceMessage?.message ||
      normalized.viewOnceMessageV2?.message ||
      normalized.viewOnceMessageV2Extension?.message ||
      normalized.documentWithCaptionMessage?.message;
    if (!nested || nested === current) return normalized;
    current = nested;
  }
  return normalizeMessageContent(current) || current;
}

function stickerResolveMedia(content) {
  const normalized = stickerUnwrapMessage(content);
  for (const type of MEDIA_FIELDS) {
    const media = normalized[type];
    if (!media) continue;
    if (type !== 'documentMessage')
      return {
        type,
        media,
      };
    const mime = String(media.mimetype || '').toLowerCase();
    if (mime.startsWith('image/'))
      return {
        type: mime.includes('gif') ? 'gifMessage' : 'imageMessage',
        media,
      };
    if (mime.startsWith('video/'))
      return {
        type: 'videoMessage',
        media,
      };
    if (mime.startsWith('audio/'))
      return {
        type: 'audioMessage',
        media,
      };
  }
  return null;
}

function findQuotedContext(message) {
  let current = message?.message || {};
  for (let i = 0; i < 8 && current; i += 1) {
    const normalized = normalizeMessageContent(current) || current;
    for (const value of Object.values(normalized)) {
      if (value?.contextInfo?.quotedMessage) return value.contextInfo;
    }
    current =
      normalized.ephemeralMessage?.message ||
      normalized.viewOnceMessage?.message ||
      normalized.viewOnceMessageV2?.message ||
      normalized.viewOnceMessageV2Extension?.message ||
      normalized.documentWithCaptionMessage?.message;
  }
  return null;
}

function resolveTarget(msg, extra) {
  const direct = stickerResolveMedia(msg.message);
  if (direct)
    return {
      ...direct,
      target: msg,
    };
  const context = findQuotedContext(msg);
  if (!context?.quotedMessage) return null;
  const quoted = stickerResolveMedia(context.quotedMessage);
  if (!quoted) return null;
  const target = {
    key: {
      remoteJid: context.remoteJid || extra.from || msg.key.remoteJid,
      id: context.stanzaId,
      participant: context.participant,
      remoteJidAlt: context.remoteJidAlt || msg.key.remoteJidAlt,
      fromMe: false,
    },
    message: context.quotedMessage,
  };
  return {
    ...quoted,
    target,
  };
}

async function stickerDownloadMedia(sock, target) {
  const buffer = await downloadMediaMessage(
    target,
    'buffer',
    {},
    {
      logger: sock.logger || undefined,
      reuploadRequest: sock.updateMediaMessage,
    },
  );
  if (!Buffer.isBuffer(buffer) || buffer.length === 0)
    throw new Error('WhatsApp returned empty media. Try forwarding or re-sending it.');
  if (buffer.length > stickerMaxInputBytes)
    throw new Error('Media is larger than the 50 MB limit.');
  return buffer;
}

async function stickerTranscode(input, inputExtension, args, prefix) {
  const inputPath = createTempFilePath(prefix, inputExtension);
  const outputPath = createTempFilePath(prefix, 'webp');
  try {
    await fsPromises.writeFile(inputPath, input);
    try {
      await stickerRun(
        ffmpegPath(),
        ['-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath, ...args, outputPath],
        {
          timeout: 120000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        },
      );
    } catch (error) {
      const details = String(error?.stderr || error?.message || 'FFmpeg failed')
        .trim()
        .split(/\r?\n/, 1)[0];
      throw new Error(details.slice(0, 220));
    }
    const output = await fsPromises.readFile(outputPath);
    if (!output.length) throw new Error('FFmpeg produced an empty sticker.');
    return output;
  } finally {
    deleteTempFile(inputPath);
    deleteTempFile(outputPath);
  }
}

async function stickerImageToWebp(input, extension = 'img') {
  for (const quality of [80, 60, 40]) {
    const output = await stickerTranscode(
      input,
      extension,
      [
        '-map',
        '0:v:0',
        '-frames:v',
        '1',
        '-vf',
        stickerSCALE,
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-q:v',
        String(quality),
        '-compression_level',
        '6',
        '-an',
      ],
      'sticker-image',
    );
    if (output.length <= stickerMaxStickerBytes) return output;
  }
  throw new Error('The image is too detailed for a WhatsApp sticker. Try a smaller image.');
}

async function animationToWebp(input, extension = 'mp4', isGif = false) {
  let last;
  for (const [fps, quality] of [
    [12, 50],
    [10, 40],
    [8, 30],
    [6, 20],
  ]) {
    const inputPath = createTempFilePath('sticker-animation', extension);
    const outputPath = createTempFilePath('sticker-animation', 'webp');
    try {
      await fsPromises.writeFile(inputPath, input);
      const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        ...(isGif ? ['-stream_loop', '-1'] : []),
        '-i',
        inputPath,
        '-t',
        String(MAX_ANIMATION_SECONDS),
        '-map',
        '0:v:0',
        '-vf',
        `fps=${fps},${stickerSCALE}`,
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-q:v',
        String(quality),
        '-compression_level',
        '6',
        '-loop',
        '0',
        '-an',
        '-vsync',
        '0',
        outputPath,
      ];
      try {
        await stickerRun(ffmpegPath(), args, {
          timeout: 120000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        });
      } catch (error) {
        const details = String(error?.stderr || error?.message || 'FFmpeg failed')
          .trim()
          .split(/\r?\n/, 1)[0];
        throw new Error(details.slice(0, 220));
      }
      last = await fsPromises.readFile(outputPath);
      if (!last.length) throw new Error('FFmpeg produced an empty animated sticker.');
      if (last.length <= stickerMaxStickerBytes) return last;
    } finally {
      deleteTempFile(inputPath);
      deleteTempFile(outputPath);
    }
  }
  throw new Error(
    last?.length
      ? 'This animation is too large. Try a shorter or simpler GIF/video.'
      : 'Could not convert this GIF/video to a sticker.',
  );
}

async function makeAudioVisual(input, mime) {
  const subtype =
    String(mime || '')
      .toLowerCase()
      .split('/')[1]
      ?.split(';')[0] || '';
  const extensions = {
    '3gpp': '3gp',
    'x-m4a': 'm4a',
    mpeg: 'mp3',
    ogg: 'ogg',
    webm: 'webm',
    wav: 'wav',
    mp4: 'm4a',
  };
  const extension = extensions[subtype] || subtype || 'bin';
  const inputPath = createTempFilePath('sticker-audio-visual', extension);
  const outputPath = createTempFilePath('sticker-audio-visual', 'webp');
  try {
    await fsPromises.writeFile(inputPath, input);
    try {
      await stickerRun(
        ffmpegPath(),
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-f',
          'lavfi',
          '-i',
          'color=c=#17243a:s=512x512:d=1',
          '-i',
          inputPath,
          '-filter_complex',
          '[1:a]aformat=channel_layouts=mono,showwavespic=s=400x150:colors=0x55d6be:scale=sqrt[wave];[0:v][wave]overlay=(W-w)/2:(H-h)/2,format=rgba[visual]',
          '-map',
          '[visual]',
          '-frames:v',
          '1',
          '-c:v',
          'libwebp',
          '-lossless',
          '0',
          '-q:v',
          '80',
          '-an',
          outputPath,
        ],
        {
          timeout: 120000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        },
      );
    } catch (error) {
      const details = String(error?.stderr || error?.message || 'FFmpeg failed')
        .trim()
        .split(/\r?\n/, 1)[0];
      throw new Error(`Could not create the audio sticker artwork: ${details.slice(0, 180)}`);
    }
    const output = await fsPromises.readFile(outputPath);
    if (!output.length) throw new Error('Could not create the audio sticker artwork.');
    return output;
  } finally {
    deleteTempFile(inputPath);
    deleteTempFile(outputPath);
  }
}

async function addStickerMetadata(buffer) {
  const image = new (getWebp().Image)();
  await image.load(buffer);
  const metadata = {
    'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
    'sticker-pack-name': database.getBotSetting('packname') || 'June X',
    'sticker-pack-publisher': database.getBotSetting('author') || '',
    emojis: ['🙂'],
  };
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const body = Buffer.from(JSON.stringify(metadata), 'utf8');
  const exif = Buffer.concat([header, body]);
  exif.writeUIntLE(body.length, 14, 4);
  image.exif = exif;
  return image.save(null);
}

function extensionFor(type, media) {
  if (type === 'videoMessage') return 'mp4';
  if (type === 'gifMessage') return 'gif';
  if (type === 'stickerMessage') return 'webp';
  const subtype =
    String(media.mimetype || '')
      .toLowerCase()
      .split('/')[1]
      ?.split(';')[0] || '';
  const map = {
    jpeg: 'jpg',
    '3gpp': '3gp',
    'x-m4a': 'm4a',
    mpeg: 'mp3',
    ogg: 'ogg',
    webm: 'webm',
    wav: 'wav',
    png: 'png',
    gif: 'gif',
    mp4: 'm4a',
  };
  return map[subtype] || (type === 'audioMessage' ? 'bin' : 'jpg');
}

function isAnimated(type, media) {
  const mime = String(media.mimetype || '').toLowerCase();
  const filename = String(media.fileName || media.filename || '').toLowerCase();
  return (
    type === 'videoMessage' ||
    type === 'gifMessage' ||
    media.gifPlayback === true ||
    mime === 'image/gif' ||
    /\.gif(?:$|[?#])/.test(filename) ||
    (type === 'stickerMessage' && media.isAnimated === true)
  );
}

// Helpers for .take

// ffmpeg binary is resolved lazily via ffmpegPath() on first media use.

// Resolved per use, not at module load. loadCommands() requires this file
// before SQLite is open, so a module-scope const would freeze the value and
// .setpack author would never take effect until a restart.
const stickerAuthor = () =>
  database.getBotSetting('stickerAuthor') ||
  database.getBotSetting('author') ||
  database.getBotSetting('botName') ||
  'JuneX';

function takeUnwrapMessage(message) {
  let current = message;
  for (let i = 0; i < 6 && current; i++) {
    const normalized = normalizeMessageContent(current) || current;
    if (normalized.stickerMessage || normalized.imageMessage || normalized.videoMessage)
      return normalized;
    current =
      normalized.ephemeralMessage?.message ||
      normalized.viewOnceMessage?.message ||
      normalized.viewOnceMessageV2?.message ||
      normalized.documentWithCaptionMessage?.message;
  }
  return current || {};
}

async function downloadStickerAudio(audioMessage, targetMessage, sock) {
  const readAudio = async () => {
    const stream = await downloadContentFromMessage(audioMessage, 'audio');
    const audio = await streamToBuffer(stream);
    if (!audio.length) throw new Error('The sound-sticker audio downloaded as an empty file.');
    return audio;
  };
  try {
    return await readAudio();
  } catch (firstError) {
    if (!targetMessage?.key || typeof sock.updateMediaMessage !== 'function') throw firstError;
    try {
      await sock.updateMediaMessage({
        key: targetMessage.key,
        message: {
          audioMessage,
        },
      });
      return await readAudio();
    } catch (retryError) {
      throw new Error(
        `Could not download sound-sticker audio after refreshing media: ${retryError.message}`,
      );
    }
  }
}

async function injectExif(webpBuffer, packname, author) {
  const img = new (getWebp().Image)();
  await img.load(webpBuffer);
  const json = {
    'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
    'sticker-pack-name': packname,
    'sticker-pack-publisher': author,
    emojis: ['🤖'],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  img.exif = exif;
  return img.save(null);
}

function toWebpViaFfmpeg(inputPath, isVideo, fps = 10) {
  const outPath = path.join(os.tmpdir(), `take_${Date.now()}.webp`);
  const filter = isVideo
    ? `scale=512:512:force_original_aspect_ratio=decrease,fps=${fps},pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0`
    : `scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0`;
  const durationFlag = isVideo ? '-t 6' : '';
  const loopFlag = isVideo ? '-loop 0' : '';
  execSync(
    `"${ffmpegPath()}" -y -i "${inputPath}" ${durationFlag} -vf "${filter}" ` +
      `-an ${loopFlag} -vcodec libwebp -preset default -qscale 60 "${outPath}"`,
    {
      timeout: 30000,
      stdio: 'pipe',
    },
  );
  const buf = fs.readFileSync(outPath);
  try {
    fs.unlinkSync(outPath);
  } catch {}
  return buf;
}

// Helpers for .tel

// Keep bulk-pack progress out of the hosting console by default.
// Set TELEPACK_DEBUG=1 to restore detailed progress and warning logs.
const TELEPACK_DEBUG = /^(1|true|yes|on)$/i.test(String(process.env.TELEPACK_DEBUG || ''));

const telepackLog = (...args) => {
  if (TELEPACK_DEBUG) console.log(...args);
};

const telepackWarn = (...args) => {
  if (TELEPACK_DEBUG) console.warn(...args);
};

/** Google's img2webp from webp-converter (img2webp-bin is unpublished on npm) */
function getImg2WebpBin() {
  // webp-converter blocks require(.../package.json) via exports — resolve main then walk up
  const main = require.resolve('webp-converter');
  const root = path.join(path.dirname(main), '..');
  let bin;
  if (process.platform === 'win32') {
    bin = path.join(root, 'bin', 'libwebp_win64', 'bin', 'img2webp.exe');
  } else if (process.platform === 'darwin') {
    const arch = process.arch === 'arm64' ? 'libwebp_osx_arm64' : 'libwebp_osx';
    bin = path.join(root, 'bin', arch, 'bin', 'img2webp');
  } else {
    bin = path.join(root, 'bin', 'libwebp_linux', 'bin', 'img2webp');
  }
  if (process.platform !== 'win32' && fs.existsSync(bin)) {
    try {
      fs.chmodSync(bin, 0o755);
    } catch {
      // ignore
    }
  }
  return bin;
}

const WA_MAX_PER_PACK = 60;

const LOW_RESOURCE_MODE = (() => {
  const explicit = String(process.env.LOW_RESOURCE_MODE || '').trim();
  if (/^(1|true|yes|on)$/i.test(explicit)) return true;
  if (/^(0|false|no|off)$/i.test(explicit)) return false;
  // 512MB hosts get the safe concurrency defaults unless opted out.
  // P_SERVER_UUID is a Pterodactyl panel, where the bot commonly runs in a
  // small container and Procfile/render.yaml start flags are ignored.
  return Boolean(process.env.DYNO || process.env.RENDER || process.env.RENDER_SERVICE_ID || process.env.P_SERVER_UUID);
})();

const DL_CONCURRENCY = LOW_RESOURCE_MODE ? 2 : 12;

const CONVERT_CONCURRENCY = LOW_RESOURCE_MODE ? 1 : 2;

const DOWNLOAD_BATCH_SIZE = LOW_RESOURCE_MODE ? 2 : 12;

const ANIMATED_FPS = LOW_RESOURCE_MODE ? 10 : 15;

/** WA silently blanks animated stickers over ~500KB */
const MAX_ANIMATED_WEBP_BYTES = 500 * 1024;

const CACHE_DIR = path.join(__dirname, '..', '..', 'cache', 'telepack');

fs.mkdirSync(CACHE_DIR, {
  recursive: true,
});

function cachePath(fileUniqueId) {
  const safe = String(fileUniqueId || '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 120);
  if (!safe) return null;
  return path.join(CACHE_DIR, `${safe}.webp`);
}

// Wipe stale cache on every boot — cache only persists within a single bot run
try {
  const existing = fs.readdirSync(CACHE_DIR);
  for (const f of existing) fs.unlinkSync(path.join(CACHE_DIR, f));
  if (existing.length)
    telepackLog(`[telepack] cache cleared on startup (${existing.length} file(s))`);
} catch (e) {
  telepackWarn('[telepack] cache startup clear failed:', e.message);
}

/** Helpers live in stickerpack.js so this file stays the command. */
function packLib() {
  return stickerpackHelpers;
}

const tgApi = (token, method, params) =>
  axios.get(`https://api.telegram.org/bot${token}/${method}`, {
    params,
    timeout: 30000,
  });

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Progress reactor — skips duplicate emojis and never throws.
 * WhatsApp replaces the bot's previous reaction, so each call updates the status.
 */
function makeReactor(extra) {
  let last = null;
  return async (emoji) => {
    if (emoji === last) return;
    last = emoji;
    try {
      await extra.react(emoji);
    } catch {
      // reactions are cosmetic — never break the command
    }
  };
}

function extStats(items) {
  const counts = {};
  for (const it of items) {
    const e = (it.ext || '?').toLowerCase();
    counts[e] = (counts[e] || 0) + 1;
  }
  return counts;
}

function logConvertFail(item, err) {
  const msg = String(err?.message || err || 'unknown');
  const busy = /Resource temporarily unavailable|EAGAIN|ENOMEM|Cannot allocate|too many open/i.test(
    msg,
  );
  telepackWarn(
    `[telepack] FAIL #${(item.i ?? 0) + 1}` +
      ` ext=${item.ext || '?'}` +
      ` size=${item.buffer?.length ?? 0}` +
      ` animated=${!!item.isAnimated}` +
      ` lottie=${!!item.isLottie}` +
      ` busy=${busy}` +
      ` | ${msg.slice(0, 280)}`,
  );
}

/** Prefer the useful tail of ffmpeg stderr (banner is at the start). */
function ffmpegErrMessage(stderrBuf, code) {
  const full = Buffer.concat(stderrBuf).toString('utf8').replace(/\r/g, '');
  const lines = full
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const useful = lines.filter(
    (l) =>
      /error|invalid|failed|unknown|not found|does not|cannot|unsupported|no such|unavailable/i.test(
        l,
      ) && !/^ffmpeg version/i.test(l),
  );
  const pick = useful.length
    ? useful.slice(-4).join(' | ')
    : lines.slice(-6).join(' | ') || `exit ${code}`;
  return pick.slice(-400);
}

/** Limit parallel ffmpeg to CONVERT_CONCURRENCY (shared across telepack cmds) */
let ffmpegActive = 0;

const ffmpegWaiters = [];

function withFfmpegLock(fn) {
  return new Promise((resolve, reject) => {
    const start = () => {
      ffmpegActive++;
      Promise.resolve()
        .then(fn)
        .then(resolve, reject)
        .finally(() => {
          ffmpegActive--;
          const next = ffmpegWaiters.shift();
          if (next) next();
        });
    };
    if (ffmpegActive < CONVERT_CONCURRENCY) start();
    else if (ffmpegWaiters.length >= memoryEnvInt('JUNE_FFMPEG_QUEUE_MAX', 10, { min: 0, max: 100 })) {
      reject(new Error('Too many media conversions are queued. Try again in a moment.'));
    } else ffmpegWaiters.push(start);
  });
}

function telepackFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn(ffmpegPath(), args);
    const err = [];
    ff.stderr.on('data', (d) => err.push(d));
    ff.on('error', (e) => reject(e));
    ff.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(ffmpegErrMessage(err, code))),
    );
  });
}

/**
 * Probe width/height. Prefer a file path (no stdin EPIPE).
 * Buffer path swallows EPIPE — ffmpeg often closes early after reading headers.
 */
function ffprobeSize(fileOrBuffer) {
  return new Promise((resolve) => {
    const usePipe = Buffer.isBuffer(fileOrBuffer);
    const ff = spawn(ffmpegPath(), ['-i', usePipe ? 'pipe:0' : fileOrBuffer, '-hide_banner']);
    const err = [];
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    ff.stderr.on('data', (d) => err.push(d));
    ff.on('error', () => done(null));
    ff.on('close', () => {
      const s = Buffer.concat(err).toString('utf8');
      const m =
        s.match(/Stream #.*Video:.*?(\d{2,5})x(\d{2,5})/i) || s.match(/(\d{2,5})x(\d{2,5})/);
      done(
        m
          ? {
              w: +m[1],
              h: +m[2],
            }
          : null,
      );
    });
    if (usePipe) {
      // ffmpeg exits after probing headers → write() throws uncaught EPIPE without this
      ff.stdin.on('error', () => {});
      try {
        ff.stdin.end(fileOrBuffer);
      } catch {
        done(null);
      }
    }
  });
}

/** Run async work over items with a fixed concurrency pool */
async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    {
      length: Math.min(concurrency, items.length) || 1,
    },
    async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

function parsePackLink(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/(?:https?:\/\/)?t\.me\/addstickers\/([A-Za-z0-9_]+)/i);
  if (m) return m[1];
  if (/^[A-Za-z0-9_]+$/.test(s)) return s;
  return null;
}

async function resolveTelegramFile(token, fileId) {
  const { data } = await tgApi(token, 'getFile', {
    file_id: fileId,
  });
  const filePath = data.result?.file_path;
  if (!filePath) throw new Error('Could not get file path');
  return {
    filePath,
    url: `https://api.telegram.org/file/bot${token}/${filePath}`,
    ext: path.extname(filePath).toLowerCase() || '.bin',
  };
}

async function downloadUrl(url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 60000,
  });
  return Buffer.from(res.data);
}

/**
 * Animated WebP via PNG sequence + img2webp — avoids ffmpeg libwebp blend=true ghost trails.
 */
async function encodeAnimatedWebpViaImg2webp(inp, out, core, framesDir, fps, quality = 75) {
  fs.mkdirSync(framesDir, {
    recursive: true,
  });
  // clean leftover frames if retrying same dir
  try {
    for (const f of fs.readdirSync(framesDir)) {
      if (f.endsWith('.png')) fs.unlinkSync(path.join(framesDir, f));
    }
  } catch {
    // ignore
  }
  await telepackFfmpeg([
    '-y',
    '-c:v',
    'libvpx-vp9',
    ...(LOW_RESOURCE_MODE ? ['-threads', '1'] : []),
    '-i',
    inp,
    '-an',
    '-vf',
    `${core},fps=${fps}`,
    '-pix_fmt',
    'rgba',
    ...(LOW_RESOURCE_MODE ? ['-threads', '1'] : []),
    path.join(framesDir, 'f_%04d.png'),
  ]);
  const frameFiles = fs
    .readdirSync(framesDir)
    .filter((f) => f.endsWith('.png'))
    .sort();
  if (!frameFiles.length) throw new Error('No frames produced for img2webp');
  const durationMs = Math.max(1, Math.round(1000 / fps));
  const args = ['-loop', '0', '-lossy', '-q', String(quality), '-m', '4'];
  for (const f of frameFiles) {
    args.push('-d', String(durationMs), path.join(framesDir, f));
  }
  args.push('-o', out);
  const bin = getImg2WebpBin();
  if (!fs.existsSync(bin)) {
    throw new Error(`img2webp binary missing at ${bin} — reinstall webp-converter`);
  }
  await new Promise((resolve, reject) => {
    const p = spawn(bin, args);
    const err = [];
    p.stderr.on('data', (d) => err.push(d));
    p.stdout.on('data', () => {});
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(Buffer.concat(err).toString('utf8').slice(-400) || `img2webp exit ${code}`),
          ),
    );
  });
  for (const f of frameFiles) {
    try {
      fs.unlinkSync(path.join(framesDir, f));
    } catch {
      // ignore
    }
  }
  try {
    fs.rmdirSync(framesDir);
  } catch {
    // ignore
  }
}

async function runWebpEncode(inp, out, animated, dims) {
  const already512 = dims && dims.w === 512 && dims.h === 512;
  const core = already512
    ? 'format=rgba'
    : 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba';
  if (animated) {
    const framesDir = `${out}_frames`;
    await encodeAnimatedWebpViaImg2webp(inp, out, core, framesDir, ANIMATED_FPS, 75);
    let size = fs.statSync(out).size;
    if (size > MAX_ANIMATED_WEBP_BYTES) {
      // fewer frames / lower quality to fit WA ~500KB cap
      await encodeAnimatedWebpViaImg2webp(inp, out, core, framesDir, 10, 55);
      size = fs.statSync(out).size;
    }
    if (size > MAX_ANIMATED_WEBP_BYTES) {
      await encodeAnimatedWebpViaImg2webp(inp, out, core, framesDir, 8, 40);
    }
    return already512 ? 'img2webp-512' : 'img2webp';
  }
  // static — ffmpeg libwebp is fine (no animated blend bug)
  await telepackFfmpeg([
    '-y',
    '-c:v',
    'libvpx-vp9',
    '-i',
    inp,
    '-an',
    '-vf',
    core,
    '-c:v',
    'libwebp',
    '-quality',
    '75',
    '-compression_level',
    '0',
    ...(LOW_RESOURCE_MODE ? ['-threads', '1'] : []),
    out,
  ]);
  return already512 ? 'primary-512' : 'primary';
}

async function runWebpEncodeLocked(inp, out, animated, label, dims) {
  const maxTries = 3;
  let lastErr;
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    try {
      const mode = await withFfmpegLock(() => runWebpEncode(inp, out, animated, dims));
      if (attempt > 1) {
        telepackLog(`[telepack] encode OK ${label} on retry ${attempt} (${mode})`);
      }
      return mode;
    } catch (e) {
      lastErr = e;
      const busy =
        /Resource temporarily unavailable|EAGAIN|ENOMEM|Cannot allocate|too many open/i.test(
          String(e.message || ''),
        );
      telepackWarn(
        `[telepack] encode fail ${label} attempt ${attempt}/${maxTries} busy=${busy} | ${String(e.message || e).slice(0, 200)}`,
      );
      if (!busy || attempt === maxTries) break;
      await sleepMs(1000 * attempt);
    }
  }
  throw lastErr || new Error('ffmpeg encode failed');
}

/**
 * Convert Telegram media → WA WebP (no EXIF yet — applied once per pack chunk).
 * Mirrors .tg conversion, kept local so .tg is untouched.
 */
async function toWaWebpRaw(rawBuffer, ext, tempDir, tag) {
  const inp = path.join(tempDir, `${tag}_in${ext || '.bin'}`);
  const out = path.join(tempDir, `${tag}.webp`);
  try {
    if (ext === '.webp') return rawBuffer;
    if (ext === '.tgs') {
      await Promise.race([
        tgsToWebp(rawBuffer, out, tempDir, tag),
        sleepMs(45000).then(() => {
          throw new Error('tgs conversion timeout (45s)');
        }),
      ]);
      if (!fs.existsSync(out)) throw new Error('Animated WebP conversion failed');
      return fs.readFileSync(out);
    }
    fs.writeFileSync(inp, rawBuffer);
    const animated = ext === '.webm' || ext === '.mp4';
    const dims = animated ? await ffprobeSize(inp) : null;
    await Promise.race([
      runWebpEncodeLocked(inp, out, animated, `${tag}${ext}`, dims),
      sleepMs(30000).then(() => {
        throw new Error(`webp encode timeout (30s) ${ext}`);
      }),
    ]);
    if (!fs.existsSync(out) || !fs.statSync(out).size) {
      throw new Error(`Empty webp output (${ext || 'unknown'})`);
    }
    const finalSize = fs.statSync(out).size;
    if (animated && finalSize > MAX_ANIMATED_WEBP_BYTES) {
      telepackWarn(`[telepack] oversized animated webp: ${finalSize} bytes (tag=${tag})`);
    }
    return fs.readFileSync(out);
  } finally {
    deleteTempFile(inp);
    deleteTempFile(out);
  }
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function safeFileName(i) {
  return `${String(i).padStart(3, '0')}_${crypto.randomBytes(8).toString('hex')}.webp`;
}

// Helpers for .tts

// Common language codes users might pass as first arg
const LANG_CODES = new Set([
  'af',
  'sq',
  'am',
  'ar',
  'hy',
  'az',
  'eu',
  'be',
  'bn',
  'bs',
  'bg',
  'ca',
  'ceb',
  'zh',
  'co',
  'hr',
  'cs',
  'da',
  'nl',
  'en',
  'eo',
  'et',
  'fi',
  'fr',
  'fy',
  'gl',
  'ka',
  'de',
  'el',
  'gu',
  'ht',
  'ha',
  'haw',
  'iw',
  'hi',
  'hmn',
  'hu',
  'is',
  'ig',
  'id',
  'ga',
  'it',
  'ja',
  'jw',
  'kn',
  'kk',
  'km',
  'rw',
  'ko',
  'ku',
  'ky',
  'lo',
  'la',
  'lv',
  'lt',
  'lb',
  'mk',
  'mg',
  'ms',
  'ml',
  'mt',
  'mi',
  'mr',
  'mn',
  'my',
  'ne',
  'no',
  'ny',
  'or',
  'ps',
  'fa',
  'pl',
  'pt',
  'pa',
  'ro',
  'ru',
  'sm',
  'gd',
  'sr',
  'st',
  'sn',
  'sd',
  'si',
  'sk',
  'sl',
  'so',
  'es',
  'su',
  'sw',
  'sv',
  'tl',
  'tg',
  'ta',
  'tt',
  'te',
  'th',
  'tr',
  'tk',
  'uk',
  'ur',
  'ug',
  'uz',
  'vi',
  'cy',
  'xh',
  'yi',
  'yo',
  'zu',
]);

// Extract plain text from any quoted message type
function ttsGetQuotedText(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  const q = ctx.quotedMessage;
  return (
    q.conversation ||
    q.extendedTextMessage?.text ||
    q.imageMessage?.caption ||
    q.videoMessage?.caption ||
    q.documentMessage?.caption ||
    null
  );
}

// Helpers for .up

/**
 * Detect the platform where the bot is running
 * @returns {string} Platform name with emoji
 */
function upDetectPlatform() {
  if (process.env.JHP_PLATFORM) return '🚴 𝗝.𝗛.𝗣';
  if (process.env.DYNO) return '☁️ Heroku';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) return '🚉 Railway';
  if (process.env.REPLIT_SLUG || process.env.REPL_ID) return '🔵 Replit';
  if (process.env.PREFIX && process.env.PREFIX.includes('termux')) return '📱 Termux';
  if (process.env.PORTS && process.env.CYPHERX_HOST_ID) return '🌀 CypherX Platform';
  if (process.env.P_SERVER_UUID) return '🖥️ Panel';
  if (process.env.LXC) return '🐦‍⬛ Linux Container (LXC)';
  switch (os.platform()) {
    case 'win32':
      return '🪟 Windows';
    case 'darwin':
      return '🍎 macOS';
    case 'linux':
      return '🐧 Linux';
    default:
      return '❓ Unknown';
  }
}

/**
 * Format time difference into human-readable string
 * @param {number} seconds - Total seconds of uptime
 * @returns {string} Formatted uptime string
 */
function upFormatUptime(seconds) {
  if (seconds <= 0) {
    return '0 seconds';
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const parts = [];
  if (days > 0) {
    parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  }
  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  }
  if (secs > 0 || parts.length === 0) {
    parts.push(`${secs} ${secs === 1 ? 'second' : 'seconds'}`);
  }
  return parts.join(', ');
}

// Helpers for .wrt

// ─── ffmpeg resolver (used only for animated stickers/video)
// Searches several known locations so it works on Replit, Heroku, VPS, etc.
let _ffmpegPath = null;

function resolveFFmpeg() {
  if (_ffmpegPath) return _ffmpegPath;
  const candidates = [];
  // 1. PATH binary
  try {
    const bin = execSync('which ffmpeg 2>/dev/null', {
      encoding: 'utf8',
    }).trim();
    if (bin) candidates.push(bin);
  } catch (_) {}
  // 2. Common system paths
  candidates.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  // 3. Nix store (Replit) — use find with maxdepth + timeout to avoid hanging
  try {
    const nixBins = execSync(
      'find /nix/store -maxdepth 3 -name ffmpeg -type f 2>/dev/null | head -5',
      {
        encoding: 'utf8',
        timeout: 4000,
      },
    )
      .split('\n')
      .filter(Boolean);
    candidates.push(...nixBins);
  } catch (_) {}
  // 4. ffmpeg-static (last resort — may lack drawtext)
  try {
    candidates.push(require('ffmpeg-static'));
  } catch (_) {}
  for (const bin of candidates) {
    try {
      if (!bin || !fs.existsSync(bin)) continue;
      const out = execSync(`"${bin}" -filters 2>&1`, {
        encoding: 'utf8',
        timeout: 5000,
      });
      if (out.includes('drawtext')) {
        _ffmpegPath = bin;
        return bin;
      }
    } catch (_) {}
  }
  return null;
}

// ─── Position helpers
const POSITION_ALIASES = {
  mid: 'center',
  middle: 'center',
  up: 'top',
  down: 'bottom',
  r: 'right',
  l: 'left',
};

// Returns SVG x/y/anchor for a given position and image size
function svgCoords(position, w, h, fontSize, lineCount) {
  const pad = 24;
  const lineH = fontSize * 1.2;
  const totalH = lineH * lineCount;
  const cx = w / 2;
  switch (position) {
    case 'top':
      return {
        x: cx,
        y: pad + fontSize,
        anchor: 'middle',
      };
    case 'bottom':
      return {
        x: cx,
        y: h - pad - totalH + fontSize,
        anchor: 'middle',
      };
    case 'left':
      return {
        x: pad,
        y: (h - totalH) / 2 + fontSize,
        anchor: 'start',
      };
    case 'right':
      return {
        x: w - pad,
        y: (h - totalH) / 2 + fontSize,
        anchor: 'end',
      };
    case 'topleft':
      return {
        x: pad,
        y: pad + fontSize,
        anchor: 'start',
      };
    case 'topright':
      return {
        x: w - pad,
        y: pad + fontSize,
        anchor: 'end',
      };
    case 'bottomleft':
      return {
        x: pad,
        y: h - pad - totalH + fontSize,
        anchor: 'start',
      };
    case 'bottomright':
      return {
        x: w - pad,
        y: h - pad - totalH + fontSize,
        anchor: 'end',
      };
    default:
      return {
        x: cx,
        y: (h - totalH) / 2 + fontSize,
        anchor: 'middle',
      };
  }
}

// Wrap text into lines of ≤ maxChars
function wrapText(text, maxChars = 20) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + (cur ? ' ' : '') + w).length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = cur ? cur + ' ' + w : w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Escape XML special chars for SVG text
function xmlEsc(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ─── Sharp-based text overlay (static content)
async function overlayTextSharp(inputBuffer, text, position, outputFormat, outputOptions = {}) {
  const meta = await getSharp()(inputBuffer).metadata();
  const w = meta.width || 512;
  const h = meta.height || 512;
  // Auto-scale font size relative to image width
  const fontSize = Math.max(28, Math.min(72, Math.floor(w / 7)));
  const maxChars = Math.max(10, Math.floor(w / (fontSize * 0.55)));
  const lines = wrapText(text, maxChars);
  const lineH = fontSize * 1.2;
  const { x, y, anchor } = svgCoords(position, w, h, fontSize, lines.length);
  // Build tspan elements for multi-line
  const tspans = lines
    .map((line, i) => {
      const dy = i === 0 ? 0 : lineH;
      return `<tspan x="${x}" dy="${dy}">${xmlEsc(line)}</tspan>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <text
    x="${x}" y="${y}"
    text-anchor="${anchor}"
    font-family="DejaVu Sans Bold, Arial Bold, sans-serif"
    font-size="${fontSize}"
    font-weight="bold"
    fill="white"
    stroke="black"
    stroke-width="${Math.max(2, Math.round(fontSize / 14))}"
    paint-order="stroke"
  >${tspans}</text>
</svg>`;
  let pipeline = getSharp()(inputBuffer).composite([
    {
      input: Buffer.from(svg),
      top: 0,
      left: 0,
    },
  ]);
  if (outputFormat === 'webp') {
    pipeline = pipeline.webp({
      quality: 85,
      ...outputOptions,
    });
  } else {
    pipeline = pipeline.jpeg({
      quality: 88,
      ...outputOptions,
    });
  }
  return pipeline.toBuffer();
}

// ─── ffmpeg-based text overlay (animated)
function ffmpegDrawtext(ffmpegBin, inputPath, outputPath, text, position, isAnimated, textFile) {
  const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const POSITIONS = {
    center: 'x=(w-text_w)/2:y=(h-text_h)/2',
    top: 'x=(w-text_w)/2:y=30',
    bottom: 'x=(w-text_w)/2:y=h-text_h-30',
    left: 'x=20:y=(h-text_h)/2',
    right: 'x=w-text_w-20:y=(h-text_h)/2',
    topleft: 'x=20:y=20',
    topright: 'x=w-text_w-20:y=20',
    bottomleft: 'x=20:y=h-text_h-30',
    bottomright: 'x=w-text_w-20:y=h-text_h-30',
  };
  const posStr = POSITIONS[position] || POSITIONS.bottom;
  const dtFilter = `fontfile='${FONT}':textfile='${textFile}':fontsize=60:fontcolor=white:borderw=4:bordercolor=black:${posStr}`;
  const scale = 'scale=512:512:force_original_aspect_ratio=decrease';
  const pad = 'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000';
  const vf = isAnimated
    ? `${scale},fps=15,${pad},drawtext=${dtFilter}`
    : `${scale},format=rgba,${pad},drawtext=${dtFilter}`;
  const cmd = `"${ffmpegBin}" -y -i "${inputPath}" -vf "${vf}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 80 "${outputPath}"`;
  return new Promise((resolve, reject) =>
    exec(
      cmd,
      {
        maxBuffer: 50 * 1024 * 1024,
      },
      (err) => (err ? reject(err) : resolve()),
    ),
  );
}

// ─── EXIF sticker metadata
async function addExif(buffer) {
  const img = new (getWebp().Image)();
  await img.load(buffer);
  const json = {
    'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
    'sticker-pack-name': database.getBotSetting('packname') || database.getBotSetting('botName'),
    emojis: ['✍️'],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuf]);
  exif.writeUIntLE(jsonBuf.length, 14, 4);
  img.exif = exif;
  return img.save(null);
}

// general commands

const commands = [
  // ---- .stickeraudio (as) ----
  {
    name: 'stickeraudio',
    aliases: ['as', 'soundsticker', 'audiosticker', 'stickervid', 'stka', 'soundstk'],
    description:
      'Create a WhatsApp sound sticker from a video, or pair an image/sticker with audio.',
    usage:
      '.as (send/reply to a video, image, or sticker; for still images, reply with audio next)',
    helpers: stickeraudioHelpers,
    async execute(sock, msg, args, extra) {
      const chat = extra.from || msg.key.remoteJid;
      const sender = extra.sender || msg.key.participant || msg.key.remoteJid;
      const sessionKey = `${chat}:${sender}`;
      const argument = (args || []).join(' ').trim();
      const active = sessions.get(sessionKey);
      const reply = (text) => extra.reply(text);
      const react = (emoji) => extra.react?.(emoji);
      const p = extra.prefix || '.';
      try {
        if (/^(cancel|batal)$/i.test(argument)) {
          if (!active) {
            return reply(
              panel('✘ *NO ACTIVE SESSION*', ['➤ There is no sound-sticker session to cancel.']),
            );
          }
          clearSession(sessionKey);
          return reply(
            panel('✔ *SESSION CANCELLED*', [
              '➤ Your sound-sticker session was cleared.',
              `➤ Start again with *${p}stickeraudio*`,
            ]),
          );
        }
        const media = getMediaTarget(sock, msg);
        if (!media) {
          if (active) {
            return reply(
              panel('✦ *STICKER READY*', [
                `➤ Reply to an audio / voice note with *${p}stickeraudio*`,
                '◷ Time limit: 60 seconds',
                `✘ Cancel: *${p}stickeraudio cancel*`,
              ]),
            );
          }
          return reply(
            panel('◈ *SOUND STICKER*', [
              `➤ *Video* : reply with *${p}stickeraudio*`,
              '➤ *Image / Sticker* : use the command on it,',
              `   then reply to an audio / voice note with *${p}stickeraudio*`,
              `◷ Audio limit: ${MAX_AUDIO_SECONDS} seconds`,
              '• Pack info: *Pack name|Author*',
              `✘ Cancel: *${p}stickeraudio cancel*`,
            ]),
          );
        }
        if (active && (media.kind === 'audio' || media.kind === 'video')) {
          await react('⏳');
          const input = await downloadMedia(sock, media.target);
          const encoded = await audioToOgg(
            input,
            media.kind,
            media.media.mimetype,
            media.media.seconds,
          );
          await sendAudioSticker(sock, chat, active.sticker, encoded.data, encoded.seconds, msg);
          clearSession(sessionKey);
          await react('✅');
          return;
        }
        if (media.kind === 'audio') {
          return reply(
            panel('✘ *START WITH A VISUAL*', [
              `➤ Use a video, image, or sticker first with *${p}stickeraudio*`,
              '➤ Then reply with your audio.',
            ]),
          );
        }
        if (!['image', 'sticker', 'video'].includes(media.kind)) {
          return reply(
            panel('✘ *UNSUPPORTED MEDIA*', [
              '➤ Supported: image, video, sticker, audio, voice note.',
            ]),
          );
        }
        await react('⏳');
        const input = await downloadMedia(sock, media.target);
        let sticker;
        if (media.kind === 'video') {
          sticker = await videoToWebp(input);
        } else if (media.kind === 'image') {
          sticker = await imageToWebp(input);
        } else {
          sticker = input;
        }
        const metadata = parseStickerMetadata(argument);
        sticker = await addStickerExif(sticker, metadata.packname, metadata.author);
        if (sticker.length > MAX_STICKER_BYTES) {
          throw new Error(
            'The resulting sticker is larger than 1 MB. Try a smaller or shorter source.',
          );
        }
        if (media.kind === 'video') {
          try {
            const encoded = await audioToOgg(
              input,
              'video',
              media.media.mimetype,
              media.media.seconds,
            );
            await sendAudioSticker(sock, chat, sticker, encoded.data, encoded.seconds, msg);
            clearSession(sessionKey);
            await react('✅');
            return;
          } catch (error) {
            // A silent video is still a useful sticker: stage it for a separate audio reply.
            if (
              !/audio|stream|map|output file|empty|too short|invalid data|could not find/i.test(
                error.message,
              )
            )
              throw error;
          }
        }
        const session = {
          sticker,
          packname: metadata.packname,
          author: metadata.author,
          timer: null,
          expiresAt: 0,
        };
        setSession(sessionKey, session, sock, chat, msg);
        await react('🖼️');
        return reply(
          panel('✦ *STICKER READY*', [
            `➤ Now reply to an audio / voice note with *${p}stickeraudio*`,
            '◷ Time limit: 60 seconds',
            `• Audio trimmed to ${MAX_AUDIO_SECONDS} seconds`,
            `✘ Cancel: *${p}stickeraudio cancel*`,
          ]),
        );
      } catch (error) {
        console.error('[stickeraudio] command failed:', error.message);
        await react('❌');
        const reason = String(error.message || error)
          .split(/\r?\n/, 1)[0]
          .slice(0, 200);
        return reply(
          panel('✘ *FAILED*', ['➤ Could not create the sound sticker.', `➤ *Reason:* ${reason}`]),
        );
      }
    },
  },

  // ---- .stickerpack (stp) ----
  {
    name: 'stickerpack',
    aliases: ['stp', 'takepack', 'stealpack', 'claimpack', 'packsteal'],
    description:
      'Reply to a WhatsApp sticker pack and resend it with new branding; defaults to your display name',
    usage: '.stickerpack [packname]',
    async execute(sock, msg, args, extra) {
      const quoted = getQuotedStickerPack(msg);
      const userName = (msg.pushName || '').trim() || extra.sender.split('@')[0];
      if (!quoted) {
        return extra.reply(
          `📦 *Sticker pack*\n\n` +
            `Reply to a sticker pack:\n` +
            `\`${extra.prefix || '.'}stickerpack\`\n` +
            `\`${extra.prefix || '.'}stickerpack Custom Title\`\n\n` +
            `_Default pack name = your WhatsApp display name._`,
        );
      }
      // Match take.js: use the sender's WhatsApp display name by default.
      const packName = args.join(' ').trim() || userName;
      try {
        await extra.react('⏳');
        const packData = await loadPackFromMessage(quoted);
        await sendPackPayload(sock, extra.from, packData, {
          name: packName,
          publisher: '',
          newPackId: true,
          rebrandStickers: true,
        });
        await extra.react('✅');
      } catch (e) {
        console.error('takepack error:', e);
        await extra.react('❌').catch(() => {});
        return extra.reply(`❌ Failed to take pack: ${e.message}`);
      }
    },
    createZip: createZip,
    sendPackPayload: sendPackPayload,
    sleep: sleep,
    rewriteWebpPackExif: rewriteWebpPackExif,
  },

  // ---- .alive (ali) ----
  {
    name: 'alive',
    aliases: ['ali', 'botcheck', 'online'],
    description: 'Check if the bot is alive and running',
    usage: '.alive',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const { reply } = extra;
      const uptime = Date.now() - botStartTime;
      const mem = process.memoryUsage();
      const memUsed = (mem.heapUsed / 1024 / 1024).toFixed(1);
      const memTotal = (mem.heapTotal / 1024 / 1024).toFixed(1);
      const text = [
        'Bot is online.',
        `⏱️ Uptime: ${formatUptime(uptime)}`,
        `☁️ Platform: ${detectPlatform()}`,
        `🗄️ Memory: ${memUsed} MB / ${memTotal} MB`,
      ].join('\n');
      await reply(text);
    },
  },

  // ---- .apk ----
  {
    name: 'apk',
    aliases: ['apksearch', 'apkdl', 'appsearch'],
    description: 'Search and download an APK by app name',
    usage: '.apk <app name>',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const query = args.join(' ').trim();
      try {
        if (!query || query.length < 2) {
          return extra.reply('❌ Usage: .apk <app name>');
        }
        const last = downloadRequests.get(chatId);
        if (last && Date.now() - last < COOLDOWN_MS) {
          const wait = Math.ceil((COOLDOWN_MS - (Date.now() - last)) / 1000);
          return extra.reply(`⏳ Wait ${wait}s`);
        }
        downloadRequests.delete(chatId);
        downloadRequests.set(chatId, Date.now());
        trimMemoryMap(downloadRequests, memoryEnvInt('JUNE_DOWNLOAD_REQUESTS_MAX', 1000, { min: 10, max: 50000 }));
        await sock.sendMessage(chatId, {
          react: {
            text: '🔍',
            key: msg.key,
          },
        });
        const apiUrl = `http://ws75.aptoide.com/api/7/apps/search/query=${encodeURIComponent(query)}/limit=10`;
        const { data } = await axios.get(apiUrl, {
          timeout: 30000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });
        const app = data?.datalist?.list?.[0];
        if (!app?.file?.path_alt) {
          return extra.reply('❌ App not found.');
        }
        const sizeMB = app.size ? (app.size / (1024 * 1024)).toFixed(1) : null;
        const fileName = `${(app.name || 'app').replace(/[^a-zA-Z0-9]/g, '_')}.apk`;
        // Check size before downloading
        try {
          const head = await axios.head(app.file.path_alt, {
            timeout: 10000,
          });
          const len = head.headers['content-length'];
          if (len && parseInt(len) > 100 * 1024 * 1024) {
            return extra.reply(`❌ Too large (${sizeMB}MB, max 100MB)`);
          }
        } catch {
          // proceed if size check fails
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '⬆️',
            key: msg.key,
          },
        });
        await sock.sendMessage(
          chatId,
          {
            document: {
              url: app.file.path_alt,
            },
            fileName,
            mimetype: 'application/vnd.android.package-archive',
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
        console.log('[apk]', app.name, '-', query);
      } catch (error) {
        console.error('[apk]', error.message);
        downloadRequests.delete(chatId);
        await extra.reply('❌ Download failed.');
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .attp ----
  {
    name: 'attp',
    aliases: ['ttp', 'animatedttp', 'textsticker'],
    description: 'Create animated text sticker',
    usage: '.attp <text>',
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          return extra.reply(
            `❌ Please provide text!\n\nExample: ${extra.prefix || '.'}attp Hello World`,
          );
        }
        const text = args.join(' ');
        if (text.length > 50) {
          return extra.reply('❌ Text is too long! Maximum 50 characters.');
        }
        try {
          const mp4Buffer = await renderBlinkingVideoWithFfmpeg(text);
          const webpBuffer = await writeExifVid(mp4Buffer, {
            packname: 'Junex-Ultra',
          });
          await sock.sendMessage(
            extra.from,
            {
              sticker: webpBuffer,
            },
            {
              quoted: msg,
            },
          );
        } catch (error) {
          console.error('Error generating attp sticker:', error);
          await extra.reply('❌ Failed to generate the sticker.');
        }
      } catch (error) {
        console.error('ATTP command error:', error);
        await extra.reply('❌ An error occurred while creating animated sticker!');
      }
    },
  },

  // ---- .botinfo (info) ----
  {
    name: 'botinfo',
    aliases: ['info', 'about', 'botabout'],
    description: 'Show bot information',
    usage: '.botinfo',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const uptime = Date.now() - botinfoBotStartTime;
      const mem = process.memoryUsage();
      const cpus = os.cpus();
      const cpuModel = cpus[0]?.model?.trim() || 'Unknown';
      const cpuCores = cpus.length;
      const dbInfo = getDatabaseLines();
      let cmdCount = 0;
      try {
        cmdCount = loadCommands().size;
      } catch (_) {}
      const ownerNames = Array.isArray(database.getOwnerNames())
        ? database.getOwnerNames().join(', ')
        : database.getOwnerNames();
      const text = [
        `🔹 Bot: ${database.getBotSetting('botName')}`,
        `🔹 Prefix: ${prefix}`,
        `🔹 Owner: ${ownerNames}`,
        `🔹 Commands: ${cmdCount}`,
        `🔹 Version: v${database.VERSION || '1.0.0'}`,
        `🔹 Node: ${process.version}`,
        `🔹 Platform: ${botinfoDetectPlatform()}`,
        `🔹 CPU: ${cpuModel}`,
        `🔹 Cores: ${cpuCores}`,
        `🔹 Uptime: ${botinfoFormatUptime(uptime)}`,
        `🔹 Heap used: ${formatBytes(mem.heapUsed)}`,
        `🔹 Heap total: ${formatBytes(mem.heapTotal)}`,
        `🔹 RAM total: ${formatBytes(os.totalmem())}`,
        `🔹 RAM free: ${formatBytes(os.freemem())}`,
        `🔹 Database: ${dbInfo.engine}`,
        `🔹 Backup: ${dbInfo.backup}`,
        `🔹 Postgres: ${dbInfo.postgres}`,
        `🔹 Mongo: ${dbInfo.mongo}`,
        `🔹 Session: ${dbInfo.session}`,
      ].join('\n');
      await sendButtons(
        sock,
        chatId,
        {
          title: '',
          text,
          footer: `> Powered by ${database.getBotSetting('botName')}`,
          buttons: [
            {
              id: `${prefix}ping`,
              text: '🏓 Ping',
            },
            {
              id: `${prefix}uptime`,
              text: '⏱️ Uptime',
            },
            {
              id: `${prefix}restart`,
              text: '🔄 Restart Bot',
            },
          ],
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .botstatus (run) ----
  {
    name: 'botstatus',
    aliases: ['run', 'status', 'botstate'],
    description: 'Show bot status',
    usage: '.botstatus',
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const prefix =
          database.getBotSetting('prefix') === ''
            ? 'none'
            : database.getBotSetting('prefix') || '.';
        const originalSender = msg.key?.participant || msg.key?.remoteJid;
        const dateNow = Date.now();
        // ── Gather stats
        const uptime = botstatusFormatUptime(process.uptime() * 1000);
        const totalMem = (os.totalmem() / 1024 / 1024).toFixed(0);
        const usedMem = ((os.totalmem() - os.freemem()) / 1024 / 1024).toFixed(0);
        const memPercent = ((1 - os.freemem() / os.totalmem()) * 100).toFixed(1);
        const cpus = os.cpus();
        const cpuModel = cpus[0]?.model?.trim() || 'Unknown';
        const cpuCount = cpus.length;
        const platform = botstatusDetectPlatform();
        const nodeVer = process.version;
        const ownerName =
          (Array.isArray(database.getOwnerNames())
            ? database.getOwnerNames()[0]
            : database.getOwnerNames()) || 'Bot Owner';
        const cmdCount = extra.getCommandCount ? extra.getCommandCount() : 'N/A';
        const speedMs = Date.now() - msg.messageTimestamp * 1000;
        const autoDownloadStatus = database.getAutoDownloadStatusSettings();
        const { getModeLabel } = require('../../utils/botMode');
        const onOff = (value) => (value ? 'on' : 'off');
        const text = [
          'Bot is online.',
          `🔹Bot: ${database.getBotSetting('botName')}`,
          `🔹Prefix: ${prefix}`,
          `🔹Owner: ${ownerName}`,
          `🔹Commands: ${cmdCount}`,
          `🔹Uptime: ${uptime}`,
          `🔹Speed: ${speedMs} ms`,
          `🔹Platform: ${platform}`,
          `🔹Node: ${nodeVer}`,
          `🔹RAM: ${usedMem}/${totalMem} MB (${memPercent}%)`,
          `🔹CPU: ${cpuModel}`,
          `🔹Cores: ${cpuCount}`,
          `🔹Timezone: ${database.getTimeZone()}`,
          `🔹Mode: ${getModeLabel()}`,
          `🔹Auto read: ${database.getBotSetting('autoReadMode') || 'off'}`,
          `🔹Auto typing: ${onOff(database.getBotSetting('autoTyping'))}`,
          `🔹Auto react: ${onOff(database.getBotSetting('autoReact'))} (${database.getBotSetting('autoReactMode') || 'bot'})`,
          `🔹Auto sticker: ${onOff(database.getBotSetting('autoSticker'))}`,
          `🔹Auto download: ${autoDownloadStatus.enabled ? `on (${autoDownloadStatus.mode})` : 'off'}`,
        ].join('\n');
        if (botstatusSendButtons) {
          await botstatusSendButtons(
            sock,
            chatId,
            {
              title: '',
              text,
              footer: `> Powered by ${database.getBotSetting('botName')}`,
              buttons: [
                {
                  id: `${prefix}ping_${dateNow}`,
                  text: '🏓 Ping',
                },
                {
                  id: `${prefix}uptime_${dateNow}`,
                  text: '⏱️ Uptime',
                },
                {
                  id: `${prefix}restart_${dateNow}`,
                  text: '🔄 Restart',
                },
              ],
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            chatId,
            {
              text: `${text}\n\n> Powered by ${database.getBotSetting('botName')}`,
            },
            {
              quoted: msg,
            },
          );
          return;
        }
      } catch (error) {
        console.error('[botstatus] error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .checkwa (onwa) ----
  {
    name: 'checkwa',
    aliases: ['onwa', 'nowa', 'iswa', 'checknum', 'checknumber'],
    description: 'Check if a number is registered on WhatsApp',
    usage: '.checkwa <number> [, number...]',
    async execute(sock, msg, args, extra) {
      const collected = collectTargets(msg, args);
      const targets = collected.found.slice();
      for (const lid of collected.lids) {
        const digits = await resolveLidToPn(sock, extra, lid);
        if (digits && !targets.some((item) => item.digits === digits)) {
          targets.push({
            digits,
            hint: lid,
          });
        }
      }
      if (!targets.length) {
        const lidHint = collected.lids.length
          ? '\n\n_That mention is a LID and the phone number is not cached yet. Try the number itself._'
          : '';
        return extra.reply(
          `📱 *WhatsApp Check*\n\n` +
            `Usage:\n` +
            `  .checkwa 2348072642047\n` +
            `  .checkwa 234xxx, 254xxx\n` +
            `  .checkwa @user\n` +
            `  .checkwa  _(reply to a message)_\n\n` +
            `_Use the full country code. Max ${MAX_NUMBERS} numbers._` +
            lidHint,
        );
      }
      const limited = targets.slice(0, MAX_NUMBERS);
      try {
        if (extra.react) await extra.react('🔎').catch(() => {});
        const queryIds = limited.map((t) => `${t.digits}@s.whatsapp.net`);
        const results = await sock.onWhatsApp(...queryIds);
        const byUser = new Map();
        for (const row of results || []) {
          const user = jidUser(row?.jid) || digitsOnly(row?.jid);
          if (user) byUser.set(user, row);
        }
        const lines = ['┏━━『 WHATSAPP CHECK 』━━', ''];
        for (const target of limited) {
          const row = byUser.get(target.digits);
          const exists = !!row?.exists;
          const jid = row?.jid || `${target.digits}@s.whatsapp.net`;
          lines.push(`➥ ${target.digits}`);
          lines.push(`   Status  ➜ ${exists ? 'registered' : 'not on WhatsApp'}`);
          if (exists) {
            lines.push(`   JID     ➜ ${jid}`);
            const lid = await lookupLid(sock, jid);
            if (lid) {
              rememberLidMapping(lid, jid);
              lines.push(`   LID     ➜ ${lid}`);
            }
          }
          lines.push('');
        }
        lines.push('┗━━━━━━━━━━━━━━━━');
        if (extra.react) await extra.react('✅').catch(() => {});
        await extra.reply(lines.join('\n'));
      } catch (error) {
        console.error('[checkwa]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        await extra.reply(`❌ Check failed: ${error.message}`);
      }
    },
  },

  // ---- .circlesticker (cs) ----
  {
    name: 'circlesticker',
    aliases: ['cs', 'circsticker', 'rsticker', 'roundsticker'],
    description: 'Convert image/video/gif to a circular sticker (animated for videos)',
    usage: '.circlesticker (reply to image/video/gif) [packname|author]',
    async execute(sock, msg, args, extra) {
      // Declare temp files outside try block so they're available in finally
      const tmpDir = getTempDir();
      const tempInput = path.join(tmpDir, `temp_${Date.now()}`);
      const tempOutput = path.join(tmpDir, `circlesticker_${Date.now()}.webp`);
      const tempFiles = [tempInput, tempOutput];
      try {
        // The message that will be quoted in the reply
        const messageToQuote = msg;
        // The message object that contains the media to be downloaded
        let targetMessage = msg;
        // If the message is a reply, the target media is in the quoted message
        if (msg.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
          const quotedInfo = msg.message.extendedTextMessage.contextInfo;
          targetMessage = {
            key: {
              remoteJid: extra.from,
              id: quotedInfo.stanzaId,
              participant: quotedInfo.participant,
            },
            message: quotedInfo.quotedMessage,
          };
        }
        const mediaInfo = resolveMedia(targetMessage);
        if (!mediaInfo) {
          return extra.reply(
            '🔵 Reply to an *image*, *video*, or *gif* that you want to turn into a circle sticker.',
          );
        }
        const { type, media } = mediaInfo;
        const mediaMessage = media;
        if (!mediaMessage) {
          return extra.reply(
            '🔵 Please reply to an image/video/gif with .circlesticker, or send one with .circlesticker as the caption.',
          );
        }
        // Download media
        const mediaBuffer = await downloadMediaMessage(
          targetMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!mediaBuffer) {
          return extra.reply('❌ Failed to download media. Please try again.');
        }
        // Check file size
        if (mediaBuffer.length > MAX_FILE_SIZE) {
          return extra.reply(
            `❌ File too large: ${(mediaBuffer.length / 1024 / 1024).toFixed(2)}MB (max: ${MAX_FILE_SIZE / 1024 / 1024}MB)`,
          );
        }
        // Write media to temp file
        fs.writeFileSync(tempInput, mediaBuffer);
        // Check if media is animated (GIF or video)
        const isAnimated =
          mediaMessage.mimetype?.includes('gif') ||
          mediaMessage.mimetype?.includes('video') ||
          mediaMessage.seconds > 0 ||
          type === 'videoMessage';
        // Get file size to determine compression level
        const fileSizeKB = mediaBuffer.length / 1024;
        const isLargeFile = fileSizeKB > 5000;
        // 5MB threshold

        // Circle mask filter: crop to square, scale to 512x512, then zero alpha outside the circle
        const circleFilter = `crop=min(iw\\,ih):min(iw\\,ih),scale=512:512,format=rgba,geq=r='r(X\\,Y)':g='g(X\\,Y)':b='b(X\\,Y)':a='if(lte(pow(X-256\\,2)+pow(Y-256\\,2)\\,pow(256\\,2))\\,alpha(X\\,Y)\\,0)'`;
        // Convert to WebP using ffmpeg with circular crop
        // For videos: more aggressive compression, lower quality, shorter duration
        // For images: standard compression
        let ffmpegCommand;
        if (isAnimated) {
          if (isLargeFile) {
            // Large video: very aggressive compression, max 2 seconds, very low quality
            ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -t 2 -vf "${circleFilter},fps=8" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 30 -compression_level 6 -b:v 100k -max_muxing_queue_size 1024 "${tempOutput}"`;
          } else {
            // Normal video: aggressive compression, max 3 seconds, lower quality
            ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -t 3 -vf "${circleFilter},fps=12" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 50 -compression_level 6 -b:v 150k -max_muxing_queue_size 1024 "${tempOutput}"`;
          }
        } else {
          // Image: standard compression
          ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -vf "${circleFilter}" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`;
        }
        await new Promise((resolve, reject) => {
          exec(ffmpegCommand, (error, stdout, stderr) => {
            if (error) {
              console.error('FFmpeg error:', error);
              console.error('FFmpeg stderr:', stderr);
              reject(error);
            } else {
              console.log('FFmpeg stdout:', stdout);
              resolve();
            }
          });
        });
        // Check if output file exists and has content
        if (!fs.existsSync(tempOutput)) {
          throw new Error('FFmpeg failed to create output file');
        }
        const outputStats = fs.statSync(tempOutput);
        if (outputStats.size === 0) {
          throw new Error('FFmpeg created empty output file');
        }
        // Read the WebP file
        let webpBuffer = fs.readFileSync(tempOutput);
        // Check final file size
        const finalSizeKB = webpBuffer.length / 1024;
        console.log(`Final sticker size: ${Math.round(finalSizeKB)} KB`);
        // If still too large, we'll send it anyway but log a warning
        if (finalSizeKB > 1000) {
          // 1MB limit for WhatsApp stickers
          console.log(
            `⚠️ Warning: Sticker size (${Math.round(finalSizeKB)} KB) exceeds recommended limit but will be sent anyway`,
          );
        }
        // Add metadata using webpmux
        const img = new (getWebp().Image)();
        await img.load(webpBuffer);
        // Optional args: .circlesticker packname|author
        const input = args.join(' ').trim();
        const [packArg, authorArg] = input ? input.split('|').map((s) => s.trim()) : [];
        // Create metadata
        const json = {
          'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
          'sticker-pack-name': packArg || database.getBotSetting('packname') || '✮⃝ˢᵘᵖʳᵉᵐᵉ ᴸᵒʳᵈ',
          'sticker-pack-publisher': authorArg || database.getBotSetting('author') || '',
          emojis: ['⭕'],
        };
        // Create exif buffer
        const exifAttr = Buffer.from([
          0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
        ]);
        const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
        const exif = Buffer.concat([exifAttr, jsonBuffer]);
        exif.writeUIntLE(jsonBuffer.length, 14, 4);
        // Set the exif data
        img.exif = exif;
        // Get the final buffer with metadata
        const finalBuffer = await img.save(null);
        // Send the sticker
        await sock.sendMessage(
          extra.from,
          {
            sticker: finalBuffer,
          },
          {
            quoted: messageToQuote,
          },
        );
      } catch (error) {
        console.error('Circle sticker command error:', error);
        await extra.reply('❌ Failed to create circle sticker! Try with an image, video, or gif.');
      } finally {
        // Always cleanup temp files
        tempFiles.forEach((file) => deleteTempFile(file));
      }
    },
  },

  // ---- .crop ----
  {
    name: 'crop',
    aliases: ['square', 'cropper', 'squarecrop'],
    description:
      'Crop sticker/image/GIF/video to a perfect square sticker (GIFs and videos stay animated)',
    usage: '.crop (reply to a sticker/image/GIF/video)',
    async execute(sock, msg, args, extra) {
      // Declare temp files outside try block so they're available in finally
      const tmpDir = getTempDir();
      const tempInput = path.join(tmpDir, `temp_${Date.now()}`);
      const tempOutput = path.join(tmpDir, `crop_${Date.now()}.webp`);
      const tempFiles = [tempInput, tempOutput];
      try {
        // The message that will be quoted in the reply
        const messageToQuote = msg;
        // The message object that contains the media to be downloaded
        let targetMessage = msg;
        // If the message is a reply, the target media is in the quoted message
        if (msg.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
          const quotedInfo = msg.message.extendedTextMessage.contextInfo;
          targetMessage = {
            key: {
              remoteJid: extra.from,
              id: quotedInfo.stanzaId,
              participant: quotedInfo.participant,
            },
            message: quotedInfo.quotedMessage,
          };
        }
        const mediaInfo = cropResolveMedia(targetMessage);
        if (!mediaInfo) {
          return extra.reply(
            '✂️ Reply to a *sticker*, *image*, *GIF*, or *video* that you want to crop.',
          );
        }
        const { type, media } = mediaInfo;
        const mediaMessage = media;
        if (!mediaMessage) {
          return extra.reply(
            '✂️ Please reply to an image/GIF/video/sticker with .crop, or send one with .crop as the caption.',
          );
        }
        // Download media
        const mediaBuffer = await downloadMediaMessage(
          targetMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!mediaBuffer) {
          return extra.reply('❌ Failed to download media. Please try again.');
        }
        // Check file size
        if (mediaBuffer.length > cropMaxFileSize) {
          return extra.reply(
            `❌ File too large: ${(mediaBuffer.length / 1024 / 1024).toFixed(2)}MB (max: ${cropMaxFileSize / 1024 / 1024}MB)`,
          );
        }
        // Write media to temp file
        fs.writeFileSync(tempInput, mediaBuffer);
        // WhatsApp may represent GIFs as videoMessage + gifPlayback, or as a
        // GIF document (and older clients may use gifMessage). Detect all forms.
        const mimeType = String(mediaMessage.mimetype || '').toLowerCase();
        const fileName = String(mediaMessage.fileName || mediaMessage.filename || '').toLowerCase();
        const isGif =
          type === 'gifMessage' ||
          mediaMessage.gifPlayback === true ||
          mimeType.includes('gif') ||
          /\.gif(?:$|[?#])/.test(fileName);
        const isAnimated =
          isGif ||
          mimeType.startsWith('video/') ||
          Number(mediaMessage.seconds) > 0 ||
          type === 'videoMessage';
        // Get file size to determine compression level
        const fileSizeKB = mediaBuffer.length / 1024;
        const isLargeFile = fileSizeKB > 5000;
        // 5MB threshold

        // Convert to WebP using ffmpeg with crop to square
        // Animated GIF/video inputs become animated WebP stickers; still images
        // use the standard single-frame conversion.
        let ffmpegCommand;
        if (isAnimated) {
          if (isLargeFile) {
            // Large animation: very aggressive compression, max 2 seconds, very low quality
            ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -t 2 -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=512:512,fps=8" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 30 -compression_level 6 -b:v 100k -max_muxing_queue_size 1024 "${tempOutput}"`;
          } else {
            // Normal animation: aggressive compression, max 3 seconds, lower quality
            ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -t 3 -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=512:512,fps=12" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 50 -compression_level 6 -b:v 150k -max_muxing_queue_size 1024 "${tempOutput}"`;
          }
        } else {
          // Image: standard compression
          ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -vf "crop=min(iw\\,ih):min(iw\\,ih),scale=512:512,format=rgba" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`;
        }
        await new Promise((resolve, reject) => {
          exec(ffmpegCommand, (error, stdout, stderr) => {
            if (error) {
              console.error('FFmpeg error:', error);
              console.error('FFmpeg stderr:', stderr);
              reject(error);
            } else {
              console.log('FFmpeg stdout:', stdout);
              resolve();
            }
          });
        });
        // Check if output file exists and has content
        if (!fs.existsSync(tempOutput)) {
          throw new Error('FFmpeg failed to create output file');
        }
        const outputStats = fs.statSync(tempOutput);
        if (outputStats.size === 0) {
          throw new Error('FFmpeg created empty output file');
        }
        // Read the WebP file
        let webpBuffer = fs.readFileSync(tempOutput);
        // Check final file size
        const finalSizeKB = webpBuffer.length / 1024;
        console.log(`Final sticker size: ${Math.round(finalSizeKB)} KB`);
        // If still too large, we'll send it anyway but log a warning
        if (finalSizeKB > 1000) {
          // 1MB limit for WhatsApp stickers
          console.log(
            `⚠️ Warning: Sticker size (${Math.round(finalSizeKB)} KB) exceeds recommended limit but will be sent anyway`,
          );
        }
        // Add metadata using webpmux
        const img = new (getWebp().Image)();
        await img.load(webpBuffer);
        // Create metadata
        const json = {
          'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
          'sticker-pack-name': database.getBotSetting('packname') || 'June-X',
          emojis: ['✂️'],
        };
        // Create exif buffer
        const exifAttr = Buffer.from([
          0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
        ]);
        const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
        const exif = Buffer.concat([exifAttr, jsonBuffer]);
        exif.writeUIntLE(jsonBuffer.length, 14, 4);
        // Set the exif data
        img.exif = exif;
        // Get the final buffer with metadata
        const finalBuffer = await img.save(null);
        // Send the sticker
        await sock.sendMessage(
          extra.from,
          {
            sticker: finalBuffer,
          },
          {
            quoted: messageToQuote,
          },
        );
      } catch (error) {
        console.error('Crop command error:', error);
        await extra.reply('❌ Failed to crop sticker! Try with an image or video.');
      } finally {
        // Always cleanup temp files
        tempFiles.forEach((file) => deleteTempFile(file));
      }
    },
  },

  // ---- .delpp (delp) ----
  {
    name: 'delpp',
    aliases: ['delp', 'deleteprofile', 'deppf', 'delprofilep', 'removedp', 'deletedp'],
    description: "Remove the bot's profile picture",
    usage: '.delpp',
    async execute(sock, msg, args, extra) {
      try {
        if (!extra.isOwner) {
          return extra.reply('❌ This command is only available for the owner!');
        }
        await extra.react('⏳');
        const botJid = sock.user?.id || sock.user?.lid;
        if (!botJid) {
          await extra.react('❌');
          return extra.reply('❌ Could not determine bot JID.');
        }
        await sock.removeProfilePicture(botJid);
        await extra.react('✅');
        await sock.sendMessage(
          extra.from,
          {
            text: '✅ Successfully removed bot profile picture!',
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Error in delpp command:', error);
        try {
          await extra.react('❌');
        } catch (_) {}
        try {
          await extra.reply(`❌ Failed to remove profile picture: ${error.message}`);
        } catch (_) {}
      }
    },
  },

  // ---- .duckduckgo (ddg) ----
  {
    name: 'duckduckgo',
    aliases: ['ddg', 'duck', 'ddgsearch'],
    description: 'Search the web with DuckDuckGo',
    usage: '.duckduckgo <search terms>',
    async execute(sock, msg, args, extra) {
      const { from, prefix = '.', reply } = extra || {};
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      if (!query) {
        return reply(
          `🦆 *DuckDuckGo Search*\n\n` +
            `Usage: ${prefix}duckduckgo <search terms>\n` +
            `Aliases: ${prefix}ddg, ${prefix}duck`,
        );
      }
      if (query.length > MAX_QUERY_LENGTH) {
        return reply(`Please keep the search query to ${MAX_QUERY_LENGTH} characters or fewer.`);
      }
      if (!from) {
        return reply('❌ Could not determine this chat. Please try again.');
      }
      let loadingMessage;
      try {
        if (typeof sock.sendPresenceUpdate === 'function') {
          await sock.sendPresenceUpdate('composing', from).catch(() => {});
        }
        loadingMessage = await sock.sendMessage(
          from,
          {
            text: `🦆 Searching DuckDuckGo for: “${query}”\nPlease wait...`,
          },
          {
            quoted: msg,
          },
        );
        const response = await axios.get(SEARCH_ENDPOINT, {
          params: {
            q: query,
          },
          timeout: 10000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const data = response?.data;
        const results = Array.isArray(data?.results)
          ? data.results
              .filter((result) => result && typeof result === 'object')
              .slice(0, MAX_RESULTS)
          : [];
        let resultText;
        if (data?.success && results.length) {
          const total =
            Number.isFinite(Number(data.totalResults)) && Number(data.totalResults) > 0
              ? Math.floor(Number(data.totalResults))
              : results.length;
          resultText =
            `🦆 *DuckDuckGo Search:* “${truncate(query, MAX_QUERY_LENGTH)}”\n` +
            `📊 *Results:* ${total} found\n\n`;
          for (const [index, result] of results.entries()) {
            const title = truncate(result.title, 180) || 'Untitled result';
            const description = truncate(result.description, 120);
            const url = safeResultUrl(result.url);
            resultText += `${index + 1}. *${title}*\n`;
            if (description) resultText += `   📝 ${description}\n`;
            if (url) resultText += `   🔗 ${url}\n`;
            resultText += '\n';
          }
        } else {
          resultText = `❌ No results found for: “${truncate(query, MAX_QUERY_LENGTH)}”\nTry a different search term.`;
        }
        if (loadingMessage?.key) {
          await sock.sendMessage(from, {
            text: resultText,
            edit: loadingMessage.key,
          });
        } else {
          await reply(resultText);
        }
      } catch (error) {
        console.error('[duckduckgo] search failed:', error?.message || 'unknown error');
        const errorText =
          '❌ DuckDuckGo search is temporarily unavailable. Please try again later.';
        if (loadingMessage?.key) {
          await sock
            .sendMessage(from, {
              text: errorText,
              edit: loadingMessage.key,
            })
            .catch(() => reply(errorText));
        } else {
          await reply(errorText);
        }
      }
    },
  },

  // ---- .egif ----
  {
    name: 'egif',
    aliases: ['emojisticker', 'emojigif', 'emosticker', 'emojistk'],
    description: 'Convert emoji to animated sticker (GIF)',
    usage: '.egif <emoji>',
    async execute(sock, msg, args, extra) {
      const tmpDir = getTempDir();
      const tempInput = path.join(tmpDir, `emoji_${Date.now()}.gif`);
      const tempOutput = path.join(tmpDir, `emoji_${Date.now()}.webp`);
      const tempFiles = [tempInput, tempOutput];
      try {
        const q = args.join(' ').trim();
        if (!q) {
          return extra.reply('😂 Provide an emoji!\nExample: .egif 😂');
        }
        const emojiMatch = q.match(/([\p{Emoji_Presentation}|\p{Extended_Pictographic}])/u);
        if (!emojiMatch) {
          return extra.reply('❌ Please provide a valid emoji!');
        }
        const emoji = emojiMatch[0];
        const emojiCode = emoji.codePointAt(0).toString(16);
        const gifUrl = `https://fonts.gstatic.com/s/e/notoemoji/latest/${emojiCode}/512.gif`;
        // Fetch emoji GIF
        const response = await axios.get(gifUrl, {
          responseType: 'arraybuffer',
        });
        if (!response.data) {
          return extra.reply('❌ Failed to fetch emoji GIF!');
        }
        // Write GIF to temp file
        fs.writeFileSync(tempInput, response.data);
        // Convert GIF to animated WebP sticker
        const ffmpegCommand = `"${ffmpegPath()}" -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=15,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 80 -compression_level 6 "${tempOutput}"`;
        await new Promise((resolve, reject) => {
          exec(ffmpegCommand, (error, stdout, stderr) => {
            if (error) {
              console.error('FFmpeg error:', error);
              console.error('FFmpeg stderr:', stderr);
              reject(error);
            } else {
              resolve();
            }
          });
        });
        if (!fs.existsSync(tempOutput)) {
          throw new Error('FFmpeg failed to create output file');
        }
        const outputStats = fs.statSync(tempOutput);
        if (outputStats.size === 0) {
          throw new Error('FFmpeg created empty output file');
        }
        // Read the WebP file
        let webpBuffer = fs.readFileSync(tempOutput);
        const finalSizeKB = webpBuffer.length / 1024;
        console.log(`Final emoji sticker size: ${Math.round(finalSizeKB)} KB`);
        if (finalSizeKB > 1000) {
          console.log(
            `⚠️ Warning: Sticker size (${Math.round(finalSizeKB)} KB) exceeds recommended limit but will be sent anyway`,
          );
        }
        // Add metadata using webpmux
        const img = new (getWebp().Image)();
        await img.load(webpBuffer);
        const json = {
          'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
          'sticker-pack-name': database.getBotSetting('packname') || 'June-X',
          emojis: [emoji],
        };
        const exifAttr = Buffer.from([
          0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
        ]);
        const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
        const exif = Buffer.concat([exifAttr, jsonBuffer]);
        exif.writeUIntLE(jsonBuffer.length, 14, 4);
        img.exif = exif;
        const finalBuffer = await img.save(null);
        // Send the sticker
        await sock.sendMessage(
          extra.from,
          {
            sticker: finalBuffer,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Egif command error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      } finally {
        tempFiles.forEach((file) => deleteTempFile(file));
      }
    },
  },

  // ---- .emix ----
  {
    name: 'emix',
    aliases: ['emojimix', 'emoji-mix', 'mixemoji'],
    description: 'Mix two emojis',
    usage: '.emix <emoji>+<emoji>',
    async execute(sock, msg, args = [], extra = {}) {
      const pair = parsePair(args);
      if (!pair) {
        return extra.reply('Use: .emix 🥹+😅\nAlso: .emix 🥹 😅 or .emix 🥹😅');
      }
      try {
        await extra.react?.('🍳');
        const result = await resolveEmojiMix(pair, {
          httpGet: extra.__emixHttpGet,
          sharp: extra.__emixSharp,
          jimp: extra.__emixJimp,
          noCache: extra.__emixNoCache,
        });
        if (!result) throw new Error('no emoji mix source returned an image');
        await sock.sendMessage(
          extra.from,
          {
            image: result.image,
            caption: `${pair[0]} + ${pair[1]}`,
          },
          {
            quoted: msg,
          },
        );
        await extra.react?.('✅');
      } catch (error) {
        console.error('[emix]', error.message);
        try {
          await extra.react?.('❌');
        } catch {}
        await extra.reply('Emoji mix is temporarily unavailable.');
      }
    },
    helpers: {
      parsePair,
      isSingleEmoji,
      emixCodepoints,
      kitchenVariants,
      buildKitchenUrls,
      emojiImageUrls,
      fetchKitchenMix,
      fetchLevanterMix,
      fetchEmojiImage,
      compositeEmojiMix,
      resolveEmojiMix,
      clearEmixCache,
      EMIX_KITCHEN_DATES,
    },
  },

  // ---- .fancy (fan) ----
  {
    name: 'fancy',
    aliases: ['fan', 'fancytext', 'stylish', 'fonts', 'fontstyles'],
    description: 'Show text in all 35 Unicode font styles',
    usage: '.fancy <text> | reply to fancy list with <number> or .fancy <number>',
    isFancySelectionMessage,
    async execute(sock, msg, args, extra) {
      const quotedText = getQuotedText(msg);
      // ── Mode 1: user replies to a fancy list with a single number
      const isFancyReply = isFancySelectionMessage(quotedText);
      const isSingleNum = args.length === 1 && /^\d+$/.test(args[0]);
      if (isFancyReply && isSingleNum) {
        await safeReact(extra, '⏳');
        const pick = parseInt(args[0], 10);
        // Scan quoted lines for the one that starts with *pick.*
        const quotedLines = quotedText.split('\n');
        const prefix = new RegExp(`^\\s*\\*${pick}\\.\\*`);
        const targetLine = quotedLines.find((line) => prefix.test(line));
        if (!targetLine) {
          const maxStyle =
            Object.keys(FONTS).filter((key) => key !== 'normal').length + COMBINING_STYLES.length;
          const hint = ` Pick a number between 1 and ${maxStyle}, replying to the list message that contains it.`;
          await safeReact(extra, '❌');
          return extra.reply(`❌ Style #${pick} not found.${hint}`);
        }
        const clean = extractStyledText(targetLine);
        await sendRawReply(sock, msg, extra, clean);
        await safeReact(extra, '✅');
        return;
      }
      // ── Mode 2: generate the full fancy list
      let input = args.join(' ').trim();
      if (!input && quotedText && !isFancyReply) {
        input = quotedText.trim();
      }
      if (!input)
        return extra.reply(
          '❌ Provide some text.\n\n' +
            'Example: *.fancy Hello World*\n' +
            'Or reply to any message with *.fancy*\n\n' +
            '_Then reply to the result with_ *.fancy <number>* _to pick one style._',
        );
      await safeReact(extra, '⏳');
      const lines = buildLines(input);
      const total = lines.length;
      const header =
        `✨ *Fancy Styles for:* _${input}_\n` + `━━━━━━━━━━━━━━━ (${total} styles)\n\n`;
      const footer =
        `\n━━━━━━━━━━━━━━━\n` + `_Reply to this message with_ *.fancy <number>* or <number>`;
      const fullText = header + lines.join('\n') + footer;
      const CHUNK_LIMIT = 60000;
      if (fullText.length <= CHUNK_LIMIT) {
        await sendRawReply(sock, msg, extra, fullText);
      } else {
        // Send header + as many lines as fit per chunk
        let buf = header;
        for (const line of lines) {
          if ((buf + line + '\n').length > CHUNK_LIMIT) {
            await sendRawReply(sock, msg, extra, buf.trimEnd());
            buf = '';
          }
          buf += line + '\n';
        }
        if (buf.trim()) await sendRawReply(sock, msg, extra, buf.trimEnd() + footer);
      }
      await safeReact(extra, '✅');
    },
  },

  // ---- .getpp (gp) ----
  {
    name: 'getpp',
    aliases: ['gp', 'getpic', 'getdp', 'profilepic', 'pp', 'pfp', 'getprofile'],
    description: 'Get profile picture of a user (works in DMs and groups, supports @lid)',
    usage: '.getpp <phone> | reply | tag | (no arg = your own)',
    async execute(sock, msg, args, extra) {
      try {
        let targetUser = null;
        const ctx =
          msg.message?.extendedTextMessage?.contextInfo ||
          msg.message?.imageMessage?.contextInfo ||
          msg.message?.videoMessage?.contextInfo ||
          {};
        // 1) Mention / tag
        if (Array.isArray(ctx.mentionedJid) && ctx.mentionedJid.length) {
          targetUser = ctx.mentionedJid[0];
        }
        // 2) Phone number / JID argument
        if (!targetUser && args && args.length && args[0] && !args[0].startsWith('@')) {
          targetUser = toJid(args[0]);
        }
        // 3) Reply to a message
        if (!targetUser && ctx.quotedMessage) {
          if (ctx.participant) {
            // Group: participant is the sender of the quoted message
            targetUser = ctx.participant;
          } else if (ctx.remoteJid && ctx.remoteJid.endsWith('@s.whatsapp.net')) {
            // DM: remoteJid is the other person's user JID (not a group)
            targetUser = ctx.remoteJid;
          }
        }
        // 4) Default — sender themselves
        if (!targetUser) {
          targetUser = extra.sender || msg.key.participant || msg.key.remoteJid;
        }
        if (!targetUser) {
          return extra.reply(
            '❌ Could not identify target user.\n\nUsage:\n• .getpp 254798570132\n• .getpp @user\n• Reply to a message with .getpp',
          );
        }
        const from = extra.from || msg.key.remoteJid;
        const groupMeta = extra.groupMetadata || null;
        const tag = displayUserTag(targetUser, groupMeta);
        let result;
        try {
          result = await tryFetchProfilePictureUrl(sock, targetUser, groupMeta);
        } catch (e) {
          const code = e?.output?.statusCode;
          const m = (e?.message || '').toLowerCase();
          if (code === 401 || m.includes('forbidden') || m.includes('unauthorized')) {
            return extra.reply(`❌ @${tag}'s profile picture is private.`);
          }
          if (
            code === 404 ||
            code === 500 ||
            m.includes('not found') ||
            m.includes('item-not-found')
          ) {
            return extra.reply(`❌ No profile picture set for @${tag}.`);
          }
          return extra.reply(`❌ Could not fetch profile picture for @${tag}.`);
        }
        if (!result || !result.url) {
          return extra.reply(`❌ No profile picture found for @${tag}.`);
        }
        let buffer;
        try {
          buffer = await downloadBuffer(result.url);
        } catch (dlErr) {
          return extra.reply(`❌ Failed to download profile picture for @${tag}. Try again later.`);
        }
        await sock.sendMessage(
          from,
          {
            image: buffer,
            caption: `👤 Profile picture of @${tag}`,
            mentions: [targetUser, result.jid].filter((v, i, a) => v && a.indexOf(v) === i),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        try {
          await extra.reply('❌ Profile picture not found for this user.');
        } catch (_) {}
      }
    },
  },

  // ---- .getsettings (gst) ----
  {
    name: 'getsettings',
    aliases: ['gst', 'settings', 'gsettings', 'setup', 'howtoset', 'botsettings'],
    description: 'Shows the current value of every bot and group setting',
    usage: '.getsettings settings',
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const isGroup = chatId.endsWith('@g.us');
        const p = database.getBotSetting('prefix');
        const footer = `> ᴘᴏᴡᴇʀᴇᴅ ʙʏ ${database.getBotSetting('botName')}`;
        const ownerNums = []
          .concat(database.getOwners() || [])
          .map((n) => String(n).replace(/\D/g, ''))
          .filter(Boolean);
        const ownerDigits = ownerNums[0] || '';
        const ownerName =
          (Array.isArray(database.getOwnerNames())
            ? database.getOwnerNames()[0]
            : database.getOwnerNames()) ||
          ownerDigits ||
          'N/A';
        const social = database.getSocialLinks ? database.getSocialLinks() : database.SOCIAL;
        const buttons = [
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: '👑 Contact Owner',
              url: ownerDigits ? `https://wa.me/${ownerDigits}` : 'https://wa.me',
            }),
          },
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: '🔗 GitHub Repo',
              url: social?.github || 'https://github.com/Vinpink2/June-X-Ultra',
            }),
          },
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: '📸 Instagram',
              url: social?.instagram || 'https://instagram.com',
            }),
          },
        ];
        // ── Read all live bot settings

        let botMode = '🌐 Public';
        try {
          botMode = require('../../utils/botMode').getModeLabel();
        } catch (_) {}
        let _pres = {
          pm: 'off',
          group: 'off',
        };
        try {
          _pres = require('../../utils/presenceSettings').getModes();
        } catch (_) {}
        const _presMap = {
          typing: '⌨️ typing',
          recording: '🎙️ recording',
          recordtype: '🎙️⌨️ record+type',
          off: 'off',
        };
        const _presLabel = (m) => _presMap[m] || m;
        const autoReadMode = database.getBotSetting('autoReadMode') || 'off';
        const autoReact = database.getBotSetting('autoReact') || false;
        const autoReactMode = database.getBotSetting('autoReactMode') || 'bot';
        const alwaysOnline = database.getBotSetting('alwaysOnline') || false;
        const selfMode = database.getBotSetting('selfMode') || false;
        const autoBio = database.getBotSetting('autoBio') || false;
        const autoDownloadStatus = database.getAutoDownloadStatusSettings();
        const autoDownload = autoDownloadStatus.enabled;
        const autoMediaModeRaw = String(
          database.getBotSetting('autoMediaDownloadMode') || '',
        ).toLowerCase();
        const autoMediaLegacy = Boolean(database.getBotSetting('autoMediaDownload'));
        const autoMediaMode = ['on', 'pm', 'groups'].includes(autoMediaModeRaw)
          ? autoMediaModeRaw
          : autoMediaLegacy
            ? 'on'
            : 'off';
        const menuSettings = database.getMenuSettings();
        const menuImage = database.getMenuImageSettings();
        const menuStyle = menuSettings.menuStyle;
        const fontStyle = database.getBotSetting('fontStyle') || 'normal';
        // Read receipts
        const readReceiptsVal = database.getBotSetting('readReceipts') || 'off';
        const rrLabel =
          {
            off: '🔵 off (blue ticks)',
            on: '⚪ on (grey ticks)',
            contacts: '👥 contacts only',
          }[readReceiptsVal] || readReceiptsVal;
        // Status automations
        const s = database.loadSettings ? database.loadSettings() : {};
        const asvEnabled = s.enabled ?? database.getBotSetting('autoStatusView') ?? false;
        const asvReact = s.react ?? database.getBotSetting('autoStatusReact') ?? false;
        const asvEmoji = s.emoji ?? database.getBotSetting('autoStatusEmoji') ?? '💙';
        const asvPool = s.emojiPool ?? database.getBotSetting('autoStatusEmojiPool') ?? [];
        const asvRandom = s.randomEmoji ?? database.getBotSetting('autoStatusRandomEmoji') ?? false;
        const emojiDisplay =
          asvRandom && asvPool.length ? `random pool: ${asvPool.join(' ')}` : asvEmoji;
        // Bot protections
        const antibug = database.getBotSetting('antibug') || false;
        const antibugAction = database.getBotSetting('antibugAction') || 'delete';
        // These anti-feature values are authoritative SQLite bot settings.
        // There is intentionally no config.js or data/*.json fallback.
        const antideleteMode = database.getAntideleteMode();
        const antieditMode = database.getAntieditMode();
        const antidelStOn = database.isAntideleteStatusEnabled();
        const anticallOn = database.getBotSetting('anticall') || false;
        const anticallAction = database.getBotSetting('anticallAction') || 'decline';
        // ── Build flat bot settings list (blue diamonds)

        let text =
          `*CURRENT BOT SETTINGS*\n\n` +
          `🔹 *prefix* : ${p}\n` +
          `🔹 *owner* : ${ownerName}\n` +
          `🔹 *githublink* : ${social?.github || 'not set'}\n` +
          `🔹 *instagramlink* : ${social?.instagram || 'not set'}\n` +
          `🔹 *timezone* : ${database.getTimeZone()}\n` +
          `🔹 *botname* : ${database.getBotSetting('botName')}\n` +
          `🔹 *botmode* : ${botMode}\n` +
          `🔹 *selfmode* : ${flag(selfMode)}\n` +
          `🔹 *alwaysonline* : ${flag(alwaysOnline)}\n` +
          `🔹 *presence (pm)*     : ${_presLabel(_pres.pm)}\n` +
          `🔹 *presence (group)*  : ${_presLabel(_pres.group)}\n` +
          `🔹 *readreceipts* : ${rrLabel}\n` +
          `🔹 *autoread* : ${autoReadMode}\n` +
          `🔹 *autoreact* : ${flag(autoReact)}${autoReact ? ` — ${autoReactMode}` : ''}\n` +
          `🔹 *autobio* : ${flag(autoBio)}\n` +
          `🔹 *autodownload* : ${flag(autoDownload)}${autoDownload ? ` — ${autoDownloadStatus.mode}` : ''}\n` +
          `🔹 *automedia* : ${autoMediaMode === 'off' ? '❌' : '✅'} — ${autoMediaMode}\n` +
          `🔹 *autostatusview* : ${flag(asvEnabled)}\n` +
          `🔹 *autostatusreact* : ${flag(asvReact)}\n` +
          `🔹 *autostatusemoji* : ${emojiDisplay}\n` +
          `🔹 *antideletestatus* : ${flag(antidelStOn)}\n` +
          `🔹 *antibug* : ${flag(antibug)}${antibug ? ` — ${antibugAction}` : ''}\n` +
          `🔹 *antidelete* : ${antideleteMode}\n` +
          `🔹 *antiedit* : ${antieditMode}\n` +
          `🔹 *anticall* : ${flag(anticallOn)}${anticallOn ? ` — ${anticallAction}` : ''}\n` +
          `🔹 *menustyle* : ${menuStyle}\n` +
          `🔹 *menumemory* : ${flag(menuSettings.showMemory)}\n` +
          `🔹 *menuuptime* : ${flag(menuSettings.showUptime)}\n` +
          `🔹 *menucommands* : ${flag(menuSettings.showPluginCount)}\n` +
          `🔹 *menuprogress* : ${flag(menuSettings.showProgressBar)}\n` +
          `🔹 *menuimage* : ${menuImage.custom ? 'custom (SQLite)' : 'bundled default'}\n` +
          `🔹 *fontstyle* : ${fontStyle}\n`;
        // ── Group settings (only when run in a group) — yellow diamonds ───

        if (isGroup) {
          let groupName = 'This Group';
          try {
            const meta = await sock.groupMetadata(chatId);
            groupName = meta?.subject || 'This Group';
          } catch (_) {}
          const gs = database.getGroupSettings(chatId);
          const antiTagAdmins = database.getAntiTagAdminsSettings(chatId);
          const act = (key) => (gs[key] ? ` — ${gs[key]}` : '');
          text +=
            `\n*GROUP: ${groupName}*\n\n` +
            `🔸 *antilink* : ${flag(gs.antilink)}${act('antilinkAction')}\n` +
            `🔸 *antitag* : ${flag(gs.antitag)}${act('antitagAction')}\n` +
            `🔸 *antitagadmins* : ${flag(antiTagAdmins.enabled)}${antiTagAdmins.enabled ? ` — ${antiTagAdmins.action}` : ''}\n` +
            `🔸 *antiimage* : ${flag(gs.antiimage)}${act('antiimageAction')}\n` +
            `🔸 *antisticker* : ${flag(gs.antisticker)}${act('antistickerAction')}\n` +
            `🔸 *antiaudio* : ${flag(gs.antiaudio)}${act('antiaudioAction')}\n` +
            `🔸 *antigif* : ${flag(gs.antigif)}${act('antigifAction')}\n` +
            `🔸 *anticontact* : ${flag(gs.anticontact)}${act('anticontactAction')}\n` +
            `🔸 *antibadword* : ${flag(gs.antibadword)}${act('antibadwordAction')}\n` +
            `🔸 *antigroupcall* : ${flag(gs.antigroupcall)}${act('antigroupcallAction')}\n` +
            `🔸 *antiforward* : ${flag(gs.antiforward)}\n` +
            `🔸 *antibot* : ${flag(gs.antibot)}\n` +
            `🔸 *antivideo* : ${flag(gs.antivideo)}\n` +
            `🔸 *antidemote* : ${flag(gs.antidemote)}\n` +
            `🔸 *antipromote* : ${flag(gs.antipromote)}\n` +
            `🔸 *antikickall* : ${flag(gs.antikickall)}\n` +
            `🔸 *antigroupmention* : ${flag(gs.antigroupmention)}${act('antigroupmentionAction')}\n` +
            `🔸 *antigroupstatus* : ${flag(gs.antigroupstatus)}${act('antigroupstatusAction')}\n` +
            `🔸 *antispam* : ${flag(gs.antiSpam)}${gs.antiSpam ? ` — ${gs.antiSpamLimit || 5} msgs/${gs.antiSpamWindow || 5}s → ${gs.antiSpamAction || 'delete'}` : ''}\n` +
            `🔸 *welcome* : ${flag(gs.welcome)}\n` +
            `🔸 *goodbye* : ${flag(gs.goodbye)}\n` +
            `🔸 *chatbot* : ${flag(gs.chatbot)}\n` +
            `🔸 *autosticker* : ${flag(gs.autosticker)}\n` +
            `🔸 *nsfw* : ${flag(gs.nsfw)}\n`;
        }
        if (getsettingsSendButtons)
          try {
            await getsettingsSendButtons(
              sock,
              chatId,
              {
                text,
                footer,
                buttons,
              },
              {
                quoted: msg,
              },
            );
          } catch (buttonError) {
            // Interactive message internals can lag behind a newer
            // Baileys release. The settings report must remain usable even
            // when they are unavailable.
            console.error('getsettings interactive buttons unavailable:', buttonError.message);
            await sock.sendMessage(
              chatId,
              {
                text,
                footer,
              },
              {
                quoted: msg,
              },
            );
          }
        else {
          await sock.sendMessage(
            chatId,
            {
              text: `${text}\n\n${footer}`,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('getsettings error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .google (g) ----
  {
    name: 'google',
    aliases: ['g', 'search', 'gsearch', 'websearch'],
    description: 'Search Google and get top results',
    usage: '.google <query>',
    async execute(sock, msg, args, extra) {
      const query = args.join(' ').trim();
      if (!query)
        return extra.reply(
          '❌ *Please provide a search query*\n\n' +
            '*Usage:* .google <query>\n' +
            '*Example:* .google How to learn JavaScript',
        );
      await react(sock, msg, '🔍');
      await extra.reply('⏳ *Searching Google...*');
      try {
        const data = await fetchJSON(`${BASE}${encodeURIComponent(query)}`);
        if (!data.success || !data.results?.length) {
          await react(sock, msg, '❌');
          return extra.reply(`❌ No results found for *"${query}"*`);
        }
        const results = data.results.slice(0, 5);
        let text =
          `🔍 *Google Search*\n` +
          `📝 Query: *${query}*\n` +
          `📊 Showing top *${results.length}* results\n\n` +
          `━━━━━━━━━━━━━━━━━━\n\n`;
        results.forEach((r, i) => {
          text +=
            `*${i + 1}. ${r.title || 'No Title'}*\n` +
            `📄 ${r.description || r.snippet || 'No description available.'}\n` +
            `🔗 ${r.url || r.link || 'N/A'}\n\n`;
        });
        text += `━━━━━━━━━━━━━━━━━━\n_Powered by Google Search_`;
        await send(sock, msg, text);
        await react(sock, msg, '✅');
      } catch (err) {
        console.error('[google]', err.message);
        await react(sock, msg, '❌');
        extra.reply('❌ Search failed. Please try again later.');
      }
    },
  },

  // ---- .image2 (img2) ----
  {
    name: 'image2',
    aliases: ['img2', 'imagesearch2', 'gimage', 'gimages'],
    description: 'Search Google Images and get top result',
    usage: '.image2 image <query>',
    async execute(sock, msg, args, extra) {
      const query = args.join(' ').trim();
      if (!query)
        return extra.reply(
          '❌ *Please provide a search query*\n\n' +
            '*Usage:* .image <query>\n' +
            '*Example:* .image sunset over mountains',
        );
      await react(sock, msg, '🖼️');
      await extra.reply('⏳ *Searching Google Images...*');
      try {
        const data = await fetchJSON(
          `https://api.giftedtech.co.ke/api/search/googleimagesearch?apikey=gifted&q=${encodeURIComponent(query)}`,
        );
        if (!data.success || !data.results?.length) {
          await react(sock, msg, '❌');
          return extra.reply(`❌ No images found for *"${query}"*`);
        }
        const images = data.results.slice(0, 4);
        let sent = 0;
        for (const img of images) {
          const url = img.image || img.url || img.thumbnail;
          if (!url) continue;
          try {
            await sock.sendMessage(
              msg.key.remoteJid,
              {
                image: {
                  url,
                },
                caption:
                  sent === 0
                    ? `🖼️ *Google Images*\n🔍 Query: *${query}*\n\n_Result ${sent + 1} of ${images.length}_`
                    : `_Result ${sent + 1} of ${images.length}_`,
                // Album: common footer on the first image only.
                ...(sent > 0 ? { __skipCommonFooter: true } : {}),
              },
              {
                quoted: sent === 0 ? msg : undefined,
              },
            );
            sent++;
          } catch {
            // skip broken image URLs silently
          }
        }
        if (sent === 0) {
          await react(sock, msg, '❌');
          return extra.reply('❌ Could not load any images. Please try again.');
        }
        await react(sock, msg, '✅');
      } catch (err) {
        console.error('[image]', err.message);
        await react(sock, msg, '❌');
        extra.reply('❌ Image search failed. Please try again later.');
      }
    },
  },

  // ---- .define (dict) ----
  {
    name: 'define',
    aliases: ['dict', 'meaning', 'definition', 'dictionary'],
    description: 'Search Google for the definition of a word',
    usage: '.define <word>',
    async execute(sock, msg, args, extra) {
      const word = args.join(' ').trim();
      if (!word)
        return extra.reply(
          '❌ *Please provide a word*\n\n' +
            '*Usage:* .define <word>\n' +
            '*Example:* .define photosynthesis',
        );
      await react(sock, msg, '📖');
      try {
        // Use free dictionary API
        const data = await fetchJSON(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
        );
        if (!Array.isArray(data) || !data.length) {
          await react(sock, msg, '❌');
          return extra.reply(`❌ No definition found for *"${word}"*`);
        }
        const entry = data[0];
        const phonetic = entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || '';
        let text = `📖 *${entry.word}* ${phonetic ? `_(${phonetic})_` : ''}\n\n`;
        entry.meanings?.slice(0, 3).forEach((m) => {
          text += `🔹 *${m.partOfSpeech}*\n`;
          m.definitions?.slice(0, 2).forEach((d, i) => {
            text += `   ${i + 1}. ${d.definition}\n`;
            if (d.example) text += `   _"${d.example}"_\n`;
          });
          if (m.synonyms?.length) {
            text += `   ✅ Synonyms: ${m.synonyms.slice(0, 5).join(', ')}\n`;
          }
          if (m.antonyms?.length) {
            text += `   ❌ Antonyms: ${m.antonyms.slice(0, 5).join(', ')}\n`;
          }
          text += '\n';
        });
        text += `━━━━━━━━━━━━━━━━━━\n_Powered by Free Dictionary API_`;
        await send(sock, msg, text);
        await react(sock, msg, '✅');
      } catch (err) {
        console.error('[define]', err.message);
        await react(sock, msg, '❌');
        extra.reply('❌ Definition lookup failed. Please try again later.');
      }
    },
  },

  // ---- .news2 (n2) ----
  {
    name: 'news2',
    aliases: ['n2', 'gnews', 'latestnews', 'headlines'],
    description: 'Search Google News for latest articles',
    usage: '.news2 news <topic>',
    async execute(sock, msg, args, extra) {
      const query = args.join(' ').trim();
      if (!query)
        return extra.reply(
          '❌ *Please provide a news topic*\n\n' +
            '*Usage:* .news <topic>\n' +
            '*Example:* .news Kenya elections',
        );
      await react(sock, msg, '📰');
      await extra.reply('⏳ *Fetching latest news...*');
      try {
        const data = await fetchJSON(
          `https://api.giftedtech.co.ke/api/search/googlenews?apikey=gifted&q=${encodeURIComponent(query)}`,
        );
        if (!data.success || !data.results?.length) {
          await react(sock, msg, '❌');
          return extra.reply(`❌ No news found for *"${query}"*`);
        }
        const articles = data.results.slice(0, 5);
        let text = `📰 *Google News*\n` + `🔍 Topic: *${query}*\n\n` + `━━━━━━━━━━━━━━━━━━\n\n`;
        articles.forEach((a, i) => {
          text +=
            `*${i + 1}. ${a.title || 'No Title'}*\n` +
            `🗞️ ${a.source || 'Unknown Source'}\n` +
            `📅 ${a.date || a.published || 'N/A'}\n` +
            `🔗 ${a.url || a.link || 'N/A'}\n\n`;
        });
        text += `━━━━━━━━━━━━━━━━━━\n_Powered by Google News_`;
        await send(sock, msg, text);
        await react(sock, msg, '✅');
      } catch (err) {
        console.error('[news]', err.message);
        await react(sock, msg, '❌');
        extra.reply('❌ News search failed. Please try again later.');
      }
    },
  },

  // ---- .groupinfo (gi) ----
  {
    name: 'groupinfo',
    aliases: ['gi', 'ginfo', 'gcinfo'],
    description: 'Show group information',
    usage: '.groupinfo',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const metadata = extra.groupMetadata;
        const admins = metadata.participants.filter(
          (p) => p.admin === 'admin' || p.admin === 'superadmin',
        );
        const members = metadata.participants.filter((p) => !p.admin);
        let text = `📋 *GROUP INFORMATION*\n\n`;
        text += `🏷️ Name: ${metadata.subject}\n`;
        text += `🆔 ID: ${metadata.id}\n`;
        text += `👥 Members: ${metadata.participants.length}\n`;
        text += `👑 Admins: ${admins.length}\n`;
        text += `📝 Description: ${metadata.desc || 'No description'}\n`;
        text += `🔒 Restricted: ${metadata.restrict ? 'Yes' : 'No'}\n`;
        text += `📢 Announce: ${metadata.announce ? 'Yes' : 'No'}\n`;
        text += `📅 Created: ${new Date(metadata.creation * 1000).toLocaleDateString()}\n\n`;
        text += `👑 *Admins:*\n`;
        admins.forEach((admin, index) => {
          text += `${index + 1}. @${admin.id.split('@')[0]}\n`;
        });
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: admins.map((a) => a.id),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .groupstats (msgs) ----
  {
    name: 'groupstats',
    aliases: ['msgs', 'stats', 'leaderboard', 'gstats', 'topmembers', 'messagestats', 'chatstats'],
    description: "Show today's group chat statistics",
    usage: '.groupstats',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const from = extra.from;
        const stats = getStats(from);
        if (!stats) return extra.reply('📊 No activity recorded today.');
        const { total, users } = stats;
        // top members
        const sortedUsers = Object.entries(users)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5);
        let topText = sortedUsers.length
          ? sortedUsers
              .map(([id, count], i) => `${i + 1}) @${id.split('@')[0]} — ${count} msgs`)
              .join('\n')
          : 'No active users yet.';
        const text = `
📊 *Group Stats — Today*

📌 *Total Messages:* ${total}

👥 *Top Active Members:*
${topText}

Type .myactivity to see your stats.
`.trim();
        await sock.sendMessage(
          from,
          {
            text,
            mentions: sortedUsers.map((u) => u[0]),
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[groupstats cmd] error:', err);
        extra.reply('❌ Error loading stats.');
      }
    },
  },

  // ---- .help ----
  {
    name: 'help',
    aliases: ['commands', 'cmdhelp', 'helpcmd'],
    description: 'Show help for a command',
    usage: '.help [command]',
    async execute(sock, msg, args, extra) {
      const prefix = typeof extra?.prefix === 'string' && extra.prefix ? extra.prefix : '.';
      const commands = extra?.commands instanceof Map ? extra.commands : loadCommands();
      const wanted = args?.[0] ? String(args[0]).toLowerCase().replace(/^\.+/, '') : null;
      if (!wanted) {
        const chunks = buildCommandListChunks(commands, {
          prefix,
        });
        for (let i = 0; i < chunks.length; i++) {
          await sock.sendMessage(
            extra.from,
            {
              text: chunks[i],
            },
            i === 0
              ? {
                  quoted: msg,
                }
              : {},
          );
        }
        return;
      }
      const cmd = commands.get(wanted);
      if (cmd) {
        const text =
          typeof formatCommandHelp === 'function'
            ? formatCommandHelp(cmd, prefix)
            : fallbackHelp(cmd, prefix);
        return extra.reply(text);
      }
      if (listCategories(commands).includes(wanted)) {
        const chunks = buildCommandListChunks(commands, {
          prefix,
          category: wanted,
        });
        for (let i = 0; i < chunks.length; i++) {
          await sock.sendMessage(
            extra.from,
            {
              text: chunks[i],
            },
            i === 0
              ? {
                  quoted: msg,
                }
              : {},
          );
        }
        return;
      }
      return extra.reply(
        `Command not found: ${wanted}\n` +
          `Use ${prefix}menu to see all commands.\n` +
          `Example: ${prefix}help w`,
      );
    },
  },

  // ---- .img ----
  {
    name: 'img',
    aliases: ['image', 'images', 'imgsearch', 'picsearch'],
    description: 'Search and send images from the web',
    usage: '.img <query> [limit]',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      if (!args.length) {
        return extra.reply(
          `🖼️ *Image Search*\n\n` +
            `*Usage:*\n` +
            `• \`.img zoo\` — search + send ${DEFAULT_LIMIT} images\n` +
            `• \`.img zoo 8\` — search + send up to 8 images (max ${MAX_LIMIT})`,
        );
      }
      let limit = DEFAULT_LIMIT;
      const lastArg = args[args.length - 1];
      if (/^\d+$/.test(lastArg)) {
        limit = Math.min(Math.max(parseInt(lastArg, 10), 1), MAX_LIMIT);
        args = args.slice(0, -1);
      }
      const query = args.join(' ').trim();
      if (!query) {
        return extra.reply('🖼️ Provide a search term.\nExample: `.img zoo`');
      }
      if (query.length > 100) {
        return extra.reply('📝 Search term too long! Max 100 chars.');
      }
      await imageReact(sock, from, msg.key, '🖼️');
      let images;
      try {
        images = await searchImages(query, limit);
      } catch (e) {
        console.error('[img]', e.message);
        await imageReact(sock, from, msg.key, '❌');
        return extra.reply(`❌ Search failed: ${e.message}`);
      }
      let sent = 0;
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        try {
          const buffer = await downloadImage(img.url);
          await sock.sendMessage(
            from,
            {
              image: buffer,
              // Album: footer caption on the first image only, not
              // repeated under every image.
              ...(i > 0 ? { __skipCommonFooter: true } : {}),
            },
            {
              quoted: msg,
            },
          );
          sent++;
          if (i < images.length - 1) await imageSleep(SEND_DELAY);
        } catch (e) {
          console.error('[img] send error:', e.message);
          // Skip this image and continue
          continue;
        }
      }
      if (sent === 0) {
        await imageReact(sock, from, msg.key, '❌');
        return await sock.sendMessage(
          from,
          {
            text: `🚫 Failed to download any images.`,
          },
          {
            quoted: msg,
          },
        );
      }
      await imageReact(sock, from, msg.key, '✅');
    },
  },

  // ---- .inviteinfo (ii) ----
  {
    name: 'inviteinfo',
    aliases: ['ii', 'inspect', 'gclinkinfo', 'linkinfo', 'linkpreview'],
    description: 'Preview a group from its invite link without joining',
    usage: '.inviteinfo https://chat.whatsapp.com/XXXX',
    async execute(sock, msg, args, extra) {
      const blob = [(args || []).join(' '), inviteinfoGetQuotedText(msg)].filter(Boolean).join(' ');
      const code = extractInviteCode(blob);
      if (!code) {
        return extra.reply(
          `🔎 *Invite Info*\n\n` +
            `Usage: .inviteinfo https://chat.whatsapp.com/XXXX\n` +
            `Or reply to a message that contains the link.\n\n` +
            `_Does not join the group._`,
        );
      }
      try {
        if (extra.react) await extra.react('🔎').catch(() => {});
        const info = await sock.groupGetInviteInfo(code);
        const tz = database.getTimeZone();
        const ownerJid = await preferPn(sock, info.owner, info.ownerPn);
        const subjectOwner = await preferPn(sock, info.subjectOwner, info.subjectOwnerPn);
        const lines = [
          `┏━━『 INVITE INFO 』━━`,
          ``,
          `🔸 Name     : ${info.subject || 'Unknown'}`,
          `🔸 ID       : ${info.id || 'Unknown'}`,
          `🔸 Members  : ${info.size ?? (info.participants || []).length}`,
          `🔸 Created  : ${formatWhen(info.creation, tz)}`,
          `🔸 Owner    : ${ownerJid ? '@' + displayId(ownerJid) : 'Unknown'}`,
        ];
        if (subjectOwner) lines.push(`🔹 Named by : @${displayId(subjectOwner)}`);
        lines.push(`🔹 Announce : ${info.announce ? 'admins only' : 'everyone'}`);
        lines.push(`🔹 Locked   : ${info.restrict ? 'admins change info' : 'anyone can change'}`);
        lines.push(`🔹 Join ask : ${info.joinApprovalMode ? 'approval required' : 'open'}`);
        lines.push(`🔹 Add mode : ${info.memberAddMode ? 'any member' : 'admins only'}`);
        if (info.isCommunity) lines.push(`🔹 Type     : community`);
        if (info.linkedParent) lines.push(`🔹 Parent   : ${info.linkedParent}`);
        if (info.ephemeralDuration) {
          const hours = Math.round(info.ephemeralDuration / 3600);
          lines.push(`🔸 Disappear : ${hours}h`);
        }
        if (info.desc) {
          const desc = String(info.desc).trim();
          lines.push(``);
          lines.push(`┃ Description`);
          lines.push(desc.length > 400 ? `${desc.slice(0, 400)}…` : desc);
        }
        lines.push(``);
        lines.push(`🔹 Link     : https://chat.whatsapp.com/${code}`);
        lines.push(``);
        lines.push(`┗━━━━━━━━━━━━━━━━`);
        const mentions = [ownerJid, subjectOwner].filter(Boolean);
        await sock.sendMessage(
          extra.from,
          {
            text: lines.join('\n'),
            mentions,
          },
          {
            quoted: msg,
          },
        );
        if (extra.react) await extra.react('✅').catch(() => {});
      } catch (error) {
        console.error('[inviteinfo]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        const expired = /404|not-found|gone|invalid|item-not-found/i.test(error.message || '');
        await extra.reply(
          expired
            ? '❌ That invite link is invalid or has been reset.'
            : `❌ Could not read invite: ${error.message}`,
        );
      }
    },
  },

  // ---- .lid ----
  {
    name: 'lid',
    aliases: ['lidinfo', 'pn2lid', 'resolve', 'lidcheck'],
    description: 'Resolve WhatsApp phone number ↔ LID',
    usage: '.lid [@user | number | reply]',
    async execute(sock, msg, args, extra) {
      const input = collectInput(msg, args, extra, sock);
      // ✅ FIX: Ask for target instead of defaulting to bot
      if (input.hint === 'need-target') {
        return extra.reply(
          `🆔 *LID Resolver — No Target*\n\n` +
            `Provide a target to resolve:\n\n` +
            `Usage:\n` +
            `  .lid @user\n` +
            `  .lid 2348072642047\n` +
            `  .lid 233256100331525@lid\n` +
            `  reply + .lid`,
        );
      }
      if (input.hint === 'arg-unknown') {
        return extra.reply(
          `🆔 *LID Resolver*\n\n` +
            `Could not parse: *${input.raw}*\n\n` +
            `Usage:\n` +
            `  .lid @user\n` +
            `  .lid 2348072642047\n` +
            `  .lid 233256100331525@lid\n` +
            `  reply + .lid`,
        );
      }
      try {
        if (extra.react) await extra.react('🆔').catch(() => {});
        const pair = await resolvePair(sock, extra, input);
        const source = pair.sources.length ? pair.sources.join(' · ') : input.hint || 'none';
        const lines = [
          `┏━━『 LID MAP 』━━`,
          ``,
          `🔶 Target  : ${input.raw}`,
          `🔶 Phone   : ${pair.pn || 'not cached'}`,
          `🔶 LID     : ${pair.lid || 'not cached'}`,
          `🔶 Source  : ${source}`,
          ``,
          `┗━━━━━━━━━━━━━━━━`,
        ];
        if (!pair.pn && pair.lid) {
          lines.splice(
            lines.length - 2,
            0,
            `_PN is only known after WhatsApp has seen this user._`,
          );
        }
        if (extra.react) await extra.react(pair.pn || pair.lid ? '✅' : '⚠️').catch(() => {});
        await extra.reply(lines.join('\n'));
      } catch (error) {
        console.error('[lid]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        await extra.reply(`❌ LID lookup failed: ${error.message}`);
      }
    },
  },

  // ---- .menu ----
  {
    name: 'menu',
    aliases: ['menulist', 'fullmenu', 'cmds'],
    description: 'Show all available commands',
    usage: '.menu',
    async execute(sock, msg, args, extra) {
      try {
        const commands = loadCommands();
        const categories = {};
        let uniqueCount = 0;
        commands.forEach((cmd, name) => {
          if (cmd.name === name) {
            if (!categories[cmd.category]) categories[cmd.category] = [];
            categories[cmd.category].push(cmd);
            uniqueCount++;
          }
        });
        const menustyle = getMenuStyle();
        // ── Loading message
        const loadingMsg = await sock.sendMessage(
          extra.from,
          {
            text: applyFont('⏳ Loading....'),
            __keepFancy: true,
          },
          {
            quoted: msg,
          },
        );
        const markDone = () =>
          sock
            .sendMessage(extra.from, {
              text: applyFont(`_${database.getBotSetting('botName')}..._`),
              edit: loadingMsg.key,
            })
            .catch(() => {});
        const msgTimestamp = msg.messageTimestamp ? msg.messageTimestamp * 1000 : Date.now();
        const speedMs = Date.now() - msgTimestamp;
        const menulist = buildMenuText(categories, extra, uniqueCount, speedMs);
        const tylorkids = getThumbnail();
        const botname = database.getBotSetting('botName') || 'June Ultra';
        const ownername =
          (Array.isArray(database.getOwnerNames())
            ? database.getOwnerNames()[0]
            : database.getOwnerNames()) || 'Bot Owner';
        const social = database.getSocialLinks ? database.getSocialLinks() : database.SOCIAL;
        const plink = social?.github || 'https://github.com';
        const chatId = extra.from;
        const socialFooter = `\n\n🔗 *GitHub:* ${plink}\n📸 *Instagram:* ${social?.instagram || 'https://instagram.com'}`;
        const fullMenu = applyFont(
          menulist + socialFooter + `\n> ${database.getBotSetting('botName')}`,
        );
        // Styles 2 & 3: menu body only, the "Powered by" footer is the sole footer
        const plainMenu = applyFont(menulist);
        const supreme = `Powered by ${ownername}`;
        if (menustyle === '1') {
          // ── Document carrying the menu, logo as the document thumbnail ──
          // The ad-reply card is gone here for the same reason as style 3: it is
          // WhatsApp's advertising construct, and document + externalAdReply is
          // accepted by the server and then never rendered for the recipient.
          // A real `jpegThumbnail` on the document gives the same logo preview.
          // `fileLength` is gone too: it declared ~9.9 MB for a PNG of a few KB,
          // which is why the download broke for anyone who tapped it.
          await sock.sendMessage(
            chatId,
            {
              document: {
                url: 'https://i.ibb.co/2W0H9Jq/avatar-contact.png',
              },
              caption: fullMenu,
              mimetype: 'application/zip',
              fileName: `${botname}.zip`,
              ...(Buffer.isBuffer(tylorkids)
                ? {
                    jpegThumbnail: tylorkids,
                  }
                : {}),
              contextInfo: {
                mentionedJid: [extra.sender],
              },
              __keepFancy: true,
            },
            {
              quoted: msg,
            },
          );
          await markDone();
        } else if (menustyle === '2') {
          // ── Text only + cta_url (Open Repo) button, "Powered by" footer only ──
          const repoUrl = social?.github || 'https://github.com';
          try {
            await sendButtons(
              sock,
              chatId,
              {
                text: plainMenu,
                footer: supreme,
                mentions: [extra.sender],
                __keepFancy: true,
                buttons: [
                  {
                    name: 'cta_url',
                    buttonParamsJson: JSON.stringify({
                      display_text: '🔗 𝙾𝙿𝙴𝙽 𝚁𝙴𝙿𝙾',
                      url: repoUrl,
                    }),
                  },
                ],
              },
              {
                quoted: msg,
              },
            );
          } catch {
            // Fallback: plain text if buttons fail
            await sock.sendMessage(
              chatId,
              {
                text: plainMenu,
                footer: supreme,
                mentions: [extra.sender],
                __keepFancy: true,
              },
              {
                quoted: msg,
              },
            );
          }
          await markDone();
        } else if (menustyle === '3') {
          // ── Text + image header + cta_url (Open Repo) + ping button, "Powered by" footer only ──
          const prefix = database.getBotSetting('prefix') || '.';
          const repoUrl = social?.github || 'https://github.com';
          // The ad-reply card is deliberately absent from this payload: WhatsApp
          // classifies an externalAdReply as an advertisement, and once the message
          // is interactive too it is rendered as the "secure service from Meta"
          // notice instead of the menu. Confirmed by A/B test — with the card the
          // menu never arrived outside the owner DM, without it it lands everywhere.
          // Do not "restore" it here. A plain link in the text gives the same
          // preview effect without the business classification.
          await sendButtons(
            sock,
            chatId,
            {
              image: tylorkids
                ? {
                    buffer: tylorkids,
                    mimetype: 'image/jpeg',
                  }
                : undefined,
              text: plainMenu,
              footer: supreme,
              mentions: [extra.sender],
              __keepFancy: true,
              buttons: [
                {
                  name: 'cta_url',
                  buttonParamsJson: JSON.stringify({
                    display_text: '🔗 𝙾𝙿𝙴𝙽 𝚁𝙴𝙿𝙾',
                    url: repoUrl,
                  }),
                },
                {
                  id: `${prefix}ping`,
                  text: '📍 𝙿𝙸𝙽𝙶',
                },
              ],
            },
            {
              quoted: msg,
            },
          );
          await markDone();
        } else if (menustyle === '4') {
          await sock.sendMessage(
            chatId,
            {
              image: tylorkids || {
                url: 'https://i.ibb.co/2W0H9Jq/avatar-contact.png',
              },
              caption: fullMenu,
              mentions: [extra.sender],
              __keepFancy: true,
            },
            {
              quoted: msg,
            },
          );
          await markDone();
        } else if (menustyle === '5') {
          try {
            // relayMessage ignores `quoted`, and generateWAMessageFromContent does
            // not reliably inject it through the viewOnceMessage wrapper, so the
            // quote is built explicitly inside interactiveMessage.contextInfo.
            const quotedContext = {
              stanzaId: msg.key.id,
              participant: msg.key.participant || msg.key.remoteJid,
              remoteJid: msg.key.remoteJid,
              quotedMessage: msg.message,
              mentionedJid: [extra.sender],
            };
            const massage = generateWAMessageFromContent(
              chatId,
              {
                viewOnceMessage: {
                  message: {
                    interactiveMessage: {
                      body: {
                        text: null,
                      },
                      footer: {
                        text: fullMenu,
                      },
                      nativeFlowMessage: {
                        buttons: [
                          {
                            text: null,
                          },
                        ],
                      },
                      contextInfo: quotedContext,
                    },
                  },
                },
              },
              {
                quoted: msg,
                userJid: sock.user?.id,
              },
            );
            await sock.relayMessage(chatId, massage.message, {
              messageId: massage.key.id,
            });
            await markDone();
          } catch {
            await sock.sendMessage(
              chatId,
              {
                text: fullMenu,
                mentions: [extra.sender],
                __keepFancy: true,
              },
              {
                quoted: msg,
              },
            );
            await markDone();
          }
        } else if (menustyle === '6') {
          // ── Official Baileys payment-request menu
          // Uses the upstream @whiskeysockets/baileys sendMessage form
          // { text, requestPaymentFrom, amount1000, currencyCodeIso4217,
          //   expiryTimestamp }, which Baileys converts to proto
          // requestPaymentMessage with the menu text as the payment note.
          // Amount/currency: MENU_PAYMENT_AMOUNT / MENU_PAYMENT_CURRENCY
          // env vars (defaults 1 USD; see utils/menuPayment.js).
          // Known WhatsApp limitation: on personal numbers the payment
          // note may not render / amount may show unavailable. That is
          // accepted for this style; if the send itself throws, the full
          // menu is sent as normal text so it still lands.
          let normalizedSender = null;
          try {
            normalizedSender = require('../../utils/jidHelper').normalizeJidWithLid(extra.sender);
          } catch {
            /* fall back to the raw candidates below */
          }
          const requestPaymentFrom = resolveRequestPaymentFrom([
            msg.key?.participantAlt,
            msg.key?.remoteJidAlt,
            normalizedSender,
            extra.sender,
            msg.key?.participant,
            msg.key?.remoteJid,
          ]);
          await sendPaymentMenu(
            sock,
            chatId,
            {
              text: fullMenu,
              requestPaymentFrom,
            },
            {
              quoted: msg,
            },
            {
              text: fullMenu,
              mentions: [extra.sender],
              __keepFancy: true,
            },
          );
          await markDone();
        } else {
          await sock.sendMessage(
            chatId,
            {
              text: fullMenu,
              mentions: [extra.sender],
              __keepFancy: true,
            },
            {
              quoted: msg,
            },
          );
          await markDone();
        }
      } catch (error) {
        console.error('Menu error:', error);
        await extra.reply({
          text: `❌ Error: ${error.message}`,
          __keepFancy: true,
        });
      }
    },
  },

  // ---- .myactivity (rank) ----
  {
    name: 'myactivity',
    aliases: ['rank', 'mystats', 'mymsgs', 'myrank'],
    description: 'Check your activity stats for today',
    usage: '.myactivity',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const from = extra.from;
        const sender = extra.sender;
        const stats = getStats(from);
        if (!stats || !stats.users || !stats.users[sender]) {
          return extra.reply("📊 You haven't sent any messages today yet!");
        }
        const userCount = stats.users[sender];
        const totalMessages = stats.total;
        const percentage = ((userCount / totalMessages) * 100).toFixed(1);
        // Calculate rank
        const sortedUsers = Object.entries(stats.users).sort((a, b) => b[1] - a[1]);
        const rank = sortedUsers.findIndex(([id]) => id === sender) + 1;
        const text = `
📊 *Your Activity Today*

👤 *User:* @${sender.split('@')[0]}
📝 *Messages Sent:* ${userCount}
📈 *Your Share:* ${percentage}%
🏆 *Rank:* #${rank} of ${sortedUsers.length}

Keep chatting! 💬
`.trim();
        await sock.sendMessage(
          from,
          {
            text,
            mentions: [sender],
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[myactivity cmd] error:', err);
        extra.reply('❌ Error loading your activity stats.');
      }
    },
  },

  // ---- .owner (dev) ----
  {
    name: 'owner',
    aliases: ['dev', 'creator', 'botowner', 'ownerinfo'],
    description: 'Show bot owner contact information',
    usage: '.owner',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        // Owner numbers array -> convert each to a vCard
        const ownerNames = Array.isArray(database.getOwnerNames())
          ? database.getOwnerNames()
          : [database.getOwnerNames()];
        // Sending a contacts message with zero vCards makes Baileys throw
        // "require atleast 1 contact". Can happen before the paired
        // account is claimed at connection.open.
        if (!database.getOwners().length) {
          return extra.reply(
            '👑 *No owner is set yet.*\n\n' +
              'The paired account is claimed automatically when the bot connects.\n' +
              'If this persists, set one with:\n_.setownernumber <number>_',
          );
        }
        const vCards = database.getOwners().map((num, index) => {
          const name = ownerNames[index] || ownerNames[0] || 'Bot Owner';
          return {
            vcard: `
BEGIN:VCARD
VERSION:3.0
FN:${name}
TEL;waid=${num}:${num}
END:VCARD
                    `.trim(),
          };
        });
        const displayName = ownerNames[0] || database.getOwnerNames() || 'Bot Owner';
        await sock.sendMessage(chatId, {
          contacts: {
            displayName: displayName,
            contacts: vCards,
          },
        });
        await extra.reply('👑 Here is the contact of my *Owner*.');
      } catch (error) {
        console.error('Owner command error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .pair ----
  {
    name: 'pair',
    aliases: ['paircode', 'linkdevice', 'pairing'],
    description: 'Generate a pairing code to link a WhatsApp number',
    usage: '.pair <number> e.g. .pair 254712345678',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const q = args.join(' ').trim();
        if (!q) {
          await sock.sendMessage(
            chatId,
            {
              text: `⚠️ *Oops!* You forgot the number 😅\n\n👉 Example:\n.pair 25478467XXXX`,
            },
            {
              quoted: msg,
            },
          );
          await sock.sendMessage(chatId, {
            react: {
              text: '⚠️',
              key: msg.key,
            },
          });
          return;
        }
        // Support comma-separated numbers, keep digits only
        const numbers = q
          .split(',')
          .map((v) => v.replace(/[^0-9]/g, ''))
          .filter((v) => v.length >= 6 && v.length <= 20);
        if (numbers.length === 0) {
          await sock.sendMessage(
            chatId,
            {
              text: '❌ *Invalid number format!* 🚫\n\n👉 Please use digits only (6–20 digits).',
            },
            {
              quoted: msg,
            },
          );
          await sock.sendMessage(chatId, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return;
        }
        for (const number of numbers) {
          const whatsappID = `${number}@s.whatsapp.net`;
          const result = await sock.onWhatsApp(whatsappID);
          if (!result?.[0]?.exists) {
            await sock.sendMessage(chatId, {
              text: `🚫 Number *${number}* is not registered on WhatsApp ❌`,
            });
            await sock.sendMessage(chatId, {
              react: {
                text: '🚫',
                key: msg.key,
              },
            });
            continue;
          }
          await sock.sendMessage(
            chatId,
            {
              text: `⏳ Generating code for: *${number}* 🔐`,
            },
            {
              quoted: msg,
            },
          );
          await sock.sendMessage(chatId, {
            react: {
              text: '⏳',
              key: msg.key,
            },
          });
          try {
            const response = await axios.get(
              `https://pair-junex.onrender.com/code?number=${number}`,
              {
                timeout: 20000,
              },
            );
            const code = response.data?.code;
            if (!code || code === 'Service Unavailable') {
              throw new Error('Service Unavailable');
            }
            await pairSleep(3000);
            await sendButtons(
              sock,
              chatId,
              {
                text: `🔐 *Pairing Code for ${number}*\n\n\`\`\`${code}\`\`\`\n\n📲 *How to link your device:*\n1️⃣ Open WhatsApp on your phone\n2️⃣ Tap *Menu* (⋮) or *Settings*\n3️⃣ Go to *Linked Devices*\n4️⃣ Tap *Link a Device*\n5️⃣ Tap *Link with phone number instead*\n6️⃣ Enter the code above 👆\n\n⏱️ _Code expires in a few minutes. Act fast!_`,
                footer: `Powered by ${database.getBotSetting('botName')}`,
                buttons: [
                  {
                    name: 'cta_copy',
                    buttonParamsJson: JSON.stringify({
                      display_text: '📋 Copy Code',
                      copy_code: code,
                    }),
                  },
                ],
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
          } catch (apiError) {
            console.error('Pair API Error:', apiError.message);
            const errorMessage =
              apiError.message === 'Service Unavailable'
                ? '⚠️ Service is currently unavailable 🙏 Please try again later.'
                : '❌ Failed to generate pairing code 😔 Please try again later.';
            await sock.sendMessage(
              chatId,
              {
                text: errorMessage,
              },
              {
                quoted: msg,
              },
            );
            await sock.sendMessage(chatId, {
              react: {
                text: '⚠️',
                key: msg.key,
              },
            });
          }
        }
      } catch (error) {
        console.error('Pair command error:', error);
        await sock.sendMessage(
          chatId,
          {
            text: '💥 Unexpected error occurred 😵\n\nPlease try again later 🙏',
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(chatId, {
          react: {
            text: '💥',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .ping ----
  {
    name: 'ping',
    aliases: ['pong', 'p', 'speed'],
    description: 'Check bot response speed',
    usage: '.ping',
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const start = performance.now();
        const sentMsg = await sock.sendMessage(
          chatId,
          {
            text: '🏓 Ping...',
          },
          {
            quoted: msg,
          },
        );
        const ping = Math.round(performance.now() - start);
        await sock.sendMessage(
          chatId,
          {
            text: `🔹 ${database.getBotSetting('botName')} speed: ${ping} ms`,
            edit: sentMsg.key,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[ping]', error.message);
        await extra.reply('❌ Failed to measure speed.');
      }
    },
  },

  // ---- .playstore (ps) ----
  {
    name: 'playstore',
    aliases: ['ps', 'googleplay', 'appstore'],
    description: 'Search Google Play Store for apps',
    usage: '.playstore <app name>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      const prefix = typeof extra?.prefix === 'string' ? extra.prefix : '.';
      if (!query) {
        return extra.reply(
          `📱 *Google Play Store Search*\n\n` +
            `Usage: ${prefix}playstore <app name>\n` +
            `Example: ${prefix}playstore whatsapp`,
        );
      }
      if (query.length > playstoreMaxQueryLength) {
        return extra.reply(
          `Please keep the app search under ${playstoreMaxQueryLength} characters.`,
        );
      }
      try {
        const response = await axios.get(API_ENDPOINT, {
          params: {
            query,
          },
          timeout: 10000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const data = response?.data;
        const apps = Array.isArray(data?.results) ? data.results.slice(0, 5) : [];
        if (!data?.success || apps.length === 0) {
          return extra.reply(
            `❌ No apps found for: "${cleanText(query)}"\nTry another app name or check the spelling.`,
          );
        }
        const resultLines = [
          `📱 *Play Store Search:* "${cleanText(query)}"`,
          `📊 *Found:* ${Number.isFinite(Number(data.total)) ? Math.max(0, Number(data.total)) : apps.length} apps`,
          '━━━━━━━━━━━━━━━━━━━━━━',
          '',
        ];
        apps.forEach((app, index) => {
          let name = cleanText(app?.name, 120) || cleanText(app?.developer, 120) || 'App';
          let rating = cleanText(app?.rating) || 'N/A';
          const ratingMatch = name.match(/Rated ([\d.]+) stars/i);
          if (ratingMatch) {
            rating = ratingMatch[1];
            name = 'App';
          }
          const developer = cleanText(app?.developer, 120);
          const link = safeHttpsUrl(app?.url);
          resultLines.push(`${index + 1}. 📱 *${name}*`);
          if (developer) resultLines.push(`   👨‍💻 Developer: ${developer}`);
          resultLines.push(`   ⭐ Rating: ${rating} / 5.0`);
          if (link) resultLines.push(`   🔗 ${link}`);
          resultLines.push('');
        });
        const text = resultLines.join('\n').trim();
        if (chatId) {
          await sock.sendMessage(
            chatId,
            {
              text,
            },
            {
              quoted: msg,
            },
          );
        } else {
          return extra.reply(text);
        }
      } catch (error) {
        console.error('[playstore] search request failed:', error?.code || 'request error');
        return extra.reply(
          '❌ Play Store search is temporarily unavailable. Please try again later.',
        );
      }
    },
  },

  // ---- .poll ----
  {
    name: 'poll',
    aliases: ['vote', 'createpoll', 'wapoll', 'makepoll'],
    description: 'Create a native WhatsApp poll',
    usage: '.poll Question | Option 1 | Option 2',
    async execute(sock, msg, args, extra) {
      const parsed = parsePollInput(args);
      if (parsed.error) {
        return extra.reply(
          `📊 *Create a Poll*\n\n` +
            `*Usage:*\n` +
            `  .poll Question | Option 1 | Option 2\n` +
            `  .poll multi Question | A | B | C\n\n` +
            `*Rules:*\n` +
            `  • Separate question and options with \`|\`\n` +
            `  • Minimum 2 options, maximum ${MAX_OPTIONS}\n` +
            `  • \`multi\` lets people pick more than one\n\n` +
            `*Example:*\n` +
            `  .poll Dinner? | Rice | Beans | Pizza`,
        );
      }
      try {
        if (extra.react) await extra.react('📊').catch(() => {});
        await sock.sendMessage(
          extra.from,
          {
            poll: {
              name: parsed.question,
              values: parsed.values,
              selectableCount: parsed.selectableCount,
              toAnnouncementGroup: false,
            },
          },
          {
            quoted: msg,
          },
        );
        if (extra.react) await extra.react('✅').catch(() => {});
      } catch (error) {
        console.error('[poll]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        await extra.reply(
          `❌ Could not create the poll.\n${error.message || 'WhatsApp rejected the poll.'}`,
        );
      }
    },
  },

  // ---- .qr ----
  {
    name: 'qr',
    aliases: ['qrcode', 'makeqr', 'qrgen'],
    description: 'Generate QR code from text',
    usage: '.qr <text>',
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          return extra.reply('❌ Usage: .qr <text>\n\nExample: .qr https://google.com');
        }
        const text = args.join(' ');
        const qrBuffer = await getQrcode().toBuffer(text, {
          type: 'png',
          width: 500,
          margin: 2,
        });
        await sock.sendMessage(
          extra.from,
          {
            image: qrBuffer,
            caption: `✅ QR Code Generated!\n\n📝 Text: ${text}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .report (rpr) ----
  {
    name: 'report',
    aliases: ['rpr', 'spamreport', 'reportchat', 'reportuser'],
    description: 'Report a message, chat, group, channel or status to WhatsApp',
    usage: '.report [spam|scam|offensive|otp|nointerest]',
    async execute(sock, msg, args, extra) {
      try {
        if (typeof sock.reportSpam !== 'function') {
          return extra.reply(`❌ *Reporting is not available.*\n\n➥ ${FALLBACK_HINT}`);
        }
        const reasonWord = (args[0] || '').toLowerCase();
        const reason = REASONS[reasonWord];
        const quoted = resolveQuoted(msg);
        if (typeof extra.react === 'function') await extra.react('🚩');
        let result;
        let what;
        if (quoted) {
          // Report the message the caller replied to.
          const target = {
            ...quoted.fullQuoted,
            messageTimestamp: Math.floor(Date.now() / 1000),
          };
          const chatId = target.key.remoteJid || extra.from;
          const reporterOptions = reason
            ? {
                reason,
              }
            : {};
          if (chatId === 'status@broadcast' && typeof sock.reportStatus === 'function') {
            result = await sock.reportStatus(chatId, [target], reporterOptions);
            what = 'status';
          } else if (
            chatId.endsWith('@newsletter') &&
            typeof sock.reportChannelStatus === 'function'
          ) {
            result = await sock.reportChannelStatus(chatId, [target], reporterOptions);
            what = 'channel post';
          } else {
            result = await sock.reportSpam([target], reporterOptions);
            what = 'message';
          }
        } else if (extra.isGroup && typeof sock.reportGroup === 'function') {
          const subject = extra.groupMetadata?.subject || '';
          result = await sock.reportGroup(extra.from, [], {
            groupSubject: subject,
            ...(reason
              ? {
                  reason,
                }
              : {}),
          });
          what = 'group';
        } else if (typeof sock.reportContact === 'function') {
          result = await sock.reportContact(
            extra.from,
            [],
            reason
              ? {
                  reason,
                }
              : {},
          );
          what = 'chat';
        } else {
          return extra.reply(
            `🚩 *Nothing to report*\n\n➥ Reply to the message you want to report, or run this inside the chat.\n\n┗━━━━━━━━━━━━━━━━`,
          );
        }
        const ids = Array.isArray(result)
          ? result.map((r) => r?.reportId).filter(Boolean)
          : [result?.reportId].filter(Boolean);
        return extra.reply(
          `┏━━『 🚩 REPORTED 』━━\n\n` +
            `🔹 Target  : ${what}\n` +
            `🔹 Reason  : ${reasonWord || 'default'}\n` +
            `🔹 Report ID : ${ids.length ? ids.join(', ') : 'accepted (no id returned)'}\n\n` +
            `_WhatsApp reviews reports. Abusing this can get the bot restricted._\n\n` +
            `┗━━━━━━━━━━━━━━━━`,
        );
      } catch (error) {
        console.error('[report] error:', error);
        const message =
          error?.output?.statusCode === 429
            ? 'WhatsApp is rate-limiting reports right now. Try again later.'
            : error.message;
        return extra.reply(`❌ *Report failed*\n\n➥ Reason ➜ ${message}\n\n┗━━━━━━━━━━━━━━━━`);
      }
    },
  },

  // ---- .reshare (rs) ----
  {
    name: 'reshare',
    aliases: ['rs', 'repost', 'resharestatus'],
    description: 'Re-share a WhatsApp status you replied to as your own status',
    usage: '.reshare [custom text] - reply to a status to re-share it',
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from || msg.key.remoteJid;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const quotedMsg = ctx?.quotedMessage;
        if (!quotedMsg) {
          return extra.reply(
            `❌ *Usage:* .reshare [custom text]\n\n` +
              `*Reply* to a status message to re-share it as your own status.\n\n` +
              `Examples:\n` +
              `• .reshare (reply to a status)\n` +
              `• .reshare hello (reply to a status with custom caption)\n\n` +
              `_Supports: images, videos, audio, text statuses_`,
          );
        }
        if (!isStatusReply(msg)) {
          return extra.reply(
            `❌ The replied message is not a *status* update.\n\n` +
              `Please reply to a WhatsApp status to re-share it.`,
          );
        }
        await sock
          .sendMessage(chatId, {
            react: {
              text: '🔄',
              key: msg.key,
            },
          })
          .catch(() => {});
        const media = await downloadStatusMedia(quotedMsg);
        if (!media) {
          return extra.reply('❌ Could not download the status. It may have expired.');
        }
        const customText = args.join(' ').trim() || undefined;
        // Build statusJidList so the status is visible
        const statusJidList = getStatusJidList(sock);
        // Re-share to status@broadcast
        if (media.type === 'text') {
          const textToShare = customText || media.text || '';
          if (!textToShare) {
            return extra.reply('❌ No text found to re-share.');
          }
          await sock.sendMessage(
            STATUS_JID,
            {
              text: textToShare,
              backgroundColor: '#000000',
              font: 2,
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Text status re-shared successfully.');
        } else if (media.type === 'image') {
          const caption = customText || media.caption || '';
          await sock.sendMessage(
            STATUS_JID,
            {
              image: media.buffer,
              mimetype: media.mime || 'image/jpeg',
              caption: caption || undefined,
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Image status re-shared successfully.');
        } else if (media.type === 'video') {
          const caption = customText || media.caption || '';
          await sock.sendMessage(
            STATUS_JID,
            {
              video: media.buffer,
              mimetype: media.mime || 'video/mp4',
              caption: caption || undefined,
              gifPlayback: false,
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Video status re-shared successfully.');
        } else if (media.type === 'audio') {
          await sock.sendMessage(
            STATUS_JID,
            {
              audio: media.buffer,
              mimetype: media.mime || 'audio/mp4',
              ptt: false,
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Audio status re-shared successfully.');
        } else if (media.type === 'sticker') {
          await sock.sendMessage(
            STATUS_JID,
            {
              sticker: media.buffer,
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Sticker status re-shared successfully.');
        } else {
          await sock.sendMessage(
            STATUS_JID,
            {
              document: media.buffer,
              mimetype: media.mime || 'application/octet-stream',
              fileName: 'reshared_status',
              caption: customText || '',
            },
            {
              statusJidList,
            },
          );
          return extra.reply('✅ Status re-shared successfully.');
        }
      } catch (error) {
        try {
          await extra.reply(`❌ Re-share failed: ${error.message || 'Unknown error'}`);
        } catch (_) {}
      }
    },
  },

  // ---- .setprofile (sep) ----
  {
    name: 'setprofile',
    aliases: ['sep', 'setdpfull', 'setppfull', 'setfullpp', 'setfulldp', 'setdp'],
    description:
      'Set bot full (uncropped) profile picture - from image reply, tagged user, phone number, or replie...',
    usage: '.setprofile (reply to image) | .setppfull @user | .setppfull <phone>',
    async execute(sock, msg, args, extra) {
      let imagePath = null;
      try {
        if (!extra.isOwner) {
          return extra.reply('❌ This command is only available for the owner!');
        }
        const ctx =
          msg.message?.extendedTextMessage?.contextInfo ||
          msg.message?.imageMessage?.contextInfo ||
          {};
        const groupMeta = extra.groupMetadata || null;
        let buffer = null;
        let sourceLabel = '';
        let targetUser = null;
        // 1) Mention / tag — checked FIRST so .setppfull @user uses the real JID
        //    (not the literal @1234 text in args, which can be a wrong number for @lid users)
        if (Array.isArray(ctx.mentionedJid) && ctx.mentionedJid.length) {
          targetUser = ctx.mentionedJid[0];
        }
        // 2) Phone number argument: .setppfull 254798570132
        //    Only if it's a plain number (no '@' literal text from a tag)
        if (!targetUser && args && args.length && args[0] && !args[0].startsWith('@')) {
          targetUser = setprofileToJid(args[0]);
        }
        // 3) Reply — could be to an image/sticker OR to a user (use their pp)
        const quotedMessage = ctx.quotedMessage;
        if (!buffer && quotedMessage) {
          let mediaMessage, mediaType;
          if (quotedMessage.imageMessage) {
            mediaMessage = quotedMessage.imageMessage;
            mediaType = 'image';
          } else if (quotedMessage.stickerMessage) {
            mediaMessage = quotedMessage.stickerMessage;
            mediaType = 'sticker';
          } else if (quotedMessage.viewOnceMessageV2?.message?.imageMessage) {
            mediaMessage = quotedMessage.viewOnceMessageV2.message.imageMessage;
            mediaType = 'image';
          }
          if (mediaMessage) {
            await extra.react('⏳');
            const stream = await downloadContentFromMessage(mediaMessage, mediaType);
            buffer = await streamToBuffer(stream, 10 * 1024 * 1024);
            sourceLabel = 'replied media';
          } else if (!targetUser) {
            // Reply to a plain text message — use that user's profile picture
            targetUser = ctx.participant || ctx.remoteJid || null;
          }
        }
        // 4) If we have a target user but no buffer yet, fetch their profile picture
        if (!buffer && targetUser) {
          await extra.react('⏳');
          const tag = displayUserTag(targetUser, groupMeta);
          let result;
          try {
            result = await tryFetchProfilePictureUrl(sock, targetUser, groupMeta);
          } catch (e) {
            const code = e?.output?.statusCode;
            const m = (e?.message || '').toLowerCase();
            if (code === 401 || m.includes('forbidden') || m.includes('unauthorized')) {
              return extra.reply(`❌ @${tag}'s profile picture is private.`);
            }
            if (
              code === 404 ||
              code === 500 ||
              m.includes('not found') ||
              m.includes('item-not-found')
            ) {
              return extra.reply(`❌ No profile picture set for @${tag}.`);
            }
            return extra.reply("❌ Could not fetch that user's profile picture.");
          }
          if (!result || !result.url) {
            return extra.reply(`❌ No profile picture found for @${tag}.`);
          }
          const response = await axios.get(result.url, {
            responseType: 'arraybuffer',
            timeout: 30000,
          });
          buffer = Buffer.from(response.data);
          sourceLabel = `@${tag}'s profile picture`;
        }
        if (!buffer) {
          return extra.reply(
            "⚠️ Provide a source.\n\nUsage:\n• Reply to an image/sticker with .setppfull\n• .setppfull @user\n• .setppfull 254798570132\n• Reply to a user's message with .setppfull",
          );
        }
        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir))
          fs.mkdirSync(tmpDir, {
            recursive: true,
          });
        // Pad image into a square so the FULL picture fits inside the WhatsApp
        // round profile frame (no center-crop). Empty space is white.
        const img = await getJimp().read(buffer);
        const w = img.bitmap.width;
        const h = img.bitmap.height;
        const size = Math.max(w, h);
        const canvas = new (getJimp())({
          width: size,
          height: size,
          color: 0xffffffff,
        });
        canvas.composite(img, Math.floor((size - w) / 2), Math.floor((size - h) / 2));
        const finalBuf = await canvas.getBuffer('image/jpeg');
        imagePath = path.join(tmpDir, `profile_full_${Date.now()}.jpg`);
        fs.writeFileSync(imagePath, finalBuf);
        const botJid = sock.user?.id || sock.user?.lid;
        await sock.updateProfilePicture(botJid, {
          url: imagePath,
        });
        await extra.react('✅');
        const suffix = sourceLabel ? ` (from ${sourceLabel})` : '';
        const mentions = targetUser ? [targetUser] : [];
        await sock.sendMessage(
          extra.from,
          {
            text: `✅ Successfully updated bot *FULL* profile picture${suffix}!`,
            mentions,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Error in setprofile command:', error);
        try {
          await extra.react('❌');
        } catch (_) {}
        try {
          await extra.reply(`❌ Failed to update full profile picture: ${error.message}`);
        } catch (_) {}
      } finally {
        if (imagePath && fs.existsSync(imagePath)) {
          try {
            fs.unlinkSync(imagePath);
          } catch (_) {}
        }
      }
    },
  },

  // ---- .simage (si) ----
  {
    name: 'simage',
    aliases: ['si', 'toimg', 'toimage', 'stickertoimg', 'sticker2img', 'svideo', 'sticker2image'],
    description: 'Convert sticker to image (PNG) or animated sticker to video (MP4)',
    usage: '.simage toimage (reply to sticker, or send sticker with .toimage as caption)',
    async execute(sock, msg, args, extra) {
      try {
        let targetMessage = null;
        let stickerMessage = null;
        // ── 1. Direct sticker send: user sent the sticker with .toimage as caption ──
        if (msg.message?.stickerMessage) {
          targetMessage = msg;
          stickerMessage = msg.message.stickerMessage;
        }
        // ── 2. Reply to a sticker
        if (!stickerMessage) {
          const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
          if (ctxInfo?.quotedMessage?.stickerMessage) {
            targetMessage = {
              key: {
                remoteJid: msg.key.remoteJid,
                fromMe: false,
                id: ctxInfo.stanzaId,
                participant: ctxInfo.participant,
              },
              message: ctxInfo.quotedMessage,
            };
            stickerMessage = ctxInfo.quotedMessage.stickerMessage;
          }
        }
        if (!stickerMessage || !targetMessage) {
          return await extra.reply(
            '📎 Send a sticker with *.toimage* as caption, or reply to a sticker with *.toimage*',
          );
        }
        // Download sticker
        const stickerBuffer = await downloadMediaMessage(
          targetMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!stickerBuffer || stickerBuffer.length === 0) {
          return await extra.reply('❌ Failed to download sticker. Please try again.');
        }
        // Animated detection — check isAnimated flag (Baileys sets this reliably)
        const isAnimated = stickerMessage.isAnimated === true;
        if (isAnimated) {
          // Animated sticker → MP4 video
          const mp4Buffer = await webp2mp4(stickerBuffer);
          if (!mp4Buffer || mp4Buffer.length === 0) {
            throw new Error('MP4 conversion returned empty output');
          }
          const maxSize = 16 * 1024 * 1024;
          if (mp4Buffer.length > maxSize) {
            throw new Error(`MP4 too large: ${(mp4Buffer.length / 1024 / 1024).toFixed(2)}MB`);
          }
          await sock.sendMessage(
            extra.from,
            {
              video: mp4Buffer,
              mimetype: 'video/mp4',
              gifPlayback: true,
            },
            {
              quoted: msg,
            },
          );
        } else {
          // Static sticker → PNG image
          const imageBuffer = await webp2png(stickerBuffer);
          await sock.sendMessage(
            extra.from,
            {
              image: imageBuffer,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.log('[FFMPEG-ERR] simage/toimage command:', error);
        await extra.reply(`❌ Failed to convert sticker.\n\nError: ${error.message}`);
      }
    },
  },

  // ---- .testsnapshot (ts) ----
  {
    name: 'testsnapshot',
    aliases: ['ts', 'testpoll', 'snapshot', 'testmsg'],
    description: 'Relay a raw poll result snapshot message for testing',
    usage: '.testsnapshot',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const reply = extra.reply
        ? (t) => extra.reply(t)
        : (t) =>
            sock.sendMessage(
              chatId,
              {
                text: t,
              },
              {
                quoted: msg,
              },
            );
      try {
        let payload = cloneBufferSafe(rawMessage);
        let customMessageId = sock.generateMessageTag
          ? sock.generateMessageTag()
          : Math.random().toString(36).substring(2, 12).toUpperCase();
        // Handle RichResponse UUID refresh (if applicable)
        const rich =
          payload?.botForwardedMessage?.message?.richResponseMessage ||
          payload?.richResponseMessage;
        if (rich) {
          const newId = randomUUID();
          customMessageId = newId;
          if (!payload.messageContextInfo) {
            payload.messageContextInfo = {
              deviceListMetadata: {},
              deviceListMetadataVersion: 2,
            };
          }
          payload.messageContextInfo.botMetadata = {
            ...(payload.messageContextInfo.botMetadata || {}),
            messageDisclaimerText:
              payload.messageContextInfo.botMetadata?.messageDisclaimerText || '',
            botResponseId: newId,
          };
          const updateUnified = (obj) => {
            if (!obj || typeof obj !== 'object' || Buffer.isBuffer(obj)) return;
            if (obj.unifiedResponse?.data) {
              try {
                const buf = Buffer.isBuffer(obj.unifiedResponse.data)
                  ? obj.unifiedResponse.data
                  : Buffer.from(String(obj.unifiedResponse.data), 'base64');
                const parsed = JSON.parse(buf.toString('utf8'));
                parsed.response_id = newId;
                obj.unifiedResponse.data = Buffer.from(JSON.stringify(parsed), 'utf8');
              } catch (_) {}
            }
            for (const k of Object.keys(obj)) updateUnified(obj[k]);
          };
          updateUnified(rich);
          if (!payload.botForwardedMessage && !payload.botInvokeMessage) {
            payload = {
              messageContextInfo: payload.messageContextInfo,
              botForwardedMessage: {
                message: {
                  richResponseMessage: rich,
                },
              },
            };
          }
        }
        const relayOptions = {
          messageId: customMessageId,
        };
        if (Array.isArray(additionalNodes) && additionalNodes.length > 0) {
          relayOptions.additionalNodes = additionalNodes;
        }
        await sock.relayMessage(chatId, payload, relayOptions);
      } catch (err) {
        console.error('testsnapshot error:', err);
        await reply(`❌ ${err.message}`);
      }
    },
  },

  // ---- .saudiotomp3 (sta) ----
  {
    name: 'saudiotomp3',
    aliases: ['sta', 'satomp3', 'soundmp3'],
    description: 'Extract MP3 audio from a sound sticker',
    usage: '.saudiotomp3 (reply to a sound sticker)',
    execute: createSoundStickerExecute('saudiotomp3', convertToMp3),
  },

  // ---- .saudiotomp4 (sat) ----
  {
    name: 'saudiotomp4',
    aliases: ['sat', 'satomp4', 'saudiomp4', 'soundmp4'],
    description: 'Combine a sound sticker visual and audio into MP4',
    usage: '.saudiotomp4 (reply to a sound sticker)',
    execute: createSoundStickerExecute('saudiotomp4', convertToMp4),
  },

  // ---- .saudiotovisual (stov) ----
  {
    name: 'saudiotovisual',
    aliases: ['stov', 'satovisual', 'saudiovisual', 'soundvisual'],
    description: 'Convert a sound sticker visual to PNG or MP4',
    usage: '.saudiotovisual (reply to a sound sticker)',
    execute: createSoundStickerExecute('saudiotovisual', convertVisual),
  },

  // ---- .ssweb (ss) ----
  {
    name: 'ssweb',
    aliases: ['ss', 'screenshot', 'webss', 'webscreenshot'],
    description: 'Take a screenshot of a website',
    usage: '.ssweb <url>',
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          return extra.reply(
            '❌ Please provide a website URL!\n\nExample: .ssweb https://github.com',
          );
        }
        const url = args.join(' ');
        // Validate URL
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
          return extra.reply('❌ Please provide a valid URL starting with http:// or https://');
        }
        await sock.sendMessage(extra.from, {
          react: {
            text: '📥',
            key: msg.key,
          },
        });
        const screenshotData = await MediaAPIs.screenshotWebsite(url);
        const imagePayload =
          typeof screenshotData === 'string'
            ? {
                url: screenshotData,
              }
            : screenshotData;
        await sock.sendMessage(
          extra.from,
          {
            image: imagePayload,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('SSWeb command error:', error);
        await extra.reply(`❌ Failed to screenshot website: ${error.message}`);
      }
    },
  },

  // ---- .sticker (s) ----
  {
    name: 'sticker',
    aliases: ['s', 'stkr', 'stickerize'],
    description: 'Create a sticker from an image, GIF, video, or audio clip',
    usage: '.sticker (send media with the command or reply to it)',
    async execute(sock, msg, args, extra) {
      try {
        const resolved = resolveTarget(msg, extra);
        if (!resolved) {
          return extra.reply(
            'Send or reply to an *image, GIF, video, sticker, or audio/voice note* with .sticker.',
          );
        }
        const { type, media, target } = resolved;
        const input = await stickerDownloadMedia(sock, target);
        if (type === 'audioMessage') {
          const visual = await makeAudioVisual(input, media.mimetype);
          const sticker = await soundSticker.addStickerExif(
            visual,
            database.getBotSetting('packname') || 'June X',
            database.getBotSetting('author') || '',
          );
          if (sticker.length > stickerMaxStickerBytes)
            throw new Error('The audio sticker artwork is larger than 1 MB.');
          const encoded = await soundSticker.audioToOgg(
            input,
            'audio',
            media.mimetype,
            media.seconds,
          );
          await soundSticker.sendAudioSticker(
            sock,
            extra.from || msg.key.remoteJid,
            sticker,
            encoded.data,
            encoded.seconds,
            msg,
          );
          return;
        }
        const animated = isAnimated(type, media);
        const extension = extensionFor(type, media);
        let sticker = animated
          ? await animationToWebp(
              input,
              extension,
              type === 'gifMessage' || String(media.mimetype || '').toLowerCase() === 'image/gif',
            )
          : await stickerImageToWebp(input, extension);
        sticker = await addStickerMetadata(sticker);
        if (sticker.length > stickerMaxStickerBytes)
          throw new Error(
            'The resulting sticker is larger than 1 MB. Try a smaller image or shorter animation.',
          );
        await sock.sendMessage(
          extra.from || msg.key.remoteJid,
          {
            sticker,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[sticker] command failed:', error?.message || error);
        return extra.reply(
          `❌ Could not create the sticker: ${String(error?.message || error)
            .split(/\r?\n/, 1)[0]
            .slice(0, 180)}`,
        );
      }
    },
  },

  // ---- .take ----
  {
    name: 'take',
    aliases: ['steal', 'stealsticker', 'takesticker'],
    description: 'Retake/repack an image, short video, or sticker (including sound stickers).',
    usage: '.take (reply to image/video/sticker)',
    async execute(sock, msg, args, extra) {
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      const quoted = ctx?.quotedMessage;
      if (!quoted) {
        return extra.reply(
          '❌ Quote an image, a short video, or a sticker (including a sound sticker) to retake it.',
        );
      }
      let quotedContent = takeUnwrapMessage(quoted);
      let stickerMessage = quotedContent.stickerMessage;
      let targetMessage = {
        key: {
          remoteJid: extra.from,
          id: ctx.stanzaId,
          participant: ctx.participant,
          fromMe: false,
        },
        message: quoted,
      };
      // Quoted sticker previews can omit the nested audio field; use the
      // original decoded sticker from the in-memory message store when present.
      if (stickerMessage && ctx.stanzaId && typeof sock.botStore?.getMessageForKey === 'function') {
        try {
          const original = sock.botStore.getMessageForKey({
            remoteJid: extra.from,
            id: ctx.stanzaId,
          });
          const originalContent = takeUnwrapMessage(original?.message);
          if (originalContent.stickerMessage) {
            if (originalContent.stickerMessage.audioMessage) {
              stickerMessage = originalContent.stickerMessage;
              quotedContent = originalContent;
            }
            if (originalContent.stickerMessage.audioMessage || !stickerMessage)
              targetMessage = original;
          }
        } catch (_) {}
      }
      let mediaType;
      if (quotedContent.imageMessage) mediaType = 'image';
      else if (quotedContent.videoMessage) mediaType = 'video';
      else if (stickerMessage) mediaType = 'sticker';
      else {
        return extra.reply('❌ This is neither a sticker, image, nor a video.');
      }
      await extra.react('⏳');
      const packname = msg.pushName || extra.sender.split('@')[0];
      const author = stickerAuthor();
      let inputPath;
      try {
        const mediaBuffer = await downloadMediaMessage(
          targetMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!mediaBuffer) {
          await extra.react('❌');
          return extra.reply('❌ Failed to download media. Please try again.');
        }
        let stickerBuf;
        let audioBuffer = null;
        let audioSeconds;
        if (mediaType === 'sticker') {
          if (stickerMessage.audioMessage) {
            audioBuffer = await downloadStickerAudio(
              stickerMessage.audioMessage,
              targetMessage,
              sock,
            );
            audioSeconds = stickerMessage.audioMessage.seconds;
          }
          stickerBuf = await injectExif(mediaBuffer, packname, author);
        } else {
          inputPath = path.join(os.tmpdir(), `take_in_${Date.now()}`);
          fs.writeFileSync(inputPath, mediaBuffer);
          const isVideo = mediaType === 'video';
          let webpBuf;
          try {
            webpBuf = toWebpViaFfmpeg(inputPath, isVideo, 10);
          } catch (e) {
            console.error('[take] ffmpeg failed', e.message);
            await extra.react('❌');
            return extra.reply(
              '❌ Sticker conversion failed — ffmpeg may be unavailable on this server.',
            );
          }
          if (isVideo && webpBuf.length > 950 * 1024) {
            try {
              webpBuf = toWebpViaFfmpeg(inputPath, true, 5);
            } catch (e) {
              console.error('[take] ffmpeg retry failed', e.message);
            }
          }
          if (webpBuf.length > 1024 * 1024) {
            await extra.react('❌');
            return extra.reply(
              `❌ Sticker still too large (${(webpBuf.length / 1024 / 1024).toFixed(2)} MB) after compression.\n💡 Tip: Try a shorter clip (< 4s) or send an image instead.`,
            );
          }
          stickerBuf = await injectExif(webpBuf, packname, author);
        }
        if (audioBuffer) {
          await sock.sendMessage(
            extra.from,
            {
              audioSticker: {
                sticker: stickerBuf,
                audio: audioBuffer,
                seconds: audioSeconds,
                emojis: '🎵',
              },
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            extra.from,
            {
              sticker: stickerBuf,
            },
            {
              quoted: msg,
            },
          );
        }
        await extra.react('✅');
      } catch (error) {
        console.error('[take]', error.message);
        await extra.react('❌');
        await extra.reply('❌ Failed to retake sticker. Please try again.');
      } finally {
        if (inputPath) {
          try {
            fs.unlinkSync(inputPath);
          } catch {}
        }
      }
    },
  },

  // ---- .telepack (tel) ----
  {
    name: 'telepack',
    aliases: ['tel', 'tgpack', 'telegrampack', 'tpack', 'telesticker', 'tgsticker'],
    description: 'Telegram pack link → WhatsApp sticker pack',
    usage: '.telepack telesticker <link> [packname]',
    async execute(sock, msg, args, extra) {
      const packSlug = parsePackLink(args[0]);
      if (!packSlug) {
        return extra.reply(
          '📦 *Telegram → WA pack*\n\n' +
            `\`${extra.prefix || '.'}telesticker <link>\`\n` +
            `\`${extra.prefix || '.'}telesticker <link> My Name\` — custom pack title\n\n` +
            `Example:\n\`${extra.prefix || '.'}telepack https://t.me/addstickers/cutone_by_Fstick Tylorkids\`\n\n` +
            `_Default title = your WhatsApp display name. Packs with fewer than ${WA_MAX_PER_PACK} stickers are supported; larger packs are split automatically._`,
        );
      }
      const customTitle = args.slice(1).join(' ').trim();
      const BOT_TOKEN = String(database.TELEGRAM_TOKEN || '').trim();
      if (!BOT_TOKEN) {
        return extra.reply(
          '❌ The hard-coded Telegram bot token is not configured in database.js.',
        );
      }
      const react = makeReactor(extra);
      try {
        // ⏳ queued / fetching pack info
        await react('⏳');
        const { createZip, sendPackPayload, sleep, rewriteWebpPackExif } = packLib();
        const { data: apiData } = await tgApi(BOT_TOKEN, 'getStickerSet', {
          name: packSlug,
        });
        if (!apiData?.ok || !apiData.result?.stickers?.length) {
          throw new Error(apiData?.description || 'Sticker pack not found');
        }
        const set = apiData.result;
        const stickers = set.stickers;
        // Keep telepack naming consistent with take.js/takepack: use the
        // sender's WhatsApp display name unless a custom title is provided.
        const senderName = (msg.pushName || '').trim() || extra.sender.split('@')[0];
        const configuredAuthor = String(database.getBotSetting('author') || '').trim();
        const defaultPublisher =
          configuredAuthor || String(senderName || '').trim() || 'Telegram Stickers';
        const packTitle = customTitle || String(senderName || '').trim() || 'Telegram Stickers';
        const maxPerPack = WA_MAX_PER_PACK;
        // 📥 downloading
        await react('📥');
        const resolved = await mapPool(stickers, DL_CONCURRENCY, async (st, i) => {
          try {
            const file = await resolveTelegramFile(BOT_TOKEN, st.file_id);
            return {
              i,
              emoji: st.emoji || '🙂',
              isAnimated: !!(st.is_animated || st.is_video),
              isLottie: !!st.is_animated,
              fileUniqueId: st.file_unique_id,
              ...file,
            };
          } catch (e) {
            telepackWarn(`[telepack] getFile #${i + 1}:`, e.message);
            return null;
          }
        });
        const files = resolved.filter(Boolean);
        if (!files.length) throw new Error('Could not resolve any sticker files');
        const cacheHits = [];
        const needFetch = [];
        for (const f of files) {
          const cp = f.fileUniqueId ? cachePath(f.fileUniqueId) : null;
          if (cp && fs.existsSync(cp)) {
            try {
              cacheHits.push({
                i: f.i,
                emoji: f.emoji,
                isAnimated: f.isAnimated,
                isLottie: f.isLottie,
                webpBuf: fs.readFileSync(cp),
              });
              continue;
            } catch {
              // fall through to fetch
            }
          }
          needFetch.push(f);
        }
        telepackLog(`[telepack] cache hits=${cacheHits.length}/${files.length}`);
        const byExt = extStats(files);
        const tempDir = getTempDir();
        let ok = 0;
        let fail = 0;
        let downloadedCount = 0;
        const convertTotal = needFetch.length;
        const ready = [...cacheHits];
        telepackLog(
          `[telepack] mem rss=${(process.memoryUsage().rss / 1e6).toFixed(0)}MB heap=${(process.memoryUsage().heapUsed / 1e6).toFixed(0)}MB`,
        );
        try {
          const tmp = fs.readdirSync(require('os').tmpdir());
          telepackLog(`[telepack] tmpdir entries=${tmp.length}`);
        } catch {
          // ignore
        }
        // Download and convert a small batch at a time. Releasing each batch's
        // source buffers keeps large Telegram sets from accumulating in memory.
        const convertTick = () => {
          if (!convertTotal) return;
          const pct = (ok + fail) / convertTotal;
          if (pct >= 0.75) react('🌖');
          else if (pct >= 0.5) react('🌗');
          else if (pct >= 0.25) react('🌘');
        };
        if (needFetch.length) await react('🔄');
        for (let offset = 0; offset < needFetch.length; offset += DOWNLOAD_BATCH_SIZE) {
          const batch = needFetch.slice(offset, offset + DOWNLOAD_BATCH_SIZE);
          const downloaded = await mapPool(batch, DL_CONCURRENCY, async (f) => {
            try {
              const buffer = await downloadUrl(f.url);
              return {
                ...f,
                buffer,
              };
            } catch (e) {
              fail++;
              telepackWarn(`[telepack] download #${f.i + 1}:`, e.message);
              convertTick();
              return null;
            }
          });
          const rawItems = downloaded.filter(Boolean);
          downloadedCount += rawItems.length;
          const converted = rawItems.length
            ? await mapPool(rawItems, CONVERT_CONCURRENCY, async (item) => {
                const tag = `tele_${item.i}_${crypto.randomBytes(3).toString('hex')}`;
                try {
                  telepackLog(
                    `[telepack] convert start #${item.i + 1}/${files.length}` +
                      ` ext=${item.ext} size=${item.buffer?.length || 0}`,
                  );
                  const webpBuf = await toWaWebpRaw(item.buffer, item.ext, tempDir, tag);
                  const cp = item.fileUniqueId ? cachePath(item.fileUniqueId) : null;
                  if (cp && webpBuf?.length) {
                    try {
                      fs.writeFileSync(cp, webpBuf);
                    } catch (e) {
                      telepackWarn(`[telepack] cache write failed:`, e.message);
                    }
                  }
                  ok++;
                  telepackLog(
                    `[telepack] convert OK #${item.i + 1} ext=${item.ext} → webp=${webpBuf.length}` +
                      ` (ok=${ok} fail=${fail})`,
                  );
                  convertTick();
                  return {
                    i: item.i,
                    emoji: item.emoji,
                    isAnimated: item.isAnimated,
                    isLottie: item.isLottie,
                    webpBuf,
                  };
                } catch (e) {
                  fail++;
                  logConvertFail(item, e);
                  convertTick();
                  return null;
                }
              })
            : [];
          for (const item of converted) if (item) ready.push(item);
          // Drop references to raw source files and the temporary result array
          // before downloading the next batch.
          downloaded.length = 0;
          rawItems.length = 0;
          converted.length = 0;
        }
        ready.sort((a, b) => a.i - b.i);
        telepackLog(
          `[telepack] downloaded ${downloadedCount}/${needFetch.length} (cache ${cacheHits.length}) | convert ok=${ok} fail=${fail} ready=${ready.length}` +
            (Object.keys(byExt).length
              ? ` | ext ` +
                Object.entries(byExt)
                  .map(([e, n]) => `${e}=${n}`)
                  .join(' ')
              : '') +
            ` | lowResource=${LOW_RESOURCE_MODE}`,
        );
        if (!ready.length) {
          throw new Error(
            `Could not convert any stickers (0/${files.length}). Ext: ` +
              (Object.keys(byExt).length
                ? Object.entries(byExt)
                    .map(([e, n]) => `${e}=${n}`)
                    .join(', ')
                : 'n/a'),
          );
        }
        const chunks = chunkArray(ready, maxPerPack);
        const totalParts = chunks.length;
        // 📤 sending packs
        await react('📤');
        for (let p = 0; p < chunks.length; p++) {
          const chunk = chunks[p];
          const partName = totalParts > 1 ? `${packTitle} (${p + 1}/${totalParts})` : packTitle;
          const packId = generateMessageID();
          const entries = [];
          const metaStickers = [];
          for (let j = 0; j < chunk.length; j++) {
            const s = chunk[j];
            const fileName = safeFileName(j);
            const branded = await rewriteWebpPackExif(s.webpBuf, {
              packId,
              packName: partName,
              publisher: defaultPublisher,
              emojis: [s.emoji],
            });
            entries.push({
              name: fileName,
              data: branded,
            });
            metaStickers.push({
              fileName,
              isAnimated: !!s.isAnimated,
              emojis: [s.emoji],
              accessibilityLabel: '',
              isLottie: !!s.isLottie,
              mimetype: 'image/webp',
            });
          }
          const zipBuf = createZip(entries);
          const meta = {
            stickerPackId: packId,
            name: partName,
            publisher: defaultPublisher,
            stickers: metaStickers,
            trayIconFileName: `${packId}.png`,
            stickerPackOrigin: 2,
            imageDataHash: null,
          };
          await sendPackPayload(
            sock,
            extra.from,
            {
              meta,
              zipBuf,
              thumbBuf: null,
            },
            {
              name: partName,
              publisher: defaultPublisher,
              newPackId: false,
            },
          );
          if (p < chunks.length - 1) await sleep(2500);
        }
        // ✅ done
        await react('✅');
      } catch (e) {
        console.error('[telepack]', e);
        await react('❌');
        const errMsg =
          e?.response?.status === 401
            ? 'Invalid hard-coded Telegram bot token — check database.js'
            : e.message || 'Failed';
        return extra.reply(`❌ ${errMsg}`);
      }
    },
  },

  // ---- .time ----
  {
    name: 'time',
    aliases: ['clock', 'date', 'now', 'datetime'],
    description: 'Show current date and time',
    usage: '.time or .time <timezone>',
    async execute(sock, msg, args, extra) {
      try {
        const tz = args.join(' ').trim() || database.getTimeZone();
        let valid = true;
        try {
          new Date().toLocaleString('en-US', {
            timeZone: tz,
          });
        } catch {
          valid = false;
        }
        if (!valid) {
          return extra.reply(
            `❌ Invalid timezone: *${tz}*\n\nExample: *${database.getBotSetting('prefix')}time Africa/Nairobi*`,
          );
        }
        const now = new Date();
        const time = now.toLocaleString('en-US', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        });
        const date = now.toLocaleString('en-US', {
          timeZone: tz,
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const hour = parseInt(
          now.toLocaleString('en-US', {
            timeZone: tz,
            hour: 'numeric',
            hour12: false,
          }),
        );
        let greeting, icon;
        if (hour >= 5 && hour < 12) {
          greeting = 'Good Morning';
          icon = '🌅';
        } else if (hour >= 12 && hour < 17) {
          greeting = 'Good Afternoon';
          icon = '☀️';
        } else if (hour >= 17 && hour < 21) {
          greeting = 'Good Evening';
          icon = '🌇';
        } else {
          greeting = 'Good Night';
          icon = '🌙';
        }
        const utcOffset = now
          .toLocaleString('en-US', {
            timeZone: tz,
            timeZoneName: 'longOffset',
          })
          .split(' ')
          .pop();
        let text = `🕐 *Current Time*\n━━━━━━━━━━━━━━━\n\n`;
        text += `${icon} ${greeting}!\n\n`;
        text += `⏰ *Time:* ${time}\n`;
        text += `📅 *Date:* ${date}\n`;
        text += `🌍 *Timezone:* ${tz}\n`;
        text += `🔄 *UTC Offset:* ${utcOffset}\n`;
        text += `\n━━━━━━━━━━━━━━━`;
        await extra.reply(text);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .tts ----
  {
    name: 'tts',
    aliases: ['speak', 'say', 'voice'],
    description: 'Convert text to speech',
    usage: '.tts say <text> | .say <lang> <text> | reply to a message with .say',
    async execute(sock, msg, args, extra) {
      try {
        // Detect optional language code as first arg
        let lang = 'en';
        let textArgs = args;
        if (args.length >= 1 && LANG_CODES.has(args[0].toLowerCase())) {
          lang = args[0].toLowerCase();
          textArgs = args.slice(1);
        }
        // If no inline text, fall back to the quoted message's text
        let text = textArgs.join(' ').trim();
        if (!text) {
          const quoted = ttsGetQuotedText(msg);
          if (quoted) {
            text = quoted.trim();
          } else {
            const p = extra.prefix || '.';
            return extra.reply(
              `🔊 *Text to Speech*\n\n` +
                `*Usage:*\n` +
                `• _${p}say <text>_ — speak text in English\n` +
                `• _${p}say <lang> <text>_ — speak in a specific language\n` +
                `• Reply to any message with _${p}say_ — speak the quoted text\n` +
                `• Reply with _${p}say <lang>_ — speak quoted text in chosen language\n\n` +
                `*Common language codes:*\n` +
                `\`en\` English  |  \`sw\` Swahili  |  \`fr\` French\n` +
                `\`ar\` Arabic   |  \`hi\` Hindi    |  \`es\` Spanish\n` +
                `\`de\` German   |  \`zh\` Chinese  |  \`pt\` Portuguese\n` +
                `\`ja\` Japanese |  \`ko\` Korean   |  \`ru\` Russian\n\n` +
                `*Examples:*\n` +
                `_${p}say Hello World_\n` +
                `_${p}say sw Habari yako_\n` +
                `_${p}say fr_ _(reply to a message)_`,
            );
          }
        }
        if (text.length > 200) return extra.reply('❌ Text too long! Maximum 200 characters.');
        await extra.reply('🔊 Generating speech...');
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${lang}&client=tw-ob`;
        const response = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 30000,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            Referer: 'https://translate.google.com/',
          },
        });
        const audioBuffer = Buffer.from(response.data);
        if (audioBuffer.length < 100) throw new Error('Empty audio returned from TTS service');
        await sock.sendMessage(
          extra.from,
          {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            ptt: false,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('TTS command error:', error);
        await extra.reply(`❌ Failed to generate speech: ${error.message}`);
      }
    },
  },

  // ---- .uptime (up) ----
  {
    name: 'uptime',
    aliases: ['up', 'runtime', 'botuptime', 'botruntime'],
    description: 'Show how long the bot has been running',
    usage: '.uptime',
    async execute(sock, msg, args, extra) {
      try {
        // Get process uptime in seconds
        const uptimeSeconds = process.uptime();
        const uptime = upFormatUptime(uptimeSeconds);
        const platform = upDetectPlatform();
        // Get memory usage
        const mem = process.memoryUsage();
        const memUsed = (mem.heapUsed / 1024 / 1024).toFixed(1);
        const memTotal = (mem.heapTotal / 1024 / 1024).toFixed(1);
        // Build response message
        let message = [
          ``,
          `⏰ Running on* ✓${platform}✓* for:`,
          `  *${uptime}*`,
          `💾 *Memory:* ${memUsed}MB / ${memTotal}MB`,
        ].join('\n');
        await extra.reply(message);
      } catch (error) {
        console.error('Error in uptime command:', error);
        await extra.reply(
          '❌ An error occurred while fetching uptime information. Please try again later.',
        );
      }
    },
  },

  // ---- .write (wrt) ----
  {
    name: 'write',
    aliases: ['wrt', 'memetext', 'addtext', 'textwrite', 'memewrite'],
    description: 'Write meme text on stickers or images (static & animated)',
    usage: '.write <text> [center|top|bottom|left|right] - reply to sticker/image',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      if (!args.length) {
        return extra.reply(
          `✍️ *Write text on stickers / images*\n\n` +
            `*Usage:* .write <text> [position]\n\n` +
            `*Positions:*\n` +
            `• center (default)\n• top  •  bottom\n• left  •  right\n` +
            `• topleft  •  topright\n• bottomleft  •  bottomright\n\n` +
            `*Examples:*\n` +
            `_.write Supreme center_\n` +
            `_.write It's me bottom_\n` +
            `_.write LOL topleft_\n\n` +
            `Reply to an image or sticker.`,
        );
      }
      // Parse optional trailing position keyword
      const ALL_POSITIONS = [
        'center',
        'top',
        'bottom',
        'left',
        'right',
        'topleft',
        'topright',
        'bottomleft',
        'bottomright',
      ];
      let position = 'bottom';
      let textArgs = [...args];
      const lastWord = args[args.length - 1].toLowerCase();
      const resolvedPos =
        POSITION_ALIASES[lastWord] || (ALL_POSITIONS.includes(lastWord) ? lastWord : null);
      if (resolvedPos) {
        position = resolvedPos;
        textArgs = args.slice(0, -1);
      }
      const text = textArgs.join(' ').trim();
      if (!text) return extra.reply('❌ Please provide the text to write.');
      // Resolve quoted message
      const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
      if (!ctxInfo?.quotedMessage) {
        return extra.reply('❌ Reply to a sticker or image with this command.');
      }
      const qMsg = ctxInfo.quotedMessage;
      const isSticker = !!qMsg.stickerMessage;
      const isImage = !!qMsg.imageMessage;
      const isVideo = !!qMsg.videoMessage;
      const isAnimated = isSticker ? (qMsg.stickerMessage?.isAnimated ?? false) : isVideo;
      if (!isSticker && !isImage && !isVideo) {
        return extra.reply('❌ Reply to a sticker or image.');
      }
      await sock.sendMessage(from, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      const tempDir = getTempDir();
      const ts = Date.now();
      const tempIn = path.join(tempDir, `wrt_in_${ts}`);
      const textFile = path.join(tempDir, `wrt_txt_${ts}.txt`);
      const tempOut = path.join(tempDir, `wrt_out_${ts}.webp`);
      const tempJpg = path.join(tempDir, `wrt_out_${ts}.jpg`);
      const tempFiles = [tempIn, textFile, tempOut, tempJpg];
      try {
        const quotedMsg = {
          key: {
            remoteJid: from,
            id: ctxInfo.stanzaId,
            participant: ctxInfo.participant,
          },
          message: qMsg,
        };
        const buffer = await downloadMediaMessage(
          quotedMsg,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!buffer) return extra.reply('❌ Failed to download media.');
        if (isAnimated) {
          // ── Animated sticker / video — needs ffmpeg with drawtext ────
          const ffBin = resolveFFmpeg();
          if (!ffBin) {
            return extra.reply(
              '❌ Animated stickers require ffmpeg with the *drawtext* filter, ' +
                'which is not available on this server.\n\n' +
                'Try with a *static* sticker or image instead.',
            );
          }
          fs.writeFileSync(tempIn, buffer);
          fs.writeFileSync(textFile, text, 'utf8');
          await ffmpegDrawtext(ffBin, tempIn, tempOut, text, position, true, textFile);
          let webpBuf = fs.readFileSync(tempOut);
          webpBuf = await addExif(webpBuf);
          await sock.sendMessage(
            from,
            {
              sticker: webpBuf,
            },
            {
              quoted: msg,
            },
          );
        } else if (isSticker) {
          // ── Static sticker (WebP) — use sharp
          let webpBuf = await overlayTextSharp(buffer, text, position, 'webp');
          webpBuf = await addExif(webpBuf);
          await sock.sendMessage(
            from,
            {
              sticker: webpBuf,
            },
            {
              quoted: msg,
            },
          );
        } else {
          // ── Static image — use sharp
          const jpgBuf = await overlayTextSharp(buffer, text, position, 'jpeg');
          await sock.sendMessage(
            from,
            {
              image: jpgBuf,
              caption: `✍️ ${text}`,
            },
            {
              quoted: msg,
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
        console.error('[write] error:', err.message || err);
        await sock.sendMessage(from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await extra.reply(`❌ Failed to write text: ${err.message}`);
      } finally {
        tempFiles.forEach((f) => {
          try {
            deleteTempFile(f);
          } catch (_) {}
        });
      }
    },
  },
];
