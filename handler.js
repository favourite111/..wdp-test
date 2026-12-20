const database = require('./database');
const { prepareOutgoingPayload } = require('./utils/outgoingPayload');
const { getMode } = require('./utils/botMode');
const { normalizeStatusTextEditCommand } = require('./utils/statusTextEdit');

// The selected font (.setfont) is applied centrally in
// utils/outgoingPayload.js, which index.js wraps around
// sock.sendMessage. On that wrapped socket the payload — including the
// internal __keepFancy exemption flag on menu / CONNECTED / font
// previews — must pass through untouched so the wrapper can honour
// the exemption and strip the flag. On an unwrapped socket (tests, or
// any path that bypasses index.js) prepare here instead, so replies
// still get the font and the flag never reaches WhatsApp. The common
// footer is only applied by the wrapper, never here, so it cannot be
// appended twice.
function prepareForSend(sock, payload) {
  return sock && sock.__juneTextSanitized ? payload : prepareOutgoingPayload(payload);
}

// Replies quote the real incoming message and nothing else: the send options
// are always exactly `{ quoted: msg }`. Any other option is dropped here so no
// caller can reintroduce a fabricated quote card. Handler messages
// (permissions, welcome/goodbye, anticall tagging) go through here and
// get the selected font like every command reply; @mention tags and
// the mentions array are preserved by the outgoing path.
function sendBotMessage(sock, jid, payload, options = {}) {
  return sock.sendMessage(
    jid,
    prepareForSend(sock, payload),
    options.quoted ? { quoted: options.quoted } : {},
  );
}

// Replies are delivered exactly as the commands produce them: boxes,
// emojis and footers stay, with the selected font applied centrally
// (see prepareForSend above).
function createExtraReply(sock, jid, msg) {
  return (value) => {
    const payload =
      value && typeof value === 'object' ? value : { text: String(value ?? '') };
    return sock.sendMessage(jid, prepareForSend(sock, payload), { quoted: msg });
  };
}

function isExplicitSelfCommand(msg) {
  const content = msg?.message?.ephemeralMessage?.message || msg?.message || {};
  if (content.buttonsResponseMessage || content.templateButtonReplyMessage || content.interactiveResponseMessage) {
    return true;
  }
  const text = String(
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    ''
  ).trim();
  const prefix = String(database.getBotSetting('prefix') ?? '.');
  if (text) {
    if (Boolean(prefix) && text.startsWith(prefix)) return true;
    if (!prefix) {
      const commandName = normalizeStatusTextEditCommand(text.split(/\s+/)[0]);
      if (commands?.has(commandName)) return true;
    }
  }

  // A sticker or one-emoji reply is an explicit view-once trigger when it
  // quotes a message. Allow that owner action without allowing arbitrary bot
  // stickers/emojis to re-enter the pipeline.
  const triggerContent = getMessageContent(msg) || content;
  const triggerText = triggerContent?.extendedTextMessage?.text || triggerContent?.conversation || '';
  const trigger = isStickerTrigger(triggerContent) || isSingleEmojiTrigger(triggerText);
  if (!trigger) return false;
  const context = getMessageContextInfo(triggerContent);
  return Boolean(context?.quotedMessage || context?.stanzaId);
}

const { loadCommands, loadCategoryCommands, watchCommands } = require('./utils/commands/commandLoader');
const { viewOnceCacheKey, findCachedViewOnceEntry } = require('./utils/viewOnce/viewOnceCache');
const { revealViewOnce, getMessageContextInfo, isViewOnceMessage, isSingleEmojiTrigger, isStickerTrigger } = require('./utils/viewOnce/viewOnce');
const { getDeliveryMode, getAutoViewOnceEnabled } = require('./utils/viewOnce/viewOnceSettings');
const commandToggle = require('./utils/commands/commandToggle');
const { addMessage, getActiveUsers, getInactiveUsers } = require('./utils/runtime/groupstats');
const { jidDecode, jidEncode } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const {
  envInt: memoryEnvInt,
  trimMap: trimMemoryMap,
  registerMemoryCleaner,
  configureAxiosMemoryLimits,
} = require('./utils/runtime/memory');
configureAxiosMemoryLimits(axios);
const util = require('util');
const groupMetadataCache = new Map();
const CACHE_TTL = 300000;
const GROUP_METADATA_CACHE_MAX = memoryEnvInt('JUNE_GROUP_META_CACHE_MAX', 100, { min: 10, max: 5000 });

const botAdminCache = new Map();
const BOT_ADMIN_TTL = 120000;
const BOT_ADMIN_CACHE_MAX = memoryEnvInt('JUNE_BOT_ADMIN_CACHE_MAX', 500, { min: 10, max: 10000 });

let _arSettingsCache   = null;
let _arSettingsExpiry  = 0;
const SETTINGS_CACHE_TTL = 8000;

function getCachedArSettings() {
  if (_arSettingsCache && Date.now() < _arSettingsExpiry) return _arSettingsCache;
  try {
    _arSettingsCache = require('./utils/autoReact').load();
  } catch { _arSettingsCache = { enabled: false, mode: 'bot' }; }
  _arSettingsExpiry = Date.now() + SETTINGS_CACHE_TTL;
  return _arSettingsCache;
}

global.invalidateSettingsCache = () => {
  _arSettingsCache  = null;
  botAdminCache.clear();
};

const voCache = new Map();
const VO_CACHE_TTL = 10 * 60 * 1000;
const VO_CACHE_MAX = memoryEnvInt('JUNE_VO_CACHE_MAX', 300, { min: 10, max: 10000 });

const VO_WRAPPERS = ['viewOnceMessageV2Extension', 'viewOnceMessageV2', 'viewOnceMessage'];
const MESSAGE_WRAPPERS = ['ephemeralMessage', ...VO_WRAPPERS, 'documentWithCaptionMessage'];
const VO_MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage'];

const getSelfJid = (sock) => {
  const id = sock.user?.id;
  if (!id) return '';
  return id.includes(':') ? `${id.split(':')[0]}@s.whatsapp.net` : id;
};

function isViewOnceMessageContent(message) {
  let current = message || {};
  for (let depth = 0; depth < 8; depth++) {
    if (VO_WRAPPERS.some(key => current[key])) return true;
    const wrapper = MESSAGE_WRAPPERS.find(key => current[key]?.message);
    if (!wrapper) return VO_MEDIA_TYPES.some(key => current[key]?.viewOnce === true);
    current = current[wrapper].message;
  }
  return false;
}

function cacheViewOnceMsg(msg) {
  try {
    const id = msg.key?.id;
    if (!id) return;
    if (!isViewOnceMessageContent(msg.message)) return;
    const entry = { msg, expires: Date.now() + VO_CACHE_TTL };
    const chatIds = [...new Set([msg.key?.remoteJid, msg.key?.remoteJidAlt]
      .filter(value => typeof value === 'string' && value))];
    for (const chatId of chatIds) {
      const key = viewOnceCacheKey(chatId, id);
      voCache.delete(key);
      voCache.set(key, entry);
    }
    if (voCache.size > VO_CACHE_MAX) {
      const now = Date.now();
      for (const [k, v] of voCache) { if (v.expires < now) voCache.delete(k); }
      trimMemoryMap(voCache, VO_CACHE_MAX);
    }
  } catch (_) {}
}

const commands = loadCommands();
watchCommands((freshCommands) => {
  // A partial reload (e.g. a file saved mid-edit with a syntax error) must
  // not replace the live command set. The loader may report per-file
  // failures on `loadErrors`; when it does, keep the previous set.
  const loadErrors = freshCommands?.loadErrors;
  const errorCount = Array.isArray(loadErrors)
    ? loadErrors.length
    : (loadErrors ? Number(loadErrors) || 1 : 0);
  if (errorCount > 0) {
    console.error(`[commands] Hot-reload skipped: ${errorCount} file(s) failed to load; keeping previous command set.`);
    return;
  }
  if (!freshCommands || typeof freshCommands[Symbol.iterator] !== 'function') return;
  if (freshCommands.size === 0 && commands.size > 0) {
    console.error('[commands] Hot-reload skipped: fresh command set is empty; keeping previous command set.');
    return;
  }
  commands.clear();
  for (const [name, command] of freshCommands) {
    commands.set(name, command);
  }
  if (freshCommands.commandCount !== undefined) commands.commandCount = freshCommands.commandCount;
  if (freshCommands.aliasCount !== undefined) commands.aliasCount = freshCommands.aliasCount;
  if (typeof global.invalidateSettingsCache === 'function') {
    global.invalidateSettingsCache();
  }
});

const unwrapMessageContent = (message) => {
  let current = message;
  const wrappers = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
  ];
  for (let depth = 0; current && depth < 8; depth++) {
    const wrapper = wrappers.find(key => current[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current || null;
};

const getMessageContent = (msg) => {
  if (!msg || !msg.message) return null;
  return unwrapMessageContent(msg.message);
};

const getQuotedMessageText = (content) => {
  const context = content?.extendedTextMessage?.contextInfo ||
    content?.imageMessage?.contextInfo ||
    content?.videoMessage?.contextInfo ||
    content?.audioMessage?.contextInfo ||
    content?.documentMessage?.contextInfo ||
    content?.stickerMessage?.contextInfo ||
    content?.messageContextInfo;
  const quoted = unwrapMessageContent(context?.quotedMessage);
  return quoted?.conversation || quoted?.extendedTextMessage?.text || quoted?.imageMessage?.caption || '';
};

const getCachedGroupMetadata = async (sock, groupId) => {
  try {
    if (!groupId || !groupId.endsWith('@g.us')) {
      return null;
    }

    const cached = groupMetadataCache.get(groupId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }

    const metadata = await sock.groupMetadata(groupId);

    groupMetadataCache.delete(groupId);
    groupMetadataCache.set(groupId, {
      data: metadata,
      timestamp: Date.now()
    });
    trimMemoryMap(groupMetadataCache, GROUP_METADATA_CACHE_MAX);

    return metadata;
  } catch (error) {
    if (error.message && (
      error.message.includes('forbidden') ||
      error.message.includes('403') ||
      error.statusCode === 403 ||
      error.output?.statusCode === 403 ||
      error.data === 403
    )) {
      groupMetadataCache.delete(groupId);
      groupMetadataCache.set(groupId, {
        data: null,
        timestamp: Date.now()
      });
      trimMemoryMap(groupMetadataCache, GROUP_METADATA_CACHE_MAX);
      return null;
    }

    if (error.message && error.message.includes('rate-overlimit')) {
      const cached = groupMetadataCache.get(groupId);
      if (cached) {
        return cached.data;
      }
      return null;
    }

    const cached = groupMetadataCache.get(groupId);
    if (cached) {
      return cached.data;
    }

    return null;
  }
};

const getLiveGroupMetadata = async (sock, groupId) => {
  try {
    const metadata = await sock.groupMetadata(groupId);

    groupMetadataCache.delete(groupId);
    groupMetadataCache.set(groupId, {
      data: metadata,
      timestamp: Date.now()
    });
    trimMemoryMap(groupMetadataCache, GROUP_METADATA_CACHE_MAX);

    return metadata;
  } catch (error) {
    const cached = groupMetadataCache.get(groupId);
    if (cached) {
      return cached.data;
    }
    return null;
  }
};

const getGroupMetadata = getCachedGroupMetadata;

const isOwner = (sender) => {
  if (!sender) return false;

  const owners = database.getOwners();
  if (!owners.length) return false;

  const rawNum = sender.split('@')[0].split(':')[0];

  if (owners.some(o => String(o).replace(/\D/g, '') === rawNum)) return true;

  try {
    const normalizedSender = normalizeJidWithLid(sender);
    const senderNumber = normalizeJid(normalizedSender);
    if (senderNumber && owners.some(owner => {
      const normalizedOwner = normalizeJidWithLid(String(owner).includes('@') ? String(owner) : `${owner}@s.whatsapp.net`);
      const ownerNumber = normalizeJid(normalizedOwner);
      return ownerNumber === senderNumber;
    })) return true;
  } catch (_) {}

  return false;
};

/**
 * Should an anti-* check skip this actor?
 *
 * Anti features exist to catch OTHER people. The owner editing their own typo
 * or deleting their own message must not be reported back to themselves, and
 * the bot's own outgoing messages must never trip a filter.
 *
 * `fromMe` covers anything sent from the linked account. `isOwner` covers the
 * owner acting from a second device or from a group where the sender field is
 * an LID that resolves to an owner number.
 */
const isOwnerActor = (sender, fromMe = false) => {
  if (fromMe) return true;
  try {
    return isOwner(sender);
  } catch (_) {
    return false;
  }
};

const isSudo = (sender) => {
  if (!sender) return false;
  const value = String(sender);
  const number = value.split('@')[0].split(':')[0];
  if (database.isModerator(number)) return true;

  try {
    const { isLidJid, getLidMappingValue, jidUser } = require('./utils/jidHelper');
    if (isLidJid(value)) {
      const lid = jidUser(value);
      return !!lid && database.isModerator(`lid:${lid}`);
    }

    // If this message is addressed by phone but the sudo record was created
    // while the phone was hidden, match its known PN ↔ LID mapping as well.
    const lid = getLidMappingValue(number, 'pnToLid');
    if (lid && database.isModerator(`lid:${lid}`)) return true;
  } catch (_) {}

  return false;
};

const isMod = isSudo;

const lidMappingCache = new Map();
const LID_CACHE_MAX = memoryEnvInt('JUNE_LID_CACHE_MAX', 5000, { min: 100, max: 100000 });

function sweepHandlerCaches() {
  const now = Date.now();
  let removed = 0;
  for (const [key, val] of groupMetadataCache) {
    if (now - val.timestamp > 10 * 60 * 1000) { groupMetadataCache.delete(key); removed += 1; }
  }
  for (const [key, val] of botAdminCache) {
    if (now - val.ts > BOT_ADMIN_TTL) { botAdminCache.delete(key); removed += 1; }
  }
  for (const [key, val] of voCache) {
    if (val.expires < now) { voCache.delete(key); removed += 1; }
  }
  removed += trimMemoryMap(groupMetadataCache, GROUP_METADATA_CACHE_MAX);
  removed += trimMemoryMap(botAdminCache, BOT_ADMIN_CACHE_MAX);
  removed += trimMemoryMap(voCache, VO_CACHE_MAX);
  removed += trimMemoryMap(lidMappingCache, LID_CACHE_MAX);
  return removed;
}

const handlerCacheSweepTimer = setInterval(() => {
  sweepHandlerCaches();
  lidMappingCache.clear();
}, 10 * 60 * 1000);
handlerCacheSweepTimer.unref?.();

registerMemoryCleaner('handler', () => {
  let removed = sweepHandlerCaches();
  removed += trimMemoryMap(groupMetadataCache, Math.floor(GROUP_METADATA_CACHE_MAX / 2));
  removed += trimMemoryMap(botAdminCache, Math.floor(BOT_ADMIN_CACHE_MAX / 2));
  removed += trimMemoryMap(voCache, Math.floor(VO_CACHE_MAX / 2));
  removed += lidMappingCache.size;
  lidMappingCache.clear();
  return removed;
});

const normalizeJid = (jid) => {
  if (!jid) return null;
  if (typeof jid !== 'string') return null;

  if (jid.includes(':')) {
    return jid.split(':')[0];
  }
  if (jid.includes('@')) {
    return jid.split('@')[0];
  }
  return jid;
};

const getLidMappingValue = (user, direction) => {
  if (!user) return null;

  const normalizedUser = String(user).split(':')[0].split('@')[0];
  const cacheKey = `${direction}:${normalizedUser}`;
  if (lidMappingCache.has(cacheKey)) return lidMappingCache.get(cacheKey);

  try {
    const value = database.getLidMap(direction, normalizedUser) || null;
    if (value) {
      lidMappingCache.set(cacheKey, value);
      trimMemoryMap(lidMappingCache, LID_CACHE_MAX);
    }
    return value;
  } catch (_) {
    return null;
  }
};

function isLidJid(value) {
  try {
    const server = jidDecode(String(value || ''))?.server;
    return server === 'lid' || server === 'hosted.lid';
  } catch (_) {
    return false;
  }
}

function rememberLidPair(lid, pn) {
  const lidUser = String(lid || '').split(':')[0].split('@')[0];
  const pnUser = String(pn || '').split(':')[0].split('@')[0];
  if (!lidUser || !pnUser || lidUser === pnUser) return;

  try {
    if (getLidMappingValue(lidUser, 'lidToPn') !== pnUser) {
      database.saveLidMap('lidToPn', lidUser, pnUser);
      lidMappingCache.set(`lidToPn:${lidUser}`, pnUser);
      trimMemoryMap(lidMappingCache, LID_CACHE_MAX);
    }
    if (getLidMappingValue(pnUser, 'pnToLid') !== lidUser) {
      database.saveLidMap('pnToLid', pnUser, lidUser);
      lidMappingCache.set(`pnToLid:${pnUser}`, lidUser);
      trimMemoryMap(lidMappingCache, LID_CACHE_MAX);
    }
  } catch (_) {}
}

function rememberParticipantLidMap(participant) {
  if (!participant || typeof participant === 'string') return;
  const values = [participant.lid, participant.id, participant.userJid].filter(Boolean);
  const lid = values.find(isLidJid);
  const pn = participant.phoneNumber || participant.pn || values.find(value => !isLidJid(value));
  if (lid && pn) rememberLidPair(lid, pn);
}

const normalizeJidWithLid = (jid) => {
  if (!jid) return jid;

  try {
    const decoded = jidDecode(jid);
    if (!decoded?.user) {
      return `${jid.split(':')[0].split('@')[0]}@s.whatsapp.net`;
    }

    let user = decoded.user;
    let server = decoded.server === 'c.us' ? 's.whatsapp.net' : decoded.server;

    const mapToPn = () => {
      const pnUser = getLidMappingValue(user, 'lidToPn');
      if (pnUser) {
        user = pnUser;
        server = server === 'hosted.lid' ? 'hosted' : 's.whatsapp.net';
        return true;
      }
      return false;
    };

    if (server === 'lid' || server === 'hosted.lid') {
      mapToPn();
    } else if (server === 's.whatsapp.net' || server === 'hosted') {
      mapToPn();
    }

    if (server === 'hosted') {
      return jidEncode(user, 'hosted');
    }
    return jidEncode(user, 's.whatsapp.net');
  } catch (error) {
    return jid;
  }
};

const buildComparableIds = (jid) => {
  if (!jid) return [];

  try {
    const decoded = jidDecode(jid);
    if (!decoded?.user) {
      return [normalizeJidWithLid(jid)].filter(Boolean);
    }

    const variants = new Set();
    const normalizedServer = decoded.server === 'c.us' ? 's.whatsapp.net' : decoded.server;

    variants.add(jidEncode(decoded.user, normalizedServer));

    const isPnServer = normalizedServer === 's.whatsapp.net' || normalizedServer === 'hosted';
    const isLidServer = normalizedServer === 'lid' || normalizedServer === 'hosted.lid';

    if (isPnServer) {
      const lidUser = getLidMappingValue(decoded.user, 'pnToLid');
      if (lidUser) {
        const lidServer = normalizedServer === 'hosted' ? 'hosted.lid' : 'lid';
        variants.add(jidEncode(lidUser, lidServer));
      }
    } else if (isLidServer) {
      const pnUser = getLidMappingValue(decoded.user, 'lidToPn');
      if (pnUser) {
        const pnServer = normalizedServer === 'hosted.lid' ? 'hosted' : 's.whatsapp.net';
        variants.add(jidEncode(pnUser, pnServer));
      }
    }

    return Array.from(variants);
  } catch (error) {
    return [jid];
  }
};

const findParticipant = (participants = [], userIds) => {
  const targets = (Array.isArray(userIds) ? userIds : [userIds])
    .filter(Boolean)
    .flatMap(id => buildComparableIds(id));

  if (!targets.length) return null;

  return participants.find(participant => {
    if (!participant) return false;
    rememberParticipantLidMap(participant);

    const participantIds = [
      participant.id,
      participant.lid,
      participant.userJid
    ]
      .filter(Boolean)
      .flatMap(id => buildComparableIds(id));

    return participantIds.some(id => targets.includes(id));
  }) || null;
};

const isAdmin = async (sock, participant, groupId, groupMetadata = null) => {
  if (!participant) return false;

  if (!groupId || !groupId.endsWith('@g.us')) {
    return false;
  }

  let liveMetadata = groupMetadata;
  if (!liveMetadata || !liveMetadata.participants) {
    if (groupId) {
      liveMetadata = await getLiveGroupMetadata(sock, groupId);
    } else {
      return false;
    }
  }

  if (!liveMetadata || !liveMetadata.participants) return false;

  const foundParticipant = findParticipant(liveMetadata.participants, participant);
  if (!foundParticipant) return false;

  return foundParticipant.admin === 'admin' || foundParticipant.admin === 'superadmin';
};

const isBotAdmin = async (sock, groupId, groupMetadata = null) => {
  if (!sock.user || !groupId) return false;
  if (!groupId.endsWith('@g.us')) return false;

  const cached = botAdminCache.get(groupId);
  if (cached && Date.now() - cached.ts < BOT_ADMIN_TTL) return cached.isAdmin;

  try {
    const botId  = sock.user.id;
    const botLid = sock.user.lid;
    if (!botId) return false;

    const botJids = [botId];
    if (botLid) botJids.push(botLid);

    const liveMetadata = await getLiveGroupMetadata(sock, groupId);
    if (!liveMetadata || !liveMetadata.participants) return false;

    const participant = findParticipant(liveMetadata.participants, botJids);
    const isAdmin = !!(participant && (participant.admin === 'admin' || participant.admin === 'superadmin'));

    botAdminCache.delete(groupId);
    botAdminCache.set(groupId, { isAdmin, ts: Date.now() });
    trimMemoryMap(botAdminCache, BOT_ADMIN_CACHE_MAX);
    return isAdmin;
  } catch {
    return false;
  }
};

function extractButtonId(content, msg) {
  const raw = content || msg?.message || {};
  const candidates = [
    raw.buttonsResponseMessage?.selectedButtonId,
    raw.templateButtonReplyMessage?.selectedId,
    raw.listResponseMessage?.singleSelectReply?.selectedRowId,
    raw.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson,
    raw.interactiveResponseMessage?.body?.text,
    msg?.message?.buttonsResponseMessage?.selectedButtonId,
    msg?.message?.templateButtonReplyMessage?.selectedId,
    msg?.message?.listResponseMessage?.singleSelectReply?.selectedRowId,
    msg?.message?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson,
  ].filter(Boolean);

  for (const value of candidates) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const id = parsed.id || parsed.selectedId || parsed.cmd || parsed.command || parsed.name;
        if (id) return String(id);
      } catch (_) {}
      continue;
    }
    return trimmed;
  }
  return null;
}

const isSystemJid = (jid) => {
  if (!jid) return true;
  return jid.includes('@broadcast') ||
         jid.includes('status.broadcast') ||
         jid.includes('@newsletter') ||
         jid.includes('@newsletter.');
};

// Shared command authorization for the text and button paths. Button-routed
// commands used to skip selfMode/botMode/modOnly/groupOnly/privateOnly/
// botAdminNeeded checks that the text path enforces. Returns null when the
// command may run, { silent: true } when it must be ignored without a reply
// (mode gates), or { text } with the refusal to send.
const commandMessage = (key, fallback) => database.MESSAGES?.[key] || fallback;

function modeAccessDenied({ fromMe = false, senderIsSudo = false, isGroup = false } = {}) {
  if (database.getBotSetting('selfMode') && !fromMe) return true;
  const botModeVal = getMode();
  if ((botModeVal === 'private' || botModeVal === 'silent') && !senderIsSudo) return true;
  if ((botModeVal === 'group' || botModeVal === 'groups') && !isGroup && !senderIsSudo) return true;
  if ((botModeVal === 'pm' || botModeVal === 'dms') && isGroup && !senderIsSudo) return true;
  return false;
}

async function authorizeCommand(command, ctx = {}) {
  const {
    fromMe = false,
    senderIsOwner = false,
    senderIsSudo = false,
    isGroup = false,
    isAdminUser = false,
    isBotAdminUser = false,
  } = ctx;
  if (modeAccessDenied({ fromMe, senderIsSudo, isGroup })) return { silent: true };
  if (command.ownerOnly && !senderIsOwner && !senderIsSudo) {
    return { text: commandMessage('ownerOnly', '👑 This command is only for bot owner!') };
  }
  if (command.modOnly && !senderIsSudo) {
    return { text: '🔒 This command is only for moderators!' };
  }
  if (command.groupOnly && !isGroup) {
    return { text: commandMessage('groupOnly', '👥 This command can only be used in groups!') };
  }
  if (command.privateOnly && isGroup) {
    return { text: commandMessage('privateOnly', '💬 This command can only be used in private chat!') };
  }
  if (command.adminOnly && !isAdminUser && !senderIsOwner) {
    return { text: commandMessage('adminOnly', '🛡️ This command is only for group admins!') };
  }
  if (command.botAdminNeeded && isGroup && !isBotAdminUser) {
    return { text: commandMessage('botAdminNeeded', '🚫 Bot needs to be admin to execute this command!') };
  }
  if (!senderIsOwner && !senderIsSudo && commandToggle.isDisabled(command.name)) {
    return { text: `🚫 The command *${command.name}* is currently disabled.` };
  }
  return null;
}

// A channel JID identifies the channel, not the author. Route eligible public
// commands without treating the channel as a DM or granting owner/admin rights.
const handleChannelCommand = async (sock, msg, text) => {
  const from = msg?.key?.remoteJid;
  if (typeof from !== 'string' || !/^[^@\s]+@newsletter$/.test(from)) return;
  const prefix = String(database.getBotSetting('prefix') ?? '.');
  const body = String(text || '').trim();
  if (!prefix || !body.startsWith(prefix)) return;
  const words = body.slice(prefix.length).trim().split(/\s+/);
  const commandName = normalizeStatusTextEditCommand(words.shift() || '');
  const command = commands.get(commandName);
  if (!command || typeof command.execute !== 'function') return;

  // A channel is neither a group nor a private chat. Do not infer identity
  // from participant, fromMe, LID digits, or the channel ID.
  if (database.getBotSetting('selfMode') || getMode() !== 'public') return;
  if (command.ownerOnly || command.modOnly || command.adminOnly || command.groupOnly ||
      command.privateOnly || command.botAdminNeeded || commandToggle.isDisabled(command.name)) return;
  const safeMsg = { ...msg, key: { ...msg.key, fromMe: false } };
  const context = {
    from, sender: '', ownerJid: '', isGroup: false, isChannel: true,
    groupMetadata: null, groupName: null, isOwner: false, isAdmin: false,
    isBotAdmin: false, isMod: false, isSudo: false, prefix, command: commandName,
    reply: createExtraReply(sock, from, safeMsg),
    react: emoji => sendBotMessage(sock, from, { react: { text: emoji, key: safeMsg.key } }),
    getCommandCount: () => commands.commandCount ?? commands.size,
    getAliasCount: () => commands.aliasCount ?? 0, commands,
    getActiveUsers: (groupId, limit) => getActiveUsers(groupId, limit),
    getInactiveUsers: (groupId, participants) => getInactiveUsers(groupId, participants)
  };
  await database.runWithCommonFooterCommand(command.name, () => command.execute(sock, safeMsg, words, context));
};

const handleMessage = async (sock, msg) => {
  try {
    if (!msg.message) return;
    // Status replies are commonly sent by the linked account itself. Give the
    // saver first chance to consume an owner reply (emoji, sticker, or request)
    // before the normal self-echo and native-reaction paths return early.
    try {
      const saveStatusCommand = commands.get('savestatus');
      if (saveStatusCommand?.handleStatusReply && await saveStatusCommand.handleStatusReply(sock, msg)) {
        return;
      }
    } catch (error) {
      console.error('[SaveStatus trigger]', error.message || error);
    }

    // WhatsApp echoes bot replies through messages.upsert. Ignore ordinary
    // echoes, but still accept an explicit command typed by the owner from the
    // linked account. This prevents 429 feedback loops without breaking owner
    // commands sent from the bot's own WhatsApp account.
    const allowAllSelfMessages = /^(1|true|yes|on)$/i.test(
      String(process.env.JUNE_ALLOW_SELF_COMMANDS || '')
    );
    if (msg.key?.fromMe && !allowAllSelfMessages && !isExplicitSelfCommand(msg)) return;

    // DM-only personal sticker collector. Never block the regular message path.
    try {
      const autoPack = commands.get('autopacksticker');
      if (autoPack?.captureIncomingSticker) await autoPack.captureIncomingSticker(sock, msg);
    } catch (error) {
      console.error('[autopacksticker] capture:', error.message);
    }

    try {
      const antidelete = commands.get('antidelete');
      if (antidelete?.storeMessage) antidelete.storeMessage(msg);
    } catch (_) {}
    try {
      const antiedit = commands.get('antiedit');
      if (antiedit?.storeMessage) antiedit.storeMessage(msg);
    } catch (_) {}

    try { cacheViewOnceMsg(msg); } catch (_) {}

    if (msg.message?.reactionMessage) {
      try {
        const _rxn = msg.message.reactionMessage;
        const _rxSender = msg.key.fromMe
          ? getSelfJid(sock)
          : (msg.key.participant || msg.key.remoteJid);
        const _rxFrom = msg.key.remoteJid;
        if (_rxn.text && isOwner(_rxSender)) {
          const _reactionKey = _rxn.key || {};
          const _origId = _reactionKey.id;
          const _chatIds = [...new Set([
            _reactionKey.remoteJid,
            _reactionKey.remoteJidAlt,
            _rxFrom,
          ].filter(value => typeof value === 'string' && value))];
          const _cached = findCachedViewOnceEntry(voCache, _chatIds, _origId);
          if (_cached) {
            await revealViewOnce(sock, msg, {
              from: _rxFrom,
              ownerJid: _rxSender,
              originalMessage: _cached.msg,
            });
          }
        }
      } catch (_rxErr) { console.error('[VO React]', _rxErr.message); }
      return;
    }

    const _rawFrom = msg.key.remoteJid;
    const from = (!_rawFrom.endsWith('@g.us') && _rawFrom.endsWith('@lid') && msg.key.remoteJidAlt)
      ? msg.key.remoteJidAlt
      : _rawFrom;

    if (isSystemJid(_rawFrom)) {
      return;
    }

    const content = getMessageContent(msg);

    let actualMessageTypes = [];
    if (content) {
      const allKeys = Object.keys(content);
      const protocolMessages = ['protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo'];
      actualMessageTypes = allKeys.filter(key => !protocolMessages.includes(key));
    }

    const messageType = actualMessageTypes[0];

    const _rawSender = msg.key.fromMe
      ? getSelfJid(sock)
      : msg.key.participant || msg.key.remoteJid;
    const _isGroupJid = from.endsWith('@g.us');
    const sender = (!_isGroupJid && isLidJid(_rawSender) && msg.key.remoteJidAlt)
      ? msg.key.remoteJidAlt
      : _rawSender;
    if (!_isGroupJid && isLidJid(_rawSender) && msg.key.remoteJidAlt) {
      rememberLidPair(_rawSender, msg.key.remoteJidAlt);
    }
    const isGroup = _isGroupJid;

    // AutoApprove fallback trigger: if this group has a pending-request
    // threshold set, a normal group message is a cheap moment to check
    // whether it has been reached (the command gates on a cached
    // threshold + per-group cooldown, so disabled groups cost one Map
    // lookup and enabled groups are never polled in a busy loop).
    // Self messages that reach this point are explicit owner commands
    // (ordinary echoes returned earlier), so they count too: in a
    // quiet owner-only test group they may be the only messages, and
    // the cooldown + in-flight dedupe stop the bot's own batch notice
    // from retriggering a check loop.
    if (isGroup) {
      try { commands.get('autoapprove')?.maybeCheckAutoApprove?.(sock, from, 'message'); } catch (_) {}
    }

    const stickerTrigger = isStickerTrigger(content || {});
    const emojiTrigger = isSingleEmojiTrigger(
      content?.extendedTextMessage?.text || content?.conversation || ''
    );
    // NOTE: the non-owner sticker/emoji early-return lives AFTER mute,
    // antiall and the anti-* block below. Returning here made antisticker
    // unreachable for its target audience and let sticker spam bypass
    // mute/antiall/antispam.

    if (getAutoViewOnceEnabled() && isViewOnceMessage(msg.message)) {
      const deliveryMode = getDeliveryMode();
      const ownerNumber = database.getOwners()?.[0];
      const ownerJid = ownerNumber ? `${String(ownerNumber).replace(/\D/g, '')}@s.whatsapp.net` : '';
      if (deliveryMode === 'private' && !ownerJid) {
        console.warn('[autovv] Cannot deliver privately because no owner number is configured.');
        return;
      }
      try {
        const result = await revealViewOnce(sock, msg, {
          from,
          ownerJid,
          deliveryMode,
          originalMessage: msg,
          suppressReaction: true,
        });
        if (result?.status === 'failed') {
          console.error('[autovv] Could not deliver view-once media:', result.error || 'unknown error');
        }
      } catch (error) {
        console.error('[autovv] Auto view-once failed:', error.message || error);
      }
      return;
    }

    if (!msg.key.fromMe) {
      try {
        const { getModeFor } = require('./utils/presenceSettings');
        const _pm = getModeFor(from);
        if (_pm === 'recordtype') {
          sock.sendPresenceUpdate('recording', from).catch(() => {});
          setTimeout(() => {
            sock.sendPresenceUpdate('composing', from).catch(() => {});
          }, 1500);
        } else if (_pm === 'recording') {
          sock.sendPresenceUpdate('recording', from).catch(() => {});
        } else if (_pm === 'typing') {
          sock.sendPresenceUpdate('composing', from).catch(() => {});
        }
      } catch (_pErr) {}
    }

    const groupMetadata = isGroup ? await getGroupMetadata(sock, from) : null;

    if (isGroup && !msg.key.fromMe && sender) {
      try {
        if (database.isUserMuted(from, sender)) {
          await sendBotMessage(sock, from, { delete: msg.key });
          return;
        }
      } catch (_muteErr) {}
    }

    if (isGroup && !msg.key.fromMe && database.isAntiAllEnabled(from)) {
      const _senderIsAdmin = await isAdmin(sock, sender, from, groupMetadata);
      if (!_senderIsAdmin && !isOwner(sender)) {
        if (await isBotAdmin(sock, from, groupMetadata)) {
          await sendBotMessage(sock, from, { delete: msg.key });
          return;
        }
      }
    }

    // Every anti-* handler fires from this block. The owner is exempt from all
    // of them: several (antispam, antiforward, antibadword, antibug,
    // antigroupstatus, antigroupmention) have no guard of their own, so the
    // gate has to be here rather than in each file.
    //
    // Handlers run SEQUENTIALLY and stop at the first one that takes action,
    // so one message cannot collect double warnings/deletes/notices, and an
    // enforced message does not continue into button/command/chatbot
    // dispatch. Action is detected from a handler returning true, or — for
    // command-module handlers that return nothing — from observing a delete
    // of this message / removal of this sender through a proxied sock.
    let antiActionTaken = false;
    if (isGroup && !isOwnerActor(sender, msg.key.fromMe)) {
      const antispam       = commands.get('antispam');
      const antibot        = commands.get('antibot');
      const antiforward    = commands.get('antiforward');
      const antitagadmins  = commands.get('antitagadmins');
      const observed = { acted: false };
      const antiSock = new Proxy(sock, {
        get(target, prop) {
          const value = target[prop];
          if (prop === 'sendMessage' && typeof value === 'function') {
            return (jid, payload, options) => {
              if (payload?.delete && payload.delete.id === msg.key.id) observed.acted = true;
              return value.call(target, jid, payload, options);
            };
          }
          if (prop === 'groupParticipantsUpdate' && typeof value === 'function') {
            return (jid, participants, action) => {
              if (action === 'remove' && Array.isArray(participants) && participants.includes(sender)) {
                observed.acted = true;
              }
              return value.call(target, jid, participants, action);
            };
          }
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const antiHandlers = [
        () => handleAntigroupmention(antiSock, msg, groupMetadata),
        () => handleAntigroupstatus(antiSock, msg, groupMetadata),
        () => handleAntiMedia(antiSock, msg, groupMetadata),
        () => handleAntilink(antiSock, msg, groupMetadata, from, sender),
        () => antispam?.handleAntispam ? antispam.handleAntispam(antiSock, msg, groupMetadata) : false,
        () => antibot?.handleMessage ? antibot.handleMessage(antiSock, msg, groupMetadata) : false,
        () => antiforward?.handleAntiforward ? antiforward.handleAntiforward(antiSock, msg, groupMetadata) : false,
        () => antitagadmins?.handleMessage ? antitagadmins.handleMessage(antiSock, msg, groupMetadata, sender, from, isOwner(sender)) : false,
        () => handleAntibadword(antiSock, msg, groupMetadata),
        () => handleAntibug(antiSock, msg, groupMetadata, isGroup, sender, from),
      ];
      for (const runAntiHandler of antiHandlers) {
        try {
          const acted = await runAntiHandler();
          if (acted === true || observed.acted) { antiActionTaken = true; break; }
        } catch (antiError) {
          console.error('[anti-*] handler error:', antiError?.message || antiError);
        }
      }
    } else if (!isOwnerActor(sender, msg.key.fromMe)) {
      try { antiActionTaken = await handleAntibug(sock, msg, null, false, sender, from) === true; } catch (_) {}
    }
    if (antiActionTaken) return;

    // Non-owner sticker/emoji messages stop here — after enforcement above,
    // before button/command/chatbot dispatch.
    if ((stickerTrigger || emojiTrigger) && !(msg.key.fromMe || isOwner(sender))) return;

    if (isGroup) {
      addMessage(from, sender);
    }

    if (!content || actualMessageTypes.length === 0) return;

    const buttonId = extractButtonId(content, msg);
    if (buttonId) {
      // Button-routed commands go through the same authorizeCommand() gate
      // as text commands (selfMode/botMode/ownerOnly/modOnly/groupOnly/
      // privateOnly/adminOnly/botAdminNeeded/disabled).
      const buttonIsOwner = msg.key.fromMe || isOwner(sender);
      const buttonIsSudo = buttonIsOwner || isMod(sender);
      const makeExtra = async () => ({
        from,
        sender,
        isGroup,
        groupMetadata,
        isOwner: buttonIsOwner,
        isAdmin: await isAdmin(sock, sender, from, groupMetadata),
        isBotAdmin: await isBotAdmin(sock, from, groupMetadata),
        isMod: buttonIsSudo,
        isSudo: buttonIsSudo,
        prefix: database.getBotSetting('prefix') || '.',
        command: '',
        reply: createExtraReply(sock, from, msg),
        react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } })
      });
      const runButtonCommand = async (cmd, cmdArgs = []) => {
        if (!cmd) return;
        const extra = await makeExtra();
        extra.command = cmd.name || '';
        const denial = await authorizeCommand(cmd, {
          fromMe: msg.key.fromMe,
          senderIsOwner: buttonIsOwner,
          senderIsSudo: buttonIsSudo,
          isGroup,
          isAdminUser: extra.isAdmin,
          isBotAdminUser: extra.isBotAdmin,
        });
        if (denial) {
          if (denial.text) {
            await sendBotMessage(sock, from, { text: denial.text }, { quoted: msg });
          }
          return;
        }
        await database.runWithCommonFooterCommand(cmd.name, () => cmd.execute(sock, msg, cmdArgs, extra));
      };

      if (buttonId === 'btn_menu') {
        await runButtonCommand(commands.get('menu'));
        return;

      } else if (buttonId === 'menu_repo') {
        if (modeAccessDenied({ fromMe: msg.key.fromMe, senderIsSudo: buttonIsSudo, isGroup })) return;
        const repoUrl = database.SOCIAL?.github || 'https://github.com/Vinpink2/June-Ultra';
        await sendBotMessage(sock, from, { text: `💻 *Bot Repository*\n${repoUrl}` }, { quoted: msg });
        return;

      } else if (buttonId === 'menu_yt') {
        if (modeAccessDenied({ fromMe: msg.key.fromMe, senderIsSudo: buttonIsSudo, isGroup })) return;
        const ytUrl = database.SOCIAL?.youtube || 'http://youtube.com/@suprem_e_lord';
        await sendBotMessage(sock, from, { text: `📺 *YouTube Channel*\n${ytUrl}` }, { quoted: msg });
        return;

      } else if (buttonId === 'btn_ping') {
        await runButtonCommand(commands.get('ping'));
        return;

      } else if (buttonId === 'btn_help') {
        await runButtonCommand(commands.get('list'));
        return;
      }

      const cfgPrefix = database.getBotSetting('prefix') || '.';
      let routedId = String(buttonId).replace(/_(\d{8,})$/, '');
      if (routedId && routedId.startsWith(cfgPrefix)) {
        const parts   = routedId.slice(cfgPrefix.length).trim().split(/\s+/);
        const cmdName = (parts[0] || '').toLowerCase();
        const cmdArgs = parts.slice(1);
        const dynCmd  = commands.get(cmdName);
        if (dynCmd) {
          await runButtonCommand(dynCmd, cmdArgs);
        }
        return;
      }
    }

    let body = '';
    if (content.conversation) {
      body = content.conversation;
    } else if (content.extendedTextMessage) {
      body = content.extendedTextMessage.text || '';
    } else if (content.imageMessage) {
      body = content.imageMessage.caption || '';
    } else if (content.videoMessage) {
      body = content.videoMessage.caption || '';
    }

    body = (body || '').trim();

    if (isGroup) {
      const groupSettings = database.getGroupSettings(from);

      if (groupSettings.antitag && !msg.key.fromMe) {
        const ctx = content.extendedTextMessage?.contextInfo;
        const mentionedJids = ctx?.mentionedJid || [];

        const messageText = (
          body ||
          content.imageMessage?.caption ||
          content.videoMessage?.caption ||
          ''
        );

        const textMentions = messageText.match(/@[\d+\s\-()~.]+/g) || [];
        const numericMentions = messageText.match(/@\d{10,}/g) || [];

        const uniqueNumericMentions = new Set();
        numericMentions.forEach((mention) => {
          const numMatch = mention.match(/@(\d+)/);
          if (numMatch) uniqueNumericMentions.add(numMatch[1]);
        });

        const mentionedJidCount = mentionedJids.length;
        const numericMentionCount = uniqueNumericMentions.size;
        const totalMentions = Math.max(mentionedJidCount, numericMentionCount);

        if (totalMentions >= 3) {
          try {
            const participants = groupMetadata.participants || [];
            const mentionThreshold = Math.max(3, Math.ceil(participants.length * 0.5));
            const hasManyNumericMentions = numericMentionCount >= 10 ||
              (numericMentionCount >= 5 && numericMentionCount >= mentionThreshold);

            if (totalMentions >= mentionThreshold || hasManyNumericMentions) {
              const senderIsAdmin = await isAdmin(sock, sender, from, groupMetadata);
              const senderIsOwner = isOwner(sender);

              if (!senderIsAdmin && !senderIsOwner) {
                const action = (groupSettings.antitagAction || 'delete').toLowerCase();

                if (action === 'delete') {
                  try {
                    await sendBotMessage(sock, from, { delete: msg.key });
                    await sendBotMessage(sock, from, {
                      text: '⚠️ *Tagall Detected!*',
                      mentions: [sender]
                    }, { quoted: msg });
                  } catch (e) {
                    console.error('Failed to delete tagall message:', e);
                  }
                } else if (action === 'kick') {
                  try {
                    await sendBotMessage(sock, from, { delete: msg.key });
                  } catch (e) {
                    console.error('Failed to delete tagall message:', e);
                  }

                  const botIsAdmin = await isBotAdmin(sock, from, groupMetadata);
                  if (botIsAdmin) {
                    try {
                      await sock.groupParticipantsUpdate(from, [sender], 'remove');
                    } catch (e) {
                      console.error('Failed to kick for antitag:', e);
                    }
                    const usernames = [`@${sender.split('@')[0]}`];
                    await sendBotMessage(sock, from, {
                      text: `🚫 *Antitag Detected!*\n\n${usernames.join(', ')} has been kicked for tagging all members.`,
                      mentions: [sender],
                    }, { quoted: msg });
                  }
                }
                return;
              }
            }
          } catch (e) {
            console.error('Error during anti-tag enforcement:', e);
          }
        }
      }
    }

    if (isGroup) {
      const groupSettings = database.getGroupSettings(from);
      if (groupSettings.autosticker) {
        const mediaMessage = content?.imageMessage || content?.videoMessage;

        if (mediaMessage) {
          if (!body.startsWith(database.getBotSetting('prefix'))) {
            try {
              const stickerCmd = commands.get('sticker');
              if (stickerCmd) {
                await stickerCmd.execute(sock, msg, [], {
                  from,
                  sender,
                  silent: true,
                  isGroup,
                  groupMetadata,
                  isOwner: isOwner(sender),
                  isAdmin: await isAdmin(sock, sender, from, groupMetadata),
                  isBotAdmin: await isBotAdmin(sock, from, groupMetadata),
                  isMod: isMod(sender),
                  reply: createExtraReply(sock, from, msg),
                  react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } })
                });
                return;
              }
                } catch (error) {
              console.error('[AutoSticker]', error?.message || error);
            }
          }
        }
      }
    }

    try {
      const bombModule = loadCategoryCommands('fun').byName.bomb;
      if (bombModule.gameState && bombModule.gameState.has(sender)) {
        const bombCommand = commands.get('bomb');
        if (bombCommand && bombCommand.execute) {
          await bombCommand.execute(sock, msg, [], {
            from,
            sender,
            isGroup,
            groupMetadata,
            isOwner: isOwner(sender),
            isAdmin: await isAdmin(sock, sender, from, groupMetadata),
            isBotAdmin: await isBotAdmin(sock, from, groupMetadata),
            isMod: isMod(sender),
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } })
          });
          return;
        }
      }
    } catch (e) {}

    try {
      const tictactoeModule = loadCategoryCommands('fun').byName.tictactoe;
      if (tictactoeModule.handleTicTacToeMove) {
        const isInGame = Object.values(tictactoeModule.games || {}).some(room =>
          room.id.startsWith('tictactoe') &&
          [room.game.playerX, room.game.playerO].includes(sender) &&
          room.state === 'PLAYING'
        );

        if (isInGame) {
          const handled = await tictactoeModule.handleTicTacToeMove(sock, msg, {
            from,
            sender,
            isGroup,
            groupMetadata,
            isOwner: isOwner(sender),
            isAdmin: await isAdmin(sock, sender, from, groupMetadata),
            isBotAdmin: await isBotAdmin(sock, from, groupMetadata),
            isMod: isMod(sender),
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } })
          });
          if (handled) return;
        }
      }
    } catch (e) {}

    try {
      const ttt2Module = loadCategoryCommands('fun').byName.ttt2;
      if (ttt2Module.handleTtt2Move) {
        const isInTtt2 = Object.values(ttt2Module.games || {}).some(room =>
          room.id.startsWith('ttt2') &&
          [room.game.playerX, room.game.playerO].includes(sender) &&
          room.state === 'PLAYING'
        );

        if (isInTtt2) {
          const handledTtt2 = await ttt2Module.handleTtt2Move(sock, msg, {
            from,
            sender,
            isGroup,
            groupMetadata,
            isOwner: isOwner(sender),
            isAdmin: await isAdmin(sock, sender, from, groupMetadata),
            isBotAdmin: await isBotAdmin(sock, sender, from, groupMetadata),
            isMod: isMod(sender),
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } })
          });
          if (handledTtt2) return;
        }
      }
    } catch (e) {}

    if (/^\d+$/.test(body.trim())) {
      const quotedText = getQuotedMessageText(content);
      const fancyCmd = commands.get('fancy');
      const isFancySelection = typeof fancyCmd?.isFancySelectionMessage === 'function'
        ? fancyCmd.isFancySelectionMessage(quotedText)
        : quotedText.includes('Fancy Text Styles') || quotedText.includes('Fancy Styles for:');
      if (isFancySelection && fancyCmd) {
          return fancyCmd.execute(sock, msg, [body.trim()], {
            from,
            sender,
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } }),
          });
      }
    }

    if (/^\d+$/.test(body.trim())) {
      const quotedText = getQuotedMessageText(content);
      if (quotedText.includes('📋') && quotedText.includes('Group List')) {
        const mygroupsCmd = commands.get('mygroups');
        if (mygroupsCmd) {
          return mygroupsCmd.execute(sock, msg, [body.trim()], {
            from,
            sender,
            isOwner: msg.key.fromMe || isOwner(sender),
            isSudo: isSudo(sender),
            isMod: isSudo(sender),
            command: 'mygroups',
            prefix: database.getBotSetting('prefix'),
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } }),
          });
        }
      }
    }

    if (/^\d+$/.test(body.trim())) {
      const quotedText = getQuotedMessageText(content);
      const groupStatusCmd = commands.get('groupstatus') || commands.get('swgc');
      if (groupStatusCmd?.isGroupSelectionMessage?.(quotedText) && groupStatusCmd.handleGroupSelectionReply) {
        const replyIsOwner = msg.key.fromMe || isOwner(sender);
        const replyIsSudo = isSudo(sender);
        if (!replyIsOwner && !replyIsSudo) {
          return sendBotMessage(sock, from, { text: database.MESSAGES.ownerOnly }, { quoted: msg });
        }
        return groupStatusCmd.handleGroupSelectionReply(sock, msg, body.trim(), {
          from,
          sender,
          isOwner: replyIsOwner,
          isSudo: replyIsSudo,
          isMod: replyIsSudo,
        });
      }
    }

    if (/^\d+$/.test(body.trim())) {
      const quotedText = getQuotedMessageText(content);
      if (quotedText.includes('Bot Font Styles')) {
        const setfontCmd = commands.get('setfont');
        if (setfontCmd) {
          const replyIsOwner = msg.key.fromMe || isOwner(sender);
          const replyIsSudo = isSudo(sender);
          if (!replyIsOwner && !replyIsSudo) {
            return sendBotMessage(sock, from, { text: database.MESSAGES.ownerOnly }, { quoted: msg });
          }

          return setfontCmd.execute(sock, msg, [body.trim()], {
            from,
            sender,
            isOwner: replyIsOwner,
            isSudo: replyIsSudo,
            isMod: replyIsSudo,
            prefix: database.getBotSetting('prefix'),
            reply: createExtraReply(sock, from, msg),
            react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } }),
          });
        }
      }
    }

    {
        const _triggerContent = content || {};
        const _isSticker     = isStickerTrigger(_triggerContent);
        const _rawBody       = _triggerContent.extendedTextMessage?.text || _triggerContent.conversation || '';
        const _isSingleEmoji = isSingleEmojiTrigger(_rawBody);

        if ((_isSticker || _isSingleEmoji) && (msg.key.fromMe || isOwner(sender))) {
            const _ctx = getMessageContextInfo(_triggerContent);

            const _quoted = _ctx?.quotedMessage;
            const _quotedId = _ctx?.stanzaId;
            const _cachedOriginal = _quotedId
                ? findCachedViewOnceEntry(voCache, [
                    _ctx?.remoteJid,
                    _ctx?.remoteJidAlt,
                    msg.key?.remoteJid,
                    msg.key?.remoteJidAlt,
                    from,
                  ], _quotedId)
                : null;

            if (_quoted || _quotedId) {
                // WhatsApp can omit the quoted payload from the message store.
                // If it is still present in the trigger, pass it directly so
                // recovery does not depend on a cache timing race.
                const directQuotedOriginal = _quoted && _quotedId ? {
                    key: {
                        remoteJid: _ctx?.remoteJid || from,
                        remoteJidAlt: _ctx?.remoteJidAlt,
                        participant: _ctx?.participant,
                        id: _quotedId,
                    },
                    message: _quoted,
                } : null;
                try {
                    const result = await revealViewOnce(sock, msg, {
                        from,
                        ownerJid: sender,
                        originalMessage: _cachedOriginal?.msg || directQuotedOriginal,
                    });
                    if (result?.status === 'failed') {
                        console.error('[viewonce trigger] reveal failed:', result.error || 'unknown error');
                    }
                } catch (error) {
                    console.error('[viewonce trigger] reveal failed:', error.message || error);
                }
                return;
            }
            return;
        }
    }

    const _prefix = database.getBotSetting('prefix') ?? '.';
    const hasPrefix = _prefix === '' || body.startsWith(_prefix);

    let args = [];
    let command = null;
    let commandName = '';

    if (hasPrefix) {
        const stripped = _prefix === '' ? body : body.slice(_prefix.length);
        args = stripped.trim().split(/\s+/);
        commandName = normalizeStatusTextEditCommand(args.shift() || '');
        command = commands.get(commandName);
        const vvCommandName = String(database.getBotSetting('viewOnceCommand') || 'vv').toLowerCase();
        if (!command && commandName === vvCommandName) command = commands.get('viewonce');
    }

    try {
      const arSettings = getCachedArSettings();
      const sourceMatches = arSettings.mode === 'all' ||
        (arSettings.mode === 'bot' && Boolean(command));
      const { canTargetChat } = require('./utils/autoReact');

      if (
        arSettings.enabled &&
        !msg.key.fromMe &&
        sourceMatches &&
        canTargetChat(arSettings.target, isGroup)
      ) {
        const { reactions } = require('./utils/text/emojis');
        const emoji = arSettings.randomMode && Array.isArray(reactions) && reactions.length
          ? reactions[Math.floor(Math.random() * reactions.length)]
          : arSettings.fixedEmoji;

        if (emoji) {
          await sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } });
        }
      }
    } catch (e) {
      console.error('[AutoReact Error]', e.message);
    }

    if (!command) {
      // Opt-in automatic social-video downloader. It runs only for ordinary
      // messages without a bot command, so explicit .ytmp4/.tiktok/.facebook
      // commands are never duplicated.
      try {
        const autoMedia = commands.get('automedia');
        if (autoMedia?.handleAutoMedia) {
          const handled = await autoMedia.handleAutoMedia(sock, msg, {
            from,
            sender,
            isGroup,
            groupMetadata,
            isOwner: isOwner(sender),
            isSudo: isSudo(sender),
            prefix: _prefix,
          });
          if (handled) return;
        }
      } catch (error) {
        console.error('[AutoMedia hook]', error.message || error);
      }

      const hasMedia = !!(
        msg.message?.imageMessage ||
        msg.message?.stickerMessage ||
        msg.message?.ephemeralMessage?.message?.imageMessage ||
        msg.message?.ephemeralMessage?.message?.stickerMessage ||
        msg.message?.viewOnceMessageV2?.message?.imageMessage ||
        msg.message?.viewOnceMessage?.message?.imageMessage
      );

      if ((body.trim() || hasMedia) && !msg.key.fromMe) {
        try {
          const chatbotCmd = commands.get('chatbot');
          if (chatbotCmd?.handleAutoReply) {
            await chatbotCmd.handleAutoReply(sock, msg, { from, isGroup, commands });
          }
        } catch (e) {}
      }
      return;
    }

    let resolvedSender = sender;
    try {
      const { jidDecode: _jidDec } = require('@whiskeysockets/baileys');
      const { getLidMappingValue } = require('./utils/jidHelper');
      const decoded = sender ? _jidDec(sender) : null;
      const server  = decoded?.server;
      const isLidServer = server === 'lid' || server === 'hosted.lid';

      if (isLidServer && decoded?.user) {
        if (isGroup && groupMetadata?.participants) {
          const matched = groupMetadata.participants.find(p => {
            if (!p) return false;
            const pId  = typeof p === 'string' ? p : (p.id  || p.jid || '');
            const pLid = typeof p === 'string' ? '' : (p.lid || '');
            return pId === sender || pLid === sender;
          });
          if (matched && typeof matched === 'object') {
            rememberParticipantLidMap(matched);
            const pn = matched.phoneNumber || matched.pn;
            if (pn) resolvedSender = pn.includes('@') ? pn : `${pn}@s.whatsapp.net`;
          }
          if (resolvedSender === sender) {
            const pnUser = getLidMappingValue(decoded.user, 'lidToPn');
            if (pnUser) resolvedSender = `${pnUser}@s.whatsapp.net`;
          }
        } else if (!isGroup) {
          try {
            const { resolvePhone } = require('./utils/jidHelper');
            const pn = await resolvePhone(sock, sender);
            if (pn) resolvedSender = `${pn}@s.whatsapp.net`;
          } catch (_) {
            const pnUser = getLidMappingValue(decoded.user, 'lidToPn');
            if (pnUser) resolvedSender = `${pnUser}@s.whatsapp.net`;
          }
        }
      }
    } catch (_lidErr) {}

    const senderIsOwner = msg.key.fromMe || isOwner(resolvedSender);
    const senderIsSudo  = senderIsOwner || isSudo(resolvedSender);

    {
      const denial = await authorizeCommand(command, {
        fromMe: msg.key.fromMe,
        senderIsOwner,
        senderIsSudo,
        isGroup,
        isAdminUser: command.adminOnly
          ? await isAdmin(sock, sender, from, groupMetadata)
          : false,
        isBotAdminUser: command.botAdminNeeded && isGroup
          ? await isBotAdmin(sock, from, groupMetadata)
          : false,
      });
      if (denial) {
        if (denial.text) {
          return sendBotMessage(sock, from, { text: denial.text }, { quoted: msg });
        }
        return;
      }
    }

    try {
      const { getModeFor } = require('./utils/presenceSettings');
      const presenceMode = getModeFor(from);
      if (presenceMode === 'recordtype') {
        await sock.sendPresenceUpdate('recording', from);
        await new Promise(r => setTimeout(r, 1500));
        await sock.sendPresenceUpdate('composing', from);
        await new Promise(r => setTimeout(r, 800));
      } else if (presenceMode === 'recording') {
        await sock.sendPresenceUpdate('recording', from);
        await new Promise(r => setTimeout(r, 1000));
      } else if (presenceMode === 'typing') {
        await sock.sendPresenceUpdate('composing', from);
        await new Promise(r => setTimeout(r, 800));
      }
    } catch (presenceErr) {
      console.error('[PRESENCE] error:', presenceErr.message);
    }

    await database.runWithCommonFooterCommand(command.name, async () => command.execute(sock, msg, args, {
      from,
      sender,
      ownerJid: resolvedSender,
      isGroup,
      groupMetadata,
      groupName: groupMetadata?.subject || null,
      isOwner: senderIsOwner,
      isAdmin: await isAdmin(sock, sender, from, groupMetadata),
      isBotAdmin: await isBotAdmin(sock, from, groupMetadata),
      isMod: senderIsSudo,
      isSudo: senderIsSudo,
      prefix: database.getBotSetting('prefix'),
      command: commandName,
      reply: createExtraReply(sock, from, msg),
      react: (emoji) => sendBotMessage(sock, from, { react: { text: emoji, key: msg.key } }),
      getCommandCount: () => commands.commandCount ?? commands.size,
      getAliasCount: () => commands.aliasCount ?? 0,
      commands,
      getActiveUsers: (groupId, limit) => getActiveUsers(groupId, limit),
      getInactiveUsers: (groupId, participants) => getInactiveUsers(groupId, participants)
    }));

  } catch (error) {
    console.error('Error in message handler:', error);

    if (error.message && error.message.includes('rate-overlimit')) {
      return;
    }

    try {
      await sendBotMessage(sock, msg.key.remoteJid, {
        text: `${database.MESSAGES.error}\n\n${error.message}`
      }, { quoted: msg });
    } catch (e) {
      if (!e.message || !e.message.includes('rate-overlimit')) {
        console.error('Error sending error message:', e);
      }
    }
  }
};

const handleGroupUpdate = async (sock, update) => {
  try {
    const { id, participants, action, author: actor } = update;

    if (!id || !id.endsWith('@g.us')) {
      return;
    }

    // AutoApprove fallback trigger, first and unconditional: any
    // participant change (add/remove/promote/demote, and request-ish
    // actions some forks emit) is a cheap moment to notice the pending
    // count has reached the group's threshold. Same cached-threshold +
    // cooldown gate as the message path; runs before the welcome/
    // goodbye early-return and any metadata fetch so it works with
    // those off or failing.
    try { commands.get('autoapprove')?.maybeCheckAutoApprove?.(sock, id, 'participants'); } catch (_) {}

    // The owner demoting or promoting people is a deliberate admin action,
    // not an attack. antidemote / antipromote must not fire on it.
    if ((action === 'demote' || action === 'promote') && !isOwnerActor(actor)) {
      try {
        const antidemoteCmd  = commands.get('antidemote');
        const antipromoteCmd = commands.get('antipromote');

        let resolvedActor = actor || null;
        if (resolvedActor) {
          try { resolvedActor = normalizeJidWithLid(resolvedActor) || resolvedActor; } catch (_) {}
        }

        for (const participant of participants) {
          let pJid = typeof participant === 'string'
            ? participant
            : (participant?.phoneNumber || participant?.pn || participant?.id || participant?.jid || null);
          if (!pJid) continue;

          if (action === 'demote' && antidemoteCmd?.handleDemote) {
            await antidemoteCmd.handleDemote(sock, id, resolvedActor, pJid);
          }
          if (action === 'promote' && antipromoteCmd?.handlePromote) {
            await antipromoteCmd.handlePromote(sock, id, resolvedActor, pJid);
          }
        }
      } catch (e) {
        console.error('[handleGroupUpdate] antidemote/antipromote error:', e.message);
      }
    }

    const groupSettings = database.getGroupSettings(id);

    const getParticipantJid = (participant) => {
      if (typeof participant === 'string') {
        return participant;
      }
      if (participant && participant.id) {
        return participant.id;
      }
      if (participant && typeof participant === 'object') {
        return participant.jid || participant.participant || null;
      }
      return null;
    };

    // Join protections run first and unconditionally: they used to sit
    // behind the welcome/goodbye early-return, so antibot/antiforeign
    // silently never ran unless welcome or goodbye was enabled. They also
    // do not need group metadata, so a metadata fetch failure must not
    // block them either.
    if (action === 'add') {
      for (const participant of participants || []) {
        const participantJid = getParticipantJid(participant);
        if (!participantJid) continue;
        try {
          const antibot = commands.get('antibot');
          if (antibot?.handleGroupJoin) await antibot.handleGroupJoin(sock, id, participantJid);
        } catch (_) {}
        try {
          const antiforeign = commands.get('antiforeign');
          if (antiforeign?.handleGroupJoin) await antiforeign.handleGroupJoin(sock, id, participantJid);
        } catch (_) {}
      }
    }

    if (!groupSettings.welcome && !groupSettings.goodbye) return;

    const groupMetadata = await getGroupMetadata(sock, id);
    if (!groupMetadata) return;

    for (const participant of participants) {
      const participantJid = getParticipantJid(participant);
      if (!participantJid) {
        console.warn('Could not extract participant JID:', participant);
        continue;
      }

      const participantNumber = participantJid.split('@')[0];

      const buildMsg = (template, vars) => {
        return (template || '')
          .replace(/@user/g, `@${vars.number}`)
          .replace(/@group/g, vars.groupName)
          .replace(/groupDesc/g, vars.groupDesc)
          .replace(/time/g, vars.timeString)
          .replace(/#memberCount/g, String(vars.memberCount))
          .replace(/botName/g, database.getBotSetting('botName'));
      };

      const fetchPpBuffer = async (memberJid, groupJid) => {
        try {
          const url = await sock.profilePictureUrl(memberJid, 'image');
          const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 8000 });
          return Buffer.from(res.data);
        } catch (_) {}
        try {
          const url = await sock.profilePictureUrl(groupJid, 'image');
          const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 8000 });
          return Buffer.from(res.data);
        } catch (_) {}
        return null;
      };

      if (action === 'add' && groupSettings.welcome) {
        try {
          const groupName  = groupMetadata.subject || 'the group';
          const groupDesc  = groupMetadata.desc || 'No description';
          const now        = new Date();
          const timeString = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
          const memberCount = groupMetadata.participants.length;

          const msgText = buildMsg(
            groupSettings.welcomeMessage,
            { number: participantNumber, groupName, groupDesc, timeString, memberCount }
          );

          const noPP = groupSettings.welcomeNoPP === true;

          if (noPP) {
            await sendBotMessage(sock, id, { text: msgText, mentions: [participantJid] }, {});
          } else {
            const ppBuffer = await fetchPpBuffer(participantJid, id);
            if (ppBuffer) {
              await sendBotMessage(sock, id, {
                image: ppBuffer,
                caption: msgText,
                mentions: [participantJid]
              }, {});
            } else {
              await sendBotMessage(sock, id, { text: msgText, mentions: [participantJid] }, {});
            }
          }
        } catch (welcomeError) {
          console.error('Welcome error:', welcomeError);
          try {
            const fallback = (groupSettings.welcomeMessage || 'Welcome @user to @group! 👋')
              .replace(/@user/g, `@${participantNumber}`)
              .replace(/@group/g, groupMetadata.subject || 'the group');
            await sendBotMessage(sock, id, { text: fallback, mentions: [participantJid] }, {});
          } catch (_) {}
        }
      } else if (action === 'remove' && groupSettings.goodbye) {
        try {
          const groupName  = groupMetadata.subject || 'the group';
          const groupDesc  = groupMetadata.desc || 'No description';
          const now        = new Date();
          const timeString = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
          const memberCount = groupMetadata.participants.length;

          const msgText = buildMsg(
            groupSettings.goodbyeMessage,
            { number: participantNumber, groupName, groupDesc, timeString, memberCount }
          );

          const noPP = groupSettings.welcomeNoPP === true;

          if (noPP) {
            await sendBotMessage(sock, id, { text: msgText, mentions: [participantJid] }, {});
          } else {
            const ppBuffer = await fetchPpBuffer(participantJid, id);
            if (ppBuffer) {
              await sendBotMessage(sock, id, {
                image: ppBuffer,
                caption: msgText,
                mentions: [participantJid]
              }, {});
            } else {
              await sendBotMessage(sock, id, { text: msgText, mentions: [participantJid] }, {});
            }
          }
        } catch (goodbyeError) {
          console.error('Goodbye error:', goodbyeError);
          try {
            const fallback = (groupSettings.goodbyeMessage || 'Goodbye @user 👋')
              .replace(/@user/g, `@${participantNumber}`)
              .replace(/@group/g, groupMetadata.subject || 'the group');
            await sendBotMessage(sock, id, { text: fallback, mentions: [participantJid] }, {});
          } catch (_) {}
        }
      }
    }
  } catch (error) {
    if (error.message && (
      error.message.includes('forbidden') ||
      error.message.includes('403') ||
      error.statusCode === 403 ||
      error.output?.statusCode === 403 ||
      error.data === 403
    )) {
      return;
    }
    if (!error.message || !error.message.includes('forbidden')) {
      console.error('Error handling group update:', error);
    }
  }
};

const collectAntilinkText = (msg) => {
  const parts = [];
  const push = (value) => {
    if (value == null) return;
    if (typeof value === 'string') {
      if (value.trim()) parts.push(value);
      return;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      parts.push(String(value));
    }
  };

  const walk = (node, depth = 0) => {
    if (!node || depth > 6) return;
    if (typeof node === 'string') {
      push(node);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;

    push(node.conversation);
    push(node.text);
    push(node.caption);
    push(node.matchedText);
    push(node.canonicalUrl);
    push(node.description);
    push(node.title);
    push(node.sourceUrl);
    push(node.mediaUrl);
    push(node.originalUrl);
    push(node.thumbnailUrl);
    push(node.body?.text);
    push(node.header?.title);
    push(node.header?.subtitle);
    push(node.footer?.text);
    push(node.hydratedContentText);
    push(node.contentText);
    push(node.selectedDisplayText);

    const wrappers = [
      node.ephemeralMessage?.message,
      node.viewOnceMessage?.message,
      node.viewOnceMessageV2?.message,
      node.viewOnceMessageV2Extension?.message,
      node.documentWithCaptionMessage?.message,
      node.editedMessage?.message,
      node.extendedTextMessage,
      node.imageMessage,
      node.videoMessage,
      node.documentMessage,
      node.buttonsMessage,
      node.templateMessage,
      node.templateMessage?.hydratedTemplate,
      node.templateMessage?.hydratedFourRowTemplate,
      node.listMessage,
      node.interactiveMessage,
      node.interactiveMessage?.body,
      node.interactiveMessage?.header,
      node.interactiveMessage?.nativeFlowMessage,
      node.highlyStructuredMessage,
      node.contextInfo,
      node.contextInfo?.externalAdReply,
      node.contextInfo?.externalAdReplyInfo,
      node.extendedTextMessage?.contextInfo,
      node.extendedTextMessage?.contextInfo?.externalAdReply,
      node.imageMessage?.contextInfo?.externalAdReply,
      node.videoMessage?.contextInfo?.externalAdReply,
    ];
    for (const child of wrappers) walk(child, depth + 1);

    if (Array.isArray(node.nativeFlowMessage?.buttons)) {
      for (const button of node.nativeFlowMessage.buttons) {
        push(button?.buttonParamsJson);
        push(button?.name);
      }
    }
  };

  walk(msg?.message);
  return parts.join('\n').replace(/[\u200B-\u200D\uFEFF\u2060]/g, '');
};

const ANTILINK_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'）】]+|(?:chat\.whatsapp\.com|wa\.me|t\.me|vm\.tiktok\.com|vt\.tiktok\.com|tiktok\.com|instagram\.com|instagr\.am|youtu\.be|youtube\.com|facebook\.com|fb\.watch|fb\.com|x\.com|twitter\.com|spotify\.com|soundcloud\.com|t\.co)\/[^\s<>"']+/i;

const resolveGroupJid = (msg, fromHint) => {
  if (fromHint && String(fromHint).endsWith('@g.us')) return fromHint;
  if (msg?.key?.remoteJid?.endsWith('@g.us')) return msg.key.remoteJid;
  if (msg?.key?.remoteJidAlt?.endsWith('@g.us')) return msg.key.remoteJidAlt;
  return fromHint || msg?.key?.remoteJid;
};

const resolveParticipantPn = (msg, senderHint) => {
  const candidates = [
    msg?.key?.participantAlt,
    senderHint,
    msg?.key?.participant,
    msg?.key?.remoteJidAlt,
  ].filter(Boolean);

  for (const value of candidates) {
    if (isLidJid(value)) {
      const pnUser = getLidMappingValue(value, 'lidToPn');
      if (pnUser) {
        rememberLidPair(value, pnUser);
        return `${String(pnUser).split('@')[0].split(':')[0]}@s.whatsapp.net`;
      }
      continue;
    }
    if (String(value).endsWith('@s.whatsapp.net') || String(value).endsWith('@hosted')) {
      return value;
    }
  }

  return senderHint || msg?.key?.participant || msg?.key?.remoteJid;
};

const mentionUser = (jid) => String(jid || '').split('@')[0].split(':')[0];

const ANTILINK_DEBUG_FILE = path.join(__dirname, 'antilink-debug.json');
// Full-message debug dump is opt-in only (JUNE_ANTILINK_DEBUG=1). It used to
// synchronously write antilink-debug.json for every group message, even
// with antilink off, persisting private message content to disk.
const ANTILINK_DEBUG = /^(1|true|yes|on)$/i.test(
  String(process.env.JUNE_ANTILINK_DEBUG || process.env.ANTILINK_DEBUG || '')
);
const antilinkDebugLog = (...args) => { if (ANTILINK_DEBUG) console.log(...args); };

const safeJson = (value) => {
  try {
    return JSON.parse(JSON.stringify(value, (key, nested) => {
      if (Buffer.isBuffer(nested)) return `[Buffer ${nested.length}]`;
      if (nested && typeof nested === 'object' && nested.type === 'Buffer' && Array.isArray(nested.data)) {
        return `[Buffer ${nested.data.length}]`;
      }
      if (typeof nested === 'string' && nested.length > 500) return `${nested.slice(0, 500)}…`;
      return nested;
    }));
  } catch (error) {
    return { error: error.message };
  }
};

const writeAntilinkDebug = (dump) => {
  if (!ANTILINK_DEBUG || !dump) return;
  try {
    fs.writeFileSync(ANTILINK_DEBUG_FILE, JSON.stringify(dump, null, 2));
  } catch (error) {
    console.error('[ANTILINK DEBUG] could not write file:', error.message);
  }
};

const handleAntilink = async (sock, msg, groupMetadata, fromHint, senderHint) => {
  try {
    if (!msg?.message || msg.key?.fromMe) return;

    const from = resolveGroupJid(msg, fromHint);
    const sender = senderHint || msg.key.participant || msg.key.remoteJid;
    const mentionJid = resolveParticipantPn(msg, sender);
    if (!from || !String(from).endsWith('@g.us')) return;

    const groupSettings = database.getGroupSettings(from);
    const collectedText = collectAntilinkText(msg);
    const hasLink = ANTILINK_PATTERN.test(collectedText);
    if (!ANTILINK_DEBUG && (!groupSettings.antilink || !hasLink)) return;
    const content = getMessageContent(msg) || {};
    const dump = !ANTILINK_DEBUG ? { decision: 'pending' } : {
      time: new Date().toISOString(),
      decision: 'pending',
      from,
      fromHint: fromHint || null,
      sender,
      mentionJid,
      senderHint: senderHint || null,
      key: {
        remoteJid: msg.key?.remoteJid || null,
        remoteJidAlt: msg.key?.remoteJidAlt || null,
        participant: msg.key?.participant || null,
        participantAlt: msg.key?.participantAlt || null,
        fromMe: !!msg.key?.fromMe,
        id: msg.key?.id || null,
        addressingMode: msg.key?.addressingMode || null,
      },
      rawMessageKeys: Object.keys(msg.message || {}),
      unwrappedKeys: Object.keys(content),
      oldBody: content.conversation ||
        content.extendedTextMessage?.text ||
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        '',
      collectedText,
      hasLink,
      antilinkEnabled: !!groupSettings.antilink,
      antilinkAction: groupSettings.antilinkAction || 'delete',
      settingsKeys: Object.keys(groupSettings || {}),
      message: safeJson(msg.message),
    };

    if (!groupSettings.antilink) {
      dump.decision = 'skip: antilink-off';
      writeAntilinkDebug(dump);
      return;
    }

    if (!hasLink) {
      dump.decision = 'skip: no-link-detected';
      writeAntilinkDebug(dump);
      antilinkDebugLog('[ANTILINK DEBUG] no link detected');
      antilinkDebugLog('[ANTILINK DEBUG] keys:', dump.rawMessageKeys.join(', ') || '(none)');
      antilinkDebugLog('[ANTILINK DEBUG] oldBody:', JSON.stringify(dump.oldBody));
      antilinkDebugLog('[ANTILINK DEBUG] collectedText:', JSON.stringify(collectedText));
      return;
    }

    const senderIsAdmin = await isAdmin(sock, sender, from, groupMetadata)
      || await isAdmin(sock, mentionJid, from, groupMetadata);
    const senderIsOwner = isOwner(sender) || isOwner(mentionJid);
    dump.senderIsAdmin = senderIsAdmin;
    dump.senderIsOwner = senderIsOwner;
    if (senderIsAdmin) {
      dump.decision = 'skip: sender-admin';
      writeAntilinkDebug(dump);
      antilinkDebugLog('[ANTILINK DEBUG]', dump.decision, 'sender=', sender, 'mentionJid=', mentionJid);
      return;
    }

    const botIsAdmin = await isBotAdmin(sock, from, groupMetadata);
    dump.botIsAdmin = botIsAdmin;
    if (!botIsAdmin) {
      dump.decision = 'skip: bot-not-admin';
      writeAntilinkDebug(dump);
      antilinkDebugLog('[ANTILINK DEBUG] bot is not admin in', from);
      return;
    }

    dump.decision = 'delete';
    writeAntilinkDebug(dump);
    antilinkDebugLog('[ANTILINK DEBUG] deleting link from', mentionJid, 'text=', JSON.stringify(collectedText.slice(0, 180)));

    const action = String(groupSettings.antilinkAction || 'delete').toLowerCase();
    const senderNum = mentionUser(mentionJid);
    const mentionTarget = mentionJid || sender;
    const deleteKey = {
      remoteJid: from,
      fromMe: msg.key.fromMe || false,
      id: msg.key.id,
      participant: msg.key.participant || sender,
    };

    if (action === 'warn') {
      const count = Number(database.addWarning(from, sender, 'Sent a link')) || 0;
      const maxWarns = database.getBotSetting('maxWarnings') || 3;
      try { await sendBotMessage(sock, from, { delete: deleteKey }); } catch (_) {}

      if (count >= maxWarns) {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sendBotMessage(sock, from, {
            text: `🔗 @${senderNum} has been removed.\n⚠️ Reached ${maxWarns}/${maxWarns} warnings for sending links.`,
            mentions: [mentionTarget],
          });
          database.clearWarnings(from, sender);
        } catch (e) { console.error('Failed to kick after max warns (antilink):', e); }
      } else {
        await sendBotMessage(sock, from, {
          text: `🔗 @${senderNum} warned ⚠️\n\n📌 Reason: Sending links is not allowed\n⚠️ Warnings: ${count}/${maxWarns}\n\n_${maxWarns - count} more warning(s) before removal._`,
          mentions: [mentionTarget],
        });
      }

    } else if (action === 'kick') {
      try {
        await sendBotMessage(sock, from, { delete: deleteKey });
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sendBotMessage(sock, from, {
          text: `🔗 @${senderNum} has been removed for sending a link.`,
          mentions: [mentionTarget],
        });
      } catch (e) { console.error('Failed to kick for antilink:', e); }

    } else {
      try {
        await sendBotMessage(sock, from, { delete: deleteKey });
        await sendBotMessage(sock, from, {
          text: `🔗 @${senderNum}'s message was deleted.\n📌 Reason: Links are not allowed in this group.`,
          mentions: [mentionTarget],
        });
      } catch (e) { console.error('Failed to delete for antilink:', e); }
    }
    return true;
  } catch (error) {
    console.error('Error in antilink handler:', error);
  }
};

const handleAntibadword = async (sock, msg, groupMetadata) => {
  try {
    const from = msg.key.remoteJid;
    const sender = msg.key.participant || msg.key.remoteJid;

    const groupSettings = database.getGroupSettings(from);
    if (!groupSettings.antibadword) return;

    const badwords = database.getBadWords(from);
    if (!badwords.length) return;

    const content = getMessageContent(msg) || {};
    const body = (
      content.conversation ||
      content.extendedTextMessage?.text ||
      content.imageMessage?.caption ||
      content.videoMessage?.caption || ''
    ).toLowerCase();

    if (!body) return;

    const found = badwords.find(word => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(body);
    });

    if (!found) return;

    const senderIsAdmin = await isAdmin(sock, sender, from, groupMetadata);
    const senderIsOwner = isOwner(sender);
    if (senderIsAdmin || senderIsOwner) return;

    const botIsAdmin = await isBotAdmin(sock, from, groupMetadata);
    if (!botIsAdmin) return;

    const action = (groupSettings.antibadwordAction || 'warn').toLowerCase();

    if (action === 'kick') {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sendBotMessage(sock, from, {
          text: `🤬 @${sender.split('@')[0]} was *kicked* for using a bad word: _${found}_`,
          mentions: [sender]
        });
      } catch (e) {
        console.error('AntiBadWord kick error:', e);
      }
      return true;

    } else if (action === 'delete') {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sendBotMessage(sock, from, {
          text: `🤬 @${sender.split('@')[0]}, watch your language! Bad word detected: _${found}_`,
          mentions: [sender]
        }, { quoted: msg });
      } catch (e) {
        console.error('AntiBadWord delete error:', e);
      }
      return true;

    } else {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        const warnings = database.addWarning(from, sender, `Bad word: ${found}`);
        let text = `⚠️ @${sender.split('@')[0]}, you have been *warned* for using a bad word: _${found}_\n`;
        text += `Warnings: *${warnings}/${database.getBotSetting('maxWarnings')}*\n`;

        if (warnings >= database.getBotSetting('maxWarnings')) {
          text += `\n❌ Maximum warnings reached. You have been *removed* from the group!`;
          await sendBotMessage(sock, from, { text, mentions: [sender] }, { quoted: msg });
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          database.clearWarnings(from, sender);
        } else {
          text += `\n_Further violations may result in a kick._`;
          await sendBotMessage(sock, from, { text, mentions: [sender] }, { quoted: msg });
        }
      } catch (e) {
        console.error('AntiBadWord warn error:', e);
      }
      return true;
    }
  } catch (error) {
    console.error('Error in antibadword handler:', error);
  }
};

const handleAntigroupmention = async (sock, msg, groupMetadata) => {
  try {
    const from = msg.key.remoteJid;
    const groupSettings = database.getGroupSettings(from);
    if (!groupSettings.antigroupmention) return;

    let sender =
      msg.message?.groupStatusMentionMessage?.participant ||
      msg.key.participant ||
      msg.key.remoteJid;

    if (sender && sender.includes(':')) {
      sender = sender.split(':')[0] + '@s.whatsapp.net';
    }

    try {
      const contextInfo = msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.contextInfo || null;
      database.recordRuntimeTelemetry('anti-group-mention', from, {
        sender,
        keyParticipant: msg.key.participant || null,
        messageTypes: Object.keys(msg.message || {}),
        hasGroupStatusMention: !!msg.message?.groupStatusMentionMessage,
        groupStatusParticipant: msg.message?.groupStatusMentionMessage?.participant || null,
        context: contextInfo ? {
          mentionedJid: contextInfo.mentionedJid || [],
          statusMentionedJidList: contextInfo.statusMentionedJidList || [],
          hasForwardedNewsletterInfo: !!contextInfo.forwardedNewsletterMessageInfo,
          externalSourceType: contextInfo.externalAdReplyInfo?.sourceType || null,
        } : null,
      });
    } catch (_) {}

    let isStatusMention = false;

    if (msg.message) {
      if (msg.message.groupStatusMentionMessage) isStatusMention = true;

      if (msg.message.protocolMessage?.type === 25) isStatusMention = true;

      const checkCtx = (ctx) => {
        if (!ctx) return false;
        if (ctx.forwardedNewsletterMessageInfo) return true;
        if (ctx.externalAdReplyInfo?.sourceType === 'status') return true;
        if (Array.isArray(ctx.statusMentionedJidList) && ctx.statusMentionedJidList.length > 0) return true;
        if (Array.isArray(ctx.mentionedJid) && ctx.mentionedJid.some(j => j === from)) return true;
        return false;
      };

      const ctxSources = [
        msg.message.extendedTextMessage?.contextInfo,
        msg.message.imageMessage?.contextInfo,
        msg.message.videoMessage?.contextInfo,
        msg.message.stickerMessage?.contextInfo,
        msg.message.audioMessage?.contextInfo,
        msg.message.documentMessage?.contextInfo,
        msg.message.contextInfo,
      ];
      for (const ctx of ctxSources) {
        if (checkCtx(ctx)) { isStatusMention = true; break; }
      }

      const msgText =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption || '';
      if (/you mentioned this group|mentioned this group/i.test(msgText)) isStatusMention = true;
    }

    if (!isStatusMention) return;

    const senderIsAdmin = sender.endsWith('@g.us')
      ? false
      : await isAdmin(sock, sender, from, groupMetadata);
    const senderIsOwner = isOwner(sender);
    if (senderIsAdmin || senderIsOwner) return;

    const botIsAdmin = await isBotAdmin(sock, from, groupMetadata);
    if (!botIsAdmin) {
      console.log('[AGM] Bot is not admin — cannot take action in', from);
      return;
    }

    const action    = (groupSettings.antigroupmentionAction || 'delete').toLowerCase();
    const senderNum = sender.split('@')[0];

    if (action === 'warn') {
      const warnCount = database.addWarning(from, sender, 'Status mention in group');
      const maxWarns  = database.getBotSetting('maxWarnings') || 3;
      try { await sendBotMessage(sock, from, { delete: msg.key }); } catch (_) {}

      if (warnCount >= maxWarns) {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sendBotMessage(sock, from, {
            text: `🛡️ @${senderNum} has been removed.\n⚠️ Reached ${maxWarns}/${maxWarns} warnings for sharing a status that mentions this group.`,
            mentions: [sender],
          });
          database.clearWarnings(from, sender);
        } catch (e) { console.error('[AGM] Kick after max warns failed:', e.message); }
      } else {
        await sendBotMessage(sock, from, {
          text: `🛡️ @${senderNum} warned ⚠️\n\n📌 Reason: Shared a status that mentions this group\n⚠️ Warnings: ${warnCount}/${maxWarns}\n\n_${maxWarns - warnCount} more warning(s) before removal._`,
          mentions: [sender],
        });
      }

    } else if (action === 'kick') {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sendBotMessage(sock, from, {
          text: `🛡️ @${senderNum} has been removed for sharing a status that mentions this group.`,
          mentions: [sender],
        });
      } catch (e) { console.error('[AGM] Kick failed:', e.message); }

    } else {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sendBotMessage(sock, from, {
          text: `🛡️ @${senderNum}'s message was deleted.\n📌 Sharing a status that mentions this group is not allowed here.`,
          mentions: [sender],
        });
      } catch (e) { console.error('[AGM] Delete failed:', e.message); }
    }
    return true;

  } catch (error) {
    console.error('[AGM] Handler error:', error.message);
  }
};

const handleAntigroupstatus = async (sock, msg, groupMetadata) => {
  try {
    const from = msg.key.remoteJid;
    const sender = msg.key.participant || msg.key.remoteJid;
    const groupSettings = database.getGroupSettings(from);

    if (!groupSettings.antigroupstatus) return;

    let isStatusMention = false;

    if (msg.message) {
      isStatusMention = isStatusMention || !!msg.message.groupStatusMentionMessage;
      isStatusMention = isStatusMention ||
        (msg.message.protocolMessage && msg.message.protocolMessage.type === 25);

      const checkCtx = (ctx) => {
        if (!ctx) return false;
        if (ctx.forwardedNewsletterMessageInfo) return true;
        if (ctx.externalAdReplyInfo?.sourceType === 'status') return true;
        return false;
      };

      if (msg.message.extendedTextMessage?.contextInfo)
        isStatusMention = isStatusMention || checkCtx(msg.message.extendedTextMessage.contextInfo);
      if (msg.message.imageMessage?.contextInfo)
        isStatusMention = isStatusMention || checkCtx(msg.message.imageMessage.contextInfo);
      if (msg.message.videoMessage?.contextInfo)
        isStatusMention = isStatusMention || checkCtx(msg.message.videoMessage.contextInfo);
      if (msg.message.contextInfo)
        isStatusMention = isStatusMention || checkCtx(msg.message.contextInfo);
    }

    if (!isStatusMention) return;

    const senderIsAdmin = await isAdmin(sock, sender, from, groupMetadata);
    const senderIsOwner = isOwner(sender);
    if (senderIsAdmin || senderIsOwner) return;

    const botIsAdmin = await isBotAdmin(sock, from, groupMetadata);
    if (!botIsAdmin) return;

    const action = (groupSettings.antigroupstatusAction || 'delete').toLowerCase();
    const senderNum = sender.split('@')[0];

    if (action === 'warn') {
      const warnCount = database.addWarning(from, sender, 'Status mention in group');
      const maxWarns = database.getBotSetting('maxWarnings') || 3;
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
      } catch (_) {}
      if (warnCount >= maxWarns) {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sendBotMessage(sock, from, {
            text: `🛡️ @${senderNum} has been removed.\n⚠️ Reached ${maxWarns}/${maxWarns} warnings for posting status mentions.`,
            mentions: [sender],
          });
          database.clearWarnings(from, sender);
        } catch (e) {
          console.error('Failed to kick for antigroupstatus warn:', e);
        }
      } else {
        await sendBotMessage(sock, from, {
          text: `🛡️ @${senderNum} warned ⚠️\n\n📌 Reason: Status mention in group\n⚠️ Warnings: ${warnCount}/${maxWarns}\n\n_${maxWarns - warnCount} more warning(s) before removal._`,
          mentions: [sender],
        });
      }
    } else if (action === 'kick') {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sendBotMessage(sock, from, {
          text: `🛡️ @${senderNum} has been removed for posting a status mention.`,
          mentions: [sender],
        });
      } catch (e) {
        console.error('Failed to kick for antigroupstatus:', e);
      }
    } else {
      try {
        await sendBotMessage(sock, from, { delete: msg.key });
        await sendBotMessage(sock, from, {
          text: `🛡️ Status mention by @${senderNum} deleted.\n_Status mentions are not allowed in this group._`,
          mentions: [sender],
        });
      } catch (e) {
        console.error('Failed to delete for antigroupstatus:', e);
      }
    }
    return true;
  } catch (error) {
    console.error('Error in antigroupstatus handler:', error);
  }
};

const initializeAntiCall = (sock) => {
  sock.ev.on('messages.update', async (updates) => {
    try {
      const { WAMessageStubType } = require('@whiskeysockets/baileys');

      // The owner's own deletions and edits are not evidence of anything.
      // Without this, fixing a typo in your own message reports you for
      // editing your own message. fromMe covers the linked account; the
      // isOwner fallback covers a second device.
      const fromOther = (item) => !isOwnerActor(item.key?.participant || item.key?.remoteJid, item.key?.fromMe);

      const revokeUpdates = updates.filter(
        item => item.update?.messageStubType === WAMessageStubType.REVOKE && fromOther(item)
      );
      if (revokeUpdates.length) {
        const antidelete = commands.get('antidelete');
        if (antidelete?.handleDelete) await antidelete.handleDelete(sock, revokeUpdates);

        const antideletestatus = commands.get('antideletestatus');
        if (antideletestatus?.handleStatusDelete) await antideletestatus.handleStatusDelete(sock, revokeUpdates);
      }

      const editUpdates = updates.filter(
        item =>
          (item.update?.message?.editedMessage || item.update?.message?.protocolMessage?.editedMessage) &&
          fromOther(item)
      );
      if (editUpdates.length) {
        const antiedit = commands.get('antiedit');
        if (antiedit?.handleAntiEdit) await antiedit.handleAntiEdit(sock, editUpdates);
      }
    } catch (_) {}
  });

  sock.ev.on('call', async (calls) => {
    try {
      const settings = database.getDefaultGroupSettings();
      const callsList = Array.isArray(calls) ? calls : [calls];
      const defaultMessage = database.ANTICALL_PRESETS?.[0]?.message
        || "Sorry, I don't accept WhatsApp calls. Please send a message.";

      for (const call of callsList) {
        if (!call?.id || !call?.from) continue;
        if (call.status === 'offer') {
          const groupId = [call.groupJid, call.groupId, call.chatId, call.to, call.from]
            .find(value => typeof value === 'string' && value.endsWith('@g.us'));
          const callerJid = [call.participant, call.caller, call.peerJid, call.from]
            .find(value => typeof value === 'string' && !value.endsWith('@g.us'));

          if (groupId) {
            const groupSettings = database.getGroupSettings(groupId);
            if (groupSettings.antigroupcall) {
              const groupAction = groupSettings.antigroupcallAction || 'decline';
              await sock.rejectCall(call.id, call.from);

              if (callerJid && (groupAction === 'kick' || groupAction === 'warn')) {
                const groupMetadata = await getGroupMetadata(sock, groupId);
                if (await isBotAdmin(sock, groupId, groupMetadata)) {
                  const callerIsAdmin = await isAdmin(sock, callerJid, groupId, groupMetadata);
                  if (!callerIsAdmin && groupAction === 'kick') {
                    await sock.groupParticipantsUpdate(groupId, [callerJid], 'remove');
                    await sendBotMessage(sock, groupId, {
                      text: `🚫 @${callerJid.split('@')[0]} was removed for starting a group call.`,
                      mentions: [callerJid],
                    });
                  } else if (!callerIsAdmin && groupAction === 'warn') {
                    const warningCount = database.addWarning(groupId, callerJid, 'Started a group call');
                    const maxWarnings = database.getBotSetting('maxWarnings') || 3;
                    if (warningCount >= maxWarnings) {
                      await sock.groupParticipantsUpdate(groupId, [callerJid], 'remove');
                      database.clearWarnings(groupId, callerJid);
                      await sendBotMessage(sock, groupId, {
                        text: `🚫 @${callerJid.split('@')[0]} was removed after reaching ${maxWarnings} warnings for group calls.`,
                        mentions: [callerJid],
                      });
                    } else {
                      await sendBotMessage(sock, groupId, {
                        text: `⚠️ @${callerJid.split('@')[0]} was warned for starting a group call.\nWarnings: ${warningCount}/${maxWarnings}`,
                        mentions: [callerJid],
                      });
                    }
                  }
                }
              }
              continue;
            }
          }

          if (!settings.anticall) continue;

          const action = settings.anticallAction || 'block';
          const callMessage = settings.anticallMessage || defaultMessage;
          await sock.rejectCall(call.id, call.from);

          if (settings.anticallNotify !== false) {
            // Tag the calling (or about-to-be-blocked) user in the
            // anticall message. A custom message may place the tag
            // itself with {user}, {tag} or @user; otherwise the tag
            // is put at the start.
            const tagJid = [call.fromAlt, call.participantAlt, callerJid, call.from]
              .find(value => typeof value === 'string' && value.endsWith('@s.whatsapp.net'))
              || callerJid || call.from;
            const tag = `@${String(tagJid).split('@')[0].split(':')[0]}`;
            const taggedMessage = /\{user\}|\{tag\}|@user\b/i.test(callMessage)
              ? callMessage.replace(/\{user\}|\{tag\}|@user\b/gi, tag)
              : `${tag} ${callMessage}`;
            await sendBotMessage(sock, call.from, {
              text: taggedMessage,
              mentions: [tagJid],
            }, {});
          }

          if (action === 'block') {
            await sock.updateBlockStatus(call.from, 'block');
          }
        }
      }
    } catch (err) {
      console.error('[ANTICALL ERROR]', err);
    }
  });
};

const handleAntiMedia = async (sock, msg, groupMetadata) => {
  try {
    const from   = msg.key.remoteJid;
    const sender = msg.key.participant || msg.key.remoteJid;
    const groupSettings = database.getGroupSettings(from);

    function resolveType(message) {
      if (!message) return null;
      const top = Object.keys(message)[0];
      if (!top) return null;
      const wrappers = [
        'ephemeralMessage',
        'viewOnceMessage',
        'viewOnceMessageV2',
        'viewOnceMessageV2Extension',
        'documentWithCaptionMessage',
      ];
      if (wrappers.includes(top)) {
        const inner = message[top]?.message;
        return inner ? Object.keys(inner)[0] : top;
      }
      return top;
    }

    const msgType = resolveType(msg.message);

    const isGif = !!(getMessageContent(msg)?.videoMessage?.gifPlayback);

    const checks = [
      { enabled: groupSettings.antiimage,   action: groupSettings.antiimageAction   || 'delete', label: 'Anti Image 🖼️',    types: ['imageMessage'] },
      { enabled: groupSettings.antisticker, action: groupSettings.antistickerAction || 'delete', label: 'Anti Sticker 🎭',  types: ['stickerMessage'] },
      { enabled: groupSettings.antiaudio,   action: groupSettings.antiaudioAction   || 'delete', label: 'Anti Audio 🔇',    types: ['audioMessage', 'pttMessage'] },
      { enabled: groupSettings.anticontact, action: groupSettings.anticontactAction || 'delete', label: 'Anti Contact 📇',  types: ['contactMessage', 'contactsArrayMessage'] },
      { enabled: groupSettings.antigif && isGif, action: groupSettings.antigifAction || 'delete', label: 'Anti GIF 🎞️',    types: ['videoMessage'] },
      { enabled: groupSettings.antivideo && !isGif, action: groupSettings.antivideoAction || 'delete', label: 'Anti Video 📹', types: ['videoMessage'] },
    ];

    for (const check of checks) {
      if (!check.enabled) continue;
      if (!check.types.includes(msgType)) continue;

      const senderIsAdmin    = await isAdmin(sock, sender, from, groupMetadata);
      const senderIsOwnerChk = isOwner(sender);
      if (senderIsAdmin || senderIsOwnerChk) return;

      const botIsAdminChk = await isBotAdmin(sock, from, groupMetadata);
      if (!botIsAdminChk) return;

      const deleteKey = {
        remoteJid:   from,
        fromMe:      msg.key.fromMe || false,
        id:          msg.key.id,
        participant: msg.key.participant || undefined,
      };
      try { await sendBotMessage(sock, from, { delete: deleteKey }); } catch (_) {}

      const senderNum = sender.split('@')[0].split(':')[0];
      const divider   = '━━━━━━━━━━━━━━━━━━━━';

      let allMembers = [];
      try {
        const meta = groupMetadata || await sock.groupMetadata(from);
        allMembers = (meta?.participants || []).map(p => p.id);
      } catch (_) {}

      if (check.action === 'kick') {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sendBotMessage(sock, from, {
            text:
              `${check.label}\n${divider}\n` +
              `🚫 @${senderNum} has been *removed* from this group.\n` +
              `📌 Reason: Sending ${check.label.replace(/Anti | 🖼️| 🎭| 🔇| 📇| 🎞️| 📹/g, '').trim().toLowerCase()} is not allowed here.\n` +
              `${divider}`,
            mentions: allMembers,
          });
        } catch (_) {}

      } else if (check.action === 'warn') {
        const result   = database.addWarning(from, sender, check.label);
        const maxWarns = database.getBotSetting('maxWarnings') || 3;

        if (result >= maxWarns) {
          try {
            await sock.groupParticipantsUpdate(from, [sender], 'remove');
            database.clearWarnings(from, sender);
            await sendBotMessage(sock, from, {
              text:
                `${check.label}\n${divider}\n` +
                `🚫 @${senderNum} has been *removed* from this group.\n` +
                `📌 Reason: Reached maximum warnings (${maxWarns}/${maxWarns}) for sending ${check.label.replace(/Anti | 🖼️| 🎭| 🔇| 📇| 🎞️| 📹/g, '').trim().toLowerCase()}.\n` +
                `${divider}`,
              mentions: allMembers,
            });
          } catch (_) {}
        } else {
          const pips = '⚠️'.repeat(result) + '⬜'.repeat(maxWarns - result);
          await sendBotMessage(sock, from, {
            text:
              `${check.label}\n${divider}\n` +
              `⚠️ *WARNING* issued to @${senderNum}\n\n` +
              `📌 Reason: Sending ${check.label.replace(/Anti | 🖼️| 🎭| 🔇| 📇| 🎞️| 📹/g, '').trim().toLowerCase()} is not allowed in this group.\n\n` +
              `${pips}\n` +
              `Warnings: *${result}/${maxWarns}*\n\n` +
              `_${maxWarns - result} more warning(s) will result in removal._\n` +
              `${divider}`,
            mentions: allMembers,
          });
        }

      } else {
        await sendBotMessage(sock, from, {
          text:
            `${check.label}\n${divider}\n` +
            `🗑️ @${senderNum}'s message was deleted.\n` +
            `📌 Sending ${check.label.replace(/Anti | 🖼️| 🎭| 🔇| 📇| 🎞️| 📹/g, '').trim().toLowerCase()} is not allowed here.\n` +
            `${divider}`,
          mentions: allMembers,
        });
      }
      return true;
    }
  } catch (error) {
    console.error('Error in antiMedia handler:', error);
  }
};

const CRASH_PATTERNS = [
  /\u0000/,
  /\u202E{2,}/,
  /[\u200B-\u200D\uFEFF]{10,}/,
  /[\u0300-\u036f]{8,}/,
  /(.)\1{500,}/,
  /[\u{E0000}-\u{E007F}]/u,
];

const isCrashMessage = (text) => {
  if (!text || typeof text !== 'string') return false;
  for (const p of CRASH_PATTERNS) {
    try { if (p.test(text)) return true; } catch (_) {}
  }
  return false;
};

const handleAntibug = async (sock, msg, groupMetadata, isGroup, sender, from) => {
  try {
    if (!database.getBotSetting('antibug')) return;
    if (msg.key.fromMe) return;

    const text =
      msg.message?.conversation ||
      msg.message?.extendedTextMessage?.text ||
      msg.message?.imageMessage?.caption ||
      msg.message?.videoMessage?.caption ||
      msg.message?.documentMessage?.caption || '';

    if (!isCrashMessage(text)) return;

    const senderNum = (sender || from).split('@')[0].split(':')[0];
    const action    = database.getBotSetting('antibugAction') || 'delete';

    if (isGroup) {
      const senderIsAdminVal = await isAdmin(sock, sender, from, groupMetadata);
      const senderIsOwnerVal = isOwner(sender);
      if (senderIsAdminVal || senderIsOwnerVal) return;

      const botIsAdminVal = await isBotAdmin(sock, from, groupMetadata);

      if (!botIsAdminVal) {
        try { await sock.groupLeave(from); } catch (_) {}
        try {
          const botJid = getSelfJid(sock);
          await sendBotMessage(sock, botJid, {
            text:
              `🛡️ *AntiBug Alert*\n` +
              `Left group *${groupMetadata?.subject || from}*\n` +
              `Reason: crash message detected from *${senderNum}* but bot is not admin.`
          });
        } catch (_) {}
        return true;
      }

      try { await sendBotMessage(sock, from, { delete: msg.key }); } catch (_) {}

      if (action === 'kick') {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sendBotMessage(sock, from, {
            text: `🛡️ *AntiBug* — @${senderNum} was *removed* for sending a crash message.`,
            mentions: [sender]
          });
        } catch (_) {}

      } else if (action === 'warn') {
        const result   = database.addWarning(from, sender, 'Crash message (AntiBug)');
        const maxWarns = database.getBotSetting('maxWarnings') || 3;
        if (result >= maxWarns) {
          try {
            await sock.groupParticipantsUpdate(from, [sender], 'remove');
            database.clearWarnings(from, sender);
            await sendBotMessage(sock, from, {
              text:
                `🛡️ *AntiBug* — @${senderNum} was *removed*.\n` +
                `Reached max warnings (${maxWarns}/${maxWarns}) for crash messages.`,
              mentions: [sender]
            });
          } catch (_) {}
        } else {
          await sendBotMessage(sock, from, {
            text:
              `🛡️ *AntiBug* ⚠️ Warning to @${senderNum}\n` +
              `Crash message deleted. Warnings: *${result}/${maxWarns}*`,
            mentions: [sender]
          });
        }

      } else {
        try {
          await sendBotMessage(sock, from, {
            text: `🛡️ *AntiBug* — Crash message from @${senderNum} deleted.`,
            mentions: [sender]
          });
        } catch (_) {}
      }
      return true;

    } else {
      try { await sock.updateBlockStatus(sender, 'block'); } catch (_) {}
      try {
        const botJid = getSelfJid(sock);
        await sendBotMessage(sock, botJid, {
          text:
            `🛡️ *AntiBug Alert — DM*\n` +
            `Blocked *${senderNum}* for sending a crash/bug message in private chat.`
        });
      } catch (_) {}
      return true;
    }
  } catch (e) {
    console.error('[ANTIBUG]', e.message);
  }
};

module.exports = {
  createExtraReply,
  handleChannelCommand,
  handleMessage,
  handleGroupUpdate,
  handleAntilink,
  handleAntibadword,
  handleAntigroupmention,
  handleAntigroupstatus,
  handleAntiMedia,
  handleAntibug,
  initializeAntiCall,
  isOwner,
  isAdmin,
  isBotAdmin,
  isMod,
  isSudo,
  getGroupMetadata,
  findParticipant,
  getCommandCount: () => commands.commandCount ?? commands.size,
  getAliasCount: () => commands.aliasCount ?? 0
};
