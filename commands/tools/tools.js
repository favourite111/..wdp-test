// commands/tools/tools.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const fs = require('fs');
const path = require('path');
const os = require('os');
const ffmpegPath = require('../../utils/media/ffmpegPath');
/**
 * ToURL Command
 * Upload any file to pone.rs via URL or quoted media (permanent hosting)
 */

const axios = require('axios');
let _FormData;
const getFormData = () => (_FormData ||= require('form-data'));
const database = require('../../database');
const { envInt: memoryEnvInt, trimSet: trimMemorySet, maxMediaBytes, streamToBuffer } = require('../../utils/runtime/memory');
const dns = require('node:dns').promises;
const net = require('node:net');
let _cheerio;
const getCheerio = () => (_cheerio ||= require('cheerio'));
const APIs = require('../../utils/ai/api');
const { execFile } = require('child_process');
const {
  downloadMediaMessage,
  getDevice,
  downloadContentFromMessage,
} = require('@whiskeysockets/baileys');
const { toPTT } = require('../../utils/media/converter');
const { resolveQuoted } = require('../../utils/media/quotedMedia');
const { sendRichApp, RICH_FALLBACK } = require('../../utils/richApp');
const { sendButtons } = require('../../utils/juneButtons');
const { applyFont } = require('../../utils/text/fontConverter');
const { resolveSenderPhone } = require('../../utils/jidHelper');

// Helpers for audioeffects commands (17 commands)

const TEMP_DIR = path.join(os.tmpdir(), 'june-x-audio');

if (!fs.existsSync(TEMP_DIR))
  fs.mkdirSync(TEMP_DIR, {
    recursive: true,
  });

function rand(ext) {
  return path.join(TEMP_DIR, `${Date.now()}_${Math.floor(Math.random() * 9999)}${ext}`);
}

async function downloadAudio(sock, msg) {
  const resolved = resolveQuoted(msg);
  if (!resolved) return null;
  const { quotedMessage, fullQuoted } = resolved;
  if (!quotedMessage.audioMessage) return null;
  const buffer = await downloadMediaMessage(
    fullQuoted,
    'buffer',
    {},
    {
      logger: undefined,
    },
  );
  const inputPath = rand('.ogg');
  fs.writeFileSync(inputPath, buffer);
  return {
    inputPath,
    buffer,
  };
}

function runFfmpeg(inputPath, outputPath, ffArgs) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath(), ['-y', '-i', inputPath, ...ffArgs, outputPath], (err) => {
      try {
        fs.unlinkSync(inputPath);
      } catch (_) {}
      if (err) return reject(err);
      resolve();
    });
  });
}

async function applyEffect(sock, msg, ffArgs, replyFn) {
  const chatId = msg.key.remoteJid;
  const resolved = resolveQuoted(msg);
  if (!resolved?.quotedMessage?.audioMessage) {
    return replyFn('Reply to an *audio file* with this command to apply the effect.');
  }
  try {
    const { inputPath, buffer } = (await downloadAudio(sock, msg)) || {};
    if (!inputPath) return replyFn('Reply to an *audio file* with this command.');
    const outputPath = rand('.mp3');
    await runFfmpeg(inputPath, outputPath, ffArgs);
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0)
      throw new Error('FFmpeg produced no output');
    const result = fs.readFileSync(outputPath);
    fs.unlinkSync(outputPath);
    await sock.sendMessage(
      chatId,
      {
        audio: result,
        mimetype: 'audio/mpeg',
        fileName: 'effect.mp3',
      },
      {
        quoted: msg,
      },
    );
  } catch (err) {
    replyFn(`🚫 Error: ${err.message}`);
  }
}

// Helpers for .calc


const APP_HTML = fs.readFileSync(path.join(__dirname, 'calculator-html.html'), 'utf8');

// Helpers for .pone

const PONE_BASE = 'https://pone.rs';

// pone.rs is a pomf-style host. Try the known endpoint shapes in order.
const UPLOAD_ATTEMPTS = [
  {
    endpoint: `${PONE_BASE}/upload.php`,
    field: 'files[]',
  },
  {
    endpoint: `${PONE_BASE}/upload`,
    field: 'files[]',
  },
  {
    endpoint: `${PONE_BASE}/upload`,
    field: 'file',
  },
];

/**
 * Pull a hosted URL out of whatever pone.rs returns (JSON or plain text)
 */
function extractUrl(data) {
  if (!data) return null;
  if (typeof data === 'string') {
    const trimmed = data.trim();
    try {
      return extractUrl(JSON.parse(trimmed));
    } catch {
      const match = trimmed.match(/https?:\/\/[^\s"'<>]+/);
      return match ? match[0] : null;
    }
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = extractUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof data === 'object') {
    if (typeof data.url === 'string' && data.url.startsWith('http')) return data.url;
    if (data.files) {
      const found = extractUrl(data.files);
      if (found) return found;
    }
    if (data.data) {
      const found = extractUrl(data.data);
      if (found) return found;
    }
    if (typeof data.url === 'string') return `${PONE_BASE}/${data.url.replace(/^\//, '')}`;
  }
  return null;
}

async function uploadToPone(fileBuffer, fileName, contentType) {
  let lastError;
  for (const { endpoint, field } of UPLOAD_ATTEMPTS) {
    try {
      const form = new (getFormData())();
      form.append(field, fileBuffer, {
        filename: fileName,
        contentType: contentType,
      });
      const { data } = await axios.post(endpoint, form, {
        headers: {
          ...form.getHeaders(),
          'User-Agent': 'Mozilla/5.0',
        },
        timeout: 60000,
        maxBodyLength: maxMediaBytes(),
        maxContentLength: maxMediaBytes(),
      });
      const url = extractUrl(data);
      if (url) return url;
      lastError = new Error('Unexpected response from pone.rs');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Upload failed or was rejected by pone.rs');
}

// Helpers for .repo, .ghz, .gitc

const DEFAULT_REPO = 'Vinpink2/June-Ultra';

const UA = {
  'User-Agent': 'June_X_Ultra',
  Accept: 'application/vnd.github+json',
};

// large link-preview card pointing at the hosting site
const HOST_URL = 'https://host.junex.space';

const HOST_TITLE = 'JUNEX HOSTING';

const HOST_BODY = 'Bot Deployment Platform';

const HOST_THUMB_URL = 'https://u.pone.rs/cdimjeeb.jpeg';

// og:image of host.junex.space

// thumbnail is downloaded once and cached in memory
let hostThumbCache = null;

async function getHostThumb() {
  if (hostThumbCache) return hostThumbCache;
  try {
    const res = await axios.get(HOST_THUMB_URL, {
      responseType: 'arraybuffer',
      maxContentLength: 512 * 1024,
      maxBodyLength: 512 * 1024,
      timeout: 15000,
      headers: {
        'User-Agent': UA['User-Agent'],
      },
    });
    const buf = Buffer.from(res.data);
    if (buf.length) hostThumbCache = buf;
  } catch (err) {
    console.error('[Repo] thumbnail error:', err.message);
  }
  return hostThumbCache;
}

// tap messages already being served (stops the listener and the command both sending)
const handledTaps = new Set();

function claimTap(id) {
  if (!id || handledTaps.has(id)) return false;
  handledTaps.add(id);
  trimMemorySet(handledTaps, memoryEnvInt('JUNE_HANDLED_TAPS_MAX', 5000, { min: 100, max: 100000 }));
  setTimeout(() => handledTaps.delete(id), 60000);
  return true;
}

function parseGitHubUrl(input) {
  try {
    const cleaned = String(input || '')
      .trim()
      .replace(/^(https?:\/\/)?(www\.)?github\.com\//, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/, ''),
    };
  } catch {
    return null;
  }
}

// strips ephemeral / view-once / device-sent wrappers
function unwrap(message) {
  let m = message;
  for (let i = 0; i < 6 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.documentWithCaptionMessage?.message ||
      m.deviceSentMessage?.message ||
      m.editedMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

// returns the button-response part of a message, or null if it isn't a button tap
function getButtonResponse(message) {
  const m = unwrap(message);
  if (!m) return null;
  return (
    m.buttonsResponseMessage ||
    m.templateButtonReplyMessage ||
    m.interactiveResponseMessage ||
    m.listResponseMessage ||
    null
  );
}

// downloads the repo zip to a temp file and sends it, then cleans up
// branch is optional: when missing, GitHub's HEAD (default branch) is used
async function sendRepoZip(sock, chatId, quoted, owner, repo, branch) {
  const ref = branch ? `refs/heads/${branch}` : 'HEAD';
  const zipUrl = `https://github.com/${owner}/${repo}/archive/${ref}.zip`;
  const filePath = path.join(os.tmpdir(), `${repo}-${Date.now()}.zip`);
  try {
    const res = await axios({
      method: 'get',
      url: zipUrl,
      responseType: 'stream',
      timeout: 120000,
      headers: {
        'User-Agent': UA['User-Agent'],
      },
      maxRedirects: 5,
    });
    await new Promise((resolve, reject) => {
      const writer = fs.createWriteStream(filePath);
      res.data.on('error', reject);
      writer.on('error', reject);
      writer.on('finish', resolve);
      res.data.pipe(writer);
    });
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      throw new Error('ZIP download failed — file is empty');
    }
    await sock.sendMessage(
      chatId,
      {
        document: {
          stream: fs.createReadStream(filePath),
        },
        mimetype: 'application/zip',
        fileName: `${repo}.zip`,
      },
      {
        quoted,
      },
    );
  } finally {
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {}
    }
  }
}

async function serveZipTap(sock, chatId, tapMsg, owner, repo, branch) {
  try {
    await sock.sendMessage(chatId, {
      react: {
        text: '⏳',
        key: tapMsg.key,
      },
    });
    await sendRepoZip(sock, chatId, tapMsg, owner, repo, branch);
    await sock.sendMessage(chatId, {
      react: {
        text: '✅',
        key: tapMsg.key,
      },
    });
  } catch (err) {
    console.error('[Repo] ZIP error:', err.message);
    await sock.sendMessage(chatId, {
      react: {
        text: '❌',
        key: tapMsg.key,
      },
    });
  }
}

// Helpers for .gd

const DEVICE_LABELS = {
  android: 'Android',
  ios: 'iOS (iPhone/iPad)',
  web: 'WhatsApp Web',
  desktop: 'WhatsApp Desktop',
  unknown: 'Unknown',
};

// Helpers for .enc

// Lazy-loaded — js-confuser is ~2 MB and only needed when this command actually runs
let JsConfuser = null;

const getJsConfuser = () => (JsConfuser ||= require('js-confuser'));

// Helpers for .get

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const MAX_FILE_SIZE = 25 * 1024 * 1024;

// 25MB

function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const octets = address.split('.').map(Number);
    return (
      octets[0] === 10 ||
      octets[0] === 127 ||
      (octets[0] === 169 && octets[1] === 254) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168) ||
      octets[0] === 0
    );
  }
  if (net.isIPv6(address)) {
    const normalized = address.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      /^(fe[89ab]):/.test(normalized)
    );
  }
  return false;
}

async function assertSafeUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    throw new Error('Invalid URL format.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are allowed.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private and local destinations are not allowed.');
  }
  const addresses = net.isIP(hostname)
    ? [hostname]
    : (
        await dns.lookup(hostname, {
          all: true,
        })
      ).map((result) => result.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new Error('Private and local destinations are not allowed.');
  }
  return parsed.toString();
}

// Helpers for .ssd

const API_BASE = 'https://snapshot.xwolf.space/api/capture';

const VIEWPORTS = ['desktop', 'mobile'];

// Helpers for .ssr

const ssrecordApiBase = 'https://snapshot.xwolf.space/api/record';

const ssrecordVIEWPORTS = ['desktop', 'mobile'];

// tools commands

const commands = [
  // ---- .bass ----
  {
    name: 'bass',
    aliases: ['bassboost', 'bassaudio', 'boostbass'],
    description: 'Add bass boost to an audio file',
    usage: '.bass (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🔊',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'equalizer=f=54:width_type=o:width=2:g=20'], reply);
    },
  },

  // ---- .blown (blo) ----
  {
    name: 'blown',
    aliases: ['blo', 'blownaudio', 'pitcheddown'],
    description: 'Apply blown/pitched-down effect to audio',
    usage: '.blown (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '💨',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'atempo=4/4,asetrate=44500*2/3'], reply);
    },
  },

  // ---- .earrape (ear) ----
  {
    name: 'earrape',
    aliases: ['ear', 'earrapeaudio', 'loudaudio'],
    description: 'Apply ear-rape (extreme volume) effect to audio',
    usage: '.earrape (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '📢',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'volume=12'], reply);
    },
  },

  // ---- .volaudio (va) ----
  {
    name: 'volaudio',
    aliases: ['va', 'volume', 'volumeup'],
    description: 'Boost the volume of an audio file (2x)',
    usage: '.volaudio (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🔉',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'volume=2.0'], reply);
    },
  },

  // ---- .treble (tre) ----
  {
    name: 'treble',
    aliases: ['tre', 'trebleboost', 'trebleaudio'],
    description: 'Boost treble frequencies of an audio file',
    usage: '.treble (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🎶',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'equalizer=f=10000:width_type=o:width=2:g=15'], reply);
    },
  },

  // ---- .fast ----
  {
    name: 'fast',
    aliases: ['speedup', 'speedaudio', 'faster'],
    description: 'Speed up an audio file (1.5x)',
    usage: '.fast (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '⏩',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'atempo=1.5'], reply);
    },
  },

  // ---- .slow ----
  {
    name: 'slow',
    aliases: ['slowdown', 'slowaudio', 'slower'],
    description: 'Slow down an audio file (0.8x)',
    usage: '.slow (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '⏪',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'atempo=0.8'], reply);
    },
  },

  // ---- .reverse (rev) ----
  {
    name: 'reverse',
    aliases: ['rev', 'audioreverse', 'reverseaudio'],
    description: 'Reverse an audio file',
    usage: '.reverse (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🔄',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter_complex', 'areverse'], reply);
    },
  },

  // ---- .echo ----
  {
    name: 'echo',
    aliases: ['audioecho', 'echoaudio', 'echofx'],
    description: 'Add echo effect to an audio file',
    usage: '.echo (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🔁',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'aecho=0.8:0.9:1000:0.3'], reply);
    },
  },

  // ---- .robot (rob) ----
  {
    name: 'robot',
    aliases: ['rob', 'robotvoice', 'robotfx'],
    description: 'Apply robot voice effect to audio',
    usage: '.robot (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🤖',
          key: msg.key,
        },
      });
      await applyEffect(
        sock,
        msg,
        [
          '-filter_complex',
          "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
        ],
        reply,
      );
    },
  },

  // ---- .deep ----
  {
    name: 'deep',
    aliases: ['deepvoice', 'deepfx', 'lowvoice'],
    description: 'Apply deep/low voice effect to audio',
    usage: '.deep (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🎤',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'asetrate=44100*0.7,aresample=44100'], reply);
    },
  },

  // ---- .chipmunk (chi) ----
  {
    name: 'chipmunk',
    aliases: ['chi', 'squeak', 'chipmunkvoice'],
    description: 'Apply chipmunk/high-pitch effect to audio',
    usage: '.chipmunk (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🐿️',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'asetrate=44100*1.5,aresample=44100'], reply);
    },
  },

  // ---- .nightcore (nc) ----
  {
    name: 'nightcore',
    aliases: ['nc', 'nightcoreaudio', 'nightfx'],
    description: 'Apply nightcore effect to audio',
    usage: '.nightcore (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🌙',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-filter:a', 'atempo=1.06,asetrate=44100*1.25'], reply);
    },
  },

  // ---- .instrumental (ins) ----
  {
    name: 'instrumental',
    aliases: ['ins', 'no-vocals', 'beatonly'],
    description: 'Extract instrumental from audio (stereo processing)',
    usage: '.instrumental (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🎸',
          key: msg.key,
        },
      });
      await applyEffect(
        sock,
        msg,
        ['-af', 'pan=stereo|c0=c0|c1=c1,aresample=async=1:first_pts=0'],
        reply,
      );
    },
  },

  // ---- .vocalremove (vr) ----
  {
    name: 'vocalremove',
    aliases: ['vr', 'removevocal', 'novocal', 'vocalremover'],
    description: 'Remove vocals from an audio file (stereo cancellation)',
    usage: '.vocalremove (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🎵',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'pan=stereo|c0=c0|c1=-1*c1'], reply);
    },
  },

  // ---- .karaoke (kar) ----
  {
    name: 'karaoke',
    aliases: ['kar', 'karaokefx', 'singalong'],
    description: 'Create a karaoke version of an audio file',
    usage: '.karaoke (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '🎤',
          key: msg.key,
        },
      });
      await applyEffect(sock, msg, ['-af', 'stereotools=mode=ms>lr'], reply);
    },
  },

  // ---- .toptt (tovn) ----
  {
    name: 'toptt',
    aliases: ['tovn', 'voicenote', 'audiovn'],
    description: 'Convert an audio file to a WhatsApp voice note (PTT)',
    usage: '.toptt (reply to audio)',
    async execute(sock, msg, args, { reply }) {
      const chatId = msg.key.remoteJid;
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      if (!ctx?.quotedMessage?.audioMessage) {
        return reply('Reply to an *audio file* to convert it to a voice note.');
      }
      await sock.sendMessage(chatId, {
        react: {
          text: '🗣️',
          key: msg.key,
        },
      });
      try {
        const fullQuoted = {
          key: {
            remoteJid: ctx.remoteJid || chatId,
            fromMe: false,
            id: ctx.stanzaId,
            participant: ctx.participant,
          },
          message: ctx.quotedMessage,
        };
        const buffer = await downloadMediaMessage(
          fullQuoted,
          'buffer',
          {},
          {
            logger: undefined,
          },
        );
        const pttBuffer = await toPTT(buffer, 'ogg');
        await sock.sendMessage(
          chatId,
          {
            audio: pttBuffer,
            mimetype: 'audio/ogg; codecs=opus',
            ptt: true,
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        reply(`🚫 Error: ${err.message}`);
      }
    },
  },

  // ---- .calc ----
  {
    name: 'calc',
    aliases: ['calculator', 'scientific', 'math'],
    description: 'Open the scientific calculator in WhatsApp',
    usage: '.calc',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, APP_HTML, chatId);
      } catch (error) {
        console.error('[Calc] mini-app unavailable:', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('CALCULATOR'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .tourl (pone) ----
  {
    name: 'tourl',
    aliases: ['pone', 'upload', 'tolink', 'poneupload'],
    description: 'Upload a file to pone.rs via URL or quoted media (permanent hosting)',
    usage: '.tourl <file-url> or reply to media',
    async execute(sock, msg, args, extra) {
      try {
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        let fileBuffer, fileName, contentType, fileSizeKB;
        // ─── MODE 1: Quoted Media ───────────────────────────────
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (quoted) {
          const mediaType = quoted.imageMessage
            ? 'imageMessage'
            : quoted.videoMessage
              ? 'videoMessage'
              : quoted.audioMessage
                ? 'audioMessage'
                : quoted.documentMessage
                  ? 'documentMessage'
                  : quoted.stickerMessage
                    ? 'stickerMessage'
                    : null;
          if (!mediaType) return extra.reply('❌ Quoted message has no supported media!');
          const mediaMsg = quoted[mediaType];
          const fakeMsg = {
            key: msg.message.extendedTextMessage.contextInfo.stanzaId
              ? {
                  ...msg.key,
                  id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                }
              : msg.key,
            message: quoted,
          };
          // Use Baileys downloadMediaMessage
          fileBuffer = await downloadMediaMessage(
            fakeMsg,
            'buffer',
            {},
            {
              logger: sock.logger,
            },
          );
          contentType = mediaMsg.mimetype || 'application/octet-stream';
          const ext = contentType.split('/')[1]?.split(';')[0] || 'bin';
          fileName = mediaMsg.fileName || `upload_${Date.now()}.${ext}`;
          fileSizeKB = (fileBuffer.byteLength / 1024).toFixed(1);
        } else {
          const url = args.join(' ').trim();
          if (!url)
            return extra.reply(
              '❌ Please provide a file URL or reply to a media message!\nExample:\n.tourl https://example.com/image.png',
            );
          const fileResponse = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 30000,
            maxContentLength: maxMediaBytes(),
          });
          const contentDisposition = fileResponse.headers['content-disposition'];
          if (contentDisposition) {
            const match = contentDisposition.match(/filename="?([^";\n]+)"?/);
            if (match) fileName = match[1].trim();
          }
          if (!fileName) {
            const urlPath = url.split('?')[0];
            fileName = urlPath.split('/').pop() || `upload_${Date.now()}`;
          }
          contentType = fileResponse.headers['content-type'] || 'application/octet-stream';
          fileBuffer = Buffer.from(fileResponse.data);
          fileSizeKB = (fileBuffer.byteLength / 1024).toFixed(1);
        }
        // ─── Upload to pone.rs ──────────────────────────────────
        const hostedUrl = await uploadToPone(fileBuffer, fileName, contentType);
        if (!hostedUrl || !hostedUrl.startsWith('http')) {
          throw new Error('Upload failed or was rejected by pone.rs');
        }
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        const hostedName = hostedUrl.split('/').pop();
        const responseText =
          ` *📦 File Hosted on pone.rs*\n\n` +
          ` *File:* ${hostedName}\n` +
          ` *Size:* ${fileSizeKB} KB\n` +
          ` *Hosted:* ${hostedUrl}\n\n` +
          ` ♾️ _This link is permanent_`;
        await sendButtons(
          sock,
          extra.from,
          {
            text: responseText,
            footer: `> Powered by ${database.getBotSetting('botName')}`,
            buttons: [
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '🌐 Open File',
                  url: hostedUrl,
                }),
              },
              {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                  display_text: '📋 Copy Link',
                  copy_code: hostedUrl,
                }),
              },
            ],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('TOURL ERROR:', error);
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errMsg = '❌ Failed to upload to pone.rs: ';
        if (error.code === 'ECONNABORTED') errMsg += 'Request timed out (file may be too large)';
        else if (error.code === 'ERR_FR_MAX_BODY_LENGTH_EXCEEDED')
          errMsg += 'File exceeds the 200MB limit';
        else errMsg += error.message || 'Unknown error';
        await extra.reply(errMsg);
      }
    },
  },

  // ---- .repo ----
  {
    name: 'repo',
    aliases: ['github', 'git', 'source', 'rp', 'script', 'repolink'],
    description: 'Show a GitHub repository with a ZIP download button',
    usage: '.repo [github url or owner/repo]',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const parsed = parseGitHubUrl(args.join(' ').trim() || DEFAULT_REPO);
      if (!parsed) {
        return extra.reply(
          applyFont(
            `┏━━『 REPO 』━━\n\n` +
              `➥ Usage ➜ ${prefix}repo <github url>\n\n` +
              `┗━━━━━━━━━━━━━━━━`,
          ),
        );
      }
      try {
        await sock.sendMessage(chatId, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        const { data: r } = await axios.get(
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
          {
            headers: UA,
            timeout: 15000,
          },
        );
        const token = `gz${Date.now()}`;
        const owner = r.owner.login;
        const name = r.name;
        const branch = r.default_branch;
        // requester tag:
        //  - phone resolved  -> real tag (@number + mentionedJid), WhatsApp shows their name
        //  - phone unknown   -> plain "@pushName" (no ugly LID number), no mention
        const phone = await resolveSenderPhone(sock, msg).catch(() => null);
        const pushName = (msg.pushName || '').trim();
        let tagText;
        let mentionList = [];
        if (phone) {
          tagText = `@${phone}`;
          mentionList = [`${phone}@s.whatsapp.net`];
        } else {
          tagText = `@${pushName || 'there'}`;
        }
        // header and info are fonted separately; the greeting is its own block
        // between them and is NOT passed through applyFont so the tag stays intact
        const head = applyFont(`┏━━『 GITHUB REPOSITORY 』━━\n\n`);
        const greeting = `Hey ${tagText}! 👋\n\n`;
        const info = applyFont(
          `━━━━━━━━━━━━━━━━\n\n` +
            `◆ Stars :   ${r.stargazers_count.toLocaleString()}\n` +
            `◆ Forks :   ${r.forks_count.toLocaleString()}\n` +
            `◆ Issues :  ${r.open_issues_count.toLocaleString()}\n` +
            `◆ Name :    ${r.full_name}\n\n` +
            `┗━━━━━━━━━━━━━━━━`,
        );
        const hostThumb = await getHostThumb();
        await sendButtons(
          sock,
          chatId,
          {
            text: head + greeting + info,
            footer: `Powered by ${database.getBotSetting('botName')}`,
            mentions: mentionList,
            contextInfo: {
              mentionedJid: mentionList,
              externalAdReply: {
                showAdAttribution: false,
                title: HOST_TITLE,
                body: HOST_BODY,
                thumbnail: hostThumb || undefined,
                thumbnailUrl: hostThumb ? undefined : HOST_THUMB_URL,
                sourceUrl: HOST_URL,
                mediaType: 1,
                renderLargerThumbnail: true,
              },
            },
            buttons: [
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '🔗 Open Repo',
                  url: r.html_url,
                }),
              },
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '🌐 Open JuneHosting',
                  url: HOST_URL,
                }),
              },
              // id doubles as a command so the bot's own handler can run it too
              {
                id: `${prefix}ghzip ${owner}/${name} ${branch} ${token}`,
                text: '📦 Download ZIP',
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
        const onTap = async (event) => {
          for (const m of event.messages || []) {
            const resp = getButtonResponse(m.message);
            if (!resp) continue;
            if (!JSON.stringify(resp).includes(token)) continue;
            if (!claimTap(m.key?.id)) continue;
            await serveZipTap(sock, m.key.remoteJid, m, owner, name, branch);
          }
        };
        sock.ev.on('messages.upsert', onTap);
        setTimeout(() => sock.ev.off('messages.upsert', onTap), 10 * 60 * 1000);
      } catch (err) {
        console.error('[Repo] error:', err.message);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        if (err.response?.status === 404) await extra.reply('Repository not found.');
        else if (err.response?.status === 403)
          await extra.reply('GitHub rate limit hit. Try again later.');
      }
    },
  },

  // ---- .ghzip (ghz) ----
  {
    name: 'ghzip',
    aliases: ['ghz', 'zipdl', 'downloadzip'],
    description: 'Internal: used by the Download ZIP button',
    usage: '.ghzip owner/repo branch',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const parsed = parseGitHubUrl(args[0]);
      if (!parsed) return;
      if (!claimTap(msg.key?.id)) return;
      await serveZipTap(sock, extra.from, msg, parsed.owner, parsed.repo, args[1]);
    },
  },

  // ---- .gitclone (gitc) ----
  {
    name: 'gitclone',
    aliases: ['gitc', 'gclone', 'clonerepo', 'clonegit'],
    description: 'Download any public GitHub repository as a ZIP',
    usage: '.gitclone <github url>',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const prefix = database.getBotSetting('prefix') || '.';
      const input = args.join(' ').trim();
      if (!input) {
        return extra.reply(
          applyFont(
            `┏━━『 GITCLONE 』━━\n\n` +
              `➥ Usage ➜ ${prefix}gitclone <github url>\n\n` +
              `➥ Example:\n` +
              `   ${prefix}gitclone https://github.com/owner/repo\n\n` +
              `┗━━━━━━━━━━━━━━━━`,
          ),
        );
      }
      const parsed = parseGitHubUrl(input);
      if (!parsed) {
        return extra.reply(
          applyFont(
            `┏━━『 GITCLONE ERROR 』━━\n\n` +
              `➥ Invalid GitHub URL\n` +
              `➥ Expected: https://github.com/owner/repo\n\n` +
              `┗━━━━━━━━━━━━━━━━`,
          ),
        );
      }
      const { owner, repo } = parsed;
      await sock.sendMessage(chatId, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      // null branch = GitHub's HEAD (always the default branch, no API needed)
      let defaultBranch = null;
      let repoName = repo;
      try {
        const { data: repoData } = await axios.get(
          `https://api.github.com/repos/${owner}/${repo}`,
          {
            headers: UA,
            timeout: 10000,
          },
        );
        defaultBranch = repoData.default_branch || null;
        repoName = repoData.name || repo;
      } catch (err) {
        if (err.response?.status === 404) {
          await sock.sendMessage(chatId, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply(
            applyFont(
              `┏━━『 GITCLONE ERROR 』━━\n\n` +
                `➥ Repository not found\n` +
                `➥ Make sure it exists and is public.\n\n` +
                `┗━━━━━━━━━━━━━━━━`,
            ),
          );
        }
      }
      try {
        await sendRepoZip(sock, chatId, msg, owner, repoName, defaultBranch);
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (err) {
        console.error('[GitClone] error:', err.message);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await extra.reply(
          applyFont(
            `┏━━『 GITCLONE ERROR 』━━\n\n` +
              `➥ Failed  ➜ ZIP Download\n` +
              `➥ Reason  ➜ ${err.message}\n\n` +
              `  Make sure the repo is public.\n\n` +
              `┗━━━━━━━━━━━━━━━━`,
          ),
        );
      }
    },
  },

  // ---- .getdevice (gd) ----
  {
    name: 'getdevice',
    aliases: ['gd', 'device', 'checkdevice', 'devicedetect'],
    description: 'Detect what device a quoted message was sent from',
    usage: '.getdevice device (reply to any message)',
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      // Extract context from any message type that can quote
      const ctx =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo ||
        msg.message?.audioMessage?.contextInfo ||
        msg.message?.stickerMessage?.contextInfo ||
        msg.message?.buttonsResponseMessage?.contextInfo ||
        msg.message?.listResponseMessage?.contextInfo;
      if (!ctx?.stanzaId) {
        return reply(
          ` *Device Checker*\n\nReply to any message to detect what device it was sent from.`,
        );
      }
      const messageId = ctx.stanzaId;
      const device = getDevice(messageId);
      const label = DEVICE_LABELS[device] || `${device}`;
      return reply(`*Device Detected*\n\nThis message was sent from *${label}*`);
    },
  },

  // ---- .encrypt (enc) ----
  {
    name: 'encrypt',
    aliases: ['enc', 'encryptjs', 'obfuscate'],
    description: 'Encrypt/obfuscate a JavaScript file with hard code protection',
    usage: '.encrypt (reply to a .js file)',
    async execute(sock, msg, args, extra) {
      const { from, reply, isOwner } = extra;
      try {
        // Initial reaction
        await sock.sendMessage(from, {
          react: {
            text: '🔐',
            key: msg.key,
          },
        });
        // Derive sender (for logging)
        const sender = msg.key.participant || msg.key.remoteJid;
        // Use system temp directory
        const tempDir = path.join(os.tmpdir(), 'june-x-temp');
        if (!fs.existsSync(tempDir))
          fs.mkdirSync(tempDir, {
            recursive: true,
          });
        // Extract quoted message from any possible message type
        const quotedMsg =
          msg.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
          msg.message?.imageMessage?.contextInfo?.quotedMessage ||
          msg.message?.videoMessage?.contextInfo?.quotedMessage ||
          msg.message?.audioMessage?.contextInfo?.quotedMessage ||
          msg.message?.stickerMessage?.contextInfo?.quotedMessage;
        if (!quotedMsg) {
          return reply(
            '🔐 *Encrypt Command Usage*\n\n' +
              'Reply to a JavaScript (.js) file with `.enc` or `.encrypt`\n\n' +
              '📌 *Example:*\n' +
              '1. Send a .js file\n' +
              '2. Reply to it with `.enc`\n\n' +
              '✨ *Features:*\n' +
              '• Hard code obfuscation\n' +
              '• Variable renaming\n' +
              '• String encoding\n' +
              '• Control flow flattening',
          );
        }
        const doc = quotedMsg.documentMessage;
        if (!doc || !doc.fileName || !doc.fileName.endsWith('.js')) {
          return reply('❌ *Invalid File*\nPlease reply to a JavaScript (.js) file to encrypt.');
        }
        // Download the file (stream -> buffer)
        const stream = await downloadContentFromMessage(doc, 'document');
        const buffer = await streamToBuffer(stream, 5 * 1024 * 1024);
        if (!buffer || buffer.length === 0) {
          throw new Error('Failed to download the file or file is empty!');
        }
        const fileSize = buffer.length;
        const fileSizeKB = (fileSize / 1024).toFixed(2);
        // Check file size (max 5MB to prevent abuse)
        if (fileSize > 5 * 1024 * 1024) {
          return reply('❌ *File Too Large*\nMaximum file size is 5MB for encryption.');
        }
        const fileName = doc.fileName;
        const originalCode = buffer.toString('utf8');
        // Update reaction to show progress
        await sock.sendMessage(from, {
          react: {
            text: '⚙️',
            key: msg.key,
          },
        });
        const obfuscatedCode = await getJsConfuser().obfuscate(originalCode, {
          target: 'node',
          preset: 'high',
          compact: true,
          minify: true,
          flatten: true,
          identifierGenerator: function () {
            const originalString = '晴素晴素晴ˢᵁᴾᴿᴱᴹᴱ素晴晴' + '素晴晴ˢᵁᴾᴿᴱᴹᴱ素晴晴';
            const removeUnwantedChars = (input) => input.replace(/[^a-zA-Z素GIDDY晴TENNOR晴]/g, '');
            const randomString = (length) => {
              let result = '';
              const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
              for (let i = 0; i < length; i++) {
                result += characters.charAt(Math.floor(Math.random() * characters.length));
              }
              return result;
            };
            return removeUnwantedChars(originalString) + randomString(2);
          },
          renameVariables: true,
          renameGlobals: true,
          stringEncoding: true,
          stringSplitting: 0.0,
          stringConcealing: true,
          stringCompression: true,
          duplicateLiteralsRemoval: 1.0,
          shuffle: {
            hash: 0.0,
            true: 0.0,
          },
          stack: true,
          controlFlowFlattening: 1.0,
          opaquePredicates: 0.9,
          deadCode: 0.0,
          dispatcher: true,
          rgf: false,
          calculator: true,
          hexadecimalNumbers: true,
          movedDeclarations: true,
          objectExtraction: true,
          globalConcealing: true,
        });
        const obfuscatedSize = Buffer.byteLength(obfuscatedCode, 'utf8');
        const obfuscatedSizeKB = (obfuscatedSize / 1024).toFixed(2);
        const sizeIncrease = (((obfuscatedSize - fileSize) / fileSize) * 100).toFixed(2);
        // Create temp file (optional backup)
        const timestamp = Date.now();
        const tempFilePath = path.join(tempDir, `encrypted_${timestamp}.js`);
        fs.writeFileSync(tempFilePath, obfuscatedCode);
        // Success reaction
        await sock.sendMessage(from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        // Send obfuscated file back without caption
        await sock.sendMessage(
          from,
          {
            document: Buffer.from(obfuscatedCode, 'utf8'),
            mimetype: 'application/javascript',
            fileName: fileName,
          },
          {
            quoted: msg,
          },
        );
        // Cleanup temp file
        if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
      } catch (error) {
        console.error('Encrypt command error:', error);
        // Send error reaction
        await sock.sendMessage(from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errorMessage = `🚫 *Encryption Error:* ${error.message}`;
        if (error.message.includes('syntax')) {
          errorMessage =
            '❌ *Syntax Error!*\nThe JavaScript file contains syntax errors that prevent encryption.';
        } else if (error.message.includes('download')) {
          errorMessage = '❌ *Download Failed!*\nCould not download the file. Please try again.';
        } else if (error.message.includes('timeout')) {
          errorMessage =
            '⏱️ *Encryption Timeout!*\nThe file might be too complex. Try with a simpler script.';
        }
        return reply(errorMessage);
      }
    },
  },

  // ---- .enhance (enh) ----
  {
    name: 'enhance',
    aliases: ['enh', 'colorenhance', 'upscale', 'enhanceimage'],
    description: 'Enhance and colorize an image using AI',
    usage: '.enhance (reply to an image)',
    async execute(sock, msg, args, extra) {
      await extra.react('🎨');
      try {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const imageMsg = quoted?.imageMessage || msg.message?.imageMessage;
        if (!imageMsg) {
          return extra.reply('❌ Please reply to an image to enhance it.');
        }
        await extra.reply('🎨 Enhancing your image, please wait...');
        const { downloadMediaMessage } = require('@whiskeysockets/baileys');
        const buffer = await downloadMediaMessage(
          {
            key: msg.message?.extendedTextMessage?.contextInfo?.stanzaId
              ? {
                  ...msg.key,
                  id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                }
              : msg.key,
            message: quoted || msg.message,
          },
          'buffer',
          {},
          {
            logger: console,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        // Upload to Uguu.se (48hr temporary hosting)
        let _FormData;
const getFormData = () => (_FormData ||= require('form-data'));
        const form = new (getFormData())();
        form.append('files[]', buffer, {
          filename: 'image.jpg',
          contentType: 'image/jpeg',
        });
        const upload = await axios.post('https://uguu.se/upload', form, {
          headers: form.getHeaders(),
        });
        const imageUrl = upload.data?.files?.[0]?.url;
        if (!imageUrl) throw new Error('Image upload to Uguu failed.');
        // Call Shizo enhance API
        const { data } = await axios.get(
          `https://api.shizo.top/ai/enhance?apikey=shizo&url=${encodeURIComponent(imageUrl)}`,
        );
        if (!data.status || !data.result) {
          throw new Error('Enhancement failed. No result returned.');
        }
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: data.result,
            },
            caption: '✨ *AI Enhanced Image*\n\n_Powered by Shizo AI_',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .fetch (get) ----
  {
    name: 'fetch',
    aliases: ['get', 'browse', 'request', 'curl', 'urlfetch'],
    description: 'Fetch/send a request to a URL using any HTTP method',
    usage:
      '.get [method] <url> [json body] e.g. .get https://example.com .get POST https://api.example.com/x {"key":"value"}',
    ownerOnly: false,
    async execute(sock, msg, args, extra) {
      try {
        await sock.sendMessage(extra.from, {
          react: {
            text: '🔍',
            key: msg.key,
          },
        });
        if (!args.length) {
          return await sock.sendMessage(
            extra.from,
            {
              text:
                '❌ Please provide a URL to fetch.\n\n' +
                '.get [method] <url> [json body] e.g. .get https://example.com .get POST https://api.example.com/x {"key":"value"}',
            },
            {
              quoted: msg,
            },
          );
        }
        // Optional leading HTTP method
        let method = 'GET';
        let rest = [...args];
        if (METHODS.includes(rest[0].toUpperCase())) {
          method = rest[0].toUpperCase();
          rest = rest.slice(1);
        }
        let url = rest.shift();
        if (!url) {
          return await sock.sendMessage(
            extra.from,
            {
              text: '❌ Please provide a valid URL to fetch.',
            },
            {
              quoted: msg,
            },
          );
        }
        try {
          url = await assertSafeUrl(url);
        } catch (urlError) {
          return await sock.sendMessage(
            extra.from,
            {
              text: `❌ ${urlError.message}`,
            },
            {
              quoted: msg,
            },
          );
        }
        // Remaining args form the request body (POST/PUT/PATCH)
        const bodyText = rest.join(' ').trim();
        let data;
        let requestHeaders = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        };
        if (bodyText && ['POST', 'PUT', 'PATCH'].includes(method)) {
          try {
            data = JSON.parse(bodyText);
            requestHeaders['Content-Type'] = 'application/json';
          } catch {
            data = bodyText;
            requestHeaders['Content-Type'] = 'text/plain';
          }
        }
        const response = await axios({
          method,
          url,
          data,
          responseType: 'arraybuffer',
          timeout: 70000,
          maxContentLength: MAX_FILE_SIZE,
          maxBodyLength: 2 * 1024 * 1024,
          maxRedirects: 3,
          validateStatus: () => true,
          // handle non-2xx ourselves
          headers: requestHeaders,
        });
        const contentType = response.headers['content-type'] || '';
        const buffer = Buffer.from(response.data);
        const filename = url.split('/').pop()?.split('?')[0] || 'file';
        if (response.status >= 400) {
          const preview = buffer.toString('utf8').slice(0, 1500);
          return await sock.sendMessage(
            extra.from,
            {
              text: preview
                ? '```\n' + preview + '\n```'
                : `❌ ${response.status} — empty response body`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (buffer.length > MAX_FILE_SIZE) {
          return await sock.sendMessage(
            extra.from,
            {
              text: `❌ File is too large (${(buffer.length / (1024 * 1024)).toFixed(2)}MB). Maximum allowed size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('application/json')) {
          try {
            const json = JSON.parse(buffer.toString());
            const jsonString = JSON.stringify(json, null, 2);
            return await sock.sendMessage(
              extra.from,
              {
                text: '```json\n' + jsonString + '\n```',
              },
              {
                quoted: msg,
              },
            );
          } catch (parseError) {
            return await sock.sendMessage(
              extra.from,
              {
                text: buffer.toString(),
              },
              {
                quoted: msg,
              },
            );
          }
        }
        if (contentType.includes('text/html') || contentType.includes('text/')) {
          return await sock.sendMessage(
            extra.from,
            {
              text: buffer.toString(),
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('image')) {
          if (buffer.length > 16 * 1024 * 1024) {
            return await sock.sendMessage(
              extra.from,
              {
                document: buffer,
                fileName: filename,
                mimetype: contentType,
              },
              {
                quoted: msg,
              },
            );
          }
          return await sock.sendMessage(
            extra.from,
            {
              image: buffer,
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('video')) {
          if (buffer.length > 16 * 1024 * 1024) {
            return await sock.sendMessage(
              extra.from,
              {
                document: buffer,
                fileName: filename,
                mimetype: contentType,
                caption: `📹 Video too large for inline display. Sent as document.`,
              },
              {
                quoted: msg,
              },
            );
          }
          return await sock.sendMessage(
            extra.from,
            {
              video: buffer,
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('audio')) {
          return await sock.sendMessage(
            extra.from,
            {
              audio: buffer,
              mimetype: contentType,
              fileName: filename,
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('application/pdf')) {
          return await sock.sendMessage(
            extra.from,
            {
              document: buffer,
              mimetype: 'application/pdf',
              fileName: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (contentType.includes('application')) {
          return await sock.sendMessage(
            extra.from,
            {
              document: buffer,
              mimetype: contentType,
              fileName: filename,
            },
            {
              quoted: msg,
            },
          );
        }
        // No body / unknown type fallback
        if (buffer.length === 0) {
          return await sock.sendMessage(
            extra.from,
            {
              text: `❌ ${response.status} — empty response body`,
            },
            {
              quoted: msg,
            },
          );
        }
        return await sock.sendMessage(
          extra.from,
          {
            document: buffer,
            fileName: filename,
            mimetype: contentType || 'application/octet-stream',
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[fetch]', error.message);
        let errorMessage = '❌ Failed to fetch the URL. ';
        if (error.code === 'ECONNABORTED') {
          errorMessage += 'Request timeout. The server took too long to respond.';
        } else if (error.response) {
          errorMessage += `Server responded with status: ${error.response.status}`;
        } else if (error.request) {
          errorMessage += 'No response received from server.';
        } else {
          errorMessage += 'Please check the URL and try again.';
        }
        await sock.sendMessage(
          extra.from,
          {
            text: errorMessage,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .mediafire (mf) ----
  {
    name: 'mediafire',
    aliases: ['mf', 'mediafiredl', 'mfdl'],
    description: 'Download a file from a MediaFire link',
    usage: '.mediafire <link>',
    async execute(sock, msg, args, extra) {
      const from = extra.from;
      const url = args[0];
      if (!url || !url.includes('mediafire.com')) {
        return sock.sendMessage(
          from,
          {
            text: '◆ *MEDIAFIRE DOWNLOADER*\n\nProvide a valid MediaFire link.\n\n*Usage:* .mediafire <link>',
          },
          {
            quoted: msg,
          },
        );
      }
      try {
        // Fetch the MediaFire page
        const { data: html } = await axios.get(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
          },
          timeout: 15000,
        });
        const $ = getCheerio().load(html);
        // Extract direct download link
        const directLink =
          $('a#downloadButton').attr('href') ||
          $('a.popsok').attr('href') ||
          $('[aria-label="Download file"]').attr('href');
        // Extract file name
        const fileName =
          $('.filename').text().trim() ||
          $('meta[property="og:title"]').attr('content') ||
          'downloaded_file';
        // Extract file size
        const fileSize =
          $('.subheading').first().text().trim() || $('.file-size').text().trim() || 'Unknown';
        if (!directLink) {
          return sock.sendMessage(
            from,
            {
              text: '❌ Could not extract download link. The file may be private or removed.',
            },
            {
              quoted: msg,
            },
          );
        }
        // Download the file
        const fileResponse = await axios.get(directLink, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          },
          timeout: 60000,
          maxContentLength: maxMediaBytes(),
        });
        const buffer = Buffer.from(fileResponse.data);
        const mime = fileResponse.headers['content-type'] || 'application/octet-stream';
        // Send as document
        await sock.sendMessage(
          from,
          {
            document: buffer,
            mimetype: mime,
            fileName: fileName,
            caption: `◆ *${fileName}*\n◇ Via MediaFire Downloader`,
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[mediafire]', err.message);
        await sock.sendMessage(
          from,
          {
            text: `❌ Failed to download.\n\n_${err.message}_`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .ocr ----
  {
    name: 'ocr',
    aliases: ['readtext', 'imagetext', 'textread'],
    description: 'Extract text from an image',
    usage: '.ocr (reply to an image)',
    async execute(sock, msg, args, extra) {
      try {
        const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const imageMsg = quotedMsg?.imageMessage || msg.message?.imageMessage;
        if (!imageMsg)
          return extra.reply(
            '⚠️ Send or reply to an *image* with the caption *.ocr* to extract text.',
          );
        if (!/image/.test(imageMsg.mimetype || ''))
          return extra.reply('⚠️ This command only works with *images*!');
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        const stream = await downloadContentFromMessage(imageMsg, 'image');
        const buffer = await streamToBuffer(stream, 10 * 1024 * 1024);
        const mimeType = /png/.test(imageMsg.mimetype) ? 'image/png' : 'image/jpeg';
        const imageBase64 = buffer.toString('base64');
        const res = await axios.post(
          'https://staging-ai-image-ocr-266i.frontend.encr.app/api/ocr/process',
          {
            imageBase64,
            mimeType,
          },
          {
            headers: {
              'content-type': 'application/json',
            },
          },
        );
        const text = res.data.extractedText?.trim() || '❌ No text detected in the image.';
        await extra.reply(`📄 *Extracted Text:*\n\n${text}`);
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('OCR Error:', error);
        await extra.reply('💥 Failed to read text from image. Please try again later.');
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .q ----
  {
    name: 'q',
    aliases: ['quotedinfo', 'quoted', 'msginfo'],
    description: 'Get detailed information about a quoted message',
    usage: '.q (reply to any message)',
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        if (!ctx?.quotedMessage) return extra.reply('❌ Reply to the message you want to inspect.');
        const quotedType = Object.keys(ctx.quotedMessage)[0] || 'unknown';
        const qm = ctx.quotedMessage;
        const messageData = {
          type: quotedType,
          sender: ctx.participant || ctx.remoteJid || 'unknown',
          chat: extra.from,
          stanzaId: ctx.stanzaId || '',
          text: qm?.conversation || qm?.extendedTextMessage?.text || '',
          caption:
            qm?.imageMessage?.caption ||
            qm?.videoMessage?.caption ||
            qm?.documentMessage?.caption ||
            '',
          mimetype:
            qm?.imageMessage?.mimetype ||
            qm?.videoMessage?.mimetype ||
            qm?.audioMessage?.mimetype ||
            qm?.documentMessage?.mimetype ||
            '',
          fileName: qm?.documentMessage?.fileName || '',
          isForwarded: qm?.[quotedType]?.isForwarded || false,
          forwardingScore: qm?.[quotedType]?.forwardingScore || 0,
          hasMedia: [
            'imageMessage',
            'videoMessage',
            'audioMessage',
            'documentMessage',
            'stickerMessage',
          ].includes(quotedType),
        };
        await sock.sendMessage(
          extra.from,
          {
            text: `📋 *Quoted Message Info*\n\n\`\`\`json\n${JSON.stringify(messageData, null, 2)}\n\`\`\``,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[QUOTEDINFO ERROR]', error);
        await extra.reply('❌ Failed to fetch quoted message information.');
      }
    },
  },

  // ---- .shorturl (shor) ----
  {
    name: 'shorturl',
    aliases: ['shor', 'shortlink', 'shorten'],
    description: 'Create a short URL from a long link',
    usage: '.shorturl <url>',
    async execute(sock, msg, args, extra) {
      try {
        const url = args.join(' ').trim();
        if (!url)
          return extra.reply(
            'âŒ Please provide a link to shorten!\nExample:\n.shorturl https://google.com',
          );
        await sock.sendMessage(extra.from, {
          react: {
            text: 'â³',
            key: msg.key,
          },
        });
        const { data: shortUrl } = await axios.get(
          `https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`,
        );
        await sock.sendMessage(extra.from, {
          react: {
            text: 'âœ…',
            key: msg.key,
          },
        });
        const responseText =
          ` *Short URL Created*\n\n` + ` *Original:* ${url}\n` + ` *Shortened:* ${shortUrl}`;
        await sendButtons(
          sock,
          extra.from,
          {
            text: responseText,
            footer: `> Powered by ${database.getBotSetting('botName')}`,
            buttons: [
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: 'Open Link',
                  url: shortUrl,
                }),
              },
              {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                  display_text: '‹ Copy URL',
                  copy_code: shortUrl,
                }),
              },
            ],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('SHORTLINK ERROR:', error);
        await sock.sendMessage(extra.from, {
          react: {
            text: 'âŒ',
            key: msg.key,
          },
        });
        await extra.reply('âŒ Failed to create shortlink: ' + (error.message || error));
      }
    },
  },

  // ---- .ssdsktp (ssd) ----
  {
    name: 'ssdsktp',
    aliases: ['ssd', 'capture', 'ssdesktop', 'desktopss'],
    description: 'Take a screenshot of a website',
    usage: '.ssdsktp ss <url> [desktop | mobile]',
    async execute(sock, msg, args, extra) {
      try {
        const input = args[0];
        const viewport = VIEWPORTS.includes(args[1]?.toLowerCase())
          ? args[1].toLowerCase()
          : 'desktop';
        if (!input) {
          return extra.reply(
            '📸 Provide a URL to screenshot!\n\n' +
              'Usage: `.ss <url> [desktop | mobile]`\n' +
              'Example: `.ss https://google.com mobile`',
          );
        }
        const siteUrl = input.startsWith('http') ? input : `https://${input}`;
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        const response = await axios.get(API_BASE, {
          params: {
            siteUrl,
            viewport,
          },
          responseType: 'arraybuffer',
          timeout: 60000,
        });
        const imageBuffer = Buffer.from(response.data);
        if (!imageBuffer || imageBuffer.length === 0) {
          await sock.sendMessage(extra.from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply('❌ Failed to capture. Site may be unreachable.');
        }
        const contentType = response.headers['content-type'] || 'image/png';
        await sock.sendMessage(
          extra.from,
          {
            image: imageBuffer,
            mimetype: contentType,
            caption: `📸 *${siteUrl}*\n📱 Viewport: ${viewport}\n\n> ${database.getBotSetting('botName')}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[SS] error:', error.message);
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errMsg = `❌ Failed to capture: ${error.message}`;
        if (error.code === 'ECONNABORTED')
          errMsg = '❌ Request timed out. The site took too long to load.';
        else if (error.response?.status === 400)
          errMsg = '❌ Invalid URL. Please check and try again.';
        else if (error.response?.status === 500) errMsg = '❌ API server error. Try again later.';
        await extra.reply(errMsg);
      }
    },
  },

  // ---- .ssrecord (ssr) ----
  {
    name: 'ssrecord',
    aliases: ['ssr', 'webrecord', 'screenrecord', 'recordweb'],
    description: 'Record a website screen as a video',
    usage: '.ssrecord <url> [desktop | mobile]',
    async execute(sock, msg, args, extra) {
      try {
        const input = args[0];
        const viewport = ssrecordVIEWPORTS.includes(args[1]?.toLowerCase())
          ? args[1].toLowerCase()
          : 'desktop';
        if (!input) {
          return extra.reply(
            '🎥 Provide a URL to record!\n\n' +
              'Usage: `.ssrecord <url> [desktop | mobile]`\n' +
              'Example: `.ssrecord https://google.com mobile`',
          );
        }
        // Ensure URL has protocol
        const siteUrl = input.startsWith('http') ? input : `https://${input}`;
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        await extra.reply(
          `🎥 Recording *${siteUrl}* on *${viewport}*...\nThis may take a few seconds.`,
        );
        const response = await axios.get(ssrecordApiBase, {
          params: {
            siteUrl,
            viewport,
          },
          responseType: 'arraybuffer',
          timeout: 60000,
        });
        const videoBuffer = Buffer.from(response.data);
        if (!videoBuffer || videoBuffer.length === 0) {
          await sock.sendMessage(extra.from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply('❌ Failed to record. Site may be unreachable.');
        }
        const sizeMB = (videoBuffer.length / 1048576).toFixed(2);
        await sock.sendMessage(
          extra.from,
          {
            video: videoBuffer,
            mimetype: 'video/webm',
            caption: `🎥 *${siteUrl}*\n📱 Viewport: ${viewport}\n📦 Size: ${sizeMB} MB\n\n> ${database.getBotSetting('botName')}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[SSRecord] error:', error.message);
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errMsg = `❌ Failed to record: ${error.message}`;
        if (error.code === 'ECONNABORTED')
          errMsg = '❌ Request timed out. The site took too long to load.';
        else if (error.response?.status === 400)
          errMsg = '❌ Invalid URL. Please check and try again.';
        else if (error.response?.status === 500) errMsg = '❌ API server error. Try again later.';
        await extra.reply(errMsg);
      }
    },
  },

  // ---- .translate (trt) ----
  {
    name: 'translate',
    aliases: ['trt', 'trans', 'translator'],
    description: 'Translate text',
    usage: '.translate <lang_code> <text>',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      if (args.length < 2) {
        return await sock.sendMessage(
          chatId,
          {
            text: 'Usage: .translate <lang_code> <text>\nExample: .translate es Hello there',
          },
          {
            quoted: msg,
          },
        );
      }
      const to = args[0];
      const text = args.slice(1).join(' ');
      try {
        const { translation } = await APIs.translate(text, to);
        await sock.sendMessage(
          chatId,
          {
            text: translation,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[translate]', error.message);
        await sock.sendMessage(
          chatId,
          {
            text: '❌ Translation failed.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .uguu ----
  {
    name: 'uguu',
    aliases: ['temp', 'temphost', 'uguuupload'],
    description: 'Upload a file to uguu.se via URL or quoted media (temporary 48hr hosting)',
    usage: '.uguu <file-url> or reply to media',
    async execute(sock, msg, args, extra) {
      try {
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        let fileBuffer, fileName, contentType, fileSizeKB;
        // ─── MODE 1: Quoted Media ───────────────────────────────────────
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (quoted) {
          const mediaType = quoted.imageMessage
            ? 'imageMessage'
            : quoted.videoMessage
              ? 'videoMessage'
              : quoted.audioMessage
                ? 'audioMessage'
                : quoted.documentMessage
                  ? 'documentMessage'
                  : quoted.stickerMessage
                    ? 'stickerMessage'
                    : null;
          if (!mediaType) {
            return extra.reply('❌ Quoted message has no supported media!');
          }
          const mediaMsg = quoted[mediaType];
          // Build a fake message object for downloadMediaMessage
          const fakeMsg = {
            key: {
              ...msg.key,
            },
            message: quoted,
          };
          fileBuffer = await downloadMediaMessage(
            fakeMsg,
            'buffer',
            {},
            {
              logger: undefined,
            },
          );
          contentType = mediaMsg.mimetype || 'application/octet-stream';
          const ext = contentType.split('/')[1]?.split(';')[0] || 'bin';
          fileName = mediaMsg.fileName || `upload_${Date.now()}.${ext}`;
          fileSizeKB = (fileBuffer.byteLength / 1024).toFixed(1);
        } else {
          const url = args.join(' ').trim();
          if (!url) {
            return extra.reply(
              '❌ Please provide a file URL or reply to a media message!\nExample:\n.uguu https://example.com/image.png',
            );
          }
          const fileResponse = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 30000,
            maxBodyLength: maxMediaBytes(),
          });
          const contentDisposition = fileResponse.headers['content-disposition'];
          if (contentDisposition) {
            const match = contentDisposition.match(/filename="?([^";\n]+)"?/);
            if (match) fileName = match[1].trim();
          }
          if (!fileName) {
            const urlPath = url.split('?')[0];
            fileName = urlPath.split('/').pop() || `upload_${Date.now()}`;
          }
          contentType = fileResponse.headers['content-type'] || 'application/octet-stream';
          fileBuffer = Buffer.from(fileResponse.data);
          fileSizeKB = (fileBuffer.byteLength / 1024).toFixed(1);
        }
        // ─── Upload to Uguu.se ──────────────────────────────────────────
        const form = new (getFormData())();
        form.append('files[]', fileBuffer, {
          filename: fileName,
          contentType,
        });
        const { data: uguuRes } = await axios.post('https://uguu.se/upload.php', form, {
          headers: {
            ...form.getHeaders(),
            'User-Agent': 'Mozilla/5.0',
          },
          timeout: 60000,
        });
        if (!uguuRes?.success || !uguuRes?.files?.length) {
          throw new Error('Uguu returned an invalid response');
        }
        const hostedUrl = uguuRes.files[0].url;
        const hostedName = uguuRes.files[0].name;
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        const responseText =
          ` *⏱️ File Hosted on Uguu.se*\n\n` +
          ` *File:* ${hostedName}\n` +
          ` *Size:* ${fileSizeKB} KB\n` +
          ` *Hosted:* ${hostedUrl}\n\n` +
          ` ⚠️ _This link expires in ~48 hours_`;
        await sendButtons(
          sock,
          extra.from,
          {
            text: responseText,
            footer: `> Powered by ${database.getBotSetting('botName')}`,
            buttons: [
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '🌐 Open File',
                  url: hostedUrl,
                }),
              },
              {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                  display_text: '📋 Copy Link',
                  copy_code: hostedUrl,
                }),
              },
            ],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('UGUU ERROR:', error);
        await sock.sendMessage(extra.from, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        let errMsg = '❌ Failed to upload to Uguu: ';
        if (error.code === 'ECONNABORTED') errMsg += 'Request timed out (file may be too large)';
        else if (error.response?.status === 413) errMsg += 'File is too large for Uguu';
        else errMsg += error.message || error;
        await extra.reply(errMsg);
      }
    },
  },
];
