// commands/owner/owner.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const database = require('../../database');
const {
  envInt: memoryEnvInt,
  trimMap: trimMemoryMap,
  registerMemoryCleaner,
  streamToBuffer,
  maxMediaBytes,
} = require('../../utils/runtime/memory');
// Personal, DM-only sticker collector. State and sticker bytes live in data/,
// which June-Ultra's loader preserves when it updates the bot core.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const stealthMode = require('../../utils/stealthMode');
const juneAuth = require('../../utils/store/juneAuth');
let _ffmpeg;
const getFfmpeg = () => {
  if (!_ffmpeg) {
    _ffmpeg = require('fluent-ffmpeg');
    try { _ffmpeg.setFfmpegPath(ffmpegBinary()); } catch (_) {}
  }
  return _ffmpeg;
};
const ffmpegBinary = require('../../utils/media/ffmpegPath');
/**
 * Mode Command
 * Set bot mode: public | private | group | pm
 */

const botMode = require('../../utils/botMode');
// Pinger Command — Owner only

const pinger = require('../../utils/pinger');
const https = require('https');
const http = require('http');
const commandToggle = require('../../utils/commands/commandToggle');
const {
  resolvePhone,
  isLidJid,
  jidUser,
  normalizeJidWithLid,
  buildComparableIds,
  getLidMappingValue,
  rememberParticipantLidMapping,
  isPnJid,
} = require('../../utils/jidHelper');
const {
  downloadContentFromMessage,
  getMessageEditStats,
  getMessageSecretStoreInfo,
  downloadMediaMessage,
  normalizeMessageContent,
  jidNormalizedUser,
  extractUrlFromText,
  getUrlInfo,
} = require('@whiskeysockets/baileys');
const { SETTING, selfChatJid } = require('../../utils/statusTextEdit');
const {
  loadSettings: autogroupstatusemojiLoadSettings,
  saveSettings: autogroupstatusemojiSaveSettings,
} = database;
/**
 * Auto-React configuration command.
 * Settings are persisted through the shared SQLite bot_settings infrastructure.
 */
const { load, save } = require('../../utils/autoReact');
const { runPresenceCommand } = require('../../utils/presenceSettings');
const {
  getDeliveryMode,
  setDeliveryMode,
  getAutoViewOnceEnabled,
  setAutoViewOnceEnabled,
} = require('../../utils/viewOnce/viewOnceSettings');
const { resolveQuoted } = require('../../utils/media/quotedMedia');
/**
 * Owner-only, purpose-built real diagnostic runner for MEDIA-CMD.
 * Other categories are intentionally out of scope.
 */
const { runMediaDiagnostics, formatMediaReport } = require('../../utils/mediaDiagnostics');
const { fetchNewsletterMetadata } = require('../../utils/newsletterMetadata');
const { PassThrough } = require('stream');
const { webp2png, webp2mp4 } = require('../../utils/media/webp2mp4');
/**
 * My Groups — lists every group the bot is in.
 * .mygroups         → full list (one message)
 * .mygroups <n>     → full details of group #n
 * Owner only
 */

const { sendButtons } = require('../../utils/juneButtons');
const {
  unwrapMessage: savestatusUnwrapMessage,
  getMessageContextInfo,
  isViewOnceMessage: savestatusIsViewOnceMessage,
  isSingleEmojiTrigger,
  isStickerTrigger,
  revealViewOnce,
} = require('../../utils/viewOnce/viewOnce');
const {
  getTempDir,
  deleteTempFile,
  createTempFilePath,
} = require('../../utils/runtime/tempManager');
const {
  getCurrentFont,
  setCurrentFont,
  getFontList,
  FONTS,
} = require('../../utils/text/fontConverter');
const { shutdownNow } = require('../../utils/runtime/shutdown');
const { pipeline } = require('stream/promises');

// Helpers for .asud

async function resolveToPhone(sock, jid, options = {}) {
  const phone = await resolvePhone(sock, jid, options);
  const digits = phone ? String(phone).replace(/\D/g, '') : '';
  return digits.length >= 7 ? digits : null;
}

// Helpers for .aol

const HEARTBEAT_MS = 10_000;

// ping presence every 10 s

let _interval = null;

function loadSettings() {
  return {
    enabled: database.getBotSetting('alwaysOnline') || false,
  };
}

function saveSettings(s) {
  database.setBotSetting('alwaysOnline', !!s.enabled);
}

function startHeartbeat(sock) {
  if (_interval) clearInterval(_interval);
  sock.sendPresenceUpdate('available').catch(() => {});
  _interval = setInterval(() => {
    sock.sendPresenceUpdate('available').catch(() => {});
  }, HEARTBEAT_MS);
}

function stopHeartbeat(sock) {
  if (_interval) {
    clearInterval(_interval);
    _interval = null;
  }
  if (sock) sock.sendPresenceUpdate('unavailable').catch(() => {});
}

// Helpers for .anb

// SCOPE   : Owner — Global (Groups + DMs)

const antibugDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ac

// Helpers for .acm

// Handle: .anticallmsg set <text>
async function handleSet(sock, msg, args, extra) {
  const customMessage = args.slice(1).join(' ').trim();
  if (!customMessage) {
    return extra.reply(
      "❌ Please provide a message.\n\nExample: `.anticallmsg set Sorry, I don't accept calls!`",
    );
  }
  if (customMessage.length > 500) {
    return extra.reply('❌ Message is too long. Maximum 500 characters.');
  }
  try {
    const database = require('../../database');
    database.setBotSetting('anticallMessage', customMessage);
    database.setBotSetting('anticallNotify', true);
    return extra.reply(`✅ *Custom message set!*\n\n"${customMessage}"`);
  } catch (err) {
    console.error('[anticallmsg set]', err.message);
    return extra.reply('❌ Failed to update message.');
  }
}

// Handle: .anticallmsg view
async function handleView(sock, msg, extra) {
  const currentMessage = database.getDefaultGroupSettings().anticallMessage;
  const isNotifyEnabled = database.getDefaultGroupSettings().anticallNotify;
  if (!isNotifyEnabled) {
    return extra.reply('📵 *Message sending is disabled.*\n\nUse `.anticallmsg reset` to enable.');
  }
  if (currentMessage) {
    return extra.reply(`📝 *Current Custom Message:*\n\n"${currentMessage}"`);
  }
  const defaultPreset = database.ANTICALL_PRESETS[0];
  return extra.reply(
    `📝 *Current Message (Default Preset):*\n\n` +
      `${defaultPreset.emoji} "${defaultPreset.message}"`,
  );
}

// Handle: .anticallmsg reset
async function handleReset(sock, msg, extra) {
  try {
    const database = require('../../database');
    database.setBotSetting('anticallMessage', database.BOT_SETTINGS_DEFAULTS.anticallMessage);
    database.setBotSetting('anticallNotify', database.BOT_SETTINGS_DEFAULTS.anticallNotify);
    return extra.reply(
      '✅ *Message reset to default preset.*\n\n' +
        '📵 "Sorry, I don\'t accept WhatsApp calls. Please send a message."',
    );
  } catch (err) {
    console.error('[anticallmsg reset]', err.message);
    return extra.reply('❌ Failed to reset message.');
  }
}

// Handle: .anticallmsg off
async function handleOff(sock, msg, extra) {
  try {
    const database = require('../../database');
    database.setBotSetting('anticallNotify', false);
    return extra.reply(
      '✅ *Message sending disabled.*\n\n' + 'Calls will be declined without sending a message.',
    );
  } catch (err) {
    console.error('[anticallmsg off]', err.message);
    return extra.reply('❌ Failed to update settings.');
  }
}

// Handle: .anticallmsg presets
async function handlePresets(sock, msg, extra) {
  const presets = database.ANTICALL_PRESETS;
  let presetList = '📋 *Available Presets:*\n\n';
  presets.forEach((preset) => {
    presetList += `*${preset.id}.* ${preset.emoji} "${preset.message}"\n\n`;
  });
  presetList += '_Use: `.anticallmsg preset <id>`_\n_Example: `.anticallmsg preset 3`_';
  return extra.reply(presetList);
}

// Handle: .anticallmsg preset <id>
async function handlePreset(sock, msg, args, extra) {
  const presetId = parseInt(args[1]);
  const presets = database.ANTICALL_PRESETS;
  if (!presetId || presetId < 1 || presetId > presets.length) {
    return extra.reply(`❌ Invalid preset ID. Choose 1-${presets.length}.`);
  }
  const selectedPreset = presets.find((p) => p.id === presetId);
  try {
    const database = require('../../database');
    database.setBotSetting('anticallMessage', selectedPreset.message);
    database.setBotSetting('anticallNotify', true);
    return extra.reply(
      `✅ *Preset #${presetId} activated!*\n\n` +
        `${selectedPreset.emoji} "${selectedPreset.message}"`,
    );
  } catch (err) {
    console.error('[anticallmsg preset]', err.message);
    return extra.reply('❌ Failed to apply preset.');
  }
}

// Handle: .anticallmsg test
async function handleTest(sock, msg, extra) {
  const currentMessage = database.getDefaultGroupSettings().anticallMessage;
  const isNotifyEnabled = database.getDefaultGroupSettings().anticallNotify;
  if (!isNotifyEnabled) {
    return extra.reply(
      '📵 *Message sending is disabled.*\n\n' +
        'Enable it first with `.anticallmsg reset` or `.anticallmsg set`.',
    );
  }
  const testMessage = currentMessage || database.ANTICALL_PRESETS[0].message;
  try {
    const senderJid = msg.key.participant || msg.key.remoteJid;
    const tag = `@${String(senderJid).split('@')[0].split(':')[0]}`;
    const taggedMessage = /\{user\}|\{tag\}|@user\b/i.test(testMessage)
      ? testMessage.replace(/\{user\}|\{tag\}|@user\b/gi, tag)
      : `${tag} ${testMessage}`;
    await sock.sendMessage(msg.key.remoteJid, {
      text: `🧪 *Test Message Preview:*\n\n"${taggedMessage}"`,
      mentions: [senderJid],
    });
    return extra.reply('✅ Test message sent! Check the chat above.');
  } catch (err) {
    console.error('[anticallmsg test]', err.message);
    return extra.reply('❌ Failed to send test message.');
  }
}

// Helpers for .adel

const messageStore = new Map();
const ANTIDELETE_RAM_CHATS = memoryEnvInt('JUNE_ANTIDELETE_RAM_CHATS', 100, { min: 10, max: 5000 });
const ANTIDELETE_RAM_PER_CHAT = memoryEnvInt('JUNE_ANTIDELETE_RAM_PER_CHAT', 100, { min: 5, max: 1000 });
const ANTIDELETE_PENDING_MAX = memoryEnvInt('JUNE_ANTIDELETE_PENDING_MAX', 1000, { min: 50, max: 50000 });

const pendingPersistence = new Map();

const PERSIST_DEBOUNCE_MS = 2_000;

const PERSIST_RETRY_INTERVAL_MS = 5_000;

let persistenceTimer = null;

const getMode = () => database.getAntideleteMode();

const getTimezone = () => database.getTimeZone();

const MEDIA_MAP = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document',
};

const VIEW_ONCE_WRAPPERS = ['viewOnceMessageV2Extension', 'viewOnceMessageV2', 'viewOnceMessage'];

function isViewOnceMessage(raw) {
  let current = raw || {};
  for (let depth = 0; depth < 8; depth++) {
    if (VIEW_ONCE_WRAPPERS.some((key) => current[key])) return true;
    const next =
      current.ephemeralMessage?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessage?.message ||
      current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return false;
}

function unwrap(raw) {
  let current = raw || {};
  for (let depth = 0; depth < 8; depth++) {
    const next =
      current.ephemeralMessage?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessage?.message ||
      current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return current;
}

function recordKey(chatId, messageId) {
  return `${String(chatId)}\u0000${String(messageId)}`;
}

// WhatsApp can expose one chat through a phone-number JID or a LID JID.
// The original message and revoke update may use different representations,
// especially for messages sent by group administrators. Sender role must not
// affect whether a message is captured or recovered.
function chatIdCandidates(key = {}) {
  return [
    ...new Set(
      [key.remoteJid, key.remoteJidAlt].filter(
        (value) => typeof value === 'string' && value && value !== 'status@broadcast',
      ),
    ),
  ];
}

function normaliseTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
}

// Encode Buffers/BigInts so the payload survives a JSON round trip in SQLite.
function encodeForDatabase(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return value;
  if (typeof value === 'bigint')
    return {
      __juneBigInt: value.toString(),
    };
  if (Buffer.isBuffer(value))
    return {
      __juneBuffer: value.toString('base64'),
    };
  if (value instanceof Uint8Array)
    return {
      __juneBuffer: Buffer.from(value).toString('base64'),
    };
  if (Array.isArray(value)) return value.map((item) => encodeForDatabase(item, seen));
  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    const encoded = encodeForDatabase(item, seen);
    if (encoded !== undefined) output[key] = encoded;
  }
  seen.delete(value);
  return output;
}

function decodeFromDatabase(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(decodeFromDatabase);
  if (typeof value !== 'object') return value;
  if (typeof value.__juneBuffer === 'string') {
    try {
      return Buffer.from(value.__juneBuffer, 'base64');
    } catch (_) {
      return null;
    }
  }
  if (typeof value.__juneBigInt === 'string') return value.__juneBigInt;
  const output = {};
  for (const [key, item] of Object.entries(value)) output[key] = decodeFromDatabase(item);
  return output;
}

function toPersistentEntry(entry) {
  return {
    sender: String(entry.sender || ''),
    timestamp: normaliseTimestamp(entry.timestamp),
    type: String(entry.type || 'text'),
    mtype: entry.mtype ? String(entry.mtype) : null,
    text: entry.text === null || entry.text === undefined ? null : String(entry.text),
    inner: entry.mtype ? encodeForDatabase(entry.inner) : null,
  };
}

function fromPersistentEntry(payload, storedAt = null) {
  if (!payload || typeof payload !== 'object') return null;
  const type = String(payload.type || 'text');
  const mtype = payload.mtype ? String(payload.mtype) : null;
  const inner = payload.inner ? decodeFromDatabase(payload.inner) : null;
  if (type !== 'text' && (!mtype || !inner)) return null;
  return {
    sender: String(payload.sender || ''),
    timestamp: normaliseTimestamp(payload.timestamp),
    storedAt: Number.isFinite(Number(storedAt)) ? Number(storedAt) : null,
    type,
    mtype,
    inner,
    text: payload.text === null || payload.text === undefined ? null : String(payload.text),
  };
}

function reportPersistenceError(error) {
  // Anti-delete is intentionally quiet; persistence failures are non-fatal.
}

function schedulePersistence() {
  if (persistenceTimer) return;
  persistenceTimer = setTimeout(() => {
    persistenceTimer = null;
    flushPersistentMessages();
  }, PERSIST_DEBOUNCE_MS);
  persistenceTimer.unref?.();
}

function queuePersistentMessage(chatId, messageId, entry, persistImmediately = false) {
  const record = {
    chatId: String(chatId),
    messageId: String(messageId),
    payload: toPersistentEntry(entry),
    storedAt: entry.storedAt || Date.now(),
  };
  if (persistImmediately) {
    try {
      database.saveAntideleteMessage(
        record.chatId,
        record.messageId,
        record.payload,
        record.storedAt,
      );
      return;
    } catch (_) {
      // Fall through to the retryable queue if the synchronous write fails.
    }
  }
  pendingPersistence.set(recordKey(chatId, messageId), record);
  // If SQLite writes keep failing, do not let the retry queue grow forever.
  // The RAM copy above still allows short-term recovery.
  trimMemoryMap(pendingPersistence, ANTIDELETE_PENDING_MAX);
  schedulePersistence();
}

function flushPersistentMessages() {
  if (persistenceTimer) {
    clearTimeout(persistenceTimer);
    persistenceTimer = null;
  }
  let saved = 0;
  for (const [key, record] of [...pendingPersistence.entries()]) {
    try {
      database.saveAntideleteMessage(
        record.chatId,
        record.messageId,
        record.payload,
        record.storedAt,
      );
      pendingPersistence.delete(key);
      saved += 1;
    } catch (error) {
      reportPersistenceError(error);
    }
  }
  return saved;
}

function getCachedEntry(chatId, messageId) {
  return messageStore.get(chatId)?.get(messageId) || null;
}

function getStoredEntry(chatId, messageId) {
  const cached = getCachedEntry(chatId, messageId);
  if (cached) return cached;
  try {
    const row = database.getAntideleteMessage(chatId, messageId);
    return row ? fromPersistentEntry(row.payload, row.storedAt) : null;
  } catch (error) {
    reportPersistenceError(error);
    return null;
  }
}

function getStoredEntryForKey(key, messageId) {
  for (const chatId of chatIdCandidates(key)) {
    const stored = getStoredEntry(chatId, messageId);
    if (stored)
      return {
        chatId,
        stored,
      };
  }
  return null;
}

function removeStoredEntry(chatId, messageId) {
  const chatMap = messageStore.get(chatId);
  if (chatMap) {
    chatMap.delete(messageId);
    if (chatMap.size === 0) messageStore.delete(chatId);
  }
  pendingPersistence.delete(recordKey(chatId, messageId));
  try {
    database.deleteAntideleteMessage(chatId, messageId);
  } catch (error) {
    reportPersistenceError(error);
  }
}

const storeMessage = (msg) => {
  try {
    if (!msg?.key?.id || !msg.message) return;
    const chatIds = chatIdCandidates(msg.key);
    const chatId = chatIds[0];
    if (!chatId) return;
    const sender = msg.key.participant || msg.key.remoteJid;
    const isViewOnce = isViewOnceMessage(msg.message);
    const inner = unwrap(msg.message);
    const text =
      inner.conversation ||
      inner.extendedTextMessage?.text ||
      inner.imageMessage?.caption ||
      inner.videoMessage?.caption ||
      inner.documentMessage?.caption ||
      null;
    const mtype = Object.keys(MEDIA_MAP).find((key) => inner[key]);
    if (!text && !mtype) return;
    const entry = {
      sender,
      timestamp: msg.messageTimestamp,
      storedAt: Date.now(),
      type: mtype ? MEDIA_MAP[mtype] : 'text',
      mtype: mtype || null,
      inner,
      text: text || null,
    };
    for (const candidate of chatIds) {
      if (!messageStore.has(candidate)) messageStore.set(candidate, new Map());
      const candidateMap = messageStore.get(candidate);
      candidateMap.delete(msg.key.id);
      candidateMap.set(msg.key.id, entry);
      trimMemoryMap(candidateMap, ANTIDELETE_RAM_PER_CHAT);
      // LRU-touch the chat, then enforce the total chat cap. SQLite remains
      // the durable copy, so evicting RAM entries does not lose recovery.
      const touched = messageStore.get(candidate);
      messageStore.delete(candidate);
      messageStore.set(candidate, touched);
      if (candidate !== chatId) queuePersistentMessage(candidate, msg.key.id, entry, isViewOnce);
    }
    trimMemoryMap(messageStore, ANTIDELETE_RAM_CHATS);
    queuePersistentMessage(chatId, msg.key.id, entry, isViewOnce);
  } catch (_) {}
};

async function downloadMedia(stored) {
  try {
    const { inner, mtype } = stored;
    if (!inner || !mtype || !inner[mtype]) return null;
    const stream = await downloadContentFromMessage(inner[mtype], MEDIA_MAP[mtype]);
    return streamToBuffer(stream);
  } catch {
    return null;
  }
}

async function getChatLabel(sock, chatId) {
  try {
    if (chatId.endsWith('@g.us')) {
      const meta = await sock.groupMetadata(chatId);
      return `👥 *${meta.subject}*`;
    }
    return `💬 DM (${chatId.split('@')[0]})`;
  } catch {
    return chatId.endsWith('@g.us')
      ? `👥 Group (${chatId.split('@')[0]})`
      : `💬 DM (${chatId.split('@')[0]})`;
  }
}

async function sendRecovered(sock, targetJid, stored, originChat) {
  const senderNum = stored.sender?.split('@')[0]?.split(':')[0] || 'Unknown';
  const typeEmoji =
    {
      image: '🖼️',
      video: '🎬',
      audio: '🎵',
      sticker: '🧩',
      document: '📄',
      text: '📝',
    }[stored.type] || '📝';
  const readmore = String.fromCharCode(8206).repeat(4001);
  const divider = '━━━━━━━━━━━━━━━━━━━━';
  const timestamp = stored.timestamp
    ? new Date(Number(stored.timestamp) * 1000).toLocaleString('en-GB', {
        hour12: false,
        timeZone: getTimezone(),
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString();
  const chatLabel =
    originChat && originChat !== targetJid
      ? `\n📍 *Chat:* ${await getChatLabel(sock, originChat)}`
      : '';
  const mentions = stored.sender ? [stored.sender] : [];
  const meta =
    `🗑️ *DELETED MESSAGE* 🗑️\n` +
    `${divider}\n` +
    `👤 *From:* @${senderNum}\n` +
    `🕐 *Time:* ${timestamp}\n` +
    `${typeEmoji} *Type:* ${stored.type}` +
    chatLabel +
    '\n' +
    `${divider}\n${readmore}\n`;
  if (stored.type === 'text') {
    await sock.sendMessage(targetJid, {
      text: `${meta}📝 *Message:*\n${stored.text}\n${divider}`,
      mentions,
    });
    return;
  }
  const buffer = await downloadMedia(stored);
  if (!buffer) {
    await sock.sendMessage(targetJid, {
      text: `${meta}⚠️ _Media expired (CDN link gone)._\n${divider}`,
      mentions,
    });
    return;
  }
  const caption =
    `🗑️ *Deleted Message Recovered*\n${divider}\n` +
    `👤 *From:* @${senderNum}\n` +
    `🕐 *Time:* ${timestamp}\n` +
    `${typeEmoji} *Type:* ${stored.type}` +
    chatLabel +
    (stored.text ? `\n${divider}\n${readmore}\n📝 *Caption:*\n${stored.text}` : '') +
    `\n${divider}`;
  const textHeader = `${meta}${stored.text ? `📝 *Caption:*\n${stored.text}\n` : ''}${divider}`;
  if (stored.type === 'image') {
    await sock.sendMessage(targetJid, {
      image: buffer,
      caption,
      mentions,
    });
  } else if (stored.type === 'video') {
    await sock.sendMessage(targetJid, {
      video: buffer,
      caption,
      mentions,
      mimetype: stored.inner?.videoMessage?.mimetype || 'video/mp4',
    });
  } else if (stored.type === 'audio') {
    const isVoice = stored.inner?.audioMessage?.ptt === true;
    await sock.sendMessage(targetJid, {
      audio: buffer,
      ptt: isVoice,
      mimetype: stored.inner?.audioMessage?.mimetype || 'audio/ogg; codecs=opus',
    });
    await sock.sendMessage(targetJid, {
      text: textHeader,
      mentions,
    });
  } else if (stored.type === 'sticker') {
    await sock.sendMessage(targetJid, {
      sticker: buffer,
      mimetype: stored.inner?.stickerMessage?.mimetype || 'image/webp',
    });
    await sock.sendMessage(targetJid, {
      text: textHeader,
      mentions,
    });
  } else if (stored.type === 'document') {
    await sock.sendMessage(targetJid, {
      document: buffer,
      mimetype: stored.inner?.documentMessage?.mimetype || 'application/octet-stream',
      fileName: stored.inner?.documentMessage?.fileName || 'file',
      caption,
      mentions,
    });
  }
}

function ownerJid(sock) {
  const id = sock.user?.id;
  if (!id) return null;
  return id.includes(':') ? id.split(':')[0] + '@s.whatsapp.net' : id;
}

const handleDelete = async (sock, revokeItems) => {
  try {
    const globalMode = getMode();
    const botJid = ownerJid(sock);
    if (!globalMode || globalMode === 'off') return;
    for (const item of revokeItems) {
      const deletedId = item.key?.id;
      if (!deletedId) continue;
      const found = getStoredEntryForKey(item.key, deletedId);
      if (!found) continue;
      const { chatId, stored } = found;
      const targetJid =
        globalMode === 'private' && botJid ? botJid : globalMode === 'chat' ? chatId : null;
      if (!targetJid) continue;
      await sendRecovered(sock, targetJid, stored, chatId);
      removeStoredEntry(chatId, deletedId);
    }
  } catch (_) {}
};

function getStoreStats() {
  let messages = 0;
  for (const chatMap of messageStore.values()) messages += chatMap.size;
  return {
    mode: getMode(),
    chats: messageStore.size,
    messages,
    pendingPersistence: pendingPersistence.size,
    persistentStore: 'SQLite antidelete_messages',
  };
}

setInterval(flushPersistentMessages, PERSIST_RETRY_INTERVAL_MS).unref();

global.__JUNE_FLUSH_ANTIDELETE = flushPersistentMessages;

process.prependListener('exit', flushPersistentMessages);

const USAGE = '.antidelete on | chat | private | off | status';

function statusLabel(mode) {
  if (mode === 'chat') return '✅ ON (Chat)';
  if (mode === 'private') return '✅ ON (Private)';
  return '❌ OFF';
}

// Helpers for .ands

// ── SQLite configuration

const isEnabled = () => database.isAntideleteStatusEnabled();

const antideletestatusGetTimezone = () => database.getTimeZone();

// ── In-memory status store
// Map<msgId, entry>  — statuses all share jid = 'status@broadcast'
const statusStore = new Map();

const STATUS_JID = 'status@broadcast';

const MEDIA_TYPES = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  documentMessage: 'document',
};

function antideletestatusUnwrap(raw) {
  return (
    raw.ephemeralMessage?.message ||
    raw.viewOnceMessageV2Extension?.message ||
    raw.viewOnceMessageV2?.message ||
    raw.viewOnceMessage?.message ||
    raw
  );
}

function storeStatusMessage(msg) {
  try {
    if (!msg?.key?.id || !msg.message) return;
    if (msg.key.remoteJid !== STATUS_JID) return;
    const sender = msg.key.participant || msg.key.remoteJid;
    const inner = antideletestatusUnwrap(msg.message);
    const text =
      inner.conversation ||
      inner.extendedTextMessage?.text ||
      inner.imageMessage?.caption ||
      inner.videoMessage?.caption ||
      inner.documentMessage?.caption ||
      null;
    const mtype = Object.keys(MEDIA_TYPES).find((k) => inner[k]);
    if (!text && !mtype) return;
    statusStore.set(msg.key.id, {
      sender,
      timestamp: msg.messageTimestamp,
      type: mtype ? MEDIA_TYPES[mtype] : 'text',
      mtype: mtype || null,
      inner,
      text: text || null,
    });
    // Keep at most 200 statuses in memory
    trimMemoryMap(statusStore, memoryEnvInt('JUNE_ANTIDELETE_STATUS_RAM_MAX', 200, { min: 10, max: 5000 }));
  } catch (_) {}
}

// ── Bot self JID
function botSelfJid(sock) {
  const id = sock.user?.id;
  if (!id) return null;
  return id.includes(':') ? id.split(':')[0] + '@s.whatsapp.net' : id;
}

// ── Download media
async function antideletestatusDownloadMedia(stored) {
  try {
    const stream = await downloadContentFromMessage(stored.inner[stored.mtype], stored.type);
    return streamToBuffer(stream);
  } catch {
    return null;
  }
}

// ── Send recovered status
async function sendRecoveredStatus(sock, targetJid, stored) {
  const senderNum = (stored.sender || 'Unknown').split('@')[0].split(':')[0];
  const divider = '━━━━━━━━━━━━━━━━━━━━';
  const readmore = String.fromCharCode(8206).repeat(4001);
  const timestamp = stored.timestamp
    ? new Date(stored.timestamp * 1000).toLocaleString('en-GB', {
        hour12: false,
        timeZone: antideletestatusGetTimezone(),
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString();
  const typeEmoji =
    {
      image: '🖼️',
      video: '🎬',
      audio: '🎵',
      document: '📄',
      text: '📝',
    }[stored.type] || '📝';
  const header =
    `🗑️ *DELETED STATUS RECOVERED!*\n` +
    `${divider}\n` +
    `👤 *From:* @${senderNum}\n` +
    `🕐 *Time:* ${timestamp}\n` +
    `${typeEmoji} *Type:* ${stored.type}\n` +
    `${divider}\n${readmore}\n`;
  const mentions = stored.sender ? [stored.sender] : [];
  if (stored.type === 'text') {
    await sock.sendMessage(targetJid, {
      text: `${header}📝 *Status:*\n${stored.text}\n${divider}`,
      mentions,
    });
    return;
  }
  const buffer = await antideletestatusDownloadMedia(stored);
  if (!buffer) {
    await sock.sendMessage(targetJid, {
      text: `${header}⚠️ _Media expired (CDN link gone)._\n${divider}`,
      mentions,
    });
    return;
  }
  const caption =
    `🗑️ *DELETED STATUS RECOVERED!*\n${divider}\n` +
    `👤 *From:* @${senderNum}\n` +
    `🕐 *Time:* ${timestamp}\n` +
    `${typeEmoji} *Type:* ${stored.type}` +
    (stored.text ? `\n${divider}\n${readmore}\n📝 *Caption:*\n${stored.text}` : '') +
    `\n${divider}`;
  if (stored.type === 'image') {
    await sock.sendMessage(targetJid, {
      image: buffer,
      caption,
      mentions,
    });
  } else if (stored.type === 'video') {
    await sock.sendMessage(targetJid, {
      video: buffer,
      caption,
      mentions,
      mimetype: stored.inner?.videoMessage?.mimetype || 'video/mp4',
    });
  } else if (stored.type === 'audio') {
    const isVoice = stored.inner?.audioMessage?.ptt === true;
    await sock.sendMessage(targetJid, {
      audio: buffer,
      ptt: isVoice,
      mimetype: stored.inner?.audioMessage?.mimetype || 'audio/ogg; codecs=opus',
    });
    await sock.sendMessage(targetJid, {
      text: header,
      mentions,
    });
  } else if (stored.type === 'document') {
    await sock.sendMessage(targetJid, {
      document: buffer,
      mimetype: stored.inner?.documentMessage?.mimetype || 'application/octet-stream',
      fileName: stored.inner?.documentMessage?.fileName || 'status_file',
      caption,
      mentions,
    });
  }
}

// ── Handle delete events
async function handleStatusDelete(sock, updates) {
  try {
    if (!isEnabled()) return;
    const selfJid = botSelfJid(sock);
    if (!selfJid) return;
    for (const { key } of updates) {
      // Status deletions may arrive with remoteJid = status@broadcast OR the
      // sender's own JID depending on Baileys version — match either way.
      const isStatusJid = key.remoteJid === STATUS_JID;
      const storedById = statusStore.get(key.id);
      if (!isStatusJid && !storedById) continue;
      // Look up the stored status by message ID
      const stored = storedById || null;
      if (!stored) continue;
      await sendRecoveredStatus(sock, selfJid, stored);
      statusStore.delete(key.id);
    }
  } catch (e) {
    console.error('[ANTIDELETESTATUS] error:', e.message);
  }
}

// Helpers for .ae

// The mode is bot-wide and has one source of truth: SQLite bot_settings.
const antieditGetMode = () => database.getAntieditMode();

const setMode = (mode) => database.setAntieditMode(mode);

const antieditGetTimezone = () => database.getTimeZone();

const antieditMessageStore = new Map();

/** Pseudo-chat holding every message by id, whatever chat it arrived in. */
const GLOBAL_CHAT_KEY = '*';

const MAX_MESSAGES_PER_CHAT = memoryEnvInt('JUNE_ANTIEDIT_PER_CHAT', 100, { min: 5, max: 1000 });

const MAX_CACHED_CHATS = memoryEnvInt('JUNE_ANTIEDIT_MAX_CHATS', 100, { min: 10, max: 5000 });

const MESSAGE_TTL_MS = 24 * 60 * 60 * 1000;

const PRUNE_INTERVAL_MS = 5 * 60 * 1000;

let lastPruneAt = 0;

// WhatsApp may use a phone-number JID for the original message and a LID JID
// for the edit event. Keep both forms so edits are detected for every sender,
// including group administrators.
function antieditChatIdCandidates(key = {}) {
  return [
    ...new Set(
      [key.remoteJid, key.remoteJidAlt].filter(
        (value) => typeof value === 'string' && value && value !== 'status@broadcast',
      ),
    ),
  ];
}

const WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'deviceSentMessage',
  'editedMessage',
];

function unwrapMessage(message) {
  let current = message;
  const seen = new Set();
  for (
    let depth = 0;
    current && typeof current === 'object' && depth < 12 && !seen.has(current);
    depth++
  ) {
    seen.add(current);
    const wrapper = WRAPPER_KEYS.find(
      (key) => current[key]?.message && typeof current[key].message === 'object',
    );
    if (wrapper) {
      current = current[wrapper].message;
      continue;
    }
    if (current.message && typeof current.message === 'object') {
      current = current.message;
      continue;
    }
    break;
  }
  return current;
}

function contentText(message) {
  const inner = unwrapMessage(message);
  if (!inner || typeof inner !== 'object') return null;
  if (typeof inner.conversation === 'string') return inner.conversation;
  for (const key of [
    'extendedTextMessage',
    'imageMessage',
    'videoMessage',
    'documentMessage',
    'audioMessage',
    'stickerMessage',
    'contactMessage',
    'locationMessage',
    'liveLocationMessage',
    'pollCreationMessage',
    'pollCreationMessageV2',
    'pollCreationMessageV3',
    'buttonsResponseMessage',
    'listResponseMessage',
  ]) {
    const value = inner[key];
    if (!value) continue;
    if (typeof value.text === 'string') return value.text;
    if (typeof value.caption === 'string') return value.caption;
    if (key.endsWith('Message'))
      return `[${key.replace(/Message$/, '').replace(/([a-z])([A-Z])/g, '$1 $2')} message]`;
  }
  return null;
}

function messageTimestamp(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (value && typeof value.toNumber === 'function') return value.toNumber();
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Math.floor(Date.now() / 1000);
}

function pruneStore(now = Date.now()) {
  if (now - lastPruneAt < PRUNE_INTERVAL_MS && antieditMessageStore.size <= MAX_CACHED_CHATS)
    return;
  lastPruneAt = now;
  for (const [chatId, chatMap] of antieditMessageStore) {
    for (const [messageId, record] of chatMap) {
      if (now - record.cachedAt > MESSAGE_TTL_MS) chatMap.delete(messageId);
    }
    if (!chatMap.size) antieditMessageStore.delete(chatId);
  }
  while (antieditMessageStore.size > MAX_CACHED_CHATS) {
    antieditMessageStore.delete(antieditMessageStore.keys().next().value);
  }
}

registerMemoryCleaner('owner-stores', () => {
  let removed = 0;
  removed += trimMemoryMap(messageStore, Math.floor(ANTIDELETE_RAM_CHATS / 2));
  removed += trimMemoryMap(pendingPersistence, Math.floor(ANTIDELETE_PENDING_MAX / 2));
  removed += trimMemoryMap(statusStore, 100);
  removed += trimMemoryMap(antieditMessageStore, Math.floor(MAX_CACHED_CHATS / 2));
  return removed;
});

function antieditStoreMessage(msg, sock) {
  try {
    if (!msg?.key?.id || !msg.message) return;
    const chatIds = antieditChatIdCandidates(msg.key);
    const chatId = chatIds[0];
    if (!chatId) return;
    const rawSender = msg.key.participant || msg.key.remoteJidAlt || msg.key.remoteJid;
    const text = contentText(msg.message);
    if (text === null) return;
    const record = {
      sender: rawSender,
      senderAlt:
        msg.key.participantAlt ||
        msg.key.participantPn ||
        msg.key.remoteJidAlt ||
        msg.key.remotePn ||
        null,
      timestamp: messageTimestamp(msg.messageTimestamp),
      text,
      pushName: msg.pushName || null,
      cachedAt: Date.now(),
    };
    for (const candidate of chatIds) {
      if (!antieditMessageStore.has(candidate)) antieditMessageStore.set(candidate, new Map());
      const chatMap = antieditMessageStore.get(candidate);
      chatMap.set(msg.key.id, {
        ...record,
      });
      if (chatMap.size > MAX_MESSAGES_PER_CHAT) chatMap.delete(chatMap.keys().next().value);
    }
    // An edit envelope addresses the chat from the editor's side, so its
    // remoteJid is not the chat the original lives in. Message ids are
    // unique, so every message is also filed chat-agnostically under '*'.
    if (!antieditMessageStore.has(GLOBAL_CHAT_KEY))
      antieditMessageStore.set(GLOBAL_CHAT_KEY, new Map());
    const globalMap = antieditMessageStore.get(GLOBAL_CHAT_KEY);
    globalMap.set(msg.key.id, {
      ...record,
      chatId,
    });
    if (globalMap.size > MAX_MESSAGES_PER_CHAT) globalMap.delete(globalMap.keys().next().value);
    pruneStore();
  } catch (_) {}
}

function antieditGetStoredEntryForKey(key, messageId) {
  for (const chatId of antieditChatIdCandidates(key)) {
    const record = antieditMessageStore.get(chatId)?.get(messageId);
    if (record)
      return {
        chatId,
        record,
      };
  }
  // Fall back to the chat-agnostic index: the key we were handed may be the
  // envelope's view of the chat, not the chat the message actually lives in.
  const globalRecord = antieditMessageStore.get(GLOBAL_CHAT_KEY)?.get(messageId);
  if (globalRecord)
    return {
      chatId: globalRecord.chatId,
      record: globalRecord,
    };
  return null;
}

function antieditBotSelfJid(sock) {
  const id = sock.user?.phoneNumber || sock.user?.id;
  if (!id) return null;
  const match = String(id).match(/^([^:@]+)(?::[^@]+)?@([^@]+)$/);
  return match ? `${match[1]}@${match[2] === 'c.us' ? 's.whatsapp.net' : match[2]}` : id;
}

/** Format a message timestamp for the card. */
function editTimeLabel(timestamp) {
  return timestamp
    ? new Date(timestamp * 1000).toLocaleString('en-GB', {
        hour12: false,
        timeZone: antieditGetTimezone(),
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString();
}

/** The anti-edit card itself, shared by both delivery paths. */
function buildEditCard({
  originalText,
  editedText,
  displaySender,
  chatId,
  targetJid,
  timestamp,
  encrypted,
}) {
  const isGroup = String(chatId).endsWith('@g.us');
  const chatLabel =
    targetJid !== chatId
      ? `\n💬 *${isGroup ? 'Group' : 'DM'}:* ${String(chatId).split('@')[0]}`
      : '';
  const chatType = isGroup ? '👥 Group' : '💬 Private Chat';
  const readmore = String.fromCharCode(8206).repeat(4001);
  const source = encrypted ? ' 🔐' : '';
  return (
    `✏️ *EDITED MESSAGE* ✏️${source}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👤 *Sender:* @${displaySender}\n` +
    `📌 *Chat:* ${chatType}\n` +
    `🕐 *Time:* ${timestamp}` +
    chatLabel +
    '\n' +
    `━━━━━━━━━━━━━━━━━━━━\n${readmore}\n` +
    `📝 *Original:*\n${originalText === null ? '_Not cached_' : originalText || '_Empty_'}\n\n` +
    `📝 *Edited to:*\n${editedText || '_Empty_'}\n` +
    `━━━━━━━━━━━━━━━━━━━━`
  );
}

async function handleAntiEdit(sock, updates) {
  const mode = antieditGetMode();
  if (mode === 'off') return;
  const selfJid = antieditBotSelfJid(sock);
  for (const { key, update } of updates) {
    try {
      const proto = update?.message?.protocolMessage;
      const newMsg = proto?.editedMessage || update?.message?.editedMessage?.message || null;
      if (!newMsg) continue;
      const originalMsgId = proto?.key?.id || key.id;
      const editKey = {
        ...key,
        ...(proto?.key || {}),
      };
      const found = antieditGetStoredEntryForKey(editKey, originalMsgId);
      const chatId = found?.chatId || antieditChatIdCandidates(editKey)[0];
      if (!chatId) continue;
      const targetJid = mode === 'pm' && selfJid ? selfJid : chatId;
      const original = found?.record || null;
      const originalText = original ? original.text : null;
      const rawSender = original?.sender || key.participant || key.remoteJid || '';
      const sender = rawSender.includes(':')
        ? rawSender.split(':')[0] + '@s.whatsapp.net'
        : rawSender;
      const senderNum = sender.split('@')[0];
      const editedText = contentText(newMsg);
      if (editedText === null) continue;
      if (originalText !== null && originalText === editedText) continue;
      const resolvedSender = await resolvePhone(sock, rawSender, {
        alt: original?.senderAlt || key.participantAlt || key.participantPn,
        groupJid: chatId.endsWith('@g.us') ? chatId : null,
      });
      const mentionJid = resolvedSender ? `${resolvedSender}@s.whatsapp.net` : sender;
      const displaySender = resolvedSender || senderNum;
      const replyText = buildEditCard({
        originalText,
        editedText,
        displaySender,
        chatId,
        targetJid,
        timestamp: editTimeLabel(original?.timestamp),
        encrypted: false,
      });
      await sock.sendMessage(targetJid, {
        text: replyText,
        mentions: mentionJid ? [mentionJid] : [],
      });
      for (const candidate of antieditChatIdCandidates(editKey)) {
        const cached = antieditMessageStore.get(candidate)?.get(originalMsgId);
        if (cached) cached.text = editedText;
      }
    } catch (e) {
      // Anti-edit failures are non-fatal and intentionally quiet.
    }
  }
}

/** Counters from the library, so a silent failure is visible on demand. */
const diagnosticLines = () => {
  try {
    const stats = getMessageEditStats();
    const store = getMessageSecretStoreInfo();
    const failures = Object.entries(stats.failures || {}).map(
      ([code, count]) => `• ${code} × ${count} — ${stats.codes[code]}`,
    );
    // Never print store.file: it is an absolute path on the host and
    // this card can land in a group. The trailing segment is enough to
    // tell one store apart from another.
    const storeName =
      String(store.file || '')
        .split(/[\\/]/)
        .pop() || 'msgsecrets.json';
    const lines = [
      `🔓 Decrypted: ${stats.decrypted}`,
      `🗄 Secrets: ${store.entries} held ≤ ${Math.round((store.ttlMs || 0) / 60000)} min → ${storeName}`,
    ];
    if (failures.length) {
      lines.push('', 'Failures:', ...failures);
    } else {
      lines.push('', 'Failures: none');
    }
    return lines.join('\n');
  } catch (error) {
    return 'Diagnostics unavailable.';
  }
};

// Helpers for .aste

// Helpers for .ads

const ALL_TYPES = [...database.AUTO_DOWNLOAD_STATUS_TYPES];

const DEFAULT_CONFIG = () => ({
  ...database.AUTO_DOWNLOAD_STATUS_DEFAULTS,
  downloadTypes: [...ALL_TYPES],
  excludedContacts: [],
});

const manager = {
  config: DEFAULT_CONFIG(),
  loaded: false,
  reload() {
    this.config = database.getAutoDownloadStatusSettings();
    this.loaded = true;
    return this.config;
  },
  ensureLoaded() {
    if (this.loaded) return true;
    try {
      this.reload();
      return true;
    } catch (_) {
      return false;
    }
  },
  save() {
    if (!this.ensureLoaded()) return false;
    this.config = database.setAutoDownloadStatusSettings(this.config);
    return true;
  },
  inFlight: new Set(),
  claim(statusId) {
    if (!statusId || this.inFlight.has(statusId) || database.hasStatusBeenDownloaded(statusId)) {
      return false;
    }
    this.inFlight.add(statusId);
    return true;
  },
  release(statusId) {
    this.inFlight.delete(statusId);
  },
  mark(statusId, metadata) {
    return database.markStatusDownloaded(statusId, metadata);
  },
  addDownload() {
    const total = database.incrementStatusDownloadCount();
    this.config.totalDownloaded = total;
    return total;
  },
  number(value) {
    return String(value || '').replace(/\D/g, '');
  },
  excluded(statusKey) {
    const candidates = [
      statusKey?.participantPn,
      statusKey?.participant,
      statusKey?.remoteJidAlt,
      statusKey?.remoteJid,
    ]
      .map((value) => this.number(value))
      .filter(Boolean);
    return this.config.excludedContacts.some((item) => candidates.includes(this.number(item)));
  },
};

// Command modules can be loaded before the asynchronous sql.js fallback has
// finished initialising. Reload as soon as SQLite is ready without using a file
// fallback during that short startup window.
database.ready.then(() => manager.reload()).catch(() => {});

function statusSenderCandidates(statusKey) {
  return [
    ...new Set(
      [
        statusKey?.participantPn,
        statusKey?.participantAlt,
        statusKey?.remoteJidAlt,
        statusKey?.remotePn,
        statusKey?.participant,
        statusKey?.remoteJid,
      ].filter((value) => typeof value === 'string' && value && value !== 'status@broadcast'),
    ),
  ];
}

async function resolveStatusSender(sock, statusKey) {
  const candidates = statusSenderCandidates(statusKey);
  const alt = candidates.find((value) => !isLidJid(value)) || null;
  let senderJid = candidates[0] || '';
  let phone = null;
  for (const candidate of candidates) {
    try {
      const resolved = await resolvePhone(sock, candidate, {
        alt,
      });
      if (resolved && String(resolved).replace(/\D/g, '').length >= 7) {
        senderJid = candidate;
        phone = String(resolved).replace(/\D/g, '');
        break;
      }
    } catch (_) {}
  }
  // Do not display numeric LIDs as if they were real phone numbers.
  return {
    senderJid,
    // Status messages carry pushName on the message, not consistently on key.
    // If no phone mapping is available, use that name instead of printing Unknown.
    senderNumber: phone ? `+${phone}` : statusKey?.pushName || statusKey?.notify || 'Contact',
    phoneDigits: phone || '',
  };
}

function getMediaInfo(content) {
  if (!content) return null;
  if (content.imageMessage)
    return {
      type: 'image',
      media: content.imageMessage,
      caption: content.imageMessage.caption || '',
    };
  if (content.videoMessage)
    return {
      type: 'video',
      media: content.videoMessage,
      caption: content.videoMessage.caption || '',
    };
  if (content.audioMessage)
    return {
      type: 'audio',
      media: content.audioMessage,
      caption: '',
    };
  if (content.documentMessage)
    return {
      type: 'document',
      media: content.documentMessage,
      caption: content.documentMessage.caption || '',
    };
  if (content.stickerMessage)
    return {
      type: 'sticker',
      media: content.stickerMessage,
      caption: '',
    };
  return null;
}

function getTextInfo(content) {
  const text = content?.extendedTextMessage?.text || content?.conversation;
  return text
    ? {
        type: 'text',
        text,
      }
    : null;
}

function getOwnerJid(sock) {
  const raw = sock?.user?.id;
  return raw ? jidNormalizedUser(raw) : '';
}

function makeCaption(senderName, senderNumber, caption = '') {
  const from =
    senderName && senderNumber !== senderName ? `${senderName} (${senderNumber})` : senderNumber;
  return [`From: ${from}`, caption].filter(Boolean).join('\n');
}

async function handleAutoDownloadStatus(sock, statusKey, resolvedMessage) {
  try {
    if (
      !manager.ensureLoaded() ||
      !manager.config.enabled ||
      !resolvedMessage ||
      statusKey?.fromMe
    ) {
      return false;
    }
    const statusId = statusKey?.id;
    if (!statusId || manager.excluded(statusKey)) return false;
    const content = normalizeMessageContent(resolvedMessage) || resolvedMessage;
    if (!content || content.protocolMessage || content.reactionMessage || content.messageStubType)
      return false;
    const media = getMediaInfo(content);
    const text = getTextInfo(content);
    const type = media?.type || 'text';
    if ((!media && !text) || !manager.config.downloadTypes.includes(type)) return false;
    const { senderJid, senderNumber, phoneDigits } = await resolveStatusSender(sock, statusKey);
    const ownerNumber = manager.number(manager.config.ownerJid || getOwnerJid(sock));
    if (manager.config.skipOwnerStatus && ownerNumber && phoneDigits === ownerNumber) return false;
    const destination =
      manager.config.mode === 'private'
        ? manager.config.ownerJid || getOwnerJid(sock)
        : manager.config.publicJid;
    if (!destination) return false;
    const destinationJid = jidNormalizedUser(destination);
    // Guard against duplicate upserts while a status is downloading, then
    // persist the completed download in SQLite only after delivery succeeds.
    if (!manager.claim(statusId)) return false;
    try {
      const caption = makeCaption(statusKey.pushName || '', senderNumber, media?.caption);
      if (media) {
        const cleanMedia = {
          ...media.media,
        };
        delete cleanMedia.viewOnce;
        const downloadMessage = {
          key: {
            remoteJid: 'status@broadcast',
            id: statusId,
            participant: senderJid,
            fromMe: false,
          },
          message: {
            [`${type}Message`]: cleanMedia,
          },
        };
        let timeout;
        const buffer = await Promise.race([
          downloadMediaMessage(
            downloadMessage,
            'buffer',
            {},
            {
              logger: {
                level: 'silent',
                child: () => ({}),
              },
              reuploadRequest: sock.updateMediaMessage,
            },
          ),
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('status download timeout')), 20_000);
            timeout.unref?.();
          }),
        ]).finally(() => clearTimeout(timeout));
        if (!buffer?.length) return false;
        const payload = {};
        if (type === 'sticker') {
          payload.sticker = buffer;
        } else if (type === 'document') {
          payload.document = buffer;
          payload.fileName = media.media.fileName || `status_${statusId}.bin`;
          payload.mimetype = media.media.mimetype || 'application/octet-stream';
          payload.caption = caption;
        } else {
          payload[type] = buffer;
          payload.caption = caption;
          if (media.media.mimetype) payload.mimetype = media.media.mimetype;
        }
        await sock.sendMessage(destinationJid, payload);
      } else {
        await sock.sendMessage(destinationJid, {
          text: makeCaption(statusKey.pushName || '', senderNumber, text.text),
        });
      }
      const recorded = manager.mark(statusId, {
        senderId: senderJid,
        mediaType: type,
        destinationJid,
        downloadedAt: Date.now(),
      });
      if (!recorded) return false;
      manager.addDownload();
      console.log(`[AutoDL-Status] ${type} from ${senderNumber}`);
      return true;
    } finally {
      manager.release(statusId);
    }
  } catch (error) {
    if (!/timeout|not-authorized/i.test(error.message || '')) {
      console.error('[AutoDL-Status]', error.message);
    }
    return false;
  }
}

function reply(sock, jid, msg, text) {
  return sock.sendMessage(
    jid,
    {
      text,
    },
    {
      quoted: msg,
    },
  );
}

function displayLogs(limit = 10) {
  const logs = database.getStatusDownloadLogs(limit);
  if (!logs.length) return 'No download history yet.';
  return logs
    .map((entry, index) => {
      const time = new Date(entry.downloadedAt).toLocaleString();
      return `${index + 1}. ${entry.mediaType} — ${getRealNumber(entry.senderId)}\n   ${time}`;
    })
    .join('\n');
}

async function execute(sock, msg, args, extra = {}) {
  const chatId = extra.from || msg.key.remoteJid;
  if (!extra.isOwner && !extra.isSudo) {
    return reply(sock, chatId, msg, '❌ Owner only command.');
  }
  if (!manager.ensureLoaded()) {
    return reply(sock, chatId, msg, '⏳ Database is still starting. Please try again in a moment.');
  }
  const sub = String(args[0] || '').toLowerCase();
  const action = String(args[1] || '').toLowerCase();
  const caller = jidNormalizedUser(msg.key.participant || chatId);
  if (!manager.config.ownerJid) {
    manager.config.ownerJid = caller;
    manager.save();
  }
  if (!sub) {
    const c = manager.config;
    const prefix = extra.prefix || '.';
    return reply(
      sock,
      chatId,
      msg,
      `*Auto-download status: ${c.enabled ? 'ON' : 'OFF'}*\n` +
        `Mode: ${c.mode === 'private' ? 'Private DM' : `Public (${c.publicJid || 'not set'})`}\n\n` +
        `${prefix}ads on / off\n` +
        `${prefix}ads private\n` +
        `${prefix}ads public here / <JID>\n` +
        `${prefix}ads types add / remove <type>\n` +
        `${prefix}ads stats / logs / clear`,
    );
  }
  if (['on', 'enable'].includes(sub)) {
    manager.config.enabled = true;
    manager.save();
    return reply(sock, chatId, msg, '✅ *AUTO-DOWNLOAD STATUS ENABLED*');
  }
  if (['off', 'disable'].includes(sub)) {
    manager.config.enabled = false;
    manager.save();
    return reply(sock, chatId, msg, '❌ *AUTO-DOWNLOAD STATUS DISABLED*');
  }
  if (sub === 'private') {
    manager.config.mode = 'private';
    manager.config.ownerJid = caller;
    manager.save();
    return reply(sock, chatId, msg, '🔒 *PRIVATE MODE* — statuses will be saved to your DM.');
  }
  if (sub === 'public') {
    if (action === 'here') {
      manager.config.mode = 'public';
      manager.config.publicJid = chatId;
      manager.save();
      return reply(sock, chatId, msg, '🌐 *PUBLIC MODE* — statuses will be forwarded here.');
    }
    if (!action || (!action.endsWith('@g.us') && !action.endsWith('@s.whatsapp.net'))) {
      return reply(sock, chatId, msg, `Usage: ${extra.prefix || '.'}ads public <groupJid>`);
    }
    manager.config.mode = 'public';
    manager.config.publicJid = action;
    manager.save();
    return reply(sock, chatId, msg, `🌐 *PUBLIC MODE* — forwarding to ${action}`);
  }
  if (sub === 'here') {
    manager.config.mode = 'public';
    manager.config.publicJid = chatId;
    manager.save();
    return reply(sock, chatId, msg, '🌐 *PUBLIC MODE* — statuses will be forwarded here.');
  }
  if (['exclude', 'skip', 'block'].includes(sub)) {
    const number = manager.number(args[1]);
    if (!number)
      return reply(sock, chatId, msg, `Usage: ${extra.prefix || '.'}ads exclude <number>`);
    if (!manager.config.excludedContacts.includes(number)) {
      manager.config.excludedContacts.push(number);
      manager.save();
      return reply(sock, chatId, msg, `✅ ${number} excluded.`);
    }
    return reply(sock, chatId, msg, '⚠️ That contact is already excluded.');
  }
  if (['include', 'unexclude', 'unblock'].includes(sub)) {
    const number = manager.number(args[1]);
    const index = manager.config.excludedContacts.indexOf(number);
    if (index === -1) return reply(sock, chatId, msg, '⚠️ That contact is not excluded.');
    manager.config.excludedContacts.splice(index, 1);
    manager.save();
    return reply(sock, chatId, msg, `✅ ${number} removed from exclusions.`);
  }
  if (sub === 'types') {
    if (!action) {
      return reply(
        sock,
        chatId,
        msg,
        `Active types: ${manager.config.downloadTypes.join(', ') || 'none'}\n` +
          `Use ${extra.prefix || '.'}ads types add/remove/all/reset <type>`,
      );
    }
    if (action === 'all' || action === 'reset') {
      manager.config.downloadTypes = [...ALL_TYPES];
    } else if (['add', 'remove'].includes(action)) {
      const type = String(args[2] || '').toLowerCase();
      if (!ALL_TYPES.includes(type))
        return reply(sock, chatId, msg, `❌ Choose: ${ALL_TYPES.join(', ')}`);
      if (action === 'add' && !manager.config.downloadTypes.includes(type))
        manager.config.downloadTypes.push(type);
      if (action === 'remove')
        manager.config.downloadTypes = manager.config.downloadTypes.filter((item) => item !== type);
    } else {
      return reply(
        sock,
        chatId,
        msg,
        `Usage: ${extra.prefix || '.'}ads types add/remove/all/reset <type>`,
      );
    }
    manager.save();
    return reply(
      sock,
      chatId,
      msg,
      `✅ Active types: ${manager.config.downloadTypes.join(', ') || 'none'}`,
    );
  }
  if (sub === 'skipown') {
    if (!['on', 'off'].includes(action)) {
      return reply(
        sock,
        chatId,
        msg,
        `Skip own status: ${manager.config.skipOwnerStatus ? 'ON' : 'OFF'}`,
      );
    }
    manager.config.skipOwnerStatus = action === 'on';
    manager.save();
    return reply(
      sock,
      chatId,
      msg,
      `✅ Skip own status: ${manager.config.skipOwnerStatus ? 'ON' : 'OFF'}`,
    );
  }
  if (['stats', 'status', 'info'].includes(sub)) {
    const c = manager.config;
    const historyRows = database.getStatusDownloadLogs(1).length;
    return reply(
      sock,
      chatId,
      msg,
      `📊 *AUTO-DOWNLOAD STATUS STATS*\n\n` +
        `Status: ${c.enabled ? 'ACTIVE ✅' : 'INACTIVE ❌'}\n` +
        `Mode: ${c.mode}\nTypes: ${c.downloadTypes.join(', ') || 'none'}\n` +
        `Total: ${c.totalDownloaded || 0}\nExcluded: ${c.excludedContacts.length}\n` +
        `History: ${historyRows ? 'available' : 'empty'}`,
    );
  }
  if (sub === 'logs') {
    const limit = Math.max(1, Math.min(25, Number(args[1]) || 10));
    return reply(sock, chatId, msg, `📜 *AUTO-DOWNLOAD STATUS LOGS*\n\n${displayLogs(limit)}`);
  }
  if (['clear', 'reset'].includes(sub)) {
    const removed = database.clearStatusDownloadHistory();
    manager.config.totalDownloaded = 0;
    manager.save();
    return reply(sock, chatId, msg, `🔄 Download history cleared (${removed} record(s)).`);
  }
  return reply(sock, chatId, msg, `❌ Unknown option. Use ${extra.prefix || '.'}ads for help.`);
}

// Helpers for .agse

function singleEmoji(value) {
  const input = String(value || '').trim();
  if (!input || /\s/u.test(input)) return false;
  const graphemes =
    typeof Intl.Segmenter === 'function'
      ? Array.from(
          new Intl.Segmenter(undefined, {
            granularity: 'grapheme',
          }).segment(input),
        )
      : Array.from(input);
  return graphemes.length === 1 && /\p{Extended_Pictographic}/u.test(input);
}

// Helpers for .agsr

// Helpers for .agsv

// Helpers for .aum

const processedMessages = new Map();

const CLEANUP_MS = 10 * 60 * 1000;

// Message must be exactly one link starting with http:// or https://.
const BARE_LINK_REGEX = /^https?:\/\/[^\s<>'"`]+$/i;

function automediaGetMode() {
  const storedMode = String(database.getBotSetting('autoMediaDownloadMode') || '')
    .trim()
    .toLowerCase();
  const legacyEnabled =
    database.getBotSetting('autoMediaDownload') === true ||
    /^(1|true|yes|on)$/i.test(String(database.getBotSetting('autoMediaDownload') || '').trim());
  if (['on', 'pm', 'groups'].includes(storedMode)) return storedMode;
  if (storedMode === 'off' && !legacyEnabled) return 'off';
  return legacyEnabled ? 'on' : 'off';
}

function modeAllowsChat(mode, isGroup) {
  return mode === 'on' || (mode === 'pm' && !isGroup) || (mode === 'groups' && isGroup);
}

function automediaUnwrapMessage(message) {
  return normalizeMessageContent(message) || message || {};
}

function extractBareLink(text) {
  const trimmed = String(text || '')
    .trim()
    .replace(/[.,!?;:)}\]]+$/g, '');
  if (!BARE_LINK_REGEX.test(trimmed)) return null;
  return trimmed;
}

function classifyUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch (_) {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase();
  if (
    host === 'tiktok.com' ||
    host === 'vm.tiktok.com' ||
    host === 'vt.tiktok.com' ||
    host === 'm.tiktok.com'
  ) {
    return 'tiktok';
  }
  if ((host === 'instagram.com' || host === 'instagr.am') && /\/(reel|reels|tv|p)\//i.test(path)) {
    return 'instagram';
  }
  if (
    host === 'fb.watch' ||
    host === 'fb.com' ||
    host === 'facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'web.facebook.com'
  ) {
    if (/\/(watch|reel|reels|videos?|share)\//i.test(path) || host === 'fb.watch')
      return 'facebook';
  }
  return null;
}

function textFromMessage(msg) {
  const message = automediaUnwrapMessage(msg?.message);
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    ''
  );
}

function getCommand(kind) {
  if (kind === 'tiktok') return require('../../utils/commands/commandLoader').loadCategoryCommands('media').byName.tiktok2;
  if (kind === 'instagram') return require('../../utils/commands/commandLoader').loadCategoryCommands('media').byName.instagram;
  if (kind === 'facebook') return require('../../utils/commands/commandLoader').loadCategoryCommands('media').byName.facebook;
  return null;
}

async function handleAutoMedia(sock, msg, extra = {}) {
  const mode = automediaGetMode();
  if (!modeAllowsChat(mode, Boolean(extra.isGroup))) return false;
  if (!msg?.key?.id || msg.key.remoteJid === 'status@broadcast') return false;
  // Only bare links: the whole message must be a single http(s) URL
  const link = extractBareLink(textFromMessage(msg));
  if (!link) return false;
  const kind = classifyUrl(link);
  if (!kind) return false;
  // unsupported link: ignore silently
  const match = {
    url: link,
    kind,
  };
  const messageId = String(msg.key.id);
  if (processedMessages.has(messageId)) return true;
  processedMessages.set(messageId, Date.now());
  trimMemoryMap(processedMessages, memoryEnvInt('JUNE_AUTOMEDIA_PROCESSED_MAX', 5000, { min: 100, max: 100000 }));
  setTimeout(() => processedMessages.delete(messageId), CLEANUP_MS).unref?.();
  const chatId = extra.from || msg.key.remoteJid;
  const command = getCommand(match.kind);
  if (!command?.execute) return false;
  const clearReaction = () =>
    sock
      .sendMessage(chatId, {
        react: {
          text: '',
          key: msg.key,
        },
      })
      .catch(() => {});
  let mediaSent = false;
  const autoSock = new Proxy(sock, {
    get(target, property) {
      if (property !== 'sendMessage') {
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return async (jid, content, options) => {
        // Automatic downloads should only speak by sending the requested media.
        // Downloader commands use many different error strings, so suppress all
        // text-only replies here instead of trying to recognize each wording.
        const hasMedia = ['image', 'video', 'audio', 'document', 'sticker'].some(
          (type) => content?.[type] != null,
        );
        if (content?.text && !hasMedia) return;
        // Do not leave a failure reaction on the original link when it cannot be
        // downloaded. The loading reaction is cleared below if no media was sent.
        if (content?.react && ['❌', '⚠️', '🚫'].includes(content.react.text)) return;
        const result = await target.sendMessage(jid, content, options);
        if (hasMedia) mediaSent = true;
        return result;
      };
    },
  });
  try {
    await sock
      .sendMessage(chatId, {
        react: {
          text: '📥',
          key: msg.key,
        },
      })
      .catch(() => {});
    await command.execute(autoSock, msg, [match.url], {
      ...extra,
      from: chatId,
      reply: () => Promise.resolve(),
      react: (emoji) =>
        autoSock.sendMessage(chatId, {
          react: {
            text: emoji,
            key: msg.key,
          },
        }),
    });
  } catch (error) {
    // Fail silently: log only, no message to the chat
    console.error(`[AutoMedia] ${match.kind}:`, error.message || error);
  } finally {
    if (!mediaSent) await clearReaction();
  }
  return true;
}

async function automediaExecute(sock, msg, args = [], extra = {}) {
  if (!extra.isOwner && !extra.isSudo && !msg.key?.fromMe) {
    return extra.reply('❌ Owner only command.');
  }
  const action = String(args[0] || '').toLowerCase();
  const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
  const mode = automediaGetMode();
  if (!action || ['status', 'info'].includes(action)) {
    return extra.reply(
      `📥 *AUTO MEDIA DOWNLOAD*\n\n` +
        `Status: ${mode === 'off' ? '❌ OFF' : `✅ ${mode.toUpperCase()}`}\n` +
        `Supported: TikTok, Instagram Reels, Facebook videos\n` +
        `Mode: bare links only (message must be just the http/https link)\n\n` +
        `Use *${prefix}autodownload on|pm|groups|off*`,
    );
  }
  if (['on', 'enable', 'enabled'].includes(action)) {
    database.setBotSetting('autoMediaDownloadMode', 'on');
    database.setBotSetting('autoMediaDownload', true);
    return extra.reply(
      '✅ Automatic social-media video downloads are now ON for private chats and groups.',
    );
  }
  if (['pm', 'private', 'privates', 'dm', 'dms'].includes(action)) {
    database.setBotSetting('autoMediaDownloadMode', 'pm');
    database.setBotSetting('autoMediaDownload', true);
    return extra.reply(
      '✅ Automatic social-media video downloads are now enabled for private chats only.',
    );
  }
  if (['groups', 'group'].includes(action)) {
    database.setBotSetting('autoMediaDownloadMode', 'groups');
    database.setBotSetting('autoMediaDownload', true);
    return extra.reply(
      '✅ Automatic social-media video downloads are now enabled for groups only.',
    );
  }
  if (['off', 'disable', 'disabled'].includes(action)) {
    database.setBotSetting('autoMediaDownloadMode', 'off');
    database.setBotSetting('autoMediaDownload', false);
    return extra.reply('❌ Automatic social-media video downloads are now OFF.');
  }
  return extra.reply(`Usage: *${prefix}autodownload on|pm|groups|off|status*`);
}

// Helpers for .aps

const ROOT = path.join(__dirname, '..', '..');

const STORE = path.join(ROOT, 'data', 'autopacksticker');

const MEDIA = path.join(STORE, 'stickers');

const STATE_FILE = path.join(STORE, 'state.json');

const PACK_SIZE = 60;

const PACK_NAME = 'impeccable';

const MAX_STICKER_BYTES = 1024 * 1024;

// Leave breathing room on low-disk hosts (e.g. the 716 MiB panel limit).
const MAX_STORE_BYTES = 200 * 1024 * 1024;

let queue = Promise.resolve();

function serial(task) {
  const next = queue.then(task);
  queue = next.catch(() => {});
  return next;
}

function emptyState() {
  return {
    version: 1,
    enabled: false,
    ownerJid: null,
    packs: [],
  };
}

function readState() {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (!state || state.version !== 1 || !Array.isArray(state.packs)) {
      throw new Error('unsupported state format');
    }
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw new Error(`Cannot read saved sticker packs: ${error.message}`);
  }
}

function saveState(state) {
  fs.mkdirSync(STORE, {
    recursive: true,
  });
  const temporary = STATE_FILE + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2), {
    mode: 0o600,
  });
  fs.renameSync(temporary, STATE_FILE);
}

function isPrivateChat(jid) {
  return typeof jid === 'string' && /@(s\.whatsapp\.net|lid|hosted\.lid)$/.test(jid);
}

function autopackstickerUnwrapMessage(message) {
  let current = message;
  for (let i = 0; i < 8 && current; i++) {
    const wrapper = [
      'ephemeralMessage',
      'viewOnceMessage',
      'viewOnceMessageV2',
      'viewOnceMessageV2Extension',
      'documentWithCaptionMessage',
    ].find((name) => current[name]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current;
}

function keyFingerprint(message) {
  const key = message.key || {};
  if (!key.id) return null;
  // Hash the sender/id; don't put somebody's phone number in the saved state.
  return crypto.createHash('sha256').update(`${key.remoteJid}|${key.id}`).digest('hex');
}

function storageBytes(state) {
  return state.packs.reduce(
    (sum, pack) => sum + pack.stickers.reduce((bytes, sticker) => bytes + (sticker.size || 0), 0),
    0,
  );
}

function ownerNumber(jid) {
  return String(jid || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
}

function isOwnerPrivateCommand(socket, message, context) {
  if (!context?.isOwner || context.isGroup || !isPrivateChat(context.from)) return false;
  if (!message.key?.fromMe) return true;
  // Handler validated incoming owner JID.
  // A fromMe message in somebody ELSE's DM is not a request by that person.
  const self = ownerNumber(socket.user?.id);
  return (
    ownerNumber(context.from) === self || ownerNumber(context.from) === ownerNumber(context.sender)
  );
}

function packLabel(number) {
  return `${PACK_NAME} (${number})`;
}

function ensureActivePack(state) {
  let pack = state.packs[state.packs.length - 1];
  if (!pack || pack.completedAt || pack.stickers.length >= PACK_SIZE) {
    pack = {
      number: state.packs.length + 1,
      id: crypto.randomBytes(12).toString('hex'),
      createdAt: new Date().toISOString(),
      completedAt: null,
      notified: false,
      stickers: [],
    };
    state.packs.push(pack);
  }
  return pack;
}

async function notifyCompleted(socket, state) {
  if (!isPrivateChat(state.ownerJid)) return;
  for (const pack of state.packs) {
    if (!pack.completedAt || pack.notified) continue;
    try {
      await socket.sendMessage(state.ownerJid, {
        text: `📦 *${packLabel(pack.number)}* is complete — ${PACK_SIZE} stickers saved.\nUse *.autopacksticker list ${pack.number}* to receive the pack.`,
      });
      pack.notified = true;
      saveState(state);
    } catch (error) {
      console.warn('[autopacksticker] completion notification failed:', error.message);
      break;
    }
  }
}

async function captureIncomingSticker(socket, message) {
  const jid = message?.key?.remoteJid;
  if (!message?.message || !isPrivateChat(jid) || message.key.fromMe) return;
  const stickerMessage = autopackstickerUnwrapMessage(message.message)?.stickerMessage;
  if (!stickerMessage) return;
  return serial(async () => {
    const state = readState();
    if (!state.enabled || !isPrivateChat(state.ownerJid)) return;
    const fingerprint = keyFingerprint(message);
    if (
      !fingerprint ||
      state.packs.some((pack) => pack.stickers.some((sticker) => sticker.sourceKey === fingerprint))
    )
      return;
    if (storageBytes(state) >= MAX_STORE_BYTES) {
      console.warn('[autopacksticker] storage cap reached; not saving more stickers');
      return;
    }
    const { downloadMediaMessage } = require('@whiskeysockets/baileys');
    const buffer = await downloadMediaMessage(
      message,
      'buffer',
      {},
      {
        logger: undefined,
        reuploadRequest: socket.updateMediaMessage,
      },
    );
    if (
      !Buffer.isBuffer(buffer) ||
      buffer.length < 12 ||
      buffer.length > MAX_STICKER_BYTES ||
      buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP'
    ) {
      console.warn('[autopacksticker] ignored invalid or oversized sticker');
      return;
    }
    if (storageBytes(state) + buffer.length > MAX_STORE_BYTES) return;
    fs.mkdirSync(MEDIA, {
      recursive: true,
    });
    const file = crypto.randomBytes(16).toString('hex') + '.webp';
    const filePath = path.join(MEDIA, file);
    fs.writeFileSync(filePath, buffer, {
      flag: 'wx',
      mode: 0o600,
    });
    try {
      const pack = ensureActivePack(state);
      pack.stickers.push({
        file,
        size: buffer.length,
        sourceKey: fingerprint,
        emoji: (stickerMessage.emoji || '🙂').slice(0, 24),
        isAnimated: !!stickerMessage.isAnimated,
        isLottie: false,
      });
      if (pack.stickers.length === PACK_SIZE) pack.completedAt = new Date().toISOString();
      saveState(state);
    } catch (error) {
      try {
        fs.unlinkSync(filePath);
      } catch {}
      throw error;
    }
    await notifyCompleted(socket, state);
  });
}

async function sendSavedPack(socket, ownerJid, pack) {
  const { createZip, sendPackPayload, rewriteWebpPackExif } =
    require('../../utils/commands/commandLoader').loadCategoryCommands('general').byName.stickerpack;
  const { generateMessageID } = require('@whiskeysockets/baileys');
  const packId = generateMessageID();
  const name = packLabel(pack.number);
  const entries = [];
  const metadata = [];
  for (let i = 0; i < pack.stickers.length; i++) {
    const sticker = pack.stickers[i];
    // Never trust filenames from state.json to escape our media directory.
    if (!/^[0-9a-f]{32}\.webp$/.test(sticker.file))
      throw new Error('Invalid saved sticker filename');
    const original = fs.readFileSync(path.join(MEDIA, sticker.file));
    const fileName = `${String(i).padStart(3, '0')}_${crypto.randomBytes(8).toString('hex')}.webp`;
    const emojis = [sticker.emoji || '🙂'];
    const webp = await rewriteWebpPackExif(original, {
      packId,
      packName: name,
      publisher: '',
      emojis,
    });
    entries.push({
      name: fileName,
      data: webp,
    });
    metadata.push({
      fileName,
      isAnimated: !!sticker.isAnimated,
      isLottie: !!sticker.isLottie,
      emojis,
      accessibilityLabel: '',
      mimetype: 'image/webp',
    });
  }
  if (!entries.length) throw new Error('This pack is empty');
  return sendPackPayload(
    socket,
    ownerJid,
    {
      meta: {
        stickerPackId: packId,
        name,
        publisher: '',
        stickers: metadata,
        trayIconFileName: `${packId}.png`,
        stickerPackOrigin: 2,
        imageDataHash: null,
      },
      zipBuf: createZip(entries),
      thumbBuf: null,
    },
    {
      name,
      publisher: '',
      newPackId: false,
    },
  );
}

// Helpers for .ar

function extractSingleEmoji(input) {
  const value = String(input || '').trim();
  const matches = [
    ...value.matchAll(
      /\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*?/gu,
    ),
  ]
    .map((match) => match[0])
    .filter(Boolean);
  // Accept one emoji only, with optional whitespace around it. This prevents an
  // accidental phrase from becoming a stored reaction emoji.
  return matches.length === 1 && value.replace(matches[0], '').trim() === '' ? matches[0] : null;
}

function formatStatus(settings) {
  const activeReaction = settings.randomMode
    ? ['Reaction: *🎲 Random emojis*', 'To use a fixed emoji:', '_.autoreact 🌪️_']
    : [
        `Reaction: *${settings.fixedEmoji} Fixed emoji*`,
        'To use random emojis:',
        '_.autoreact random_',
      ];
  return [
    '🤖 *AUTO-REACT STATUS*',
    '━━━━━━━━━━━━',
    `Status: *${settings.enabled ? 'ON' : 'OFF'}*`,
    `Source: *${settings.mode === 'bot' ? 'Bot commands only' : 'All messages'}*`,
    `Target: *${settings.target === 'dms' ? 'DMs' : settings.target === 'groups' ? 'Groups' : 'Both'}*`,
    ...activeReaction,
    '━━━━━━━━━━━━',
    '• .autoreact bot | all',
    '• .autoreact dms | groups | both',
    '• .autoreact random | off',
    '• .autoreact <emoji> | status',
  ].join('\n');
}

// Helpers for .read

const KEY = 'autoReadMode';

const MODES = ['off', 'pm', 'gc', 'all', 'contacts'];

const LABELS = {
  off: '❌ Auto-read: off',
  pm: '📩 Auto-read: pm',
  gc: '💬 Auto-read: gc',
  all: '✅ Auto-read: all',
  contacts: '👥 Auto-read: contacts',
};

const autoreadUSAGE = 'Usage: .autoread <off|pm|gc|all|contacts>';

function currentMode() {
  const value = database.getBotSetting(KEY);
  return MODES.includes(value) ? value : 'off';
}

function isPrivateJid(jid) {
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');
}

function isGroupJid(jid) {
  return jid.endsWith('@g.us');
}

function shouldAutoRead(mode, msg, isContact = () => true) {
  if (!['all', 'contacts', 'pm', 'gc'].includes(mode)) return false;
  if (!msg || !msg.key || !msg.key.remoteJid) return false;
  const jid = String(msg.key.remoteJid);
  if (msg.key.fromMe) return false;
  if (jid === 'status@broadcast') return false;
  if (jid.endsWith('@newsletter')) return false;
  if (jid.endsWith('@broadcast')) return false;
  const isPrivate = isPrivateJid(jid);
  const isGroup = isGroupJid(jid);
  if (mode === 'pm') return isPrivate;
  if (mode === 'gc') return isGroup;
  if (mode === 'all') return isPrivate || isGroup;
  // contacts mode: prefer the phone-number JID when Baileys exposes one,
  // since sock.contacts is typically keyed by phone number, not LID
  const sender = isGroup
    ? msg.key.participantAlt || msg.key.participant || null
    : msg.key.remoteJidAlt || jid;
  if (!sender) return false;
  return Boolean(isContact(sender));
}

async function readMessageIfEnabled(sock, msg) {
  try {
    const mode = currentMode();
    if (mode === 'off') return false;
    const contacts = sock?.contacts || {};
    const isContact = (jidToCheck) => {
      const bare = String(jidToCheck || '').split(':')[0];
      if (contacts[bare] || contacts[jidToCheck]) return true;
      const lidMapping = sock?.signalRepository?.lidMapping;
      if (lidMapping && bare.endsWith('@lid')) {
        try {
          const pn = lidMapping.getPNForLID(bare);
          if (pn && (contacts[pn] || contacts[String(pn).split(':')[0]])) return true;
        } catch (_) {}
      }
      return false;
    };
    if (!shouldAutoRead(mode, msg, isContact)) return false;
    await sock.readMessages([msg.key]);
    return true;
  } catch (_) {
    return false;
  }
}

// Helpers for .ase

/**
 * Extract all pictographic emojis from a string, ignoring whatever
 * separators (comma, space, full-width comma, etc.) the user typed.
 */
function extractEmojis(str) {
  const matches = [
    ...str.matchAll(/\p{Extended_Pictographic}(\u200D\p{Extended_Pictographic})*/gu),
  ];
  return matches.map((m) => m[0]).filter(Boolean);
}

// Helpers for .asv

function statusLine(enabled) {
  const state = enabled ? '🟢 ON' : '🔴 OFF';
  const stealthNote =
    enabled && stealthMode.isEnabled()
      ? '\n⚠️ Stealth mode is ON, so read receipts are blocked. Use .stealth off to let statuses be marked viewed.'
      : '';
  return `👁️ *AUTO STATUS VIEW*\n━━━━━━━━━━━━\nSTATUS: ${state}${stealthNote}\n━━━━━━━━━━━━`;
}

// Helpers for .auv

const autovvUSAGE = 'Usage: `.autovv <on|off|private|public>`';

// Helpers for .bio

// AutoBio — rotates the WhatsApp About note on a schedule.

// The About write mechanism lives in utils/, not commands/, so it never
// competes with this file for the `about` name.
const aboutCmd = (() => {
  try {
    return require('../../utils/aboutTextStatus');
  } catch {
    return null;
  }
})();

const TAG = '[ AUTOBIO ]';

const MIN_INTERVAL_SEC = 15 * 60;

const MAX_INTERVAL_SEC = 7 * 24 * 3600;

const DEFAULT_INTERVAL_SEC = 6 * 3600;

const MAX_POOL = 20;

const MAX_FAILURES = 3;

const DEFAULT_POOL = ['Available for chatting', 'Busy right now 💤', 'Smile 😊'];

function log(line) {
  try {
    console.log(`${TAG} ${line}`);
  } catch {
    /* console unavailable */
  }
}

/** Storage is flat key/value with no session column, so namespace by bot. */
function keys(botNumber) {
  return {
    state: `autobio:state:${botNumber}`,
    pool: `autobio:pool:${botNumber}`,
  };
}

function botNumberOf(sock) {
  const raw = sock?.user?.id || '';
  return String(raw).split(':')[0].split('@')[0] || 'default';
}

function defaultState() {
  return {
    enabled: false,
    intervalSec: DEFAULT_INTERVAL_SEC,
    index: 0,
    nextRunAt: 0,
    lastRunAt: 0,
    failures: 0,
    lastError: null,
    lastErrorKind: null,
  };
}

function getDb() {
  try {
    return require('../../database');
  } catch {
    return null;
  }
}

function loadState(botNumber) {
  const db = getDb();
  if (!db) return defaultState();
  try {
    return {
      ...defaultState(),
      ...(db.getBotSetting(keys(botNumber).state) || {}),
    };
  } catch {
    return defaultState();
  }
}

function bioSaveState(botNumber, state) {
  const db = getDb();
  if (!db) return;
  try {
    db.setBotSetting(keys(botNumber).state, state);
  } catch (err) {
    log(`could not persist state: ${err?.message || err}`);
  }
}

function loadPool(botNumber) {
  const db = getDb();
  if (!db) return [...DEFAULT_POOL];
  try {
    const stored = db.getBotSetting(keys(botNumber).pool);
    return Array.isArray(stored) ? stored : [...DEFAULT_POOL];
  } catch {
    return [...DEFAULT_POOL];
  }
}

function savePool(botNumber, pool) {
  const db = getDb();
  if (!db) return;
  try {
    db.setBotSetting(keys(botNumber).pool, pool);
  } catch (err) {
    log(`could not persist pool: ${err?.message || err}`);
  }
}

/** Only one timer exists per process, regardless of how often we arm. */
let timer = null;

let inFlight = false;

let armedSock = null;

function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function humanInterval(seconds) {
  if (seconds >= 86400 && seconds % 86400 === 0) return `${seconds / 86400} day(s)`;
  if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600} hour(s)`;
  if (seconds % 60 === 0) return `${seconds / 60} minute(s)`;
  return `${seconds}s`;
}

function humanUntil(ms) {
  if (ms <= 0) return 'now';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/**
 * Read the live About. Prefers the about command's own read-back so the two
 * features cannot disagree about what "current" means.
 */
async function currentAbout(sock) {
  try {
    const result = await aboutCmd?.readAbout?.(sock);
    return (
      result || {
        ok: false,
        text: '',
      }
    );
  } catch (err) {
    return {
      ok: false,
      text: '',
      reason: err?.message || 'read failed',
    };
  }
}

/**
 * Perform one rotation. Returns { ok, kind, detail }.
 *
 * `kind` distinguishes a server rejection from an unverifiable response, so
 * the dashboard can say which happened.
 */
async function rotate(sock, botNumber, reason) {
  if (inFlight) {
    log('rotation skipped — one is already running');
    return {
      ok: false,
      kind: 'busy',
      detail: 'another rotation is in flight',
    };
  }
  inFlight = true;
  try {
    const pool = loadPool(botNumber);
    if (!pool.length) {
      log('pool is empty — nothing to rotate to');
      return {
        ok: false,
        kind: 'empty',
        detail: 'the pool is empty; add entries with .bio add <text>',
      };
    }
    if (!aboutCmd?.writeAbout) {
      return {
        ok: false,
        kind: 'unavailable',
        detail: 'the about command is unavailable',
      };
    }
    const state = loadState(botNumber);
    const nextIndex = state.index % pool.length;
    const text = pool[nextIndex];
    log(`rotating to [${nextIndex}] ${JSON.stringify(text)} (${reason})`);
    let write;
    try {
      write = await aboutCmd.writeAbout(sock, text, 86400);
    } catch (err) {
      const kind = err?.code === 'rejected' ? 'rejected' : 'unverified';
      log(`write failed [${kind}]: ${err?.message || err}`);
      return {
        ok: false,
        kind,
        detail: err?.message || String(err),
      };
    }
    // Success is the read-back agreeing, not the mutation acking.
    const after = await currentAbout(sock);
    if (!after.ok) {
      return {
        ok: false,
        kind: 'unverified',
        detail: 'could not read back to confirm',
      };
    }
    if (after.text !== text) {
      return {
        ok: false,
        kind: 'unverified',
        detail: `server stored ${JSON.stringify(after.text || '')} instead`,
      };
    }
    const next = {
      ...state,
      index: (nextIndex + 1) % pool.length,
      lastRunAt: Date.now(),
      nextRunAt: Date.now() + state.intervalSec * 1000,
      failures: 0,
      lastError: null,
      lastErrorKind: null,
    };
    bioSaveState(botNumber, next);
    log(`rotated OK -> ${JSON.stringify(text)}, next in ${humanInterval(state.intervalSec)}`);
    return {
      ok: true,
      text,
      nextRunAt: next.nextRunAt,
    };
  } finally {
    inFlight = false;
  }
}

/** Arm the timer from persisted state. Safe to call repeatedly. */
function arm(sock) {
  if (!sock) return;
  armedSock = sock;
  clearTimer();
  const botNumber = botNumberOf(sock);
  const state = loadState(botNumber);
  if (!state.enabled) {
    log('disabled — no timer armed');
    return;
  }
  // A session that has been offline for a while must not fire a burst of
  // rotations the moment it reconnects. If the scheduled time has passed,
  // rotate once shortly after arming, then continue normally.
  const overdue = !state.nextRunAt || state.nextRunAt <= Date.now();
  const delay = overdue ? 5000 : Math.min(state.nextRunAt - Date.now(), 2147483647);
  log(
    `armed for ${overdue ? 'an overdue catch-up in 5s' : `in ${humanUntil(delay)}`} ` +
      `(interval ${humanInterval(state.intervalSec)})`,
  );
  timer = setTimeout(
    async () => {
      const current = loadState(botNumber);
      if (!current.enabled) {
        log('timer fired but AutoBio is disabled — stopping');
        return;
      }
      const result = await rotate(sock, botNumber, 'scheduled');
      if (!result.ok) {
        const failed = {
          ...loadState(botNumber),
          failures: (loadState(botNumber).failures || 0) + 1,
          lastError: result.detail,
          lastErrorKind: result.kind,
        };
        if (failed.failures >= MAX_FAILURES) {
          failed.enabled = false;
          failed.nextRunAt = 0;
          log(`auto-disabled after ${failed.failures} failures: ${result.detail}`);
        }
        bioSaveState(botNumber, failed);
      }
      if (loadState(botNumber).enabled) arm(sock);
    },
    Math.max(delay, 0),
  );
  if (typeof timer.unref === 'function') timer.unref();
}

/** Called from index.js at boot, next to the anti listeners. */
function initializeAutoBio(sock) {
  if (!sock) return false;
  const botNumber = botNumberOf(sock);
  const state = loadState(botNumber);
  if (state.enabled) arm(sock);
  return state.enabled;
}

/** Parse a duration token: 30m, 8h, 1d, 1w. */
function parseInterval(input) {
  const match = String(input).match(
    /^(\d+)\s*(m|min|mins|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)$/i,
  );
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const per = unit.startsWith('m')
    ? 60
    : unit.startsWith('h')
      ? 3600
      : unit.startsWith('d')
        ? 86400
        : 604800;
  return amount * per;
}

// Helpers for .bloc

function phoneToJid(raw) {
  const digits = String(raw)
    .replace(/[\s\-().+,]/g, '')
    .replace(/^0+/, '');
  if (!digits || digits.length < 7) return null;
  return `${digits}@s.whatsapp.net`;
}

function looksLikePhone(token) {
  return /^[+\d][\d\s\-().]{5,}[,]?$/.test(token);
}

// Force any JID to "<digits>@s.whatsapp.net" — resolves @lid via mapping when known
function toWhatsappNetJid(jid) {
  if (!jid) return null;
  const norm = normalizeJidWithLid(jid) || jid;
  const user = String(norm).split('@')[0].split(':')[0];
  if (!user) return null;
  return `${user}@s.whatsapp.net`;
}

// Helpers for .cal

// Call Link — sock.createCallLink('audio' | 'video', event?)

function parseType(token) {
  const value = String(token || '').toLowerCase();
  if (['video', 'vid', 'v', 'cam'].includes(value)) return 'video';
  if (['voice', 'audio', 'call', 'a'].includes(value)) return 'audio';
  return null;
}

function formatInZone(unix, timeZone) {
  try {
    return new Date(unix * 1000).toLocaleString('en-GB', {
      timeZone,
      weekday: 'short',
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

function zoneUnix(year, month, day, hour, minute, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const read = (ms) => {
    const parts = dtf.formatToParts(new Date(ms));
    const get = (type) => {
      const hit = parts.find((p) => p.type === type);
      return hit ? parseInt(hit.value, 10) : 0;
    };
    return {
      y: get('year'),
      m: get('month'),
      d: get('day'),
      h: get('hour') % 24,
      mi: get('minute'),
    };
  };
  let ms = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 4; i++) {
    const got = read(ms);
    const gotUtc = Date.UTC(got.y, got.m - 1, got.d, got.h, got.mi);
    const wantUtc = Date.UTC(year, month - 1, day, hour, minute);
    const delta = wantUtc - gotUtc;
    if (delta === 0) break;
    ms += delta;
  }
  return Math.floor(ms / 1000);
}

function parseStart(args, timeZone) {
  if (!args.length) return null;
  const raw = args.join(' ').trim();
  if (!raw) return null;
  const now = new Date();
  const todayParts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parseInt(todayParts.find((p) => p.type === type).value, 10);
  let year = get('year');
  let month = get('month');
  let day = get('day');
  let hour;
  let minute;
  const full = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/);
  const clock = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (full) {
    year = +full[1];
    month = +full[2];
    day = +full[3];
    hour = +full[4];
    minute = +full[5];
  } else if (clock) {
    hour = +clock[1];
    minute = +clock[2];
  } else {
    throw new Error('Time must look like `18:30` or `2026-08-15 19:00`');
  }
  if (hour > 23 || minute > 59 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error('That date/time is not valid.');
  }
  const unix = zoneUnix(year, month, day, hour, minute, timeZone);
  if (unix * 1000 < Date.now() - 60_000) {
    throw new Error('That time is already in the past.');
  }
  return unix;
}

function toCallUrl(type, token) {
  if (!token) return null;
  const value = String(token).trim();
  if (/^https?:\/\//i.test(value)) return value;
  const pathType = type === 'video' ? 'video' : 'voice';
  return `https://call.whatsapp.com/${pathType}/${value}`;
}

// Helpers for .cat

const catROOT = path.resolve(__dirname, '../../');

// Helpers for .chs

const channelstatusUSAGE =
  'Use `.cstatus <channel JID/link> <text...>` to post text directly, or reply to text/media and use `.cstatus [channel JID/link] [caption]`.\n' +
  'If no channel is provided, the command uses the channel configured with `.setnewsletter`.\n' +
  'Example: `.cstatus 120363123456789012@newsletter Hello from the bot!`';

function channelstatusUnwrapMessage(message) {
  let current = message;
  for (let i = 0; i < 8 && current; i++) {
    const next =
      current.ephemeralMessage?.message ||
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return current || {};
}

function readText(message) {
  return String(message?.conversation || message?.extendedTextMessage?.text || '').trim();
}

function splitTargetAndCaption(args) {
  const words = (Array.isArray(args) ? args : [])
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  if (!words.length)
    return {
      target: '',
      caption: '',
    };
  const first = words[0].replace(/^<([^>]+)>$/, '$1');
  const isChannelTarget =
    /@newsletter$/i.test(first) ||
    /(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\//i.test(first);
  if (!isChannelTarget)
    return {
      target: '',
      caption: words.join(' '),
    };
  return {
    target: first,
    caption: words.slice(1).join(' '),
  };
}

async function resolveChannelJid(sock, input, currentChat) {
  const value = String(input || '').trim();
  if (!value && String(currentChat || '').endsWith('@newsletter')) return currentChat;
  if (!value) return String(database.getBotSetting('newsletterJid') || '').trim();
  if (/^[^\s@]+@newsletter$/i.test(value)) return value;
  const match = value.match(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
  if (!match) return '';
  if (typeof sock.newsletterMetadata !== 'function') {
    throw new Error(
      'This Baileys version cannot resolve channel links. Pass a channel JID ending in @newsletter instead.',
    );
  }
  const metadata = await sock.newsletterMetadata('invite', match[1]);
  return String(metadata?.id || '');
}

async function collectMedia(media, downloadType) {
  const stream = await downloadContentFromMessage(media, downloadType);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    const part = Buffer.from(chunk);
    size += part.length;
    if (size > Math.min(64 * 1024 * 1024, maxMediaBytes()))
      throw new Error('Quoted media exceeds the media size limit for this host.');
    chunks.push(part);
  }
  if (!size) throw new Error('The quoted media downloaded as an empty file.');
  return Buffer.concat(chunks, size);
}

function mergeCaption(original, additional) {
  const left = String(original || '').trim();
  const right = String(additional || '').trim();
  if (!left) return right;
  // One clean caption: an added caption already inside the original
  // (or the other way round) must not be appended a second time.
  if (!right || left.toLowerCase().includes(right.toLowerCase())) return left;
  if (right.toLowerCase().includes(left.toLowerCase())) return right;
  return `${left}\n${right}`;
}

function getMedia(message) {
  if (message.imageMessage)
    return {
      message: message.imageMessage,
      type: 'image',
      contentKey: 'image',
    };
  if (message.videoMessage)
    return {
      message: message.videoMessage,
      type: 'video',
      contentKey: 'video',
    };
  if (message.audioMessage)
    return {
      message: message.audioMessage,
      type: 'audio',
      contentKey: 'audio',
    };
  if (message.stickerMessage)
    return {
      message: message.stickerMessage,
      type: 'sticker',
      contentKey: 'image',
      mimetype: 'image/webp',
    };
  const document = message.documentMessage;
  if (document && /^image\//i.test(document.mimetype || '')) {
    return {
      message: document,
      type: 'document',
      contentKey: 'image',
      mimetype: document.mimetype,
    };
  }
  if (document && /^video\//i.test(document.mimetype || '')) {
    return {
      message: document,
      type: 'document',
      contentKey: 'video',
      mimetype: document.mimetype,
    };
  }
  return null;
}

// Helpers for .crg

// ─── Country code table
// Format: 'countryCode': [minSubscriberDigits, maxSubscriberDigits]
// Sorted longest-first so prefix matching is greedy (e.g. '234' before '23')
const COUNTRY_CODES = {
  // ── Africa
  234: [10, 10],
  // Nigeria
  254: [9, 9],
  // Kenya
  233: [9, 9],
  // Ghana
  256: [9, 9],
  // Uganda
  255: [9, 9],
  // Tanzania
  251: [9, 9],
  // Ethiopia
  252: [7, 8],
  // Somalia
  253: [8, 8],
  // Djibouti
  257: [8, 8],
  // Burundi
  258: [9, 9],
  // Mozambique
  260: [9, 9],
  // Zambia
  261: [9, 9],
  // Madagascar
  262: [9, 9],
  // Reunion
  263: [9, 9],
  // Zimbabwe
  264: [9, 9],
  // Namibia
  265: [9, 9],
  // Malawi
  266: [8, 8],
  // Lesotho
  267: [8, 8],
  // Botswana
  268: [8, 8],
  // Swaziland
  269: [7, 7],
  // Comoros
  237: [9, 9],
  // Cameroon
  236: [8, 8],
  // Central African Republic
  235: [8, 8],
  // Chad
  241: [7, 8],
  // Gabon
  242: [9, 9],
  // Congo
  243: [9, 9],
  // DR Congo
  244: [9, 9],
  // Angola
  245: [7, 9],
  // Guinea-Bissau
  248: [7, 7],
  // Seychelles
  249: [9, 9],
  // Sudan
  211: [9, 9],
  // South Sudan
  231: [7, 8],
  // Liberia
  232: [8, 8],
  // Sierra Leone
  220: [7, 7],
  // Gambia
  221: [9, 9],
  // Senegal
  222: [8, 8],
  // Mauritania
  223: [8, 8],
  // Mali
  224: [9, 9],
  // Guinea
  225: [10, 10],
  // Ivory Coast
  226: [8, 8],
  // Burkina Faso
  227: [8, 8],
  // Niger
  228: [8, 8],
  // Togo
  229: [8, 8],
  // Benin
  238: [7, 7],
  // Cape Verde
  239: [7, 7],
  // Sao Tome
  240: [9, 9],
  // Equatorial Guinea
  291: [7, 7],
  // Eritrea
  212: [9, 9],
  // Morocco
  213: [9, 9],
  // Algeria
  216: [8, 8],
  // Tunisia
  218: [9, 9],
  // Libya
  250: [9, 9],
  // Rwanda
  27: [9, 9],
  // South Africa
  20: [10, 10],
  // Egypt
  // ── Americas
  1: [10, 10],
  // USA / Canada
  52: [10, 10],
  // Mexico
  53: [8, 8],
  // Cuba
  54: [10, 11],
  // Argentina
  55: [10, 11],
  // Brazil
  56: [9, 9],
  // Chile
  57: [10, 10],
  // Colombia
  58: [10, 10],
  // Venezuela
  51: [9, 9],
  // Peru
  591: [8, 8],
  // Bolivia
  592: [7, 7],
  // Guyana
  593: [9, 9],
  // Ecuador
  595: [9, 9],
  // Paraguay
  597: [7, 7],
  // Suriname
  598: [8, 9],
  // Uruguay
  502: [8, 8],
  // Guatemala
  503: [8, 8],
  // El Salvador
  504: [8, 8],
  // Honduras
  505: [8, 8],
  // Nicaragua
  506: [8, 8],
  // Costa Rica
  507: [8, 8],
  // Panama
  509: [8, 8],
  // Haiti
  // ── Europe
  44: [10, 10],
  // UK
  33: [9, 9],
  // France
  34: [9, 9],
  // Spain
  39: [9, 11],
  // Italy
  41: [9, 9],
  // Switzerland
  43: [10, 13],
  // Austria
  45: [8, 8],
  // Denmark
  46: [9, 9],
  // Sweden
  47: [8, 8],
  // Norway
  48: [9, 9],
  // Poland
  49: [10, 12],
  // Germany
  30: [10, 10],
  // Greece
  31: [9, 9],
  // Netherlands
  32: [9, 9],
  // Belgium
  351: [9, 9],
  // Portugal
  352: [9, 11],
  // Luxembourg
  353: [9, 9],
  // Ireland
  354: [7, 9],
  // Iceland
  355: [9, 9],
  // Albania
  356: [8, 8],
  // Malta
  357: [8, 8],
  // Cyprus
  358: [9, 10],
  // Finland
  359: [9, 9],
  // Bulgaria
  36: [9, 9],
  // Hungary
  370: [8, 8],
  // Lithuania
  371: [8, 8],
  // Latvia
  372: [7, 8],
  // Estonia
  373: [8, 8],
  // Moldova
  374: [8, 8],
  // Armenia
  375: [9, 9],
  // Belarus
  380: [9, 9],
  // Ukraine
  381: [8, 9],
  // Serbia
  385: [8, 9],
  // Croatia
  386: [8, 8],
  // Slovenia
  387: [8, 8],
  // Bosnia
  420: [9, 9],
  // Czech Republic
  421: [9, 9],
  // Slovakia
  7: [10, 10],
  // Russia / Kazakhstan
  90: [10, 10],
  // Turkey
  // ── Asia
  91: [10, 10],
  // India
  92: [10, 10],
  // Pakistan
  93: [9, 9],
  // Afghanistan
  94: [9, 9],
  // Sri Lanka
  95: [8, 10],
  // Myanmar
  960: [7, 7],
  // Maldives
  961: [8, 8],
  // Lebanon
  962: [9, 9],
  // Jordan
  963: [9, 9],
  // Syria
  964: [10, 10],
  // Iraq
  965: [8, 8],
  // Kuwait
  966: [9, 9],
  // Saudi Arabia
  967: [9, 9],
  // Yemen
  968: [8, 8],
  // Oman
  971: [9, 9],
  // UAE
  972: [9, 9],
  // Israel
  973: [8, 8],
  // Bahrain
  974: [8, 8],
  // Qatar
  977: [10, 10],
  // Nepal
  98: [10, 10],
  // Iran
  880: [10, 10],
  // Bangladesh
  81: [10, 11],
  // Japan
  82: [9, 10],
  // South Korea
  84: [9, 10],
  // Vietnam
  855: [8, 9],
  // Cambodia
  856: [8, 9],
  // Laos
  60: [9, 10],
  // Malaysia
  62: [9, 12],
  // Indonesia
  63: [10, 10],
  // Philippines
  65: [8, 8],
  // Singapore
  66: [9, 9],
  // Thailand
  86: [11, 11],
  // China
  852: [8, 8],
  // Hong Kong
  853: [8, 8],
  // Macau
  886: [9, 9],
  // Taiwan
  // ── Oceania
  61: [9, 9],
  // Australia
  64: [8, 10],
  // New Zealand
  675: [8, 8],
  // Papua New Guinea
  679: [7, 7],
};

const SORTED_CODES = Object.keys(COUNTRY_CODES).sort((a, b) => b.length - a.length);

const CC_LABELS = {
  1: '🇺🇸 USA/Canada',
  7: '🇷🇺 Russia',
  20: '🇪🇬 Egypt',
  27: '🇿🇦 South Africa',
  30: '🇬🇷 Greece',
  31: '🇳🇱 Netherlands',
  32: '🇧🇪 Belgium',
  33: '🇫🇷 France',
  34: '🇪🇸 Spain',
  36: '🇭🇺 Hungary',
  39: '🇮🇹 Italy',
  41: '🇨🇭 Switzerland',
  43: '🇦🇹 Austria',
  44: '🇬🇧 UK',
  45: '🇩🇰 Denmark',
  46: '🇸🇪 Sweden',
  47: '🇳🇴 Norway',
  48: '🇵🇱 Poland',
  49: '🇩🇪 Germany',
  51: '🇵🇪 Peru',
  52: '🇲🇽 Mexico',
  54: '🇦🇷 Argentina',
  55: '🇧🇷 Brazil',
  56: '🇨🇱 Chile',
  57: '🇨🇴 Colombia',
  58: '🇻🇪 Venezuela',
  60: '🇲🇾 Malaysia',
  61: '🇦🇺 Australia',
  62: '🇮🇩 Indonesia',
  63: '🇵🇭 Philippines',
  64: '🇳🇿 New Zealand',
  65: '🇸🇬 Singapore',
  66: '🇹🇭 Thailand',
  81: '🇯🇵 Japan',
  82: '🇰🇷 South Korea',
  84: '🇻🇳 Vietnam',
  86: '🇨🇳 China',
  90: '🇹🇷 Turkey',
  91: '🇮🇳 India',
  92: '🇵🇰 Pakistan',
  94: '🇱🇰 Sri Lanka',
  98: '🇮🇷 Iran',
  212: '🇲🇦 Morocco',
  213: '🇩🇿 Algeria',
  216: '🇹🇳 Tunisia',
  218: '🇱🇾 Libya',
  220: '🇬🇲 Gambia',
  221: '🇸🇳 Senegal',
  223: '🇲🇱 Mali',
  224: '🇬🇳 Guinea',
  225: '🇨🇮 Ivory Coast',
  226: '🇧🇫 Burkina Faso',
  227: '🇳🇪 Niger',
  228: '🇹🇬 Togo',
  229: '🇧🇯 Benin',
  231: '🇱🇷 Liberia',
  232: '🇸🇱 Sierra Leone',
  233: '🇬🇭 Ghana',
  234: '🇳🇬 Nigeria',
  235: '🇹🇩 Chad',
  237: '🇨🇲 Cameroon',
  240: '🇬🇶 Equatorial Guinea',
  241: '🇬🇦 Gabon',
  242: '🇨🇬 Congo',
  243: '🇨🇩 DR Congo',
  244: '🇦🇴 Angola',
  249: '🇸🇩 Sudan',
  250: '🇷🇼 Rwanda',
  251: '🇪🇹 Ethiopia',
  252: '🇸🇴 Somalia',
  254: '🇰🇪 Kenya',
  255: '🇹🇿 Tanzania',
  256: '🇺🇬 Uganda',
  257: '🇧🇮 Burundi',
  258: '🇲🇿 Mozambique',
  260: '🇿🇲 Zambia',
  263: '🇿🇼 Zimbabwe',
  264: '🇳🇦 Namibia',
  265: '🇲🇼 Malawi',
  351: '🇵🇹 Portugal',
  353: '🇮🇪 Ireland',
  358: '🇫🇮 Finland',
  380: '🇺🇦 Ukraine',
  420: '🇨🇿 Czech Republic',
  421: '🇸🇰 Slovakia',
  502: '🇬🇹 Guatemala',
  503: '🇸🇻 El Salvador',
  504: '🇭🇳 Honduras',
  505: '🇳🇮 Nicaragua',
  506: '🇨🇷 Costa Rica',
  507: '🇵🇦 Panama',
  509: '🇭🇹 Haiti',
  591: '🇧🇴 Bolivia',
  593: '🇪🇨 Ecuador',
  595: '🇵🇾 Paraguay',
  598: '🇺🇾 Uruguay',
  852: '🇭🇰 Hong Kong',
  855: '🇰🇭 Cambodia',
  880: '🇧🇩 Bangladesh',
  886: '🇹🇼 Taiwan',
  961: '🇱🇧 Lebanon',
  962: '🇯🇴 Jordan',
  964: '🇮🇶 Iraq',
  965: '🇰🇼 Kuwait',
  966: '🇸🇦 Saudi Arabia',
  968: '🇴🇲 Oman',
  971: '🇦🇪 UAE',
  972: '🇮🇱 Israel',
  973: '🇧🇭 Bahrain',
  974: '🇶🇦 Qatar',
};

function ccLabel(cc) {
  return CC_LABELS[cc] ? `+${cc} (${CC_LABELS[cc]})` : `+${cc}`;
}

// ─── Number classifier

function classifyRaw(digits) {
  if (!digits) return null;
  for (const cc of SORTED_CODES) {
    if (!digits.startsWith(cc)) continue;
    const subscriber = digits.slice(cc.length);
    const [min, max] = COUNTRY_CODES[cc];
    if (subscriber.length >= min && subscriber.length <= max) {
      return {
        type: 'international',
        cc,
        number: digits,
      };
    } else {
      return {
        type: 'invalid_international',
        cc,
        number: digits,
      };
    }
  }
  if (digits.startsWith('0') && digits.length >= 7 && digits.length <= 13) {
    return {
      type: 'local',
      raw: digits,
    };
  }
  if (digits.length >= 5 && digits.length <= 12) {
    return {
      type: 'local',
      raw: digits,
    };
  }
  return null;
}

function classifyNumber(phoneNumber) {
  if (!phoneNumber) return null;
  let raw = String(phoneNumber).replace(/[^\d+]/g, '');
  if (!raw) return null;
  if (raw.startsWith('+')) raw = raw.slice(1);
  else if (raw.startsWith('00')) raw = raw.slice(2);
  else if (raw.startsWith('011')) raw = raw.slice(3);
  if (!raw || raw.length < 5) return null;
  return classifyRaw(raw);
}

function applyCountryCode(localRaw, cc) {
  let digits = localRaw.replace(/[^\d]/g, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  return cc + digits;
}

// ─── VCF parser

function parseVCF(vcfContent) {
  const international = [];
  const local = [];
  const invalidInternational = [];
  for (const line of vcfContent.split('\n')) {
    if (!line.startsWith('TEL') && !line.includes('TEL:')) continue;
    const colonIdx = line.lastIndexOf(':');
    if (colonIdx === -1) continue;
    const rawValue = line.slice(colonIdx + 1).trim();
    const match = rawValue.match(/[\+\d][\d\s\-\(\)\.]{4,}/);
    if (!match) continue;
    const classified = classifyNumber(match[0]);
    if (!classified) continue;
    if (classified.type === 'international') {
      if (!international.includes(classified.number)) international.push(classified.number);
    } else if (classified.type === 'invalid_international') {
      if (!invalidInternational.includes(classified.number))
        invalidInternational.push(classified.number);
    } else {
      if (!local.includes(classified.raw)) local.push(classified.raw);
    }
  }
  return {
    international,
    local,
    invalidInternational,
  };
}

// ─── Interactive reply waiter

/**
 * Wait for the next text message from `senderJid` in `chatJid`.
 * FIX: compares the participant/remoteJid directly against senderJid
 * (normalising the :device suffix) instead of comparing bare numbers,
 * which could false-match different participants sharing a number prefix.
 */
function waitForReply(sock, chatJid, senderJid, ms = 60000) {
  const normalize = (jid) => (jid || '').split(':')[0];
  const wantJid = normalize(senderJid);
  const getReplyText = (message) => {
    let content = message?.message || {};
    const wrappers = [
      'ephemeralMessage',
      'viewOnceMessage',
      'viewOnceMessageV2',
      'viewOnceMessageV2Extension',
      'documentWithCaptionMessage',
    ];
    for (let depth = 0; depth < 8; depth++) {
      const wrapper = wrappers.find((key) => content?.[key]?.message);
      if (!wrapper) break;
      content = content[wrapper].message;
    }
    return (
      content?.conversation ||
      content?.extendedTextMessage?.text ||
      content?.imageMessage?.caption ||
      content?.videoMessage?.caption ||
      ''
    ).trim();
  };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sock.ev.off('messages.upsert', handler);
      reject(new Error('TIMEOUT'));
    }, ms);
    function handler({ messages, type }) {
      if (type !== 'notify') return;
      for (const m of messages) {
        if (m.key.remoteJid !== chatJid) continue;
        const fromJid = normalize(m.key.participant || m.key.remoteJid);
        if (fromJid !== wantJid) continue;
        const text = getReplyText(m);
        if (!text) continue;
        clearTimeout(timer);
        sock.ev.off('messages.upsert', handler);
        resolve(text);
        return;
      }
    }
    sock.ev.on('messages.upsert', handler);
  });
}

// ─── Misc helpers

function progressBar(done, total, size = 10) {
  const filled = Math.round((done / total) * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Flag parser (no --country needed anymore)
function parseFlags(args) {
  const raw = args.join(' ');
  const result = {
    name: '',
    numbers: '',
    desc: null,
    msg: null,
    lock: false,
    admin: false,
    adminNumbers: [],
    random: null,
  };
  const descMatch = raw.match(/--desc\s+([\s\S]+?)(?=--|$)/);
  if (descMatch) result.desc = descMatch[1].trim();
  const msgMatch = raw.match(/--msg\s+([\s\S]+?)(?=--|$)/);
  if (msgMatch) result.msg = msgMatch[1].trim();
  result.lock = /--lock/.test(raw);
  const adminMatch = raw.match(/--admin(?:\s+([\d,\s+]+?))?(?=--|$)/);
  if (adminMatch) {
    result.admin = true;
    if (adminMatch[1]) {
      result.adminNumbers = adminMatch[1]
        .split(',')
        .map((n) => {
          const c = classifyNumber(n.trim());
          return c?.type === 'international' ? c.number : null;
        })
        .filter(Boolean);
    }
  }
  const randomMatch = raw.match(/--random\s+(\d+)/);
  if (randomMatch) result.random = parseInt(randomMatch[1]);
  const stripped = raw
    .replace(/--desc\s+[\s\S]+?(?=--|$)/, '')
    .replace(/--msg\s+[\s\S]+?(?=--|$)/, '')
    .replace(/--admin(?:\s+[\d,\s+]+?)?(?=--|$)/, '')
    .replace(/--random\s+\d+/, '')
    .replace(/--lock/, '')
    .trim();
  const parts = stripped.split(/\s+/);
  result.name = parts[0] || '';
  result.numbers = parts.slice(1).join(' ');
  return result;
}

// Helpers for .dd

const MAX_AGE_MS = 3 * 60 * 60 * 1000;

const MAX_RESULTS = 20;

function timestampMs(entry) {
  const storedAt = Number(entry?.storedAt);
  if (Number.isFinite(storedAt) && storedAt > 0) return storedAt;
  const messageTimestamp = Number(entry?.payload?.timestamp);
  if (!Number.isFinite(messageTimestamp) || messageTimestamp <= 0) return 0;
  return messageTimestamp < 1e12 ? messageTimestamp * 1000 : messageTimestamp;
}

function timeAgo(timestamp) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}

function cleanPreview(value, limit = 60) {
  return String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, limit);
}

function getContentPreview(payload) {
  const type = String(payload?.type || 'text').toLowerCase();
  const inner = payload?.inner || {};
  const text = cleanPreview(payload?.text);
  switch (type) {
    case 'text':
      return `💬 ${text || '(text)'}`;
    case 'image':
      return `🖼️ Image${text ? ` — ${cleanPreview(text, 40)}` : ''}`;
    case 'video':
      return `🎥 Video${text ? ` — ${cleanPreview(text, 40)}` : ''}`;
    case 'audio':
      return inner.audioMessage?.ptt ? '🎤 Voice note' : '🎵 Audio';
    case 'sticker':
      return '🪄 Sticker';
    case 'document':
      return `📄 ${cleanPreview(inner.documentMessage?.fileName || 'Document', 60)}`;
    default:
      return `📦 ${cleanPreview(type, 40) || 'Unknown'}`;
  }
}

function senderNumber(entry) {
  return (
    String(entry?.payload?.sender || '')
      .split('@')[0]
      .split(':')[0] || 'unknown'
  );
}

function senderLabel(entry) {
  const number = senderNumber(entry);
  return `+${number}`;
}

// Helpers for .foo

// Simple how-to-use for .footer, in the bot's current prefix. The
// footer shows once on media-download captions (video/document/image),
// never on bare text replies.
function footerUsage(prefix) {
  const p = typeof prefix === 'string' && prefix ? prefix : '.';
  return (
    `How to use:\n` +
    `${p}footer <text> - set the footer (one line, max 240 characters)\n` +
    `${p}footer off - turn the footer off\n` +
    `${p}footer reset - back to the default footer\n` +
    `Use \${botname} in the text to insert the current bot name.\n` +
    `Example: ${p}footer © \${botname}`
  );
}

// Helpers for .fwd

// ─── resolve quoted message
function resolveQuotedMsg(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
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
  const m = msgObj?.message || {};
  if (m.imageMessage)
    return {
      type: 'image',
      key: 'image',
    };
  if (m.videoMessage)
    return {
      type: 'video',
      key: 'video',
    };
  if (m.audioMessage)
    return {
      type: 'audio',
      key: 'audio',
    };
  if (m.documentMessage)
    return {
      type: 'document',
      key: 'document',
    };
  if (m.stickerMessage)
    return {
      type: 'sticker',
      key: 'sticker',
    };
  return null;
}

function toJid(input) {
  if (!input) return null;
  let s = String(input)
    .trim()
    .replace(/[^0-9]/g, '');
  if (!s) return null;
  return `${s}@s.whatsapp.net`;
}

// Helpers for .jid

let giftedBtns;

try {
  giftedBtns = require('../../utils/juneButtons');
} catch (_) {
  giftedBtns = null;
}

const NEWSLETTER_ID_RE = /^120363\d{9,}$/;

function normalizeNewsletterJid(value) {
  const jid = String(value || '').trim();
  if (!jid) return jid;
  return jid.endsWith('@newsletter') ? jid : `${jid}@newsletter`;
}

function jidFromPayloadText(value) {
  const text = String(value || '');
  const match = text.match(/(120363\d{9,})@newsletter/) || text.match(/\b(120363\d{9,})\b/);
  return match ? normalizeNewsletterJid(match[1]) : null;
}

function recoverNewsletterJidFromMetadataError(error) {
  const message = String(error?.message || error || '');
  // 1. Official Baileys: the raw protobuf text is embedded in the JSON.parse
  //    error, so the JID is literal: `"\ufffd120363..." is not valid JSON`.
  if (/unexpected token|not valid json/i.test(message)) {
    const direct = jidFromPayloadText(message);
    if (direct) return direct;
  }
  // 2. JuneX-Baileys: mex.ts reports
  //    `w:mex returned a non-JSON payload (533 bytes, hex 04efbfbd01313230...)`.
  //    The payload is hex-encoded, so decode it before searching for the JID.
  const hex = message.match(/hex ([0-9a-f]+)/i);
  if (hex) {
    const decoded = jidFromPayloadText(Buffer.from(hex[1], 'hex').toString('utf8'));
    if (decoded) return decoded;
  }
  // 3. Same fork attaches the first bytes of the payload on error.data.raw.
  const raw = jidFromPayloadText(error?.data?.raw);
  if (raw) return raw;
  // 4. Last resort: anything stringifiable on the error (Boom puts the node in
  //    data when the response shape is unexpected).
  try {
    return jidFromPayloadText(JSON.stringify(error?.data || ''));
  } catch (_) {
    return null;
  }
}

/**
 * Resolve a channel invite code to { id, name }. The name comes free with the
 * same metadata call, so it costs nothing extra; when the library cannot parse
 * the answer we still recover the id from the error and leave the name empty.
 */
async function resolveNewsletterInvite(sock, inviteCode) {
  try {
    const metadata = await fetchNewsletterMetadata(sock, 'invite', inviteCode);
    const id = normalizeNewsletterJid(metadata?.id);
    return {
      id,
      name: typeof metadata?.name === 'string' ? metadata.name.trim() : null,
    };
  } catch (error) {
    const recovered = recoverNewsletterJidFromMetadataError(error);
    if (recovered)
      return {
        id: recovered,
        name: null,
      };
    throw error;
  }
}

/** Best-effort channel title for a @newsletter JID; never fails the command. */
async function newsletterName(sock, jid) {
  if (!String(jid || '').endsWith('@newsletter')) return null;
  try {
    const metadata = await fetchNewsletterMetadata(sock, 'jid', normalizeNewsletterJid(jid));
    const name = typeof metadata?.name === 'string' ? metadata.name.trim() : '';
    return name || null;
  } catch (_) {
    return null;
  }
}

async function resolveJid(sock, inputJid, chatJid = null) {
  if (!inputJid) return inputJid;
  inputJid = String(inputJid).trim();
  if (/@(g\.us|newsletter|s\.whatsapp\.net)$/.test(inputJid)) return inputJid;
  if (NEWSLETTER_ID_RE.test(inputJid)) return normalizeNewsletterJid(inputJid);
  if (inputJid.endsWith('@lid')) {
    if (chatJid?.endsWith('@g.us')) {
      try {
        const participant = (await sock.groupMetadata(chatJid)).participants?.find(
          (p) => p.id === inputJid,
        );
        if (participant?.phoneNumber) return resolveJid(sock, participant.phoneNumber);
      } catch (_) {}
    }
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(inputJid);
      if (pn) return resolveJid(sock, pn);
    } catch (_) {}
    const cached = global.lidPhoneCache?.get(inputJid.split('@')[0]);
    return cached ? `${cached}@s.whatsapp.net` : inputJid;
  }
  const number = inputJid.split('@')[0].split(':')[0].replace(/\D/g, '');
  return number.length >= 7 ? `${number}@s.whatsapp.net` : inputJid;
}

async function sendJid(sock, msg, jid, name = null) {
  const chat = msg.key.remoteJid;
  const text = name ? `*📢 CHANNEL*\n${name}\n\n*JID*\n\`${jid}\`` : `*JID*\n\`${jid}\``;
  if (giftedBtns?.sendInteractiveMessage) {
    try {
      return await giftedBtns.sendInteractiveMessage(
        sock,
        chat,
        {
          text,
          interactiveButtons: [
            {
              name: 'cta_copy',
              buttonParamsJson: JSON.stringify({
                display_text: '📋 Copy JID',
                copy_code: jid,
              }),
            },
          ],
        },
        {
          quoted: msg,
        },
      );
    } catch (_) {}
  }
  return sock.sendMessage(
    chat,
    {
      text,
    },
    {
      quoted: msg,
    },
  );
}

// Helpers for .gun

function getContextInfo(message) {
  const messageTypes = [
    'extendedTextMessage',
    'imageMessage',
    'videoMessage',
    'documentMessage',
    'audioMessage',
    'stickerMessage',
    'buttonsResponseMessage',
    'listResponseMessage',
  ];
  for (const type of messageTypes) {
    const contextInfo = message?.[type]?.contextInfo;
    if (contextInfo) return contextInfo;
  }
  return null;
}

async function loadQuotedMessage(sock, chatId, messageId) {
  try {
    const chatMessages = sock?.botStore?.messages?.get(chatId);
    const stored = chatMessages instanceof Map ? chatMessages.get(messageId) : null;
    if (stored) return stored;
    if (typeof sock?.botStore?.loadMessage === 'function') {
      return await sock.botStore.loadMessage(chatId, messageId);
    }
  } catch (_) {}
  return null;
}

function getUsername(source) {
  if (!source || typeof source !== 'object') return null;
  for (const field of ['username', 'userName', 'participantUsername', 'remoteJidUsername']) {
    const username = cleanUsername(source[field]);
    if (username) return username;
  }
  return null;
}

function findUsernameInMetadata(sock, groupMetadata, targetJids) {
  if (!targetJids.length) return null;
  const targetIds = new Set(targetJids.flatMap(buildComparableIds));
  const matches = (values) =>
    values
      .filter(Boolean)
      .some((value) => buildComparableIds(value).some((id) => targetIds.has(id)));
  for (const participant of groupMetadata?.participants || []) {
    if (!participant || typeof participant !== 'object') continue;
    if (
      matches([
        participant.id,
        participant.lid,
        participant.userJid,
        participant.phoneNumber,
        participant.pn,
      ])
    ) {
      const username = getUsername(participant);
      if (username) return username;
    }
  }
  for (const source of [sock?.contacts, sock?.botContacts, sock?.botStore?.contacts]) {
    for (const [key, contact] of entries(source)) {
      if (!contact || typeof contact !== 'object') continue;
      if (
        matches([key, contact.id, contact.lid, contact.userJid, contact.phoneNumber, contact.pn])
      ) {
        const username = getUsername(contact);
        if (username) return username;
      }
    }
  }
  return null;
}

function findUsernameInStoredMessages(sock, targetJids) {
  if (!targetJids.length) return null;
  const targetIds = new Set(targetJids.flatMap(buildComparableIds));
  const chats = sock?.botStore?.messages;
  if (!(chats instanceof Map)) return null;
  for (const chatMessages of chats.values()) {
    if (!(chatMessages instanceof Map)) continue;
    for (const message of chatMessages.values()) {
      const key = message?.key || {};
      if (key.fromMe === true) continue;
      const ids = [
        key.participant,
        key.participantAlt,
        key.participantPn,
        key.remoteJid,
        key.remoteJidAlt,
        key.remotePn,
      ];
      const matches = ids
        .filter(Boolean)
        .some((value) => buildComparableIds(value).some((id) => targetIds.has(id)));
      if (matches) {
        const username = getUsername(key);
        if (username) return username;
      }
    }
  }
  return null;
}

function entries(source) {
  if (source instanceof Map) return [...source.entries()];
  if (Array.isArray(source)) return source.map((item, index) => [String(index), item]);
  if (source && typeof source === 'object') return Object.entries(source);
  return [];
}

function cleanUsername(value) {
  const username = String(value || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[\r\n\s]+/g, '');
  return username || null;
}

async function sendUsername(sock, from, msg, username) {
  return await sock.sendMessage(
    from,
    {
      text: `wa.me/@${username}`,
    },
    {
      quoted: msg,
    },
  );
}

// Helpers for .gs

// fluent-ffmpeg path is set lazily by getFfmpeg() on first media use.

const PURPLE_COLOR = '#9C27B0';

const STATUS_BACKGROUND_COLORS = Object.freeze({
  purple: PURPLE_COLOR,
  blue: '#2196F3',
  navy: '#3F51B5',
  cyan: '#00BCD4',
  teal: '#009688',
  green: '#4CAF50',
  lime: '#8BC34A',
  yellow: '#FFC107',
  orange: '#FF9800',
  red: '#F44336',
  pink: '#E91E63',
  black: '#000000',
  white: '#FFFFFF',
});

const GROUP_SELECTION_TITLE = 'SWGC Group Selection';

const GROUPSTATUS_USAGE =
  'Usage:\n' +
  '• In a group: .swgc <caption> (or reply to media)\n' +
  '• Choose a background: .swgc --bg blue <caption>\n' +
  'Example: .swgc --bg teal Hello everyone!\n' +
  '🔗 URLs in text statuses include a link preview when WhatsApp provides metadata.';

const pendingGroupSelections = new Map();

const pendingMediaPreparations = new Map();

function selectionKey(chatJid, senderJid) {
  return `${String(chatJid || '')}|${String(senderJid || '')}`;
}

async function handleGroupSelectionReply(sock, msg, number, extra = {}) {
  const from = extra.from || msg.key?.remoteJid;
  const sender = extra.sender || msg.key?.participant || msg.key?.remoteJid;
  const authorized = extra.isOwner || extra.isSudo || extra.isMod || msg.key?.fromMe;
  if (!authorized) {
    return sendReply(
      sock,
      from,
      msg,
      '🔒 This command is restricted to bot owners and sudo users.',
    );
  }
  const key = selectionKey(from, sender);
  const selection = pendingGroupSelections.get(key);
  if (selection && Date.now() - (selection.createdAt || 0) > 60 * 60 * 1000) {
    pendingGroupSelections.delete(key);
    return sendReply(sock, from, msg, '❌ That SWGC group selection expired. Run .swgc again to get a fresh list.');
  }
  if (!selection) {
    return sendReply(
      sock,
      from,
      msg,
      '❌ No pending SWGC group selection was found. Run .swgc again to get a fresh list.',
    );
  }
  const contextInfo = extractContextInfo(msg);
  if (!contextInfo?.stanzaId || contextInfo.stanzaId !== selection.promptId) {
    return sendReply(
      sock,
      from,
      msg,
      '❌ Reply directly to the SWGC numbered group list to choose a group.',
    );
  }
  const rawSelection = String(number || '').trim();
  const numberTokens = rawSelection.split(/[\s,]+/).filter(Boolean);
  const indexes = numberTokens.map((token) => (/^\d+$/.test(token) ? Number(token) - 1 : NaN));
  const uniqueIndexes = [...new Set(indexes)];
  if (
    !numberTokens.length ||
    uniqueIndexes.some(
      (index) => !Number.isInteger(index) || index < 0 || index >= selection.groups.length,
    )
  ) {
    return sendReply(
      sock,
      from,
      msg,
      `❌ Choose one or more group numbers between 1 and ${selection.groups.length}, separated by commas or spaces.`,
    );
  }
  if (selection.processing) {
    return sendReply(
      sock,
      from,
      msg,
      '⏳ This SWGC selection is already being posted. Please wait.',
    );
  }
  selection.processing = true;
  const targetGroups = uniqueIndexes.map((index) => selection.groups[index].id);
  try {
    const result = await sendStatus(
      sock,
      selection.sourceMsg,
      msg,
      from,
      targetGroups,
      selection.caption,
      {
        quotedMessage: selection.quotedMessage,
        contextInfo: selection.sourceContextInfo,
        backgroundColor: selection.backgroundColor,
      },
    );
    selection.processing = false;
    if (result !== true && !result?.postedTo?.length) return result;
    const failedIds = result === true ? [] : result.failed || [];
    // Success is shown by the ✅ reaction only; reply with text just if some groups failed.
    if (failedIds.length) {
      return sendReply(sock, from, msg, `❌ Failed: ${failedIds.join(', ')}.`);
    }
    return true;
  } catch (error) {
    selection.processing = false;
    console.error('[groupstatus] selected-group post error:', error);
    return sendReply(
      sock,
      from,
      msg,
      `❌ Group status failed: ${error.message || error}\nYour group selection is still available; reply with the number(s) again to retry.`,
    );
  }
}

async function sendStatus(
  sock,
  sourceMsg,
  reactionMsg,
  replyChat,
  targetGroup,
  caption,
  sourceContext = null,
) {
  if (typeof sock.sendGroupStatus !== 'function') {
    throw new Error(
      'sock.sendGroupStatus is unavailable. Install the fixed junexbaileys package and restart the bot.',
    );
  }
  const targetGroups = (Array.isArray(targetGroup) ? targetGroup : [targetGroup])
    .map((group) => (typeof group === 'string' ? group : group?.id))
    .filter(Boolean);
  if (!targetGroups.length || targetGroups.some((group) => !/^[^\s@]+@g\.us$/.test(group))) {
    throw new Error('Could not determine a valid target group JID.');
  }
  const contextInfo = sourceContext?.contextInfo || extractContextInfo(sourceMsg);
  const quoted = sourceContext?.quotedMessage || contextInfo?.quotedMessage;
  const quotedMessage = quoted ? groupstatusUnwrapMessage(quoted) : null;
  const backgroundColor = sourceContext?.backgroundColor || PURPLE_COLOR;
  const payload = await makeStatusPayload(quotedMessage, caption, {
    sock,
    msg: sourceMsg,
    quoted,
    contextInfo,
    backgroundColor,
  });
  if (!payload) {
    return sendReply(
      sock,
      replyChat,
      reactionMsg,
      '❌ Add a caption or reply to supported text, image, video, audio, sticker, or document content.',
    );
  }
  const payloadWithPreview = await addLinkPreview(payload);
  const coloredPayload = payloadWithPreview.text
    ? {
        ...payloadWithPreview,
        backgroundColor,
      }
    : payloadWithPreview;
  const postedTo = [];
  const failures = [];
  for (const groupId of targetGroups) {
    try {
      // Prepare/download/convert the media once, then reuse its bytes for every
      // selected group so a multi-group post does not lose the media payload.
      await sock.sendGroupStatus(
        groupId,
        {
          ...coloredPayload,
        },
        {
          backgroundColor,
        },
      );
      postedTo.push(groupId);
    } catch (error) {
      failures.push({
        groupId,
        error,
      });
    }
  }
  if (!postedTo.length) {
    throw failures[0]?.error || new Error('Could not post the group status.');
  }
  // The only reaction this command sends: success, once the status is posted.
  await react(sock, reactionMsg, '✅');
  if (Array.isArray(targetGroup)) {
    return {
      postedTo,
      failed: failures.map(({ groupId }) => groupId),
    };
  }
  return true;
}

// sendGroupStatus uses the message-content generator without Baileys' socket
// URL callback, so fetch metadata explicitly and attach it before posting.
async function addLinkPreview(payload) {
  if (typeof payload?.text !== 'string') return payload;
  const url = extractUrlFromText(payload.text);
  if (!url) return payload;
  try {
    const linkPreview = await getUrlInfo(url, {
      thumbnailWidth: 192,
      fetchOpts: {
        timeout: 5000,
      },
    });
    return linkPreview
      ? {
          ...payload,
          linkPreview,
        }
      : payload;
  } catch (error) {
    console.warn('[groupstatus] link preview generation failed:', error.message || error);
    return payload;
  }
}

async function makeStatusPayload(quotedMessage, caption = '', context = {}) {
  if (!quotedMessage) {
    return caption
      ? {
          text: caption,
          backgroundColor: context.backgroundColor || PURPLE_COLOR,
        }
      : null;
  }
  const message = groupstatusUnwrapMessage(quotedMessage);
  if (!message)
    return caption
      ? {
          text: caption,
          backgroundColor: context.backgroundColor || PURPLE_COLOR,
        }
      : null;
  const text = message.conversation || message.extendedTextMessage?.text || '';
  if (message.imageMessage) {
    return {
      image: await getOrPrepareMedia(context, message.imageMessage, 'image', () =>
        groupstatusDownloadMedia(message.imageMessage, 'image'),
      ),
      caption: mergeCaptions(message.imageMessage.caption || text, caption),
    };
  }
  if (message.videoMessage) {
    return {
      video: await getOrPrepareMedia(context, message.videoMessage, 'video', () =>
        groupstatusDownloadMedia(message.videoMessage, 'video'),
      ),
      caption: mergeCaptions(message.videoMessage.caption || text, caption),
      gifPlayback: !!message.videoMessage.gifPlayback,
    };
  }
  if (message.stickerMessage) {
    // WhatsApp often omits isAnimated on animated stickers (e.g. from packs).
    // Animated → MP4; static → PNG. If the PNG path fails, retry as animated.
    const animatedPayload = async () => ({
      video: await getOrPrepareMedia(context, message.stickerMessage, 'sticker-video', async () =>
        convertStickerToMp4(await downloadQuotedSticker(context)),
      ),
      mimetype: 'video/mp4',
      gifPlayback: true,
      caption: caption || '',
    });
    if (message.stickerMessage.isAnimated === true) {
      return animatedPayload();
    }
    try {
      return {
        image: await getOrPrepareMedia(context, message.stickerMessage, 'sticker-image', async () =>
          convertStickerToPng(await downloadQuotedSticker(context)),
        ),
        mimetype: 'image/png',
        caption: caption || '',
      };
    } catch (error) {
      console.warn(
        '[groupstatus] static sticker conversion failed, trying animated:',
        error.message || error,
      );
      return animatedPayload();
    }
  }
  if (message.audioMessage) {
    const voiceNote = await getOrPrepareMedia(
      context,
      message.audioMessage,
      'audio-voice-note',
      async () => {
        const buffer = await groupstatusDownloadMedia(message.audioMessage, 'audio');
        try {
          return await toVN(buffer);
        } catch {
          return buffer;
        }
      },
    );
    return {
      audio: voiceNote,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true,
    };
  }
  if (message.documentMessage) {
    return {
      document: await getOrPrepareMedia(context, message.documentMessage, 'document', () =>
        groupstatusDownloadMedia(message.documentMessage, 'document'),
      ),
      mimetype: message.documentMessage.mimetype || 'application/octet-stream',
      fileName: message.documentMessage.fileName || 'file',
      caption: mergeCaptions(message.documentMessage.caption || text, caption),
    };
  }
  if (text)
    return {
      text: caption || text,
      backgroundColor: context.backgroundColor || PURPLE_COLOR,
    };
  return caption
    ? {
        text: caption,
        backgroundColor: context.backgroundColor || PURPLE_COLOR,
      }
    : null;
}

function parseStatusOptions(rawCaption = '') {
  let caption = String(rawCaption || '').trim();
  let backgroundColor = PURPLE_COLOR;
  const match = caption.match(/(?:^|\s)--(?:bg|color)(?:=|\s+)(\S+)/i);
  if (!match)
    return {
      caption,
      backgroundColor,
    };
  const requestedColor = match[1].toLowerCase();
  backgroundColor = STATUS_BACKGROUND_COLORS[requestedColor] || normalizeHexColor(match[1]);
  if (!backgroundColor) {
    throw new Error(
      `Unsupported background color "${match[1]}". Use a named color or a hex color such as #33AAFF.`,
    );
  }
  caption =
    `${caption.slice(0, match.index)} ${caption.slice(match.index + match[0].length)}`.trim();
  return {
    caption,
    backgroundColor,
  };
}

function normalizeHexColor(value) {
  const color = String(value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${color
      .slice(1)
      .split('')
      .map((character) => character + character)
      .join('')}`.toUpperCase();
  }
  return null;
}

function groupStatusMediaCacheKey(context, mediaMessage, mediaType) {
  const contextInfo = context?.contextInfo;
  const chatId = context?.msg?.key?.remoteJid;
  const messageId = contextInfo?.stanzaId;
  if (!chatId || !messageId) return null;
  const fileHash = mediaMessage?.fileSha256
    ? Buffer.isBuffer(mediaMessage.fileSha256) || mediaMessage.fileSha256 instanceof Uint8Array
      ? Buffer.from(mediaMessage.fileSha256).toString('base64')
      : String(mediaMessage.fileSha256)
    : '';
  const identity = [
    chatId,
    messageId,
    contextInfo?.participant || '',
    mediaType,
    fileHash,
    String(mediaMessage?.fileLength || ''),
  ].join('\u0000');
  return crypto.createHash('sha256').update(identity).digest('hex');
}

async function getOrPrepareMedia(context, mediaMessage, mediaType, prepare) {
  const cacheKey = groupStatusMediaCacheKey(context, mediaMessage, mediaType);
  if (!cacheKey) return prepare();
  try {
    const cached = database.getGroupStatusMediaCache(cacheKey);
    if (cached?.length) return cached;
  } catch (error) {
    console.warn(`[groupstatus] media cache read failed: ${error.message || error}`);
  }
  const inFlight = pendingMediaPreparations.get(cacheKey);
  if (inFlight) return inFlight;
  const preparation = (async () => {
    const buffer = await prepare();
    if (Buffer.isBuffer(buffer) && buffer.length) {
      try {
        database.saveGroupStatusMediaCache(cacheKey, mediaType, buffer);
      } catch (error) {
        console.warn(`[groupstatus] media cache write failed: ${error.message || error}`);
      }
    }
    return buffer;
  })();
  const cachePreparation =
    pendingMediaPreparations.size < memoryEnvInt('JUNE_MEDIA_PREPARATIONS_MAX', 20, { min: 1, max: 200 });
  if (cachePreparation) pendingMediaPreparations.set(cacheKey, preparation);
  try {
    return await preparation;
  } finally {
    if (pendingMediaPreparations.get(cacheKey) === preparation) {
      pendingMediaPreparations.delete(cacheKey);
    }
  }
}

async function downloadQuotedSticker({ sock, msg, quoted, contextInfo }) {
  if (!quoted || !contextInfo?.stanzaId) {
    throw new Error('Could not find the quoted sticker message to download');
  }
  const targetMessage = {
    key: {
      remoteJid: msg.key.remoteJid,
      fromMe: false,
      id: contextInfo.stanzaId,
      participant: contextInfo.participant,
    },
    message: quoted,
  };
  const buffer = await downloadMediaMessage(
    targetMessage,
    'buffer',
    {},
    {
      logger: undefined,
      reuploadRequest: sock.updateMediaMessage,
    },
  );
  if (!buffer || buffer.length === 0) throw new Error('Sticker download returned empty media');
  return buffer;
}

async function convertStickerToPng(buffer) {
  try {
    const png = await webp2png(buffer);
    if (
      !Buffer.isBuffer(png) ||
      png.length < 8 ||
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    ) {
      throw new Error('Converter did not return a valid PNG');
    }
    return png;
  } catch (error) {
    throw new Error(`Sticker to image conversion failed: ${error.message || error}`);
  }
}

async function convertStickerToMp4(buffer) {
  try {
    const mp4 = await webp2mp4(buffer);
    if (!Buffer.isBuffer(mp4) || mp4.length === 0) {
      throw new Error('Converter returned an empty MP4');
    }
    return mp4;
  } catch (error) {
    throw new Error(`Animated sticker to video conversion failed: ${error.message || error}`);
  }
}

function mergeCaptions(mediaCaption, commandCaption) {
  const original = String(mediaCaption || '').trim();
  const added = String(commandCaption || '').trim();
  if (!original) return added;
  // One clean caption: an added caption already inside the original
  // (or the other way round) must not be appended a second time.
  if (!added || original.toLowerCase().includes(added.toLowerCase())) return original;
  if (added.toLowerCase().includes(original.toLowerCase())) return added;
  return `${original}\n${added}`;
}

const MESSAGE_CONTENT_KEYS = [
  'conversation',
  'extendedTextMessage',
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'documentMessage',
  'stickerMessage',
  'contactMessage',
  'contactsArrayMessage',
  'locationMessage',
  'liveLocationMessage',
  'buttonsMessage',
  'buttonsResponseMessage',
  'listMessage',
  'templateMessage',
  'interactiveMessage',
  'pollCreationMessage',
  'pollCreationMessageV2',
  'pollCreationMessageV3',
  'reactionMessage',
];

const MESSAGE_WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'editedMessage',
];

function groupstatusUnwrapMessage(message) {
  let current = message;
  for (let depth = 0; current && depth < 6; depth++) {
    const wrapperKey = MESSAGE_WRAPPER_KEYS.find((key) => current[key]?.message);
    if (!wrapperKey) break;
    current = current[wrapperKey].message;
  }
  return current || null;
}

function extractContextInfo(msg) {
  const message = groupstatusUnwrapMessage(msg?.message);
  if (!message) return null;
  for (const key of MESSAGE_CONTENT_KEYS) {
    const contextInfo = message[key]?.contextInfo;
    if (contextInfo) return contextInfo;
  }
  return null;
}

async function groupstatusDownloadMedia(mediaMessage, type) {
  const stream = await downloadContentFromMessage(mediaMessage, type);
  const buffer = await streamToBuffer(stream);
  if (!buffer.length) throw new Error(`Downloaded ${type} media is empty`);
  return buffer;
}

function toVN(buffer) {
  return new Promise((resolve, reject) => {
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks = [];
    output.on('data', (chunk) => chunks.push(chunk));
    getFfmpeg()(input)
      .noVideo()
      .audioCodec('libopus')
      .audioChannels(1)
      .audioFrequency(48000)
      .audioBitrate('64k')
      .format('ogg')
      .on('error', reject)
      .on('end', () => {
        const result = Buffer.concat(chunks);
        if (!result.length) return reject(new Error('Voice note conversion produced no data'));
        resolve(result);
      })
      .pipe(output, {
        end: true,
      });
    input.on('error', () => {});
    input.end(buffer);
  });
}

async function sendReply(sock, from, msg, text) {
  return sock.sendMessage(
    from,
    {
      text,
    },
    {
      quoted: msg,
    },
  );
}

async function react(sock, msg, emoji) {
  try {
    await sock.sendMessage(msg.key.remoteJid, {
      react: {
        text: emoji,
        key: msg.key,
      },
    });
  } catch (error) {
    console.warn('[groupstatus] reaction failed:', error.message || error);
  }
}

// Helpers for .jg

function parseInviteCode(input = '') {
  const value = String(input).trim();
  const link = value.match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/([A-Za-z0-9_-]+)\/?$/i);
  if (link) return link[1];
  return /^[A-Za-z0-9_-]{10,64}$/.test(value) ? value : null;
}

async function safeReact(react, emoji) {
  if (typeof react !== 'function') return;
  try {
    await react(emoji);
  } catch (_) {
    // Reactions are optional and must not interrupt joining or reporting.
  }
}

// Helpers for .nl

let newsletterGiftedBtns;

try {
  newsletterGiftedBtns = require('../../utils/juneButtons');
} catch (_) {
  newsletterGiftedBtns = null;
}

const newsletterNewsletterIdRe = /^120363\d{9,}$/;

// invite codes are base64url-ish: they can contain - and _
const INVITE_CODE_RE = /^[A-Za-z0-9_-]{15,40}$/;

function newsletterNormalizeNewsletterJid(value) {
  const jid = String(value || '').trim();
  if (!jid) return jid;
  return jid.endsWith('@newsletter') ? jid : `${jid}@newsletter`;
}

function getChannelInviteCode(link) {
  try {
    if (!link) return null;
    let cleanLink = String(link).trim().split('?')[0].split('#')[0];
    if (!cleanLink) return null;
    const slashMatch = cleanLink.match(/channel\/([A-Za-z0-9_-]+)/i);
    if (slashMatch) return slashMatch[1];
    // last path segment of a pasted URL without the channel/ prefix
    if (/^https?:\/\//i.test(cleanLink)) {
      const parts = cleanLink.replace(/\/+$/, '').split('/');
      const last = parts[parts.length - 1];
      if (last && INVITE_CODE_RE.test(last)) return last;
    }
    if (INVITE_CODE_RE.test(cleanLink)) return cleanLink;
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * Turn whatever the user sent into { type, key } for sock.newsletterMetadata().
 */
function resolveTarget(msg, args) {
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo;
  const raw = (args || []).join(' ').trim();
  if (raw) {
    const invite = getChannelInviteCode(raw);
    const asJid = raw.match(/(\d{15,20})@newsletter/);
    if (asJid)
      return {
        type: 'jid',
        key: newsletterNormalizeNewsletterJid(asJid[1]),
      };
    if (newsletterNewsletterIdRe.test(raw))
      return {
        type: 'jid',
        key: newsletterNormalizeNewsletterJid(raw),
      };
    if (invite && !newsletterNewsletterIdRe.test(invite))
      return {
        type: 'invite',
        key: invite,
      };
  }
  // replying to a channel post: the quoted context carries the channel JID
  const quotedChannel = String(ctx?.remoteJid || '').endsWith('@newsletter') ? ctx.remoteJid : null;
  if (quotedChannel)
    return {
      type: 'jid',
      key: newsletterNormalizeNewsletterJid(quotedChannel),
    };
  // the command posted inside a channel
  const chat = String(msg.key?.remoteJid || '');
  if (chat.endsWith('@newsletter'))
    return {
      type: 'jid',
      key: newsletterNormalizeNewsletterJid(chat.split('@')[0]),
    };
  return null;
}

function formatCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count <= 0) return null;
  const pretty = count.toLocaleString('en-US');
  if (count < 1000) return pretty;
  const short =
    count >= 1_000_000 ? `${(count / 1_000_000).toFixed(1)}M` : `${(count / 1000).toFixed(1)}K`;
  return `${pretty} (${short})`;
}

function formatDate(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  return new Date(value * 1000).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildCard(meta, prefix) {
  const botName = database.getBotSetting('botName') || 'JUNE ULTRA';
  const id = meta?.id ? newsletterNormalizeNewsletterJid(meta.id) : null;
  const numericId = id ? id.split('@')[0] : 'N/A';
  const lines = ['┏━━『 📢 CHANNEL INFO 』━━'];
  if (meta?.name) lines.push(`➥ Name       ➜ ${meta.name}`);
  lines.push(`➥ ID         ➜ ${numericId}`);
  if (id) lines.push(`➥ JID        ➜ ${id}`);
  const followers = formatCount(meta?.subscribers ?? meta?.subscriberCount);
  if (followers) lines.push(`➥ Followers  ➜ ${followers}`);
  const verification = meta?.verification
    ? meta.verification === 'VERIFIED'
      ? '✅ Verified'
      : '☑️ Not verified'
    : null;
  if (verification)
    lines.push(`➥ Verified   ➜ ${verification}${meta?.state ? ` · ${meta.state}` : ''}`);
  const created = formatDate(meta?.creation_time ?? meta?.creationTime);
  if (created) lines.push(`➥ Created    ➜ ${created}`);
  if (meta?.invite) {
    lines.push(`➥ Invite     ➜ ${meta.invite}`);
    lines.push(`➥ Link       ➜ https://whatsapp.com/channel/${meta.invite}`);
  }
  const description = String(meta?.description || '').trim();
  if (description) {
    const trimmed = description.length > 300 ? `${description.slice(0, 300)}…` : description;
    lines.push(`➥ About      ➜ ${trimmed.split('\n').join('\n                 ')}`);
  }
  // A response that carries nothing but the id means the library never decoded
  // WhatsApp's binary metadata payload (anything older than junexbaileys 1.1.8).
  if (!meta?.name && !followers && !description && !meta?.invite) {
    lines.push('➥ Note       ➜ WhatsApp answered with the id only — no name/followers');
    lines.push('             ➜ Update @whiskeysockets/baileys to junexbaileys 1.1.8+');
  }
  lines.push(`➥ Tip        ➜ ${prefix}cinfo <link|id>`);
  lines.push(`➥ Powered By ➜ ${botName}`, '┗━━━━━━━━━━━━━━━━');
  return lines.join('\n');
}

function buildButtons(meta) {
  const buttons = [];
  const id = meta?.id ? newsletterNormalizeNewsletterJid(meta.id) : null;
  if (meta?.invite) {
    buttons.push({
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: '📢 Open channel',
        url: `https://whatsapp.com/channel/${meta.invite}`,
      }),
    });
  }
  if (id) {
    buttons.push({
      name: 'cta_copy',
      buttonParamsJson: JSON.stringify({
        display_text: '📋 Copy JID',
        copy_code: id,
      }),
    });
  }
  return buttons;
}

function pictureUrl(meta) {
  const directPath = meta?.picture?.url || meta?.picture?.directPath || null;
  if (!directPath) return null;
  return /^https?:\/\//i.test(directPath) ? directPath : `https://pps.whatsapp.net${directPath}`;
}

async function sendCard(sock, chatId, msg, meta, text) {
  const image = pictureUrl(meta);
  const buttons = buildButtons(meta);
  if (newsletterGiftedBtns?.sendInteractiveMessage && buttons.length) {
    try {
      const payload = {
        text,
        footer: '> Channel Info',
        interactiveButtons: buttons,
      };
      if (image) {
        payload.image = {
          url: image,
        };
        delete payload.text;
        payload.caption = text;
      }
      return await newsletterGiftedBtns.sendInteractiveMessage(sock, chatId, payload, {
        quoted: msg,
      });
    } catch (_) {
      // fall through
    }
  }
  if (image) {
    try {
      return await sock.sendMessage(
        chatId,
        {
          image: {
            url: image,
          },
          caption: text,
        },
        {
          quoted: msg,
        },
      );
    } catch (_) {
      // expired picture url: text only
    }
  }
  return sock.sendMessage(
    chatId,
    {
      text,
    },
    {
      quoted: msg,
    },
  );
}

/**
 * Metadata lookup. Goes through utils/newsletterMetadata so the binary payload
 * WhatsApp often answers with is decoded here, not by the installed library.
 */
async function fetchMetadata(sock, target) {
  let lastError = null;
  try {
    const meta = await fetchNewsletterMetadata(sock, target.type, target.key);
    if (meta?.id) return meta;
  } catch (error) {
    lastError = error;
  }
  // a channel id we already know sometimes works when the invite code does not
  if (target.type === 'invite') {
    try {
      const meta = await fetchNewsletterMetadata(
        sock,
        'jid',
        newsletterNormalizeNewsletterJid(target.key),
      );
      if (meta?.id) return meta;
    } catch (_) {}
  }
  throw lastError || new Error('Newsletter not found');
}

// Helpers for .pe

const HELP =
  `📡 *Pinger — keep-alive & uptime watch*\n\n` +
  `• \`.pinger <url>\` — add a site (pinged immediately, then every ${Math.round(pinger.intervalMs() / 60000)} min)\n` +
  `• \`.pinger list\` — show scheduled sites and their status\n` +
  `• \`.pinger stop <url>\` — stop pinging a site\n` +
  `• \`.pinger stop all\` — stop all pinging\n\n` +
  `You get a DM when a site goes down 🔴 or recovers 🟢. Max ${pinger.MAX_TARGETS} sites.`;

function pingerStatusLine(url, s) {
  if (!s) return `⚪ ${url}\n   not checked yet`;
  const mark = s.status === 'up' ? '🟢' : '🔴';
  const detail =
    s.status === 'up'
      ? `HTTP ${s.httpStatus} · ${s.latencyMs} ms`
      : `${s.error || (s.httpStatus ? `HTTP ${s.httpStatus}` : 'no response')}`;
  return `${mark} ${url}\n   ${detail} · checked ${new Date(s.checkedAt).toLocaleTimeString()}`;
}

// Helpers for .post

const FOOTER = '> post  ALICIAH | CASPER TECH';

const MAX_MEDIA_BYTES = 32 * 1024 * 1024;

const postMediaTypes = Object.freeze({
  imageMessage: {
    type: 'image',
    field: 'image',
  },
  stickerMessage: {
    type: 'sticker',
    field: 'sticker',
  },
  videoMessage: {
    type: 'video',
    field: 'video',
  },
});

const postViewOnceWrappers = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];

function getQuotedMedia(msg) {
  const context = msg?.message?.extendedTextMessage?.contextInfo;
  let current = context?.quotedMessage;
  if (!current) return null;
  for (let depth = 0; current && depth < 8; depth++) {
    if (postViewOnceWrappers.some((key) => current[key]))
      return {
        blockedViewOnce: true,
      };
    for (const [messageKey, mediaInfo] of Object.entries(postMediaTypes)) {
      const media = current[messageKey];
      if (media) {
        if (media.viewOnce === true)
          return {
            blockedViewOnce: true,
          };
        return {
          media,
          ...mediaInfo,
        };
      }
    }
    if (current.ephemeralMessage?.message) {
      current = current.ephemeralMessage.message;
      continue;
    }
    if (current.documentWithCaptionMessage?.message) {
      current = current.documentWithCaptionMessage.message;
      continue;
    }
    break;
  }
  return null;
}

async function downloadBuffer(media, type) {
  const stream = await downloadContentFromMessage(media, type);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_MEDIA_BYTES) {
      stream.destroy?.();
      throw new Error('Quoted media exceeds the 32 MB forwarding limit.');
    }
    chunks.push(chunk);
  }
  if (!size) throw new Error('Quoted media download returned no data.');
  return Buffer.concat(chunks, size);
}

async function resolveGroup(sock, ref) {
  if (typeof sock.groupFetchAllParticipating !== 'function') {
    return {
      error: 'Group lookup is unavailable in this bot connection.',
    };
  }
  const participating = await sock.groupFetchAllParticipating();
  const groups = Object.entries(participating || {}).map(([jid, group]) => ({
    ...group,
    id: group?.id || jid,
  }));
  const isMember = (jid) =>
    Object.prototype.hasOwnProperty.call(participating || {}, jid) ||
    groups.some((group) => group.id === jid);
  if (/^\d+@g\.us$/.test(ref)) {
    if (!isMember(ref))
      return {
        error: `The bot is not a member of ${ref}.`,
      };
    const group = groups.find((item) => item.id === ref);
    return {
      jid: ref,
      subject: group?.subject || ref,
    };
  }
  const linkMatch = ref.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/i);
  if (linkMatch) {
    if (typeof sock.groupGetInviteInfo !== 'function') {
      return {
        error: 'Invite-link lookup is unavailable in this bot connection.',
      };
    }
    try {
      const info = await sock.groupGetInviteInfo(linkMatch[1]);
      if (!info?.id)
        return {
          error: 'That invite link did not resolve to a group.',
        };
      if (!isMember(info.id)) {
        return {
          error: `The bot is not a member of "${info.subject || info.id}".`,
        };
      }
      return {
        jid: info.id,
        subject: info.subject || info.id,
      };
    } catch {
      return {
        error: 'That invite link did not resolve to a group.',
      };
    }
  }
  const query = ref.toLowerCase();
  const matches = groups.filter((group) => (group.subject || '').toLowerCase().includes(query));
  if (!matches.length) {
    return {
      error: `No group found matching "${ref}". Use .mygroups to see the groups the bot is in.`,
    };
  }
  if (matches.length > 1) {
    const list = matches
      .slice(0, 10)
      .map((group) => `• ${group.subject || group.id} (${group.id})`)
      .join('\n');
    return {
      error: `Several groups match "${ref}":\n${list}\n\nBe more specific, or use the group JID / invite link.`,
    };
  }
  return {
    jid: matches[0].id,
    subject: matches[0].subject || matches[0].id,
  };
}

// Helpers for .priv

const privacyLABELS = {
  last: '🕐 Last seen',
  online: '🟢 Online',
  profile: '🖼️ Profile photo',
  status: '📸 Status',
  readreceipts: '✅ Read receipts',
  groupadd: '👥 Add to groups',
  call: '📞 Calls',
  messages: '💬 Messages',
};

const CHOICES = {
  last: ['all', 'contacts', 'contact_blacklist', 'none'],
  online: ['all', 'match_last_seen'],
  profile: ['all', 'contacts', 'contact_blacklist', 'none'],
  status: ['all', 'contacts', 'contact_blacklist', 'none'],
  readreceipts: ['all', 'none'],
  groupadd: ['all', 'contacts', 'contact_blacklist'],
  call: ['all', 'known'],
  messages: ['all', 'contacts'],
};

const FALLBACK_HINT = 'Update to junexbaileys 1.4.x — `updatePrivacySettings` is required.';

const card = (title, body) => `┏━━『 ${title} 』━━\n\n${body}\n\n┗━━━━━━━━━━━━━━━━`;

// Helpers for .rr

const readreceiptsKEY = 'readReceipts';

function loadConfig() {
  return {
    readReceipts: database.getBotSetting(readreceiptsKEY) || 'off',
  };
}

function saveConfig(cfg) {
  database.setBotSetting(readreceiptsKEY, cfg.readReceipts || 'off');
}

// Map stored value → Baileys privacy value
const PRIVACY_MAP = {
  off: 'all',
  // receipts OFF  → everyone sees blue ticks
  on: 'none',
  // receipts ON   → grey ticks (hidden)
  contacts: 'contacts',
};

const STATUS_LABEL = {
  off: '🔵 OFF (default) — Everyone sees blue ticks',
  on: '⚪ ON — Grey ticks (receipts hidden from everyone)',
  contacts: '👥 CONTACTS — Only contacts see blue ticks',
};

// Helpers for .res

async function removesudoResolveToPhone(sock, jid, options = {}) {
  const phone = await resolvePhone(sock, jid, options);
  const digits = phone ? String(phone).replace(/\D/g, '') : '';
  return digits.length >= 7 ? digits : null;
}

// Helpers for .rb

const DATA_SCOPE = [
  'warnings',
  'moderators',
  'muted users',
  'KV store',
  'antidelete logs',
  'status-download history',
  'group stats',
  'group settings',
  'user profiles',
  'chat profiles',
  'LID map',
  'runtime telemetry',
  'bot settings',
  'sync queue',
];

// Helpers for .save

const MODE_KEY = 'saveStatusMode';

const SAVE_STATUS_MODES = new Set(['all', 'private', 'on', 'off']);

const inFlightTriggers = new Set();

const completedTriggers = new Map();

const TRIGGER_DEDUPE_MS = 10 * 60 * 1000;

const SAVE_TRIGGERS = [/\b(save|send|forward|please|kindly|share|copy|download)\b/i];

//  Reply box helper
const BAR = '━━━━━━━━━━━━━━━━━━━━';

function box(title, lines = []) {
  return [`╭${BAR}`, `┃ ◈ *${title}*`, `┣${BAR}`, ...lines.map((l) => `┃ ${l}`), `╰${BAR}`].join(
    '\n',
  );
}

function getPrefix() {
  return database.getBotSetting('prefix') || '.';
}

function isSaveTrigger(text) {
  if (!text || !text.trim()) return false;
  return SAVE_TRIGGERS.some((re) => re.test(text.trim()));
}

function getBotSelfJid(sock) {
  const raw = sock?.user?.id;
  if (!raw) return null;
  const user = raw.split(':')[0].split('@')[0];
  return `${user}@s.whatsapp.net`;
}

function isOwnerStatusActor(msg) {
  if (msg?.key?.fromMe) return true;
  let owners = [];
  try {
    owners = database.getOwners?.() || [];
  } catch (_) {}
  const ownerNumbers = new Set(
    (Array.isArray(owners) ? owners : [])
      .map((owner) => String(owner).replace(/\D/g, ''))
      .filter(Boolean),
  );
  if (!ownerNumbers.size) return false;
  const candidates = [
    msg?.key?.participant,
    msg?.key?.participantAlt,
    msg?.key?.participantPn,
    msg?.key?.senderPn,
  ];
  return candidates.some((candidate) => {
    const number = String(candidate || '')
      .split('@')[0]
      .split(':')[0]
      .replace(/\D/g, '');
    return number && ownerNumbers.has(number);
  });
}

async function downloadStatus(statusMsg) {
  const content = savestatusUnwrapMessage(statusMsg);
  const mediaMap = {
    imageMessage: 'image',
    videoMessage: 'video',
    audioMessage: 'audio',
    stickerMessage: 'sticker',
    documentMessage: 'document',
  };
  for (const [key, type] of Object.entries(mediaMap)) {
    if (!content[key]) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const stream = await downloadContentFromMessage(content[key], type);
        const buffer = await streamToBuffer(stream);
        if (!buffer.length) throw new Error('Empty status media download');
        return {
          buffer,
          type,
          mime: content[key].mimetype || '',
          caption: content[key].caption || '',
          ext:
            {
              image: '.jpg',
              video: '.mp4',
              audio: '.mp3',
              sticker: '.webp',
              document: '.bin',
            }[type] || '.bin',
        };
      } catch (_) {
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
  }
  const text = content.conversation || content.extendedTextMessage?.text || '';
  if (text)
    return {
      type: 'text',
      text,
    };
  return null;
}

async function sendSavedStatus(sock, chatId, media) {
  if (!media) {
    return sock
      .sendMessage(chatId, {
        text: box('SAVE STATUS', ['✘ Could not download status.', '• It may have expired.']),
      })
      .catch(() => {});
  }
  if (media.type === 'text') {
    await sock.sendMessage(chatId, {
      text: media.text,
    });
    return;
  }
  const caption = media.caption || undefined;
  if (media.type === 'image') {
    await sock.sendMessage(chatId, {
      image: media.buffer,
      caption,
    });
  } else if (media.type === 'video') {
    await sock.sendMessage(chatId, {
      video: media.buffer,
      caption,
      gifPlayback: false,
    });
  } else if (media.type === 'audio') {
    await sock.sendMessage(chatId, {
      audio: media.buffer,
      mimetype: media.mime || 'audio/mp4',
      ptt: false,
    });
  } else if (media.type === 'sticker') {
    await sock.sendMessage(chatId, {
      sticker: media.buffer,
    });
  } else {
    await sock.sendMessage(chatId, {
      document: media.buffer,
      mimetype: media.mime || 'application/octet-stream',
      fileName: `status${media.ext}`,
      caption,
    });
  }
}

async function forwardToSelf(sock, selfJid, media) {
  if (!selfJid || !media || (media.buffer && media.buffer.length === 0)) return false;
  try {
    await sendSavedStatus(sock, selfJid, media);
    return true;
  } catch (_) {}
  return false;
}

function getSaveStatusMode() {
  const stored = String(database.getBotSetting(MODE_KEY) || 'on')
    .trim()
    .toLowerCase();
  return SAVE_STATUS_MODES.has(stored) ? stored : 'on';
}

function hasReplyPayload(content) {
  return !!content && Object.keys(content).some((key) => !['messageContextInfo'].includes(key));
}

function getStatusReplyInfo(msg) {
  const content = savestatusUnwrapMessage(msg?.message);
  const context = getMessageContextInfo(msg?.message);
  if (context?.remoteJid === 'status@broadcast')
    return {
      content,
      context,
    };
  // A native WhatsApp status reaction is a reactionMessage whose key points
  // to the status, not a normal contextInfo/quotedMessage reply.
  const reactionKey = content?.reactionMessage?.key;
  if (reactionKey?.remoteJid === 'status@broadcast' && reactionKey.id) {
    return {
      content,
      context: {
        remoteJid: reactionKey.remoteJid,
        stanzaId: reactionKey.id,
        participant: reactionKey.participant,
        remoteJidAlt: reactionKey.remoteJidAlt,
        quotedMessage: null,
      },
    };
  }
  return null;
}

function shouldAllowStatusReply(msg) {
  const mode = getSaveStatusMode();
  return (mode === 'all' || mode === 'private') && !!getStatusReplyInfo(msg);
}

async function handleStatusReply(sock, msg) {
  try {
    const remoteJid = msg.key?.remoteJid || '';
    const from =
      remoteJid === 'status@broadcast'
        ? msg.key?.participant || msg.key?.remoteJidAlt || ''
        : remoteJid.endsWith('@lid') && msg.key?.remoteJidAlt
          ? msg.key.remoteJidAlt
          : remoteJid;
    if (!from.endsWith('@s.whatsapp.net') && !from.endsWith('@lid')) return false;
    const statusReply = getStatusReplyInfo(msg);
    if (!statusReply) return false;
    const { content, context: ctx } = statusReply;
    const ownerActor = isOwnerStatusActor(msg);
    const mode = getSaveStatusMode();
    if (mode === 'off') return false;
    const text =
      content.reactionMessage?.text ||
      content.conversation ||
      content.extendedTextMessage?.text ||
      '';
    const isRequestReply = isSaveTrigger(text);
    const isOwnerVisualTrigger =
      ownerActor && (isStickerTrigger(content) || isSingleEmojiTrigger(text));
    if (mode === 'on' ? !isRequestReply && !isOwnerVisualTrigger : !hasReplyPayload(content))
      return false;
    let quotedMsg = ctx.quotedMessage;
    let storedOriginal = null;
    if (ctx.stanzaId) {
      const key = {
        remoteJid: ctx.remoteJid,
        remoteJidAlt: ctx.remoteJidAlt || msg.key?.remoteJidAlt,
        participant: ctx.participant,
        id: ctx.stanzaId,
      };
      storedOriginal = sock?.botStore?.getMessageForKey?.(key)?.message || null;
    }
    quotedMsg ||= storedOriginal;
    if (!quotedMsg) return false;
    // View-once status recovery is handled by the shared reveal flow after
    // this status-save hook returns false to the main message handler.
    if (savestatusIsViewOnceMessage(quotedMsg) || savestatusIsViewOnceMessage(storedOriginal))
      return false;
    const triggerId = msg.key?.id;
    const dedupeKey = triggerId ? `${from}\u0000${triggerId}` : null;
    const now = Date.now();
    for (const [key, completedAt] of completedTriggers) {
      if (now - completedAt >= TRIGGER_DEDUPE_MS) completedTriggers.delete(key);
    }
    if (dedupeKey && (inFlightTriggers.has(dedupeKey) || completedTriggers.has(dedupeKey)))
      return true;
    if (dedupeKey) inFlightTriggers.add(dedupeKey);
    try {
      const media = await downloadStatus(quotedMsg);
      if (!media || (media.buffer && media.buffer.length === 0)) return false;
      const destination = ownerActor || mode === 'private' ? getBotSelfJid(sock) : from;
      if (!destination) return false;
      await sendSavedStatus(sock, destination, media);
      if (dedupeKey) {
        completedTriggers.set(dedupeKey, Date.now());
        while (completedTriggers.size > 500) {
          completedTriggers.delete(completedTriggers.keys().next().value);
        }
      }
      if (!ownerActor && mode !== 'private') {
        await sock
          .sendMessage(from, {
            react: {
              text: '💾',
              key: msg.key,
            },
          })
          .catch(() => {});
      }
      return true;
    } finally {
      if (dedupeKey) inFlightTriggers.delete(dedupeKey);
    }
  } catch (_) {
    return false;
  }
}

// Helpers for .sbn

const DEFAULT_BOT_NAME = 'JuneX-Ultra';

// Helpers for .sbp

// Max file size: 10MB for profile pictures
const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Helpers for .font

function applyFontPreview(fontName, text) {
  if (fontName === 'normal' || !FONTS[fontName]) return text;
  if (fontName === 'strikethrough') {
    return [...text].map((ch) => (/[\p{L}\p{N}]/u.test(ch) ? `${ch}\u0336` : ch)).join('');
  }
  const font = FONTS[fontName];
  const NORMAL_LOWER = 'abcdefghijklmnopqrstuvwxyz';
  const NORMAL_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const NORMAL_DIGITS = '0123456789';
  let result = '';
  for (const ch of text) {
    const lIdx = NORMAL_LOWER.indexOf(ch);
    if (lIdx !== -1) {
      result += [...font.lower][lIdx] || ch;
      continue;
    }
    const uIdx = NORMAL_UPPER.indexOf(ch);
    if (uIdx !== -1) {
      result += [...font.upper][uIdx] || ch;
      continue;
    }
    const dIdx = NORMAL_DIGITS.indexOf(ch);
    if (dIdx !== -1) {
      result += [...font.digits][dIdx] || ch;
      continue;
    }
    result += ch;
  }
  return result;
}

function setfontUnwrapMessage(message) {
  let current = message?.message || message || {};
  const wrappers = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
  ];
  for (let depth = 0; depth < 8; depth++) {
    const wrapper = wrappers.find((key) => current?.[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current || {};
}

function getQuotedMessageText(msg) {
  const content = setfontUnwrapMessage(msg);
  const context =
    content?.extendedTextMessage?.contextInfo ||
    content?.imageMessage?.contextInfo ||
    content?.videoMessage?.contextInfo ||
    content?.audioMessage?.contextInfo ||
    content?.documentMessage?.contextInfo ||
    content?.stickerMessage?.contextInfo ||
    content?.messageContextInfo;
  const quoted = setfontUnwrapMessage(context?.quotedMessage);
  return (
    quoted?.conversation || quoted?.extendedTextMessage?.text || quoted?.imageMessage?.caption || ''
  );
}

// Helpers for .sgml

function validUrl(value) {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch (_) {
    return null;
  }
}

// Helpers for .siml

function setigmedialinkValidUrl(value) {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch (_) {
    return null;
  }
}

// Helpers for .smw

const MIN = 1;

const MAX = 20;

function setmaxwarnBox(lines) {
  return `╭━━『 *Warning Limit* 』━━╮\n\n${lines.join('\n')}\n\n╰━━━━━━━━━━━━━━━━━━╯`;
}

// Helpers for .sem

const MENU_STYLES = {
  1: 'Document with thumbnail ad reply',
  2: 'Simple text reply',
  3: 'Text with external ad reply',
  4: 'Image with caption',
  5: 'Interactive native flow message',
  6: 'Payment request style',
};

const DISPLAY_OPTIONS = {
  memory: {
    key: 'showMemory',
    label: 'Memory usage',
  },
  uptime: {
    key: 'showUptime',
    label: 'Uptime',
  },
  plugins: {
    key: 'showPluginCount',
    label: 'Command count',
  },
  progress: {
    key: 'showProgressBar',
    label: 'RAM progress bar',
  },
};

// .getsettings labels these menumemory / menuuptime / menucommands /
// menuprogress, which did not match the keys accepted here. Accept both
// spellings so whatever a user reads in settings also works as a command.
Object.assign(DISPLAY_OPTIONS, {
  menumemory: DISPLAY_OPTIONS.memory,
  menuuptime: DISPLAY_OPTIONS.uptime,
  menucommands: DISPLAY_OPTIONS.plugins,
  commands: DISPLAY_OPTIONS.plugins,
  menuprogress: DISPLAY_OPTIONS.progress,
  ram: DISPLAY_OPTIONS.progress,
});

const flag = (enabled) => (enabled ? '✅ ON' : '❌ OFF');

function setmenuBox(lines) {
  let text = `╭━━『 *Menu Style Settings* 』━━╮\n\n`;
  text += lines.join('\n');
  text += `\n\n╰━━━━━━━━━━━━━━━━━━━━━━━╯`;
  return text;
}

function settingsLines(current) {
  return [
    `📌 *Current Style:* ${current.menuStyle} — ${MENU_STYLES[current.menuStyle]}`,
    '',
    '*Menu Details:*',
    `  • Memory: ${flag(current.showMemory)}`,
    `  • Uptime: ${flag(current.showUptime)}`,
    `  • Commands: ${flag(current.showPluginCount)}`,
    `  • Progress Bar: ${flag(current.showProgressBar)}`,
  ];
}

// Helpers for .smi

function applyMenuStyle3() {
  try {
    database.updateMenuSettings({
      menuStyle: '3',
    });
  } catch (error) {
    console.error('[setmenuimage] Could not auto-set menu style:', error.message);
  }
}

function downloadFromUrl(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client
      .get(
        url,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0',
          },
          timeout: 15000,
        },
        (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            return downloadFromUrl(res.headers.location).then(resolve).catch(reject);
          }
          if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
          streamToBuffer(res, 10 * 1024 * 1024).then(resolve, reject);
        },
      )
      .on('error', reject);
  });
}

async function saveImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Image data is empty.');
  }
  let finalBuffer = buffer;
  try {
    const Jimp = require('jimp');
    const image = await Jimp.read(buffer);
    finalBuffer = await image.quality(90).getBufferAsync(Jimp.MIME_JPEG);
  } catch (_) {
    // Keep the source buffer when optional image normalisation is unavailable.
  }
  const saved = database.setMenuImageData(finalBuffer.toString('base64'));
  if (!saved) {
    throw new Error('Could not save the custom menu image to SQLite.');
  }
}

// Helpers for .spac

const setpackFlag = (v) => (v === undefined || v === null || v === '' ? '_not set_' : `*${v}*`);

function setpackBox(lines) {
  return `╭━━『 *Sticker Pack* 』━━╮\n\n${lines.join('\n')}\n\n╰━━━━━━━━━━━━━━━━━━╯`;
}

function statusLines(prefix) {
  return [
    `📦 *Pack name:* ${setpackFlag(database.getBotSetting('packname'))}`,
    `✍️ *Author:* ${setpackFlag(database.getBotSetting('author'))}`,
    '',
    `💡 *${prefix}setpack name <text>*`,
    `💡 *${prefix}setpack author <text>*`,
    `💡 *${prefix}setpack reset*`,
  ];
}

// Helpers for .stz

const COMMON_TIMEZONES = [
  'Africa/Nairobi',
  'Africa/Lagos',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Jakarta',
  'Asia/Singapore',
  'Asia/Manila',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Australia/Sydney',
  'Pacific/Auckland',
];

// Helpers for .sv

const DEFAULT_COMMAND = 'vv';

const SETTING_KEY = 'viewOnceCommand';

// Helpers for .ste

// .stealth — make the bot completely invisible.

// Helpers for .slis

async function formatModerator(sock, id, index, groupJid, groupMetadata, mentions, mentionSet) {
  const raw = String(id ?? '').trim();
  let lidJid = null;
  let phone = null;
  if (/^lid:/i.test(raw)) {
    const lidUser = raw
      .slice(raw.indexOf(':') + 1)
      .split('@')[0]
      .split(':')[0]
      .replace(/\D/g, '');
    if (lidUser) lidJid = `${lidUser}@lid`;
  } else if (isLidJid(raw)) {
    const lidUser = jidUser(raw);
    if (lidUser) lidJid = `${lidUser}@lid`;
  } else {
    const digits = raw.replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15) phone = digits;
  }
  if (lidJid) {
    phone = await resolvePhone(sock, lidJid, {
      groupJid: String(groupJid || '').endsWith('@g.us') ? groupJid : null,
      groupMetadata,
    });
  } else if (phone) {
    const mappedLid = getLidMappingValue(phone, 'pnToLid');
    if (mappedLid) lidJid = `${mappedLid}@lid`;
  }
  phone = phone ? String(phone).replace(/\D/g, '') : null;
  if (phone && (phone.length < 7 || phone.length > 15)) phone = null;
  const identityJids = [phone ? `${phone}@s.whatsapp.net` : null, lidJid].filter(Boolean);
  const profile = findWhatsAppProfile(sock, identityJids, groupMetadata);
  if (phone) {
    const phoneJid = `${phone}@s.whatsapp.net`;
    addMention(phoneJid, mentions, mentionSet);
    return `${index + 1}. @${phone}${profile.displayName ? ` — ${profile.displayName}` : ''}${profile.username ? ` (@${profile.username})` : ''}`;
  }
  if (lidJid) {
    const lidUser = jidUser(lidJid);
    addMention(lidJid, mentions, mentionSet);
    return `${index + 1}. @${lidUser} (LID)${profile.displayName ? ` — ${profile.displayName}` : ''}${profile.username ? ` (@${profile.username})` : ''}`;
  }
  return `${index + 1}. ${raw || 'Unknown WhatsApp user'}`;
}

function addMention(jid, mentions, mentionSet) {
  if (!jid || mentionSet.has(jid)) return;
  mentionSet.add(jid);
  mentions.push(jid);
}

function findWhatsAppProfile(sock, targetJids, groupMetadata) {
  const emptyProfile = {
    displayName: null,
    username: null,
  };
  if (!targetJids.length) return emptyProfile;
  const targetIds = new Set(targetJids.flatMap(buildComparableIds));
  for (const participant of groupMetadata?.participants || []) {
    if (!participant || typeof participant !== 'object') continue;
    rememberParticipantLidMapping(participant);
    const ids = [
      participant.id,
      participant.lid,
      participant.userJid,
      participant.phoneNumber,
      participant.pn,
    ];
    if (matchesIdentity(ids, targetIds)) {
      const profile = getProfile(participant);
      if (profile.displayName || profile.username) return profile;
    }
  }
  for (const contactSource of [sock?.contacts, sock?.botContacts, sock?.botStore?.contacts]) {
    for (const [key, contact] of sudolistEntries(contactSource)) {
      if (!contact || typeof contact !== 'object') continue;
      rememberParticipantLidMapping(contact);
      if (
        matchesIdentity(
          [key, contact.id, contact.lid, contact.userJid, contact.phoneNumber, contact.pn],
          targetIds,
        )
      ) {
        const profile = getProfile(contact);
        if (profile.displayName || profile.username) return profile;
      }
    }
  }
  const chats = sock?.botStore?.messages;
  if (chats instanceof Map) {
    for (const chatMessages of chats.values()) {
      const messages = chatMessages instanceof Map ? chatMessages.values() : [];
      for (const message of messages) {
        if (!message?.pushName) continue;
        const key = message.key || {};
        const ids = [
          key.participant,
          key.participantAlt,
          key.participantPn,
          key.remoteJid,
          key.remoteJidAlt,
          key.remotePn,
        ];
        if (matchesIdentity(ids, targetIds)) {
          const profile = {
            displayName: cleanName(message.pushName),
            username: sudolistCleanUsername(key.participantUsername || key.remoteJidUsername),
          };
          if (profile.displayName || profile.username) return profile;
        }
      }
    }
  }
  return emptyProfile;
}

function matchesIdentity(values, targetIds) {
  return values
    .filter(Boolean)
    .some((value) => buildComparableIds(value).some((id) => targetIds.has(id)));
}

const sudolistEntries = entries;

function getProfile(value) {
  const username = sudolistCleanUsername(value.username || value.userName);
  for (const candidate of [
    value.notify,
    value.name,
    value.pushName,
    value.verifiedName,
    value.displayName,
  ]) {
    const name = cleanName(candidate);
    if (name)
      return {
        displayName: name,
        username,
      };
  }
  return {
    displayName: null,
    username,
  };
}

function sudolistCleanUsername(value) {
  const username = String(value || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[\r\n\s]+/g, '');
  return username || null;
}

function cleanName(value) {
  const name = String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  return name || null;
}

// Helpers for .dis, .ena

/**
 * .disable / .enable — turn commands off and back on at runtime.
 * Persisted in SQLite bot_settings via utils/commandToggle, so the list
 * survives restarts. Owner and sudo always bypass the block (enforced in
 * handler.js), so you can never lock yourself out.
 */

function buildStatusLine() {
  const list = commandToggle.getAll();
  return list.length
    ? `🚫 *Disabled commands (${list.length}):*\n${list.map((c) => `• ${c}`).join('\n')}`
    : '✅ No commands are disabled.';
}

const makeHandler = (turningOn) => async (sock, msg, args, extra) => {
  try {
    const raw = (args[0] || '').toLowerCase().replace(/^\.+/, '').trim();
    // No argument (or "list") → show the current list
    if (!raw || raw === 'list') {
      return extra.reply(
        `${turningOn ? '✅' : '🚫'} *Command Toggle*\n\n${buildStatusLine()}\n\n` +
          `*Usage:*\n` +
          `  .${turningOn ? 'enable' : 'disable'} <command>\n` +
          (turningOn ? `  .enable all → re-enable everything\n` : '') +
          `\n_Owner & sudo can always use every command._`,
      );
    }
    if (turningOn && raw === 'all') {
      const n = commandToggle.enableAll();
      return extra.reply(
        n ? `✅ Re-enabled *${n}* command${n === 1 ? '' : 's'}.` : '✅ No commands were disabled.',
      );
    }
    // Validate against the live command map when it is available
    const known = extra.commands ? extra.commands.get(raw) : null;
    if (extra.commands && !known) {
      return extra.reply(
        `❓ No command named *${raw}*. Check the spelling (type \`.menu\` to see all commands).`,
      );
    }
    const canonical = String(known?.name || raw).toLowerCase();
    if (!turningOn && commandToggle.isProtected(canonical)) {
      return extra.reply(
        `🛡️ *${canonical}* can't be disabled — you'd have no way to re-enable it from chat.`,
      );
    }
    if (turningOn) {
      const wasOff = commandToggle.isDisabled(canonical);
      commandToggle.enable(canonical);
      return extra.reply(
        wasOff
          ? `✅ Command *${canonical}* is now *enabled*.`
          : `✅ Command *${canonical}* was not disabled — nothing to do.`,
      );
    }
    const wasOff = commandToggle.isDisabled(canonical);
    commandToggle.disable(canonical);
    return extra.reply(
      wasOff
        ? `🚫 Command *${canonical}* is already disabled.`
        : `🚫 Command *${canonical}* is now *disabled* for everyone except owner/sudo.\nUse \`.enable ${canonical}\` to bring it back.`,
    );
  } catch (err) {
    await extra.reply(`❌ Error: ${err.message}`);
  }
};

// Helpers for .tst

const tostatusStatusJid = 'status@broadcast';

const STATUS_CONTACTS_TTL = 60 * 60 * 1000;

let statusContactsCache = null;

let statusContactsCacheTs = 0;

const statusCacheListeners = new WeakSet();

const BG_COLOURS = [
  '#000000',
  '#1a1a2e',
  '#16213e',
  '#0f3460',
  '#533483',
  '#6b2d8b',
  '#b5179e',
  '#d62828',
  '#e63946',
  '#2b9348',
  '#007f5f',
  '#023e8a',
];

function randomBg() {
  return BG_COLOURS[Math.floor(Math.random() * BG_COLOURS.length)];
}

function tostatusSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function extractMedia(content) {
  content = tostatusUnwrapMessage(content);
  const map = {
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
      ext: '.m4a',
    },
  };
  for (const [key, { type, ext }] of Object.entries(map)) {
    if (!content[key]) continue;
    try {
      const stream = await downloadContentFromMessage(content[key], type);
      return {
        buffer: await streamToBuffer(stream),
        type,
        ext: type === 'audio' ? audioExtension(content[key].mimetype) : ext,
        mime:
          content[key].mimetype ||
          (type === 'image'
            ? 'image/jpeg'
            : type === 'video'
              ? 'video/mp4'
              : content[key].ptt
                ? 'audio/ogg; codecs=opus'
                : 'audio/mp4'),
        ptt: type === 'audio' && content[key].ptt === true,
        caption: content[key].caption || '',
      };
    } catch (_) {}
  }
  const audioDocument = content.documentMessage;
  const documentMime = String(audioDocument?.mimetype || '');
  const documentName = String(audioDocument?.fileName || '');
  if (
    audioDocument &&
    (/^audio\//i.test(documentMime) || /\.(mp3|m4a|aac|ogg|opus|wav|flac|wma)$/i.test(documentName))
  ) {
    try {
      const stream = await downloadContentFromMessage(audioDocument, 'document');
      return {
        buffer: await streamToBuffer(stream),
        type: 'audio',
        ext: audioExtension(documentMime),
        mime: documentMime || 'application/octet-stream',
        ptt: false,
        caption: audioDocument.caption || '',
      };
    } catch (_) {}
  }
  return null;
}

function tostatusUnwrapMessage(message) {
  let current = message;
  let depth = 0;
  const wrappers = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
  ];
  while (current && depth < 8) {
    const wrapper = wrappers.find((key) => current[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
    depth++;
  }
  return current;
}

function audioExtension(mimetype = '') {
  const mime = String(mimetype).toLowerCase();
  if (mime.includes('ogg') || mime.includes('opus')) return '.ogg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  return '.m4a';
}

function isOggOpus(mimetype = '') {
  return /^audio\/ogg\b/i.test(String(mimetype)) && /opus/i.test(String(mimetype));
}

function toVoiceNote(buffer) {
  return new Promise((resolve, reject) => {
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks = [];
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      input.destroy();
      output.destroy();
      reject(error);
    };
    try {
      getFfmpeg().setFfmpegPath(ffmpegBinary());
    } catch (_) {}
    output.on('data', (chunk) => chunks.push(chunk));
    output.on('error', fail);
    input.on('error', fail);
    getFfmpeg()(input)
      .noVideo()
      .audioCodec('libopus')
      .format('ogg')
      .audioChannels(1)
      .audioFrequency(48000)
      .on('error', fail)
      .on('end', () => {
        if (settled) return;
        settled = true;
        const converted = Buffer.concat(chunks);
        if (!converted.length) return reject(new Error('FFmpeg produced an empty voice note'));
        resolve(converted);
      })
      .pipe(output);
    input.end(buffer);
  });
}

async function prepareAudioForStatus(media) {
  if (media.ptt && isOggOpus(media.mime)) return media.buffer;
  try {
    return await toVoiceNote(media.buffer);
  } catch (error) {
    throw new Error(`Could not convert audio to a WhatsApp voice status: ${error.message}`);
  }
}

/** Build the PN recipients that WhatsApp needs for status encryption. */
async function getStatusJidList(sock) {
  watchStatusCache(sock);
  const now = Date.now();
  if (statusContactsCache && now - statusContactsCacheTs < STATUS_CONTACTS_TTL) {
    const cached = new Set(statusContactsCache);
    await addOwnersAndSelf(sock, cached);
    return [...cached];
  }
  const jids = new Set();
  const contactSources = [sock?.botContacts, sock?.contacts, global.contactNames];
  for (const source of contactSources) {
    const seenContacts = new Set();
    for (const [key, contact] of sourceEntries(source)) {
      await addStatusJid(sock, key, jids);
      if (contact && typeof contact === 'object' && !seenContacts.has(contact)) {
        seenContacts.add(contact);
        await addStatusParticipant(sock, contact, jids);
      }
    }
  }
  const cachedGroups = sourceEntries(global.groupMetadataCache);
  for (const [groupJid, entry] of cachedGroups) {
    const group = entry?.data || entry;
    if (Array.isArray(group?.participants)) {
      await addStatusParticipants(sock, group.participants, jids, {
        groupJid: groupJid || group.id,
        groupMetadata: group,
      });
    }
  }
  let groupCount = 0;
  if (typeof sock?.groupFetchAllParticipating === 'function') {
    let timeout;
    try {
      const groups = await Promise.race([
        Promise.resolve().then(() => sock.groupFetchAllParticipating()),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('timeout')), 15000);
          timeout.unref?.();
        }),
      ]);
      const entries = Object.entries(groups || {});
      groupCount = entries.length;
      for (const [groupJid, group] of entries) {
        await addStatusParticipants(sock, group?.participants, jids, {
          groupJid,
          groupMetadata: group,
        });
      }
    } catch (error) {
      console.log(`[tostatus] group participant scan skipped: ${error.message}`);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
  statusContactsCache = [...jids].slice(
    0,
    memoryEnvInt('JUNE_STATUS_CONTACTS_MAX', 20000, { min: 100, max: 200000 }),
  );
  statusContactsCacheTs = Date.now();
  const statusContactsExpiry = setTimeout(() => {
    statusContactsCache = null;
    statusContactsCacheTs = 0;
  }, STATUS_CONTACTS_TTL);
  statusContactsExpiry.unref?.();
  await addOwnersAndSelf(sock, jids);
  console.log(
    `[tostatus] statusJidList built: ${jids.size} PN recipients from contacts and ${groupCount} groups; cached for 1h`,
  );
  return [...jids];
}

function watchStatusCache(sock) {
  if (!sock || typeof sock !== 'object' || !sock.ev?.on || statusCacheListeners.has(sock)) return;
  statusCacheListeners.add(sock);
  const invalidate = () => {
    statusContactsCache = null;
    statusContactsCacheTs = 0;
  };
  for (const event of ['lid-mapping.update', 'contacts.upsert', 'groups.upsert', 'groups.update']) {
    try {
      sock.ev.on(event, invalidate);
    } catch (_) {}
  }
}

async function addOwnersAndSelf(sock, jids) {
  for (const owner of [].concat(database.getOwners() || [])) {
    await addStatusJid(sock, owner, jids);
  }
  for (const value of [global.OWNER_JID, sock?.user?.id, sock?.user?.lid]) {
    await addStatusJid(sock, value, jids);
  }
}

async function addStatusParticipants(sock, participants, jids, options = {}) {
  const list = Array.isArray(participants) ? participants : [];
  let next = 0;
  const workerCount = Math.min(12, list.length);
  await Promise.all(
    Array.from(
      {
        length: workerCount,
      },
      async () => {
        while (next < list.length) {
          const participant = list[next++];
          await addStatusParticipant(sock, participant, jids, options);
        }
      },
    ),
  );
}

async function addStatusParticipant(sock, participant, jids, options = {}) {
  if (!participant) return;
  if (typeof participant === 'string') {
    await addStatusJid(sock, participant, jids, options);
    return;
  }
  rememberParticipantLidMapping(participant);
  const values = [
    participant.phoneNumber,
    participant.pn,
    participant.id,
    participant.lid,
    participant.userJid,
  ].filter(Boolean);
  const alt = values.map(toStatusPhoneJid).find(Boolean);
  for (const value of values) {
    await addStatusJid(sock, value, jids, {
      ...options,
      alt,
    });
  }
}

async function addStatusJid(sock, value, jids, options = {}) {
  if (!value) return false;
  let jid = String(value).trim();
  if (/^lid:/i.test(jid)) {
    const lidUser = jid
      .slice(jid.indexOf(':') + 1)
      .split('@')[0]
      .split(':')[0]
      .replace(/\D/g, '');
    if (!lidUser) return false;
    jid = `${lidUser}@lid`;
  }
  const directPn = toStatusPhoneJid(jid);
  if (directPn) {
    jids.add(directPn);
    return true;
  }
  if (!isLidJid(jid)) return false;
  const lidUser = jidUser(jid);
  let mapped = null;
  try {
    const cache = global.lidPhoneCache;
    mapped = cache?.get?.(lidUser) || cache?.get?.(jid) || null;
    if (!mapped && typeof global.resolvePhoneFromLid === 'function') {
      mapped = await global.resolvePhoneFromLid(jid);
    }
  } catch (_) {}
  let pnJid = toStatusPhoneJid(mapped, lidUser);
  if (!pnJid) {
    try {
      const phone = await resolvePhone(sock, jid, options);
      pnJid = toStatusPhoneJid(phone, lidUser);
    } catch (_) {}
  }
  if (!pnJid) return false;
  jids.add(pnJid);
  return true;
}

function toStatusPhoneJid(value, sourceLidUser = '') {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw || isLidJid(raw)) return null;
  if (raw.includes('@') && !isPnJid(raw)) return null;
  const user = raw.includes('@') ? jidUser(raw) : raw.split(':')[0];
  const digits = String(user || '').replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15 || digits === sourceLidUser) return null;
  return `${digits}@s.whatsapp.net`;
}

function sourceEntries(source) {
  if (source instanceof Map) return [...source.entries()];
  if (Array.isArray(source)) return source.map((value, index) => [String(index), value]);
  if (source && typeof source === 'object') return Object.entries(source);
  return [];
}

// The real reason media statuses often show up broken/blank is that Baileys
async function waitForUploadToSettle(media) {
  if (!media) {
    await tostatusSleep(800);
    // text status, still needs a moment to register
    return;
  }
  const sizeMb = media.buffer.length / (1024 * 1024);
  // Base delay + extra time per MB, capped so we don't hang forever.
  const base = media.type === 'video' ? 3000 : 1500;
  const perMb = media.type === 'video' ? 700 : 400;
  const delay = Math.min(base + sizeMb * perMb, 15000);
  await tostatusSleep(delay);
}

// Helpers for .tvo

const toviewonceMediaTypes = Object.freeze({
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
});

const WRAPPERS = Object.freeze([
  'ephemeralMessage',
  'viewOnceMessageV2Extension',
  'viewOnceMessageV2',
  'viewOnceMessage',
  'documentWithCaptionMessage',
]);

function toviewonceUnwrapMessage(message) {
  let current = message || {};
  for (let depth = 0; depth < 8; depth++) {
    const wrapper = WRAPPERS.find((key) => current[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current;
}

function isViewOnce(message) {
  let current = message || {};
  for (let depth = 0; depth < 8; depth++) {
    if (WRAPPERS.slice(1, 4).some((key) => current[key])) return true;
    const wrapper = WRAPPERS.find((key) => current[key]?.message);
    if (!wrapper) {
      return Object.keys(toviewonceMediaTypes).some((key) => current[key]?.viewOnce === true);
    }
    current = current[wrapper].message;
  }
  return false;
}

function toviewonceGetQuotedMedia(quoted) {
  const content = toviewonceUnwrapMessage(quoted);
  for (const [messageType, mediaType] of Object.entries(toviewonceMediaTypes)) {
    if (content[messageType]) {
      return {
        messageType,
        mediaType,
        content: content[messageType],
      };
    }
  }
  return null;
}

// Helpers for .ul

const unblockPhoneToJid = phoneToJid;

function unblockLooksLikePhone(token) {
  return /^[+\d][\d\s\-().]{5,}[,]?$/.test(token);
}

const unblockToWhatsappNetJid = toWhatsappNetJid;

// Helpers for .vv

function describeMode(mode) {
  return mode === 'public'
    ? 'the chat where the sticker/emoji trigger was used'
    : "the command owner's private chat";
}

// owner commands

const commands = [
  // ---- .addsudo (asud) ----
  {
    name: 'addsudo',
    aliases: ['asud', 'addmod', 'setsudo', 'newsudo'],
    description:
      'Add a sudo (moderator) user by mention or phone number, including users with hidden numbers',
    usage: '.addsudo @user or .addsudo number',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply, react, groupMetadata } = extra;
      const contextInfo = msg.message?.extendedTextMessage?.contextInfo || {};
      const mentioned = contextInfo.mentionedJid || [];
      const quoted =
        contextInfo.participant || contextInfo.participantAlt || contextInfo.participantPn;
      let targetJid = mentioned[0] || quoted || null;
      let altJid = null;
      if (targetJid && targetJid === quoted) {
        altJid = contextInfo.participantAlt || contextInfo.participantPn || null;
      } else if (targetJid && targetJid === mentioned[0]) {
        const alternates = contextInfo.mentionedJidAlt || contextInfo.mentionedJidPn || [];
        altJid = Array.isArray(alternates) ? alternates[0] : alternates;
      }
      if (!targetJid && args[0]) {
        const num = args[0].replace(/\D/g, '');
        if (num.length >= 7) targetJid = `${num}@s.whatsapp.net`;
      }
      if (!targetJid) {
        return reply(
          `❌ *Usage:* ${database.getBotSetting('prefix')}addsudo @user or ${database.getBotSetting('prefix')}addsudo 254712345678`,
        );
      }
      const number = await resolveToPhone(sock, targetJid, {
        alt: altJid,
        groupJid: String(from || '').endsWith('@g.us') ? from : null,
        groupMetadata,
      });
      // WhatsApp may intentionally hide the phone number for a LID account.
      // Keep that user manageable by storing the stable LID in a separate namespace.
      const lidUser = isLidJid(targetJid) ? jidUser(targetJid) : null;
      const lidModeratorId = lidUser ? `lid:${lidUser}` : null;
      const moderatorId =
        lidModeratorId && database.isModerator(lidModeratorId)
          ? lidModeratorId
          : number || lidModeratorId;
      if (!moderatorId) {
        const rawId = targetJid.split('@')[0].split(':')[0];
        return reply(
          `❌ Could not identify @${rawId}. Mention the person in a group, or provide their phone number directly.`,
        );
      }
      if (database.isModerator(moderatorId)) {
        return reply(
          number
            ? `⚠️ @${number} is already a sudo user.`
            : '⚠️ This WhatsApp account is already a sudo user.',
        );
      }
      database.addModerator(moderatorId);
      await react('✅');
      if (number) {
        const mentionJid = `${number}@s.whatsapp.net`;
        return sock.sendMessage(
          from,
          {
            text: `✅ *@${number}* has been added as a sudo user.\n\nThey can now use moderator-level commands.`,
            mentions: [mentionJid],
          },
          {
            quoted: msg,
          },
        );
      }
      return reply(
        '✅ Sudo access added for the mentioned WhatsApp account. Its phone number is private, so access is linked to its LID identity.',
      );
    },
  },

  // ---- .alwaysonline (aol) ----
  {
    name: 'alwaysonline',
    aliases: ['aol', 'onlinealways', 'stayonline'],
    description: 'Keep bot presence always online',
    usage: '.alwaysonline on | off',
    ownerOnly: true,
    loadSettings,
    startHeartbeat,
    stopHeartbeat,
    async execute(sock, msg, args, extra) {
      try {
        const settings = loadSettings();
        const opt = args[0]?.toLowerCase();
        if (!opt) {
          return extra.reply(
            `🟢 *Always Online*\n\n` +
              `📌 Status: *${settings.enabled ? 'ON ✅' : 'OFF ❌'}*\n\n` +
              `*Commands:*\n` +
              `  .alwaysonline on\n` +
              `  .alwaysonline off`,
          );
        }
        if (opt === 'on') {
          saveSettings({
            enabled: true,
          });
          startHeartbeat(sock);
          return extra.reply(
            `🟢 *Always Online: ON*\n\n` + `Bot will now continuously appear online to everyone.`,
          );
        }
        if (opt === 'off') {
          saveSettings({
            enabled: false,
          });
          stopHeartbeat(sock);
          return extra.reply(
            `⚫ *Always Online: OFF*\n\n` + `Bot presence is now normal (goes offline when idle).`,
          );
        }
        return extra.reply('⚠️ Use: .alwaysonline on  or  .alwaysonline off');
      } catch (err) {
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .antibug (anb) ----
  {
    name: 'antibug',
    aliases: ['anb', 'bugprotect', 'crashprotect', 'bugblock'],
    description: 'Global crash-message protection - blocks WhatsApp bug messages in groups & DMs',
    usage: '.antibug on | off | action delete|warn|kick | status',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const sub = (args[0] || '').toLowerCase();
      const enabled = antibugDatabase.getBotSetting('antibug') ?? false;
      const action = antibugDatabase.getBotSetting('antibugAction') || 'delete';
      if (!sub || sub === 'status') {
        return reply(
          `🛡️ *AntiBug* — ${enabled ? '✅ ON' : '❌ OFF'} (action: *${action}*)\n\n` +
            `Group: admin → delete+${action} | not admin → leave\n` +
            `DM: block sender + notify owner\n\n` +
            `.antibug on/off\n` +
            `.antibug action delete|warn|kick`,
        );
      }
      if (sub === 'on') {
        antibugDatabase.setBotSetting('antibug', true);
        return reply(`🛡️ *AntiBug turned ON*\nAction (groups): *${action}*`);
      }
      if (sub === 'off') {
        antibugDatabase.setBotSetting('antibug', false);
        return reply('🛡️ *AntiBug turned OFF*');
      }
      if (sub === 'action') {
        const act = (args[1] || '').toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(act)) {
          return reply('⚠️ Valid actions: delete | warn | kick');
        }
        antibugDatabase.setBotSetting('antibugAction', act);
        return reply(`✅ AntiBug group action set to *${act}*.`);
      }
      return reply('⚠️ Unknown option. Use .antibug for help.');
    },
  },

  // ---- .anticall (ac) ----
  {
    name: 'anticall',
    aliases: ['ac', 'callblock', 'blockcalls'],
    description: 'Toggle anti-call system (off/decline/block)',
    usage: '.anticall <off|decline|block|on>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const option = args[0]?.toLowerCase().trim();
      const current = database.getDefaultGroupSettings().anticall ? 'enabled' : 'disabled';
      if (!option) {
        return extra.reply(
          `📵 *Anti-Call System: ${current.toUpperCase()}*\n\n` +
            `*Toggle Commands:*\n` +
            `• \`.anticall off\` - Disable anti-call\n` +
            `• \`.anticall decline\` - Decline calls only\n` +
            `• \`.anticall block\` - Decline & block caller\n` +
            `• \`.anticall on\` - Enable (same as block)\n\n` +
            `_Type \`.anticallmsg\` for all message options._`,
        );
      }
      const valid = ['off', 'decline', 'block', 'on'];
      if (!valid.includes(option)) {
        return extra.reply('⚠️ Usage: `.anticall off | decline | block | on`');
      }
      const enabled = option !== 'off';
      const action = option === 'decline' ? 'decline' : 'block';
      try {
        // Stored in SQLite. This used to rewrite config.js on disk, which the
        // public loader overwrites from the published build on every boot.
        database.setBotSetting('anticall', enabled);
        database.setBotSetting('anticallAction', action);
        const replies = {
          off: {
            emoji: '📵',
            title: 'Anti-Call *OFF*',
            desc: 'Calls will be accepted normally.',
          },
          decline: {
            emoji: '📵',
            title: 'Anti-Call: *Decline Mode*',
            desc: 'Incoming calls will be automatically declined.\n_Manage messages with `.anticallmsg`_',
          },
          block: {
            emoji: '🚫',
            title: 'Anti-Call: *Block Mode*',
            desc: 'Incoming calls will be declined and caller blocked.\n_Customize message with `.anticallmsg set`_',
          },
          on: {
            emoji: '🚫',
            title: 'Anti-Call: *Block Mode* (Enabled)',
            desc: 'Incoming calls will be declined and caller blocked.\n_Use `.anticallmsg` to manage messages._',
          },
        };
        const reply = replies[option];
        return extra.reply(`✅ ${reply.emoji} ${reply.title}\n\n${reply.desc}`);
      } catch (err) {
        console.error('[anticall]', err.message);
        return extra.reply('❌ Failed to update anti-call setting.');
      }
    },
  },

  // ---- .anticallmsg (acm) ----
  {
    name: 'anticallmsg',
    aliases: ['acm', 'acmsg', 'anticall-message', 'callmsg'],
    description: 'Manage anti-call auto-reply messages',
    usage: '.anticallmsg <set|view|reset|off|presets|preset|test>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const subcommand = args[0]?.toLowerCase().trim();
      if (!subcommand) {
        return extra.reply(
          '📵 *Anti-Call Message Manager*\n\n' +
            '`.anticallmsg set <text>` - Set custom message\n' +
            '`.anticallmsg view` - View current message\n' +
            '`.anticallmsg reset` - Use default message\n' +
            '`.anticallmsg off` - Disable message sending\n' +
            '`.anticallmsg presets` - Show preset messages\n' +
            '`.anticallmsg preset <id>` - Use a preset\n' +
            '`.anticallmsg test` - Send test message\n\n' +
            "_Example: `.anticallmsg set Sorry, I don't take calls!`_\n" +
            '_Aliases: `.acmsg`, `.am`_',
        );
      }
      switch (subcommand) {
        case 'set':
          return handleSet(sock, msg, args, extra);
        case 'view':
          return handleView(sock, msg, extra);
        case 'reset':
          return handleReset(sock, msg, extra);
        case 'off':
          return handleOff(sock, msg, extra);
        case 'presets':
          return handlePresets(sock, msg, extra);
        case 'preset':
          return handlePreset(sock, msg, args, extra);
        case 'test':
          return handleTest(sock, msg, extra);
        default:
          return extra.reply('❌ Unknown subcommand. Use `.anticallmsg` for help.');
      }
    },
  },

  // ---- .antidelete (adel) ----
  {
    name: 'antidelete',
    aliases: ['adel', 'antidel', 'deletedmsg'],
    description: 'Recover deleted messages',
    usage: '.antidelete on | chat | private | off | status',
    adminOnly: true,
    storeMessage,
    getStoredEntryForKey,
    handleDelete,
    getStoreStats,
    flush: flushPersistentMessages,
    flushPersistentMessages,
    async execute(sock, msg, args, extra) {
      const { reply } = extra;
      const sub = String(args[0] || '')
        .toLowerCase()
        .trim();
      if (!sub || sub === 'status') {
        return reply(`🗑️ Anti-Delete: *${statusLabel(getMode())}*\n\n${USAGE}`);
      }
      if (sub === 'on') {
        const current = getMode();
        const mode = current === 'private' ? 'private' : 'chat';
        database.setAntideleteMode(mode);
        return reply(
          mode === 'private'
            ? '🗑️ Anti-Delete is *ON* (Private). Deleted msgs go to owner DM.'
            : '🗑️ Anti-Delete is *ON* (Chat). Deleted msgs show in each chat.',
        );
      }
      if (sub === 'chat') {
        database.setAntideleteMode('chat');
        return reply('🗑️ Anti-Delete set to *Chat*. Deleted msgs show in each chat.');
      }
      if (sub === 'private') {
        database.setAntideleteMode('private');
        return reply('🗑️ Anti-Delete set to *Private*. Deleted msgs go to owner DM.');
      }
      if (sub === 'off') {
        database.setAntideleteMode('off');
        return reply('🗑️ Anti-Delete set to *OFF*.');
      }
      return reply(`⚠️ Usage: ${USAGE}`);
    },
  },

  // ---- .antideletestatus (ands) ----
  {
    name: 'antideletestatus',
    aliases: ['ands', 'antidelstatus', 'statusprotect', 'deletedstatus'],
    description: 'Recover deleted statuses - sends them to bot self-chat',
    usage: '.antideletestatus on | off',
    adminOnly: true,
    storeStatusMessage,
    handleStatusDelete,
    async execute(sock, msg, args, extra) {
      const { reply } = extra;
      const sub = (args[0] || '').toLowerCase();
      const enabled = isEnabled();
      const statusLabel = () => (enabled ? '✅ ON — deleted statuses → bot self-chat' : '❌ OFF');
      if (!sub) {
        return reply(
          `📸 *Anti-Delete Status*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${statusLabel()}*\n\n` +
            `Recovers deleted statuses\n\n` +
            `*Commands:*\n` +
            `  .antideletestatus on  — activate\n` +
            `  .antideletestatus off — deactivate`,
        );
      }
      if (sub === 'on') {
        database.setAntideleteStatusEnabled(true);
        return reply('✅ *Anti-Delete Status* activated.');
      }
      if (sub === 'off') {
        database.setAntideleteStatusEnabled(false);
        return reply('❌ *Anti-Delete Status* deactivated.');
      }
      return reply('⚠️ Usage: .antideletestatus on | off');
    },
  },

  // ---- .antiedit (ae) ----
  {
    name: 'antiedit',
    aliases: ['ae', 'antieditmsg', 'editdetect', 'editedmsg'],
    description: 'Detect and reveal edited messages',
    usage: '.antiedit on | pm | chat | off | status',
    ownerOnly: true,
    storeMessage: antieditStoreMessage,
    handleAntiEdit,
    async execute(sock, msg, args, extra) {
      const { reply } = extra;
      const sub = (args[0] || '').toLowerCase();
      const mode = antieditGetMode();
      const statusLabel =
        mode === 'chat' ? '✅ ON — Chat' : mode === 'pm' ? '✅ ON — PM' : '❌ OFF';
      if (!sub || sub === 'status') {
        return reply(
          `✏️ Anti-Edit: *${statusLabel}*\n\n${diagnosticLines()}\n\n.antiedit on | pm | chat | off`,
        );
      }
      if (sub === 'on' || sub === 'chat') {
        setMode('chat');
        return reply('✏️ Anti-Edit set to *ON* — edits revealed in chat.');
      }
      if (sub === 'pm') {
        setMode('pm');
        return reply('✏️ Anti-Edit set to *Private* — edits sent to bot self-chat.');
      }
      if (sub === 'off') {
        setMode('off');
        return reply('✏️ Anti-Edit set to *OFF*.');
      }
      return reply('⚠️ Usage: .antiedit on | pm | chat | off | status');
    },
  },

  // ---- .antistatustextedit (aste) ----
  {
    name: 'antistatustextedit',
    aliases: ['aste', 'statustextedit', 'statusedit'],
    description: 'Notify the bot self-chat when a status text or caption is edited',
    usage: '.antistatustextedit [on|off]',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const reply = extra.reply;
      // The framework also permits sudo users for ownerOnly; this setting
      // forwards private status text, so require an actual owner.
      if (extra.isOwner !== true) return reply('This command is owner-only.');
      const first = String(args?.[0] || '')
        .normalize('NFKC')
        .toLowerCase();
      const sub =
        first === '_' &&
        String(args?.[1] || '')
          .normalize('NFKC')
          .toLowerCase() === 'menu'
          ? 'menu'
          : first;
      if (!sub || sub === 'menu') {
        const status = database.getBotSetting(SETTING) === true ? 'ON' : 'OFF';
        const text = [
          'Anti Status Text Edit',
          `Status: ${status}`,
          'Notifies the bot self-chat when a status text or caption is edited.',
          'How to use:',
          '.antistatustextedit on - activate',
          '.antistatustextedit off - deactivate',
        ].join('\n');
        return reply({
          text,
        });
      }
      if (sub === 'on' || sub === 'off') {
        database.setBotSetting(SETTING, sub === 'on');
        if (sub === 'off') return reply('Anti Status Text Edit deactivated.');
        if (!selfChatJid(sock))
          return reply(
            'Anti Status Text Edit activated, but the bot self-chat is not available yet.',
          );
        return reply('Anti Status Text Edit activated.');
      }
      return reply('Please use .antistatustextedit on or .antistatustextedit off.');
    },
  },

  // ---- .autostatusdl (ads) ----
  {
    name: 'autostatusdl',
    aliases: ['ads', 'autosave', 'autosavestatus', 'autodlstatus', 'statusautodl'],
    description: 'Automatically download WhatsApp statuses',
    usage: '.autostatusdl on|off|private|public <jid>|stats',
    ownerOnly: true,
    handleAutoDownloadStatus,
    manager,
    execute,
  },

  // ---- .autogroupstatusemoji (agse) ----
  {
    name: 'autogroupstatusemoji',
    aliases: ['agse', 'groupstatusemoji', 'gsemoji'],
    description: 'Set the emoji used for reactions to group-member statuses',
    usage: '.autogroupstatusemoji set <emoji>',
    ownerOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      try {
        const settings = autogroupstatusemojiLoadSettings();
        const action = String(args[0] || '').toLowerCase();
        if (!action || action === 'get' || action === 'status') {
          return extra.reply(
            `🩵 Group-member status reaction emoji: *${settings.groupEmoji || '🩵'}*\nSet it with: .autogroupstatusemoji set 🩵`,
          );
        }
        const emoji = (action === 'set' ? args.slice(1) : args).join('').trim();
        if (!singleEmoji(emoji)) {
          return extra.reply('Usage: .autogroupstatusemoji set <single emoji>');
        }
        settings.groupEmoji = emoji;
        autogroupstatusemojiSaveSettings(settings);
        return extra.reply(`✅ Group-member status reaction emoji set to *${emoji}*`);
      } catch (error) {
        return extra.reply(`Could not update group status emoji: ${error.message}`);
      }
    },
  },

  // ---- .autogroupstatusreact (agsr) ----
  {
    name: 'autogroupstatusreact',
    aliases: ['agsr', 'groupstatusreact', 'gsreact'],
    description: 'Auto-react to statuses posted by members of groups the bot belongs to',
    usage: '.autogroupstatusreact <on|off|get>',
    ownerOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      try {
        const settings = autogroupstatusemojiLoadSettings();
        const action = String(args[0] || 'get').toLowerCase();
        if (action === 'on' || action === 'off') {
          settings.groupReact = action === 'on';
          autogroupstatusemojiSaveSettings(settings);
          return extra.reply(`💬 Group-member status auto-react: *${action.toUpperCase()}*`);
        }
        if (action === 'get' || action === 'status') {
          return extra.reply(
            `💬 Group-member status auto-react: *${settings.groupReact ? 'ON' : 'OFF'}*`,
          );
        }
        return extra.reply('Usage: .autogroupstatusreact <on|off|get>');
      } catch (error) {
        return extra.reply(`Could not update group status reactions: ${error.message}`);
      }
    },
  },

  // ---- .autogroupstatusview (agsv) ----
  {
    name: 'autogroupstatusview',
    aliases: ['agsv', 'groupstatusview', 'gsview'],
    description: 'Auto-view statuses posted by members of groups the bot belongs to',
    usage: '.autogroupstatusview <on|off|get>',
    ownerOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      try {
        const settings = autogroupstatusemojiLoadSettings();
        const action = String(args[0] || 'get').toLowerCase();
        if (action === 'on' || action === 'off') {
          settings.groupView = action === 'on';
          autogroupstatusemojiSaveSettings(settings);
          return extra.reply(`👁️ Group-member status auto-view: *${action.toUpperCase()}*`);
        }
        if (action === 'get' || action === 'status') {
          return extra.reply(
            `👁️ Group-member status auto-view: *${settings.groupView ? 'ON' : 'OFF'}*`,
          );
        }
        return extra.reply('Usage: .autogroupstatusview <on|off|get>');
      } catch (error) {
        return extra.reply(`Could not update group status view: ${error.message}`);
      }
    },
  },

  // ---- .automedia (aum) ----
  {
    name: 'automedia',
    aliases: ['aum', 'autodownload', 'autodl', 'autodlm', 'automediadl', 'autodlmedia', 'autosocialdl', 'socialdl'],
    description: 'Automatically download bare supported social-media video links',
    usage: '.automedia autodownload on|pm|groups|off|status',
    ownerOnly: true,
    handleAutoMedia,
    execute: automediaExecute,
  },

  // ---- .autopacksticker (aps) ----
  {
    name: 'autopacksticker',
    aliases: ['aps', 'packcollect', 'collectstickers'],
    description: 'Collect DM stickers into private impeccable packs of 60',
    usage: '.autopacksticker on|off|list [number]|status',
    ownerOnly: true,
    privateOnly: true,
    captureIncomingSticker,
    async execute(socket, message, args, context) {
      if (!isOwnerPrivateCommand(socket, message, context)) {
        return context.reply('🔒 This command is for the owner in a private DM only.');
      }
      const action = (args[0] || 'status').toLowerCase();
      try {
        if (action === 'on' || action === 'off') {
          const state = await serial(async () => {
            const current = readState();
            current.enabled = action === 'on';
            if (action === 'on') current.ownerJid = context.from;
            saveState(current);
            if (action === 'on') await notifyCompleted(socket, current);
            return current;
          });
          return context.reply(
            state.enabled
              ? `✅ Sticker collection is ON. Incoming DMs will fill *${PACK_NAME}* packs (60 each).`
              : '⏸️ Sticker collection is OFF. Your saved packs remain available.',
          );
        }
        if (action === 'status' || (action === 'list' && !args[1])) {
          const state = await serial(() => readState());
          if (action === 'status') {
            const last = state.packs[state.packs.length - 1];
            return context.reply(
              `📦 *${PACK_NAME}* collection: ${state.enabled ? 'ON' : 'OFF'}\n` +
                `Packs: ${state.packs.length} | Current: ${last && !last.completedAt ? `${packLabel(last.number)} (${last.stickers.length}/60)` : 'none'}`,
            );
          }
          if (!state.packs.length)
            return context.reply('📦 No saved packs yet. Use *.autopacksticker on* to start.');
          const lines = state.packs.map(
            (pack) =>
              `${pack.number}. *${packLabel(pack.number)}* — ${pack.stickers.length}/60 ${pack.completedAt ? '✅ complete' : '🟡 collecting'}`,
          );
          return context.reply(
            `📦 *Saved sticker packs*\n${lines.join('\n')}\n\nUse *.autopacksticker list 1* to receive a pack.`,
          );
        }
        if (action === 'list' && /^[1-9]\d*$/.test(args[1]) && !args[2]) {
          const number = Number(args[1]);
          const pack = await serial(() => {
            const state = readState();
            const selected = state.packs[number - 1];
            if (!selected || selected.number !== number) return null;
            return JSON.parse(JSON.stringify(selected));
          });
          if (!pack)
            return context.reply(
              '❌ That pack number does not exist. Use *.autopacksticker list*.',
            );
          await sendSavedPack(socket, context.from, pack);
          return;
        }
        return context.reply('Use *.autopacksticker on*, *off*, *status*, *list*, or *list 1*.');
      } catch (error) {
        console.error('[autopacksticker]', error);
        return context.reply(`❌ Sticker pack error: ${error.message}`);
      }
    },
  },

  // ---- .autoreact (ar) ----
  {
    name: 'autoreact',
    aliases: ['ar', 'reactauto', 'msgreact'],
    description: 'Configure automatic message reactions',
    usage: '.autoreact off | bot | all | dms | groups | both | random | <emoji> | status',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const raw = args.join(' ').trim();
        const option = raw.toLowerCase();
        if (!raw || option === 'status') {
          return extra.reply(formatStatus(load()));
        }
        if (option === 'off') {
          save({
            enabled: false,
          });
          return extra.reply('❌ Auto-React disabled.');
        }
        if (option === 'bot' || option === 'all') {
          const settings = save({
            mode: option,
            enabled: true,
          });
          return extra.reply(
            `✅ Auto-React enabled: *${settings.mode === 'bot' ? 'bot commands only' : 'all messages'}*.`,
          );
        }
        if (option === 'dms' || option === 'groups' || option === 'both') {
          const settings = save({
            target: option,
            enabled: true,
          });
          const label =
            settings.target === 'dms'
              ? 'DMs'
              : settings.target === 'groups'
                ? 'groups'
                : 'DMs and groups';
          return extra.reply(`✅ Auto-React enabled for *${label}*.`);
        }
        if (option === 'random') {
          // Random and fixed reactions are mutually exclusive at runtime. The
          // saved fixed emoji remains available as the fixed-mode fallback.
          save({
            randomMode: true,
            enabled: true,
          });
          return extra.reply('✅ Auto-React enabled with random emojis.');
        }
        const emoji = extractSingleEmoji(raw);
        if (emoji) {
          // Selecting a fixed emoji intentionally exits random mode, while
          // preserving enabled/source/target configuration.
          save({
            fixedEmoji: emoji,
            randomMode: false,
          });
          return extra.reply(`✅ Fixed Auto-React emoji set to ${emoji}. Random mode turned OFF.`);
        }
        return extra.reply(
          '⚠️ *Auto-React usage*\n\n' +
            '.autoreact off\n.autoreact bot\n.autoreact all\n' +
            '.autoreact dms\n.autoreact groups\n.autoreact both\n' +
            '.autoreact random\n.autoreact <emoji>\n.autoreact status',
        );
      } catch (error) {
        console.error('[autoreact cmd] error:', error);
        return extra.reply('❌ Error configuring Auto-React.');
      }
    },
  },

  // ---- .autoread (read) ----
  {
    name: 'autoread',
    aliases: ['read', 'autoreadmsgs', 'readmsgs'],
    description: 'Auto-read incoming messages (off / pm / gc / all / contacts)',
    usage: '.autoread <off | pm | gc | all | contacts>',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    shouldAutoRead,
    readMessageIfEnabled,
    currentMode,
    async execute(sock, msg, args, extra) {
      try {
        const opt = (args[0] || '').toLowerCase();
        if (!opt) {
          return extra.reply(`${LABELS[currentMode()]}\n${autoreadUSAGE}`);
        }
        if (!MODES.includes(opt)) {
          return extra.reply(autoreadUSAGE);
        }
        database.setBotSetting(KEY, opt);
        if (extra.react) await extra.react(opt === 'off' ? '❌' : '✅').catch(() => {});
        return extra.reply(LABELS[opt]);
      } catch (error) {
        console.error('[autoread]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        return extra.reply(`❌ ${error.message}`);
      }
    },
  },

  // ---- .autorecording (ari) ----
  {
    name: 'autorecording',
    aliases: ['ari', 'autorecord', 'record', 'fakerecording'],
    description:
      'Show fake audio-recording presence - pm = PM only, gc = groups only, all = both, off = disabled',
    usage: '.autorecording pm|gc|all|off',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      return runPresenceCommand({
        name: 'autorecording',
        mode: 'recording',
        args,
        extra,
        emoji: '🎙️',
        label: 'Auto Recording',
      });
    },
  },

  // ---- .autorecordtype (art) ----
  {
    name: 'autorecordtype',
    aliases: ['art', 'recordtype', 'fakerecordtype', 'recordtyping'],
    description:
      'Show fake recording-then-typing presence - pm = PM only, gc = groups only, all = both, off = disa...',
    usage: '.autorecordtype pm|gc|all|off',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      return runPresenceCommand({
        name: 'autorecordtype',
        mode: 'recordtype',
        args,
        extra,
        emoji: '🎙️⌨️',
        label: 'Auto Record+Type',
      });
    },
  },

  // ---- .autostatusemoji (ase) ----
  {
    name: 'autostatusemoji',
    aliases: ['ase', 'statusemoji', 'statusemoji3'],
    description: 'Set the emoji(s) used for status reactions',
    usage: '.autostatusemoji | <single emoji> | random on/off',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const settings = autogroupstatusemojiLoadSettings();
        const raw = args.join(' ').trim();
        const opt = (args[0] || '').toLowerCase();
        // ── random on/off ──
        if (opt === 'random') {
          const val = (args[1] || '').toLowerCase();
          if (val === 'on') {
            if (!settings.emojiPool.length)
              return extra.reply('⚠️ Set a pool first: .autostatusemoji 💙 ✅ 💕 💞 🥰');
            settings.randomEmoji = true;
            autogroupstatusemojiSaveSettings(settings);
            return extra.reply(
              `🎲 *Random emoji reaction ON*\nPool: ${settings.emojiPool.join('  ')}`,
            );
          }
          if (val === 'off') {
            settings.randomEmoji = false;
            autogroupstatusemojiSaveSettings(settings);
            return extra.reply('🎲 *Random emoji reaction OFF*');
          }
          return extra.reply('⚠️ Use: .autostatusemoji random on/off');
        }
        // ── no args: show current settings ──
        if (!raw) {
          return extra.reply(
            `🎭 *AUTOSTATUSEMOJI SETTINGS*\n━━━━━━━━━━━━\n` +
              `Fixed emoji: *${settings.emoji}*\n` +
              `Random mode: *${settings.randomEmoji ? '🟢 ON' : '🔴 OFF'}*\n` +
              `Pool: ${settings.emojiPool.length ? settings.emojiPool.join('  ') : '(none)'}\n` +
              `━━━━━━━━━━━━\n` +
              ` ✧ .autostatusemoji 💙 ✅ 💕 💞 🥰  → random pool\n` +
              ` ✧ .autostatusemoji 💙              → single fixed emoji\n` +
              ` ✧ .autostatusemoji random on/off`,
          );
        }
        // ── Extract all emojis from input (any separator works)
        // This reliably handles: "💙,✅,💕" / "💙 ✅ 💕" / "💙✅💕" etc.
        const pool = extractEmojis(raw);
        if (!pool.length) {
          return extra.reply('⚠️ No valid emojis found.\nExample: .autostatusemoji 💙 ✅ 💕 💞 🥰');
        }
        if (pool.length === 1) {
          // Single emoji → fixed mode, random OFF
          settings.emoji = pool[0];
          settings.randomEmoji = false;
          autogroupstatusemojiSaveSettings(settings);
          return extra.reply(`✅ *React emoji set to:* ${pool[0]}\n_(Random mode turned OFF)_`);
        }
        // Multiple emojis → pool mode, random ON
        settings.emojiPool = pool;
        settings.randomEmoji = true;
        autogroupstatusemojiSaveSettings(settings);
        return extra.reply(
          `✅ *Emoji pool set & random mode ON*\n` +
            `Pool (${pool.length}): ${pool.join('  ')}\n\n` +
            `Each status will react with a random emoji from this list.`,
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .autostatusreact (asr) ----
  {
    name: 'autostatusreact',
    aliases: ['asr', 'statusreact', 'reactstatus'],
    description: 'Auto-react to WhatsApp statuses',
    usage: '.autostatusreact <on/off/get>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const settings = autogroupstatusemojiLoadSettings();
        const opt = (args[0] || '').toLowerCase();
        if (opt === 'on') {
          settings.react = true;
          autogroupstatusemojiSaveSettings(settings);
          const emojiInfo =
            settings.randomEmoji && settings.emojiPool.length
              ? `🎲 Random pool: ${settings.emojiPool.join('  ')}`
              : `Emoji: ${settings.emoji}`;
          return extra.reply(`💙 *Status React turned ON*\n${emojiInfo}`);
        }
        if (opt === 'off') {
          settings.react = false;
          autogroupstatusemojiSaveSettings(settings);
          return extra.reply('❌ *Status React turned OFF*');
        }
        if (opt === 'get') {
          return extra.reply(
            `${settings.react ? '💙' : '❌'} React: *${settings.react ? 'ON' : 'OFF'}*`,
          );
        }
        return extra.reply('⚠️ Use .autostatusreact <on/off/get>');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .autostatusview (asv) ----
  {
    name: 'autostatusview',
    aliases: ['asv', 'viewstatus', 'statusview', 'viewstatuses'],
    description: 'Auto-view WhatsApp statuses',
    usage: '.autostatusview <on/off/get>',
    ownerOnly: true,
    async execute(sock, msg, args = [], extra) {
      try {
        const opt = String(args[0] || '').toLowerCase();
        const enabled = !!database.getBotSetting('autoStatusView');
        if (!opt) {
          return extra.reply(
            `${statusLine(enabled)}\n` +
              ` ✧ autostatusview on\n ✧ autostatusview off\n ✧ autostatusview get`,
          );
        }
        if (opt === 'on') {
          database.setBotSetting('autoStatusView', true);
          const stealthNote = stealthMode.isEnabled()
            ? '\n⚠️ Stealth mode is ON and blocks read receipts. Run .stealth off for statuses to be marked viewed.'
            : '';
          return extra.reply(`👁️ *Auto Status View turned ON*${stealthNote}`);
        }
        if (opt === 'off') {
          database.setBotSetting('autoStatusView', false);
          return extra.reply('👁️ *Auto Status View turned OFF*');
        }
        if (opt === 'get') {
          return extra.reply(statusLine(enabled));
        }
        return extra.reply('⚠️ Use .autostatusview <on/off/get>');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .autotyping (aut) ----
  {
    name: 'autotyping',
    aliases: ['aut', 'autotext', 'faketyping', 'typingpresence'],
    description:
      'Show fake typing presence - pm = PM only, gc = groups only, all = both, off = disabled',
    usage: '.autotyping pm|gc|all|off',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      return runPresenceCommand({
        name: 'autotyping',
        mode: 'typing',
        args,
        extra,
        emoji: '⌨️',
        label: 'Auto Typing',
      });
    },
  },

  // ---- .autovv (auv) ----
  {
    name: 'autovv',
    aliases: ['auv', 'antivv', 'antiviewonce', 'antivo', 'viewonceauto'],
    description: 'Automatically send detected view-once media to the owner or source chat',
    usage: '.autovv Usage: .autovv <on|off|private|public>',
    ownerOnly: true,
    async execute(_sock, _msg, args = [], extra = {}) {
      if (!extra.isOwner) return extra.reply(database.MESSAGES.ownerOnly);
      const action = String(args[0] || '')
        .trim()
        .toLowerCase();
      try {
        if (action === 'on') {
          setAutoViewOnceEnabled(true);
          return extra.reply(`✅ Auto view-once is *ON* (delivery: *${getDeliveryMode()}*).`);
        }
        if (action === 'off') {
          setAutoViewOnceEnabled(false);
          return extra.reply('✅ Auto view-once is *OFF*.');
        }
        if (action === 'private' || action === 'public') {
          setDeliveryMode(action);
          setAutoViewOnceEnabled(true);
          const destination = action === 'private' ? "the owner's DM" : 'the same chat';
          return extra.reply(
            `✅ Auto view-once is *ON*; detected media will be sent to ${destination}.`,
          );
        }
        if (!action) {
          const enabled = getAutoViewOnceEnabled();
          return extra.reply(
            `Auto view-once: *${enabled ? 'ON' : 'OFF'}* (delivery: *${getDeliveryMode()}*).\n${autovvUSAGE}`,
          );
        }
        return extra.reply(autovvUSAGE);
      } catch (error) {
        console.error('[autovv] Could not save settings:', error.message || error);
        return extra.reply('❌ Could not save the auto view-once setting.');
      }
    },
  },

  // ---- .bio ----
  {
    name: 'bio',
    aliases: ['autobio', 'setabout', 'setbio', 'aboutnote'],
    description: 'Read or set the About note, optionally rotating on a schedule',
    usage: '.bio | .bio <text> | .bio on | .bio info',
    DEFAULT_INTERVAL_SEC: 21600,
    MAX_FAILURES: 3,
    MAX_INTERVAL_SEC: 604800,
    MAX_POOL: 20,
    MIN_INTERVAL_SEC: 900,
    groupOnly: false,
    ownerOnly: true,
    // internals, exported for index.js and for tests
    initializeAutoBio,
    arm,
    clearTimer,
    loadState,
    saveState: bioSaveState,
    loadPool,
    savePool,
    rotate,
    DEFAULT_POOL,
    async execute(sock, msg, args, extra = {}) {
      const reply = extra.reply;
      const botNumber = botNumberOf(sock);
      const raw = Array.isArray(args) ? args.join(' ') : String(args || '');
      const input = raw.trim();
      const state = loadState(botNumber);
      const pool = loadPool(botNumber);
      // ── dashboard
      if (!input) {
        const live = await currentAbout(sock);
        const lines = ['⚡ *JUNE-X AUTO BIO*', ''];
        if (state.enabled) {
          lines.push('🟢 *ENABLED*');
        } else if (state.failures >= MAX_FAILURES) {
          lines.push('🔴 *DISABLED* (paused after repeated failures)');
          if (state.lastError) lines.push(`_${state.lastError}_`);
        } else {
          lines.push('🔴 *DISABLED*');
        }
        lines.push('────────────────────', '📝 *WHATSAPP ABOUT*');
        lines.push(live?.text ? `_"${live.text}"_` : '_nothing set_');
        lines.push('', '🔄 *AUTOBIO*');
        lines.push(`State      : ${state.enabled ? 'on' : 'off'}`);
        lines.push(`Interval   : ${humanInterval(state.intervalSec)}`);
        lines.push(`Pool       : ${pool.length} ${pool.length === 1 ? 'entry' : 'entries'}`);
        lines.push(
          `Next run   : ${state.enabled && state.nextRunAt ? `in ${humanUntil(state.nextRunAt - Date.now())}` : '—'}`,
        );
        lines.push('────────────────────');
        lines.push('◦ `.bio on` / `.bio off`', '◦ `.bio now`', '◦ `.bio info`');
        lines.push('', '_Type `.bio info` for the full guide._');
        return reply(lines.join('\n'));
      }
      const lower = input.toLowerCase();
      // ── info
      if (lower === 'info' || lower === 'help') {
        return reply(
          [
            '📖 *AUTO BIO — GUIDE*',
            '',
            '*APPEARANCE*',
            '`.bio <text>` — set your About',
            '`.bio <text> 8h` — set with a duration',
            '`.bio clear` — remove your About',
            '',
            '*ROTATION*',
            '`.bio on` / `.bio off`',
            '`.bio now` — rotate immediately',
            '`.bio every 6h` — interval (15m–7d)',
            '',
            '*POOL*',
            '`.bio add <text>` — add an entry',
            '`.bio remove <n>` — remove entry n',
            '`.bio pool` — list entries',
            '`.bio reset` — restore defaults',
            '',
            `_Entries are ${50} characters max and always expire after 24 hours._`,
          ].join('\n'),
        );
      }
      // ── rotation on / off
      if (lower === 'on' || lower === 'enable') {
        if (!pool.length) {
          return reply(
            '⚠️ *The pool is empty.*\n\n' + '_Add entries first:_ `.bio add Free to chat`',
          );
        }
        const nextState = {
          ...state,
          enabled: true,
          failures: 0,
          lastError: null,
          nextRunAt: Date.now() + state.intervalSec * 1000,
        };
        bioSaveState(botNumber, nextState);
        arm(sock);
        return reply(
          `✅ *AutoBio on.*\n\n` +
            `_First rotation in ${humanInterval(state.intervalSec)}._\n` +
            `_Pool: ${pool.length} ${pool.length === 1 ? 'entry' : 'entries'}._\n\n` +
            '_Your About is untouched until then._',
        );
      }
      if (lower === 'off' || lower === 'disable') {
        clearTimer();
        bioSaveState(botNumber, {
          ...state,
          enabled: false,
          nextRunAt: 0,
        });
        return reply('🛑 *AutoBio off.*\n\n_Your About keeps its current value._');
      }
      // ── rotate now
      if (lower === 'now' || lower === 'rotate') {
        const result = await rotate(sock, botNumber, 'manual .bio now');
        if (result.ok) {
          return reply(`🔄 *Rotated.*\n\n_"${result.text}"_\n\n_Expires in 24 hours._`);
        }
        if (result.kind === 'empty') {
          return reply(`⚠️ *${result.detail}*\n\n_Add one with_ \`.bio add <text>\``);
        }
        if (result.kind === 'busy') {
          return reply('⏳ *A rotation is already running.*\n\n_Try again in a moment._');
        }
        return reply(
          `❌ *Rotation failed.*\n\n_${result.detail}_\n\n` + '_Your About was not changed._',
        );
      }
      // ── pool listing
      if (lower === 'pool') {
        if (!pool.length) {
          return reply('📋 *Pool is empty.*\n\n_Add entries:_ `.bio add Free to chat`');
        }
        const body = pool
          .map((entry, i) => {
            const marker = state.enabled && i === state.index % pool.length ? ' ←' : '';
            return `${i + 1}. ${entry}${marker}`;
          })
          .join('\n');
        return reply(
          `📋 *POOL* (${pool.length}/${MAX_POOL})\n\n${body}\n\n_← marks the next entry._`,
        );
      }
      // ── add / remove
      if (lower.startsWith('add ')) {
        const entry = input.slice(4).trim();
        if (!entry) return reply('❌ *Give some text.*\n\n_`.bio add Free to chat`_');
        if (entry.length > 50) {
          return reply(`❌ *Too long.*\n\n_${entry.length} characters, the limit is 50._`);
        }
        if (pool.length >= MAX_POOL) {
          return reply(`❌ *The pool is full.*\n\n_Maximum is ${MAX_POOL} entries._`);
        }
        if (pool.includes(entry)) {
          return reply(`❌ *Already in the pool.*\n\n_"${entry}"_`);
        }
        const nextPool = [...pool, entry];
        savePool(botNumber, nextPool);
        return reply(
          `✅ *Added.*\n\n_"${entry}"_\n\n_Pool: ${nextPool.length}/${MAX_POOL}._\n` +
            '_Your About has not changed._',
        );
      }
      if (lower.startsWith('remove ')) {
        const n = Number(input.slice(7).trim());
        if (!Number.isInteger(n) || n < 1 || n > pool.length) {
          return reply(`❌ *Pick a number between 1 and ${pool.length}.*\n\n_See_ \`.bio pool\``);
        }
        const removed = pool[n - 1];
        const nextPool = pool.filter((_, i) => i !== n - 1);
        savePool(botNumber, nextPool);
        const nextIndex = state.index >= nextPool.length ? 0 : state.index;
        bioSaveState(botNumber, {
          ...state,
          index: nextIndex,
        });
        return reply(`🗑️ *Removed.*\n\n_"${removed}"_\n\n_Pool: ${nextPool.length} left._`);
      }
      // ── interval
      if (lower.startsWith('every ')) {
        const seconds = parseInterval(input.slice(6).trim());
        if (seconds === null) {
          return reply(
            '❌ *Give an interval.*\n\n_Examples:_ `.bio every 30m`, `.bio every 6h`, `.bio every 1d`',
          );
        }
        if (seconds < MIN_INTERVAL_SEC) {
          return reply(
            `❌ *Too frequent.*\n\n_Minimum is ${humanInterval(MIN_INTERVAL_SEC)} ` +
              '— each rotation is a server write._',
          );
        }
        if (seconds > MAX_INTERVAL_SEC) {
          return reply(`❌ *Too long.*\n\n_Maximum is ${humanInterval(MAX_INTERVAL_SEC)}._`);
        }
        const nextState = {
          ...state,
          intervalSec: seconds,
          nextRunAt: state.enabled ? Date.now() + seconds * 1000 : 0,
        };
        bioSaveState(botNumber, nextState);
        if (state.enabled) arm(sock);
        return reply(`✅ *Interval set to ${humanInterval(seconds)}.*`);
      }
      // ── reset
      if (lower === 'reset') {
        clearTimer();
        savePool(botNumber, [...DEFAULT_POOL]);
        bioSaveState(botNumber, defaultState());
        return reply(
          '♻️ *Reset to defaults.*\n\n' +
            `_Pool restored to ${DEFAULT_POOL.length} entries, interval ${humanInterval(DEFAULT_INTERVAL_SEC)}._\n` +
            '_AutoBio is **off** — turn it on with_ `.bio on`',
        );
      }
      // ── clear the About
      if (lower === 'clear') {
        if (!aboutCmd?.writeAbout) {
          return reply('❌ *The about module is unavailable.*');
        }
        try {
          await aboutCmd.writeAbout(sock, '', 0);
        } catch (err) {
          return reply(`❌ *Could not clear.*\n\n_${err?.message || err}_`);
        }
        const after = await currentAbout(sock);
        if (after.ok && !after.text) {
          return reply('✅ *About cleared.*');
        }
        return reply('⚠️ *Sent, but could not confirm.*\n\n_Check the console._');
      }
      // ── manual set
      if (!aboutCmd?.writeAbout) {
        return reply('❌ *The about module is unavailable.*');
      }
      // trailing duration token, if any
      const durMatch = input.match(
        /(?:^|\s)(\d+)\s*(m|min|mins|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)$/i,
      );
      let bodyText = input;
      let seconds = 86400;
      if (durMatch) {
        const parsed = parseInterval(durMatch[1] + durMatch[2]);
        if (parsed) {
          seconds = parsed;
          bodyText = input.slice(0, durMatch.index).trim();
        }
      }
      if (bodyText.length > 50) {
        return reply(
          `❌ *Too long.*\n\n_${bodyText.length} characters, the limit is 50._\n` +
            `_Trim ${bodyText.length - 50} and try again._`,
        );
      }
      try {
        await aboutCmd.writeAbout(sock, bodyText, seconds);
      } catch (err) {
        const code = err?.code || 'unverified';
        if (code === 'rejected') {
          return reply(
            `❌ *WhatsApp rejected it.*\n\n_${err?.message || 'unknown'}_\n\n_Nothing changed._`,
          );
        }
        return reply(
          `⚠️ *Could not verify.*\n\n_${err?.message || 'unknown'}_\n\n_Nothing confirmed._`,
        );
      }
      const after = await currentAbout(sock);
      if (!after.ok) {
        return reply(`✅ *Sent:* _${bodyText}_\n\n_Could not read it back to confirm._`);
      }
      if (after.text !== bodyText) {
        return reply(
          `⚠️ *Sent, but the read-back differs.*\n\n` +
            `*Sent:* _${bodyText}_\n*Stored:* _${after.text || '(empty)'}_`,
        );
      }
      // A manual change resets the rotation countdown so a scheduled
      // rotation cannot clobber it moments later.
      if (state.enabled) {
        bioSaveState(botNumber, {
          ...state,
          nextRunAt: Date.now() + state.intervalSec * 1000,
          failures: 0,
        });
        arm(sock);
      }
      return reply(
        `✅ *About set and confirmed.*\n\n_"${bodyText}"_\n\n` +
          `*Expires in ${humanInterval(seconds)}  ·  ${bodyText.length}/50 characters*` +
          (state.enabled ? '\n_Countdown reset._' : ''),
      );
    },
  },

  // ---- .block (bloc) ----
  {
    name: 'block',
    aliases: ['bloc', 'blockuser', 'banuser'],
    description: 'Block one or more users (mention, reply, or phone number)',
    usage: '.block @user | .block 254140480956 | reply to a user with .block',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const targets = new Set();
        // Mentions
        for (const m of ctx?.mentionedJid || []) {
          const jid = toWhatsappNetJid(m);
          if (jid) targets.add(jid);
        }
        // Reply
        if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          const jid = toWhatsappNetJid(ctx.participant);
          if (jid) targets.add(jid);
        }
        // Phone-number args
        for (const tok of args) {
          const clean = tok.replace(/,+$/, '').trim();
          if (looksLikePhone(clean)) {
            const jid = phoneToJid(clean);
            if (jid) targets.add(jid);
          }
        }
        if (targets.size === 0) {
          return extra.reply(
            '❌ Please mention a user, reply to a user, or provide a phone number.\n\n' +
              'Examples:\n' +
              '• `.block @user`\n' +
              '• `.block 254140480956`\n' +
              '• Reply to a user with `.block`',
          );
        }
        const ok = [];
        const fail = [];
        for (const jid of targets) {
          try {
            await sock.updateBlockStatus(jid, 'block');
            ok.push(jid);
          } catch (e) {
            fail.push({
              jid,
              err: e.message,
            });
          }
        }
        let text = '';
        if (ok.length) {
          text +=
            `✅ *Blocked (${ok.length}):*\n` + ok.map((j) => `• @${j.split('@')[0]}`).join('\n');
        }
        if (fail.length) {
          if (text) text += '\n\n';
          text +=
            `❌ *Failed (${fail.length}):*\n` +
            fail.map((f) => `• @${f.jid.split('@')[0]} — ${f.err}`).join('\n');
        }
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: [...ok, ...fail.map((f) => f.jid)],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[block] error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .broadcast (bc) ----
  {
    name: 'broadcast',
    aliases: ['bc', 'broadcastmsg', 'sendall'],
    description: 'Broadcast message to all chats',
    usage: '.broadcast <message>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          return extra.reply(
            '❌ Usage: .broadcast <message>\n\nExample: .broadcast Hello everyone!',
          );
        }
        const message = args.join(' ');
        const chats = await sock.groupFetchAllParticipating();
        const groups = Object.values(chats);
        let success = 0;
        let failed = 0;
        for (const group of groups) {
          try {
            await sock.sendMessage(group.id, {
              text: `\n${message}\n\n> ©June`,
            });
            success++;
          } catch (e) {
            failed++;
          }
        }
        await extra.reply(`✅ Broadcast complete!\n\n✅ Success: ${success}\n❌ Failed: ${failed}`);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .calllink (cal) ----
  {
    name: 'calllink',
    aliases: ['cal', 'voicelink', 'videocalllink', 'wacall', 'makecalllink'],
    description: 'Create a WhatsApp voice or video call link',
    usage: '.calllink [voice|video] [HH:MM | YYYY-MM-DD HH:MM]',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      if (typeof sock.createCallLink !== 'function') {
        return extra.reply(
          '❌ `createCallLink` is not available on this Baileys build. Need 7.0.0-rc14 or newer.',
        );
      }
      const tokens = [...(args || [])];
      let type = parseType(tokens[0]);
      if (type) tokens.shift();
      else type = 'audio';
      const tz = database.getTimeZone();
      let startTime = null;
      try {
        startTime = parseStart(tokens, tz);
      } catch (parseError) {
        return extra.reply(
          `📞 *Call Link*\n\n${parseError.message}\n\n` +
            `Usage:\n` +
            `  .calllink\n` +
            `  .calllink video\n` +
            `  .calllink voice 18:30\n` +
            `  .calllink video 2026-08-15 19:00`,
        );
      }
      try {
        if (extra.react) await extra.react('📞').catch(() => {});
        const event = startTime
          ? {
              startTime,
            }
          : undefined;
        const token = await sock.createCallLink(type, event);
        const url = toCallUrl(type, token);
        if (!url) throw new Error('WhatsApp did not return a call token.');
        const kind = type === 'video' ? 'Video' : 'Voice';
        let text =
          `┏━━『 CALL LINK 』━━\n\n` + `➥ Type      ➜ ${kind}\n` + `➥ Link      ➜ ${url}\n`;
        if (startTime) {
          text += `➥ Starts    ➜ ${formatInZone(startTime, tz)}\n`;
          text += `➥ Timezone  ➜ ${tz}\n`;
        }
        text += `\n┗━━━━━━━━━━━━━━━━`;
        let sent = false;
        try {
          const { sendButtons } = require('../../utils/juneButtons');
          await sendButtons(
            sock,
            extra.from,
            {
              text,
              footer: `> Powered by ${database.getBotSetting('botName') || 'June-X Ultra'}`,
              buttons: [
                {
                  name: 'cta_url',
                  buttonParamsJson: JSON.stringify({
                    display_text: `📞 Join ${kind} Call`,
                    url,
                  }),
                },
                {
                  name: 'cta_copy',
                  buttonParamsJson: JSON.stringify({
                    display_text: '📋 Copy Link',
                    copy_code: url,
                  }),
                },
              ],
            },
            {
              quoted: msg,
            },
          );
          sent = true;
        } catch (_) {}
        if (!sent) {
          await extra.reply(text);
        }
        if (extra.react) await extra.react('✅').catch(() => {});
      } catch (error) {
        console.error('[calllink]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        await extra.reply(`❌ Could not create call link: ${error.message}`);
      }
    },
  },

  // ---- .cat ----
  {
    name: 'cat',
    aliases: ['rf', '$', 'shell', 'readfile'],
    description: 'Display the contents of a file',
    usage: '.cat <filename>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      if (!args || args.length === 0) {
        return extra.reply('📄 Usage: *.cat <filename>*\nExample: `.cat package.json`');
      }
      const requestedPath = args.join(' ').trim();
      try {
        // Resolve path relative to project root, prevent path traversal outside root
        const resolved = path.resolve(catROOT, requestedPath);
        if (!resolved.startsWith(catROOT)) {
          return extra.reply('🚫 Access denied: path is outside the project directory.');
        }
        if (!fs.existsSync(resolved)) {
          return extra.reply(`❌ File not found: \`${requestedPath}\``);
        }
        const stat = fs.statSync(resolved);
        if (stat.isDirectory()) {
          // List directory contents instead
          const entries = fs.readdirSync(resolved);
          const listing = entries
            .map((e) => {
              const full = path.join(resolved, e);
              const isDir = fs.statSync(full).isDirectory();
              return isDir ? `📁 ${e}/` : `📄 ${e}`;
            })
            .join('\n');
          const relPath = path.relative(catROOT, resolved) || '.';
          return await sock.sendMessage(
            chatId,
            {
              text: `📂 *Directory: ${relPath}*\n\n${listing || '(empty)'}`,
            },
            {
              quoted: msg,
            },
          );
        }
        const sizeKB = (stat.size / 1024).toFixed(1);
        if (stat.size > 500 * 1024) {
          return extra.reply(`❌ File too large (${sizeKB} KB). Max allowed is 500 KB.`);
        }
        const content = fs.readFileSync(resolved, 'utf8');
        const relPath = path.relative(catROOT, resolved);
        const ext = path.extname(resolved).slice(1);
        const header = `📄 *${relPath}* _(${sizeKB} KB)_`;
        const codeBlock = `\`\`\`${ext}\n${content}\n\`\`\``;
        await sock.sendMessage(
          chatId,
          {
            text: `${header}\n\n${codeBlock}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[cat] error:', err);
        await extra.reply(`🚫 Error: ${err.message}`);
      }
    },
  },

  // ---- .channelstatus (chs) ----
  {
    name: 'channelstatus',
    aliases: ['chs', 'chstatus', 'cstatus', 'postchannelstatus', 'channelpost'],
    description: 'Post replied-to text or media as a WhatsApp channel status',
    usage:
      '.chs Use .cstatus <channel JID/link> <text...> to post text directly, or reply to text/media and use .cstatus [channel JID/link] [caption]. If no channel is provided, the command uses the channel configured with .sn. Example: .cstatus 120363123456789012@newsletter Hello from the bot!',
    adminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      const from = extra.from || msg.key?.remoteJid || '';
      try {
        const resolved = resolveQuoted(msg);
        if (typeof sock.sendChannelStatus !== 'function') {
          return extra.reply(
            '❌ `sendChannelStatus` is not available in the active Baileys package. The published `junexbaileys@1.0.6` does not include this method; install a JuneX-Baileys build that exposes it, then restart the bot.',
          );
        }
        const { target: channelInput, caption: extraCaption } = splitTargetAndCaption(args);
        const channelJid = await resolveChannelJid(sock, channelInput, from);
        if (!/^[^\s@]+@newsletter$/i.test(channelJid)) {
          return extra.reply(
            `❌ No valid channel JID was found. Configure one with ".setnewsletter <channel JID>" or provide a channel JID/link.\n\n${channelstatusUSAGE}`,
          );
        }
        const quoted = resolved ? channelstatusUnwrapMessage(resolved.quotedMessage) : null;
        const media = quoted ? getMedia(quoted) : null;
        let content;
        if (media) {
          const data = await collectMedia(media.message, media.type);
          const caption = mergeCaption(media.message.caption || readText(quoted), extraCaption);
          content = {
            [media.contentKey]: data,
            mimetype: media.mimetype || media.message.mimetype,
          };
          if (caption) content.caption = caption;
          if (media.type === 'audio') content.ptt = !!media.message.ptt;
        } else {
          const text = mergeCaption(quoted ? readText(quoted) : '', extraCaption);
          if (!text) {
            return extra.reply(
              `❌ Provide text after the channel JID, or reply to supported text/media and optionally add a caption.\n\n${channelstatusUSAGE}`,
            );
          }
          content = {
            text,
          };
        }
        await sock.sendChannelStatus(channelJid, content);
        return extra.reply(`✅ Posted as a channel status to ${channelJid}.`);
      } catch (error) {
        console.error('[channelstatus] post failed:', error);
        return extra.reply(`❌ Channel status failed: ${error.message || error}`);
      }
    },
  },

  // ---- .creategc (crg) ----
  {
    name: 'creategc',
    aliases: ['crg', 'creategroup', 'newgroup', 'newgc'],
    description:
      'Premium group creator - smart phone detection, interactive local-number resolution',
    usage: '.creategc <name> [numbers] [--desc text] [--msg text] [--lock] [--admin] [--random N]',
    async execute(sock, msg, args, extra) {
      const { reply, react, from, sender } = extra;
      if (!args.length) {
        return reply(
          `📱 *creategc v4 — Premium Group Creator*\n\n` +
            `*Basic:*\n` +
            `• \`.creategc Isaac\` — empty group\n` +
            `• \`.creategc Isaac +2348012345678,+254712345678\` — with members\n` +
            `• Reply to VCF: \`.creategc Isaac\`\n\n` +
            `*Flags:*\n` +
            `• \`--desc <text>\` — set group description\n` +
            `• \`--msg <text>\` — send welcome message\n` +
            `• \`--lock\` — only admins can send\n` +
            `• \`--admin\` — promote all added members\n` +
            `• \`--random N\` — pick N random members from VCF\n\n` +
            `*Smart phone handling:*\n` +
            `Numbers with a country code (+234, 254, +44...) are processed automatically.\n` +
            `Local numbers (07xxx, 08xxx) trigger an interactive prompt — no flag needed!`,
        );
      }
      const flags = parseFlags(args);
      if (!flags.name) return reply('❌ Group name is required.\nUsage: `.creategc <name>`');
      try {
        await react('⏳');
        const quoted =
          msg.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
          msg.message?.imageMessage?.contextInfo?.quotedMessage ||
          msg.message?.videoMessage?.contextInfo?.quotedMessage;
        // ── Collect & classify all numbers
        let internationalNums = [];
        let localNums = [];
        let invalidInternationalNums = [];
        // From VCF
        if (quoted?.documentMessage) {
          const doc = quoted.documentMessage;
          const fileName = doc.fileName || '';
          if (fileName.endsWith('.vcf') || doc.mimetype === 'text/vcard') {
            try {
              const stream = await downloadContentFromMessage(doc, 'document');
              const buffer = await streamToBuffer(stream, 5 * 1024 * 1024);
              const parsed = parseVCF(buffer.toString('utf-8'));
              internationalNums.push(...parsed.international);
              localNums.push(...parsed.local);
              invalidInternationalNums.push(...parsed.invalidInternational);
            } catch (_) {
              await reply('⚠️ Could not read VCF — continuing with manual numbers only.');
            }
          }
        }
        // From manual args
        if (flags.numbers) {
          for (const part of flags.numbers.split(',')) {
            const c = classifyNumber(part.trim());
            if (!c) continue;
            if (c.type === 'international') {
              if (!internationalNums.includes(c.number)) internationalNums.push(c.number);
            } else if (c.type === 'invalid_international') {
              if (!invalidInternationalNums.includes(c.number))
                invalidInternationalNums.push(c.number);
            } else {
              if (!localNums.includes(c.raw)) localNums.push(c.raw);
            }
          }
        }
        // Deduplicate
        internationalNums = [...new Set(internationalNums)];
        invalidInternationalNums = [...new Set(invalidInternationalNums)];
        const totalFound =
          internationalNums.length + localNums.length + invalidInternationalNums.length;
        if (totalFound === 0) {
          return reply('❌ No numbers found. Provide numbers directly or reply to a VCF.');
        }
        // ── Scan summary — always shown when numbers exist
        const hasAmbiguity = localNums.length > 0 || invalidInternationalNums.length > 0;
        let resolvedLocals = [];
        if (hasAmbiguity) {
          let invalidSection = '';
          if (invalidInternationalNums.length > 0) {
            const sample = invalidInternationalNums
              .slice(0, 5)
              .map((n) => {
                let matchedCC = '?';
                for (const cc of SORTED_CODES) {
                  if (n.startsWith(cc)) {
                    matchedCC = cc;
                    break;
                  }
                }
                const sub = n.slice(matchedCC.length);
                const [min, max] = COUNTRY_CODES[matchedCC] || ['?', '?'];
                return `  • +${n}  _(+${matchedCC} expects ${min}${min !== max ? `–${max}` : ''} digits, got ${sub.length})_`;
              })
              .join('\n');
            const more =
              invalidInternationalNums.length > 5
                ? `\n  _...and ${invalidInternationalNums.length - 5} more_`
                : '';
            invalidSection = `\n\n*❌ Invalid international (skipped):*\n${sample}${more}`;
          }
          let localSection = '';
          if (localNums.length > 0) {
            const sample = localNums
              .slice(0, 5)
              .map((n) => `  • ${n}`)
              .join('\n');
            const more = localNums.length > 5 ? `\n  _...and ${localNums.length - 5} more_` : '';
            localSection = `\n\n*Sample local numbers:*\n${sample}${more}`;
          }
          await reply(
            `📇 *Found ${totalFound} contact${totalFound !== 1 ? 's' : ''}*\n\n` +
              `✅ *International:*          ${internationalNums.length}\n` +
              `⚠️ *Local/Uncategorised:*    ${localNums.length}\n` +
              `❌ *Invalid International:*  ${invalidInternationalNums.length}` +
              invalidSection +
              (localNums.length > 0
                ? localSection +
                  `\n\n❓ *What should I do with the local numbers?*\n\n` +
                  `1️⃣ Skip them\n` +
                  `2️⃣ Treat as 🇳🇬 Nigeria (+234)\n` +
                  `3️⃣ Treat as 🇰🇪 Kenya (+254)\n` +
                  `4️⃣ 🌍 Other country (I'll ask for the code)\n` +
                  `5️⃣ ❌ Cancel\n\n` +
                  `_Reply with a number within 60 seconds._`
                : `\n\n_Invalid international numbers are automatically skipped. Proceeding..._`),
          );
          if (localNums.length > 0) {
            let choice;
            try {
              choice = await waitForReply(sock, from, sender, 60000);
            } catch (_) {
              await react('⌛');
              return reply('⌛ Timed out waiting for your choice. Operation cancelled.');
            }
            // FIX: use startsWith so replies like "2 nigeria" still match
            const choiceTrimmed = choice.trim();
            if (choiceTrimmed.startsWith('5')) {
              await react('❌');
              return reply('❌ Group creation cancelled.');
            }
            if (choiceTrimmed.startsWith('1')) {
              await reply(
                `⏭️ Skipping ${localNums.length} local number${localNums.length !== 1 ? 's' : ''}.`,
              );
            } else if (choiceTrimmed.startsWith('2') || choiceTrimmed.startsWith('3')) {
              const cc = choiceTrimmed.startsWith('2') ? '234' : '254';
              resolvedLocals = localNums.map((n) => applyCountryCode(n, cc));
              await reply(`🌍 Converting ${localNums.length} local numbers to ${ccLabel(cc)}.`);
            } else if (choiceTrimmed.startsWith('4')) {
              await reply(
                `🌍 *Enter the country calling code* (digits only, no +)\n\n` +
                  `Examples: \`44\` for UK, \`91\` for India, \`1\` for USA\n\n` +
                  `_Reply within 60 seconds._`,
              );
              let customCode;
              try {
                customCode = await waitForReply(sock, from, sender, 60000);
              } catch (_) {
                await react('⌛');
                return reply('⌛ Timed out. Operation cancelled.');
              }
              customCode = customCode.replace(/\D/g, '');
              if (!customCode || customCode.length < 1 || customCode.length > 4) {
                await react('❌');
                return reply('❌ Invalid country code. Operation cancelled.');
              }
              resolvedLocals = localNums.map((n) => applyCountryCode(n, customCode));
              await reply(
                `🌍 Converting ${localNums.length} local numbers to ${ccLabel(customCode)}.`,
              );
            } else {
              await reply(
                `⚠️ Unrecognised choice. Skipping ${localNums.length} local number${localNums.length !== 1 ? 's' : ''} and continuing.`,
              );
            }
          }
        }
        // ── Merge and deduplicate all participants
        let participants = [...new Set([...internationalNums, ...resolvedLocals])];
        // ── Random selection
        if (flags.random && flags.random < participants.length) {
          participants = shuffle(participants).slice(0, flags.random);
          await reply(`🎲 Randomly selected *${participants.length}* contacts.`);
        }
        // ── Country breakdown (display)
        if (participants.length > 0) {
          const ccMap = new Map();
          for (const num of participants) {
            let matched = 'Unknown';
            for (const cc of SORTED_CODES) {
              if (num.startsWith(cc)) {
                matched = cc;
                break;
              }
            }
            ccMap.set(matched, (ccMap.get(matched) || 0) + 1);
          }
          if (ccMap.size > 1) {
            const breakdown = [...ccMap.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([cc, n]) => `  ${ccLabel(cc)}: ${n}`)
              .join('\n');
            await reply(`🌍 *Number breakdown by country:*\n${breakdown}`);
          }
        }
        // ── FIX: warn if proceeding with zero participants
        if (participants.length === 0) {
          await reply('⚠️ No participants to add — creating an empty group with just the bot.');
        }
        // ── WhatsApp validation with progress
        const validParticipants = [];
        const invalidNumbers = [];
        if (participants.length > 0) {
          await reply(
            `🔍 Validating *${participants.length}* number${participants.length !== 1 ? 's' : ''} on WhatsApp...`,
          );
          const CHUNK = 20;
          const total = participants.length;
          let done = 0;
          let lastPct = 0;
          for (let i = 0; i < total; i += CHUNK) {
            const chunk = participants.slice(i, i + CHUNK);
            await Promise.all(
              chunk.map(async (num) => {
                try {
                  const [res] = await sock.onWhatsApp(num);
                  if (res?.exists) validParticipants.push(num + '@s.whatsapp.net');
                  else invalidNumbers.push(num);
                } catch (_) {
                  invalidNumbers.push(num);
                }
              }),
            );
            done += chunk.length;
            const pct = Math.round((done / total) * 100);
            if (pct - lastPct >= 25 || done === total) {
              await reply(`⏳ ${progressBar(done, total)} ${pct}%`);
              lastPct = pct;
            }
            // FIX: small delay between chunks to avoid tripping WA anti-spam
            if (i + CHUNK < total) await sleep(400);
          }
          const failedList = invalidNumbers
            .slice(0, 10)
            .map((n) => `• +${n}`)
            .join('\n');
          const moreLine =
            invalidNumbers.length > 10 ? `\n_...and ${invalidNumbers.length - 10} more_` : '';
          await reply(
            `📊 *Validation Report*\n` +
              `━━━━━━━━━━━━━━━━━\n` +
              `✅ Valid WhatsApp:  *${validParticipants.length}*\n` +
              `❌ Invalid/No WA:   *${invalidNumbers.length}*\n` +
              (invalidNumbers.length > 0 ? `\n*Failed:*\n${failedList}${moreLine}` : ''),
          );
        }
        // ── Create group
        const groupData = await sock.groupCreate(flags.name, validParticipants);
        if (!groupData?.id) throw new Error('Group creation returned invalid data');
        const gid = groupData.id;
        // ── Set description
        if (flags.desc) {
          try {
            await sock.groupUpdateDescription(gid, flags.desc);
          } catch (_) {}
        }
        // ── Set group photo
        let photoSet = false;
        let photoBuffer = null;
        // FIX: cap photo buffer size (5MB) to avoid memory spikes on free-tier hosting
        const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
        if (msg.message?.imageMessage) {
          try {
            const stream = await downloadContentFromMessage(msg.message.imageMessage, 'image');
            let buf = null;
            try { buf = await streamToBuffer(stream, MAX_PHOTO_BYTES); } catch (_) { buf = null; }
            photoBuffer = buf;
          } catch (_) {}
        }
        if (!photoBuffer && quoted?.imageMessage) {
          try {
            const stream = await downloadContentFromMessage(quoted.imageMessage, 'image');
            let buf = null;
            try { buf = await streamToBuffer(stream, MAX_PHOTO_BYTES); } catch (_) { buf = null; }
            photoBuffer = buf;
          } catch (_) {}
        }
        if (photoBuffer) {
          try {
            await sock.updateProfilePicture(gid, photoBuffer);
            photoSet = true;
          } catch (_) {}
        }
        // ── Lock group
        if (flags.lock) {
          try {
            await sock.groupSettingUpdate(gid, 'announcement');
          } catch (_) {}
        }
        // ── Promote admins
        let promotedCount = 0;
        let skippedAdminReq = 0;
        if (flags.admin && validParticipants.length > 0) {
          let toPromote;
          if (flags.adminNumbers.length > 0) {
            toPromote = flags.adminNumbers
              .map((n) => n + '@s.whatsapp.net')
              .filter((j) => validParticipants.includes(j));
            // FIX: track how many requested admins weren't actually in the group
            skippedAdminReq = flags.adminNumbers.length - toPromote.length;
          } else {
            toPromote = validParticipants;
          }
          try {
            await sock.groupParticipantsUpdate(gid, toPromote, 'promote');
            promotedCount = toPromote.length;
          } catch (_) {}
        }
        // ── Invite link
        let groupLink = 'Unable to generate';
        try {
          const code = await sock.groupInviteCode(gid);
          groupLink = `https://chat.whatsapp.com/${code}`;
        } catch (_) {}
        // ── Welcome message
        const welcomeText = flags.msg || `🎉 Welcome to *"${flags.name}"*!\n🔗 ${groupLink}`;
        await sock.sendMessage(gid, {
          text: welcomeText,
        });
        // ── Final summary
        await react('✅');
        return reply(
          `🎉 *Group Created Successfully!*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `📱 *Name:*     ${flags.name}\n` +
            `👥 *Members:* ${validParticipants.length + 1} (including bot)\n` +
            (promotedCount ? `👑 *Admins:*   ${promotedCount} promoted\n` : '') +
            (skippedAdminReq ? `⚠️ *Admin req skipped:* ${skippedAdminReq} (not in group)\n` : '') +
            (photoSet ? `🖼️  *Photo:*    ✅ Set\n` : '') +
            (flags.desc ? `📝 *Desc:*     ✅ Set\n` : '') +
            (flags.lock ? `🔒 *Locked:*   ✅ Admins only\n` : '') +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `🔗 *Link:*\n${groupLink}`,
        );
      } catch (err) {
        await react('❌');
        let errorMsg = '❌ Failed to create group!';
        if (err.message?.includes('not-authorized'))
          errorMsg += '\n\n⚠️ Bot lacks permission to create groups.';
        else if (err.message?.includes('rate-limit'))
          errorMsg += '\n\n⏰ Rate limited. Please wait and try again.';
        else errorMsg += `\n\n🔍 Error: ${err.message}`;
        return reply(errorMsg);
      }
    },
  },

  // ---- .delete (del) ----
  {
    name: 'delete',
    aliases: ['del', 'delmsg', 'delmessage'],
    description: 'Delete messages from a replied user or mentioned user',
    usage: '.delete [count] (reply to or mention a user)',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
        const parts = text.trim().split(/\s+/);
        // Parse optional count argument (default 1, max 50)
        let countArg = 1;
        if (parts.length > 1) {
          const maybeNum = parseInt(parts[1], 10);
          if (!isNaN(maybeNum) && maybeNum > 0) countArg = Math.min(maybeNum, 50);
        }
        const ctxInfo = msg.message?.extendedTextMessage?.contextInfo || {};
        const mentioned =
          Array.isArray(ctxInfo.mentionedJid) && ctxInfo.mentionedJid.length > 0
            ? ctxInfo.mentionedJid[0]
            : null;
        const repliedParticipant = ctxInfo.participant || null;
        let targetUser = null;
        let repliedMsgId = null;
        if (repliedParticipant && ctxInfo.stanzaId) {
          targetUser = repliedParticipant;
          repliedMsgId = ctxInfo.stanzaId;
        } else if (mentioned) {
          targetUser = mentioned;
        } else {
          targetUser = chatId.endsWith('@g.us') ? null : chatId;
        }
        if (!targetUser) {
          return await sock.sendMessage(
            chatId,
            {
              text: '⚠️ Please reply to a message or mention a user to delete their recent messages.',
            },
            {
              quoted: msg,
            },
          );
        }
        // Get messages from the bot's in-memory store
        const storeMap = sock.botStore?.messages?.get(chatId);
        const chatMessages = storeMap ? [...storeMap.values()] : [];
        const toDelete = [];
        const seenIds = new Set();
        // Always delete the command message itself
        if (msg.key?.id) {
          toDelete.push({
            key: {
              ...msg.key,
            },
          });
          seenIds.add(msg.key.id);
        }
        // Handle the replied message
        if (repliedMsgId) {
          const repliedInStore = chatMessages.find(
            (m) =>
              m.key.id === repliedMsgId && (m.key.participant || m.key.remoteJid) === targetUser,
          );
          if (repliedInStore && !seenIds.has(repliedInStore.key.id)) {
            toDelete.push(repliedInStore);
            seenIds.add(repliedInStore.key.id);
          } else {
            // Not in store — delete directly by key
            try {
              await sock.sendMessage(chatId, {
                delete: {
                  remoteJid: chatId,
                  fromMe: false,
                  id: repliedMsgId,
                  participant: repliedParticipant,
                },
              });
              countArg = Math.max(0, countArg - 1);
            } catch {}
          }
        }
        // Collect additional messages from target user in store
        for (let i = chatMessages.length - 1; i >= 0 && toDelete.length < countArg + 1; i--) {
          const m = chatMessages[i];
          const participant = m.key.participant || m.key.remoteJid;
          if (participant === targetUser && !seenIds.has(m.key.id)) {
            if (!m.message?.protocolMessage) {
              toDelete.push(m);
              seenIds.add(m.key.id);
            }
          }
        }
        if (toDelete.length === 0) {
          return await sock.sendMessage(
            chatId,
            {
              text: '⚠️ No recent messages found for that user.',
            },
            {
              quoted: msg,
            },
          );
        }
        // Delete collected messages with a small delay between each
        for (const m of toDelete) {
          try {
            const msgParticipant = m.key.participant || targetUser;
            await sock.sendMessage(chatId, {
              delete: {
                remoteJid: chatId,
                fromMe: false,
                id: m.key.id,
                participant: msgParticipant,
              },
            });
            await new Promise((r) => setTimeout(r, 300));
          } catch {}
        }
      } catch (err) {
        console.error('Delete command error:', err);
        await sock.sendMessage(
          chatId,
          {
            text: '❌ Failed to delete messages.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .deletedmsgs (dd) ----
  {
    name: 'deletedmsgs',
    aliases: ['dd', 'dmsgs', 'antidb', 'deletedlist'],
    description: 'Browse recently cached anti-delete messages',
    usage: '.deletedmsgs [list [n] | chat [n] | stats]',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      const reply = extra?.reply;
      if (typeof reply !== 'function') return;
      if (!extra.isOwner) return reply('❌ This command is available to the bot owner only.');
      const sub = String(args?.[0] || '').toLowerCase();
      const parsedLimit = Number.parseInt(args?.[1], 10);
      const limit =
        Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, MAX_RESULTS) : 10;
      let records;
      try {
        records = database.getAntideleteMessages();
        if (!Array.isArray(records)) records = [];
      } catch (error) {
        console.error('[deletedmsgs] cache lookup failed:', error?.message || error);
        return reply('❌ Could not read the anti-delete message cache.');
      }
      const now = Date.now();
      const entries = records
        .map((record) => ({
          ...record,
          _timestamp: timestampMs(record),
        }))
        .filter((record) => record._timestamp > 0 && now - record._timestamp <= MAX_AGE_MS)
        .sort((a, b) => b._timestamp - a._timestamp);
      if (entries.length === 0) {
        return reply(
          `📭 *Deleted Messages DB*\n\nNo messages cached yet.\nEnable anti-delete with \`${extra.prefix || '.'}antidelete on\` to start capturing.`,
        );
      }
      if (!sub || sub === 'list' || sub === 'all') {
        const shown = entries.slice(0, limit);
        const lines = shown
          .map((entry, index) => {
            const number = senderNumber(entry);
            const sender = entry.payload?.pushName
              ? `${cleanPreview(entry.payload.pushName, 40)} (+${number})`
              : senderLabel(entry);
            const chat = String(entry.chatId || '').endsWith('@g.us') ? '👥' : '👤';
            return `${index + 1}. ${chat} *${sender}*\n   ${getContentPreview(entry.payload)}\n   🕒 ${timeAgo(entry._timestamp)}`;
          })
          .join('\n\n');
        return reply(
          `🗑️ *Last ${shown.length} Deleted Messages*\n_(${entries.length} total cached, <3h old)_\n\n${lines}\n\n_Use \`${extra.prefix || '.'}deletedmsgs chat\` to filter by this chat._`,
        );
      }
      if (sub === 'chat' || sub === 'here') {
        const filtered = entries.filter((entry) => entry.chatId === chatId).slice(0, limit);
        if (filtered.length === 0) return reply('📭 No deleted messages cached for this chat yet.');
        const lines = filtered
          .map(
            (entry, index) =>
              `${index + 1}. 👤 *${senderLabel(entry)}*\n   ${getContentPreview(entry.payload)}\n   🕒 ${timeAgo(entry._timestamp)}`,
          )
          .join('\n\n');
        return reply(`🗑️ *Deleted Messages — This Chat*\n_(${filtered.length} found)_\n\n${lines}`);
      }
      if (sub === 'stats') {
        const chatCounts = new Map();
        for (const entry of entries) {
          const id = String(entry.chatId || 'unknown');
          chatCounts.set(id, (chatCounts.get(id) || 0) + 1);
        }
        const topChats = [...chatCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([jid, count]) => {
            const label = jid.endsWith('@g.us')
              ? `👥 Group (${jid.split('@')[0]})`
              : `👤 +${jid.split('@')[0]}`;
            return `• ${label}: ${count} msg(s)`;
          })
          .join('\n');
        return reply(
          `📊 *Anti-Delete DB Stats*\n\n` +
            `💾 Cached (last 3h): ${entries.length}\n` +
            `💬 Active chats: ${chatCounts.size}\n\n` +
            `*Top chats:*\n${topChats}\n\n` +
            `_Use \`${extra.prefix || '.'}antidelete off\` to disable anti-delete._`,
        );
      }
      return reply(
        `🗑️ *Deleted Messages Browser*\n\n` +
          `• \`${extra.prefix || '.'}deletedmsgs\` — last 10 deleted msgs\n` +
          `• \`${extra.prefix || '.'}deletedmsgs list 20\` — last 20\n` +
          `• \`${extra.prefix || '.'}deletedmsgs chat\` — this chat only\n` +
          `• \`${extra.prefix || '.'}deletedmsgs chat 5\` — last 5 from this chat\n` +
          `• \`${extra.prefix || '.'}deletedmsgs stats\` — breakdown by chat`,
      );
    },
  },

  // ---- .dgns ----
  {
    name: 'dgns',
    aliases: ['diagnostics', 'mediacheck', 'runcheck'],
    description: 'Run real, capture-only diagnostics for MEDIA-CMD',
    usage: '.dgns MEDIA-CMD',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const target = args.join(' ').trim().toUpperCase();
      if (target !== 'MEDIA-CMD') {
        return extra.reply('⚠️ Only `.dgns MEDIA-CMD` is available right now.');
      }
      if (global.__JUNE_MEDIA_DGNS_RUNNING) {
        return extra.reply('⏳ A MEDIA-CMD diagnostic run is already in progress.');
      }
      global.__JUNE_MEDIA_DGNS_RUNNING = true;
      try {
        await extra.reply(
          '🧪 *DGNS — MEDIA-CMD*\nStarting sequential real API/execution checks. This can take several minutes; media output is captured, not sent.',
        );
        const results = await runMediaDiagnostics(msg);
        return extra.reply(formatMediaReport(results));
      } catch (error) {
        console.error('[DGNS MEDIA-CMD]', error);
        return extra.reply(`❌ MEDIA-CMD diagnostic could not complete: ${error.message || error}`);
      } finally {
        global.__JUNE_MEDIA_DGNS_RUNNING = false;
      }
    },
  },

  // ---- .footer (foo) ----
  {
    name: 'footer',
    aliases: ['foo', 'setfooter', 'botfooter'],
    description: 'Set, turn off or reset the media caption footer',
    usage: '.footer <text> | .footer off | .footer reset',
    ownerOnly: true,
    async execute(_sock, _msg, args = [], extra = {}) {
      if (!extra || typeof extra.reply !== 'function') return;
      // Strictly owner: the handler lets sudo users reach ownerOnly
      // commands, but branding stays with the owner (same double-check
      // as .antistatustextedit).
      if (!extra.isOwner) return extra.reply(database.MESSAGES.ownerOnly);
      const prefix = typeof extra.prefix === 'string' && extra.prefix ? extra.prefix : '.';
      const input = Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();
      const keyword = input.toLowerCase();
      try {
        if (!input) {
          const current = database.isCommonFooterDisabled()
            ? 'off (no footer on media captions)'
            : database.getCommonFooter();
          return extra.reply(`Current footer: ${current}\n\n${footerUsage(prefix)}`);
        }
        if (keyword === 'off' || keyword === 'none' || keyword === 'disable') {
          database.disableCommonFooter();
          return extra.reply(
            `✅ Footer off. Media captions will not get a footer.\n` +
              `Turn it back on with ${prefix}footer reset.`,
          );
        }
        if (keyword === 'reset' || keyword === 'default' || keyword === 'on' || keyword === 'enable') {
          const footer = database.resetCommonFooter();
          const label =
            keyword === 'on' || keyword === 'enable'
              ? '✅ Footer on (default):'
              : '✅ Footer reset to default:';
          return extra.reply(`${label}\n${footer}`);
        }
        const footer = database.setCommonFooter(input);
        return extra.reply(
          `✅ Footer text set:\n${footer}\n\n` +
            `It shows once on media download captions, not on text replies.`,
        );
      } catch (error) {
        // Too-long / empty input is a user mistake, not a save failure:
        // answer plainly and keep it out of the error log.
        if (error instanceof RangeError) {
          return extra.reply(
            `❌ Footer is too long — max 240 characters. Try a shorter one.\n\n${footerUsage(prefix)}`,
          );
        }
        if (error instanceof TypeError) {
          return extra.reply(`❌ Please give the footer text.\n\n${footerUsage(prefix)}`);
        }
        console.error('[footer] Could not save footer settings:', error.message || error);
        return extra.reply(
          `❌ Could not save the footer setting: ${error.message || 'unknown error'}`,
        );
      }
    },
  },

  // ---- .forward (fwd) ----
  {
    name: 'forward',
    aliases: ['fwd', 'sendto', 'forwardmsg'],
    description: 'Forward a message or quoted media to another number',
    usage: '.forward <number> [custom text] - reply to a message to forward it',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const from = extra.from || msg.key.remoteJid;
        if (!args || args.length < 1) {
          return extra.reply(
            `❌ *Usage:* .forward <number> [custom text]\n\n` +
              `*Reply* to any message to forward it to the given number.\n\n` +
              `Examples:\n` +
              `• .forward 254712345678\n` +
              `• .forward 254712345678 Hello check this out`,
          );
        }
        const targetJid = toJid(args[0]);
        if (!targetJid) {
          return extra.reply('❌ Invalid phone number. Please provide a valid number.');
        }
        // Custom text from remaining args
        const customText = args.slice(1).join(' ').trim() || undefined;
        // Check if there's a quoted message
        const quoted = resolveQuotedMsg(msg);
        const mediaInfo = quoted ? getMediaType(quoted) : null;
        if (quoted && mediaInfo) {
          // ── Forward quoted media
          await extra.reply(`🔄`);
          let buffer;
          try {
            buffer = await downloadMediaMessage(
              quoted,
              'buffer',
              {},
              {
                logger: undefined,
                reuploadRequest: sock.updateMediaMessage,
              },
            );
          } catch (e) {
            return extra.reply(`❌ Failed to download media: ${e.message}`);
          }
          if (!buffer || buffer.length === 0) {
            return extra.reply('❌ Media download returned empty buffer.');
          }
          const sendObj = {};
          sendObj[mediaInfo.key] = buffer;
          if (customText) {
            sendObj.caption = customText;
          } else {
            // Try to preserve original caption
            const origCaption = quoted.message?.[mediaInfo.type + 'Message']?.caption;
            if (origCaption) sendObj.caption = origCaption;
          }
          await sock.sendMessage(targetJid, sendObj);
          return extra.reply(`✅ Media forwarded to ${args[0]}.`);
        } else if (quoted) {
          // ── Forward quoted text
          const quotedText =
            quoted.message?.extendedTextMessage?.text ||
            quoted.message?.conversation ||
            quoted.message?.[Object.keys(quoted.message)[0]]?.text ||
            '';
          const textToSend = customText || quotedText || '';
          if (!textToSend) {
            return extra.reply('❌ Could not extract text from the quoted message.');
          }
          await sock.sendMessage(targetJid, {
            text: textToSend,
          });
          return extra.reply(`✅ Message forwarded to ${args[0]}.`);
        } else {
          // ── No quoted message — forward plain text if provided ────
          if (customText) {
            await sock.sendMessage(targetJid, {
              text: customText,
            });
            return extra.reply(`✅ Message sent to ${args[0]}.`);
          }
          return extra.reply(
            `❌ Please *reply* to a message to forward it, or provide text after the number.\n\n` +
              `Usage: .forward <number> [text]`,
          );
        }
      } catch (error) {
        try {
          await extra.reply(`❌ Forward failed: ${error.message || 'Unknown error'}`);
        } catch (_) {}
      }
    },
  },

  // ---- .getjid (jid) ----
  {
    name: 'getjid',
    aliases: ['jid', 'id', 'chatjid'],
    description: 'Get the JID of a chat, user, group or channel',
    usage: '.getjid [@user|number|link]',
    resolveJid,
    async execute(sock, msg, args) {
      const chat = msg.key.remoteJid;
      try {
        const ctx =
          msg.message?.extendedTextMessage?.contextInfo ||
          msg.message?.imageMessage?.contextInfo ||
          msg.message?.videoMessage?.contextInfo;
        const mention = ctx?.mentionedJid?.[0];
        const quoted = ctx?.participant;
        let jid = chat;
        let name = null;
        // replying to (or forwarding) a channel post: the channel JID is in the context
        const quotedChannel = String(ctx?.remoteJid || '').endsWith('@newsletter')
          ? ctx.remoteJid
          : null;
        if (quotedChannel) {
          jid = normalizeNewsletterJid(quotedChannel);
          name = await newsletterName(sock, jid);
        } else if (quoted || mention) jid = await resolveJid(sock, quoted || mention, chat);
        else if (args.length) {
          const raw = args.join(' ');
          const channel = raw.match(
            /(?:whatsapp\.com\/channel|chat\.whatsapp\.com\/channel)\/([\w-]+)/i,
          );
          const group = raw.match(/chat\.whatsapp\.com\/([\w-]+)/i);
          if (channel) {
            const resolved = await resolveNewsletterInvite(sock, channel[1]);
            jid = resolved.id;
            name = resolved.name;
          } else if (group) jid = (await sock.groupGetInviteInfo(group[1])).id;
          else jid = await resolveJid(sock, raw, chat);
        } else if (!chat.endsWith('@g.us'))
          jid = await resolveJid(sock, msg.key.participant || chat, chat);
        // channels: show the title above the JID when we can read it
        if (!name && String(jid).endsWith('@newsletter')) name = await newsletterName(sock, jid);
        return await sendJid(sock, msg, jid, name);
      } catch (error) {
        return sock.sendMessage(
          chat,
          {
            text: `❌ ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
    resolveJid: resolveJid,
    recoverNewsletterJidFromMetadataError: recoverNewsletterJidFromMetadataError,
  },

  // ---- .getsession (ges) ----
  {
    name: 'getsession',
    aliases: ['ges', 'sessionid', 'mysession', 'session', 'sessioninfo'],
    description: 'Show your Session ID status',
    usage: '.getsession',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        // The Session ID already lives in the bot's environment; never print
        // the raw value. Show a masked form plus a server reachability check.
        const sessionId = String(process.env.SESSION_ID || '').trim();
        if (sessionId) {
          const redacted = sessionId.slice(0, 8) + '…' + sessionId.slice(-4);
          const fingerprint = crypto
            .createHash('sha256')
            .update(sessionId)
            .digest('hex')
            .slice(0, 8);
          let serverLine = '';
          try {
            const res = await fetch(`${juneAuth.SERVER_URL}/health`, {
              signal: AbortSignal.timeout(5000),
            });
            serverLine = res.ok ? '\n📡 Server: reachable' : `\n📡 Server: HTTP ${res.status}`;
          } catch (error) {
            serverLine = `\n📡 Could not reach the session server: ${error.message}`;
          }
          return extra.reply(
            `╭━━『 *Session ID (active)* 』━━╮\n\n` +
              `🔑 Session ID: \`${redacted}\`\n` +
              `🔖 Fingerprint: \`${fingerprint}\`\n` +
              `🔗 Server: ${juneAuth.SERVER_URL}\n` +
              `📡 Status: configured` +
              `${serverLine}\n\n` +
              `📋 The full Session ID is in your bot's environment\n` +
              `(SESSION_ID).\n\n` +
              `⚠️ Lost it or suspect a leak? Re-pair at\n` +
              `${juneAuth.SERVER_URL}/pair and set the fresh Session ID.\n` +
              `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`,
          );
        }
        // ── No Session ID configured
        return extra.reply(
          '❌ *No Session ID configured.*\n\n' +
            `1️⃣ Pair at ${juneAuth.SERVER_URL}/pair\n` +
            '2️⃣ Copy your JUNE-X~ Session ID\n' +
            "3️⃣ Set it as SESSION_ID in this bot's .env\n" +
            '4️⃣ Restart the bot',
        );
      } catch (error) {
        console.log('GetSession command error:', error.message);
        await extra.reply(`❌ Failed to read session status: ${error.message}`);
      }
    },
  },

  // ---- .getusername (gun) ----
  {
    name: 'getusername',
    aliases: ['gun', 'username', 'getuser'],
    description: 'Get the WhatsApp username of the user whose message you replied to',
    usage: '.getusername (reply to a message)',
    async execute(sock, msg, args, extra = {}) {
      const from = extra.from || msg.key?.remoteJid;
      const contextInfo = getContextInfo(msg?.message);
      const prefix = database.getBotSetting('prefix') || '.';
      if (!contextInfo?.stanzaId) {
        return await sock.sendMessage(
          from,
          {
            text: `Reply to a WhatsApp message with ${prefix}getusername.`,
          },
          {
            quoted: msg,
          },
        );
      }
      const chatId = contextInfo.remoteJid || from;
      const quotedMessage = await loadQuotedMessage(sock, chatId, contextInfo.stanzaId);
      const quotedKey = quotedMessage?.key || {};
      // Username fields are distinct from display names such as pushName.
      const contextUsername = getUsername(contextInfo);
      if (contextUsername && quotedKey.fromMe !== true) {
        return sendUsername(sock, from, msg, contextUsername);
      }
      const quotedUsername = quotedKey.fromMe === true ? null : getUsername(quotedKey);
      if (quotedUsername) {
        return sendUsername(sock, from, msg, quotedUsername);
      }
      const isGroup = String(chatId).endsWith('@g.us');
      const targetJids = [
        contextInfo.participant,
        contextInfo.participantAlt,
        contextInfo.participantPn,
        contextInfo.participantLid,
        quotedKey.participant,
        quotedKey.participantAlt,
        quotedKey.participantPn,
      ].filter(Boolean);
      if (!isGroup && quotedKey.fromMe !== true) {
        targetJids.push(quotedKey.remoteJid, quotedKey.remoteJidAlt, quotedKey.remotePn);
      }
      const profileUsername = findUsernameInMetadata(sock, extra.groupMetadata, targetJids);
      if (profileUsername) {
        return sendUsername(sock, from, msg, profileUsername);
      }
      // The original message may have fallen out of the per-chat LRU store;
      // use other stored messages from the same identity as a best-effort source.
      const storedUsername = findUsernameInStoredMessages(sock, targetJids);
      if (storedUsername) {
        return sendUsername(sock, from, msg, storedUsername);
      }
      return await sock.sendMessage(
        from,
        {
          text: 'I could not find a WhatsApp username for the replied message. The account may not have a username available to the bot.',
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .groupstatus (gs) ----
  {
    name: 'groupstatus',
    aliases: ['gs', 'togstatus', 'swgc', 'xwgc', 'gstatus', 'gcstatus'],
    description: 'Post text or quoted media as a WhatsApp group status',
    usage: '.groupstatus [--bg color] <caption>',
    adminOnly: false,
    botAdminNeeded: false,
    ownerOnly: true,
    isGroupSelectionMessage(text = '') {
      return String(text || '').includes(GROUP_SELECTION_TITLE);
    },
    handleGroupSelectionReply(sock, msg, number, extra = {}) {
      return handleGroupSelectionReply(sock, msg, number, extra);
    },
    async execute(sock, msg, args = [], extra = {}) {
      const from = extra.from || msg.key?.remoteJid;
      const isGroupChat = extra.isGroup === true || String(from || '').endsWith('@g.us');
      if (!isGroupChat) {
        return sendReply(sock, from, msg, '❌ This command can only be used in a group chat.');
      }
      try {
        const hasArguments =
          Array.isArray(args) && args.some((argument) => String(argument || '').trim());
        const hasQuotedContent = !!extractContextInfo(msg)?.quotedMessage;
        if (!hasArguments && !hasQuotedContent) {
          return sendReply(sock, from, msg, GROUPSTATUS_USAGE);
        }
        const targetGroup = String(from || '').trim();
        const options = parseStatusOptions(args.join(' '));
        const { caption, backgroundColor } = options;
        if (!targetGroup || !/^[^\s@]+@g\.us$/.test(targetGroup)) {
          return sendReply(
            sock,
            from,
            msg,
            'Could not determine this group’s JID. Try the command again in the group.',
          );
        }
        if (typeof sock.sendGroupStatus !== 'function') {
          return sendReply(
            sock,
            from,
            msg,
            '❌ sock.sendGroupStatus is unavailable. Install the fixed junexbaileys package and restart the bot.',
          );
        }
        return await sendStatus(sock, msg, msg, from, targetGroup, caption, {
          backgroundColor,
        });
      } catch (error) {
        console.error('[groupstatus] command error:', error);
        await sendReply(sock, from, msg, `❌ Group status failed: ${error.message || error}`);
      }
    },
  },

  // ---- .invite (inv) ----
  {
    name: 'invite',
    aliases: ['inv', 'invitelink', 'sendinvite', 'sendlink'],
    description: 'Send the group invite link to a phone number via DM',
    usage: '.invite <number>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      if (!from.endsWith('@g.us')) {
        return reply('❌ This command can only be used inside a group.');
      }
      if (!args[0]) {
        return reply(
          `❌ *Usage:* ${database.getBotSetting('prefix')}invite <number>\n\nExample: ${database.getBotSetting('prefix')}invite 254798952773`,
        );
      }
      const number = args[0].replace(/\D/g, '');
      if (number.length < 7) {
        return reply('❌ Invalid phone number. Include the country code, e.g. 254798952773');
      }
      const targetJid = `${number}@s.whatsapp.net`;
      try {
        const code = await sock.groupInviteCode(from);
        const link = `https://chat.whatsapp.com/${code}`;
        let groupName = 'this group';
        try {
          const meta = await sock.groupMetadata(from);
          groupName = meta.subject || 'this group';
        } catch (_) {}
        await sock.sendMessage(targetJid, {
          text:
            `👋 You've been invited to join *${groupName}*!\n\n` +
            `🔗 *Group Link:*\n${link}\n\n` +
            `> Sent via ${database.getBotSetting('botName') || 'June-X Ultra'}`,
        });
        await react('✅');
        await reply(`✅ Invite link sent to *+${number}* for *${groupName}*.`);
      } catch (error) {
        console.error('[invite] Error:', error);
        if (error.message?.includes('not-authorized') || error.message?.includes('forbidden')) {
          return reply('❌ Bot must be a group admin to fetch the invite link.');
        }
        await reply(`❌ Failed to send invite: ${error.message}`);
      }
    },
  },

  // ---- .joingroup (jg) ----
  {
    name: 'joingroup',
    aliases: ['jg', 'joinlink', 'joininvite', 'acceptlink', 'joinvia'],
    description: 'Join a group from a WhatsApp invite link or code.',
    usage: '.joingroup <WhatsApp invite link or code>',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { isOwner, reply, react } = extra;
      // ownerOnly is enforced by the dispatcher; keep the permission check here too.
      if (!isOwner) {
        return reply('❌ Only the bot owner can make the bot join a group.');
      }
      const inviteCode = parseInviteCode(Array.isArray(args) ? args.join(' ') : '');
      if (!inviteCode) {
        return reply(
          `❌ Provide a valid WhatsApp group invite link or code.\n\n` +
            `*Usage:* \`${extra.prefix || '.'}joingroup https://chat.whatsapp.com/XXXX\``,
        );
      }
      if (typeof sock?.groupAcceptInvite !== 'function') {
        return reply('❌ Group invite joining is unavailable in this bot runtime.');
      }
      try {
        await safeReact(react, '⏳');
        const groupJid = await sock.groupAcceptInvite(inviteCode);
        let groupName = '';
        if (groupJid && typeof sock.groupMetadata === 'function') {
          try {
            const metadata = await sock.groupMetadata(groupJid);
            groupName = metadata?.subject || '';
          } catch (_) {
            // Joining succeeded; group metadata is optional.
          }
        }
        await safeReact(react, '✅');
        return reply(
          `✅ Joined the group successfully.${groupName ? `\n\n📛 *Group:* ${groupName}` : ''}` +
            `${groupJid ? `\n🆔 *Group JID:* \`${groupJid}\`` : ''}`,
        );
      } catch (_) {
        await safeReact(react, '❌');
        return reply(
          '❌ Could not join this group. The invite may be expired, revoked, or unavailable.',
        );
      }
    },
  },

  // ---- .leave (bye) ----
  {
    name: 'leave',
    aliases: ['bye', 'left', 'leavegc'],
    description: 'Make the bot leave the current group',
    usage: '.leave',
    groupOnly: true,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        await extra.reply('👋 Goodbye everyone! Leaving the group now...');
        await sock.groupLeave(extra.from);
      } catch (error) {
        console.error('Leave command error:', error);
        await extra.reply('❌ Failed to leave the group.');
      }
    },
  },

  // ---- .mode ----
  {
    name: 'mode',
    aliases: ['botmode', 'setmode', 'changemode'],
    description: 'Set bot operating mode (public / private / group / pm)',
    usage: '.mode <public|private|group|pm>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const current = botMode.getMode();
        if (!args[0]) {
          return extra.reply(
            `🤖 *Bot Mode*\n\n` +
              `Current Mode: *${botMode.getModeLabel()}*\n\n` +
              `*Available Modes:*\n` +
              `  🌐 *.mode public*  — everyone can use commands (groups & DMs)\n` +
              `  🔒 *.mode private* — only owner & sudo can use commands\n` +
              `  👥 *.mode group*   — commands work in groups only\n` +
              `  💬 *.mode pm*      — commands work in private chats only`,
          );
        }
        const input = args[0].toLowerCase();
        const aliases = {
          pub: 'public',
          priv: 'private',
          silent: 'private',
          restricted: 'private',
          grp: 'group',
          groups: 'group',
          dm: 'pm',
          dms: 'pm',
          inbox: 'pm',
        };
        const mode = aliases[input] || input;
        if (!botMode.VALID_MODES.includes(mode)) {
          return extra.reply(
            `❌ *Invalid mode:* _${input}_\n\n` + `Choose one of: *public, private, group, pm*`,
          );
        }
        if (mode === current) {
          return extra.reply(`ℹ️ Bot is already in *${botMode.getModeLabel()}* mode.`);
        }
        botMode.setMode(mode);
        const descriptions = {
          public: 'Everyone can use commands in groups and DMs.',
          private: 'Only owner & sudo users can use commands.',
          group: 'Commands only work inside groups.',
          pm: 'Commands only work in private/DM chats.',
        };
        const icons = {
          public: '🌐',
          private: '🔒',
          group: '👥',
          pm: '💬',
        };
        return extra.reply(
          `${icons[mode]} *Bot mode changed to ${mode.toUpperCase()}*\n\n` +
            `${descriptions[mode]}`,
        );
      } catch (error) {
        console.error('Mode command error:', error);
        await extra.reply('❌ Error changing bot mode.');
      }
    },
  },

  // ---- .mygroups (mgs) ----
  {
    name: 'mygroups',
    aliases: ['mgs', 'groups', 'grouplist', 'listgroups', 'listgc'],
    description:
      'List all groups the bot is in. Reply with a number or use .mgs <number> for details.',
    usage: '.mygroups | .mygroups <number> | reply to the list with a number',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const jid = extra.from;
      try {
        // ── Owner guard
        const sender = extra.sender || msg.key.participant || msg.key.remoteJid;
        const ownerNumbers = Array.isArray(database.getOwners())
          ? database.getOwners()
          : [database.getOwners()];
        // Allow if sender is owner OR if the message is from the bot itself
        const authorized =
          extra.isOwner ||
          extra.isSudo ||
          extra.isMod ||
          ownerNumbers.includes(sender) ||
          msg.key.fromMe;
        if (!authorized) {
          await sock.sendMessage(jid, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply('❌ This command is restricted to bot owners.');
        }
        await sock.sendMessage(jid, {
          react: {
            text: '🔄',
            key: msg.key,
          },
        });
        // Fetch and sort all groups
        const groupsObj = await sock.groupFetchAllParticipating();
        const groups = Object.values(groupsObj).sort((a, b) =>
          (a.subject || '').localeCompare(b.subject || ''),
        );
        if (!groups.length) {
          await sock.sendMessage(jid, {
            react: {
              text: '❌',
              key: msg.key,
            },
          });
          return extra.reply('❌ The bot is not in any groups.');
        }
        const total = groups.length;
        // ── Detail view (when number argument is given)
        const numArg = args[0];
        if (numArg && /^\d+$/.test(numArg)) {
          const idx = parseInt(numArg) - 1;
          if (idx < 0 || idx >= total) {
            return extra.reply(`❌ Pick a number between 1 and ${total}.`);
          }
          const g = groups[idx];
          const members = g.participants || [];
          const admins = members
            .filter((p) => p.admin)
            .map((p) => `@${p.id.split('@')[0].split(':')[0]}`);
          const memberCount = members.length;
          const groupJid = g.id;
          const name = g.subject || '(no name)';
          const desc = g.desc ? g.desc.trim() : 'No description';
          const createdAt = g.creation
            ? new Date(g.creation * 1000).toLocaleString('en-GB', {
                timeZone: database.getTimeZone(),
              })
            : 'Unknown';
          const botMeta = members.find((p) => {
            const phone = (sock.user?.id || '').split('@')[0].split(':')[0];
            return p.id.split('@')[0].split(':')[0] === phone;
          });
          const botRole =
            botMeta?.admin === 'superadmin'
              ? '👑 Super Admin'
              : botMeta?.admin
                ? '🔰 Admin'
                : '👤 Member';
          const detail = `━━━━━━━━━━━━━━━━━━━
📋 *Group Details — #${numArg}*
━━━━━━━━━━━━━━━━━━━

🏷️  *Name:* ${name}
👥  *Members:* ${memberCount}
🤖  *Bot role:* ${botRole}
📅  *Created:* ${createdAt}
🧩  *GroupJid:* ${groupJid}
📝  *Description:*
${desc}

━━━━━━━━━━━━━━━━━━━`;
          await sendButtons(
            sock,
            jid,
            {
              text: detail,
              footer: `> Powered by ${database.getBotSetting('botName')}`,
              buttons: [
                {
                  name: 'cta_copy',
                  buttonParamsJson: JSON.stringify({
                    display_text: '📋 Copy JID',
                    copy_code: groupJid,
                  }),
                },
              ],
            },
            {
              quoted: msg,
            },
          );
          await sock.sendMessage(jid, {
            react: {
              text: '✅',
              key: msg.key,
            },
          });
          return;
        }
        // ── List view — all groups in one message (no pagination)
        let text = `📋 *Group List — ${total} group${total !== 1 ? 's' : ''}*\n\n`;
        groups.forEach((g, idx) => {
          const num = idx + 1;
          const name = g.subject || '(no name)';
          const members = g.participants?.length ?? '?';
          text += `*${num}.* ${name}\n`;
          text += `   👥 ${members} member${members !== 1 ? 's' : ''}\n\n`;
        });
        text += `_Total: ${total} group${total !== 1 ? 's' : ''}_\n\n`;
        text += `💡 *Reply to this message with a number* (or use .mygroups <number>) *for group details + copy JID.*`;
        await sock.sendMessage(
          jid,
          {
            text,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[mygroups] error:', error);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
        await extra.reply(`❌ Failed to fetch groups: ${error.message}`);
      }
    },
  },

  // ---- .newsletter (nl) ----
  {
    name: 'newsletter',
    aliases: ['nl', 'channel', 'channelinfo', 'cinfo', 'chinfo', 'channelmeta'],
    description: 'Show full metadata for a WhatsApp channel',
    usage: '.newsletter channelinfo <channel link | channel id | invite code>',
    ownerOnly: true,
    // exported for the panel harness
    buildCard,
    resolveTarget,
    getChannelInviteCode,
    fetchMetadata,
    formatCount,
    formatDate,
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      const reply =
        typeof extra?.reply === 'function'
          ? extra.reply
          : (text) =>
              sock.sendMessage(
                chatId,
                {
                  text,
                },
                {
                  quoted: msg,
                },
              );
      const target = resolveTarget(msg, args);
      if (!target) {
        return reply(
          `┏━━『 📢 CHANNEL INFO 』━━\n` +
            `➥ Command    ➜ ${prefix}channelinfo <link|id>\n` +
            `➥ Aliases    ➜ ${prefix}cinfo · ${prefix}chinfo · ${prefix}channel · ${prefix}nl\n` +
            `➥ Usage      ➜ Name, followers, about, JID of a channel\n` +
            `➥ Example    ➜ ${prefix}cinfo https://whatsapp.com/channel/0029VbBzXBN2kNFoxm7LiG3Q\n` +
            `➥ Example    ➜ ${prefix}cinfo 120363419521878542\n` +
            `➥ Tip        ➜ Replying to a channel post also works\n` +
            `┗━━━━━━━━━━━━━━━━`,
        );
      }
      try {
        if (typeof sock.sendMessage === 'function') {
          await sock
            .sendMessage(chatId, {
              react: {
                text: '📢',
                key: msg.key,
              },
            })
            .catch(() => {});
        }
        const meta = await fetchMetadata(sock, target);
        return await sendCard(sock, chatId, msg, meta, buildCard(meta, prefix));
      } catch (error) {
        const message = String(error?.message || error || 'unknown error');
        if (/not found|item-not-found|404/i.test(message)) {
          return reply(
            '❌ Newsletter not found — the link may be invalid or the channel no longer exists.',
          );
        }
        return reply(`❌ Channel lookup failed\n\n${message}`);
      }
    },
  },

  // ---- .pinger (pe) ----
  {
    name: 'pinger',
    aliases: ['pe', 'pingweb', 'pingsite', 'keepalive'],
    description: 'Schedule keep-alive pings for a website (owner only)',
    usage: '.pinger <url> | .pinger list | .pinger stop <url|all>',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const cmd = String(args[0] || '').toLowerCase();
        // ── List
        if (!args.length || cmd === 'list') {
          const targets = pinger.listTargets();
          const statuses = pinger.getStatusMap();
          if (!targets.length) return extra.reply(HELP + `\n\n_No sites scheduled yet._`);
          const lines = targets.map((t) => pingerStatusLine(t.url, statuses.get(t.url))).join('\n');
          return extra.reply(
            `📡 *Pinger — ${targets.length} site${targets.length === 1 ? '' : 's'} scheduled*\n\n${lines}`,
          );
        }
        // ── Stop
        if (cmd === 'stop') {
          const what = args.slice(1).join(' ').trim();
          if (!what) return extra.reply('Usage: `.pinger stop <url>` or `.pinger stop all`');
          if (extra.react) await extra.react('⏳').catch(() => {});
          if (what.toLowerCase() === 'all') {
            const r = pinger.clearTargets();
            if (extra.react) await extra.react(r.cleared ? '✅' : '❌').catch(() => {});
            return extra.reply(
              r.cleared ? '✅ All pinger targets removed.' : 'ℹ️ Nothing was scheduled.',
            );
          }
          const v = pinger.validateTargetUrl(what);
          if (!v.ok) return extra.reply(`❌ ${v.error}`);
          const r = pinger.removeTarget(v.url);
          if (extra.react) await extra.react(r.removed ? '✅' : '❌').catch(() => {});
          return extra.reply(
            r.removed ? `✅ Stopped pinging ${v.url}` : `ℹ️ ${v.url} was not scheduled.`,
          );
        }
        // ── Add
        const v = pinger.validateTargetUrl(args.join(' '));
        if (!v.ok) {
          if (extra.react) await extra.react('❌').catch(() => {});
          return extra.reply(`❌ ${v.error}\n\n${HELP}`);
        }
        if (extra.react) await extra.react('⏳').catch(() => {});
        const existing = pinger.listTargets();
        if (existing.length >= pinger.MAX_TARGETS && !existing.some((t) => t.url === v.url)) {
          if (extra.react) await extra.react('❌').catch(() => {});
          return extra.reply(
            `❌ Limit reached (${pinger.MAX_TARGETS} sites). Remove one first: \`.pinger stop <url>\``,
          );
        }
        const result = await pinger.pingOnce(v.url);
        const r = pinger.addTarget(v.url);
        if (!r.added && r.reason === 'already-listed') {
          if (extra.react) await extra.react('ℹ️').catch(() => {});
          return extra.reply(
            `ℹ️ ${v.url} is already scheduled.\n\n${pingerStatusLine(v.url, result)}`,
          );
        }
        if (!r.added) {
          if (extra.react) await extra.react('❌').catch(() => {});
          return extra.reply(`❌ Could not add the site (${r.reason}).`);
        }
        if (extra.react) await extra.react('✅').catch(() => {});
        const now =
          result.status === 'up'
            ? `🟢 Site is up — HTTP ${result.httpStatus} · ${result.latencyMs} ms`
            : `🔴 Site is down right now — ${result.error || `HTTP ${result.httpStatus}`}`;
        return extra.reply(
          `✅ *Pinger scheduled*\n\n${v.url}\n\n${now}\n\n⏱️ Pinged every ${Math.round(pinger.intervalMs() / 60000)} minutes ` +
            `· I'll DM you when it goes down 🔴 or recovers 🟢\n🗑️ Remove: \`.pinger stop ${v.url}\``,
        );
      } catch (error) {
        console.error('[pinger]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        return extra.reply(`❌ Pinger error: ${error.message}`);
      }
    },
  },

  // ---- .post ----
  {
    name: 'post',
    aliases: ['grouppost', 'gpost', 'sendgroup', 'postgroup', 'postgc'],
    description: 'Post text or quoted image, sticker, or video to a group the bot has joined',
    usage: '.post <group JID | invite link | name> | <text> (or reply to media)',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      extra = extra || {};
      const chatId = extra.from || msg?.key?.remoteJid;
      const reply = (text) =>
        typeof extra.reply === 'function'
          ? extra.reply(text)
          : sock.sendMessage(
              chatId,
              {
                text,
              },
              {
                quoted: msg,
              },
            );
      if (!extra.isOwner) return reply('❌ This command is restricted to the bot owner.');
      const prefix = extra.prefix || '.';
      const raw = (args || []).join(' ').trim();
      let ref;
      let text;
      if (raw.includes('|')) {
        const [refPart, ...textParts] = raw.split('|');
        ref = (refPart || '').trim();
        text = textParts.join('|').trim();
      } else {
        ref = (args?.[0] || '').trim();
        text = (args || []).slice(1).join(' ').trim();
      }
      if (!ref) {
        return reply(
          `📣 *Post to a group*\n\n📝 *Usage:* \`${prefix}post <group> | <text>\`\n\n` +
            `Group can be a JID, an invite link, or a name:\n` +
            `• \`${prefix}post 120363415416276985@g.us | hello everyone\`\n` +
            `• \`${prefix}post https://chat.whatsapp.com/AbCdEfG | hello everyone\`\n` +
            `• \`${prefix}post Baileys Report Test | hello everyone\`\n\n` +
            `Or reply to a photo/sticker/video with \`${prefix}post <group>\` to forward it there.\n\n` +
            `The bot must already be a member of the group. See \`${prefix}mygroups\` for the list.\n\n${FOOTER}`,
        );
      }
      let resolved;
      try {
        resolved = await resolveGroup(sock, ref);
      } catch {
        return reply(`❌ *Post failed:* Could not look up that group.\n\n${FOOTER}`);
      }
      if (resolved.error) return reply(`❌ *Post failed:* ${resolved.error}\n\n${FOOTER}`);
      const quotedMedia = getQuotedMedia(msg);
      if (quotedMedia?.blockedViewOnce) {
        return reply(`❌ View-once media cannot be forwarded with this command.\n\n${FOOTER}`);
      }
      try {
        let sent;
        if (quotedMedia) {
          const buffer = await downloadBuffer(quotedMedia.media, quotedMedia.type);
          const content =
            quotedMedia.field === 'sticker'
              ? {
                  sticker: buffer,
                }
              : {
                  [quotedMedia.field]: buffer,
                  caption: text || '',
                };
          sent = await sock.sendMessage(resolved.jid, content);
        } else if (text) {
          sent = await sock.sendMessage(resolved.jid, {
            text,
          });
        } else {
          return reply(
            `❌ *Give me something to post:* text after the group, or reply to a photo/sticker/video.\n\n${FOOTER}`,
          );
        }
        return reply(
          `✅ *Posted to "${resolved.subject}".*\n\n🆔 Message ID: ${sent?.key?.id || 'sent'}\n\n${FOOTER}`,
        );
      } catch (error) {
        const reason = error?.message || 'Unknown error';
        return reply(
          `❌ *Post failed:* ${reason}\n\nMake sure the bot is still a member of "${resolved.subject}".\n\n${FOOTER}`,
        );
      }
    },
  },

  // ---- .privacy (priv) ----
  {
    name: 'privacy',
    aliases: ['priv', 'privacysettings', 'privacyset'],
    description: 'View or change WhatsApp privacy settings',
    usage: '.privacy [category] [value]',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const canRead = typeof sock.fetchPrivacySettings === 'function';
        const canWrite = typeof sock.updatePrivacySettings === 'function';
        // No arguments (or "show") — print the current settings.
        if (!args.length || args[0].toLowerCase() === 'show') {
          if (!canRead) return extra.reply(`❌ *Not available.*\n\n➥ ${FALLBACK_HINT}`);
          const settings = await sock.fetchPrivacySettings(true);
          const lines = Object.entries(settings || {})
            .filter(([key]) => privacyLABELS[key])
            .map(([key, value]) => `➥ ${privacyLABELS[key]} ➜ \`${value}\``)
            .join('\n');
          return extra.reply(
            card(
              '🔒 PRIVACY',
              (lines || '➥ No settings returned') +
                `\n\n_Change one:_ \`${extra.prefix || '.'}privacy last contacts\`` +
                `\n_Status audience:_ \`${extra.prefix || '.'}privacy mode contacts\``,
            ),
          );
        }
        const key = args[0].toLowerCase();
        // Status audience lives in an app-state patch, not the privacy IQ.
        if (key === 'mode' || key === 'statusmode') {
          if (typeof sock.updateStatusDistributionMode !== 'function') {
            return extra.reply(`❌ *Not available.*\n\n➥ ${FALLBACK_HINT}`);
          }
          const wanted = (args[1] || '').toLowerCase();
          const mode =
            wanted === 'closefriends' || wanted === 'close' ? 3 : wanted === 'contacts' ? 2 : null;
          if (mode === null) {
            return extra.reply(
              card(
                '🔒 STATUS AUDIENCE',
                `➥ Choose ➜ \`contacts\` or \`closefriends\`\n\n_Example:_ \`${extra.prefix || '.'}privacy mode closefriends\``,
              ),
            );
          }
          const jids = (args[2] || '')
            .split(',')
            .map((j) => j.trim())
            .filter(Boolean);
          await sock.updateStatusDistributionMode(mode, jids.length ? jids : undefined);
          return extra.reply(
            card(
              '🔒 STATUS AUDIENCE',
              `➥ Now ➜ ${mode === 3 ? 'close friends only' : 'all contacts'}` +
                (jids.length ? `\n➥ Extra ➜ ${jids.length} contact(s)` : ''),
            ),
          );
        }
        if (!privacyLABELS[key]) {
          const list = Object.keys(privacyLABELS)
            .map((k) => `• \`${extra.prefix || '.'}privacy ${k} <value>\``)
            .join('\n');
          const values = Object.entries(CHOICES)
            .map(([k, v]) => `➥ ${k} ➜ ${v.join(' | ')}`)
            .join('\n');
          return extra.reply(card('🔒 PRIVACY', `${list}\n\n${values}`));
        }
        const value = (args[1] || '').toLowerCase();
        const allowed = CHOICES[key] || [];
        if (!value) {
          return extra.reply(
            card(
              `🔒 ${privacyLABELS[key].toUpperCase()}`,
              `➥ Options ➜ ${allowed.map((v) => `\`${v}\``).join(' · ')}\n\n_Example:_ \`${extra.prefix || '.'}privacy ${key} ${allowed[0]}\``,
            ),
          );
        }
        if (!allowed.includes(value)) {
          return extra.reply(
            `❌ *${privacyLABELS[key]}* only accepts: ${allowed.map((v) => `\`${v}\``).join(', ')}`,
          );
        }
        if (!canWrite) return extra.reply(`❌ *Not available.*\n\n➥ ${FALLBACK_HINT}`);
        await sock.updatePrivacySettings({
          [key]: value,
        });
        return extra.reply(
          card(
            '🔒 PRIVACY UPDATED',
            `➥ ${privacyLABELS[key]} ➜ \`${value}\`\n\n_Check it in the phone app to confirm._`,
          ),
        );
      } catch (error) {
        console.error('[privacy] error:', error);
        return extra.reply(
          `❌ *Privacy error*\n\n➥ Reason ➜ ${error.message}\n\n┗━━━━━━━━━━━━━━━━`,
        );
      }
    },
  },

  // ---- .readreceipts (rr) ----
  {
    name: 'readreceipts',
    aliases: ['rr', 'bluemark', 'bluetick', 'readreceipt', 'blueticks'],
    description: 'Toggle read receipts - off = blue ticks (default), on = grey ticks',
    usage: '.readreceipts <off | on | contacts>',
    ownerOnly: true,
    // Exposed so index.js can resolve the stored value to a Baileys privacy value
    PRIVACY_MAP,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const cfg = loadConfig();
        const opt = args[0]?.toLowerCase();
        if (!opt) {
          const current = cfg.readReceipts || 'off';
          return await sock.sendMessage(
            chatId,
            {
              text: [
                `👁️ *Read Receipts*`,
                ``,
                `📊 *Current Status:* ${STATUS_LABEL[current] || current}`,
                ``,
                `*Options:*`,
                `  • \`.readreceipts off\` — Blue ticks (default)`,
                `  • \`.readreceipts on\` — Grey ticks (hidden from everyone)`,
                `  • \`.readreceipts contacts\` — Blue ticks for contacts only`,
              ].join('\n'),
            },
            {
              quoted: msg,
            },
          );
        }
        if (opt === 'off') {
          saveConfig({
            readReceipts: 'off',
          });
          await sock.updateReadReceiptsPrivacy('all');
          return await sock.sendMessage(
            chatId,
            {
              text: `🔵 *Read Receipts turned OFF*\n\nEveryone will see blue ticks when you read messages.`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (opt === 'on') {
          saveConfig({
            readReceipts: 'on',
          });
          await sock.updateReadReceiptsPrivacy('none');
          return await sock.sendMessage(
            chatId,
            {
              text: `⚪ *Read Receipts turned ON*\n\nMessages will show grey ticks — no one will see that you've read them.`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (opt === 'contacts') {
          saveConfig({
            readReceipts: 'contacts',
          });
          await sock.updateReadReceiptsPrivacy('contacts');
          return await sock.sendMessage(
            chatId,
            {
              text: `👥 *Read Receipts set to CONTACTS*\n\nOnly your contacts will see blue ticks.`,
            },
            {
              quoted: msg,
            },
          );
        }
        return await sock.sendMessage(
          chatId,
          {
            text: `⚠️ Invalid option.\n\nUsage: \`.readreceipts off | on | contacts\``,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        await sock.sendMessage(
          chatId,
          {
            text: `❌ Failed to update read receipts: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .removesudo (res) ----
  {
    name: 'removesudo',
    aliases: ['res', 'delsudo', 'removemod', 'delmod', 'unsudo'],
    description: 'Remove a sudo (moderator) user, or all at once',
    usage: '.removesudo @user | number | all',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply, react, groupMetadata } = extra;
      if (args[0]?.toLowerCase() === 'all') {
        const mods = database.getModerators();
        if (!mods || mods.length === 0) return reply('📭 There are no sudo users to remove.');
        for (const id of mods) database.removeModerator(id);
        await react('🗑️');
        return reply(
          `✅ *All sudo users removed.*\n\n*Cleared:* ${mods.length} user${mods.length !== 1 ? 's' : ''}`,
        );
      }
      const contextInfo = msg.message?.extendedTextMessage?.contextInfo || {};
      const mentioned = contextInfo.mentionedJid || [];
      const quoted =
        contextInfo.participant || contextInfo.participantAlt || contextInfo.participantPn;
      let targetJid = mentioned[0] || quoted || null;
      let altJid = null;
      if (targetJid && targetJid === quoted) {
        altJid = contextInfo.participantAlt || contextInfo.participantPn || null;
      } else if (targetJid && targetJid === mentioned[0]) {
        const alternates = contextInfo.mentionedJidAlt || contextInfo.mentionedJidPn || [];
        altJid = Array.isArray(alternates) ? alternates[0] : alternates;
      }
      if (!targetJid && args[0]) {
        const digits = args[0].replace(/\D/g, '');
        if (digits.length >= 7) targetJid = `${digits}@s.whatsapp.net`;
      }
      if (!targetJid) {
        return reply(
          `❌ *Usage:*\n${database.getBotSetting('prefix')}removesudo @user\n${database.getBotSetting('prefix')}removesudo 254712345678\n${database.getBotSetting('prefix')}removesudo all`,
        );
      }
      const number = await removesudoResolveToPhone(sock, targetJid, {
        alt: altJid,
        groupJid: String(from || '').endsWith('@g.us') ? from : null,
        groupMetadata,
      });
      const lidUser = isLidJid(targetJid) ? jidUser(targetJid) : null;
      const lidModeratorId = lidUser ? `lid:${lidUser}` : null;
      const moderatorId =
        lidModeratorId && database.isModerator(lidModeratorId)
          ? lidModeratorId
          : number || lidModeratorId;
      if (!moderatorId) {
        return reply(
          '❌ Could not identify that account. Mention the person in a group or provide their phone number.',
        );
      }
      if (!database.isModerator(moderatorId)) {
        return reply(
          number
            ? `⚠️ @${number} is not a sudo user.`
            : '⚠️ This WhatsApp account is not a sudo user.',
        );
      }
      database.removeModerator(moderatorId);
      await react('🚫');
      return reply(
        number
          ? `✅ @${number} has been removed from sudo users.`
          : '✅ The mentioned WhatsApp account has been removed from sudo users.',
      );
    },
  },

  // ---- .resetbot (rb) ----
  {
    name: 'resetbot',
    aliases: ['rb', 'resetdb', 'factoryreset'],
    description: 'Wipe the bot database (data only by default; add --session to also log out).',
    usage: '.resetbot confirm [--session]',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const argSet = new Set((args || []).map((a) => String(a).toLowerCase()));
        const confirmed = argSet.has('confirm');
        const includeSession = argSet.has('--session') || argSet.has('--full') || argSet.has('-s');
        // Owner identity survives a reset unless explicitly included, the same
        // way the login session does. Losing control of your own bot should
        // never be a side effect of clearing data.
        const includeOwner = argSet.has('--owner') || argSet.has('--full');
        if (!confirmed) {
          return extra.reply(
            '⚠️ *DATABASE RESET — CONFIRMATION REQUIRED*\n\n' +
              'This permanently wipes the bot’s stored data:\n' +
              '• ' +
              DATA_SCOPE.join('\n• ') +
              '\n\n' +
              'Kept by default:\n' +
              '• WhatsApp login session\n' +
              '• Owner number and name\n\n' +
              'Add *--session* to also clear the login (bot must re-pair).\n' +
              'Add *--owner* to also clear the owner.\n' +
              '_(--full does both)_\n\n' +
              'To proceed, send: *.resetbot confirm*' +
              (includeSession ? ' *--session*' : '') +
              (includeOwner ? ' *--owner*' : '') +
              '\n\n' +
              '🔒 Owner only.',
          );
        }
        await extra.reply('🧹 Wiping database, please wait…');
        const result = await database.resetDatabase({
          includeSession,
          includeOwner,
        });
        const lines = [
          '✅ *Database reset complete*\n',
          '🗄️ *Local tables cleared:* ' + (result.localCleared ? result.localCleared.length : 0),
          '☁️ *Remote mirror cleared:* ' +
            (result.remote && result.remote.remoteCleared ? 'yes' : 'no / not configured'),
        ];
        lines.push('');
        lines.push(
          result.ownerPreserved
            ? '👑 *Owner kept* — ' + (database.getOwners()[0] || 'none')
            : '👑 *Owner cleared* — the paired account is re-claimed on the next connect.',
        );
        if (includeSession) {
          lines.push('');
          lines.push('🔑 *Login session cleared locally.*');
          lines.push(
            '☁️ Note: SESSION_ID is still set, so the bot will re-fetch this session from the Session Server on next start. To fully switch accounts, clear SESSION_ID in .env first and re-pair.',
          );
        } else {
          lines.push('');
          lines.push('🔑 Login session kept — bot stays connected.');
        }
        lines.push('\n_Data will not return after a restart._');
        return extra.reply(lines.join('\n'));
      } catch (error) {
        console.error('ResetBot command error:', error);
        return extra.reply(
          '❌ Failed to reset database: ' + (error && error.message ? error.message : error),
        );
      }
    },
  },

  // ---- .restart (rest) ----
  {
    name: 'restart',
    aliases: ['rest', 'reboot', 'botrestart'],
    description: 'Restart the bot',
    usage: '.restart',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const from = extra?.from || msg.key.remoteJid;
      const sent = await sock.sendMessage(
        from,
        {
          text: '🔄 Restarting...',
        },
        {
          quoted: msg,
        },
      );
      // Flush the database BEFORE the process dies.
      //
      // Database backups are debounced 15s, but this command kills the process
      // after 2.5s, so a setting changed just before .restart was only in the
      // live SQLite file and not yet in the .backup. If the host then loses the
      // live file, boot restores the stale backup and quietly reverts the
      // setting. Reported 2026-12-03: anti-delete and anti-edit came back OFF
      // after .restart.
      try {
        const db = require('../../database.js');
        await db.ready;
        await db.flushBackup?.();
      } catch (_) {
        // A failed flush must never block the restart.
      }
      await new Promise((r) => setTimeout(r, 1500));
      await sock.sendMessage(from, {
        text: `✅ Restarting now`,
        edit: sent.key,
      });
      setTimeout(() => process.exit(1), 1000);
    },
  },

  // ---- .savestatus (save) ----
  {
    name: 'savestatus',
    aliases: ['save', 'savest', 'dlstatus', 'statusave'],
    description: 'Configure status auto-saving: all, private, on (default), or off',
    usage: '.savestatus <all | private | on | off>',
    ownerOnly: false,
    isSaveTrigger,
    shouldAllowStatusReply,
    handleStatusReply,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const prefix = getPrefix();
        const option = String(args[0] || '')
          .trim()
          .toLowerCase();
        if (option) {
          if (!SAVE_STATUS_MODES.has(option)) {
            return extra.reply(
              box('SAVE STATUS', [`✘ Usage: *${prefix}savestatus <all | private | on | off>*`]),
            );
          }
          if (!extra.isOwner && !extra.isSudo) {
            return extra.reply(
              box('SAVE STATUS', ['✘ Only the owner or a sudo user can change this.']),
            );
          }
          database.setBotSetting(MODE_KEY, option);
          const descriptions = {
            all: 'Any status reply is saved; owner replies go to the bot chat',
            private: 'Any status reply is copied to the bot’s DM',
            on: 'Save requests plus owner emoji/sticker replies go to the bot chat (default)',
            off: 'Auto-save disabled',
          };
          return extra.reply(
            box('SAVE STATUS', [`➤ *Mode* : ${option}`, `• ${descriptions[option]}`]),
          );
        }
        const ctx = getMessageContextInfo(msg.message);
        const quotedMsg = ctx?.quotedMessage;
        if (!quotedMsg) {
          if (extra.forwardToSelf) return;
          return extra.reply(
            box('SAVE STATUS', [
              `◷ Current: *${getSaveStatusMode()}*`,
              `➤ *all* : any reply is saved; owner replies go to bot chat`,
              `➤ *private* : any reply copied to bot DM`,
              `➤ *on* : “save / send / please” or owner emoji/sticker replies`,
              `➤ *off* : disabled`,
              `• Set mode: *${prefix}savestatus <mode>*`,
              `• Manual: reply to a status with *${prefix}save*`,
            ]),
          );
        }
        const media = await downloadStatus(quotedMsg);
        const destination = getSaveStatusMode() === 'private' ? getBotSelfJid(sock) : chatId;
        if (destination) await sendSavedStatus(sock, destination, media);
      } catch (error) {
        await extra.reply(box('SAVE STATUS', [`✘ Failed: ${error.message}`]));
      }
    },
  },

  // ---- .setbotname (sbn) ----
  {
    name: 'setbotname',
    aliases: ['sbn', 'setname', 'botname', 'renamebot'],
    description: 'Change bot name (use "reset" to restore default)',
    usage: '.setbotname <new name> | .setbotname reset',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let newBotName = '';
        let isReset = false;
        const firstArg = (args[0] || '').toLowerCase();
        if (firstArg === 'reset' || firstArg === 'default' || firstArg === 'restore') {
          newBotName = DEFAULT_BOT_NAME;
          isReset = true;
        } else {
          // Check if message is a reply
          const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
          if (quotedMsg) {
            const quotedText =
              quotedMsg.conversation ||
              quotedMsg.extendedTextMessage?.text ||
              quotedMsg.imageMessage?.caption ||
              quotedMsg.videoMessage?.caption ||
              '';
            newBotName = quotedText.trim();
          } else {
            newBotName = args.join(' ').trim();
          }
        }
        // Validate
        if (!newBotName) {
          return extra.reply(
            `📝 *Set Bot Name*\n\n` +
              `Current bot name: *${database.getBotSetting('botName')}*\n` +
              `Default bot name:  *${DEFAULT_BOT_NAME}*\n\n` +
              `Usage:\n` +
              `  .setbotname <new name>\n` +
              `  .setbotname reset    — restore default\n` +
              `  Or reply to a message with .setbotname`,
          );
        }
        if (newBotName.length > 50) {
          return extra.reply('❌ Bot name must be 50 characters or less!');
        }
        // Persist to database and update runtime config
        database.setBotSetting('botName', newBotName);
        database.setBotSetting('botName', newBotName);
        const headline = isReset
          ? `✅ Bot name reset to default: *${newBotName}*`
          : `✅ Bot name changed to: *${newBotName}*`;
        await extra.reply(`${headline}\n\nThe new name will be used in menus and other places.`);
      } catch (error) {
        console.error('Setbotname command error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setbotpp (sbp) ----
  {
    name: 'setbotpp',
    aliases: ['sbp', 'setppbot', 'setpp', 'botpp'],
    description: 'Set bot profile picture from image or sticker',
    usage: '.setbotpp (reply to image or sticker)',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        // Check if message is a reply
        const quotedMessage = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (!quotedMessage) {
          return extra.reply('⚠️ Please reply to an image or sticker with the .setbotpp command!');
        }
        // Check if quoted message contains an image or sticker
        const imageMessage = quotedMessage.imageMessage;
        const stickerMessage = quotedMessage.stickerMessage;
        if (!imageMessage && !stickerMessage) {
          return extra.reply('❌ The replied message must contain an image or sticker!');
        }
        // Use whichever message type is available
        const mediaMessage = imageMessage || stickerMessage;
        const tmpDir = getTempDir();
        const imagePath = path.join(tmpDir, `profile_${Date.now()}.jpg`);
        try {
          // Download the media (image or sticker)
          const stream = await downloadContentFromMessage(mediaMessage, 'image');
          const buffer = await streamToBuffer(stream, Math.min(MAX_FILE_SIZE, maxMediaBytes()));
          // Check file size
          if (buffer.length > MAX_FILE_SIZE) {
            return extra.reply(
              `❌ File too large: ${(buffer.length / 1024 / 1024).toFixed(2)}MB (max: ${MAX_FILE_SIZE / 1024 / 1024}MB)`,
            );
          }
          // Save the image
          fs.writeFileSync(imagePath, buffer);
          // Set the profile picture
          await sock.updateProfilePicture(sock.user.id.split(':')[0] + '@s.whatsapp.net', {
            url: imagePath,
          });
          await extra.reply('✅ Successfully updated bot profile picture!');
        } catch (error) {
          console.error('setbotpp error:', error);
          extra.reply('❌ Failed to update profile picture!');
        } finally {
          // Always cleanup temp file
          deleteTempFile(imagePath);
        }
      } catch (error) {
        console.error('setbotpp error:', error);
        extra.reply('❌ Failed to update profile picture!');
      }
    },
  },

  // ---- .setfont (font) ----
  {
    name: 'setfont',
    aliases: ['font', 'botfont', 'replyfont'],
    description: 'Set bot reply font style (20 styles). Does not affect links or @mentions.',
    usage: '.setfont <font name or number> | .setfont list | reply to the list with a number',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const fonts = getFontList();
        const quotedText = getQuotedMessageText(msg);
        if (!args.length || args[0].toLowerCase() === 'list') {
          const current = getCurrentFont();
          let text = `🖋️ *Bot Font Styles*\n━━━━━━━━━━━━━━━\n\n`;
          text += `Current: *${current}*\n\n`;
          fonts.forEach((name, i) => {
            const preview = applyFontPreview(name, 'Hello');
            const marker = name === current ? ' ✅' : '';
            text += `*${i + 1}.* ${name} — ${preview}${marker}\n`;
          });
          text += `\n━━━━━━━━━━━━━━━\nUsage: *${extra.prefix || '.'}setfont <name or number>*\nExample: *${extra.prefix || '.'}setfont gothic*\nOr reply to this list with a number.\nUse *${extra.prefix || '.'}setfont normal* to reset.`;
          return sock.sendMessage(
            extra.from,
            {
              text,
              __keepFancy: true,
            },
            {
              quoted: msg,
            },
          );
        }
        let fontName = args[0].toLowerCase();
        if (/^\d+$/.test(fontName)) {
          const number = parseInt(fontName, 10);
          const quotedMatch = quotedText.match(
            new RegExp(`(?:^|\\n)\\s*\\*${number}\\.\\*\\s+([^\\s—-]+)`, 'm'),
          );
          if (quotedText.includes('Bot Font Styles') && quotedMatch) {
            fontName = quotedMatch[1].toLowerCase();
          } else {
            const idx = number - 1;
            if (idx >= 0 && idx < fonts.length) {
              fontName = fonts[idx];
            } else {
              return extra.reply(`❌ Pick a number between 1 and ${fonts.length}.`);
            }
          }
        }
        if (!FONTS[fontName]) {
          return extra.reply(
            `❌ Font "${fontName}" not found.\n\nUse *${extra.prefix || '.'}setfont list* to see all available fonts.`,
          );
        }
        if (extra.react) {
          try {
            await extra.react('⏳');
          } catch (_) {}
        }
        setCurrentFont(fontName);
        const preview = applyFontPreview(fontName, 'Bot font has been updated!');
        await extra.reply({
          text: `Font set to ${fontName}\nPreview: ${preview}`,
          __keepFancy: true,
        });
        if (extra.react) {
          try {
            await extra.react('✅');
          } catch (_) {}
        }
      } catch (error) {
        if (extra.react) {
          try {
            await extra.react('❌');
          } catch (_) {}
        }
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setgitmedialink (sgml) ----
  {
    name: 'setgitmedialink',
    aliases: ['sgml', 'setgithublink', 'setgitlink', 'setgithub', 'gitlink'],
    description: 'Set the global GitHub link shown in menus and settings',
    usage: '.setgitmedialink <https://github.com/owner/repository>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const prefix = database.getBotSetting('prefix') || '.';
      const value = args.join(' ').trim();
      if (!value) {
        return extra.reply(
          `Usage: *${prefix}setgitmedialink <link>*\nExample: *${prefix}setgitmedialink https://github.com/owner/repository*`,
        );
      }
      const link = validUrl(value);
      if (!link) return extra.reply('❌ Please provide a valid http:// or https:// link.');
      database.setBotSetting('socialGithub', link);
      return extra.reply(`✅ Global GitHub link updated:\n${link}`);
    },
  },

  // ---- .setigmedialink (siml) ----
  {
    name: 'setigmedialink',
    aliases: ['siml', 'setinstagramlink', 'setiglink', 'setinstagram', 'iglink'],
    description: 'Set the global Instagram link shown in menus and settings',
    usage: '.setigmedialink <https://instagram.com/your_account>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const prefix = database.getBotSetting('prefix') || '.';
      const value = args.join(' ').trim();
      if (!value) {
        return extra.reply(
          `Usage: *${prefix}setigmedialink <link>*\nExample: *${prefix}setigmedialink https://instagram.com/your_account*`,
        );
      }
      const link = setigmedialinkValidUrl(value);
      if (!link) return extra.reply('❌ Please provide a valid http:// or https:// link.');
      database.setBotSetting('socialInstagram', link);
      return extra.reply(`✅ Global Instagram link updated:\n${link}`);
    },
  },

  // ---- .setmaxwarn (smw) ----
  {
    name: 'setmaxwarn',
    aliases: ['smw', 'maxwarn', 'warnlimit', 'setwarnlimit', 'warnmax'],
    description: 'Set how many warnings a member gets before being removed',
    usage: '.setmaxwarn <1-20>',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const prefix = database.getBotSetting('prefix') || '.';
        const current = database.getBotSetting('maxWarnings');
        const raw = String(args[0] || '').trim();
        if (!raw) {
          return extra.reply(
            setmaxwarnBox([
              `⚠️ *Current limit:* *${current}* warning${current === 1 ? '' : 's'}`,
              '',
              `Members are removed once they reach it.`,
              '',
              `💡 *${prefix}setmaxwarn <${MIN}-${MAX}>*`,
              `   Example: *${prefix}setmaxwarn 5*`,
            ]),
          );
        }
        if (!/^\d+$/.test(raw)) {
          return extra.reply(
            setmaxwarnBox([
              `❌ *${raw}* is not a number.`,
              '',
              `Use a whole number from ${MIN} to ${MAX}.`,
            ]),
          );
        }
        const value = parseInt(raw, 10);
        if (value < MIN || value > MAX) {
          return extra.reply(
            setmaxwarnBox([`❌ Out of range.`, '', `Choose a value from *${MIN}* to *${MAX}*.`]),
          );
        }
        if (value === current) {
          return extra.reply(setmaxwarnBox([`ℹ️ Already set to *${value}*.`]));
        }
        database.setBotSetting('maxWarnings', value);
        return extra.reply(
          setmaxwarnBox([
            `✅ *Warning limit set to ${value}.*`,
            '',
            `Members are now removed after *${value}* warning${value === 1 ? '' : 's'}.`,
            `_Was ${current}._`,
          ]),
        );
      } catch (error) {
        console.error('SetMaxWarn command error:', error);
        return extra.reply(
          setmaxwarnBox(['❌ *Failed to update warning limit*', '', error.message]),
        );
      }
    },
  },

  // ---- .setmenu (sem) ----
  {
    name: 'setmenu',
    aliases: ['sem', 'menustyle', 'menuset', 'menusettings'],
    description: 'Set menu style and display details',
    usage: '.setmenu <1-6> | .setmenu <memory|uptime|plugins|progress> [on|off] | .setmenu all <on|off>',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const first = String(args[0] || '')
          .trim()
          .toLowerCase();
        const second = String(args[1] || '')
          .trim()
          .toLowerCase();
        const prefix = database.getBotSetting('prefix') || '.';
        if (!first || first === 'status') {
          const current = database.getMenuSettings();
          const lines = settingsLines(current);
          lines.push('', '*Available Styles:*');
          for (const [style, description] of Object.entries(MENU_STYLES)) {
            lines.push(`  *${style}.* ${description}${style === current.menuStyle ? ' ✅' : ''}`);
          }
          lines.push(
            '',
            `💡 Style: *${prefix}setmenu <1-6>*`,
            `💡 Details: *${prefix}setmenu memory on|off*`,
            `💡 Flip one: *${prefix}setmenu memory*`,
            `💡 Flip all: *${prefix}setmenu all off*`,
            `   Options: memory, uptime, plugins (commands), progress`,
          );
          return extra.reply(setmenuBox(lines));
        }
        if (database.MENU_STYLE_VALUES.includes(first)) {
          database.updateMenuSettings({
            menuStyle: first,
          });
          return extra.reply(
            setmenuBox([
              `✅ *Menu style set to Style ${first}!*`,
              '',
              `📋 ${MENU_STYLES[first]}`,
              '',
              `Send *${prefix}menu* to preview the new style.`,
            ]),
          );
        }
        // `.setmenu all on|off` — flip every display detail at once.
        if (first === 'all') {
          if (!['on', 'off'].includes(second)) {
            return extra.reply(
              setmenuBox(['⚠️ Choose *on* or *off*.', '', `Example: *${prefix}setmenu all off*`]),
            );
          }
          const enabled = second === 'on';
          const patch = {};
          for (const o of Object.values(DISPLAY_OPTIONS)) patch[o.key] = enabled;
          database.updateMenuSettings(patch);
          return extra.reply(
            setmenuBox([
              `✅ *All menu details* are now ${flag(enabled)}.`,
              ...settingsLines(database.getMenuSettings()).slice(2),
              '',
              `Send *${prefix}menu* to preview the change.`,
            ]),
          );
        }
        const option = DISPLAY_OPTIONS[first];
        if (option) {
          let enabled;
          if (second === 'on' || second === 'off') {
            enabled = second === 'on';
          } else if (!second || second === 'toggle') {
            // Bare `.setmenu memory` flips whatever it is now, so you do not
            // have to check the current state before changing it.
            enabled = !database.getMenuSettings()[option.key];
          } else {
            return extra.reply(
              setmenuBox([
                `⚠️ Choose *on* or *off* for ${option.label}.`,
                '',
                `Example: *${prefix}setmenu ${first} on*`,
                `Or just *${prefix}setmenu ${first}* to flip it.`,
              ]),
            );
          }
          database.updateMenuSettings({
            [option.key]: enabled,
          });
          return extra.reply(
            setmenuBox([
              `✅ *${option.label}* is now ${flag(enabled)}.`,
              ...settingsLines(database.getMenuSettings()).slice(2),
              '',
              `Send *${prefix}menu* to preview the change.`,
            ]),
          );
        }
        return extra.reply(
          setmenuBox([
            '❌ *Invalid menu setting!*',
            '',
            `Choose a style from *1* to *6*, or use one of:`,
            '*memory*, *uptime*, *plugins* (or *commands*), *progress*, *all*',
          ]),
        );
      } catch (error) {
        console.error('SetMenu command error:', error);
        await extra.reply(setmenuBox(['❌ *Failed to update menu settings*', '', error.message]));
      }
    },
  },

  // ---- .setmenuimage (smi) ----
  {
    name: 'setmenuimage',
    aliases: ['smi', 'setmenuimg', 'setbotimage', 'setbotimg', 'botimage', 'menuimage', 'menuimg'],
    description: 'Set the SQLite-backed menu image from an image, URL, or user profile',
    usage: '.setmenuimage (reply to image) | .setmenuimage <url> | .setmenuimage @user | .setmenuimage reset',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const prefix = database.getBotSetting('prefix') || '.';
        if (args[0] && args[0].toLowerCase() === 'reset') {
          database.clearMenuImageData();
          return extra.reply(
            '✅ Custom menu image removed. June X will use a bundled default image.',
          );
        }
        if (args[0] && /^https?:\/\//i.test(args[0])) {
          await extra.react('⏳');
          try {
            const buffer = await downloadFromUrl(args[0]);
            await saveImage(buffer);
            applyMenuStyle3();
            await extra.react('✅');
            return extra.reply('✅ Menu image saved! Menu style auto-set to Style 3.');
          } catch (error) {
            return extra.reply(`❌ Failed to download image: ${error.message}`);
          }
        }
        const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid;
        if (mentioned?.length) {
          await extra.react('⏳');
          try {
            const profilePictureUrl = await sock.profilePictureUrl(mentioned[0], 'image');
            const buffer = await downloadFromUrl(profilePictureUrl);
            await saveImage(buffer);
            applyMenuStyle3();
            await extra.react('✅');
            return extra.reply("✅ Menu image saved from the mentioned user's profile picture!");
          } catch (_) {
            return extra.reply(
              "❌ Could not get the mentioned user's profile picture. They may not have one set.",
            );
          }
        }
        const context = msg.message?.extendedTextMessage?.contextInfo;
        const quotedMessage = context?.quotedMessage;
        if (!quotedMessage) {
          return extra.reply(
            `📷 *Set Menu Image*\n\n` +
              `*Methods:*\n` +
              `• Reply to an image: *${prefix}setmenuimage*\n` +
              `• From URL: *${prefix}setmenuimage <url>*\n` +
              `• From user: *${prefix}setmenuimage @user*\n` +
              `• Remove: *${prefix}setmenuimage reset*`,
          );
        }
        const imageMessage = quotedMessage.imageMessage || quotedMessage.stickerMessage;
        if (!imageMessage) {
          return extra.reply('❌ Reply to an *image* or *sticker*.');
        }
        await extra.react('⏳');
        const targetMessage = {
          key: {
            remoteJid: chatId,
            id: context.stanzaId,
            participant: context.participant,
          },
          message: quotedMessage,
        };
        const mediaBuffer = await downloadMediaMessage(
          targetMessage,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!mediaBuffer || mediaBuffer.length === 0) {
          return extra.reply(
            '❌ Failed to download the image. Try sending a fresh image and replying to it.',
          );
        }
        await saveImage(mediaBuffer);
        applyMenuStyle3();
        await extra.react('✅');
        await extra.reply('✅ Menu image saved to SQLite! Menu style auto-set to Style 3.');
      } catch (error) {
        console.error('setmenuimage error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setnewsletter (sn) ----
  {
    name: 'setnewsletter',
    aliases: ['sn', 'setnl', 'setchannel', 'channeljid'],
    description: 'Set or change the newsletter JID for menu forwarding (owner only)',
    usage: '.setnewsletter <newsletter JID>',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        let newsletterJid = '';
        // Check if we're currently in a newsletter chat
        if (msg.key.remoteJid && msg.key.remoteJid.endsWith('@newsletter')) {
          newsletterJid = msg.key.remoteJid;
        } else if (msg.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
          const contextInfo = msg.message.extendedTextMessage.contextInfo;
          // Recursive function to search for newsletter JID in any field
          const findNewsletterJid = (obj, depth = 0) => {
            if (depth > 5 || !obj || typeof obj !== 'object') return null;
            for (const key in obj) {
              const value = obj[key];
              if (typeof value === 'string' && value.endsWith('@newsletter')) {
                return value;
              }
              if (typeof value === 'object' && value !== null) {
                const found = findNewsletterJid(value, depth + 1);
                if (found) return found;
              }
            }
            return null;
          };
          // Search entire contextInfo object for any @newsletter JID
          newsletterJid = findNewsletterJid(contextInfo);
          // If we still don't have a newsletter JID, show error
          if (!newsletterJid) {
            return extra.reply(
              '❌ The replied message is not from a newsletter!\n\nPlease reply to a newsletter message or provide a newsletter JID directly.',
            );
          }
        } else if (args[0]) {
          // Get JID from command arguments
          newsletterJid = args[0].trim();
        } else {
          // Show current status
          const currentJid = database.getBotSetting('newsletterJid') || 'Not set';
          return extra.reply(
            `📰 *Newsletter Configuration*\n\n` +
              `Current Newsletter JID: \`${currentJid}\`\n` +
              `Newsletter Name: ${database.getBotSetting('botName')}\n\n` +
              `Usage:\n` +
              `  .setnewsletter <newsletter JID>\n` +
              `  Or reply to a newsletter message with .setnewsletter\n\n` +
              `Example: .setnewsletter 120363161513685998@newsletter`,
          );
        }
        // Validate JID format (should end with @newsletter)
        if (!newsletterJid.endsWith('@newsletter')) {
          return extra.reply(
            '❌ Invalid newsletter JID format!\n\nNewsletter JID must end with `@newsletter`\nExample: `120363161513685998@newsletter`',
          );
        }
        // Persisted below through the config setter, which writes to SQLite.

        // Update in-memory config
        database.setBotSetting('newsletterJid', newsletterJid);
        await extra.reply(
          `✅ Newsletter JID updated successfully!\n\n` +
            `📰 Newsletter JID: \`${newsletterJid}\`\n` +
            `📛 Newsletter Name: ${database.getBotSetting('botName')}\n\n` +
            `The menu will now forward from this newsletter.`,
        );
      } catch (error) {
        console.error('SetNewsletter command error:', error);
        await extra.reply(`❌ Failed to set newsletter JID: ${error.message}`);
      }
    },
  },

  // ---- .setownername (son) ----
  {
    name: 'setownername',
    aliases: ['son', 'setowner', 'ownername'],
    description: 'Change the bot owner display name',
    usage: '.setownername <new name>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let newName = '';
        const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (quotedMsg) {
          newName = (quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || '').trim();
        } else {
          newName = args.join(' ').trim();
        }
        if (!newName) {
          const current = Array.isArray(database.getOwnerNames())
            ? database.getOwnerNames()[0]
            : database.getOwnerNames();
          return extra.reply(
            `👑 *Set Owner Name*\n\nCurrent: *${current}*\n\nUsage: ${database.getBotSetting('prefix')}setownername <new name>`,
          );
        }
        if (newName.length > 50) {
          return extra.reply('❌ Owner name must be 50 characters or less!');
        }
        // Assign, do not mutate. database.getOwnerNames() is a getter that builds a
        // fresh array from SQLite, so `database.getOwnerNames()[0] = x` would change a
        // throwaway copy. Assigning goes through the setter and persists.
        database.setOwnerNames([newName]);
        await extra.reply(`✅ Owner name changed to: *${newName}*`);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setownernumber (seon) ----
  {
    name: 'setownernumber',
    aliases: ['seon', 'setowner_number', 'setown', 'ownernumber'],
    description: 'Change the bot owner number',
    usage: '.setownernumber <number>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let newNumber = '';
        const mentioned = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid;
        if (mentioned && mentioned.length > 0) {
          newNumber = mentioned[0].split('@')[0];
        } else if (args.length > 0) {
          newNumber = args[0].replace(/[^0-9]/g, '');
        }
        if (!newNumber) {
          const current = database.getOwners();
          const shown = current.length ? current.map((n) => `*${n}*`).join(', ') : '_none set_';
          return extra.reply(
            `📱 *Set Owner Number*\n\nCurrent: ${shown}\n\n` +
              `Usage:\n${database.getBotSetting('prefix')}setownernumber <number>\n${database.getBotSetting('prefix')}setownernumber @mention\n\n` +
              `_This replaces the entire owner list._\n_Only needed when the bot runs on a different number from yours — the paired account is claimed automatically._`,
          );
        }
        if (newNumber.length < 7 || newNumber.length > 15) {
          return extra.reply('❌ Invalid phone number! Must be 7-15 digits.');
        }
        // Replace the whole list. This used to rewrite only slot [0] of the
        // hardcoded array in config.js, silently leaving the remaining entries
        // as owners, and the file was overwritten on the next boot anyway.
        // SQLite lives in a directory the loader preserves, so this persists.
        // 'command' marks this as deliberate, so the startup claim will never
        // replace it even if the bot is later paired to a different account.
        database.setOwners([newNumber], 'command');
        await extra.reply(
          `✅ Owner set to: *${newNumber}*\n\n` + `_Any previous owners have been removed._`,
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setpack (spac) ----
  {
    name: 'setpack',
    aliases: ['spac', 'setpackname', 'setstickerpack', 'packname'],
    description: 'Set the sticker pack name and author used on every sticker the bot makes',
    usage: '.setpack name <text> | .setpack author <text> | .setpack reset',
    adminOnly: false,
    botAdminOnly: false,
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const prefix = database.getBotSetting('prefix') || '.';
        const sub = String(args[0] || '')
          .trim()
          .toLowerCase();
        const value = args.slice(1).join(' ').trim();
        if (!sub || sub === 'status') {
          return extra.reply(setpackBox(statusLines(prefix)));
        }
        if (sub === 'reset') {
          const d = database.BOT_SETTINGS_DEFAULTS;
          database.setBotSetting('packname', d.packname);
          database.setBotSetting('author', d.author);
          database.setBotSetting('stickerAuthor', d.stickerAuthor);
          return extra.reply(
            setpackBox(['♻️ *Reset to defaults.*', '', ...statusLines(prefix).slice(0, 2)]),
          );
        }
        if (sub !== 'name' && sub !== 'author') {
          return extra.reply(
            setpackBox([
              '❌ *Unknown option.*',
              '',
              `Use *name*, *author* or *reset*.`,
              `Example: *${prefix}setpack name My Pack*`,
            ]),
          );
        }
        if (!value) {
          return extra.reply(
            setpackBox([
              `⚠️ Provide a value.`,
              '',
              `Example: *${prefix}setpack ${sub} ${sub === 'name' ? 'My Pack' : 'My Name'}*`,
            ]),
          );
        }
        if (value.length > 60) {
          return extra.reply(setpackBox(['❌ Too long. Maximum 60 characters.']));
        }
        if (sub === 'name') {
          database.setBotSetting('packname', value);
        } else {
          // keep both in step — see the note at the top of this file
          database.setBotSetting('author', value);
          database.setBotSetting('stickerAuthor', value);
        }
        return extra.reply(
          setpackBox([
            `✅ *${sub === 'name' ? 'Pack name' : 'Author'}* updated.`,
            '',
            ...statusLines(prefix).slice(0, 2),
            '',
            '_Make a sticker to see the change._',
          ]),
        );
      } catch (error) {
        console.error('SetPack command error:', error);
        return extra.reply(setpackBox(['❌ *Failed to update sticker pack*', '', error.message]));
      }
    },
  },

  // ---- .setprefix (spre) ----
  {
    name: 'setprefix',
    aliases: ['spre', 'prefix', 'changeprefix'],
    description: 'Change bot command prefix. Use "none" for no prefix.',
    usage: '.setprefix <new prefix | none>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          const current = database.getBotSetting('prefix') || '(none)';
          return extra.reply(
            `📌 Current prefix: ${current}\n\n` +
              `Usage: ${database.getBotSetting('prefix') || ''}setprefix <new prefix>\n` +
              `Use *${database.getBotSetting('prefix') || ''}setprefix none* to remove the prefix.`,
          );
        }
        const input = args[0].toLowerCase();
        const newPrefix = input === 'none' ? '' : args[0];
        // String.length counts UTF-16 code units, not user-perceived characters.
        // Count grapheme clusters so emoji prefixes (including joined emoji) work.
        const prefixLength =
          typeof Intl.Segmenter === 'function'
            ? Array.from(
                new Intl.Segmenter(undefined, {
                  granularity: 'grapheme',
                }).segment(newPrefix),
              ).length
            : Array.from(newPrefix).length;
        if (prefixLength > 3) {
          return extra.reply('❌ Prefix must be 1-3 characters long!');
        }
        // Persist to database and update runtime config
        database.setBotSetting('prefix', newPrefix);
        if (newPrefix === '') {
          await extra.reply(
            `✅ Prefix removed! Commands now work without a prefix.\n\nExample: menu, ping, help`,
          );
        } else {
          await extra.reply(
            `✅ Prefix changed to: ${newPrefix}\n\nNew command format: ${newPrefix}command`,
          );
        }
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .settimezone (stz) ----
  {
    name: 'settimezone',
    aliases: ['stz', 'settz', 'timezone', 'changetz'],
    description: 'Set bot timezone for time display',
    usage: '.settimezone <timezone>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args.length || args[0].toLowerCase() === 'list') {
          let text =
            `🌍 *Set Timezone*\n\n` +
            `🕐 Active now: *${database.getTimeZone()}* _(${database.getTimeZoneSource()})_\n` +
            `💾 Saved setting: *${database.getBotSetting('timezone') || 'not set'}*\n\n`;
          text += `*Common Timezones:*\n`;
          COMMON_TIMEZONES.forEach((tz) => {
            const marker = tz === database.getBotSetting('timezone') ? ' ✅' : '';
            try {
              const time = new Date().toLocaleString('en-US', {
                timeZone: tz,
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              });
              text += `• ${tz} — ${time}${marker}\n`;
            } catch {
              text += `• ${tz}${marker}\n`;
            }
          });
          text += `\nUsage: *${database.getBotSetting('prefix')}settimezone Asia/Kolkata*\nOr: *${database.getBotSetting('prefix')}settimezone auto* → detect from phone number`;
          return extra.reply(text);
        }
        const newTz = args.join(' ').trim();
        if (newTz.toLowerCase() === 'auto') {
          database.setBotSetting('timezone', 'auto');
          const tz = database.getTimeZone();
          const src = database.getTimeZoneSource();
          const how =
            src === 'auto:owner'
              ? '📱 owner number'
              : src === 'auto:paired'
                ? '📱 paired number'
                : src === 'env'
                  ? '🌍 TIMEZONE env'
                  : '📦 bot default';
          return extra.reply(
            `🔄 *Timezone: AUTO*\n\n` +
              `🌍 Detected: *${tz}* — from ${how}\n\n` +
              `_Times follow the phone number's country (owner number first, then the paired number)._\n` +
              `_Change your number with .setownernumber — the timezone follows instantly, no restart._\n` +
              `_Lock a fixed zone anytime with .settimezone <zone>._`,
          );
        }
        try {
          new Date().toLocaleString('en-US', {
            timeZone: newTz,
          });
        } catch {
          return extra.reply(
            `❌ Invalid timezone: *${newTz}*\n\nUse *${database.getBotSetting('prefix')}settimezone list* to see valid options.`,
          );
        }
        // Persist to database and update runtime config
        database.setBotSetting('timezone', newTz);
        const now = new Date().toLocaleString('en-US', {
          timeZone: newTz,
          dateStyle: 'full',
          timeStyle: 'long',
        });
        await extra.reply(`✅ Timezone set to: *${newTz}*\n\n🕐 Current time: ${now}`);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setvvcmd (sv) ----
  {
    name: 'setvvcmd',
    aliases: ['sv', 'vvcommand', 'setvv'],
    description: 'Set the command used to save quoted view-once media',
    usage: '.setvvcmd <name|reset>',
    ownerOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      if (!extra.isOwner) return extra.reply(database.MESSAGES.ownerOnly);
      const raw = String(args[0] || '')
        .toLowerCase()
        .replace(/^\./, '');
      const current = String(database.getBotSetting(SETTING_KEY) || DEFAULT_COMMAND).toLowerCase();
      if (!raw) {
        return extra.reply(
          `*VIEW-ONCE SAVER COMMAND*\n\nCurrently: .${current}\n\n` +
            'Change it: `.setvvcmd <name>`\nReset to default: `.setvvcmd reset`\n\n' +
            'Example: `.setvvcmd save` → reply to view-once media with `.save`.',
        );
      }
      if (raw === 'reset' || raw === 'default') {
        database.setBotSetting(SETTING_KEY, DEFAULT_COMMAND);
        return extra.reply('✅ View-once saver command reset to *.vv*.');
      }
      if (!/^[a-z][a-z0-9]{0,24}$/.test(raw)) {
        return extra.reply(
          'ℹ️ *Usage:* `.setvvcmd <name>`\n' +
            'Name must start with a letter and contain only letters/numbers (max 25 characters).',
        );
      }
      const occupied = extra.commands?.get(raw);
      if (occupied && occupied.name !== 'viewonce') {
        return extra.reply(
          `❌ The command ".${raw}" already belongs to *${occupied.name}*. Choose another name.`,
        );
      }
      database.setBotSetting(SETTING_KEY, raw);
      return extra.reply(
        `✅ View-once saver command is now *.${raw}*.\n\n` +
          `Reply to a view-once message with .${raw} to save it. ` +
          'The built-in `.vv`, `.vo`, `.viewonce`, and `.rvo` aliases remain available.',
      );
    },
  },

  // ---- .shutdown (off) ----
  {
    name: 'shutdown',
    aliases: ['off', 'stop', 'kill', 'botstop'],
    description: 'Shut down the bot and keep it offline',
    usage: '.shutdown',
    ownerOnly: true,
    async execute(sock, msg, args, { from, reply }) {
      console.log('[ BOT ] Shutdown command received. Triggering Nuclear Shutdown...');
      try {
        await reply('☢️ *Nuclear Shutdown Engaged.* Forcing server offline...');
        // Wait 2 seconds so the message finishes sending before the socket closes.
        await new Promise((resolve) => setTimeout(resolve, 2000));
      } catch (e) {
        console.error('Error sending shutdown feedback:', e);
      }
      // Standard shutdown: graceful close (socket/queues/keep-alive/SQLite
      // flush+close) → arm the 3-kill chain → exit 44 (utils/shutdown.js).
      await shutdownNow();
    },
  },

  // ---- .stealth (ste) ----
  {
    name: 'stealth',
    aliases: ['ste', 'stealthmode', 'ghost', 'ghostmode', 'stealthbot'],
    description: 'Toggle complete stealth (no presence, no read receipts)',
    usage: '.stealth <on|off>',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const opt = (args[0] || '').toLowerCase().trim();
        if (!opt || !['on', 'off'].includes(opt)) {
          const on = stealthMode.isEnabled();
          return extra.reply(
            `👻 *Stealth Mode:* ${on ? 'ON ✅' : 'OFF ❌'}\n\n` +
              `*Usage:* .stealth <on|off>\n\n` +
              `*What it does:*\n` +
              `• Blocks all presence updates (typing, recording, online, last seen)\n` +
              `• Blocks all read receipts (chats and statuses)\n` +
              `• Bot connects without the "online" mark\n\n` +
              `*While stealth is ON:*\n` +
              `✓ No "typing…" indicator\n` +
              `✓ No "online" status\n` +
              `✓ Chats stay grey-ticked (no blue doubles)\n\n` +
              `_autotyping, autorecording, alwaysonline and autoread are muted while stealth is on — their settings are kept and resume when you turn stealth off._`,
          );
        }
        const turnOn = opt === 'on';
        stealthMode.setEnabled(turnOn);
        if (turnOn) {
          // 'unavailable' is the one presence stealth lets through — use it
          // to go dark immediately, without waiting for the next reconnect.
          try {
            await sock.sendPresenceUpdate('unavailable');
          } catch (_) {}
          return extra.reply(
            `👻 *Stealth Mode: ON*\n\n` +
              `✓ Bot is now completely invisible\n` +
              `✓ No presence updates\n` +
              `✓ No read receipts\n\n` +
              `_Use .stealth off when you want presence again._`,
          );
        }
        return extra.reply(
          `👻 *Stealth Mode: OFF*\n\n` +
            `✓ Presence updates enabled\n` +
            `✓ Read receipts enabled\n\n` +
            `_autotyping / autorecording / alwaysonline / autoread resume their own settings now._`,
        );
      } catch (err) {
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .sudolist (slis) ----
  {
    name: 'sudolist',
    aliases: ['slis', 'modlist', 'listsudo', 'sudos', 'sudousers'],
    description: 'List all sudo (moderator) users',
    usage: '.sudolist',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, reply } = extra;
      const mods = database.getModerators();
      if (!mods || mods.length === 0) {
        return reply('📭 No sudo users have been added yet.\n\nUse *.addsudo* to add one.');
      }
      const mentions = [];
      const mentionSet = new Set();
      const lines = await Promise.all(
        mods.map((id, index) =>
          formatModerator(sock, id, index, from, extra.groupMetadata, mentions, mentionSet),
        ),
      );
      await sock.sendMessage(
        from,
        {
          text: `👑 *Sudo Users (${mods.length})*\n\n${lines.join('\n')}\n\n_These users can run moderator-level commands._`,
          mentions,
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .disable (dis) ----
  {
    name: 'disable',
    aliases: ['dis', 'cmdoff', 'disablecmd'],
    description: 'Disable a command at runtime (owner/sudo keep access)',
    usage: '.disable <command | list>',
    ownerOnly: true,
    execute: makeHandler(false),
  },

  // ---- .enable (ena) ----
  {
    name: 'enable',
    aliases: ['ena', 'cmdon', 'enablecmd'],
    description: 'Re-enable a disabled command',
    usage: '.enable <command | all | list>',
    ownerOnly: true,
    execute: makeHandler(true),
  },

  // ---- .tostatus (tst) ----
  {
    name: 'tostatus',
    aliases: ['tst', 'tostory', 'poststatus', 'statuspost'],
    description: 'Post a story to WhatsApp status (owner only)',
    usage: '.tostatus [text] OR reply to image/video/audio with .tostatus [caption]',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const caption = args.join(' ').trim();
        // Resolve media from quoted message or direct attachment
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;
        const directMsg = msg.message;
        let media = null;
        if (quoted) media = await extractMedia(quoted).catch(() => null);
        if (!media) media = await extractMedia(directMsg).catch(() => null);
        // Show usage if nothing was provided
        if (!media && !caption) {
          return extra.reply(
            `📖 *tostatus — Post to WhatsApp Status*\n\n` +
              `*Text story:*\n  ${database.getBotSetting('prefix')}tostatus Hello World!\n\n` +
              `*Image story:*\n  Reply to an image with ${database.getBotSetting('prefix')}tostatus [caption]\n\n` +
              `*Video story:*\n  Reply to a video with ${database.getBotSetting('prefix')}tostatus [caption]\n\n` +
              `*Audio story:*\n  Reply to audio or a voice note with ${database.getBotSetting('prefix')}tostatus\n\n` +
              `_Aliases: ${database.getBotSetting('prefix')}tst · ${database.getBotSetting('prefix')}tostory · ${database.getBotSetting('prefix')}poststatus_`,
          );
        }
        // Build the status payload with explicit mimetype (required by Baileys)
        let payload;
        let typeLabel;
        if (media) {
          const finalCaption = caption || media.caption;
          if (media.type === 'image') {
            payload = {
              image: media.buffer,
              mimetype: media.mime || 'image/jpeg',
              caption: finalCaption,
            };
            typeLabel = '🖼️ Image';
          } else if (media.type === 'video') {
            payload = {
              video: media.buffer,
              mimetype: media.mime || 'video/mp4',
              caption: finalCaption,
              gifPlayback: false,
            };
            typeLabel = '🎬 Video';
          } else if (media.type === 'audio') {
            const voiceNote = await prepareAudioForStatus(media);
            payload = {
              audio: voiceNote,
              mimetype: 'audio/ogg; codecs=opus',
              ptt: true,
            };
            typeLabel = '🎙️ Voice status';
          } else {
            return extra.reply('❌ Only images, videos, and audio can be posted as a story.');
          }
        } else {
          payload = {
            text: caption,
            backgroundColor: randomBg(),
            font: 2,
          };
          typeLabel = '📝 Text';
        }
        // Resolve the contact/group recipient list, including mapped LIDs.
        const statusJidList = await getStatusJidList(sock);
        await sock
          .sendMessage(chatId, {
            react: {
              text: '⏳',
              key: msg.key,
            },
          })
          .catch(() => {});
        // Post to status@broadcast, then give the upload real time to
        // finish propagating before we consider it "posted".
        const statusOptions = {
          statusJidList,
        };
        if (payload.backgroundColor) {
          statusOptions.backgroundColor = payload.backgroundColor;
          statusOptions.font = payload.font;
        } else if (media?.type === 'audio') {
          statusOptions.backgroundColor = randomBg();
        }
        await sock.sendMessage(tostatusStatusJid, payload, statusOptions);
        await waitForUploadToSettle(media);
        await sock
          .sendMessage(chatId, {
            react: {
              text: '✅',
              key: msg.key,
            },
          })
          .catch(() => {});
        let confirmText = `✅ *Story Posted to Status!*\n\n` + `📋 *Type:* ${typeLabel}\n`;
        const displayCaption = caption || media?.caption || '';
        if (displayCaption) confirmText += `💬 *Caption:* ${displayCaption}\n`;
        confirmText += `⏱️ *Upload:* fully settled before confirming`;
        await sock.sendMessage(
          chatId,
          {
            text: confirmText,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[tostatus] error:', error);
        await sock
          .sendMessage(extra.from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          })
          .catch(() => {});
        await extra.reply(`❌ Failed to post story:\n${error.message}`);
      }
    },
  },

  // ---- .toviewonce (tvo) ----
  {
    name: 'toviewonce',
    aliases: ['tvo', 'tovo', 'tovv', 'vvmedia'],
    description: 'Resend replied-to image, video, or audio as view-once media',
    usage: '.toviewonce (reply to an image, video, or audio message)',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const chatId = extra.from || msg.key?.remoteJid;
      const message = toviewonceUnwrapMessage(msg.message);
      const context =
        message?.extendedTextMessage?.contextInfo ||
        message?.imageMessage?.contextInfo ||
        message?.videoMessage?.contextInfo ||
        message?.audioMessage?.contextInfo ||
        message?.documentMessage?.contextInfo;
      const quoted = context?.quotedMessage;
      if (!quoted) {
        return await extra.reply('Reply to an image, video, or audio message with `.toviewonce`.');
      }
      if (isViewOnce(quoted)) {
        return await extra.reply('That message is already view-once.');
      }
      const media = toviewonceGetQuotedMedia(quoted);
      if (!media) {
        return await extra.reply(
          'Only image, video, and audio messages can be resent as view-once.',
        );
      }
      if (!media.content.url && !media.content.directPath) {
        return await extra.reply(
          'The quoted media has no downloadable data. Try a recent media message.',
        );
      }
      let tmpPath = null;
      try {
        const importedBaileys = require('@whiskeysockets/baileys');
        const baileys = importedBaileys?.default?.downloadContentFromMessage
          ? importedBaileys.default
          : importedBaileys;
        if (typeof baileys.downloadContentFromMessage !== 'function') {
          throw new Error('The active Baileys package does not expose downloadContentFromMessage');
        }
        const extension =
          media.messageType === 'imageMessage'
            ? 'jpg'
            : media.messageType === 'videoMessage'
              ? 'mp4'
              : 'audio';
        tmpPath = createTempFilePath('toviewonce', extension);
        const stream = await baileys.downloadContentFromMessage(media.content, media.mediaType);
        await pipeline(stream, fs.createWriteStream(tmpPath));
        if (!fs.existsSync(tmpPath) || fs.statSync(tmpPath).size === 0) {
          throw new Error('Media download returned no data');
        }
        if (media.messageType === 'imageMessage') {
          await sock.sendMessage(
            chatId,
            {
              image: {
                url: tmpPath,
              },
              ...(media.content.caption
                ? {
                    caption: media.content.caption,
                  }
                : {}),
              viewOnce: true,
            },
            {
              quoted: msg,
            },
          );
        } else if (media.messageType === 'videoMessage') {
          await sock.sendMessage(
            chatId,
            {
              video: {
                url: tmpPath,
              },
              ...(media.content.caption
                ? {
                    caption: media.content.caption,
                  }
                : {}),
              mimetype: media.content.mimetype || 'video/mp4',
              gifPlayback: !!media.content.gifPlayback,
              viewOnce: true,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            chatId,
            {
              audio: {
                url: tmpPath,
              },
              mimetype: media.content.mimetype || 'audio/mp4',
              ptt: !!media.content.ptt,
              viewOnce: true,
            },
            {
              quoted: msg,
            },
          );
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        await extra.reply(
          `❌ Could not convert the quoted media to view-once: ${error.message || 'Unknown error'}`,
        );
      } finally {
        if (tmpPath) deleteTempFile(tmpPath);
      }
    },
  },

  // ---- .unblock (ul) ----
  {
    name: 'unblock',
    aliases: ['ul', 'unblockuser', 'unban'],
    description: 'Unblock one or more users (mention, reply, or phone number)',
    usage: '.unblock @user | .unblock 254140480956 | reply to a user with .unblock',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const targets = new Set();
        for (const m of ctx?.mentionedJid || []) {
          const jid = unblockToWhatsappNetJid(m);
          if (jid) targets.add(jid);
        }
        if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          const jid = unblockToWhatsappNetJid(ctx.participant);
          if (jid) targets.add(jid);
        }
        for (const tok of args) {
          const clean = tok.replace(/,+$/, '').trim();
          if (unblockLooksLikePhone(clean)) {
            const jid = unblockPhoneToJid(clean);
            if (jid) targets.add(jid);
          }
        }
        if (targets.size === 0) {
          return extra.reply(
            '❌ Please mention a user, reply to a user, or provide a phone number.\n\n' +
              'Examples:\n' +
              '• `.unblock @user`\n' +
              '• `.unblock 254140480956`\n' +
              '• Reply to a user with `.unblock`',
          );
        }
        const ok = [];
        const fail = [];
        for (const jid of targets) {
          try {
            await sock.updateBlockStatus(jid, 'unblock');
            ok.push(jid);
          } catch (e) {
            fail.push({
              jid,
              err: e.message,
            });
          }
        }
        let text = '';
        if (ok.length) {
          text +=
            `✅ *Unblocked (${ok.length}):*\n` + ok.map((j) => `• @${j.split('@')[0]}`).join('\n');
        }
        if (fail.length) {
          if (text) text += '\n\n';
          text +=
            `❌ *Failed (${fail.length}):*\n` +
            fail.map((f) => `• @${f.jid.split('@')[0]} — ${f.err}`).join('\n');
        }
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: [...ok, ...fail.map((f) => f.jid)],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[unblock] error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .viewonce (vv) ----
  {
    name: 'viewonce',
    aliases: ['vv', 'vieonce', 'vo', 'rvo', 'openvv'],
    description: 'Reveal quoted view-once media or set trigger delivery mode',
    usage: '.viewonce (reply to view-once media) | .viewonce set <private|public>',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      if (!extra.isOwner) return extra.reply(database.MESSAGES.ownerOnly);
      const action = String(args?.[0] || '').toLowerCase();
      if (action === 'set') {
        const mode = String(args?.[1] || '').toLowerCase();
        if (!['private', 'public'].includes(mode)) {
          return extra.reply(
            'Choose a delivery mode: `.viewonce set private` or `.viewonce set public`.',
          );
        }
        try {
          setDeliveryMode(mode);
          return extra.reply(
            `✅ View-once trigger delivery set to *${mode}* (${describeMode(mode)}).`,
          );
        } catch (error) {
          console.error(
            '[viewonce settings] failed to save delivery mode:',
            error.message || error,
          );
          return extra.reply('❌ Could not save the view-once delivery setting.');
        }
      }
      if (action) {
        return extra.reply(
          'Usage: `.vv`, `.vo`, or `.rvo` replying to view-once media, or `.viewonce set <private|public>`.',
        );
      }
      const result = await revealViewOnce(sock, msg, {
        from: extra.from,
        ownerJid: extra.ownerJid || extra.sender,
      });
      if (result?.status === 'delivered') return;
      if (result?.status === 'failed') {
        return extra.reply(
          `❌ Could not download the view-once media${result.error ? `: ${result.error}` : '.'}\n` +
            'Reply to the original message before opening it on another device; the bot must have received it while online.',
        );
      }
      if (result?.status === 'not-view-once') {
        return extra.reply(
          'Reply to a view-once image, video, or audio message with `.vv`, `.vo`, or `.rvo`.',
        );
      }
      const commandName = String(extra.command || '').toLowerCase();
      const configuredCommand = String(
        database.getBotSetting('viewOnceCommand') || 'vv',
      ).toLowerCase();
      if (['vv', 'vo', 'rvo'].includes(commandName) || commandName === configuredCommand) {
        return extra.reply(
          'Reply to a view-once image, video, or audio message with `.vv`, `.vo`, or `.rvo`.',
        );
      }
      const mode = getDeliveryMode();
      return extra.reply(
        `View-once trigger delivery: *${mode}* (${describeMode(mode)}).\n` +
          'Set it with `.viewonce set private` or `.viewonce set public`. Reply to view-once media and use `.viewonce` to reveal it.',
      );
    },
  },
];
