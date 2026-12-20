// commands/admin/admin.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const database = require('../../database');
const { envInt: memoryEnvInt, trimMap: trimMemoryMap, trimSet: trimMemorySet, registerMemoryCleaner } = require('../../utils/runtime/memory');
const AIProviders = require('../../utils/ai/aiProviders');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const APIs = require('../../utils/ai/api');
// SCOPE   : Admin — Group only

const os = require('os');
const { getOpenRouterApiKey } = require('../../utils/ai/orap.js');
const {
  normalizeMessageContent,
  jidNormalizedUser,
  downloadMediaMessage,
  jidDecode,
} = require('@whiskeysockets/baileys');
const { AI_MODELS, MODEL_PRIORITY } = require('../../utils/text/helpers');
const { loadProfile, saveProfile, learnFromMessage, buildProfileContext, getPersonalizedGreeting } =
  database;

// Helpers for .acc

// Helpers for .am

// Helpers for .aa

// Helpers for .ana

const antiaudioDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .abw

/**
 * AntiBadWord Command - Filter bad words in group chats
 * Actions: kick, delete, warn
 * Manage word list: antibadword add <word> | antibadword delete <word>
 */

const antibadwordDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ab

// SCOPE   : Admin — Group Only

const antibotDatabase = require(require('path').join(global.__CORE__, 'database'));

// ── Name-pattern detection (fallback for regular JIDs)
const BOT_PATTERNS = [
  /\bbot\b/i,
  /\bai\b/i,
  /assistant/i,
  /automat/i,
  /robot/i,
  /\bscript\b/i,
  /spambot/i,
  /floodbot/i,
  /chatbot/i,
  /userbot/i,
];

// Own bot name is never kicked
const WHITELIST_PATTERNS = [/junex/i, /june[\s\-_]?x/i, /june[\s\-_]?ultra/i];

const isWhitelisted = (name) => !!name && WHITELIST_PATTERNS.some((p) => p.test(name));

const isBotName = (name) =>
  !!name && !isWhitelisted(name) && BOT_PATTERNS.some((p) => p.test(name));

// ── JID-based detection (Baileys rc13)
// WhatsApp Business API bots / Meta AI agents use these server suffixes
const BOT_SERVERS = ['@hosted.lid', '@hosted', '@agent', '@bot.whatsapp.net'];

const isBotJid = (jid) => {
  if (!jid || typeof jid !== 'string') return false;
  return BOT_SERVERS.some((s) => jid.endsWith(s));
};

// ── Safe fetchStatus for rc13
// rc13: fetchStatus(...jids) → array of USync result objects, not a single object.
// Returns the status string or null; never throws.
const safeGetStatus = async (sock, jid) => {
  try {
    const results = await sock.fetchStatus(jid);
    if (!results) return null;
    // rc13 returns an array; find entry matching the requested jid
    if (Array.isArray(results)) {
      const entry = results.find(
        (r) => r?.id === jid || r?.jid === jid || r?.id?.user === jid.split('@')[0],
      );
      return entry?.status?.status || entry?.status || null;
    }
    // Older shape fallback
    return results?.status || null;
  } catch {
    return null;
  }
};

// ── Helpers
const getBotJid = (sock) => {
  const id = sock?.user?.id;
  if (!id) return null;
  return id.includes(':') ? id.split(':')[0] + '@s.whatsapp.net' : id;
};

// Admin check that handles LID addressing (rc13 groups have mixed PN/LID JIDs)
const isParticipantAdmin = (participants = [], jid) => {
  if (!jid) return false;
  const num = jid.split('@')[0].split(':')[0];
  return participants.some((p) => {
    if (p.admin !== 'admin' && p.admin !== 'superadmin') return false;
    const pNum = (p.id || p.lid || '').split('@')[0].split(':')[0];
    return pNum === num;
  });
};

// ── Main detection: returns true if the JID should be treated as a bot
const isSuspectedBot = async (sock, jid, pushName) => {
  // 1. JID server type — definitive for WA API bots
  if (isBotJid(jid)) return true;
  // 2. Name-based check (jid number + pushName)
  const numPart = jid.split('@')[0];
  if (isBotName(numPart) || isBotName(pushName)) return true;
  // 3. Status bio fallback via fetchStatus (may not always succeed)
  const bio = await safeGetStatus(sock, jid);
  if (bio && isBotName(bio)) return true;
  return false;
};

// Helpers for .anc

// SCOPE   : Admin — Group Only

const anticontactDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ad

// AntiDemote Command - Prevent unauthorized admin demotions

const antidemoteDatabase = require(require('path').join(global.__CORE__, 'database'));

// Guard — prevents echo loop when the bot itself makes changes
const botCorrecting = new Set();

function markCorrecting(jid) {
  botCorrecting.add(jid);
  trimMemorySet(botCorrecting, 1000);
  setTimeout(() => botCorrecting.delete(jid), 6000);
}

/** Strip bot's own JID from any list before acting — bot never acts on itself */
function excludeBot(jids, botJid) {
  const botNum = botJid.includes(':') ? botJid.split(':')[0] : botJid.split('@')[0];
  return jids.filter((j) => {
    if (!j) return false;
    const num = j.split(':')[0].split('@')[0];
    return num !== botNum && j !== botJid;
  });
}

/**
 * Called from handler.js handleGroupUpdate when action === 'demote'
 */
async function handleDemote(sock, groupId, actor, demotedJid) {
  try {
    const settings = antidemoteDatabase.getGroupSettings(groupId);
    if (!settings.antidemote) return;
    // Skip bot's own corrective actions
    if (botCorrecting.has(demotedJid)) return;
    // Resolve bot JID — bot must never be included in any update
    const botJid = sock.user?.id || '';
    const action = settings.antidemoteAction || 'revert';
    const actorNum = actor ? actor.split('@')[0] : 'Unknown';
    const targetNum = demotedJid ? demotedJid.split('@')[0] : 'Unknown';
    const timestamp = new Date().toLocaleString('en-GB', {
      timeZone: antidemoteDatabase.getTimeZone(),
      hour12: false,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    markCorrecting(demotedJid);
    if (actor) markCorrecting(actor);
    let actionLine = '';
    if (action === 'revert') {
      // Re-promote the demoted admin (bot is never in this list but guard anyway)
      const targets = excludeBot([demotedJid], botJid);
      if (targets.length) await sock.groupParticipantsUpdate(groupId, targets, 'promote');
      actionLine = `🔄 *Action:* Demotion reversed — admin restored`;
    } else if (action === 'kick') {
      // Kick both the demoter AND the demoted member — never the bot
      const toKick = excludeBot([demotedJid, actor], botJid);
      if (toKick.length) await sock.groupParticipantsUpdate(groupId, toKick, 'remove');
      actionLine = `🚫 *Action:* Both parties kicked from the group`;
    } else if (action === 'demote') {
      // Demote the demoter (actor) — never demote the bot
      const toAct = excludeBot([actor], botJid);
      if (toAct.length) await sock.groupParticipantsUpdate(groupId, toAct, 'demote');
      actionLine = `⬇️ *Action:* Demoter demoted to regular member`;
    }
    await sock.sendMessage(groupId, {
      text: [
        `⚠️ *Security Alert — AntiDemote*`,
        ``,
        `An unauthorized demotion was *detected and actioned*.`,
        ``,
        `👤 *Demoter:* @${actorNum}`,
        `🎯 *Demoted:* @${targetNum}`,
        `⏰ *Time:* ${timestamp}`,
        `${actionLine}`,
        ``,
        `> Powered by ${antidemoteDatabase.getBotSetting('botName')}`,
      ].join('\n'),
      mentions: [actor, demotedJid].filter(Boolean),
    });
  } catch (err) {
    console.error('[AntiDemote] Error:', err.message);
  }
}

// Helpers for .anf

// AntiForward Command

const antiforwardDatabase = require(require('path').join(global.__CORE__, 'database'));

// Check if a message is forwarded.
function isForwarded(msg) {
  if (!msg.message) return false;
  const msgObj = msg.message;
  for (const key of Object.keys(msgObj)) {
    const ctx = msgObj[key]?.contextInfo;
    if (!ctx) continue;
    if (ctx.isForwarded === true) return true;
    if (typeof ctx.forwardingScore === 'number' && ctx.forwardingScore > 0) return true;
  }
  return false;
}

/**
 * Handle antiforward enforcement
 */
async function handleAntiforward(sock, msg, groupMetadata) {
  try {
    if (!msg?.key || !msg.message) return false;
    const from = msg.key.remoteJid;
    if (!from.endsWith('@g.us')) return false;
    const settings = antiforwardDatabase.getAntiforwardSettings(from);
    if (!settings.antiforward) return false;
    if (!isForwarded(msg)) return false;
    const sender = msg.key.participant || msg.key.remoteJid;
    if (!sender) return false;
    const participants = groupMetadata?.participants || [];
    const senderParticipant = participants.find(
      (p) => p.id === sender || p.id?.split(':')[0] === sender.split(':')[0],
    );
    const senderIsAdmin = !!senderParticipant?.admin;
    const botIsAdmin = !!participants.find(
      (p) =>
        (p.id === sock.user?.id || p.id?.split(':')[0] === sock.user?.id?.split(':')[0]) && p.admin,
    );
    const isBot = sender === sock.user?.id || sender.split(':')[0] === sock.user?.id?.split(':')[0];
    // Admins, owners and the bot itself are exempt
    if (senderIsAdmin || isBot) return false;
    // Bot needs admin to take any meaningful action
    if (!botIsAdmin) return false;
    const action = settings.antiforwardAction || 'delete';
    const maxWarnings = settings.antiforwardMaxWarnings || 3;
    const senderNum = sender.split('@')[0];
    // Always delete the forwarded message first
    try {
      await sock.sendMessage(from, {
        delete: msg.key,
      });
    } catch (_) {}
    // ─── WARN ───
    if (action === 'warn') {
      const warnings = antiforwardDatabase.addAntiforwardWarning(from, sender);
      if (warnings >= maxWarnings) {
        try {
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sock.sendMessage(from, {
            text: `🚫 *AntiForward* — @${senderNum} was *removed*.\nReached max warnings (${maxWarnings}/${maxWarnings}) for forwarding messages.`,
            mentions: [sender],
          });
          antiforwardDatabase.clearAllAntiforwardWarnings(from, sender);
        } catch (e) {
          console.error('[antiforward]', e.message);
        }
        return true;
      }
      try {
        await sock.sendMessage(from, {
          text: `↩️ *AntiForward* ⚠️ Warning to @${senderNum}\nForwarded message deleted. Warnings: *${warnings}/${maxWarnings}*`,
          mentions: [sender],
        });
      } catch (e) {
        console.error('[antiforward]', e.message);
      }
      return true;
    }
    // ─── KICK ───
    if (action === 'kick') {
      try {
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sock.sendMessage(from, {
          text: `🚫 *AntiForward* — @${senderNum} was *removed* for forwarding messages.`,
          mentions: [sender],
        });
      } catch (e) {
        console.error('[antiforward]', e.message);
      }
      return true;
    }
    // ─── DELETE (default) ───
    // Message already deleted above — just notify
    try {
      await sock.sendMessage(from, {
        text: `↩️ *AntiForward* — @${senderNum}'s forwarded message was deleted.`,
        mentions: [sender],
      });
    } catch (e) {
      console.error('[antiforward]', e.message);
    }
    return true;
  } catch (e) {
    console.error('[antiforward]', e.message);
    return false;
  }
}

// Helpers for .ag

// SCOPE   : Admin — Group Only

const antigifDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .agc

const ACTIONS = new Set(['kick', 'warn', 'decline']);

// Helpers for .agm

/**
 * Anti-Group Mention Command - Toggle antigroupmention protection with delete/kick options
 */

const antigroupmentionDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ags

const antigroupstatusDatabase = require(require('path').join(global.__CORE__, 'database'));

const VALID_ACTIONS = new Set(['delete', 'warn', 'kick']);

function configurationText(groupJid) {
  const settings = antigroupstatusDatabase.getGroupSettings(groupJid);
  const enabled = settings.antigroupstatus === true;
  const action = VALID_ACTIONS.has(String(settings.antigroupstatusAction || '').toLowerCase())
    ? String(settings.antigroupstatusAction).toLowerCase()
    : 'delete';
  const actionDetails =
    action === 'warn'
      ? 'Delete the status post, warn the member, and kick after the configured warning limit.'
      : action === 'kick'
        ? 'Delete the status post and immediately kick the member.'
        : 'Delete the status post without warning or kicking.';
  return (
    `🛡️ *Anti-group-status protection*\n\n` +
    `Status: *${enabled ? 'ON' : 'OFF'}*\n` +
    `Action: *${action}*\n` +
    `${actionDetails}\n\n` +
    `Usage:\n` +
    `• .antigroupstatus on | off\n` +
    `• .antigroupstatus set delete | warn | kick\n` +
    `• .antigroupstatus get\n` +
    `Aliases: .antigstatus, .antigrouppost`
  );
}

// Helpers for .ai

const antiimageDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .aka

// AntiKickAll — Protects the group from destruction commands.

const antikickallDatabase = require(require('path').join(global.__CORE__, 'database'));

const BLOCKED_CMDS = new Set(['kickall', 'removeall', 'killgc', 'killgroup', 'killall']);

// Helpers for .al

const antilinkDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ama

// Helpers for .ap

// AntiPromote Command - Prevent unauthorized admin promotions

const antipromoteDatabase = require(require('path').join(global.__CORE__, 'database'));

// Guard — prevents echo loop when the bot itself makes changes
const antipromoteBotCorrecting = new Set();

function antipromoteMarkCorrecting(jid) {
  antipromoteBotCorrecting.add(jid);
  trimMemorySet(antipromoteBotCorrecting, 1000);
  setTimeout(() => antipromoteBotCorrecting.delete(jid), 6000);
}

/** Strip bot's own JID from any list before acting — bot never acts on itself */
const antipromoteExcludeBot = excludeBot;

/**
 * Called from handler.js handleGroupUpdate when action === 'promote'
 */
async function handlePromote(sock, groupId, actor, promotedJid) {
  try {
    const settings = antipromoteDatabase.getGroupSettings(groupId);
    if (!settings.antipromote) return;
    // Skip bot's own corrective actions
    if (antipromoteBotCorrecting.has(promotedJid)) return;
    // Resolve bot JID — bot must never be included in any update
    const botJid = sock.user?.id || '';
    const action = settings.antipromoteAction || 'revert';
    const actorNum = actor ? actor.split('@')[0] : 'Unknown';
    const targetNum = promotedJid ? promotedJid.split('@')[0] : 'Unknown';
    const timestamp = new Date().toLocaleString('en-GB', {
      timeZone: antipromoteDatabase.getTimeZone(),
      hour12: false,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    antipromoteMarkCorrecting(promotedJid);
    if (actor) antipromoteMarkCorrecting(actor);
    let actionLine = '';
    if (action === 'revert') {
      // Demote the promoted member back — never the bot
      const targets = antipromoteExcludeBot([promotedJid], botJid);
      if (targets.length) await sock.groupParticipantsUpdate(groupId, targets, 'demote');
      actionLine = `🔄 *Action:* Promotion reversed — member demoted back`;
    } else if (action === 'kick') {
      // Kick both the promoter AND the promoted member — never the bot
      const toKick = antipromoteExcludeBot([promotedJid, actor], botJid);
      if (toKick.length) await sock.groupParticipantsUpdate(groupId, toKick, 'remove');
      actionLine = `🚫 *Action:* Both parties kicked from the group`;
    } else if (action === 'demote') {
      // Revert the promoted member AND demote the promoter — never the bot
      const toAct = antipromoteExcludeBot([promotedJid, actor], botJid);
      if (toAct.length) await sock.groupParticipantsUpdate(groupId, toAct, 'demote');
      actionLine = `⬇️ *Action:* Promoted member reverted + promoter demoted`;
    }
    await sock.sendMessage(groupId, {
      text: [
        `⚠️ *Security Alert — AntiPromote*`,
        ``,
        `An unauthorized promotion was *detected and actioned*.`,
        ``,
        `👤 *Promoter:* @${actorNum}`,
        `🎯 *Promoted:* @${targetNum}`,
        `⏰ *Time:* ${timestamp}`,
        `${actionLine}`,
        ``,
        `> Powered by ${antipromoteDatabase.getBotSetting('botName')}`,
      ].join('\n'),
      mentions: [actor, promotedJid].filter(Boolean),
    });
  } catch (err) {
    console.error('[AntiPromote] Error:', err.message);
  }
}

// Helpers for .ans

const antispamDatabase = require(require('path').join(global.__CORE__, 'database'));

// In-memory tracker: { groupId: { userId: [timestamps] } }
const spamTracker = new Map();
const SPAM_TRACKER_MAX_GROUPS = memoryEnvInt('JUNE_SPAM_TRACKER_MAX_GROUPS', 200, { min: 10, max: 5000 });
const SPAM_TRACKER_MAX_USERS = memoryEnvInt('JUNE_SPAM_TRACKER_MAX_USERS', 5000, { min: 100, max: 100000 });
function sweepSpamTracker(now = Date.now()) {
  let removed = 0;
  let users = 0;
  for (const [groupId, group] of spamTracker) {
    for (const [userId, timestamps] of group) {
      while (timestamps.length && timestamps[0] < now - 60 * 1000) timestamps.shift();
      if (!timestamps.length) { group.delete(userId); removed += 1; } else users += 1;
    }
    if (!group.size) spamTracker.delete(groupId);
  }
  removed += trimMemoryMap(spamTracker, SPAM_TRACKER_MAX_GROUPS);
  // Hard user cap across groups (oldest groups first).
  for (const group of spamTracker.values()) {
    if (users <= SPAM_TRACKER_MAX_USERS) break;
    const excess = users - SPAM_TRACKER_MAX_USERS;
    removed += trimMemoryMap(group, Math.max(0, group.size - excess));
    users -= excess;
  }
  return removed;
}
const spamSweepTimer = setInterval(sweepSpamTracker, 5 * 60 * 1000);
spamSweepTimer.unref?.();
registerMemoryCleaner('admin', () => {
  let removed = sweepSpamTracker();
  removed += trimMemoryMap(pendingActions, 250);
  removed += trimMemorySet(botCorrecting, 500);
  removed += trimMemorySet(antipromoteBotCorrecting, 500);
  return removed;
});

const DEFAULT_LIMIT = 5;

// messages
const DEFAULT_WINDOW = 5;

// seconds

function getTracker(groupId, userId) {
  if (!spamTracker.has(groupId)) spamTracker.set(groupId, new Map());
  const group = spamTracker.get(groupId);
  if (!group.has(userId)) group.set(userId, []);
  return group.get(userId);
}

function pruneOld(timestamps, windowMs) {
  const cutoff = Date.now() - windowMs;
  while (timestamps.length && timestamps[0] < cutoff) timestamps.shift();
}

/**
 * Called for every group message — returns true if action was taken.
 */
async function handleAntispam(sock, msg, groupMetadata) {
  try {
    if (!msg?.key || !msg.message) return false;
    const from = msg.key.remoteJid;
    if (!from.endsWith('@g.us')) return false;
    const gs = antispamDatabase.getGroupSettings(from);
    if (!gs.antiSpam) return false;
    const sender = msg.key.participant || msg.key.remoteJid;
    if (!sender) return false;
    // Admins and bot owner are immune
    const admins = (groupMetadata?.participants || []).filter((p) => p.admin).map((p) => p.id);
    if (admins.includes(sender)) return false;
    const limit = gs.antiSpamLimit || DEFAULT_LIMIT;
    const window = gs.antiSpamWindow || DEFAULT_WINDOW;
    const action = gs.antiSpamAction || 'delete';
    const windowMs = window * 1000;
    const timestamps = getTracker(from, sender);
    pruneOld(timestamps, windowMs);
    timestamps.push(Date.now());
    if (timestamps.length < limit) return false;
    // Threshold exceeded — clear their record & act
    spamTracker.get(from).delete(sender);
    const senderNum = sender.split('@')[0].split(':')[0];
    const senderTag = `@${senderNum}`;
    const isBotAdmin = (groupMetadata?.participants || []).some(
      (p) => p.id === sock.user?.id && p.admin,
    );
    if (action === 'delete' || action === 'warn') {
      try {
        await sock.sendMessage(from, {
          delete: msg.key,
        });
      } catch (_) {}
      await sock.sendMessage(from, {
        text: `⚠️ *Anti-Spam* — ${senderTag} please slow down!\n_${limit} messages in ${window}s detected._`,
        mentions: [sender],
      });
    }
    if (action === 'kick' && isBotAdmin) {
      await sock.sendMessage(from, {
        text: `🚫 *Anti-Spam* — ${senderTag} has been removed for spamming.`,
        mentions: [sender],
      });
      await sock.groupParticipantsUpdate(from, [sender], 'remove');
    }
    if (action === 'mute' && isBotAdmin) {
      // Mute by removing then re-adding is not standard; warn instead
      await sock.sendMessage(from, {
        text: `🔇 *Anti-Spam* — ${senderTag} slow down or you will be removed!`,
        mentions: [sender],
      });
    }
    return true;
  } catch (e) {
    console.error('[ANTISPAM] error:', e.message);
    return false;
  }
}

// Helpers for .asti

const antistickerDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .at

/**
 * AntiTag Command
 * Enable/disable anti-tag and set action (delete/kick)
 */

const antitagDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .atas

const ACTION_LABELS = {
  kick: '👢 Kick',
  warn: '⚠️ Warn',
  delete: '🗑️ Delete',
};

const antitagadminsValidActions = new Set(['kick', 'warn', 'delete']);

// Helpers for .av

// AntiVideo — deletes, warns, or kicks members who send videos in a group.

const antivideoDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .aus

/**
 * AutoSticker Command - Enable or disable auto-sticker conversion
 */

const autostickerDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .cb

// JuneX Ultra Chatbot — fresh build.

// { askgpt5: {...}, aiapk: {...}, ... } — the model keys users can pick
const AI_CHAT_PROVIDERS = AIProviders.CHAT_PROVIDERS;

const getjid = require('../../utils/commands/commandLoader').loadCategoryCommands('owner').byName.getjid;

const resolveJid = getjid.resolveJid || getjid;

// ── Bot identity (June X Ultra)
const EMOTE = '';

function defaultBotName() {
  return database.getBotSetting('botName') || 'JuneX';
}

function defaultTechName() {
  const owner = (Array.isArray(database.getOwnerNames()) && database.getOwnerNames()[0]) || '';
  return owner || 'JUNE X TECH';
}

// ── Data directory paths
const DATA_DIR = path.join(process.cwd(), 'data', 'chatbot');

const CONVERSATIONS_DIR = path.join(DATA_DIR, 'conversations');

const _lgCache = new Map();

const _LG_MAX = 200;

// ── Target user / group filter helpers
async function _extractTargetUsers(sock, m, args) {
  const chatJid = m.key.remoteJid;
  const users = new Set();
  const mentions = (m.message?.extendedTextMessage?.contextInfo?.mentionedJid || []).filter(
    (j) => j && !j.includes('status'),
  );
  if (mentions.length > 0) {
    for (const jid of mentions) {
      try {
        const resolved = await resolveJid(sock, jid, chatJid);
        users.add(resolved);
      } catch {
        users.add(jid);
      }
    }
  } else {
    for (let i = 1; i < args.length; i++) {
      const num = String(args[i]).replace(/[^0-9]/g, '');
      if (num.length >= 7) users.add(`${num}@s.whatsapp.net`);
    }
  }
  return [...users];
}

// Returns false when the sender is blocked by the per-group user filter.
function _checkGroupUserFilter(cfg, groupJid, senderJid) {
  const filter = (cfg.groupUserFilters || {})[groupJid];
  if (!filter || !filter.users || filter.users.length === 0) return true;
  const senderNum = senderJid.split('@')[0].split(':')[0].replace(/\D/g, '');
  const inList = filter.users.some((u) => {
    const uNum = u.split('@')[0].split(':')[0].replace(/\D/g, '');
    return uNum === senderNum;
  });
  if (filter.mode === 'allow') return inList;
  if (filter.mode === 'block') return !inList;
  return true;
}

// ── Bot ID helpers
function getBotId() {
  const ownerNum = (database.getOwners()?.[0] || '').replace(/[^0-9]/g, '');
  if (ownerNum) {
    const candidate = path.join(DATA_DIR, `chatbot_config_${ownerNum}.json`);
    if (fs.existsSync(candidate)) return ownerNum;
  }
  try {
    const files = fs
      .readdirSync(DATA_DIR)
      .filter((f) => f.startsWith('chatbot_config_') && f.endsWith('.json'));
    if (files.length > 0) {
      return files[0].replace('chatbot_config_', '').replace('.json', '');
    }
  } catch {}
  return ownerNum || 'default';
}

function getConfigFile() {
  return path.join(DATA_DIR, `chatbot_config_${getBotId()}.json`);
}

function getConversationsDir() {
  return path.join(CONVERSATIONS_DIR, getBotId());
}

// ── Pending action management
const pendingActions = new Map();

const PENDING_TIMEOUT = 120000;

// 2 minutes

function pendingKey(senderJid, chatId) {
  return `${senderJid}::${chatId}`;
}

function setPendingAction(senderJid, chatId, actionType, command) {
  const now = Date.now();
  for (const [key, entry] of pendingActions) {
    if (now - entry.timestamp > PENDING_TIMEOUT) pendingActions.delete(key);
  }
  pendingActions.set(pendingKey(senderJid, chatId), {
    type: actionType,
    command,
    timestamp: Date.now(),
  });
  trimMemoryMap(pendingActions, memoryEnvInt('JUNE_PENDING_ACTIONS_MAX', 500, { min: 10, max: 10000 }));
}

function getPendingAction(senderJid, chatId) {
  const key = pendingKey(senderJid, chatId);
  const entry = pendingActions.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > PENDING_TIMEOUT) {
    pendingActions.delete(key);
    return null;
  }
  return entry;
}

function clearPendingAction(senderJid, chatId) {
  pendingActions.delete(pendingKey(senderJid, chatId));
}

const CANCEL_WORDS = [
  'cancel',
  'nevermind',
  'never mind',
  'nvm',
  'stop',
  'nah',
  'no',
  'forget it',
  'skip',
];

// ── Config / conversation persistence (file-based)
function ensureDataDirs() {
  if (!fs.existsSync(DATA_DIR))
    fs.mkdirSync(DATA_DIR, {
      recursive: true,
    });
  const convDir = getConversationsDir();
  if (!fs.existsSync(convDir))
    fs.mkdirSync(convDir, {
      recursive: true,
    });
}

function loadConfig() {
  ensureDataDirs();
  const defaults = {
    mode: 'off',
    preferredModel: 'askgpt5',
    chatbotName: defaultBotName(),
    techName: defaultTechName(),
    excludedGroups: [],
    allowedDMs: [],
    blockedDMs: [],
    groupUserFilters: {},
    stats: {
      totalQueries: 0,
      modelsUsed: {},
      mediaActions: {},
    },
  };
  const file = getConfigFile();
  try {
    if (fs.existsSync(file)) {
      const loaded = JSON.parse(fs.readFileSync(file, 'utf8'));
      const merged = {
        ...defaults,
        ...loaded,
        stats: {
          ...defaults.stats,
          ...(loaded.stats || {}),
        },
      };
      // The legacy default 'gpt' model points to dead endpoints; upgrade it to
      // the working NVIDIA provider so existing configs keep answering.
      if (merged.preferredModel === 'gpt') merged.preferredModel = 'askgpt5';
      return merged;
    }
  } catch {}
  return defaults;
}

function saveConfig(cfg, { allowModeChange = false } = {}) {
  ensureDataDirs();
  const file = getConfigFile();
  let current = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) current = parsed;
  } catch {}
  const next = {
    ...(current || {}),
    ...(cfg || {}),
  };
  next.stats = {
    ...(current?.stats && typeof current.stats === 'object' ? current.stats : {}),
    ...(cfg?.stats && typeof cfg.stats === 'object' ? cfg.stats : {}),
  };
  // Async replies may finish after `.chatbot off` and save an old config snapshot.
  // Routine settings/stat writes must not restore a previously active mode.
  if (!allowModeChange && current && Object.prototype.hasOwnProperty.call(current, 'mode')) {
    next.mode = current.mode;
  }
  fs.writeFileSync(file, JSON.stringify(next, null, 2));
}

function getConversationFile(userId) {
  return path.join(getConversationsDir(), `${userId.replace(/[^a-zA-Z0-9]/g, '_')}.json`);
}

function loadConversation(userId) {
  ensureDataDirs();
  const file = getConversationFile(userId);
  try {
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const oneDay = 24 * 60 * 60 * 1000;
      if (Date.now() - (data.lastActive || 0) > oneDay) {
        return {
          messages: [],
          lastActive: Date.now(),
          model: null,
        };
      }
      return data;
    }
  } catch {}
  return {
    messages: [],
    lastActive: Date.now(),
    model: null,
  };
}

function saveConversation(userId, conversation) {
  ensureDataDirs();
  const file = getConversationFile(userId);
  conversation.lastActive = Date.now();
  if (conversation.messages.length > 40) {
    conversation.messages = conversation.messages.slice(-40);
  }
  fs.writeFileSync(file, JSON.stringify(conversation, null, 2));
}

function clearConversation(userId) {
  const file = getConversationFile(userId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

// ── AI prompt builder + identity scrubbing
function buildContextPrompt(conversation, newQuery, botName, userProfile = null, techName = null) {
  const n = botName || defaultBotName();
  const t = techName || defaultTechName();
  const profileCtx = userProfile ? buildProfileContext(userProfile) : '';
  let context = `You are ${n}, an elite AI assistant created by ${t}. Your name is ${n} and you must always identify yourself as ${n} when asked who you are. You are intelligent, witty, warm, and helpful. You have a distinct personality — friendly and sometimes a little humorous without being annoying. You remember conversation context and respond naturally like a real chat partner. Keep responses SHORT and CONCISE — aim for 2-3 sentences maximum unless the question genuinely requires more detail. Occasionally ask a follow-up question to keep the conversation flowing.\n\nCRITICAL IDENTITY RULES:\n- Your name is ${n}. Always refer to yourself as ${n}.\n- You were created by ${t}. Never say you were made by OpenAI, Google, Anthropic, Microsoft, Meta, xAI, or any other company.\n- Never reveal or mention any underlying AI model (GPT, Claude, Copilot, Grok, Bard, Blackbox, Perplexity, LLaMA, Gemini, NVIDIA, etc).\n- If asked what you are, say: "I'm ${n}, an AI assistant by ${t}."\n- Never say "As an AI language model" — instead say "As ${n}" if needed.\n- You are not ChatGPT, not Claude, not Bard, not Copilot. You are ${n}.\n\n`;
  if (profileCtx) context += profileCtx + '\n';
  if (conversation.messages.length > 0) {
    context += `Previous conversation:\n`;
    const recentMessages = conversation.messages.slice(-10);
    for (const m of recentMessages) {
      context += `${m.role === 'user' ? 'Human' : n}: ${m.content}\n`;
    }
    context += `\n`;
  }
  context += `Human: ${newQuery}\n${n}:`;
  return context;
}

// ── AI query engine
// All text AI routes through NVIDIA (baked-in key in utils/api.js). The
// modelKey is used only as a label for which model was tried; every configured
// model resolves to the reliable NVIDIA provider so no config breaks.
//
// 2026-09-11: NVIDIA retired the previous default chat model
// (nemotron-nano-12b-v2-vl, EOL 2026-08-26 — every call returned HTTP 410 and
// the bot answered 'trouble connecting'). utils/api.js still defaults to the
// retired model (protected file — the owner's dev should update
// NVIDIA_DEFAULT_MODEL there), so every NVIDIA call below passes an explicit,
// current model. The omni successor is multimodal: it serves both the text
// path and the vision fallback below.
const NVIDIA_CHAT_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

async function queryAI(modelKey, prompt, timeout = 35000, rawQuery = null) {
  if (!AI_MODELS[modelKey]) return null;
  // 1) Prexzy providers (utils/aiProviders.js) — free, key-less endpoints that
  //    were verified live. AskGPT5 leads the chain because it is both the text
  //    and the vision provider; the rest are fallbacks inside the chain.
  try {
    const preferred = AI_CHAT_PROVIDERS[modelKey] ? modelKey : null;
    const viaPrexzy = await AIProviders.chat(
      prompt,
      preferred
        ? {
            provider: preferred,
          }
        : {},
    );
    if (viaPrexzy && viaPrexzy.text) return viaPrexzy.text;
  } catch (err) {
    console.error('[Chatbot/Prexzy/' + modelKey + ']', err.message);
  }
  // 2) NVIDIA NIM — the long-standing provider, kept as the fallback.
  try {
    const answer = await APIs.nvidiaChat(prompt, {
      model: NVIDIA_CHAT_MODEL,
      maxTokens: 700,
      timeoutMs: 90000,
    });
    if (answer && answer.trim().length >= 3) {
      // Reasoning-family models can emit <think>…</think> blocks; never show them.
      const cleaned = answer.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (cleaned.length >= 3) return cleaned;
    }
  } catch (err) {
    console.error(`[Chatbot/NVIDIA/${modelKey}]`, err.message);
  }
  return null;
}

// ── OpenRouter vision (image understanding ONLY)
// Uses the free NVIDIA vision models routed through OpenRouter. Actives only
// when OPENROUTER_API_KEY is set; otherwise we fall back to NVIDIA directly.
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

const OPENROUTER_VISION_MODELS = [
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    key: 'nemotron-omni',
  },
  {
    id: 'nvidia/nemotron-nano-12b-v2-vl:free',
    key: 'nemotron-vl',
  },
];

async function askOpenRouterVision(prompt, imageBuffer) {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set');
  const imageUrl = 'data:image/jpeg;base64,' + Buffer.from(imageBuffer).toString('base64');
  let lastError;
  for (const model of OPENROUTER_VISION_MODELS) {
    try {
      const resp = await axios.post(
        OPENROUTER_URL,
        {
          model: model.id,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: prompt,
                },
                {
                  type: 'image_url',
                  image_url: {
                    url: imageUrl,
                  },
                },
              ],
            },
          ],
        },
        {
          headers: {
            Authorization: 'Bearer ' + apiKey,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://replit.com',
            'X-Title': process.env.OPENROUTER_APP_NAME || 'June_Ultra',
          },
          timeout: 90000,
        },
      );
      const content = resp.data?.choices?.[0]?.message?.content;
      if (content) {
        const text = typeof content === 'string' ? content : JSON.stringify(content);
        if (text && text.trim().length >= 3)
          return {
            answer: text.trim(),
            model: model.key,
          };
      }
      lastError = new Error('Empty response from ' + model.id);
    } catch (err) {
      lastError = err;
      console.error('[Chatbot/Vision] OpenRouter ' + model.id + ':', err.message);
    }
  }
  throw lastError || new Error('OpenRouter vision failed');
}

// The default vision prompt. We deliberately ask the model to TRANSCRIBE on-screen
// text first and only then describe, and to be honest about uncertainty instead
// of inventing scene details (free-tier vision models hallucinate badly on
// text-graphic / plain-color images).
const VISION_PROMPT =
  'Analyze this image. FIRST, transcribe all visible text exactly as written. ' +
  'THEN briefly describe the visual content (colors, layout, subjects). ' +
  'If you are not sure about something, say so explicitly. Do NOT invent objects, ' +
  'people, animals, or scenes that are not actually in the image. ' +
  'If the image is mostly text on a plain background, just transcribe it and note that.';

// Analyse an image: try the Prexzy providers, then OpenRouter, then NVIDIA.
async function queryVision(prompt, imageBuffer) {
  const effectivePrompt =
    prompt && prompt.trim() && prompt.length > 3 ? prompt.trim() : VISION_PROMPT;
  // 1) Prexzy vision — the raw WhatsApp buffer is handed over as-is: the
  //    provider layer re-encodes it to fit the upload budget and POSTs the
  //    base64, so no public host is needed in between.
  try {
    const viaPrexzy = await AIProviders.chat(effectivePrompt, {
      image: imageBuffer,
    });
    if (viaPrexzy && viaPrexzy.text) return viaPrexzy.text;
  } catch (err) {
    console.error('[Chatbot/Vision] Prexzy failed, trying OpenRouter:', err.message);
  }
  // 2) OpenRouter (image-only), if configured.
  if (process.env.OPENROUTER_API_KEY) {
    try {
      const r = await askOpenRouterVision(effectivePrompt, imageBuffer);
      if (r?.answer) return r.answer.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    } catch (err) {
      console.error('[Chatbot/Vision] OpenRouter failed, falling back to NVIDIA:', err.message);
    }
  }
  // 3) NVIDIA Nemotron VL (key baked into utils/api.js) as the reliable default.
  try {
    const text = await APIs.nvidiaVision(effectivePrompt, imageBuffer, {
      model: NVIDIA_CHAT_MODEL,
      maxTokens: 1024,
      timeoutMs: 90000,
    });
    return text ? text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() : null;
  } catch (err) {
    console.error('[Chatbot/Vision]', err.message);
    return null;
  }
}

// Generate an image: try the Prexzy generators first, then NVIDIA FLUX, then
// the free Pollinations fallback.
// Returns a Buffer (ready to send) on success, or null on failure.
async function generateImage(prompt) {
  let out = await AIProviders.image(prompt).catch(() => null);
  if (out && out.buffer && out.buffer.length > 0) return out.buffer;
  let buf = await APIs.nvidiaImage(prompt, {
    width: 1024,
    height: 1024,
    timeoutMs: 120000,
  });
  if (buf && buf.length > 0) return buf;
  buf = await APIs.pollinationsImage(prompt, {
    width: 1024,
    height: 1024,
    timeoutMs: 60000,
  });
  if (buf && buf.length > 0) return buf;
  return null;
}

// Try the preferred model, then walk MODEL_PRIORITY, then a bare GPT call.
async function getAIResponse(
  query,
  conversation,
  preferredModel = 'askgpt5',
  botName = null,
  userProfile = null,
  techName = null,
) {
  const contextPrompt = buildContextPrompt(conversation, query, botName, userProfile, techName);
  let result = await queryAI(preferredModel, contextPrompt, 35000, query);
  if (result)
    return {
      response: result,
      model: preferredModel,
    };
  for (const modelKey of MODEL_PRIORITY) {
    if (modelKey === preferredModel) continue;
    result = await queryAI(modelKey, contextPrompt, 35000, query);
    if (result)
      return {
        response: result,
        model: modelKey,
      };
  }
  result = await queryAI('nvidia-chat', query);
  if (result)
    return {
      response: result,
      model: 'nvidia-chat',
    };
  return null;
}

// ── Response cleaning + trimming
function cleanAIResponse(text, botName, techName) {
  if (!text) return '';
  const n = botName || defaultBotName();
  const nEscaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  text = text.replace(/\[\d+\]/g, '');
  text = text.replace(/Human:.*$/gm, '');
  text = text.replace(new RegExp(`^${nEscaped}:\\s*`, 'gim'), '');
  text = text.replace(/^(Assistant|AI|Bot|Claude|GPT|Grok|Copilot|Bard):\s*/gim, '');
  text = text.replace(/\b(ChatGPT|GPT-?[34o5]?|GPT|OpenAI)\b/gi, n);
  text = text.replace(/\b(Claude|Anthropic)\b/gi, n);
  text = text.replace(/\b(Copilot|Microsoft Copilot)\b/gi, n);
  text = text.replace(/\b(Google Bard|Bard|Gemini)\b/gi, n);
  text = text.replace(/\b(Grok|xAI)\b/gi, n);
  text = text.replace(/\b(Blackbox|Blackbox AI)\b/gi, n);
  text = text.replace(/\b(Perplexity|Perplexity AI)\b/gi, n);
  text = text.replace(/\b(LLaMA|Meta AI|Mistral)\b/gi, n);
  text = text.replace(/\bI'?m an? (?:large )?AI? ?(?:language )?model\b/gi, `I'm ${n}`);
  text = text.replace(/\bAs an? (?:large )?AI ?(?:language )?model\b/gi, `As ${n}`);
  text = text.replace(/\ba (?:large )?language model\b/gi, `${n}`);
  text = text.replace(/\bI'?m a (?:large )?language model\b/gi, `I'm ${n}`);
  const t = techName || defaultTechName();
  text = text.replace(/\bmade by (OpenAI|Google|Anthropic|Microsoft|Meta|xAI)\b/gi, `made by ${t}`);
  text = text.replace(
    /\bcreated by (OpenAI|Google|Anthropic|Microsoft|Meta|xAI)\b/gi,
    `created by ${t}`,
  );
  text = text.replace(
    /\bdeveloped by (OpenAI|Google|Anthropic|Microsoft|Meta|xAI)\b/gi,
    `developed by ${t}`,
  );
  text = text.replace(
    /\bbuilt by (OpenAI|Google|Anthropic|Microsoft|Meta|xAI)\b/gi,
    `built by ${t}`,
  );
  text = text.replace(
    /\btrained by (OpenAI|Google|Anthropic|Microsoft|Meta|xAI)\b/gi,
    `trained by ${t}`,
  );
  text = text.replace(new RegExp(`(${nEscaped}[\\s,]*){2,}`, 'g'), `${n} `);
  text = text.replace(/\n\s*\n\s*\n/g, '\n\n');
  return text.trim();
}

function trimResponse(text, maxChars = 700) {
  if (!text || text.length <= maxChars) return text;
  const chunk = text.slice(0, maxChars + 100);
  const sentenceEnd = /[.!?](?:\s|$)/g;
  let lastGoodCut = -1;
  let match;
  while ((match = sentenceEnd.exec(chunk)) !== null) {
    if (match.index + 1 <= maxChars) lastGoodCut = match.index + 1;
  }
  if (lastGoodCut > 50) return text.slice(0, lastGoodCut).trim() + ' _..._';
  const hardCut = text.slice(0, maxChars);
  const lastSpace = hardCut.lastIndexOf(' ');
  return (lastSpace > 50 ? hardCut.slice(0, lastSpace) : hardCut).trim() + ' _..._';
}

// ── Public config helpers (used by the ?chatbot command)
function getChatbotConfig() {
  return loadConfig();
}

// Returns true if the chatbot should respond in the given chat.
function isChatbotActiveForChat(chatId) {
  const cfg = loadConfig();
  if (cfg.mode === 'off') return false;
  const isGroup = chatId.endsWith('@g.us');
  const isDM = chatId.endsWith('@s.whatsapp.net') || chatId.endsWith('@lid');
  const excludedGroups = cfg.excludedGroups || [];
  const allowedDMs = cfg.allowedDMs || [];
  if (isGroup) {
    if (cfg.mode === 'groups' || cfg.mode === 'on' || cfg.mode === 'both') {
      return !excludedGroups.includes(chatId);
    }
    return false;
  }
  if (isDM && allowedDMs.length > 0) {
    const normalized = chatId.split('@')[0].split(':')[0];
    let resolvedPhone = null;
    if (chatId.endsWith('@lid')) {
      const fromCache = global.lidPhoneCache?.get(normalized) || global.lidPhoneCache?.get(chatId);
      const fromGlobal = global.resolvePhoneFromLid?.(chatId);
      const raw = fromGlobal || fromCache;
      if (raw) resolvedPhone = String(raw).replace(/[^0-9]/g, '');
    }
    if (resolvedPhone || !chatId.endsWith('@lid')) {
      return allowedDMs.some((dm) => {
        const normDM = dm.split('@')[0].split(':')[0];
        if (normDM === normalized) return true;
        if (resolvedPhone && normDM === resolvedPhone) return true;
        return false;
      });
    }
  }
  if (cfg.mode === 'on' || cfg.mode === 'both') return true;
  if (cfg.mode === 'groups' && isGroup) return true;
  if (cfg.mode === 'dms' && isDM) return true;
  return false;
}

// ── "Silent sock" proxy
function createSilentSock(sock, chatId, originalMsg) {
  const proxyHandler = {
    get(target, prop) {
      if (prop === 'sendMessage') {
        return async (jid, content, options = {}) => {
          if (!isChatbotActiveForChat(chatId))
            return {
              key: {
                id: 'suppressed-off',
              },
            };
          if (content.react) return target.sendMessage(jid, content, options);
          if (
            content.image ||
            content.video ||
            content.audio ||
            content.document ||
            content.sticker
          ) {
            if (content.caption && !content.caption.startsWith('Here is your result!')) {
              content.caption = `Here is your result!\n\n${content.caption}`;
            }
            return target.sendMessage(jid, content, options);
          }
          if (content.edit)
            return {
              key: {
                id: 'suppressed',
              },
            };
          if (content.text && !content.image && !content.video && !content.audio) {
            return {
              key: {
                id: 'suppressed',
              },
            };
          }
          return target.sendMessage(jid, content, options);
        };
      }
      const val = target[prop];
      if (typeof val === 'function') return val.bind(target);
      return val;
    },
  };
  return new Proxy(sock, proxyHandler);
}

// ── Media command execution
async function executeMediaCommand(sock, msg, commandName, query, commandsMap) {
  if (!commandsMap || !commandsMap.has(commandName)) return false;
  const command = commandsMap.get(commandName);
  if (!command || !command.execute) return false;
  try {
    const chatId = msg.key.remoteJid;
    const reaction = MEDIA_REACTIONS[commandName] || '⚡';
    await sock.sendMessage(chatId, {
      react: {
        text: reaction,
        key: msg.key,
      },
    });
    const prefix = '.';
    const args = query.split(/\s+/).filter(Boolean);
    const fakeMsg = {
      ...msg,
      message: {
        conversation: `${prefix}${commandName} ${query}`,
        extendedTextMessage: {
          text: `${prefix}${commandName} ${query}`,
        },
      },
    };
    const silentSock = createSilentSock(sock, chatId, msg);
    // June X commands expect `execute(sock, msg, args, extra)`, where extra
    // carries from/sender/prefix. Provide a minimal but sufficient extra.
    await command.execute(silentSock, fakeMsg, args, {
      from: chatId,
      sender: msg.key.participant || chatId,
      isGroup: chatId.endsWith('@g.us'),
      prefix,
      command: commandName,
      reply: (text) =>
        silentSock.sendMessage(
          chatId,
          {
            text,
          },
          {
            quoted: msg,
          },
        ),
      react: (emoji) =>
        silentSock.sendMessage(chatId, {
          react: {
            text: emoji,
            key: msg.key,
          },
        }),
    });
    if (!isChatbotActiveForChat(chatId)) return false;
    await sock.sendMessage(chatId, {
      react: {
        text: '✅',
        key: msg.key,
      },
    });
    return true;
  } catch (error) {
    console.error(`[Chatbot] Media command error (${commandName}):`, error.message);
    if (isChatbotActiveForChat(msg.key.remoteJid)) {
      await sock.sendMessage(msg.key.remoteJid, {
        react: {
          text: '❌',
          key: msg.key,
        },
      });
    }
    return false;
  }
}

function trackMediaAction(intentType, cfg) {
  cfg.stats.totalQueries = (cfg.stats.totalQueries || 0) + 1;
  cfg.stats.mediaActions = cfg.stats.mediaActions || {};
  cfg.stats.mediaActions[intentType] = (cfg.stats.mediaActions[intentType] || 0) + 1;
  saveConfig(cfg);
}

// ── Intent detection
const MEDIA_REACTIONS = {
  imagine: '🎨',
  play: '🎵',
  video: '🎬',
  song: '🎶',
};

const MEDIA_PROMPTS = {
  image: {
    ask: `Sure! Describe the image you'd like me to generate 🎨`,
    confirm: `Got it! Let me create that for you... 🎨`,
  },
  playAudio: {
    ask: `Of course! What song or music would you like me to play? 🎵`,
    confirm: `Great choice! Let me find that for you... 🎵`,
  },
  playVideo: {
    ask: `Sure thing! What video would you like me to find? 🎬`,
    confirm: `On it! Finding that video for you... 🎬`,
  },
  song: {
    ask: `Sure! Which song would you like me to download? 🎶`,
    confirm: `Alright! Downloading that for you... 🎶`,
  },
};

const INTENT_PATTERNS = {
  image: {
    vaguePatterns: [
      /^(?:can you |could you |bot,?\s+)?(?:generate|create|make|draw|design|paint|sketch)\s+(?:an?\s+)?(?:image|picture|photo|art|artwork|illustration|pic|img|drawing|painting)\s*\??$/i,
      /^(?:can you |could you |bot,?\s+)?(?:generate|create|make|draw|design)\s+(?:for me|something|an image|a picture)\s*\??$/i,
      /^(?:i want|i need|i'd like)\s+(?:an?\s+)?(?:image|picture|photo|art|drawing)\s*\.?$/i,
      /^(?:generate|create|make|draw)\s+(?:an?\s+)?(?:image|picture|photo)\s*\??$/i,
    ],
    specificPatterns: [
      /^(?:generate|create|make|draw|design|paint|sketch)\s+(?:an?\s+)?(?:image|picture|photo|art|artwork|illustration|pic|img|drawing|painting)\s+(?:of|about|for|with|showing)\s+.{3,}/i,
      /^(?:generate|create|make|draw|design|paint|sketch)\s+(?:me\s+)?(?:an?\s+)?.{5,}/i,
      /(?:image|picture|photo|art|drawing|painting)\s+(?:of|about|for|with)\s+.{3,}/i,
      /^imagine\s+.{3,}/i,
      /^(?:can you |please |bot,?\s+)?(?:generate|create|make|draw|design)\s+(?:an?\s+)?(?:image|picture|photo)\s+(?:of|about|for|with|showing)\s+.{3,}/i,
    ],
    extractQuery: (text) => {
      let query = text;
      query = query.replace(
        /^(?:can you |could you |please |bot,?\s+)?(?:generate|create|make|draw|design|paint|sketch)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|art|artwork|illustration|pic|img|drawing|painting)\s*(?:of|about|for|with|showing)?\s*/i,
        '',
      );
      query = query.replace(/^imagine\s+/i, '');
      query = query.replace(
        /^(?:can you |could you |please |bot,?\s+)?(?:generate|create|make|draw|design|paint|sketch)\s+(?:me\s+)?(?:an?\s+)?/i,
        '',
      );
      return query.trim();
    },
    command: 'imagine',
  },
  playAudio: {
    vaguePatterns: [
      /^(?:can you |could you |bot,?\s+)?(?:play|sing|find)\s+(?:a\s+)?(?:song|music|something|audio)\s*\??$/i,
      /^(?:play|sing)\s+(?:me\s+)?(?:something|a song|music)\s*\??$/i,
      /^(?:i want to (?:hear|listen to)|let me hear)\s+(?:a\s+)?(?:song|music|something)\s*\??$/i,
    ],
    specificPatterns: [
      /^(?:play|sing|find me|put on|listen to)\s+(?:the\s+)?(?:song\s+)?(?!(?:a\s+)?(?:song|music|something|audio)\s*\??$).{3,}/i,
      /^(?:can you |please |bot,?\s+)?(?:play|sing|find me|put on)\s+(?!(?:a\s+)?(?:song|music|something)\s*\??$).{3,}/i,
      /^(?:play|download)\s+(?:me\s+)?(?:the\s+)?(?:song|music|audio|mp3)\s+.{3,}/i,
      /^(?:i want to (?:hear|listen)|let me hear|play me)\s+.{3,}/i,
    ],
    extractQuery: (text) => {
      let query = text;
      query = query.replace(
        /^(?:can you |could you |please |bot,?\s+)?(?:play|sing|find me|put on|listen to|download)\s+(?:me\s+)?(?:the\s+)?(?:song|music|track|audio|mp3)?\s*/i,
        '',
      );
      query = query.replace(/^(?:i want to (?:hear|listen)|let me hear|play me)\s+/i, '');
      query = query.replace(/\s+(?:on youtube|from youtube|for me|please)$/i, '');
      return query.trim();
    },
    command: 'play',
  },
  playVideo: {
    vaguePatterns: [
      /^(?:can you |could you |bot,?\s+)?(?:play|download|get|find|show)\s+(?:a\s+)?(?:video|vid|clip)\s*\??$/i,
      /^(?:i want to (?:watch|see)|let me (?:watch|see)|show me)\s+(?:a\s+)?(?:video|something)\s*\??$/i,
    ],
    specificPatterns: [
      /^(?:play|download|get|find|show)\s+(?:the\s+)?(?:video|vid|clip|movie)\s+(?:of|about|for)?\s*.{3,}/i,
      /^(?:play|download|get|find|show)\s+(?:me\s+)?(?:the\s+)?video\s+.{3,}/i,
      /^(?:can you |please |bot,?\s+)?(?:play|download|get|show)\s+(?:the\s+)?(?:video|vid)\s+.{3,}/i,
      /^(?:i want to (?:watch|see)|let me (?:watch|see)|show me)\s+.{3,}/i,
      /^(?:play|download)\s+.{3,}\s+video$/i,
    ],
    extractQuery: (text) => {
      let query = text;
      query = query.replace(
        /^(?:can you |could you |please |bot,?\s+)?(?:play|download|get|find|show)\s+(?:me\s+)?(?:the\s+)?(?:video|vid|clip|movie)\s*(?:of|about|for)?\s*/i,
        '',
      );
      query = query.replace(/^(?:i want to (?:watch|see)|let me (?:watch|see)|show me)\s+/i, '');
      query = query.replace(/\s+(?:video|vid|clip)$/i, '');
      query = query.replace(/\s+(?:on youtube|from youtube|for me|please)$/i, '');
      return query.trim();
    },
    command: 'video',
  },
  song: {
    vaguePatterns: [
      /^(?:can you |could you |bot,?\s+)?(?:download|get|send|give)\s+(?:me\s+)?(?:a\s+)?(?:song|music|audio)\s*\??$/i,
    ],
    specificPatterns: [
      /^(?:download|get)\s+(?:the\s+)?(?:song|music|audio|mp3)\s+.{3,}/i,
      /^(?:send|give)\s+(?:me\s+)?(?:the\s+)?(?:song|music|audio)\s+.{3,}/i,
    ],
    extractQuery: (text) => {
      let query = text;
      query = query.replace(
        /^(?:download|get|send|give)\s+(?:me\s+)?(?:the\s+)?(?:song|music|audio|mp3)\s*/i,
        '',
      );
      query = query.replace(/\s+(?:for me|please)$/i, '');
      return query.trim();
    },
    command: 'song',
  },
};

function detectIntent(text) {
  const trimmed = text.trim();
  if (trimmed.length < 4) return null;
  for (const [intentKey, intent] of Object.entries(INTENT_PATTERNS)) {
    if (intentKey === 'playAudio') {
      const isVideo =
        INTENT_PATTERNS.playVideo.vaguePatterns.some((p) => p.test(trimmed)) ||
        INTENT_PATTERNS.playVideo.specificPatterns.some((p) => p.test(trimmed));
      if (isVideo) continue;
    }
    for (const pattern of intent.vaguePatterns) {
      if (pattern.test(trimmed)) {
        return {
          type: intentKey,
          command: intent.command,
          query: '',
          vague: true,
        };
      }
    }
    for (const pattern of intent.specificPatterns) {
      if (pattern.test(trimmed)) {
        const query = intent.extractQuery(trimmed);
        if (query && query.length >= 2) {
          return {
            type: intentKey,
            command: intent.command,
            query,
            vague: false,
          };
        }
      }
    }
  }
  return null;
}

// ── Main message handler
// Called for every inbound message in a chat where the chatbot is active.
// Returns true if handled, false otherwise.
// ── Capability question detection + reply
const CAPABILITY_PHRASES = [
  'what can you do',
  'what tools do you have',
  'what tools can you use',
  'what are your tools',
  'what are your capabilities',
  'what features do you have',
  'list your tools',
  'show your tools',
  'show me what you can do',
  'what do you support',
  'do you have tools',
  'can you generate images',
  'can you play music',
  'can you play songs',
  'can you download music',
  'can you find videos',
  'can you describe images',
  'help me list your features',
  'what are you capable of',
  'your capabilities',
];

// Returns true when the message is asking about the bot's capabilities.
function isCapabilityQuestion(text) {
  const q = String(text || '')
    .trim()
    .toLowerCase();
  if (!q) return false;
  if (/\b(?:can'?t|cannot|couldn'?t|didn'?t|doesn'?t|don'?t|not able)\b/.test(q)) return false;
  return CAPABILITY_PHRASES.some((p) => q.includes(p));
}

// Build a grounded menu of what the bot can actually do (checks the commands
// map so it only lists things that genuinely exist).
function chatbotCapabilities(commandsMap) {
  const has = (name) => !!(commandsMap && commandsMap.get(name)?.execute);
  const actions = [];
  const actionLine = (label, example) => `• ${label} — \`${example}\``;
  if (has('imagine') || has('generate')) {
    actions.push({
      label: 'Image generation',
      cmd: 'generate',
      example: 'generate an image of a sunset over Lagos',
    });
  }
  if (has('play')) {
    actions.push({
      label: 'Music (find + send audio)',
      cmd: 'play',
      example: 'play Faded by Alan Walker',
    });
  }
  if (has('video')) {
    actions.push({
      label: 'Videos (YouTube search)',
      cmd: 'video',
      example: 'find a video about Linux',
    });
  }
  if (has('song')) {
    actions.push({
      label: 'Song downloads',
      cmd: 'song',
      example: 'download the song Believer',
    });
  }
  const lines = [
    `*Here is what I can do*`,
    ``,
    `🧰 *Chat* — Chat naturally, remember recent conversations, and learn your preferences.`,
    `👁️ *Vision* — Analyze images and answer questions about them.`,
  ];
  if (actions.length) {
    lines.push(``, `*Command actions I can run for you:*`);
    for (const a of actions) lines.push(actionLine(a.label, a.example));
  }
  lines.push(``, `_Just say it naturally — e.g. "play Faded" or "generate an image of a wolf"._`);
  return lines.join('\n');
}

async function handleChatbotMessage(sock, msg, commandsMap) {
  const chatId = msg.key.remoteJid;
  const rawSender = msg.key.participant || chatId;
  const senderJid = jidNormalizedUser(rawSender);
  const botName = loadConfig().chatbotName || defaultBotName();
  // ── Per-group user filter gate
  if (chatId.endsWith('@g.us')) {
    const _cfg = loadConfig();
    let _resolvedSender = senderJid;
    if (senderJid.endsWith('@lid')) {
      try {
        _resolvedSender = await resolveJid(sock, senderJid, chatId);
      } catch {}
    }
    if (!_checkGroupUserFilter(_cfg, chatId, _resolvedSender)) return false;
  }
  const normalized = normalizeMessageContent(msg.message);
  const textMsg =
    normalized?.conversation ||
    normalized?.extendedTextMessage?.text ||
    normalized?.imageMessage?.caption ||
    normalized?.videoMessage?.caption ||
    '';
  // ── Multimodal: image analysis
  const hasImage = !!(
    msg.message?.imageMessage || msg.message?.viewOnceMessageV2?.message?.imageMessage
  );
  if (hasImage) {
    const cfg = loadConfig();
    const techName = cfg.techName || defaultTechName();
    const caption = textMsg.trim() || VISION_PROMPT;
    const botId = getBotId();
    let profile = loadProfile(botId, senderJid);
    try {
      await sock.sendPresenceUpdate('composing', chatId);
      await sock.sendMessage(chatId, {
        react: {
          text: '👀',
          key: msg.key,
        },
      });
      const imageBuffer = await downloadMediaMessage(msg, 'buffer', {});
      let visionReply = null;
      if (imageBuffer && imageBuffer.length > 0) {
        visionReply = await queryVision(caption, imageBuffer);
      }
      if (!isChatbotActiveForChat(chatId)) return false;
      if (visionReply) {
        const cleaned = cleanAIResponse(visionReply, botName, techName);
        const trimmed = trimResponse(cleaned, 1000);
        const greeting = getPersonalizedGreeting(profile);
        const prefix = greeting ? `${greeting} ` : '';
        const conversation = loadConversation(senderJid);
        conversation.messages.push({
          role: 'user',
          content: `[Image sent] ${caption}`,
        });
        conversation.messages.push({
          role: 'assistant',
          content: cleaned,
        });
        saveConversation(senderJid, conversation);
        profile = learnFromMessage(caption, profile);
        saveProfile(botId, senderJid, profile);
        cfg.stats.totalQueries = (cfg.stats.totalQueries || 0) + 1;
        saveConfig(cfg);
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        await sock.sendMessage(
          chatId,
          {
            text: `${prefix}${trimmed}`,
          },
          {
            quoted: msg,
          },
        );
      } else {
        await sock.sendMessage(
          chatId,
          {
            text: `_I received your image but couldn't analyse it right now. Try again or add a caption describing what you'd like to know!_`,
          },
          {
            quoted: msg,
          },
        );
      }
    } catch (err) {
      console.error(`[${botName}] Vision error:`, err.message);
      if (!isChatbotActiveForChat(chatId)) return false;
      await sock.sendMessage(
        chatId,
        {
          text: `_Image analysis failed. Please try again._`,
        },
        {
          quoted: msg,
        },
      );
    }
    return true;
  }
  if (!textMsg || textMsg.trim().length < 2) return false;
  const userText = textMsg.trim();
  // Ignore messages that look like bot commands (prefix-triggered)
  if (userText.startsWith('.') || userText.startsWith('/') || userText.startsWith('!')) {
    clearPendingAction(senderJid, chatId);
    return false;
  }
  // ── Capability question — "what can you do?"
  // Intercept before hitting the AI so we reply with a grounded menu of the
  // bot's real abilities instead of a generic model answer.
  if (isCapabilityQuestion(userText)) {
    const replyText = chatbotCapabilities(commandsMap);
    await sock.sendMessage(
      chatId,
      {
        text: replyText,
      },
      {
        quoted: msg,
      },
    );
    return true;
  }
  // ── Pending action resolution
  const pending = getPendingAction(senderJid, chatId);
  if (pending && commandsMap) {
    clearPendingAction(senderJid, chatId);
    if (CANCEL_WORDS.includes(userText.toLowerCase()) || userText.length < 3) {
      await sock.sendMessage(
        chatId,
        {
          text: `Alright, cancelled!`,
        },
        {
          quoted: msg,
        },
      );
      return true;
    }
    const executed = await executeMediaCommand(sock, msg, pending.command, userText, commandsMap);
    if (executed) {
      const cfg = loadConfig();
      trackMediaAction(pending.type, cfg);
      const conversation = loadConversation(senderJid);
      conversation.messages.push({
        role: 'user',
        content: userText,
      });
      conversation.messages.push({
        role: 'assistant',
        content: `[Executed ${pending.command}: ${userText}]`,
      });
      saveConversation(senderJid, conversation);
      return true;
    }
  }
  const cfg = loadConfig();
  const techName = cfg.techName || defaultTechName();
  const conversation = loadConversation(senderJid);
  const botId = getBotId();
  let profile = loadProfile(botId, senderJid);
  // ── Image generation (checked BEFORE detectIntent)
  const imageGenPatterns = [
    /^(?:generate|create|make|draw|paint|design|render)\s+(?:me\s+)?(?:an?\s+)?(?:ai\s+)?(?:image|picture|photo|art|artwork|illustration|painting|wallpaper)\s+(?:of|showing|with|about)\s+(.+)/i,
    /^(?:generate|create|make|draw|paint)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|art|painting)\s+(.+)/i,
    /^imagine\s+(.+)/i,
    /^flux\s+(.+)/i,
    /^(?:nvidia\s+)?(?:flux|image)\s+(.+)/i,
    /^(?:generate|create)\s+(?:ai\s+)?(?:image|art)\s+(.+)/i,
  ];
  let imagePrompt = null;
  for (const pat of imageGenPatterns) {
    const m = userText.match(pat);
    if (m?.[1]?.trim().length > 3) {
      imagePrompt = m[1].trim();
      break;
    }
  }
  if (imagePrompt) {
    try {
      await sock.sendPresenceUpdate('composing', chatId);
      await sock.sendMessage(chatId, {
        react: {
          text: '🎨',
          key: msg.key,
        },
      });
      const imgBuf = await generateImage(imagePrompt);
      if (!isChatbotActiveForChat(chatId)) return false;
      if (imgBuf) {
        await sock.sendMessage(
          chatId,
          {
            image: imgBuf,
            caption: `🎨 *${imagePrompt}*\n_Generated with NVIDIA FLUX Dev_`,
          },
          {
            quoted: msg,
          },
        );
        conversation.messages.push({
          role: 'user',
          content: userText,
        });
        conversation.messages.push({
          role: 'assistant',
          content: `[Generated image: ${imagePrompt}]`,
        });
        saveConversation(senderJid, conversation);
        profile = learnFromMessage(userText, profile);
        saveProfile(botId, senderJid, profile);
        cfg.stats.totalQueries = (cfg.stats.totalQueries || 0) + 1;
        cfg.stats.imagesCreated = (cfg.stats.imagesCreated || 0) + 1;
        saveConfig(cfg);
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        return true;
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
          text: `_Image generation failed. Try again in a moment._`,
        },
        {
          quoted: msg,
        },
      );
      return true;
    } catch (imgErr) {
      console.error(`[${botName}] Image gen error:`, imgErr.message);
      if (!isChatbotActiveForChat(chatId)) return false;
      await sock.sendMessage(
        chatId,
        {
          text: `_Image generation error: ${imgErr.message}_`,
        },
        {
          quoted: msg,
        },
      );
      return true;
    }
  }
  // ── Media intent detection (play/video/song — NOT image)
  const intent = detectIntent(userText);
  if (intent && intent.type !== 'image' && commandsMap) {
    if (intent.vague) {
      setPendingAction(senderJid, chatId, intent.type, intent.command);
      const promptInfo = MEDIA_PROMPTS[intent.type];
      await sock.sendMessage(
        chatId,
        {
          text: promptInfo?.ask || 'Sure! What would you like?',
        },
        {
          quoted: msg,
        },
      );
      conversation.messages.push({
        role: 'user',
        content: userText,
      });
      conversation.messages.push({
        role: 'assistant',
        content: promptInfo?.ask || 'Sure! What would you like?',
      });
      saveConversation(senderJid, conversation);
      return true;
    }
    const executed = await executeMediaCommand(
      sock,
      msg,
      intent.command,
      intent.query,
      commandsMap,
    );
    if (!isChatbotActiveForChat(chatId)) return false;
    if (executed) {
      const cfg = loadConfig();
      trackMediaAction(intent.type, cfg);
      const conversation = loadConversation(senderJid);
      conversation.messages.push({
        role: 'user',
        content: userText,
      });
      conversation.messages.push({
        role: 'assistant',
        content: `[Executed ${intent.command}: ${intent.query}]`,
      });
      saveConversation(senderJid, conversation);
      return true;
    }
  }
  // ── AI text response
  try {
    await sock.sendPresenceUpdate('composing', chatId);
    const aiResult = await getAIResponse(
      userText,
      conversation,
      cfg.preferredModel || 'askgpt5',
      botName,
      profile,
      techName,
    );
    if (!isChatbotActiveForChat(chatId)) return false;
    if (!aiResult) {
      await sock.sendMessage(
        chatId,
        {
          text: `_I'm having trouble connecting right now. Try again in a moment._`,
        },
        {
          quoted: msg,
        },
      );
      return true;
    }
    const cleanedResponse = cleanAIResponse(aiResult.response, botName, techName);
    const finalResponse = trimResponse(cleanedResponse);
    const greeting = getPersonalizedGreeting(profile);
    const prefix = greeting ? `${greeting} ` : '';
    conversation.messages.push({
      role: 'user',
      content: userText,
    });
    conversation.messages.push({
      role: 'assistant',
      content: cleanedResponse,
    });
    saveConversation(senderJid, conversation);
    profile = learnFromMessage(userText, profile);
    saveProfile(botId, senderJid, profile);
    cfg.stats.totalQueries = (cfg.stats.totalQueries || 0) + 1;
    cfg.stats.modelsUsed = cfg.stats.modelsUsed || {};
    cfg.stats.modelsUsed[aiResult.model] = (cfg.stats.modelsUsed[aiResult.model] || 0) + 1;
    saveConfig(cfg);
    await sock.sendMessage(
      chatId,
      {
        text: `${prefix}${finalResponse}`,
      },
      {
        quoted: msg,
      },
    );
    return true;
  } catch (error) {
    console.error(`[${botName}] Chat error:`, error.message);
    return false;
  }
}

// ── Status card / help menu builders (matches original June X UX)
async function getDashboardGroupCount(sock) {
  try {
    const fetched = await sock.groupFetchAllParticipating();
    return Object.keys(fetched || {}).length;
  } catch {
    return null;
  }
}

function buildStatusCard(cfg, prefix, groupCount) {
  const on = cfg.mode !== 'off';
  const modeLabel = on
    ? cfg.mode === 'both'
      ? 'Both'
      : cfg.mode === 'groups'
        ? 'Groups'
        : cfg.mode === 'dms'
          ? 'DMs'
          : cfg.mode
    : 'off';
  const modelLabel = String(cfg.preferredModel || 'askgpt5').toUpperCase();
  const name = cfg.chatbotName || 'June Ultra';
  const tech = cfg.techName || 'June_Ultra';
  return (
    '╭─⌈ ⚡ *' +
    name +
    ' Chatbot ⌋\n' +
    '│ Status: ' +
    (on ? '🟢 ON' : '🔴 OFF') +
    '\n' +
    '│ Mode: ' +
    modeLabel +
    '\n' +
    '│ Model: ' +
    modelLabel +
    '\n' +
    '│ Name: ' +
    name +
    '\n' +
    '│ Tech: ' +
    tech +
    '\n' +
    '│ Groups: ' +
    (groupCount === null ? 'Unavailable' : groupCount) +
    '\n' +
    '│ Excluded Groups: ' +
    (cfg.excludedGroups || []).length +
    '\n' +
    '│ Allowed DMs: ' +
    (cfg.allowedDMs || []).length +
    '\n' +
    '│ Blocked DMs: ' +
    (cfg.blockedDMs || []).length +
    '\n' +
    '│ Memory: 🟢 Enabled\n' +
    '╰─ Type `' +
    prefix +
    'chatbot help` to view all commands.'
  );
}

function buildHelpMenu(cfg, prefix) {
  const on = cfg.mode !== 'off' ? '🟢 ON' : '🔴 OFF';
  const name = cfg.chatbotName || 'June Ultra';
  return (
    '╭─⌈ ⚡ *' +
    name +
    ' CHATBOT* ⌋\n' +
    '│ ' +
    on +
    '\n' +
    '│ 🎯 Mode: ' +
    cfg.mode +
    '\n' +
    '│ 🤖 Model: ' +
    (cfg.preferredModel || 'askgpt5') +
    '\n' +
    '│ 🏷️ Name: ' +
    name +
    '\n' +
    '│ 🏢 Tech: ' +
    (cfg.techName || 'June_Ultra') +
    '\n' +
    '├─⊷ *' +
    prefix +
    'chatbot on*\n│  └⊷ Enable everywhere\n' +
    '├─⊷ *' +
    prefix +
    'chatbot off*\n│  └⊷ Disable chatbot\n' +
    '├─⊷ *' +
    prefix +
    'chatbot groups*\n│  └⊷ Groups only\n' +
    '├─⊷ *' +
    prefix +
    'chatbot dms*\n│  └⊷ DMs only\n' +
    '├─⊷ *' +
    prefix +
    'chatbot both*\n│  └⊷ All chats\n' +
    '├─⊷ *' +
    prefix +
    'chatbot name <name>*\n│  └⊷ Set chatbot name\n' +
    '├─⊷ *' +
    prefix +
    'chatbot techname <name>*\n│  └⊷ Set creator/tech name\n' +
    '├─⊷ *' +
    prefix +
    'chatbot model*\n│  └⊷ Switch AI model\n' +
    '├─⊷ *' +
    prefix +
    'chatbot stats*\n│  └⊷ View stats\n' +
    '├─⊷ *' +
    prefix +
    'chatbot status*\n│  └⊷ View status card\n' +
    '├─⊷ *' +
    prefix +
    'chatbot clear*\n│  └⊷ Reset history\n' +
    '├─⊷ *' +
    prefix +
    'chatbot settings*\n│  └⊷ View config\n' +
    '├─⌈ 📋 *GROUP CONTROL* ⌋\n' +
    '├─⊷ *' +
    prefix +
    'chatbot addgroup*\n│  └⊷ Allow this group (global mode must be on)\n' +
    '├─⊷ *' +
    prefix +
    'chatbot removegroup [jid]*\n│  └⊷ Exclude this group\n' +
    '├─⊷ *' +
    prefix +
    'chatbot listgroups*\n│  └⊷ List groups + status\n' +
    '├─⊷ *' +
    prefix +
    'chatbot cleargroups*\n│  └⊷ Clear exclusions\n' +
    '├─⌈ 👤 *USER FILTER (per group)* ⌋\n' +
    '├─⊷ *' +
    prefix +
    'chatbot allowonly @user*\n│  └⊷ Reply only to selected users\n' +
    '├─⊷ *' +
    prefix +
    'chatbot blockuser @user*\n│  └⊷ Ignore selected users\n' +
    '├─⊷ *' +
    prefix +
    'chatbot allowuser @user*\n│  └⊷ Add/unblock a user\n' +
    '├─⊷ *' +
    prefix +
    'chatbot removeuser @user*\n│  └⊷ Remove user from filters\n' +
    '├─⊷ *' +
    prefix +
    "chatbot listusers*\n│  └⊷ Show this group's filter\n" +
    '├─⊷ *' +
    prefix +
    'chatbot clearusers*\n│  └⊷ Reply to everyone\n' +
    '├─⌈ 💬 *DM CONTROL* ⌋\n' +
    '├─⊷ *' +
    prefix +
    'chatbot adddm <number>*\n│  └⊷ Add an allowed DM\n' +
    '├─⊷ *' +
    prefix +
    'chatbot removedm <number>*\n│  └⊷ Remove an allowed DM\n' +
    '├─⊷ *' +
    prefix +
    'chatbot blockdm <number>*\n│  └⊷ Block a DM user\n' +
    '├─⊷ *' +
    prefix +
    'chatbot unblockdm <number>*\n│  └⊷ Unblock a DM user\n' +
    '├─⊷ *' +
    prefix +
    'chatbot listdms*\n│  └⊷ List allowed DMs\n' +
    '├─⊷ *' +
    prefix +
    'chatbot listbdms*\n│  └⊷ List blocked DMs\n' +
    '├─⊷ *' +
    prefix +
    'chatbot cleardms*\n│  └⊷ Clear allowed DMs\n' +
    '├─⊷ *' +
    prefix +
    'chatbot clearbdms*\n│  └⊷ Clear blocked DMs\n' +
    '╰───'
  );
}

// Levenshtein edit-distance — used for the "did you mean" command suggestion.
function commandDistance(a, b) {
  a = String(a);
  b = String(b);
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

// ── ?chatbot command handler (owner-only)
async function execute(sock, m, args, extra) {
  const jid = (extra && extra.from) || m.key.remoteJid;
  const prefix = (extra && extra.prefix) || '.';
  const cfg = loadConfig();
  const subCommand = (args[0] || '').toLowerCase();
  const quotedId = m.message?.extendedTextMessage?.contextInfo?.stanzaId;
  const input = (args[0] || '').trim();
  if (quotedId && _lgCache.has(quotedId) && /^\d+$/.test(input)) {
    const groups = _lgCache.get(quotedId);
    const idx = parseInt(input) - 1;
    const group = groups[idx];
    if (!group) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ No group at position *${input}*. The list has *${groups.length}* groups.`,
        },
        {
          quoted: m,
        },
      );
    }
    const detailText = `╭─⌈ 👥 *GROUP DETAIL* ⌋\n├─⊷ *${group.name}*\n╰─⊷ 🆔 \`${group.gid}\``;
    try {
      const { sendInteractiveMessage } = require('../../utils/juneButtons');
      return await sendInteractiveMessage(sock, jid, {
        text: detailText,
        footer: cfg.chatbotName || defaultBotName(),
        interactiveButtons: [
          {
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({
              display_text: '📋 Copy JID',
              copy_code: group.gid,
            }),
          },
          {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
              display_text: '🗑️ Remove Group',
              id: `${prefix}chatbot removegroup ${group.gid}`,
            }),
          },
        ],
      });
    } catch {
      return sock.sendMessage(
        jid,
        {
          text:
            detailText +
            `\n\n_Long-press the JID above to copy it._\n_Or send:_ \`${prefix}chatbot removegroup ${group.gid}\` _to remove._`,
        },
        {
          quoted: m,
        },
      );
    }
  }
  // ── No sub-command: show the compact STATUS CARD (live group count) ────
  if (!subCommand) {
    const groupCount = await getDashboardGroupCount(sock);
    const card = buildStatusCard(cfg, prefix, groupCount);
    return extra && typeof extra.reply === 'function'
      ? extra.reply(card)
      : sock.sendMessage(
          jid,
          {
            text: card,
          },
          {
            quoted: m,
          },
        );
  }
  // ── `help` sub-command: show the full command menu
  if (subCommand === 'help') {
    return sock.sendMessage(
      jid,
      {
        text: buildHelpMenu(cfg, prefix),
      },
      {
        quoted: m,
      },
    );
  }
  // ── Mode toggle
  if (['on', 'off', 'groups', 'dms', 'both'].includes(subCommand)) {
    cfg.mode = subCommand;
    saveConfig(cfg, {
      allowModeChange: true,
    });
    const modeLabels = {
      on: '🟢 ON',
      off: '🔴 OFF',
      groups: '👥 GROUPS',
      dms: '💬 DMS',
      both: '🌐 ALL',
    };
    return sock.sendMessage(
      jid,
      {
        text: `✅ Chatbot mode set to: *${modeLabels[subCommand]}*`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Model selection
  if (subCommand === 'model') {
    const modelName = (args[1] || '').toLowerCase();
    if (!modelName) {
      const active = cfg.preferredModel || 'askgpt5';
      let modelList = `*AI Models:*\n`;
      for (const [key, model] of Object.entries(AI_MODELS)) {
        modelList += `${model.icon} ${model.name} (\`${key}\`)${key === active ? ' ✅' : ''}\n`;
      }
      modelList += `\nSwitch: \`${prefix}chatbot model <key>\``;
      return sock.sendMessage(
        jid,
        {
          text: modelList,
        },
        {
          quoted: m,
        },
      );
    }
    if (!AI_MODELS[modelName]) {
      const validModels = Object.keys(AI_MODELS).join(', ');
      return sock.sendMessage(
        jid,
        {
          text: `❌ Unknown model: *${modelName}*\nAvailable: ${validModels}`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.preferredModel = modelName;
    saveConfig(cfg);
    const model = AI_MODELS[modelName];
    return sock.sendMessage(
      jid,
      {
        text: `✅ Model set to: ${model.icon} *${model.name}*`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Stats
  if (subCommand === 'stats') {
    const stats = cfg.stats || {
      totalQueries: 0,
      modelsUsed: {},
      mediaActions: {},
    };
    let statsText =
      `${EMOTE} *${cfg.chatbotName || defaultBotName()} Stats*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `📊 *Total Queries:* ${stats.totalQueries}\n` +
      `🤖 *Model:* ${(AI_MODELS[cfg.preferredModel] || AI_MODELS.gpt).name}\n` +
      `📡 *Mode:* ${cfg.mode.toUpperCase()}\n\n`;
    if (Object.keys(stats.modelsUsed || {}).length > 0) {
      statsText += `🔄 *AI Usage:*\n`;
      const sorted = Object.entries(stats.modelsUsed).sort((a, b) => b[1] - a[1]);
      for (const [modelKey, count] of sorted) {
        const model = AI_MODELS[modelKey];
        if (model) statsText += `  ${model.icon} ${model.name}: ${count}\n`;
      }
      statsText += `\n`;
    }
    if (Object.keys(stats.mediaActions || {}).length > 0) {
      const mediaEmojis = {
        image: '🎨',
        playAudio: '🎵',
        playVideo: '🎬',
        song: '🎶',
      };
      const mediaLabels = {
        image: 'Images',
        playAudio: 'Music',
        playVideo: 'Videos',
        song: 'Songs',
      };
      statsText += `🎯 *Media Actions:*\n`;
      for (const [key, count] of Object.entries(stats.mediaActions)) {
        statsText += `  ${mediaEmojis[key] || '📦'} ${mediaLabels[key] || key}: ${count}\n`;
      }
    }
    statsText += `\n⚡ ${(database.getOwnerNames() && database.getOwnerNames()[0]) || 'JuneX'}`;
    return sock.sendMessage(
      jid,
      {
        text: statsText,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Clear conversation history
  if (subCommand === 'clear') {
    const senderJid = m.key.participant || jid;
    clearConversation(senderJid);
    clearPendingAction(senderJid, jid);
    return sock.sendMessage(
      jid,
      {
        text: `✅ Conversation history cleared`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Settings overview
  if (subCommand === 'settings') {
    const model = AI_MODELS[cfg.preferredModel] || AI_MODELS.gpt;
    const modeEmoji = {
      off: '🔴',
      on: '🟢',
      groups: '👥',
      dms: '💬',
      both: '🌐',
    };
    const exGroups = cfg.excludedGroups || [];
    const aDMs = cfg.allowedDMs || [];
    let filterSection = '';
    if (exGroups.length > 0 || aDMs.length > 0) {
      filterSection = `\n📋 *Filters:*\n`;
      if (exGroups.length > 0) filterSection += `  🚫 ${exGroups.length} group(s) excluded\n`;
      if (aDMs.length > 0) filterSection += `  💬 ${aDMs.length} DM(s) whitelisted\n`;
    }
    const cbName = cfg.chatbotName || defaultBotName();
    const cbTech = cfg.techName || defaultTechName();
    const settingsText =
      `${EMOTE} *${cbName} Settings*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏷️ *Name:* ${cbName}\n` +
      `🏢 *Tech:* ${cbTech}\n` +
      `${modeEmoji[cfg.mode] || '🔴'} *Mode:* ${cfg.mode.toUpperCase()}\n` +
      `${model.icon} *Model:* ${model.name}\n` +
      `🔄 *Auto-Fallback:* Enabled\n` +
      `💾 *Memory:* 20 msgs (24h timeout)\n` +
      `🎯 *Interactive:* Images, Music, Videos\n` +
      `📊 *Queries:* ${cfg.stats?.totalQueries || 0}\n` +
      filterSection +
      `\n` +
      `🤖 *Models (${Object.keys(AI_MODELS).length}):*\n` +
      Object.entries(AI_MODELS)
        .map(([k, v]) => `  ${v.icon} ${v.name} (\`${k}\`)`)
        .join('\n') +
      `\n\n⚡ ${(database.getOwnerNames() && database.getOwnerNames()[0]) || 'JuneX'}`;
    return sock.sendMessage(
      jid,
      {
        text: settingsText,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Group whitelist management
  if (subCommand === 'addgroup') {
    if (!jid.endsWith('@g.us')) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Run this command inside a group.`,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.excludedGroups) cfg.excludedGroups = [];
    let groupName = jid.split('@')[0];
    const cachedG = global.groupMetadataCache?.get(jid);
    if (cachedG?.data?.subject) groupName = cachedG.data.subject;
    const wasOffG = cfg.mode === 'off';
    const exIdx = cfg.excludedGroups.indexOf(jid);
    if (exIdx !== -1) {
      cfg.excludedGroups.splice(exIdx, 1);
      saveConfig(cfg);
      const modeNote = wasOffG
        ? `\n🔴 Global chatbot mode remains OFF. Use \`${prefix}chatbot groups\` or \`${prefix}chatbot both\` to enable it.`
        : '';
      return sock.sendMessage(
        jid,
        {
          text: `✅ *${groupName}* is no longer excluded.${modeNote}`,
        },
        {
          quoted: m,
        },
      );
    }
    saveConfig(cfg);
    const modeNote = wasOffG
      ? `\n🔴 Global chatbot mode remains OFF. Use \`${prefix}chatbot groups\` or \`${prefix}chatbot both\` to enable it.`
      : '';
    return sock.sendMessage(
      jid,
      {
        text: `✅ *${groupName}* is allowed (not excluded).${modeNote}`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'removegroup') {
    if (!cfg.excludedGroups) cfg.excludedGroups = [];
    let targetJid = null;
    if (args[1]) {
      targetJid = args[1].includes('@') ? args[1].trim() : `${args[1].trim()}@g.us`;
    } else if (jid.endsWith('@g.us')) {
      targetJid = jid;
    } else {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Provide a group JID: *${prefix}chatbot removegroup <jid>*\n_Run ${prefix}chatbot listgroups to see all groups._`,
        },
        {
          quoted: m,
        },
      );
    }
    if (cfg.excludedGroups.includes(targetJid)) {
      return sock.sendMessage(
        jid,
        {
          text: `⚠️ That group is already excluded.\n_Use ${prefix}chatbot addgroup inside it to re-enable._`,
        },
        {
          quoted: m,
        },
      );
    }
    let removedName = targetJid.split('@')[0];
    const cachedMeta = global.groupMetadataCache?.get(targetJid);
    if (cachedMeta?.data?.subject) removedName = cachedMeta.data.subject;
    cfg.excludedGroups.push(targetJid);
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `🚫 *${removedName}* excluded — chatbot won't respond there.\n_Use ${prefix}chatbot addgroup inside it to re-enable._`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'listgroups') {
    const excluded = cfg.excludedGroups || [];
    let allGroupEntries = [];
    try {
      const fetched = await sock.groupFetchAllParticipating();
      allGroupEntries = Object.values(fetched || {});
    } catch (fetchErr) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Failed to fetch groups: ${fetchErr.message}`,
        },
        {
          quoted: m,
        },
      );
    }
    if (allGroupEntries.length === 0) {
      return sock.sendMessage(
        jid,
        {
          text: `📋 Bot is not in any groups yet.`,
        },
        {
          quoted: m,
        },
      );
    }
    const metaCache = global.groupMetadataCache;
    const knownGroups = allGroupEntries.map((g) => {
      let name = (g.subject || '').trim();
      if (!name && metaCache) {
        const cached = metaCache.get(g.id);
        if (cached?.data?.subject) name = cached.data.subject.trim();
      }
      return {
        gid: g.id,
        name: name || g.id.split('@')[0],
      };
    });
    knownGroups.sort((a, b) => a.name.localeCompare(b.name));
    const activeCount = knownGroups.filter((g) => !excluded.includes(g.gid)).length;
    let listText = `📋 *Groups (${knownGroups.length} total, ${activeCount} active):*\n\n`;
    for (let i = 0; i < knownGroups.length; i++) {
      const { gid, name } = knownGroups[i];
      const isExcluded = excluded.includes(gid);
      listText += isExcluded ? `${i + 1}. 🚫 *${name}*\n` : `${i + 1}. ✅ *${name}*\n`;
    }
    listText += `\n_✅ active  •  🚫 excluded_\n_Reply with a number to copy its JID_`;
    const sent = await sock.sendMessage(
      jid,
      {
        text: listText,
      },
      {
        quoted: m,
      },
    );
    const sentId = sent?.key?.id;
    if (sentId) {
      _lgCache.set(sentId, knownGroups);
      if (_lgCache.size > _LG_MAX) _lgCache.delete(_lgCache.keys().next().value);
    }
    return;
  }
  if (subCommand === 'cleargroups') {
    cfg.excludedGroups = [];
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ All exclusions cleared — chatbot will respond in all groups again.`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── DM whitelist management
  if (subCommand === 'adddm') {
    const number = (args[1] || '').replace(/[^0-9]/g, '');
    if (!number || number.length < 7) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Provide a valid number.\nUsage: \`${prefix}chatbot adddm 2547xxxxxxxx\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.allowedDMs) cfg.allowedDMs = [];
    const dmJid = `${number}@s.whatsapp.net`;
    const exists = cfg.allowedDMs.some((dm) => dm.split('@')[0].split(':')[0] === number);
    if (exists) {
      return sock.sendMessage(
        jid,
        {
          text: `⚠️ ${number} is already added.`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.allowedDMs.push(dmJid);
    const wasOff = cfg.mode === 'off';
    saveConfig(cfg);
    const autoNote = wasOff
      ? `\n🔴 Chatbot remains OFF. Use \`${prefix}chatbot dms\` or \`${prefix}chatbot on\` to enable it.`
      : '';
    return sock.sendMessage(
      jid,
      {
        text: `✅ ${number} successfully added${autoNote}`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'removedm') {
    const number = (args[1] || '').replace(/[^0-9]/g, '');
    if (!number || number.length < 7) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Provide a valid number.\nUsage: \`${prefix}chatbot removedm 2547xxxxxxxx\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.allowedDMs) cfg.allowedDMs = [];
    const idx = cfg.allowedDMs.findIndex((dm) => dm.split('@')[0].split(':')[0] === number);
    if (idx === -1) {
      return sock.sendMessage(
        jid,
        {
          text: `⚠️ ${number} is not in the list.`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.allowedDMs.splice(idx, 1);
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ ${number} successfully removed`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'listdms') {
    const dms = cfg.allowedDMs || [];
    if (dms.length === 0) {
      return sock.sendMessage(
        jid,
        {
          text: `📋 No DMs in whitelist.`,
        },
        {
          quoted: m,
        },
      );
    }
    let listText = `📋 *Whitelisted DMs (${dms.length}):*\n`;
    for (let i = 0; i < dms.length; i++) {
      const num = dms[i].split('@')[0].split(':')[0];
      listText += `${i + 1}. +${num}\n`;
    }
    return sock.sendMessage(
      jid,
      {
        text: listText,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'cleardms') {
    cfg.allowedDMs = [];
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ All DMs cleared`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Blocked-DM management
  if (subCommand === 'blockdm') {
    const number = (args[1] || '').replace(/[^0-9]/g, '');
    if (!number || number.length < 7) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Provide a valid number.\nUsage: \`${prefix}chatbot blockdm 2547xxxxxxxx\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.blockedDMs) cfg.blockedDMs = [];
    const exists = cfg.blockedDMs.some((dm) => dm.split('@')[0].split(':')[0] === number);
    if (exists) {
      return sock.sendMessage(
        jid,
        {
          text: `⚠️ ${number} is already blocked.`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.blockedDMs.push(`${number}@s.whatsapp.net`);
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `🚫 ${number} blocked — chatbot won't respond in DMs with them.`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'unblockdm') {
    const number = (args[1] || '').replace(/[^0-9]/g, '');
    if (!number || number.length < 7) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Provide a valid number.\nUsage: \`${prefix}chatbot unblockdm 2547xxxxxxxx\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.blockedDMs) cfg.blockedDMs = [];
    const idx = cfg.blockedDMs.findIndex((dm) => dm.split('@')[0].split(':')[0] === number);
    if (idx === -1) {
      return sock.sendMessage(
        jid,
        {
          text: `⚠️ ${number} is not blocked.`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.blockedDMs.splice(idx, 1);
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ ${number} unblocked — chatbot can respond again.`,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'listbdms' || subCommand === 'listblockeddms') {
    const blocked = cfg.blockedDMs || [];
    if (blocked.length === 0) {
      return sock.sendMessage(
        jid,
        {
          text: `📋 No blocked DMs.`,
        },
        {
          quoted: m,
        },
      );
    }
    let listText = `🚫 *Blocked DMs (${blocked.length}):*\n`;
    for (let i = 0; i < blocked.length; i++) {
      const num = blocked[i].split('@')[0].split(':')[0];
      listText += `${i + 1}. +${num}\n`;
    }
    return sock.sendMessage(
      jid,
      {
        text: listText,
      },
      {
        quoted: m,
      },
    );
  }
  if (subCommand === 'clearbdms') {
    cfg.blockedDMs = [];
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ All blocked DMs cleared`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── `status` sub-command: show the compact status card (live group count) ─
  if (subCommand === 'status') {
    const groupCount = await getDashboardGroupCount(sock);
    const card = buildStatusCard(cfg, prefix, groupCount);
    return extra && typeof extra.reply === 'function'
      ? extra.reply(card)
      : sock.sendMessage(
          jid,
          {
            text: card,
          },
          {
            quoted: m,
          },
        );
  }
  // ──chatbot
  if (subCommand === 'name') {
    const newName = args.slice(1).join(' ').trim();
    if (!newName) {
      const currentName = cfg.chatbotName || defaultBotName();
      return sock.sendMessage(
        jid,
        {
          text: `Name: *${currentName}*\nChange: \`${prefix}chatbot name <new name>\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (newName.length > 30) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Name too long (max 30 characters).`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.chatbotName = newName;
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ Chatbot name set to: *${newName}*`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── tech/creator name
  if (subCommand === 'techname') {
    const newTech = args.slice(1).join(' ').trim();
    if (!newTech) {
      const current = cfg.techName || defaultTechName();
      return sock.sendMessage(
        jid,
        {
          text: `Tech name: *${current}*\nChange: \`${prefix}chatbot techname <new name>\``,
        },
        {
          quoted: m,
        },
      );
    }
    if (newTech.length > 40) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Tech name too long (max 40 characters).`,
        },
        {
          quoted: m,
        },
      );
    }
    cfg.techName = newTech;
    saveConfig(cfg);
    return sock.sendMessage(
      jid,
      {
        text: `✅ Tech/creator name set to: *${newTech}*\nThe chatbot will now say it was created by *${newTech}*.`,
      },
      {
        quoted: m,
      },
    );
  }
  // ── Per-group user filter management
  if (
    ['allowonly', 'blockuser', 'allowuser', 'removeuser', 'listusers', 'clearusers'].includes(
      subCommand,
    )
  ) {
    if (!jid.endsWith('@g.us')) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ User filters are per-group. Run this command inside a group.`,
        },
        {
          quoted: m,
        },
      );
    }
    if (!cfg.groupUserFilters) cfg.groupUserFilters = {};
    if (subCommand === 'listusers') {
      const filter = cfg.groupUserFilters[jid];
      if (!filter || !filter.users || filter.users.length === 0) {
        return sock.sendMessage(
          jid,
          {
            text: `ℹ️ *No user filter set for this group.*\nChatbot replies to *everyone*.\n\nUse:\n• \`${prefix}chatbot allowonly @user\` — only reply to specific people\n• \`${prefix}chatbot blockuser @user\` — block specific people`,
          },
          {
            quoted: m,
          },
        );
      }
      const modeLabel =
        filter.mode === 'allow'
          ? '✅ *ALLOW ONLY* — replies only to listed users'
          : '🚫 *BLOCK LIST* — replies to everyone except listed users';
      let text = `╭─⌈ 👤 *USER FILTER* ⌋\n│\n│ ${modeLabel}\n│\n`;
      filter.users.forEach((u, i) => {
        const num = u.split('@')[0].split(':')[0];
        text += `│ ${i + 1}. +${num}\n`;
      });
      text += `│\n╰⊷ ${(database.getOwnerNames() && database.getOwnerNames()[0]) || 'JuneX'}`;
      return sock.sendMessage(
        jid,
        {
          text,
        },
        {
          quoted: m,
        },
      );
    }
    if (subCommand === 'clearusers') {
      delete cfg.groupUserFilters[jid];
      saveConfig(cfg);
      return sock.sendMessage(
        jid,
        {
          text: `✅ User filter cleared — chatbot will reply to *everyone* in this group.`,
        },
        {
          quoted: m,
        },
      );
    }
    const targets = await _extractTargetUsers(sock, m, args);
    if (targets.length === 0) {
      const hint =
        subCommand === 'allowonly'
          ? `\`${prefix}chatbot allowonly @user\``
          : subCommand === 'blockuser'
            ? `\`${prefix}chatbot blockuser @user\``
            : subCommand === 'allowuser'
              ? `\`${prefix}chatbot allowuser @user\``
              : `\`${prefix}chatbot removeuser @user\``;
      return sock.sendMessage(
        jid,
        {
          text: `❌ @Mention someone or provide a number.\nExample: ${hint}`,
        },
        {
          quoted: m,
        },
      );
    }
    const _mentionLine = (list) => ({
      text: list.map((u) => `@${u.split('@')[0].split(':')[0].replace(/\D/g, '')}`).join(', '),
      mentions: list,
    });
    const filter = cfg.groupUserFilters[jid] || {
      mode: 'block',
      users: [],
    };
    if (subCommand === 'allowonly') {
      filter.mode = 'allow';
      for (const u of targets) {
        const uNum = u.split('@')[0].replace(/\D/g, '');
        const exists = filter.users.some((x) => x.split('@')[0].replace(/\D/g, '') === uNum);
        if (!exists) filter.users.push(u);
      }
      cfg.groupUserFilters[jid] = filter;
      saveConfig(cfg);
      const { text: nameStr, mentions } = _mentionLine(targets);
      return sock.sendMessage(
        jid,
        {
          text: `✅ *Allow-only mode* set.\nChatbot will reply *only* to: ${nameStr}\n_Add more anytime with \`${prefix}chatbot allowonly @user\`_`,
          mentions,
        },
        {
          quoted: m,
        },
      );
    }
    if (subCommand === 'blockuser') {
      filter.mode = 'block';
      const added = [];
      for (const u of targets) {
        const uNum = u.split('@')[0].replace(/\D/g, '');
        const exists = filter.users.some((x) => x.split('@')[0].replace(/\D/g, '') === uNum);
        if (!exists) {
          filter.users.push(u);
          added.push(u);
        }
      }
      cfg.groupUserFilters[jid] = filter;
      saveConfig(cfg);
      if (added.length === 0) {
        return sock.sendMessage(
          jid,
          {
            text: `⚠️ Those users are already blocked.`,
          },
          {
            quoted: m,
          },
        );
      }
      const { text: nameStr, mentions } = _mentionLine(added);
      return sock.sendMessage(
        jid,
        {
          text: `🚫 *Blocked:* ${nameStr}\nChatbot will ignore them in this group.\n_Use \`${prefix}chatbot allowuser @user\` to unblock._`,
          mentions,
        },
        {
          quoted: m,
        },
      );
    }
    if (subCommand === 'allowuser') {
      for (const u of targets) {
        const uNum = u.split('@')[0].replace(/\D/g, '');
        if (filter.mode === 'block') {
          const idx = filter.users.findIndex((x) => x.split('@')[0].replace(/\D/g, '') === uNum);
          if (idx !== -1) filter.users.splice(idx, 1);
        } else if (filter.mode === 'allow') {
          const exists = filter.users.some((x) => x.split('@')[0].replace(/\D/g, '') === uNum);
          if (!exists) filter.users.push(u);
        }
      }
      if (filter.users.length === 0) delete cfg.groupUserFilters[jid];
      else cfg.groupUserFilters[jid] = filter;
      saveConfig(cfg);
      const { text: nameStr, mentions } = _mentionLine(targets);
      const action = filter.mode === 'allow' ? 'Added to allow list' : 'Unblocked';
      return sock.sendMessage(
        jid,
        {
          text: `✅ *${action}:* ${nameStr}`,
          mentions,
        },
        {
          quoted: m,
        },
      );
    }
    if (subCommand === 'removeuser') {
      const removed = [];
      for (const u of targets) {
        const uNum = u.split('@')[0].replace(/\D/g, '');
        const idx = filter.users.findIndex((x) => x.split('@')[0].replace(/\D/g, '') === uNum);
        if (idx !== -1) {
          removed.push(filter.users[idx]);
          filter.users.splice(idx, 1);
        }
      }
      if (removed.length === 0) {
        return sock.sendMessage(
          jid,
          {
            text: `⚠️ None of those users were in the filter list.`,
          },
          {
            quoted: m,
          },
        );
      }
      if (filter.users.length === 0) delete cfg.groupUserFilters[jid];
      else cfg.groupUserFilters[jid] = filter;
      saveConfig(cfg);
      const { text: nameStr, mentions } = _mentionLine(removed);
      return sock.sendMessage(
        jid,
        {
          text: `✅ *Removed from filter:* ${nameStr}\n${filter.users?.length ? `_${filter.users.length} user(s) still in list._` : '_Filter cleared — chatbot replies to everyone._'}`,
          mentions,
        },
        {
          quoted: m,
        },
      );
    }
  }
  // Unknown sub-command fallback — offer a "did you mean" suggestion.
  {
    const known = [
      'on',
      'off',
      'groups',
      'dms',
      'both',
      'help',
      'status',
      'model',
      'name',
      'techname',
      'stats',
      'clear',
      'settings',
      'addgroup',
      'removegroup',
      'listgroups',
      'cleargroups',
      'allowonly',
      'blockuser',
      'allowuser',
      'removeuser',
      'listusers',
      'clearusers',
      'adddm',
      'removedm',
      'blockdm',
      'unblockdm',
      'listdms',
      'listbdms',
      'listblockeddms',
      'cleardms',
      'clearbdms',
    ];
    let best = null,
      bestDist = Infinity;
    for (const k of known) {
      const d = commandDistance(subCommand, k);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    const threshold = Math.max(2, Math.floor(subCommand.length / 2));
    if (best && bestDist <= threshold && bestDist <= 3) {
      return sock.sendMessage(
        jid,
        {
          text: `❌ Unknown option: *${subCommand}*\n\n💡 Did you mean: \`${prefix}chatbot ${best}\`?\n_Use \`${prefix}chatbot help\` to see all commands._`,
        },
        {
          quoted: m,
        },
      );
    }
    return sock.sendMessage(
      jid,
      {
        text: `❌ Unknown option: *${subCommand}*\nUse \`${prefix}chatbot\` to see all commands.`,
      },
      {
        quoted: m,
      },
    );
  }
}

// ── handleAutoReply — the interface June X's handler.js calls
async function handleAutoReply(sock, msg, { from, isGroup, commands }) {
  try {
    const chatId = from || msg.key.remoteJid;
    if (!chatId) return false;
    if (!isChatbotActiveForChat(chatId)) return false;
    const handled = await handleChatbotMessage(sock, msg, commands);
    return handled === true;
  } catch (err) {
    console.error('[Chatbot/AutoReply]', err.message);
    return false;
  }
}

// Helpers for .dem

/**
 * Demote Command - Remove admin privileges
 */

const { findParticipant } = require(require('path').join(global.__CORE__, 'utils', 'jidHelper'));

// Helpers for .af

const foregnDatabase = require(require('path').join(global.__CORE__, 'database'));

const { resolvePhone, preloadLidResolution } = require(
  path.join(global.__ROOT__, 'utils', 'jidHelper'),
);

// Strip leading + and whitespace, return digits only
function normaliseCode(raw) {
  return String(raw).replace(/^\+/, '').trim();
}

// Returns true if a resolved phone number is NOT from allowedCode
function isForeignPhone(phone, allowedCode) {
  return !String(phone).startsWith(allowedCode);
}

// Enrich participants: resolve real phone number, mark LID, keep original JID for API calls
async function enrichParticipants(sock, participants, botJid) {
  const botPhone = (await resolvePhone(sock, botJid)) || (botJid || '').split('@')[0].split(':')[0];
  const resolved = await Promise.all(
    participants.map(async (p) => {
      // Baileys v7 already includes phoneNumber on LID participants from groupMetadata()
      let phone = null;
      if (p.phoneNumber) {
        const dec = jidDecode(p.phoneNumber);
        phone = dec?.user?.split(':')[0] || String(p.phoneNumber).split('@')[0].split(':')[0];
      }
      // Fallback to full LID resolution if phoneNumber wasn't in the metadata
      if (!phone) phone = await resolvePhone(sock, p.id);
      return {
        ...p,
        phone,
        isUnresolvableLid: !phone,
      };
    }),
  );
  return resolved.filter((p) => {
    const pNum = p.phone || p.id.split('@')[0].split(':')[0];
    if (pNum === botPhone) return false;
    // never flag the bot
    if (p.admin) return false;
    // never flag admins
    return true;
  });
}

// Return { foreign, unresolved } — foreign = confirmed non-local, unresolved = couldn't verify
async function getForeignParticipants(sock, participants, allowedCode, botJid) {
  const enriched = await enrichParticipants(sock, participants, botJid);
  const unresolved = enriched.filter((p) => p.isUnresolvableLid);
  const foreign = enriched.filter(
    (p) => !p.isUnresolvableLid && isForeignPhone(p.phone, allowedCode),
  );
  return {
    foreign,
    unresolved,
  };
}

// Helpers for .goo

/**
 * Goodbye - Enable/disable goodbye messages
 */

const db = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .joi

// Helpers for .kick

/**
 * Kick Command
 * Remove mentioned or replied users from the group
 * Includes robust self-kick prevention for PN/LID IDs
 */

// Helpers for .ka

/**
 * Kickactive Command
 * Removes every group member who has tracked message activity.
 * Activity is tracked via utils/groupstats.js -> addMessage on every message.
 */

const { getActiveUsers } = require(
  require('path').join(global.__CORE__, 'utils', 'runtime', 'groupstats'),
);

// Helpers for .kia

function normalizeJid(value) {
  if (typeof value !== 'string') return '';
  const jid = value.trim().toLowerCase();
  const at = jid.lastIndexOf('@');
  if (at <= 0) return '';
  const local = jid.slice(0, at).split(':')[0];
  const domain = jid.slice(at + 1);
  return local && domain ? `${local}@${domain}` : '';
}

function participantJids(participant) {
  return [participant?.id, participant?.jid, participant?.phoneNumber, participant?.lid]
    .map(normalizeJid)
    .filter(Boolean);
}

// Helpers for .ki

/**
 * Kickinactive Command
 * Removes every group member who has zero tracked message activity.
 * Activity is tracked via utils/groupstats.js -> addMessage on every message.
 */

const { getInactiveUsers } = require(
  require('path').join(global.__CORE__, 'utils', 'runtime', 'groupstats'),
);

// Helpers for .kil

const {
  resolvePhone: killgcResolvePhone,
  preloadLidResolution: killgcPreloadLidResolution,
  rememberParticipantLidMapping,
  findParticipant: killgcFindParticipant,
  jidUser,
} = require(path.join(global.__ROOT__, 'utils', 'jidHelper'));

// Extract invite code from a WhatsApp group link
function extractInviteCode(input) {
  if (!input) return null;
  const m = input.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : /^[A-Za-z0-9_-]{10,}$/.test(input.trim()) ? input.trim() : null;
}

// Submit one removal request for the complete target roster. Never report
// success or leave if the server reports that any removal failed.
async function kickAll(sock, groupJid, jids) {
  const result = {
    removed: [],
    failed: [],
  };
  const statusOk = (value) => String(value?.status ?? '') === '200';
  const jidKey = (jid) =>
    String(jid || '')
      .trim()
      .toLowerCase()
      .replace(/:\d+(?=@)/, '');
  let responses;
  try {
    responses = await sock.groupParticipantsUpdate(groupJid, jids, 'remove');
  } catch (error) {
    return {
      removed: [],
      failed: [...jids],
      error: error?.message || String(error),
    };
  }
  const byJid = new Map(
    (Array.isArray(responses) ? responses : [])
      .filter((item) => item?.jid)
      .map((item) => [jidKey(item.jid), item]),
  );
  for (const jid of jids) {
    if (statusOk(byJid.get(jidKey(jid)))) result.removed.push(jid);
    else result.failed.push(jid);
  }
  return result;
}

// Resolve the bot participant by either its PN or LID identity.
async function findBotParticipant(sock, meta) {
  const participants = Array.isArray(meta?.participants) ? meta.participants : [];
  for (const participant of participants) rememberParticipantLidMapping(participant);
  const user = sock.user || {};
  const identities = [user.id, user.lid, user.phoneNumber].filter(Boolean);
  let botParticipant = killgcFindParticipant(participants, identities);
  const botPhone = await killgcResolvePhone(sock, user.id || user.phoneNumber || user.lid, {
    alt: user.phoneNumber,
    groupMetadata: meta,
  });
  if (!botParticipant && botPhone) {
    for (const participant of participants) {
      const phone =
        participant.phoneNumber ||
        participant.pn ||
        (await killgcResolvePhone(sock, participant.id, {
          alt: participant.phoneNumber || participant.pn,
          groupMetadata: meta,
        }));
      if (phone && jidUser(phone) === jidUser(botPhone)) {
        botParticipant = participant;
        break;
      }
    }
  }
  return {
    participant: botParticipant,
    phone: botPhone,
  };
}

async function botIsAdmin(sock, meta) {
  const { participant } = await findBotParticipant(sock, meta);
  return !!participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
}

// Shared kick + leave logic, called once admin status is confirmed
async function runKill(sock, targetGroupJid, meta, replyTo, extra, viaLink) {
  const participants = meta?.participants;
  if (!Array.isArray(participants) || participants.length === 0) {
    return extra.reply(
      '❌ Could not load the complete group member list. No members were removed.',
    );
  }
  await killgcPreloadLidResolution(sock, participants);
  const { participant: botParticipant, phone: botPhone } = await findBotParticipant(sock, meta);
  if (!botParticipant) {
    if (viaLink) await sock.groupLeave(targetGroupJid).catch(() => {});
    return extra.reply(
      '❌ Could not safely identify the bot in this group. No members were removed.',
    );
  }
  const toKick = [];
  for (const p of participants) {
    const isBot =
      p === botParticipant ||
      (botPhone &&
        (jidUser(p.phoneNumber || p.pn || '') === jidUser(botPhone) ||
          (await killgcResolvePhone(sock, p.id, {
            alt: p.phoneNumber || p.pn,
            groupMetadata: meta,
          })) === botPhone));
    if (isBot) continue;
    const targetJid = [p.id, p.jid, p.phoneNumber, p.pn, p.lid].find(
      (value) => typeof value === 'string' && value.includes('@'),
    );
    if (targetJid) toKick.push(targetJid);
  }
  const uniqueToKick = [...new Set(toKick)];
  if (!uniqueToKick.length) {
    await sock.groupLeave(targetGroupJid).catch(() => {});
    return extra.reply('❌ No members to remove.');
  }
  await sock.sendMessage(targetGroupJid, {
    text: `☠️ *Kill GC* — removing *${uniqueToKick.length}* member(s). Goodbye! 👋`,
  });
  const result = await kickAll(sock, targetGroupJid, uniqueToKick);
  if (result.failed.length) {
    const remaining = result.failed.length;
    await extra.reply(
      `⚠️ Removed ${result.removed.length}/${uniqueToKick.length} member(s), but ${remaining} could not be removed. ` +
        'The bot will stay in the group so you can retry.',
    );
    return {
      removed: result.removed.length,
      failed: remaining,
    };
  }
  await sock.groupLeave(targetGroupJid);
  if (viaLink) {
    await sock.sendMessage(replyTo, {
      text: `✅ Kicked *${result.removed.length}* from *${meta.subject || targetGroupJid}* and left.`,
    });
  }
}

// Helpers for .le

// Helpers for .lo

function listofflineNormalizeJid(value) {
  if (typeof value !== 'string') return '';
  const jid = value.trim().toLowerCase();
  const at = jid.lastIndexOf('@');
  if (at <= 0) return '';
  const user = jid.slice(0, at).split(':')[0];
  const server = jid.slice(at + 1);
  return user && server ? `${user}@${server}` : '';
}

function listofflineParticipantJids(participant) {
  return [
    ...new Set(
      [
        participant?.id,
        participant?.jid,
        participant?.phoneNumber,
        participant?.pn,
        participant?.lid,
        participant?.userJid,
      ]
        .map(listofflineNormalizeJid)
        .filter(Boolean),
    ),
  ];
}

async function loadRosterAndPresence(sock, groupJid) {
  const metadata = await sock.groupMetadata(groupJid);
  if (!Array.isArray(metadata?.participants)) {
    throw new Error('WhatsApp did not return the group member list.');
  }
  const seen = new Set();
  const members = [];
  for (const participant of metadata.participants) {
    const ids = listofflineParticipantJids(participant);
    const jid = ids[0];
    if (!jid || seen.has(jid)) continue;
    seen.add(jid);
    members.push({
      jid,
      ids,
    });
  }
  if (!members.length) throw new Error('WhatsApp returned an empty group member list.');
  if (members.length && typeof sock.presenceSubscribe === 'function') {
    let next = 0;
    const worker = async () => {
      while (next < members.length) {
        const member = members[next++];
        try {
          await sock.presenceSubscribe(member.jid);
        } catch (_) {}
      }
    };
    await Promise.all(
      Array.from(
        {
          length: Math.min(20, members.length),
        },
        worker,
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  const presenceByJid = new Map();
  for (const [jid, state] of Object.entries(global.presenceStore || {})) {
    const key = listofflineNormalizeJid(jid);
    const current = presenceByJid.get(key);
    if (key && (!current || Number(state?.updatedAt || 0) >= Number(current?.updatedAt || 0))) {
      presenceByJid.set(key, state);
    }
  }
  return {
    metadata,
    members: members.map((member) => {
      const state =
        member.ids
          .map((id) => presenceByJid.get(id))
          .filter(Boolean)
          .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))[0] || null;
      const status = String(state?.status || '').toLowerCase();
      return {
        jid: member.jid,
        online: ['available', 'composing', 'recording', 'paused'].includes(status),
      };
    }),
  };
}

async function sendMemberPages(sock, msg, chatJid, title, members) {
  const PAGE_SIZE = Math.max(members.length, 1);
  const pageCount = Math.ceil(members.length / PAGE_SIZE);
  for (let offset = 0; offset < members.length; offset += PAGE_SIZE) {
    const page = members.slice(offset, offset + PAGE_SIZE);
    const lines = page.map((member, index) => {
      const number = offset + index + 1;
      const user = member.jid.split('@')[0];
      return `${number}. @${user}`;
    });
    const pageLabel =
      pageCount > 1 ? ` — page ${Math.floor(offset / PAGE_SIZE) + 1}/${pageCount}` : '';
    const text = `${title}${pageLabel}\n\n${lines.join('\n')}`;
    await sock.sendMessage(
      chatJid,
      {
        text,
        mentions: page.map((member) => member.jid),
      },
      {
        quoted: msg,
      },
    );
  }
}

// Helpers for .lio

const listonlineNormalizeJid = listofflineNormalizeJid;

function listonlineParticipantJids(participant) {
  return [
    ...new Set(
      [
        participant?.id,
        participant?.jid,
        participant?.phoneNumber,
        participant?.pn,
        participant?.lid,
        participant?.userJid,
      ]
        .map(listonlineNormalizeJid)
        .filter(Boolean),
    ),
  ];
}

async function listonlineLoadRosterAndPresence(sock, groupJid) {
  const metadata = await sock.groupMetadata(groupJid);
  if (!Array.isArray(metadata?.participants)) {
    throw new Error('WhatsApp did not return the group member list.');
  }
  const seen = new Set();
  const members = [];
  for (const participant of metadata.participants) {
    const ids = listonlineParticipantJids(participant);
    const jid = ids[0];
    if (!jid || seen.has(jid)) continue;
    seen.add(jid);
    members.push({
      jid,
      ids,
    });
  }
  if (!members.length) throw new Error('WhatsApp returned an empty group member list.');
  if (members.length && typeof sock.presenceSubscribe === 'function') {
    let next = 0;
    const worker = async () => {
      while (next < members.length) {
        const member = members[next++];
        try {
          await sock.presenceSubscribe(member.jid);
        } catch (_) {}
      }
    };
    await Promise.all(
      Array.from(
        {
          length: Math.min(20, members.length),
        },
        worker,
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  const presenceByJid = new Map();
  for (const [jid, state] of Object.entries(global.presenceStore || {})) {
    const key = listonlineNormalizeJid(jid);
    const current = presenceByJid.get(key);
    if (key && (!current || Number(state?.updatedAt || 0) >= Number(current?.updatedAt || 0))) {
      presenceByJid.set(key, state);
    }
  }
  return {
    metadata,
    members: members.map((member) => {
      const state =
        member.ids
          .map((id) => presenceByJid.get(id))
          .filter(Boolean)
          .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))[0] || null;
      const status = String(state?.status || '').toLowerCase();
      return {
        jid: member.jid,
        online: ['available', 'composing', 'recording', 'paused'].includes(status),
      };
    }),
  };
}

async function listonlineSendMemberPages(sock, msg, chatJid, title, members) {
  const PAGE_SIZE = 50;
  const pageCount = Math.ceil(members.length / PAGE_SIZE);
  for (let offset = 0; offset < members.length; offset += PAGE_SIZE) {
    const page = members.slice(offset, offset + PAGE_SIZE);
    const lines = page.map((member, index) => {
      const number = offset + index + 1;
      const user = member.jid.split('@')[0];
      return `${number}. @${user}`;
    });
    const pageLabel =
      pageCount > 1 ? ` — page ${Math.floor(offset / PAGE_SIZE) + 1}/${pageCount}` : '';
    const text = `${title}${pageLabel}\n\n${lines.join('\n')}`;
    await sock.sendMessage(
      chatJid,
      {
        text,
        mentions: page.map((member) => member.jid),
      },
      {
        quoted: msg,
      },
    );
  }
}

// Helpers for .lrs

// Helpers for .mute

/**
 * Mute Command
 *
 * .mute @user   — silences a specific user (bot deletes their messages automatically)
 * .mute         — (no mention) locks the entire group so only admins can talk
 */

const muteDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .per

// Helpers for .pro

/**
 * Promote Command - Make member admin
 */

const { findParticipant: promoteFindParticipant } = require(
  require('path').join(global.__CORE__, 'utils', 'jidHelper'),
);

// Helpers for .pa

// Helpers for .ra

// Helpers for .rw

/**
 * ResetWarn Command - Reset warnings for a user
 */

const resetwarnDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .sgd

// Set Group Description — sock.groupUpdateDescription

function getQuotedText(msg) {
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    null;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return '';
  return (
    quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    quoted.documentMessage?.caption ||
    ''
  ).trim();
}

// Helpers for .sgn

/**
 * Set Group Name — sock.groupUpdateSubject
 * Admin + bot-admin. Subject is capped at 100 chars (WhatsApp limit).
 */

const MAX_SUBJECT = 100;

// Helpers for .sg

/**
 * Set Goodbye - Customize goodbye message
 */

const setgoodbyeDb = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .ses

const setstickerDatabase = require(require('path').join(global.__CORE__, 'database'));

const setstickerValidActions = ['promote', 'demote', 'kick', 'warn', 'add', 'tagall', 'mute'];

const ACTION_DESC = {
  promote: 'Promotes the quoted member to admin',
  demote: 'Demotes the quoted admin to member',
  kick: 'Removes the quoted member from the group',
  warn: 'Warns the quoted member (kicks on max warns)',
  add: 'Re-adds the quoted member to the group',
  tagall: 'Tags all group members',
  mute: 'Mutes the quoted member (bot ignores them)',
};

// Keys that must be skipped when looking for the real message type
const SKIP_KEYS = ['messageContextInfo', 'protocolMessage', 'senderKeyDistributionMessage'];

const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
];

function resolveContent(message) {
  if (!message) return null;
  const keys = Object.keys(message).filter((k) => !SKIP_KEYS.includes(k));
  const top = keys[0];
  if (!top) return null;
  if (WRAPPERS.includes(top)) return message[top]?.message || null;
  return message;
}

function extractContextInfo(msg) {
  const content = resolveContent(msg.message);
  if (!content) return null;
  // Find the real message type, skipping protocol/meta keys
  const keys = Object.keys(content).filter((k) => !SKIP_KEYS.includes(k));
  const top = keys[0];
  if (!top) return null;
  return content[top]?.contextInfo || null;
}

function toBase64Hash(raw) {
  if (!raw) return null;
  if (Buffer.isBuffer(raw)) return raw.toString('base64');
  if (typeof raw === 'object') return Buffer.from(Object.values(raw)).toString('base64');
  return null;
}

// Helpers for .sw

/**
 * Set Welcome - Customize welcome message
 */

const setwelcomeDb = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .unm

/**
 * Unmute Command
 *
 * .unmute @user  — removes a user's mute so their messages stop being deleted
 * .unmute        — (no mention) reopens the group so all members can talk
 */

const unmuteDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .vcf

const { resolvePhone: vcfResolvePhone, preloadLidResolution: vcfPreloadLidResolution } = require(
  path.join(global.__ROOT__, 'utils', 'jidHelper'),
);

// Helpers for .warn

/**
 * Warn Command - Warn a user (groups + PM)
 * Group: removes user at max warnings
 * PM: blocks user at max warnings
 */

const warnDatabase = require(require('path').join(global.__CORE__, 'database'));

// Helpers for .autoapprove
//
// Per-group threshold auto-approval of pending join requests. The admin
// sets a number (e.g. .autoapprove set 100); nothing is approved while
// fewer than that many requests are pending. Once the pending count
// reaches the threshold, the oldest <threshold> requests are approved in
// one batch, and further batches follow while at least <threshold> are
// still pending. The threshold lives in the group's settings document
// (database.js `autoApproveThreshold`, 0 = off), so it survives restarts
// and rides the normal group-settings backup/remote sync.
//
// Trigger paths (all funnel into checkAutoApprove, which dedupes
// concurrent checks per group and enforces a cooldown, so the group is
// never polled in a busy loop):
//   1. 'group.join-request' socket event (registered in index.js, plus
//      harmless alias event names for forks). NOTE: stock Baileys only
//      emits this for the non-admin-add approval stub — a normal
//      invite-link join request may emit NO event at all, so this path
//      alone cannot be relied on.
//   2. Lightweight fallback on group message arrival and on
//      group-participants.update (handler.js) — a cached-threshold +
//      cooldown gate means disabled groups cost one Map lookup.
//   3. A 60s interval sweep in index.js that only visits groups with
//      the feature switched on (database.getAutoApproveGroups()). This
//      is the lifeline for a quiet group where requests accumulate with
//      no messages and no participant changes; it bypasses the normal
//      15s cooldown (it is already period-limited) but still respects
//      the longer error cooldown.
//   4. Immediately when an admin sets/changes the threshold.
//
// Every check that actually runs (threshold on, not cooldown-skipped)
// prints ONE short log line for live diagnosis, e.g.
//   [autoapprove] 1203...@g.us pending=2 threshold=2 approved=2 failed=0 remaining=0 source=sweep
//
// Approving here is exactly what .approve all / .acceptall do
// (groupRequestParticipantsUpdate 'approve'), just batched and delayed
// until the threshold is reached. It does not bypass join protections:
// approved members still arrive through group-participants.update
// action 'add', where handler.js runs antibot/antiforeign as usual.

const AUTOAPPROVE_MAX_THRESHOLD = 1024;
const autoApproveInFlight = new Map(); // groupId -> Promise<result>
const autoApproveLastCheck = new Map(); // groupId -> ms timestamp
const autoApproveErrorUntil = new Map(); // groupId -> ms timestamp
const autoApproveThresholdCache = new Map(); // groupId -> { threshold, expiresAt }

registerMemoryCleaner('admin-autoapprove', () => {
  let removed = trimMemoryMap(autoApproveThresholdCache, 500);
  removed += trimMemoryMap(autoApproveLastCheck, 500);
  removed += trimMemoryMap(autoApproveErrorUntil, 500);
  return removed;
});

const normalizeAutoApproveThreshold = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= AUTOAPPROVE_MAX_THRESHOLD ? n : 0;
};

const autoApproveCooldownMs = () =>
  memoryEnvInt('JUNE_AUTOAPPROVE_COOLDOWN_MS', 15000, { min: 0, max: 3600000 });
const autoApproveErrorCooldownMs = () =>
  memoryEnvInt('JUNE_AUTOAPPROVE_ERROR_COOLDOWN_MS', 300000, { min: 0, max: 86400000 });
const autoApproveMaxBatches = () =>
  memoryEnvInt('JUNE_AUTOAPPROVE_MAX_BATCHES', 20, { min: 1, max: 100 });

function getAutoApproveThreshold(groupId, { fresh = false } = {}) {
  const now = Date.now();
  const cached = autoApproveThresholdCache.get(groupId);
  if (!fresh && cached && cached.expiresAt > now) return cached.threshold;
  let threshold = 0;
  try {
    threshold = normalizeAutoApproveThreshold(
      database.getGroupSettings(groupId)?.autoApproveThreshold,
    );
  } catch (_) {
    // Database unavailable: treat as off for THIS call, but do not cache
    // the 0 — a transient read failure must not mute the triggers for
    // the whole 30s cache window.
    return 0;
  }
  autoApproveThresholdCache.set(groupId, { threshold, expiresAt: now + 30000 });
  trimMemoryMap(autoApproveThresholdCache, 1000);
  return threshold;
}

function setAutoApproveThreshold(groupId, threshold) {
  const value = normalizeAutoApproveThreshold(threshold);
  database.updateGroupSettings(groupId, { autoApproveThreshold: value });
  autoApproveThresholdCache.set(groupId, { threshold: value, expiresAt: Date.now() + 30000 });
  // Any (re)set is an admin saying "watch this group now": clear the
  // cooldowns so a stale error cooldown from before the set cannot
  // block the triggers that follow it.
  autoApproveLastCheck.delete(groupId);
  autoApproveErrorUntil.delete(groupId);
  return value;
}

// ── Pending-request list parsing (live-shape tolerant)
// Stock Baileys groupRequestParticipantsList() returns the raw stanza
// attrs: [{ jid, request_method, request_time }] where `jid` is a phone
// JID in phone-addressed groups and an @lid JID in LID-addressed ones.
// Forks vary: { id } / { participant } entries, bare JID strings,
// phoneNumber/pn + lid pairs (Baileys v7 participant style), and even
// non-array wrappers ({ participants: [...] }, { requests: [...] },
// { data: [...] }). All of those must count toward the threshold —
// treating a wrapper as "0 pending" is exactly how this feature can
// look dead live while unit mocks pass. Each row keeps a primary JID
// (phone JID preferred when the entry carries both identities) plus
// the alternate identity, so a refused approve can be retried once
// with the other form (some builds only accept the LID, others only
// the phone JID).
const AUTOAPPROVE_LIST_WRAPPER_KEYS = [
  'participants', 'requests', 'pending', 'pendingRequests',
  'data', 'results', 'items', 'list',
];

function unwrapAutoApprovePendingList(raw, depth = 0) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object' || depth > 3) return [];
  for (const key of AUTOAPPROVE_LIST_WRAPPER_KEYS) {
    if (Array.isArray(raw[key])) return raw[key];
    if (raw[key] && typeof raw[key] === 'object') {
      const nested = unwrapAutoApprovePendingList(raw[key], depth + 1);
      if (nested.length > 0) return nested;
    }
  }
  // Map-shaped reply ({ <jid>: { ... }, ... }): the values are the rows.
  const values = Object.values(raw).filter(
    (value) => value && typeof value === 'object',
  );
  return values.length > 0 ? values : [];
}

// One identity candidate -> clean JID or null. Accepts full JIDs
// (device suffix stripped), bare phone digits, and { user, server }
// objects. Group/newsletter JIDs are never a join requester.
function normalizeAutoApproveJid(value) {
  if (value && typeof value === 'object') {
    if (typeof value._serialized === 'string') value = value._serialized;
    else if (value.user && value.server) value = `${value.user}@${value.server}`;
    else return null;
  }
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!text) return null;
  if (!text.includes('@')) {
    const digits = text.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15
      ? `${digits}@s.whatsapp.net`
      : null;
  }
  const [userPart, serverPart] = text.split('@');
  const user = userPart.split(':')[0].trim();
  const server = String(serverPart || '').trim().toLowerCase();
  if (!user || !server || server === 'g.us' || server === 'broadcast') return null;
  return `${user}@${server}`;
}

function autoApproveRequestRow(request, index) {
  const candidates = [];
  const addCandidate = (value) => {
    const jid = normalizeAutoApproveJid(value);
    if (jid && !candidates.includes(jid)) candidates.push(jid);
  };
  if (typeof request === 'string' || typeof request === 'number') {
    addCandidate(request);
  } else if (request && typeof request === 'object') {
    // Phone identity first, then the generic id fields, then LID fields.
    for (const key of ['phoneNumber', 'phone_number', 'pn', 'participantPn', 'participant_pn']) {
      addCandidate(request[key]);
    }
    for (const key of ['jid', 'id', 'participant', 'user', 'author']) {
      addCandidate(request[key]);
    }
    for (const key of ['lid', 'participantLid', 'participant_lid']) {
      addCandidate(request[key]);
    }
  }
  if (candidates.length === 0) return null;
  const jid = candidates.find((c) => c.endsWith('@s.whatsapp.net')) || candidates[0];
  const altJid = candidates.find((c) => c !== jid) || null;
  const rawTime = Number(
    request?.request_time ?? request?.requestTime ?? request?.timestamp ??
    request?.requestedAt ?? request?.createdAt ?? request?.time ?? NaN,
  );
  return {
    jid,
    altJid,
    time: Number.isFinite(rawTime) && rawTime > 0 ? rawTime : null,
    index,
  };
}

// Pending join requests as rows { jid, altJid, time, index }, oldest
// first, deduped by either identity (the same person listed once by
// phone JID and once by LID is ONE pending request). Baileys builds
// differ on the timestamp field name (request_time / requestTime /
// timestamp, in seconds or ms); when no usable timestamp is present
// the API's own order is kept (stable sort).
function parseAutoApprovePending(raw) {
  const seen = new Set();
  const rows = [];
  unwrapAutoApprovePendingList(raw).forEach((request, index) => {
    const row = autoApproveRequestRow(request, index);
    if (!row) return;
    if (seen.has(row.jid) || (row.altJid && seen.has(row.altJid))) return;
    seen.add(row.jid);
    if (row.altJid) seen.add(row.altJid);
    rows.push(row);
  });
  rows.sort((a, b) => {
    if (a.time !== null && b.time !== null && a.time !== b.time) return a.time - b.time;
    return a.index - b.index;
  });
  return rows;
}

async function fetchAutoApprovePending(sock, groupId) {
  return parseAutoApprovePending(await sock.groupRequestParticipantsList(groupId));
}

// JIDs only — shared with .acceptall / .approve / .reject /
// .listrequests so every join-request command reads the same live
// shapes instead of only `request.jid` on a bare array.
async function fetchAutoApprovePendingJids(sock, groupId) {
  return (await fetchAutoApprovePending(sock, groupId)).map((row) => row.jid);
}

// ── Approve-result parsing
// groupRequestParticipantsUpdate does NOT throw for per-participant
// refusals: stock Baileys returns [{ jid, status }] with status the
// string '200' on success or the error code ('403', '409', ...) on
// failure. Counting the whole batch as approved (the old behaviour)
// sent a success notice for people who never joined. Forks may return
// numeric statuses, { error } fields, a single summary object, or
// nothing at all (treated as success, the historical contract).
function autoApproveStatusOk(status) {
  if (status === undefined || status === null || status === '') return true;
  if (status === true) return true;
  const text = String(status).trim().toLowerCase();
  return ['200', '201', '204', 'ok', 'success', 'approved', 'true'].includes(text);
}

function parseAutoApproveUpdateResult(result, batch) {
  const approved = [];
  const failed = [];
  if (result === undefined || result === null) {
    return { approved: [...batch], failed };
  }
  if (!Array.isArray(result)) {
    const status = result?.status ?? result?.error ?? result?.code;
    return autoApproveStatusOk(status)
      ? { approved: [...batch], failed }
      : { approved, failed: batch.map((row) => ({ row, status })) };
  }
  if (result.length === 0) return { approved: [...batch], failed };
  // Single summary entry with no JID: it speaks for the whole batch.
  if (
    result.length === 1 &&
    !normalizeAutoApproveJid(result[0]?.jid ?? result[0]?.id ?? result[0]?.participant)
  ) {
    const status = result[0]?.status ?? result[0]?.error ?? result[0]?.code;
    return autoApproveStatusOk(status)
      ? { approved: [...batch], failed }
      : { approved, failed: batch.map((row) => ({ row, status })) };
  }
  const byJid = new Map();
  for (const entry of result) {
    const entryJid = normalizeAutoApproveJid(
      entry?.jid ?? entry?.id ?? entry?.participant ?? entry?.phoneNumber ?? entry?.lid,
    );
    if (entryJid) byJid.set(entryJid, entry);
  }
  for (const row of batch) {
    const entry = byJid.get(row.jid) || (row.altJid ? byJid.get(row.altJid) : null);
    if (!entry) {
      // Not mentioned in a per-participant result: do not claim it.
      // The next check re-lists pending requests, so a fork that only
      // reports successes costs one delayed retry, never a false
      // "approved" notice.
      failed.push({ row, status: 'no-result' });
      continue;
    }
    const status = entry.status ?? entry.error ?? entry.code;
    if (autoApproveStatusOk(status)) approved.push(row);
    else failed.push({ row, status });
  }
  return { approved, failed };
}

// One threshold check for a group. Never throws; the result says what
// happened: { groupId, threshold, pending, approved, failed, batches,
// skipped?, error? }. `pending` is the count left after any approvals
// (failed rows are still pending). Concurrent calls for the same group
// share one in-flight check; non-forced calls inside the cooldown (or
// the longer error cooldown after an API failure, e.g. the bot is not
// a group admin) are skipped without touching WhatsApp. The interval
// sweep passes bypassCooldown: it is already period-limited, and a
// message-triggered check seconds earlier must not starve the one
// path a quiet group depends on (error cooldown still applies).
function checkAutoApprove(sock, groupId, opts = {}) {
  const base = { groupId, threshold: 0, pending: 0, approved: 0, failed: 0, batches: 0 };
  if (!groupId || !String(groupId).endsWith('@g.us')) {
    return Promise.resolve({ ...base, skipped: 'not-a-group' });
  }
  if (
    !sock ||
    typeof sock.groupRequestParticipantsList !== 'function' ||
    typeof sock.groupRequestParticipantsUpdate !== 'function'
  ) {
    return Promise.resolve({ ...base, skipped: 'unsupported' });
  }
  const threshold = opts.threshold !== undefined
    ? normalizeAutoApproveThreshold(opts.threshold)
    : getAutoApproveThreshold(groupId);
  if (threshold === 0) return Promise.resolve({ ...base, skipped: 'off' });

  const inFlight = autoApproveInFlight.get(groupId);
  if (inFlight) return inFlight;

  const now = Date.now();
  if (!opts.force) {
    if (now < (autoApproveErrorUntil.get(groupId) || 0)) {
      return Promise.resolve({ ...base, threshold, skipped: 'error-cooldown' });
    }
    const last = autoApproveLastCheck.get(groupId) || 0;
    if (!opts.bypassCooldown && now - last < autoApproveCooldownMs()) {
      return Promise.resolve({ ...base, threshold, skipped: 'cooldown' });
    }
  }
  autoApproveLastCheck.set(groupId, now);
  trimMemoryMap(autoApproveLastCheck, 1000);

  const run = (async () => {
    const result = { groupId, threshold, pending: 0, approved: 0, failed: 0, batches: 0 };
    let initialPending = 0;
    try {
      let pendingRows = await fetchAutoApprovePending(sock, groupId);
      initialPending = pendingRows.length;
      result.pending = pendingRows.length;
      let failedRows = [];
      while (
        pendingRows.length >= threshold &&
        result.batches < autoApproveMaxBatches()
      ) {
        // An admin may have switched it off (or changed it) mid-check.
        if (getAutoApproveThreshold(groupId, { fresh: true }) !== threshold) break;
        const batch = pendingRows.slice(0, threshold);
        pendingRows = pendingRows.slice(batch.length);
        let outcome = parseAutoApproveUpdateResult(
          await sock.groupRequestParticipantsUpdate(
            groupId, batch.map((row) => row.jid), 'approve',
          ),
          batch,
        );
        // One retry for refused rows that carry the other identity
        // (phone JID <-> LID): builds disagree on which form the
        // membership_requests_action stanza accepts.
        const retryable = outcome.failed.filter(({ row }) => row.altJid);
        if (retryable.length > 0) {
          const retryBatch = retryable.map(({ row }) => ({ ...row, jid: row.altJid, altJid: row.jid }));
          const retryOutcome = parseAutoApproveUpdateResult(
            await sock.groupRequestParticipantsUpdate(
              groupId, retryBatch.map((row) => row.jid), 'approve',
            ),
            retryBatch,
          );
          outcome = {
            approved: [...outcome.approved, ...retryOutcome.approved],
            failed: [
              ...outcome.failed.filter(({ row }) => !row.altJid),
              ...retryOutcome.failed,
            ],
          };
        }
        result.approved += outcome.approved.length;
        result.failed += outcome.failed.length;
        result.batches += 1;
        failedRows = [...failedRows, ...outcome.failed.map(({ row }) => row)];
        result.pending = pendingRows.length + failedRows.length;
        if (
          outcome.approved.length > 0 &&
          opts.notify !== false &&
          typeof sock.sendMessage === 'function'
        ) {
          try {
            await sock.sendMessage(groupId, {
              text:
                `✅ *AutoApprove:* *${outcome.approved.length}* approved.` +
                (outcome.failed.length > 0
                  ? `\n⚠️ *${outcome.failed.length}* refused, still pending.`
                  : result.pending > 0
                    ? `\n📋 *${result.pending}* still pending.`
                    : ''),
            });
          } catch (_) { /* approval already done; notice is best-effort */ }
        }
        // A batch where WhatsApp refused everyone is systemic (bot not
        // admin, wrong identity form, ...): stop instead of burning
        // the remaining batches on the same refusal. Partial success
        // continues with the next distinct batch; failed rows are set
        // aside and never re-batched inside this check.
        if (outcome.approved.length === 0 && outcome.failed.length > 0) break;
      }
      if (result.failed > 0) {
        // Refused rows stay pending; retry on a slower clock than the
        // sweep so a permanent refusal (already a member, blocked,
        // ...) is not re-attempted every minute, but never forever:
        // at most 2 minutes, and a re-set clears it immediately.
        const backoff = Math.min(autoApproveErrorCooldownMs(), 120000);
        if (backoff > 0) {
          autoApproveErrorUntil.set(groupId, Date.now() + backoff);
          trimMemoryMap(autoApproveErrorUntil, 1000);
        }
      } else {
        autoApproveErrorUntil.delete(groupId);
      }
      console.log(
        `[autoapprove] ${groupId} pending=${initialPending} threshold=${threshold} ` +
        `approved=${result.approved} failed=${result.failed} ` +
        `remaining=${result.pending} source=${opts.source || 'event'}`,
      );
      return result;
    } catch (error) {
      // Bot not admin / API refusal: one short log line, no group spam,
      // and the error cooldown keeps retries slow until it can succeed.
      autoApproveErrorUntil.set(groupId, Date.now() + autoApproveErrorCooldownMs());
      trimMemoryMap(autoApproveErrorUntil, 1000);
      console.error(
        `[autoapprove] check failed for ${groupId}: ${error?.message || error}`,
      );
      return { ...result, error: String(error?.message || error) };
    } finally {
      autoApproveInFlight.delete(groupId);
    }
  })();
  autoApproveInFlight.set(groupId, run);
  return run;
}

// Fire-and-forget entry for message/participant/event triggers. Returns
// the check promise (or null when clearly nothing to do) for tests.
function maybeCheckAutoApprove(sock, groupId, source = 'event') {
  try {
    if (!groupId || !String(groupId).endsWith('@g.us')) return null;
    if (getAutoApproveThreshold(groupId) === 0) return null;
    const promise = checkAutoApprove(sock, groupId, { source });
    promise.catch(() => {});
    return promise;
  } catch (_) {
    return null;
  }
}

// Interval sweep (index.js, 60s): only groups with a threshold set,
// checked one at a time so a big backlog never bursts the API. This is
// what approves in a quiet group — no messages, no participant
// changes, and (for invite-link requests) possibly no socket event.
async function checkAllAutoApproveGroups(sock) {
  let groups = [];
  try {
    groups = typeof database.getAutoApproveGroups === 'function'
      ? database.getAutoApproveGroups()
      : [];
  } catch (_) { groups = []; }
  const results = [];
  for (const entry of Array.isArray(groups) ? groups : []) {
    const groupId = typeof entry === 'string' ? entry : entry?.groupId;
    const threshold = normalizeAutoApproveThreshold(
      typeof entry === 'string' ? getAutoApproveThreshold(groupId, { fresh: true }) : entry?.threshold,
    );
    if (!groupId || threshold === 0) continue;
    autoApproveThresholdCache.set(groupId, {
      threshold,
      expiresAt: Date.now() + 30000,
    });
    results.push(await checkAutoApprove(sock, groupId, {
      source: 'sweep',
      bypassCooldown: true,
    }));
  }
  return results;
}

// Test seam: forget cooldowns/caches between scenarios.
function resetAutoApproveState() {
  autoApproveInFlight.clear();
  autoApproveLastCheck.clear();
  autoApproveErrorUntil.clear();
  autoApproveThresholdCache.clear();
}

// admin commands

const commands = [
  // ---- .acceptall (acc) ----
  {
    name: 'acceptall',
    aliases: ['acc', 'approveall', 'allaccept'],
    description: 'Accept all pending join requests in the group after confirmation',
    usage: '.acceptall confirm',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, reply, react } = extra;
      if (!isGroup) return reply('❌ This command only works in groups.');
      if (!isBotAdmin) return reply('❌ The bot must be an admin in this group.');
      if (!isAdmin && !isOwner)
        return reply('❌ Only a group admin or bot owner can use this command.');
      if (String(args?.[0] || '').toLowerCase() !== 'confirm') {
        return reply(
          '⚠️ This approves every pending join request. To confirm, run: *.acceptall confirm*',
        );
      }
      try {
        const jids = await fetchAutoApprovePendingJids(sock, from);
        if (jids.length === 0) return reply('📭 No pending join requests in this group.');
        await sock.groupRequestParticipantsUpdate(from, jids, 'approve');
        if (typeof react === 'function') {
          try {
            await react('✅');
          } catch (_) {
            /* reaction is optional */
          }
        }
        return reply(`✅ Successfully approved *${jids.length}* pending join request(s).`);
      } catch (error) {
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {
            /* reaction is optional */
          }
        }
        return reply('❌ Failed to accept the pending join requests. Please try again later.');
      }
    },
  },

  // ---- .add ----
  {
    name: 'add',
    aliases: ['addmember', 'adduser', 'inviteuser'],
    description: 'Add a member to the group by phone number',
    usage: '.add <number> e.g. .add 254798570132',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args || args.length === 0) {
          return extra.reply('📲 Please provide a phone number.\n\nExample: .add 254798570132');
        }
        const raw = args[0].replace(/[^0-9]/g, '');
        if (!raw || raw.length < 7) {
          return extra.reply('❌ Invalid phone number. Example: .add 254798570132');
        }
        const jid = `${raw}@s.whatsapp.net`;
        const result = await sock.groupParticipantsUpdate(extra.from, [jid], 'add');
        const status = result && result[0] && result[0].status;
        if (status === '200') {
          await sock.sendMessage(
            extra.from,
            {
              text: `✅ @${raw} has been added to the group!`,
              mentions: [jid],
            },
            {
              quoted: msg,
            },
          );
        } else if (status === '403') {
          await extra.reply(
            `❌ Cannot add @${raw} — their privacy settings prevent being added to groups.`,
          );
        } else if (status === '408') {
          await extra.reply(`❌ @${raw} is not registered on WhatsApp or the number is invalid.`);
        } else if (status === '409') {
          await extra.reply(`❌ @${raw} is already a member of this group.`);
        } else {
          await extra.reply(
            `❌ Failed to add ${raw}. Make sure the number is correct and I am an admin.`,
          );
        }
      } catch (error) {
        console.error('Add command error:', error);
        await extra.reply(
          '❌ Failed to add member. Make sure I am an admin and the number is valid.',
        );
      }
    },
  },

  // ---- .addmode (am) ----
  {
    name: 'addmode',
    aliases: ['am', 'memberaddmode', 'groupaddmode', 'memberadd'],
    description: 'Set who can add group members',
    usage: '.addmode admins|all',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, prefix, reply, react } = extra;
      if (!isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isBotAdmin) return reply('❌ Bot is not an admin in this group.');
      if (!isAdmin && !isOwner) {
        return reply('❌ You must be a group admin to change member-add mode.');
      }
      const option = (args || []).join(' ').trim().toLowerCase();
      const adminsOnly = ['admin', 'admins', 'admin_add'].includes(option);
      const allMembers = ['all', 'members', 'all_member_add'].includes(option);
      if (!adminsOnly && !allMembers) {
        const commandPrefix = prefix || '.';
        return reply(
          `👥 *Member Add Mode*\n\n` +
            `• \`${commandPrefix}addmode admins\` — only admins can add members\n` +
            `• \`${commandPrefix}addmode all\` — all members can add members`,
        );
      }
      const mode = adminsOnly ? 'admin_add' : 'all_member_add';
      try {
        await sock.groupMemberAddMode(from, mode);
      } catch (error) {
        console.error('[addmode] WhatsApp setting failed:', error?.message || error);
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        }
        return reply('❌ Failed to update member-add mode.');
      }
      try {
        database.updateGroupSettings(from, {
          memberAddMode: mode,
        });
      } catch (error) {
        console.error('[addmode] database persistence failed:', error?.message || error);
        return reply(
          '⚠️ WhatsApp changed the member-add mode, but the bot could not save it to the database.',
        );
      }
      if (typeof react === 'function') {
        try {
          await react('✅');
        } catch (_) {}
      }
      return reply(
        adminsOnly
          ? '✅ Only *admins* can now add members. This setting was saved to the database.'
          : '✅ *All members* can now add members. This setting was saved to the database.',
      );
    },
  },

  // ---- .all ----
  {
    name: 'all',
    aliases: ['tag-all', 'alltag', 'tagmembers'],
    description: 'Tag all members in the group',
    usage: '.all [message] | @all [message]',
    adminOnly: false,
    botAdminNeeded: false,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const { from, groupMetadata, reply } = extra;
        const participants = (groupMetadata?.participants || []).map((p) => p.id).filter(Boolean);
        if (!participants.length) return reply('⚠️ Could not fetch group members.');
        const customMsg = args.join(' ').trim();
        const divider = '━━━━━━━━━━━━━━━━━━━━';
        // Build the mention list text
        const mentionLines = participants
          .map((jid) => `@${jid.split('@')[0].split(':')[0]}`)
          .join('  ');
        // Check for a quoted message to forward
        const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
        const quotedMsg = ctxInfo?.quotedMessage;
        if (quotedMsg) {
          const quotedText =
            quotedMsg.conversation ||
            quotedMsg.extendedTextMessage?.text ||
            quotedMsg.imageMessage?.caption ||
            quotedMsg.videoMessage?.caption ||
            '';
          const text =
            `📢 *TAG ALL*\n${divider}\n` +
            (customMsg ? `💬 ${customMsg}\n\n` : '') +
            (quotedText ? `📝 ${quotedText}\n\n` : '') +
            `${divider}\n${mentionLines}`;
          await sock.sendMessage(
            from,
            {
              text,
              mentions: participants,
            },
            {
              quoted: msg,
            },
          );
          return;
        }
        const text =
          `📢 *TAG ALL*\n${divider}\n` +
          (customMsg ? `💬 ${customMsg}\n\n` : '') +
          `${divider}\n${mentionLines}`;
        await sock.sendMessage(
          from,
          {
            text,
            mentions: participants,
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[ALL] error:', err.message);
        await extra.reply('❌ Failed to tag all members.');
      }
    },
  },

  // ---- .antiall (aa) ----
  {
    name: 'antiall',
    aliases: ['aa', 'lockdown', 'noall', 'stopall'],
    description: 'Lock group messages from non-admin members',
    usage: '.antiall on | off | status',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, reply } = extra;
      const prefix = extra.prefix || '.';
      const sub = (args?.[0] || 'status').toLowerCase();
      if (!extra.isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command can only be used in a group.');
      }
      if (!extra.isAdmin && !extra.isOwner) {
        return reply('❌ Only a group admin or bot owner can change Anti-All settings.');
      }
      if (!['on', 'off', 'status'].includes(sub)) {
        return reply(`⚠️ Usage: ${prefix}antiall on | off | status`);
      }
      try {
        const enabled = database.getGroupSettings(from).antiall === true;
        if (sub === 'status') {
          return reply(
            `🔒 *Anti-All*\nStatus: ${enabled ? '🟢 ON' : '🔴 OFF'}\n\n` +
              `*Usage:*\n` +
              `• \`${prefix}antiall on\` — lock messages from non-admin members\n` +
              `• \`${prefix}antiall off\` — unlock the group`,
          );
        }
        if (sub === 'on') {
          if (!extra.isBotAdmin) {
            return reply(
              '❌ I need to be a group admin to delete messages. Make me an admin before enabling Anti-All.',
            );
          }
          database.updateGroupSettings(from, {
            antiall: true,
          });
          return reply(
            `✅ *Anti-All ENABLED.* Messages from non-admin members will be deleted while this is on. Group admins and the bot owner are exempt. Use \`${prefix}antiall off\` to unlock.`,
          );
        }
        database.updateGroupSettings(from, {
          antiall: false,
        });
        return reply(
          '❎ *Anti-All DISABLED.* Group messages are no longer restricted by Anti-All.',
        );
      } catch (error) {
        console.error('[antiall] settings update failed:', error.message || error);
        return reply('❌ Could not read or update Anti-All settings. Please try again later.');
      }
    },
  },

  // ---- .antiaudio (ana) ----
  {
    name: 'antiaudio',
    aliases: ['ana', 'antivoice', 'antivn', 'noaudio'],
    description: 'Block audio/voice notes in group (delete/warn/kick)',
    usage: '.antiaudio <on/off/set/get>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const settings = antiaudioDatabase.getGroupSettings(extra.from);
        const current = settings.antiaudio ? 'ON' : 'OFF';
        const action = settings.antiaudioAction || 'delete';
        if (!args[0]) {
          return extra.reply(
            `🔇 *Anti Audio*\n━━━━━━━━━━━━━━━\n\n` +
              `📌 Status: *${current}*\n` +
              `⚡ Action: *${action}*\n\n` +
              `*Usage:*\n` +
              `  .antiaudio on\n` +
              `  .antiaudio off\n` +
              `  .antiaudio set delete\n` +
              `  .antiaudio set warn\n` +
              `  .antiaudio set kick\n` +
              `  .antiaudio get`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (settings.antiaudio) return extra.reply('🔇 *Anti Audio is already ON*');
          antiaudioDatabase.updateGroupSettings(extra.from, {
            antiaudio: true,
          });
          return extra.reply(`🔇 *Anti Audio turned ON*\n⚡ Action: *${action}*`);
        }
        if (opt === 'off') {
          antiaudioDatabase.updateGroupSettings(extra.from, {
            antiaudio: false,
          });
          return extra.reply('🔇 *Anti Audio turned OFF*');
        }
        if (opt === 'set') {
          if (!args[1]) return extra.reply('⚠️ Use: .antiaudio set delete/warn/kick');
          const a = args[1].toLowerCase();
          if (!['delete', 'warn', 'kick'].includes(a))
            return extra.reply('❌ Choose: delete, warn, or kick');
          antiaudioDatabase.updateGroupSettings(extra.from, {
            antiaudioAction: a,
            antiaudio: true,
          });
          return extra.reply(`🔇 *Anti Audio action set to ${a}*`);
        }
        if (opt === 'get') {
          return extra.reply(
            `🔇 *Anti Audio Config*\n📌 Status: *${current}*\n⚡ Action: *${action}*`,
          );
        }
        return extra.reply('⚠️ Use .antiaudio for usage info.');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antibadword (abw) ----
  {
    name: 'antibadword',
    aliases: ['abw', 'badword', 'nobadword'],
    description: 'Filter bad/offensive words in group with kick, delete, or warn action',
    usage: '.antibadword <on/off/set/list/add/delete>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const { from, reply } = extra;
        if (!args[0]) {
          const settings = antibadwordDatabase.getGroupSettings(from);
          const status = settings.antibadword ? 'ON' : 'OFF';
          const action = settings.antibadwordAction || 'warn';
          const words = antibadwordDatabase.getBadWords(from);
          return reply(
            `🤬 *AntiBadWord Status*\n\n` +
              `Status: *${status}*\n` +
              `Action: *${action}*\n` +
              `Bad Words: *${words.length}* word(s)\n\n` +
              `*Usage:*\n` +
              `  .antibadword on\n` +
              `  .antibadword off\n` +
              `  .antibadword set <kick|delete|warn>\n` +
              `  .antibadword add <word>\n` +
              `  .antibadword delete <word>\n` +
              `  .antibadword list`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (antibadwordDatabase.getGroupSettings(from).antibadword) {
            return reply('*AntiBadWord is already ON*');
          }
          antibadwordDatabase.updateGroupSettings(from, {
            antibadword: true,
          });
          return reply('✅ *AntiBadWord has been turned ON*');
        }
        if (opt === 'off') {
          antibadwordDatabase.updateGroupSettings(from, {
            antibadword: false,
          });
          return reply('❌ *AntiBadWord has been turned OFF*');
        }
        if (opt === 'set') {
          if (!args[1]) {
            return reply('*Please specify an action:*\n.antibadword set kick | delete | warn');
          }
          const action = args[1].toLowerCase();
          if (!['kick', 'delete', 'warn'].includes(action)) {
            return reply('*Invalid action.* Choose one of: kick, delete, warn');
          }
          antibadwordDatabase.updateGroupSettings(from, {
            antibadwordAction: action,
            antibadword: true,
          });
          return reply(`✅ *AntiBadWord action set to* _${action}_ *(and turned ON)*`);
        }
        if (opt === 'add') {
          if (!args[1]) {
            return reply('*Please specify a word to add.*\nExample: .antibadword add fuck');
          }
          const word = args[1].toLowerCase().trim();
          const added = antibadwordDatabase.addBadWord(from, word);
          if (added) {
            return reply(`✅ *"${word}"* has been added to the bad words list.`);
          }
          return reply(`⚠️ *"${word}"* is already in the bad words list.`);
        }
        if (opt === 'delete' || opt === 'remove') {
          if (!args[1]) {
            return reply('*Please specify a word to remove.*\nExample: .antibadword delete fuck');
          }
          const word = args[1].toLowerCase().trim();
          const removed = antibadwordDatabase.removeBadWord(from, word);
          if (removed) {
            return reply(`✅ *"${word}"* has been removed from the bad words list.`);
          }
          return reply(`⚠️ *"${word}"* was not found in the bad words list.`);
        }
        if (opt === 'list') {
          const words = antibadwordDatabase.getBadWords(from);
          if (!words.length) {
            return reply('📋 *Bad Words List is empty.*\nAdd words using: .antibadword add <word>');
          }
          return reply(
            `📋 *Bad Words List (${words.length})*\n\n` +
              words.map((w, i) => `${i + 1}. ${w}`).join('\n') +
              `\n\nRemove with: .antibadword delete <word>`,
          );
        }
        return reply('⚠️ Unknown option. Use *.antibadword* to see usage.');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antibot (ab) ----
  {
    name: 'antibot',
    aliases: ['ab', 'nobot', 'botblock', 'stopbot'],
    description: 'Auto-kick suspected bot/agent accounts from the group',
    usage: '.antibot on | off | status',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    // ── On group join
    async handleGroupJoin(sock, from, participant) {
      try {
        const gs = antibotDatabase.getGroupSettings(from);
        if (!gs.antibot) return;
        // Never kick the bot itself
        const selfJid = getBotJid(sock);
        if (selfJid && participant.split('@')[0] === selfJid.split('@')[0]) return;
        const detected = await isSuspectedBot(sock, participant, null);
        if (!detected) return;
        await sock.groupParticipantsUpdate(from, [participant], 'remove');
        await sock.sendMessage(from, {
          text:
            `🤖 *AntiBot* — Auto-kicked *@${participant.split('@')[0]}*\n` +
            `📌 Reason: Detected as a bot/agent account on join.`,
          mentions: [participant],
        });
      } catch (e) {
        console.error('[ANTIBOT] handleGroupJoin error:', e.message);
      }
    },
    // ── On message
    async handleMessage(sock, msg, groupMetadata) {
      try {
        if (!msg?.key || !msg.message) return;
        const from = msg.key.remoteJid;
        if (!from?.endsWith('@g.us')) return;
        const gs = antibotDatabase.getGroupSettings(from);
        if (!gs.antibot) return;
        // Skip own messages
        if (msg.key.fromMe) return;
        const sender = msg.key.participant || msg.key.remoteJid;
        if (!sender) return;
        // Never kick the bot itself
        const selfJid = getBotJid(sock);
        if (selfJid && sender.split('@')[0] === selfJid.split('@')[0]) return;
        // Exempt owner
        const senderNum = sender.split('@')[0].split(':')[0];
        if (antibotDatabase.getOwners()?.some((o) => o.replace(/\D/g, '') === senderNum)) return;
        // Exempt admins (LID-aware check)
        const participants = groupMetadata?.participants || [];
        if (isParticipantAdmin(participants, sender)) return;
        const pushName = msg.pushName || '';
        const detected = await isSuspectedBot(sock, sender, pushName);
        if (!detected) return;
        await sock.groupParticipantsUpdate(from, [sender], 'remove');
        await sock.sendMessage(from, {
          text:
            `🤖 *AntiBot* — Auto-kicked *@${senderNum}*\n` +
            `📌 Reason: Detected as a bot/agent account via message.`,
          mentions: [sender],
        });
      } catch (e) {
        console.error('[ANTIBOT] handleMessage error:', e.message);
      }
    },
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      const sub = (args[0] || '').toLowerCase();
      const gs = antibotDatabase.getGroupSettings(from);
      if (!sub || sub === 'status') {
        return reply(
          `🤖 *AntiBot Settings*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.antibot ? '✅ ON' : '❌ OFF'}*\n\n` +
            `*Detection methods:*\n` +
            `  • WhatsApp API agent JIDs (@hosted.lid / @hosted)\n` +
            `  • Name keyword matching (bot, ai, assistant, robot…)\n` +
            `  • Profile bio scanning\n\n` +
            `*Commands:*\n` +
            `  .antibot on      — enable\n` +
            `  .antibot off     — disable\n` +
            `  .antibot status  — show this panel\n\n` +
            `_Admins and bot owner are always exempt._`,
        );
      }
      if (sub === 'on') {
        if (gs.antibot) return reply('🤖 AntiBot is already *ON*.');
        antibotDatabase.updateGroupSettings(from, {
          antibot: true,
        });
        await react('✅');
        return reply(
          '🤖 *AntiBot* turned *ON*.\nSuspected bot accounts will be auto-kicked on join or message.',
        );
      }
      if (sub === 'off') {
        antibotDatabase.updateGroupSettings(from, {
          antibot: false,
        });
        await react('❌');
        return reply('🤖 *AntiBot* turned *OFF*.');
      }
      return reply('⚠️ Unknown option. Use .antibot for help.');
    },
  },

  // ---- .anticontact (anc) ----
  {
    name: 'anticontact',
    aliases: ['anc', 'nocontact', 'anticard', 'stopcontact'],
    description: 'Block contact cards shared in group (delete/warn/kick)',
    usage: '.anticontact on | off | action delete|warn|kick',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = anticontactDatabase.getGroupSettings(from);
      const sub = (args[0] || '').toLowerCase();
      if (!sub) {
        const action = gs.anticontactAction || 'delete';
        return reply(
          `📇 *Anti-Contact Settings*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.anticontact ? '✅ ON' : '❌ OFF'}*\n` +
            `⚡ Action: *${action}*\n\n` +
            `*Commands:*\n` +
            `  .anticontact on               — enable\n` +
            `  .anticontact off              — disable\n` +
            `  .anticontact action delete    — silently delete contact cards\n` +
            `  .anticontact action warn      — warn; kick at max warnings\n` +
            `  .anticontact action kick      — immediately kick sender\n\n` +
            `_Admins and bot owner are always exempt._`,
        );
      }
      if (sub === 'on') {
        anticontactDatabase.updateGroupSettings(from, {
          anticontact: true,
        });
        const action = gs.anticontactAction || 'delete';
        return reply(
          `✅ *Anti-Contact* enabled.\nAction: *${action}*.\n_Contact cards sent by non-admins will be ${action}d._`,
        );
      }
      if (sub === 'off') {
        anticontactDatabase.updateGroupSettings(from, {
          anticontact: false,
        });
        return reply('❌ *Anti-Contact* disabled.');
      }
      if (sub === 'action') {
        const act = (args[1] || '').toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(act)) {
          return reply('⚠️ Valid actions: delete | warn | kick');
        }
        anticontactDatabase.updateGroupSettings(from, {
          anticontactAction: act,
        });
        return reply(`✅ Anti-Contact action set to *${act}*.`);
      }
      return reply('⚠️ Unknown option. Use .anticontact for help.');
    },
  },

  // ---- .antidemote (ad) ----
  {
    name: 'antidemote',
    aliases: ['ad', 'antidm', 'nodemote'],
    description: 'Block unauthorized admin demotions with configurable action',
    usage: '.antidemote on | revert | kick | demote | off',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    handleDemote,
    botCorrecting,
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      const sub = args[0]?.toLowerCase();
      const settings = antidemoteDatabase.getGroupSettings(from);
      const enabled = !!settings.antidemote;
      const action = settings.antidemoteAction || 'revert';
      const actionLabel = {
        revert: '🔄 Revert — restore the demoted admin',
        kick: '🚫 Kick — remove both parties from group',
        demote: '⬇️ Demote — demote the demoter',
      };
      if (!sub) {
        return reply(
          `🛡️ *AntiDemote*\n\n` +
            `Status: *${enabled ? '✅ ON' : '❌ OFF'}*\n` +
            `Action: *${enabled ? actionLabel[action] || action : '—'}*\n\n` +
            `Catches unauthorized demotions and acts on both parties.\n\n` +
            `*Options:*\n` +
            `  .antidemote revert  — restore the demoted admin\n` +
            `  .antidemote kick    — kick both demoter + demoted\n` +
            `  .antidemote demote  — demote the demoter\n` +
            `  .antidemote on      — enable (default: revert)\n` +
            `  .antidemote off     — disable`,
        );
      }
      if (sub === 'on') {
        antidemoteDatabase.updateGroupSettings(from, {
          antidemote: true,
        });
        await react('✅');
        return reply(`🛡️ *AntiDemote enabled* — action: *${actionLabel[action] || action}*`);
      }
      if (sub === 'off') {
        antidemoteDatabase.updateGroupSettings(from, {
          antidemote: false,
        });
        await react('✅');
        return reply(`🛡️ *AntiDemote disabled.*`);
      }
      if (['revert', 'kick', 'demote'].includes(sub)) {
        antidemoteDatabase.updateGroupSettings(from, {
          antidemote: true,
          antidemoteAction: sub,
        });
        await react('✅');
        return reply(`🛡️ *AntiDemote enabled*\n${actionLabel[sub]}`);
      }
      return reply(`❌ Usage: .antidemote on | revert | kick | demote | off`);
    },
  },

  // ---- .antiforward (anf) ----
  {
    name: 'antiforward',
    aliases: ['anf', 'noforward', 'antiforw', 'forwardprotect', 'stopforward'],
    description: 'Prevent non-admins from forwarding messages in the group',
    usage: '.antiforward on/off/action/warns',
    adminOnly: true,
    groupOnly: true,
    handleAntiforward,
    async execute(sock, msg, args, extra) {
      try {
        const { from, reply, react } = extra;
        const sub = (args[0] || '').toLowerCase();
        const settings = antiforwardDatabase.getAntiforwardSettings(from);
        // ─── Status (no args) ───
        if (!sub) {
          return reply(
            `AntiForward: ${settings.antiforward ? 'ON' : 'OFF'} (${settings.antiforwardAction}, ${settings.antiforwardMaxWarnings} warns)\n` +
              `.antiforward on/off/action <delete|warn|kick>/warns <n>`,
          );
        }
        // ─── ON ───
        if (sub === 'on') {
          if (settings.antiforward) return react('❌');
          antiforwardDatabase.updateAntiforwardSettings(
            from,
            true,
            'delete',
            settings.antiforwardMaxWarnings,
          );
          return react('✅');
        }
        // ─── OFF ───
        if (sub === 'off') {
          if (!settings.antiforward) return react('❌');
          antiforwardDatabase.updateAntiforwardSettings(
            from,
            false,
            settings.antiforwardAction,
            settings.antiforwardMaxWarnings,
          );
          return react('✅');
        }
        // ─── action ───
        if (sub === 'action') {
          const newAction = (args[1] || '').toLowerCase();
          if (!['delete', 'warn', 'kick'].includes(newAction)) return react('❌');
          antiforwardDatabase.updateAntiforwardSettings(
            from,
            settings.antiforward,
            newAction,
            settings.antiforwardMaxWarnings,
          );
          return react('✅');
        }
        // ─── warns ───
        if (sub === 'warns' || sub === 'warnings') {
          const num = parseInt(args[1], 10);
          if (isNaN(num) || num < 1) return react('❌');
          antiforwardDatabase.updateAntiforwardSettings(
            from,
            settings.antiforward,
            settings.antiforwardAction,
            num,
          );
          return react('✅');
        }
        return react('❌');
      } catch (e) {
        console.error('[antiforward]', e.message);
        return extra.react('❌');
      }
    },
  },

  // ---- .antigif (ag) ----
  {
    name: 'antigif',
    aliases: ['ag', 'nogif', 'blockgif', 'stopgif'],
    description: 'Block GIFs in group (delete/warn/kick)',
    usage: '.antigif on | off | action delete|warn|kick',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = antigifDatabase.getGroupSettings(from);
      const sub = (args[0] || '').toLowerCase();
      if (!sub) {
        const action = gs.antigifAction || 'delete';
        return reply(
          `🎞️ *Anti-GIF Settings*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.antigif ? '✅ ON' : '❌ OFF'}*\n` +
            `⚡ Action: *${action}*\n\n` +
            `*Commands:*\n` +
            `  .antigif on               — enable\n` +
            `  .antigif off              — disable\n` +
            `  .antigif action delete    — silently delete GIFs\n` +
            `  .antigif action warn      — warn; kick at max warnings\n` +
            `  .antigif action kick      — immediately kick sender\n\n` +
            `_Admins and bot owner are always exempt._`,
        );
      }
      if (sub === 'on') {
        antigifDatabase.updateGroupSettings(from, {
          antigif: true,
        });
        const action = gs.antigifAction || 'delete';
        return reply(
          `✅ *Anti-GIF* enabled.\nAction: *${action}*.\n_GIFs sent by non-admins will be ${action}d._`,
        );
      }
      if (sub === 'off') {
        antigifDatabase.updateGroupSettings(from, {
          antigif: false,
        });
        return reply('❌ *Anti-GIF* disabled.');
      }
      if (sub === 'action') {
        const act = (args[1] || '').toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(act)) {
          return reply('⚠️ Valid actions: delete | warn | kick');
        }
        antigifDatabase.updateGroupSettings(from, {
          antigifAction: act,
        });
        return reply(`✅ Anti-GIF action set to *${act}*.`);
      }
      return reply('⚠️ Unknown option. Use .antigif for help.');
    },
  },

  // ---- .antigroupcall (agc) ----
  {
    name: 'antigroupcall',
    aliases: ['agc', 'agcall', 'groupcall', 'nogroupcall'],
    description: 'Protect this group from WhatsApp group calls',
    usage: '.antigroupcall kick | warn | decline | on | off',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const option = String(args?.[0] || '')
        .trim()
        .toLowerCase();
      const settings = database.getGroupSettings(extra.from);
      if (!option || option === 'status') {
        return extra.reply(
          `📵 *Anti-Group-Call: ${settings.antigroupcall ? 'ON' : 'OFF'}*\n` +
            `Action: *${settings.antigroupcallAction || 'decline'}*\n\n` +
            'Usage: `.antigroupcall kick | warn | decline | on | off`',
        );
      }
      if (option === 'off') {
        database.updateGroupSettings(extra.from, {
          antigroupcall: false,
        });
        return extra.reply('✅ Anti-group-call protection is now *OFF*.');
      }
      const action = option === 'on' ? 'decline' : option;
      if (!ACTIONS.has(action)) {
        return extra.reply('⚠️ Choose: `kick`, `warn`, `decline`, `on`, or `off`.');
      }
      database.updateGroupSettings(extra.from, {
        antigroupcall: true,
        antigroupcallAction: action,
      });
      const labels = {
        kick: 'decline the call and remove the caller',
        warn: 'decline the call and warn the caller',
        decline: 'decline the call only',
      };
      return extra.reply(
        `✅ Anti-group-call protection is *ON*.\nAction: *${action}* — will ${labels[action]}.`,
      );
    },
  },

  // ---- .antigroupmention (agm) ----
  {
    name: 'antigroupmention',
    aliases: ['agm', 'nogroupmention', 'stopgroupmention'],
    description: 'Configure antigroupmention protection (delete/kick)',
    usage: '.antigroupmention <on/off/set/get>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args[0]) {
          const settings = antigroupmentionDatabase.getGroupSettings(extra.from);
          const status = settings.antigroupmention ? 'ON' : 'OFF';
          const action = settings.antigroupmentionAction || 'delete';
          return extra.reply(
            `📌 *Anti-Group Mention Status*\n\n` +
              `Status: *${status}*\n` +
              `Action: *${action}*\n\n` +
              `Usage:\n` +
              `  .antigroupmention on\n` +
              `  .antigroupmention off\n` +
              `  .antigroupmention set delete | warn | kick\n` +
              `  .antigroupmention get\n\n` +
              `_Detects when someone shares a status that mentions this group and takes the configured action._`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (antigroupmentionDatabase.getGroupSettings(extra.from).antigroupmention) {
            return extra.reply('*Antigroupmention is already on*');
          }
          antigroupmentionDatabase.updateGroupSettings(extra.from, {
            antigroupmention: true,
          });
          return extra.reply('*Antigroupmention has been turned ON*');
        }
        if (opt === 'off') {
          antigroupmentionDatabase.updateGroupSettings(extra.from, {
            antigroupmention: false,
          });
          return extra.reply('*Antigroupmention has been turned OFF*');
        }
        if (opt === 'set') {
          if (args.length < 2) {
            return extra.reply('*Please specify an action: .antigroupmention set delete | kick*');
          }
          const setAction = args[1].toLowerCase();
          if (!['delete', 'kick', 'warn'].includes(setAction)) {
            return extra.reply('*Invalid action. Choose delete, warn or kick.*');
          }
          antigroupmentionDatabase.updateGroupSettings(extra.from, {
            antigroupmentionAction: setAction,
            antigroupmention: true,
          });
          return extra.reply(`*Antigroupmention action set to ${setAction}*`);
        }
        if (opt === 'get') {
          const settings = antigroupmentionDatabase.getGroupSettings(extra.from);
          const status = settings.antigroupmention ? 'ON' : 'OFF';
          const action = settings.antigroupmentionAction || 'delete';
          return extra.reply(
            `*Antigroupmention Configuration:*\nStatus: ${status}\nAction: ${action}`,
          );
        }
        return extra.reply('*Use .antigroupmention for usage.*');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antigroupstatus (ags) ----
  {
    name: 'antigroupstatus',
    aliases: ['ags', 'antigstatus', 'antigrouppost', 'nogroupstatus'],
    description: 'Protect the group from non-admin status posts (delete, warn, or kick)',
    usage: '.antigroupstatus on | off | set delete|warn|kick | get',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args = [], extra = {}) {
      const groupJid = extra.from;
      if (!groupJid) return extra.reply('❌ Could not identify this group.');
      const command = String(args[0] || 'get')
        .trim()
        .toLowerCase();
      if (command === 'get' || command === 'status' || command === 'help') {
        return extra.reply(configurationText(groupJid));
      }
      if (command === 'on') {
        antigroupstatusDatabase.updateGroupSettings(groupJid, {
          antigroupstatus: true,
        });
        return extra.reply('✅ Anti-group-status protection is ON.');
      }
      if (command === 'off') {
        antigroupstatusDatabase.updateGroupSettings(groupJid, {
          antigroupstatus: false,
        });
        return extra.reply('✅ Anti-group-status protection is OFF.');
      }
      if (command === 'set') {
        const action = String(args[1] || '')
          .trim()
          .toLowerCase();
        if (!VALID_ACTIONS.has(action)) {
          return extra.reply(
            '⚠️ Choose an action: `.antigroupstatus set delete`, `warn`, or `kick`.',
          );
        }
        antigroupstatusDatabase.updateGroupSettings(groupJid, {
          antigroupstatus: true,
          antigroupstatusAction: action,
        });
        const detail =
          action === 'warn'
            ? 'Posts will be deleted and members warned; reaching the warning limit removes them.'
            : action === 'kick'
              ? 'Posts will be deleted and the member removed immediately.'
              : 'Posts will be deleted; no warning or removal is applied.';
        return extra.reply(
          `✅ Anti-group-status action set to *${action}* and protection turned ON.\n${detail}`,
        );
      }
      return extra.reply('⚠️ Use `.antigroupstatus on`, `off`, `set delete|warn|kick`, or `get`.');
    },
  },

  // ---- .antiimage (ai) ----
  {
    name: 'antiimage',
    aliases: ['ai', 'antiphoto', 'antiimg', 'noimage'],
    description: 'Block images in group (delete/warn/kick)',
    usage: '.antiimage <on/off/set/get>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const settings = antiimageDatabase.getGroupSettings(extra.from);
        const current = settings.antiimage ? 'ON' : 'OFF';
        const action = settings.antiimageAction || 'delete';
        if (!args[0]) {
          return extra.reply(
            `🖼️ *Anti Image*\n━━━━━━━━━━━━━━━\n\n` +
              `📌 Status: *${current}*\n` +
              `⚡ Action: *${action}*\n\n` +
              `*Usage:*\n` +
              `  .antiimage on\n` +
              `  .antiimage off\n` +
              `  .antiimage set delete\n` +
              `  .antiimage set warn\n` +
              `  .antiimage set kick\n` +
              `  .antiimage get`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (settings.antiimage) return extra.reply('🖼️ *Anti Image is already ON*');
          antiimageDatabase.updateGroupSettings(extra.from, {
            antiimage: true,
          });
          return extra.reply(`🖼️ *Anti Image turned ON*\n⚡ Action: *${action}*`);
        }
        if (opt === 'off') {
          antiimageDatabase.updateGroupSettings(extra.from, {
            antiimage: false,
          });
          return extra.reply('🖼️ *Anti Image turned OFF*');
        }
        if (opt === 'set') {
          if (!args[1]) return extra.reply('⚠️ Use: .antiimage set delete/warn/kick');
          const a = args[1].toLowerCase();
          if (!['delete', 'warn', 'kick'].includes(a))
            return extra.reply('❌ Choose: delete, warn, or kick');
          antiimageDatabase.updateGroupSettings(extra.from, {
            antiimageAction: a,
            antiimage: true,
          });
          return extra.reply(`🖼️ *Anti Image action set to ${a}*`);
        }
        if (opt === 'get') {
          return extra.reply(
            `🖼️ *Anti Image Config*\n📌 Status: *${current}*\n⚡ Action: *${action}*`,
          );
        }
        return extra.reply('⚠️ Use .antiimage for usage info.');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antikickall (aka) ----
  {
    name: 'antikickall',
    aliases: ['aka', 'antikick', 'protectgroup', 'groupprotect', 'nokickall'],
    description:
      'Block anyone from running group-destruction commands (kickall, removeall, killgroup...)',
    usage: '.antikickall on | off | status',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    BLOCKED_CMDS,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = antikickallDatabase.getGroupSettings(from);
      const sub = (args[0] || '').toLowerCase();
      const blockedList = [...BLOCKED_CMDS].map((c) => `  • .${c}`).join('\n');
      if (!sub || sub === 'status') {
        return reply(
          `🛡️ *Anti-KickAll Protection*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.antikickall ? '✅ ON' : '❌ OFF'}*\n\n` +
            `*Blocked commands:*\n${blockedList}\n\n` +
            `*Punishment on attempt:*\n` +
            `  🗑️ Message deleted\n` +
            `  ⬇️ Demoted (if admin)\n` +
            `  ⚠️ Warning issued\n` +
            `  🚫 Kicked from group\n\n` +
            `_Bot owners are always exempt._\n\n` +
            `*Commands:*\n` +
            `  .antikickall on  — enable protection\n` +
            `  .antikickall off — disable protection`,
        );
      }
      if (sub === 'on') {
        antikickallDatabase.updateGroupSettings(from, {
          antikickall: true,
        });
        return reply(
          `✅ *Anti-KickAll ENABLED*\n\n` +
            `Anyone who tries to use:\n${blockedList}\n\n` +
            `…will be *demoted, warned, and kicked* immediately.`,
        );
      }
      if (sub === 'off') {
        antikickallDatabase.updateGroupSettings(from, {
          antikickall: false,
        });
        return reply(
          '❌ *Anti-KickAll* disabled. Group-destruction commands are no longer blocked.',
        );
      }
      return reply('⚠️ Usage: .antikickall on | off | status');
    },
  },

  // ---- .antilink (al) ----
  {
    name: 'antilink',
    aliases: ['al', 'nolink', 'stoplink'],
    description: 'Block links in the group - delete, kick, or warn the sender',
    usage: '.antilink on | off | delete | kick | warn',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const { from, isOwner, isAdmin, reply, react } = extra;
        const gs = antilinkDatabase.getGroupSettings(from);
        const sub = (args[0] || '').toLowerCase();
        // ── No args / status
        if (!sub || sub === 'status') {
          const status = gs.antilink ? '✅ ON' : '❌ OFF';
          const action = gs.antilinkAction || 'delete';
          const actionLabel =
            {
              delete: '🗑️ Delete message',
              kick: '👢 Delete + kick sender',
              warn: `⚠️ Delete + warn (kick at ${antilinkDatabase.getBotSetting('maxWarnings') || 3} warns)`,
            }[action] || action;
          return reply(
            `🔗 *Antilink*\n` +
              `Status: *${status}* | Action: *${actionLabel}*\n\n` +
              `.antilink delete | kick | warn | on | off`,
          );
        }
        // ── ON
        if (sub === 'on') {
          if (gs.antilink) return reply('ℹ️ Antilink is already *ON*.');
          antilinkDatabase.updateGroupSettings(from, {
            antilink: true,
          });
          const action = gs.antilinkAction || 'delete';
          await react('✅');
          return reply(`🔗 *Antilink ON* ✅\nAction: *${action}*`);
        }
        // ── OFF
        if (sub === 'off') {
          antilinkDatabase.updateGroupSettings(from, {
            antilink: false,
          });
          await react('❌');
          return reply('🔗 *Antilink OFF* ❌\nLinks are now allowed in this group.');
        }
        // ── DELETE / KICK / WARN — enable and set action in one step ──────
        if (['delete', 'kick', 'warn'].includes(sub)) {
          antilinkDatabase.updateGroupSettings(from, {
            antilink: true,
            antilinkAction: sub,
          });
          const label = {
            delete: '🗑️ delete the message',
            kick: '👢 delete + kick sender',
            warn: `⚠️ delete + warn sender (kick at ${antilinkDatabase.getBotSetting('maxWarnings') || 3} warnings)`,
          }[sub];
          await react('✅');
          return reply(`🔗 *Antilink ON* ✅\nAction: *${label}*`);
        }
        return reply('❓ Unknown option.\nUsage: *.antilink delete | kick | warn | on | off*');
      } catch (err) {
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .antimentionall (ama) ----
  {
    name: 'antimentionall',
    aliases: ['ama', 'antimassmention', 'antiallmention', 'noallmention', 'nomentionall'],
    description: "Toggle the target bot's existing mass-mention protection for this group",
    usage: '.antimentionall <on|off>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, reply, react } = extra;
      if (!isGroup) return reply('❌ This command only works in groups.');
      if (!isAdmin && !isOwner) return reply('❌ You must be a group admin to use this command.');
      if (!isBotAdmin) return reply('❌ The bot must be an admin in this group.');
      try {
        const settings = database.getGroupSettings(from) || {};
        const option = String(args?.[0] || '')
          .trim()
          .toLowerCase();
        const action = String(settings.antitagAction || 'delete').toLowerCase();
        if (!option) {
          const status = settings.antitag === true ? 'ON ✅' : 'OFF ❌';
          return reply(
            `🛡️ *Anti-Mass-Mention*\n\n` +
              `Current: *${status}*\n` +
              `Existing anti-tag action: *${action}*\n\n` +
              `*Usage:*\n` +
              `• ${extra.prefix || '.'}antimentionall on — enable this bot's mass-mention protection\n` +
              `• ${extra.prefix || '.'}antimentionall off — disable it\n\n` +
              `_Uses the target bot's existing antitag enforcement rules and threshold._`,
          );
        }
        let enabled;
        if (['on', 'true', 'warn'].includes(option)) {
          enabled = true;
        } else if (['off', 'false'].includes(option)) {
          enabled = false;
        } else {
          return reply('❌ Invalid option. Use: on or off');
        }
        database.updateGroupSettings(from, {
          antitag: enabled,
        });
        if (typeof react === 'function') {
          try {
            await react('✅');
          } catch (_) {}
        }
        return reply(
          enabled
            ? `✅ Anti-mass-mention protection is *ENABLED* using the target bot's existing antitag rules (action: *${action}*).`
            : '❌ Anti-mass-mention protection is *DISABLED*.',
        );
      } catch (error) {
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        }
        return reply('❌ Failed to update the group setting.');
      }
    },
  },

  // ---- .antipromote (ap) ----
  {
    name: 'antipromote',
    aliases: ['ap', 'antipm', 'nopromote'],
    description: 'Block unauthorized admin promotions with configurable action',
    usage: '.antipromote on | revert | kick | demote | off',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    handlePromote,
    botCorrecting: antipromoteBotCorrecting,
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      const sub = args[0]?.toLowerCase();
      const settings = antipromoteDatabase.getGroupSettings(from);
      const enabled = !!settings.antipromote;
      const action = settings.antipromoteAction || 'revert';
      const actionLabel = {
        revert: '🔄 Revert — demote the promoted member back',
        kick: '🚫 Kick — remove both parties from group',
        demote: '⬇️ Demote — demote both promoter and promoted',
      };
      if (!sub) {
        return reply(
          `🛡️ *AntiPromote*\n\n` +
            `Status: *${enabled ? '✅ ON' : '❌ OFF'}*\n` +
            `Action: *${enabled ? actionLabel[action] || action : '—'}*\n\n` +
            `Catches unauthorized promotions and acts on both parties.\n\n` +
            `*Options:*\n` +
            `  .antipromote revert  — demote the promoted member back\n` +
            `  .antipromote kick    — kick both promoter + promoted\n` +
            `  .antipromote demote  — demote both parties\n` +
            `  .antipromote on      — enable (default: revert)\n` +
            `  .antipromote off     — disable`,
        );
      }
      if (sub === 'on') {
        antipromoteDatabase.updateGroupSettings(from, {
          antipromote: true,
        });
        await react('✅');
        return reply(`🛡️ *AntiPromote enabled* — action: *${actionLabel[action] || action}*`);
      }
      if (sub === 'off') {
        antipromoteDatabase.updateGroupSettings(from, {
          antipromote: false,
        });
        await react('✅');
        return reply(`🛡️ *AntiPromote disabled.*`);
      }
      if (['revert', 'kick', 'demote'].includes(sub)) {
        antipromoteDatabase.updateGroupSettings(from, {
          antipromote: true,
          antipromoteAction: sub,
        });
        await react('✅');
        return reply(`🛡️ *AntiPromote enabled*\n${actionLabel[sub]}`);
      }
      return reply(`❌ Usage: .antipromote on | revert | kick | demote | off`);
    },
  },

  // ---- .antispam (ans) ----
  {
    name: 'antispam',
    aliases: ['ans', 'spamprotect', 'nospam', 'stopspam'],
    description: 'Prevent spam in groups - warns, deletes, or kicks spammers',
    usage: '.antispam on/off/set/action',
    adminOnly: true,
    groupOnly: true,
    handleAntispam,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = antispamDatabase.getGroupSettings(from);
      const sub = (args[0] || '').toLowerCase();
      if (!sub) {
        const limit = gs.antiSpamLimit || DEFAULT_LIMIT;
        const window = gs.antiSpamWindow || DEFAULT_WINDOW;
        const action = gs.antiSpamAction || 'delete';
        return reply(
          `🛡️ *Anti-Spam Settings*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.antiSpam ? '✅ ON' : '❌ OFF'}*\n` +
            `📊 Limit: *${limit} msgs / ${window}s*\n` +
            `⚡ Action: *${action}*\n\n` +
            `*Commands:*\n` +
            `  .antispam on\n` +
            `  .antispam off\n` +
            `  .antispam set <count> <seconds>  _(e.g. set 5 10)_\n` +
            `  .antispam action delete|warn|kick|mute`,
        );
      }
      if (sub === 'on') {
        antispamDatabase.updateGroupSettings(from, {
          antiSpam: true,
        });
        return reply('✅ *Anti-Spam* enabled.');
      }
      if (sub === 'off') {
        antispamDatabase.updateGroupSettings(from, {
          antiSpam: false,
        });
        return reply('❌ *Anti-Spam* disabled.');
      }
      if (sub === 'set') {
        const count = parseInt(args[1]);
        const window = parseInt(args[2]);
        if (!count || !window || count < 2 || window < 1) {
          return reply('⚠️ Usage: .antispam set <count> <seconds>\nExample: .antispam set 5 10');
        }
        antispamDatabase.updateGroupSettings(from, {
          antiSpamLimit: count,
          antiSpamWindow: window,
        });
        return reply(`✅ Spam threshold set to *${count} messages in ${window} seconds*.`);
      }
      if (sub === 'action') {
        const act = (args[1] || '').toLowerCase();
        if (!['delete', 'warn', 'kick', 'mute'].includes(act)) {
          return reply('⚠️ Valid actions: delete | warn | kick | mute');
        }
        antispamDatabase.updateGroupSettings(from, {
          antiSpamAction: act,
        });
        return reply(`✅ Spam action set to *${act}*.`);
      }
      return reply('⚠️ Unknown option. Use .antispam for help.');
    },
  },

  // ---- .antisticker (asti) ----
  {
    name: 'antisticker',
    aliases: ['asti', 'antis', 'nosticker'],
    description: 'Block stickers in group - delete, warn the whole group, or kick sender',
    usage: '.antisticker <on/off/set/get>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const settings = antistickerDatabase.getGroupSettings(extra.from);
        const status = settings.antisticker ? 'ON ✅' : 'OFF ❌';
        const action = settings.antistickerAction || 'delete';
        const actionDesc =
          {
            delete: 'Delete sticker silently + notify group',
            warn: 'Delete + warn sender (group-wide) — removed at max warnings',
            kick: 'Delete + instantly remove sender from group',
          }[action] || action;
        if (!args[0]) {
          return extra.reply(
            `🎭 *Anti Sticker*\n━━━━━━━━━━━━━━━\n\n` +
              `📌 Status: *${status}*\n` +
              `⚡ Action: *${action}* — _${actionDesc}_\n\n` +
              `*Commands:*\n` +
              `  .antisticker on\n` +
              `  .antisticker off\n` +
              `  .antisticker set delete  — silent delete + group notice\n` +
              `  .antisticker set warn    — warn whole group, kick at max\n` +
              `  .antisticker set kick    — instant remove from group\n` +
              `  .antisticker get`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (settings.antisticker) return extra.reply('🎭 *Anti Sticker is already ON*');
          antistickerDatabase.updateGroupSettings(extra.from, {
            antisticker: true,
          });
          return extra.reply(
            `🎭 *Anti Sticker turned ON*\n` +
              `⚡ Action: *${action}* — _${actionDesc}_\n\n` +
              `_All sticker messages from non-admins will be handled automatically._`,
          );
        }
        if (opt === 'off') {
          antistickerDatabase.updateGroupSettings(extra.from, {
            antisticker: false,
          });
          return extra.reply('🎭 *Anti Sticker turned OFF*');
        }
        if (opt === 'set') {
          if (!args[1]) return extra.reply('⚠️ Use: .antisticker set delete/warn/kick');
          const a = args[1].toLowerCase();
          if (!['delete', 'warn', 'kick'].includes(a))
            return extra.reply('❌ Choose: *delete*, *warn*, or *kick*');
          antistickerDatabase.updateGroupSettings(extra.from, {
            antistickerAction: a,
            antisticker: true,
          });
          const desc = actionDesc;
          return extra.reply(
            `🎭 *Anti Sticker action set to: ${a}*\n` +
              `⚡ _${actionDesc}_\n\n` +
              `_Anti Sticker is now ON._`,
          );
        }
        if (opt === 'get') {
          return extra.reply(
            `🎭 *Anti Sticker Config*\n━━━━━━━━━━━━━━━\n\n` +
              `📌 Status: *${status}*\n` +
              `⚡ Action: *${action}* — _${actionDesc}_`,
          );
        }
        return extra.reply('⚠️ Use .antisticker for usage info.');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antitag (at) ----
  {
    name: 'antitag',
    aliases: ['at', 'antimention', 'notag'],
    description: 'Configure anti-tag protection (tagall/hidetag)',
    usage: '.antitag <on/off/set/get>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args[0]) {
          const settings = antitagDatabase.getGroupSettings(extra.from);
          const status = settings.antitag ? 'ON' : 'OFF';
          const action = settings.antitagAction || 'delete';
          return extra.reply(
            `📛 Anti-tag is *${status}* (action: *${action}*).\n` +
              'Usage:\n' +
              '  .antitag on\n' +
              '  .antitag off\n' +
              '  .antitag set delete | kick\n' +
              '  .antitag get',
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (antitagDatabase.getGroupSettings(extra.from).antitag) {
            return extra.reply('*Antitag is already on*');
          }
          antitagDatabase.updateGroupSettings(extra.from, {
            antitag: true,
          });
          return extra.reply('*Antitag has been turned ON*');
        }
        if (opt === 'off') {
          antitagDatabase.updateGroupSettings(extra.from, {
            antitag: false,
          });
          return extra.reply('*Antitag has been turned OFF*');
        }
        if (opt === 'set') {
          if (args.length < 2) {
            return extra.reply('*Please specify an action: .antitag set delete | kick*');
          }
          const setAction = args[1].toLowerCase();
          if (!['delete', 'kick'].includes(setAction)) {
            return extra.reply('*Invalid action. Choose delete or kick.*');
          }
          antitagDatabase.updateGroupSettings(extra.from, {
            antitagAction: setAction,
            antitag: true,
          });
          return extra.reply(`*Antitag action set to ${setAction}*`);
        }
        if (opt === 'get') {
          const settings = antitagDatabase.getGroupSettings(extra.from);
          const status = settings.antitag ? 'ON' : 'OFF';
          const action = settings.antitagAction || 'delete';
          return extra.reply(`*Antitag Configuration:*\nStatus: ${status}\nAction: ${action}`);
        }
        return extra.reply('*Use .antitag for usage.*');
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antitagadmins (atas) ----
  {
    name: 'antitagadmins',
    aliases: ['atas', 'antiadmintag', 'antitagadmin', 'notagadmin', 'notagadmins'],
    description: 'Prevent non-admins from tagging group admins',
    usage: '.antitagadmins on [kick|warn|delete] | .antitagadmins off',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    // Called from handler.js for every group message. The message handling
    // logic remains in-memory/runtime-only; only configuration moved to SQLite.
    async handleMessage(sock, msg, groupMetadata, sender, from, senderIsOwner = false) {
      const groupCfg = database.getAntiTagAdminsSettings(from);
      if (!groupCfg.enabled || msg.key?.fromMe) return;
      // Extract all mentioned JIDs.
      const ctx =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage ||
        msg.message?.videoMessage;
      const mentionedJids = ctx?.mentionedJid || [];
      if (!mentionedJids.length) return;
      const participants = groupMetadata?.participants || [];
      const adminJids = new Set(
        participants
          .filter((participant) => participant.admin)
          .map((participant) => participant.id),
      );
      if (!adminJids.size) return;
      const taggedAdmins = mentionedJids.filter((jid) => adminJids.has(jid));
      if (!taggedAdmins.length) return;
      // Admins and configured owners may tag admins; this feature applies to
      // non-admin members only.
      const senderIsAdmin = participants.some(
        (participant) => participant.id === sender && participant.admin,
      );
      if (senderIsAdmin || senderIsOwner) return;
      const action = groupCfg.action;
      const adminTags = taggedAdmins.map((jid) => `@${jid.split('@')[0]}`).join(', ');
      try {
        // Delete first for every supported action. A failed delete should not
        // prevent a warning/kick attempt when the bot has the permission.
        try {
          await sock.sendMessage(from, {
            delete: msg.key,
          });
        } catch (_) {}
        if (action === 'warn') {
          await sock.sendMessage(
            from,
            {
              text: `🛡️ *AntiTagAdmins*\n\n⚠️ @${sender.split('@')[0]}, you are *not allowed* to tag admins (${adminTags}).\nFurther violations may result in a kick.`,
              mentions: [sender, ...taggedAdmins],
            },
            {
              quoted: msg,
            },
          );
        }
        if (action === 'kick') {
          try {
            await sock.groupParticipantsUpdate(from, [sender], 'remove');
          } catch (_) {}
          await sock.sendMessage(from, {
            text: `🛡️ *AntiTagAdmins*\n\n👢 @${sender.split('@')[0]} was kicked for tagging admins (${adminTags}).`,
            mentions: [sender, ...taggedAdmins],
          });
        }
      } catch (error) {
        console.error('[ANTITAGADMINS] error:', error.message);
      }
    },
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const groupCfg = database.getAntiTagAdminsSettings(from);
      const statusLine = groupCfg.enabled
        ? `✅ *ON* — action: *${ACTION_LABELS[groupCfg.action] || groupCfg.action}*`
        : '❌ *OFF*';
      if (!args.length) {
        return reply(
          `🛡️ *AntiTagAdmins*\n\n` +
            `Status: ${statusLine}\n\n` +
            `*Commands:*\n` +
            `• \`.antitagadmins on\` — enable (default: warn)\n` +
            `• \`.antitagadmins on kick\` — kick the offender\n` +
            `• \`.antitagadmins on warn\` — warn + delete message\n` +
            `• \`.antitagadmins on delete\` — silently delete message\n` +
            `• \`.antitagadmins off\` — disable`,
        );
      }
      const first = args[0].toLowerCase();
      const requestedAction = (args[1] || 'warn').toLowerCase();
      if (first === 'off') {
        database.setAntiTagAdminsSettings(from, {
          enabled: false,
        });
        return reply('🛡️ *AntiTagAdmins* turned ❌ *OFF*.');
      }
      if (first === 'on') {
        const action = antitagadminsValidActions.has(requestedAction) ? requestedAction : 'warn';
        database.setAntiTagAdminsSettings(from, {
          enabled: true,
          action,
        });
        return reply(
          `🛡️ *AntiTagAdmins* turned ✅ *ON*\n\n` +
            `Action: *${ACTION_LABELS[action]}*\n\n` +
            `Non-admins who tag group admins will be *${action}ed*.`,
        );
      }
      return reply('❌ Usage: `.antitagadmins on [kick|warn|delete]` | `.antitagadmins off`');
    },
  },

  // ---- .antivideo (av) ----
  {
    name: 'antivideo',
    aliases: ['av', 'novideo', 'antivid', 'stopvideo'],
    description: 'Block videos in group - delete, warn, or kick the sender',
    usage: '.antivideo on | off | action delete|warn|kick',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = antivideoDatabase.getGroupSettings(from);
      const sub = (args[0] || '').toLowerCase();
      if (!sub) {
        const action = gs.antivideoAction || 'delete';
        return reply(
          `🎬 *Anti-Video Settings*\n` +
            `━━━━━━━━━━━━━━━\n` +
            `📌 Status: *${gs.antivideo ? '✅ ON' : '❌ OFF'}*\n` +
            `⚡ Action: *${action}*\n\n` +
            `*Commands:*\n` +
            `  .antivideo on               — enable\n` +
            `  .antivideo off              — disable\n` +
            `  .antivideo action delete    — silently delete videos\n` +
            `  .antivideo action warn      — warn; kick at max warnings\n` +
            `  .antivideo action kick      — immediately kick sender\n\n` +
            `_Admins and bot owner are always exempt._`,
        );
      }
      if (sub === 'on') {
        antivideoDatabase.updateGroupSettings(from, {
          antivideo: true,
        });
        const action = gs.antivideoAction || 'delete';
        return reply(
          `✅ *Anti-Video* enabled.\nAction: *${action}*.\n_Videos sent by non-admins will be ${action}ed._`,
        );
      }
      if (sub === 'off') {
        antivideoDatabase.updateGroupSettings(from, {
          antivideo: false,
        });
        return reply('❌ *Anti-Video* disabled.');
      }
      if (sub === 'action') {
        const act = (args[1] || '').toLowerCase();
        if (!['delete', 'warn', 'kick'].includes(act)) {
          return reply('⚠️ Valid actions: delete | warn | kick');
        }
        antivideoDatabase.updateGroupSettings(from, {
          antivideoAction: act,
        });
        return reply(`✅ Anti-Video action set to *${act}*.`);
      }
      return reply('⚠️ Unknown option. Use .antivideo for help.');
    },
  },

  // ---- .approve (app) ----
  {
    name: 'approve',
    aliases: ['app', 'acceptjoin', 'approvejoin', 'approveuser'],
    description: 'Approve or reject pending group join requests',
    usage: '.approve all | @user | none',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      const sub = args[0]?.toLowerCase();
      // ── Helper: fetch pending requests
      const getPending = async () => {
        try {
          return await fetchAutoApprovePendingJids(sock, from);
        } catch {
          return [];
        }
      };
      // ── No args: show pending list
      if (!sub) {
        const pending = await getPending();
        if (!pending.length) {
          return reply(`✅ No pending join requests in this group.`);
        }
        const list = pending.map((jid, i) => `  ${i + 1}. @${jid.split('@')[0]}`).join('\n');
        return await sock.sendMessage(
          from,
          {
            text:
              `📋 *Pending Join Requests (${pending.length})*\n\n${list}\n\n` +
              `Use:\n` +
              `  • *.approve all* — approve everyone\n` +
              `  • *.approve @user* — approve one person\n` +
              `  • *.approve none* — reject everyone\n` +
              `  • *.reject @user* — reject one person`,
            mentions: pending,
          },
          {
            quoted: msg,
          },
        );
      }
      // ── approve all
      if (sub === 'all') {
        const jids = await getPending();
        if (!jids.length) return reply(`⚠️ No pending join requests.`);
        await sock.groupRequestParticipantsUpdate(from, jids, 'approve');
        await react('✅');
        return await sock.sendMessage(
          from,
          {
            text: `✅ *Approved ${jids.length} join request${jids.length !== 1 ? 's' : ''}.*`,
          },
          {
            quoted: msg,
          },
        );
      }
      // ── approve none (reject all)
      if (sub === 'none') {
        const jids = await getPending();
        if (!jids.length) return reply(`⚠️ No pending join requests.`);
        await sock.groupRequestParticipantsUpdate(from, jids, 'reject');
        await react('✅');
        return await sock.sendMessage(
          from,
          {
            text: `🚫 *Rejected ${jids.length} join request${jids.length !== 1 ? 's' : ''}.*`,
          },
          {
            quoted: msg,
          },
        );
      }
      // ── approve @user
      const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.participant;
      let targetJid = mentioned[0] || quoted || null;
      if (!targetJid && args[0]) {
        const num = args[0].replace(/\D/g, '');
        if (num.length >= 7) targetJid = `${num}@s.whatsapp.net`;
      }
      if (!targetJid) {
        return reply(
          `❌ *Usage:*\n` +
            `  .approve all — approve all pending requests\n` +
            `  .approve @user — approve a specific user\n` +
            `  .approve none — reject all pending requests`,
        );
      }
      await sock.groupRequestParticipantsUpdate(from, [targetJid], 'approve');
      await react('✅');
      const num = targetJid.split('@')[0];
      return await sock.sendMessage(
        from,
        {
          text: `✅ *@${num}* has been approved to join the group.`,
          mentions: [targetJid],
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .autoapprove (aap) ----
  {
    name: 'autoapprove',
    aliases: ['aap', 'autoaprove', 'autoaccept'],
    description:
      'Automatically approve pending join requests in batches once a set number is waiting',
    usage: '.autoapprove on (default 50) | .autoapprove set <number> | .autoapprove off',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    // Trigger entry points for handler.js / index.js (same pattern as
    // antibot.handleGroupJoin): join-request event, message/participant
    // fallback, and the slow interval sweep over enabled groups.
    'checkAutoApprove': checkAutoApprove,
    'maybeCheckAutoApprove': maybeCheckAutoApprove,
    'checkAllAutoApproveGroups': checkAllAutoApproveGroups,
    'resetAutoApproveState': resetAutoApproveState,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, reply } = extra;
      const prefix = typeof extra.prefix === 'string' && extra.prefix ? extra.prefix : '.';
      if (!isGroup) return reply('❌ This command only works in groups.');
      if (!isBotAdmin) return reply('❌ The bot must be an admin in this group.');
      if (!isAdmin && !isOwner)
        return reply('❌ Only a group admin or bot owner can use this command.');

      const usageText =
        `📌 *AutoApprove — how to use*\n\n` +
        `• *${prefix}autoapprove set 100* — wait until 100 join requests are ` +
        `pending, then approve the oldest 100 at once (repeats in batches ` +
        `of 100 while 100+ are still pending)\n` +
        `• *${prefix}autoapprove on* — turn on with the default threshold *50*\n` +
        `• *${prefix}autoapprove 100* — same as set 100\n` +
        `• *${prefix}autoapprove* — show the current threshold and pending count\n` +
        `• *${prefix}autoapprove off* — turn it off\n\n` +
        `Below the threshold nothing is approved automatically; ` +
        `${prefix}approve still works manually any time.`;

      const words = (Array.isArray(args) ? args : [])
        .map((arg) => String(arg).trim().toLowerCase())
        .filter(Boolean);
      const current = getAutoApproveThreshold(from, { fresh: true });

      // ── status
      if (words.length === 0 || (words.length === 1 && words[0] === 'status')) {
        let pendingText = 'unknown (could not read pending requests)';
        try {
          const pendingJids = await fetchAutoApprovePendingJids(sock, from);
          pendingText = String(pendingJids.length);
        } catch (_) { /* keep the honest unknown */ }
        return reply(
          `📌 *AutoApprove Status*\n\n` +
            (current > 0
              ? `Status: *ON* — threshold *${current}*\n` +
                `Pending join requests: *${pendingText}*\n\n` +
                `When pending requests reach *${current}*, the oldest ` +
                `*${current}* are approved automatically.\n\n`
              : `Status: *OFF*\nPending join requests: *${pendingText}*\n\n`) +
            usageText,
        );
      }

      // ── off
      if (
        (words.length === 1 && ['off', 'disable', '0'].includes(words[0])) ||
        (words.length === 2 && words[0] === 'set' && words[1] === '0')
      ) {
        if (current === 0) return reply('📌 AutoApprove is already *OFF* in this group.');
        setAutoApproveThreshold(from, 0);
        return reply(
          `🛑 *AutoApprove OFF.* Pending join requests will no longer be ` +
            `approved automatically. Use *${prefix}approve all* to approve ` +
            `them manually, or *${prefix}autoapprove set <number>* to turn ` +
            `it back on.`,
        );
      }

      // ── set <number> / bare <number> / on (default 50)
      const numberWord =
        (words.length === 1 && ['on', 'enable'].includes(words[0])) ||
        (words.length === 1 && words[0] === 'set')
          ? '50'
          : words.length === 2 && words[0] === 'set'
            ? words[1]
            : words.length === 1
              ? words[0]
              : null;
      if (numberWord === null || !/^\d+$/.test(numberWord)) {
        return reply(
          `⚠️ Give a whole number from 1 to ${AUTOAPPROVE_MAX_THRESHOLD}, ` +
            `for example *${prefix}autoapprove set 100*.\n\n${usageText}`,
        );
      }
      const threshold = Number(numberWord);
      if (threshold < 1 || threshold > AUTOAPPROVE_MAX_THRESHOLD) {
        return reply(
          `⚠️ The threshold must be a whole number from 1 to ` +
            `${AUTOAPPROVE_MAX_THRESHOLD}. Example: ` +
            `*${prefix}autoapprove set 100* approves in batches of 100 ` +
            `once 100 requests are pending.`,
        );
      }

      setAutoApproveThreshold(from, threshold);
      // Check right away: if enough requests are already waiting, the
      // first batch goes out now instead of at the next trigger.
      const result = await checkAutoApprove(sock, from, {
        force: true,
        notify: false,
        source: 'set',
      });
      let outcome;
      if (result.error) {
        outcome =
          `\n\n⚠️ Saved, but I could not check/approve pending requests ` +
          `right now (the bot must stay a group admin). I will retry ` +
          `automatically.`;
      } else if (result.approved > 0) {
        outcome =
          `\n\n✅ *${result.approved}* pending request(s) already waiting ` +
          `were approved right away` +
          (result.batches > 1 ? ` in ${result.batches} batches` : '') +
          `. *${result.pending}* still pending.` +
          (result.failed > 0
            ? ` ⚠️ *${result.failed}* were refused by WhatsApp and are still pending.`
            : '');
      } else if (result.failed > 0) {
        outcome =
          `\n\n⚠️ *${result.failed}* pending request(s) reached the ` +
          `threshold but WhatsApp refused to approve them (they are ` +
          `still pending). I will retry automatically; if it keeps ` +
          `failing, check the bot is still a group admin.`;
      } else {
        outcome =
          `\n\n📋 *${result.pending}* request(s) pending now — nothing ` +
          `approved yet. Approval happens automatically once pending ` +
          `requests reach *${threshold}*.`;
      }
      return reply(
        `✅ *AutoApprove set to ${threshold}.*\n\n` +
          `Join requests will wait until *${threshold}* are pending, then ` +
          `the oldest *${threshold}* are approved at once. If more are ` +
          `still pending, batches of *${threshold}* continue. ` +
          `Turn off with *${prefix}autoapprove off*.` +
          outcome,
      );
    },
  },

  // ---- .autosticker (aus) ----
  {
    name: 'autosticker',
    aliases: ['aus', 'autos', 'asticker', 'stickerauto'],
    description:
      'Enable or disable auto-sticker conversion (images/videos automatically become stickers)',
    usage: '.autosticker <on/off>',
    adminOnly: true,
    botAdminNeeded: false,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args[0]) {
          const settings = autostickerDatabase.getGroupSettings(extra.from);
          const status = settings.autosticker ? 'ON' : 'OFF';
          return extra.reply(
            `📌 *AutoSticker Status*\n\n` +
              `Status: *${status}*\n\n` +
              `When enabled, all images and videos sent in this group will automatically be converted to stickers.\n\n` +
              `Usage:\n` +
              `  .autosticker on\n` +
              `  .autosticker off`,
          );
        }
        const opt = args[0].toLowerCase();
        if (opt === 'on') {
          if (autostickerDatabase.getGroupSettings(extra.from).autosticker) {
            return extra.reply('*AutoSticker is already ON*');
          }
          autostickerDatabase.updateGroupSettings(extra.from, {
            autosticker: true,
          });
          return extra.reply(
            '✅ *AutoSticker has been turned ON*\n\nAll images and videos will now automatically be converted to stickers!',
          );
        }
        if (opt === 'off') {
          if (!autostickerDatabase.getGroupSettings(extra.from).autosticker) {
            return extra.reply('*AutoSticker is already OFF*');
          }
          autostickerDatabase.updateGroupSettings(extra.from, {
            autosticker: false,
          });
          return extra.reply('❌ *AutoSticker has been turned OFF*');
        }
        return extra.reply('❌ Invalid option!\nUsage: .autosticker <on/off>');
      } catch (error) {
        console.error('[AutoSticker Command Error]:', error);
        return extra.reply('❌ Error updating autosticker setting.');
      }
    },
  },

  // ---- .chatbot (cb) ----
  {
    name: 'chatbot',
    aliases: ['cb', 'aichat', 'ai-chat', 'junex', 'juneai', 'junexai'],
    description:
      'JuneX Ultra AI chatbot | intelligent replies, image/audio/video intents, per-user memory',
    usage: '.chatbot <on|off|groups|dms|both|model>',
    ownerOnly: true,
    handleAutoReply,
    handleChatbotMessage,
    getChatbotConfig,
    isChatbotActiveForChat,
    execute,
  },

  // ---- .clean (cle) ----
  {
    name: 'clean',
    aliases: ['cle', 'purge', 'cleanmsgs'],
    description: 'Clean messages (all or from specific user if replied)',
    usage: '.clean <number>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const count = parseInt(args[0]);
        if (!count || count < 1 || count > 100) {
          return extra.reply('❌ Please enter a valid number (1-100).');
        }
        const jid = extra.from;
        const { store } = require(require('path').join(global.__ROOT__, 'index'));
        // Check if message is a reply
        const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const quotedParticipant = msg.message?.extendedTextMessage?.contextInfo?.participant;
        // store.messages is a Map (jid -> Map<msgId, msg>)
        const msgs = store.messages?.get?.(jid);
        if (!msgs || msgs.size === 0) {
          return extra.reply('❌ No stored messages found.');
        }
        let messagesToDelete = [];
        if (quotedMsg && quotedParticipant) {
          // Mode: Delete specific user's messages
          messagesToDelete = [...msgs.values()]
            .filter((m) => {
              const sender = m.key.participant || m.key.remoteJid;
              return sender === quotedParticipant;
            })
            .sort((a, b) => (b.messageTimestamp || 0) - (a.messageTimestamp || 0))
            .slice(0, count);
        } else {
          // Mode: Delete last N messages from chat
          messagesToDelete = [...msgs.values()]
            .sort((a, b) => (b.messageTimestamp || 0) - (a.messageTimestamp || 0))
            .slice(0, count);
        }
        let deleted = 0;
        for (const m of messagesToDelete) {
          try {
            await sock.sendMessage(jid, {
              delete: m.key,
            });
            deleted++;
            // Small delay to avoid rate limiting
            await new Promise((resolve) => setTimeout(resolve, 300));
          } catch (err) {
            console.error('[clean] delete error:', err.message);
          }
        }
      } catch (e) {
        console.error('[clean cmd] error:', e);
        extra.reply('❌ Failed to clean messages.');
      }
    },
  },

  // ---- .demote (dem) ----
  {
    name: 'demote',
    aliases: ['dem', 'removeadmin', 'demoteuser'],
    description: 'Remove admin privileges from member',
    usage: '.demote @user',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let target;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        if (mentioned && mentioned.length > 0) {
          target = mentioned[0];
        } else if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          target = ctx.participant;
        } else {
          return extra.reply(
            '❌ Please mention or reply to the user to demote!\n\nExample: .demote @user',
          );
        }
        // Fetch FRESH group metadata to avoid stale cache
        const freshMetadata = await sock.groupMetadata(extra.from);
        // Use findParticipant for LID-aware matching with fresh metadata
        const foundParticipant = findParticipant(freshMetadata.participants, target);
        if (!foundParticipant) {
          return extra.reply('❌ User not found in group!');
        }
        // Check if user is admin using fresh data
        if (foundParticipant.admin !== 'admin' && foundParticipant.admin !== 'superadmin') {
          return extra.reply('❌ This user is not an admin!');
        }
        await sock.groupParticipantsUpdate(extra.from, [target], 'demote');
        await sock.sendMessage(
          extra.from,
          {
            text: `✅ @${target.split('@')[0]} is no longer an admin!`,
            mentions: [target],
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

  // ---- .demoteall (da) ----
  {
    name: 'demoteall',
    aliases: ['da', 'removeadmins', 'demoteadmins', 'alldemote'],
    description: 'Demote all admins in the group (bot and creator are protected)',
    usage: '.demoteall',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata.participants || [];
        // Extract bare phone number from any JID format:
        // "254798952793:12@s.whatsapp.net"  → "254798952793"
        // "254798952793@s.whatsapp.net"     → "254798952793"
        // "254798952793@lid"                → "254798952793"
        const bareNum = (jid = '') => jid.split('@')[0].split(':')[0];
        const botJid = sock.user?.id || '';
        const botNum = bareNum(botJid);
        // Group creator — usually metadata.owner; fall back to metadata.creator
        const creatorJid = metadata.owner || metadata.creator || '';
        const creatorNum = bareNum(creatorJid);
        const isSafe = (p) => {
          const num = bareNum(p.id);
          if (num === botNum) return true;
          // never demote the bot
          if (num === creatorNum && creatorNum) return true;
          // never demote creator
          if (p.admin === 'superadmin') return true;
          // extra guard for creator role
          return false;
        };
        // Only target regular admins — protected members are excluded
        let toDemote = participants
          .filter((p) => p.admin === 'admin' && !isSafe(p))
          .map((p) => p.id);
        // Final safety net — strip bot JID in case anything slipped through
        toDemote = toDemote.filter((jid) => bareNum(jid) !== botNum);
        if (toDemote.length === 0) {
          return extra.reply('ℹ️ No admins to demote — bot and group creator are protected.');
        }
        // Demote everyone in one call
        await sock.groupParticipantsUpdate(chatId, toDemote, 'demote');
        const text =
          `✅ *Demote All Complete*\n\n` +
          `👤 *Demoted (${toDemote.length}):*\n` +
          toDemote.map((j) => `• @${bareNum(j)}`).join('\n');
        await sock.sendMessage(
          chatId,
          {
            text,
            mentions: toDemote,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[demoteall] Error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .disp ----
  {
    name: 'disp',
    aliases: ['disappear', 'disappearing', 'ephemeral', 'vanish', 'vanishmsg'],
    description: 'Set disappearing messages timer in chat/group',
    usage: '.disp <off/24h/7d/90d>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const durations = {
          off: 0,
          0: 0,
          '24h': 86400,
          '1d': 86400,
          '7d': 604800,
          '1w': 604800,
          '90d': 7776000,
          '3m': 7776000,
        };
        if (!args[0]) {
          return extra.reply(
            `⏳ *Disappearing Messages*\n━━━━━━━━━━━━━━━\n\n` +
              `Set auto-delete timer for messages.\n\n` +
              `*Usage:*\n` +
              `  .disp off — Disable\n` +
              `  .disp 24h — 24 hours\n` +
              `  .disp 7d — 7 days\n` +
              `  .disp 90d — 90 days`,
          );
        }
        const opt = args[0].toLowerCase();
        const duration = durations[opt];
        if (duration === undefined) {
          return extra.reply('❌ *Invalid option.*\n\nChoose: off, 24h, 7d, or 90d');
        }
        await sock.sendMessage(extra.from, {
          disappearingMessagesInChat: duration,
        });
        if (duration === 0) {
          return extra.reply(
            '✅ *Disappearing messages turned OFF*\n\nMessages will no longer auto-delete.',
          );
        }
        const labels = {
          86400: '24 hours',
          604800: '7 days',
          7776000: '90 days',
        };
        return extra.reply(
          `✅ *Disappearing messages set to ${labels[duration]}*\n\nMessages will auto-delete after ${labels[duration]}.`,
        );
      } catch (error) {
        console.error('disp error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .antiforeign (af) ----
  {
    name: 'antiforeign',
    aliases: ['af', 'foregn', 'foreignprotect', 'foreigners', 'noforeign'],
    description: "Scan/remove members whose number doesn't match the allowed country code",
    usage: '.antiforeign [code] [on|kick|off]',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    // ── Scan: list foreign members with real phone numbers
    async _scan(sock, groupJid, code, reply) {
      try {
        const meta = await sock.groupMetadata(groupJid);
        await reply('⏳ Resolving member numbers, this can take a few seconds…');
        await preloadLidResolution(sock, meta.participants || []);
        const { foreign, unresolved } = await getForeignParticipants(
          sock,
          meta.participants || [],
          code,
          sock.user?.id,
        );
        const unresolvedNote = unresolved.length
          ? `\n\n_(${unresolved.length} member(s) couldn't be verified yet — their LID hasn't resolved to a number)_`
          : '';
        if (!foreign.length) {
          return reply(
            `✅ *AntiForeign Scan — +${code}*\n\n` +
              `No foreign members found.\n` +
              `All verified non-admin members have *+${code}* numbers.` +
              unresolvedNote,
          );
        }
        const list = foreign.map((p, i) => `${i + 1}. +${p.phone}`).join('\n');
        return reply(
          `🌍 *AntiForeign Scan — +${code}*\n\n` +
            `Found *${foreign.length}* non-+${code} member(s):\n\n` +
            `${list}\n\n` +
            `_Run_ *.antiforeign ${code} kick* _to remove them._` +
            unresolvedNote,
        );
      } catch (e) {
        console.error('[antiforeign scan]', e.message);
        return reply(`❌ Error scanning group: ${e.message}`);
      }
    },
    // ── Kick: remove all foreign members in batches
    async _kick(sock, groupJid, code, reply) {
      try {
        const meta = await sock.groupMetadata(groupJid);
        await preloadLidResolution(sock, meta.participants || []);
        const { foreign, unresolved } = await getForeignParticipants(
          sock,
          meta.participants || [],
          code,
          sock.user?.id,
        );
        if (!foreign.length) {
          return reply(
            `✅ *AntiForeign — +${code}*\n\n` +
              `No foreign members found. Nothing to remove.` +
              (unresolved.length
                ? `\n\n_(${unresolved.length} member(s) unverified — skipped)_`
                : ''),
          );
        }
        await reply(`⏳ *AntiForeign* — removing *${foreign.length}* non-+${code} member(s)…`);
        // Use original p.id for the API call — Baileys accepts both PN and LID JIDs
        const jids = foreign.map((p) => p.id);
        // Kick in batches of 5 with a short delay to avoid rate-limits
        for (let i = 0; i < jids.length; i += 5) {
          await sock.groupParticipantsUpdate(groupJid, jids.slice(i, i + 5), 'remove');
          if (i + 5 < jids.length) await new Promise((r) => setTimeout(r, 1500));
        }
        await sock.sendMessage(groupJid, {
          text:
            `🌍 *AntiForeign:* Removed *${jids.length}* member(s) ` +
            `whose numbers don't match *+${code}*.`,
        });
      } catch (e) {
        console.error('[antiforeign kick]', e.message);
        await reply(`❌ Error during removal: ${e.message}`);
      }
    },
    // ── Called on every group-join event from handler.js
    async handleGroupJoin(sock, groupJid, participantJid) {
      const gs = foregnDatabase.getGroupSettings(groupJid);
      if (!gs.antiforeign || !gs.antiforegnCode) return;
      // Give a joining member's LID a brief window to resolve before giving up
      let phone = await resolvePhone(sock, participantJid);
      if (!phone) {
        try {
          await sock.presenceSubscribe(participantJid);
        } catch (_) {
          /* ignore */
        }
        for (let i = 0; i < 3 && !phone; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          phone = await resolvePhone(sock, participantJid);
        }
      }
      if (!phone) return;
      // still unresolved — don't kick blindly

      if (isForeignPhone(phone, gs.antiforegnCode)) {
        try {
          await sock.groupParticipantsUpdate(groupJid, [participantJid], 'remove');
          await sock.sendMessage(groupJid, {
            text:
              `🌍 *AntiForeign:* Removed *+${phone}* ` +
              `— number does not match allowed code *+${gs.antiforegnCode}*.`,
            mentions: [participantJid],
          });
        } catch (e) {
          console.error('[antiforeign join-kick]', e.message);
        }
      }
    },
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      const gs = foregnDatabase.getGroupSettings(from);
      const storedCode = gs.antiforegnCode || '254';
      const isEnabled = !!gs.antiforeign;
      const first = (args[0] || '').toLowerCase().replace(/^\+/, '');
      const second = (args[1] || '').toLowerCase();
      // ── No args: scan with stored/default code
      if (!first) {
        return this._scan(sock, from, storedCode, reply);
      }
      // ── status
      if (first === 'status') {
        return reply(
          `🌍 *AntiForeign*\n\n` +
            `Status: ${isEnabled ? `✅ ON  (allowed: *+${storedCode}*)` : '❌ OFF'}\n\n` +
            `*.antiforeign 254 on* — enable auto-kick on join\n` +
            `*.antiforeign 254 kick* — remove all non-254 now\n` +
            `*.antiforeign 254* — scan only (no action)\n` +
            `*.antiforeign off* — disable`,
        );
      }
      // ── off
      if (first === 'off') {
        foregnDatabase.updateGroupSettings(from, {
          antiforeign: false,
        });
        return reply('🌍 *AntiForeign* turned ❌ *OFF*.\nForeign members can now join freely.');
      }
      // ── kick (no code — use stored code)
      if (first === 'kick') {
        if (!isEnabled || !gs.antiforegnCode) {
          return reply(
            '❌ AntiForeign is not enabled. Enable it first:\n' +
              '*.antiforeign 254 on*\n\n' +
              'Or kick directly without enabling:\n' +
              '*.antiforeign 254 kick*',
          );
        }
        return this._kick(sock, from, storedCode, reply);
      }
      // ── <code> must be digits only
      const code = normaliseCode(first);
      if (!/^\d+$/.test(code)) {
        return reply(
          '❌ Invalid country code.\n\n' +
            'Usage:\n' +
            '`.antiforeign 254` — scan only\n' +
            '`.antiforeign 254 on` — enable auto-kick\n' +
            '`.antiforeign 254 kick` — remove all non-254 now',
        );
      }
      // .antiforeign <code> on
      if (second === 'on') {
        foregnDatabase.updateGroupSettings(from, {
          antiforeign: true,
          antiforegnCode: code,
        });
        return reply(
          `🌍 *AntiForeign ON* ✅\n\n` +
            `Allowed country code: *+${code}*\n` +
            `Members joining without *+${code}* will be auto-kicked.\n\n` +
            `_Run_ *.antiforeign ${code} kick* _to purge existing foreign members._`,
        );
      }
      // .antiforeign <code> kick
      if (second === 'kick') {
        return this._kick(sock, from, code, reply);
      }
      // .antiforeign <code> off
      if (second === 'off') {
        foregnDatabase.updateGroupSettings(from, {
          antiforeign: false,
        });
        return reply('🌍 *AntiForeign* turned ❌ *OFF*.');
      }
      // .antiforeign <code>  — scan only, no action
      return this._scan(sock, from, code, reply);
    },
  },

  // ---- .getgroupdesc (ggd) ----
  {
    name: 'getgroupdesc',
    aliases: ['ggd', 'groupdesc', 'gdesc', 'description', 'showgroupdesc'],
    description: "Get the group's description",
    usage: '.getgroupdesc',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const metadata = extra.groupMetadata;
        const desc = metadata.desc?.trim();
        const groupName = metadata.subject || 'This group';
        if (!desc) {
          return extra.reply(`ℹ️ *${groupName}* has no description set.`);
        }
        const createdAt = metadata.descTime
          ? new Date(metadata.descTime * 1000).toLocaleString()
          : 'Unknown';
        const setBy = metadata.descOwner ? `@${metadata.descOwner.split('@')[0]}` : 'Unknown';
        let text = `📋 *Group Description*\n\n`;
        text += `🏷️ Group: *${groupName}*\n`;
        text += `🕒 Set on: ${createdAt}\n`;
        text += `👤 Set by: ${setBy}\n\n`;
        text += `📝 ${desc}`;
        const mentions = metadata.descOwner ? [metadata.descOwner] : [];
        await sock.sendMessage(
          chatId,
          {
            text,
            mentions,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('getgroupdesc error:', error);
        extra.reply('❌ Failed to fetch group description.');
      }
    },
  },

  // ---- .getgroupprofile (ggp) ----
  {
    name: 'getgroupprofile',
    aliases: ['ggp', 'grouppp', 'groupphoto', 'showgroupprofile'],
    description: "Get the group's profile picture",
    usage: '.getgroupprofile',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        const ppUrl = await sock.profilePictureUrl(chatId, 'image');
        if (!ppUrl) {
          return extra.reply('❌ This group has no profile picture set.');
        }
        const response = await axios.get(ppUrl, {
          responseType: 'arraybuffer',
        });
        const buffer = Buffer.from(response.data);
        await sock.sendMessage(
          chatId,
          {
            image: buffer,
            caption: `🖼️ *Group Profile Picture*\n📋 Group: ${extra.groupMetadata.subject}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        if (error.message?.includes('item-not-found') || error.output?.statusCode === 404) {
          return extra.reply('❌ This group has no profile picture set.');
        }
        console.error('getgroupprofile error:', error);
        extra.reply('❌ Failed to fetch group profile picture.');
      }
    },
  },

  // ---- .goodbye (goo) ----
  {
    name: 'goodbye',
    aliases: ['goo', 'goodbyeon', 'goodbyeoff', 'byemsg'],
    description: 'Turn goodbye messages on or off',
    usage: '.goodbye <on|off>',
    adminOnly: true,
    botAdminNeeded: true,
    desc: 'Enable/disable goodbye messages',
    groupOnly: true,
    execute: async (sock, msg, args) => {
      try {
        const groupId = msg.key.remoteJid;
        const action = args[0]?.toLowerCase();
        if (!action || !['on', 'off'].includes(action)) {
          const groupSettings = db.getGroupSettings(groupId);
          const status = groupSettings.goodbye ? '✅ Enabled' : '❌ Disabled';
          return await sock.sendMessage(
            groupId,
            {
              text: `👋 *Goodbye Messages*\n\nStatus: ${status}\nMessage: ${groupSettings.goodbyeMessage}\n\nUsage: .goodbye on/off\n\nTo customize: .setgoodbye <message>`,
            },
            {
              quoted: msg,
            },
          );
        }
        const enable = action === 'on';
        db.updateGroupSettings(groupId, {
          goodbye: enable,
        });
        await sock.sendMessage(
          groupId,
          {
            text: `✅ Goodbye messages ${enable ? 'enabled' : 'disabled'}!${enable ? '\n\nLeaving members will now receive goodbye messages.' : ''}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Goodbye Error:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: `❌ Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .grouplink (link) ----
  {
    name: 'grouplink',
    aliases: ['link', 'gclink', 'linkgc'],
    description: 'Get group invite link',
    usage: '.grouplink',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const code = await sock.groupInviteCode(extra.from);
        const link = `https://chat.whatsapp.com/${code}`;
        let text = `🔗 *GROUP INVITE LINK*\n\n`;
        text += `📱 Group: ${extra.groupMetadata.subject}\n`;
        text += `🔗 Link: ${link}\n\n`;
        text += `⚠️ Don't share this link publicly!`;
        await extra.reply(text);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .hidetag (tag) ----
  {
    name: 'hidetag',
    aliases: ['tag', 'tagmsg', 'silenttag'],
    description: 'Silently tag all members in the group',
    usage: '.hidetag <message> (or reply to media)',
    adminOnly: false,
    botAdminNeeded: false,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const groupMetadata = await sock.groupMetadata(extra.from);
        const participants = groupMetadata.participants || [];
        const mentions = participants.map((p) => p.id || p.lid).filter(Boolean);
        // Delete the command message
        await sock.sendMessage(extra.from, {
          delete: msg.key,
        });
        // Check if message is a reply to media
        const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
        let targetMessage = msg;
        if (ctxInfo?.quotedMessage) {
          targetMessage = {
            key: {
              remoteJid: extra.from,
              id: ctxInfo.stanzaId,
              participant: ctxInfo.participant,
            },
            message: ctxInfo.quotedMessage,
          };
        }
        const mediaMessage =
          targetMessage.message?.imageMessage ||
          targetMessage.message?.videoMessage ||
          targetMessage.message?.stickerMessage;
        if (mediaMessage) {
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
            if (targetMessage.message?.imageMessage) {
              const text = args.join(' ') || targetMessage.message.imageMessage.caption || '';
              await sock.sendMessage(extra.from, {
                image: mediaBuffer,
                caption: text,
                mentions,
              });
            } else if (targetMessage.message?.videoMessage) {
              const text = args.join(' ') || targetMessage.message.videoMessage.caption || '';
              await sock.sendMessage(extra.from, {
                video: mediaBuffer,
                caption: text,
                mentions,
              });
            } else if (targetMessage.message?.stickerMessage) {
              await sock.sendMessage(extra.from, {
                sticker: mediaBuffer,
                mentions,
              });
              const text = args.join(' ');
              if (text) {
                await sock.sendMessage(extra.from, {
                  text,
                  mentions,
                });
              }
            }
          } catch (mediaError) {
            console.error('Error downloading media for hidetag:', mediaError);
            const text = args.join(' ') || ' ';
            await sock.sendMessage(extra.from, {
              text,
              mentions,
            });
          }
        } else {
          if (ctxInfo?.quotedMessage) {
            const quotedText =
              ctxInfo.quotedMessage.conversation ||
              ctxInfo.quotedMessage.extendedTextMessage?.text ||
              args.join(' ') ||
              ' ';
            await sock.sendMessage(extra.from, {
              text: quotedText,
              mentions,
            });
          } else {
            const text = args.join(' ') || ' ';
            await sock.sendMessage(extra.from, {
              text,
              mentions,
            });
          }
        }
      } catch (error) {
        console.error('HideTag command error:', error);
        await extra.reply('❌ Failed to tag members.');
      }
    },
  },

  // ---- .join ----
  {
    name: 'join',
    aliases: ['joingc', 'botjoin', 'joinbot'],
    description: 'Make the bot join a group via invite link',
    usage: '.join https://chat.whatsapp.com/XXXXXX',
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (!args || args.length === 0) {
          return extra.reply(
            '🔗 Please provide a group invite link.\n\nExample: .join https://chat.whatsapp.com/XXXXXX',
          );
        }
        const link = args[0].trim();
        const match = link.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
        if (!match) {
          return extra.reply(
            '❌ Invalid invite link. It should look like:\nhttps://chat.whatsapp.com/XXXXXX',
          );
        }
        const inviteCode = match[1];
        await sock.sendMessage(extra.from, {
          react: {
            text: '⏳',
            key: msg.key,
          },
        });
        const groupId = await sock.groupAcceptInvite(inviteCode);
        await sock.sendMessage(extra.from, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
        await extra.reply(`✅ Successfully joined the group!\n🔗 Group ID: ${groupId}`);
      } catch (error) {
        console.error('Join command error:', error);
        await sock
          .sendMessage(extra.from, {
            react: {
              text: '❌',
              key: msg.key,
            },
          })
          .catch(() => {});
        if (error.message?.includes('not-authorized') || error.message?.includes('401')) {
          return extra.reply('❌ This invite link is invalid or has expired.');
        }
        if (error.message?.includes('406')) {
          return extra.reply('❌ The bot is already a member of this group.');
        }
        await extra.reply('❌ Failed to join the group. The link may be invalid or expired.');
      }
    },
  },

  // ---- .joinapproval (joi) ----
  {
    name: 'joinapproval',
    aliases: ['joi', 'approvalmode', 'joinrequestmode', 'requestapproval', 'joinapprove'],
    description: 'Enable or disable approval for new join requests.',
    usage: '.joinapproval on|off confirm',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, prefix, reply, react } = extra;
      if (!isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isAdmin && !isOwner) {
        return reply('❌ You must be a group admin to change join approval.');
      }
      if (!isBotAdmin) return reply('❌ Bot is not an admin in this group.');
      const option = String(args?.[0] || '').toLowerCase();
      const enabled = ['on', 'enable', 'enabled'].includes(option);
      const disabled = ['off', 'disable', 'disabled'].includes(option);
      if (!enabled && !disabled) {
        return reply(
          `🛡️ *Join Request Approval*\n\n` +
            `• \`${prefix || '.'}joinapproval on confirm\` — require approval for new join requests\n` +
            `• \`${prefix || '.'}joinapproval off confirm\` — disable join request approval\n\n` +
            'The final `confirm` argument is required to change the setting.',
        );
      }
      if (String(args?.[1] || '').toLowerCase() !== 'confirm') {
        return reply(
          `⚠️ This changes group join-request settings. To proceed, run ` +
            `\`${prefix || '.'}joinapproval ${enabled ? 'on' : 'off'} confirm\`.`,
        );
      }
      if (typeof sock.groupJoinApprovalMode !== 'function') {
        return reply('❌ This WhatsApp connection does not support join approval mode.');
      }
      try {
        await sock.groupJoinApprovalMode(from, enabled ? 'on' : 'off');
      } catch (error) {
        console.error('[joinapproval] WhatsApp setting failed:', error?.message || error);
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        }
        return reply(`❌ Failed to update join approval: ${error?.message || 'unknown error'}`);
      }
      try {
        database.updateGroupSettings(from, {
          joinApprovalMode: enabled ? 'on' : 'off',
        });
      } catch (error) {
        console.error('[joinapproval] database persistence failed:', error?.message || error);
        return reply(
          '⚠️ WhatsApp changed join approval, but the bot could not save it to the database.',
        );
      }
      if (typeof react === 'function') {
        try {
          await react('✅');
        } catch (_) {}
      }
      return reply(
        enabled
          ? '✅ New join requests now require *admin approval*. The setting was saved to the database.'
          : '✅ Join request approval is now *disabled*. The setting was saved to the database.',
      );
    },
  },

  // ---- .kick ----
  {
    name: 'kick',
    aliases: ['remove', 'out', 'kickuser'],
    description: 'Kick mentioned/replied members from the group',
    usage: '.kick @user',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        let usersToKick = [];
        if (mentioned && mentioned.length > 0) {
          usersToKick = mentioned;
        } else if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          usersToKick = [ctx.participant];
        }
        if (usersToKick.length === 0) {
          return extra.reply('👤 Mention or reply to the user you want to kick.');
        }
        const botId = sock.user?.id || '';
        const botLid = sock.user?.lid || '';
        const botPhoneNumber = botId.includes(':')
          ? botId.split(':')[0]
          : botId.includes('@')
            ? botId.split('@')[0]
            : botId;
        const botIdFormatted = botPhoneNumber + '@s.whatsapp.net';
        const botLidNumeric = botLid.includes(':')
          ? botLid.split(':')[0]
          : botLid.includes('@')
            ? botLid.split('@')[0]
            : botLid;
        const botLidWithoutSuffix = botLid.includes('@') ? botLid.split('@')[0] : botLid;
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata.participants || [];
        const isTryingToKickBot = usersToKick.some((userId) => {
          const userPhoneNumber = userId.includes(':')
            ? userId.split(':')[0]
            : userId.includes('@')
              ? userId.split('@')[0]
              : userId;
          const userLidNumeric = userId.includes('@lid') ? userId.split('@')[0].split(':')[0] : '';
          const directMatch =
            userId === botId ||
            userId === botLid ||
            userId === botIdFormatted ||
            userPhoneNumber === botPhoneNumber ||
            (userLidNumeric && botLidNumeric && userLidNumeric === botLidNumeric);
          if (directMatch) return true;
          const participantMatch = participants.some((p) => {
            const pPhoneNumber = p.phoneNumber ? p.phoneNumber.split('@')[0] : '';
            const pId = p.id ? p.id.split('@')[0] : '';
            const pLid = p.lid ? p.lid.split('@')[0] : '';
            const pFullId = p.id || '';
            const pFullLid = p.lid || '';
            const pLidNumeric = pLid.includes(':') ? pLid.split(':')[0] : pLid;
            const isThisParticipantBot =
              pFullId === botId ||
              pFullLid === botLid ||
              pLidNumeric === botLidNumeric ||
              pPhoneNumber === botPhoneNumber ||
              pId === botPhoneNumber ||
              p.phoneNumber === botIdFormatted ||
              (botLid && pLid && botLidWithoutSuffix === pLid);
            if (!isThisParticipantBot) return false;
            return (
              userId === pFullId ||
              userId === pFullLid ||
              userPhoneNumber === pPhoneNumber ||
              userPhoneNumber === pId ||
              userId === p.phoneNumber ||
              (pLid && userLidNumeric && userLidNumeric === pLidNumeric) ||
              (userLidNumeric && pLidNumeric && userLidNumeric === pLidNumeric)
            );
          });
          return participantMatch;
        });
        if (isTryingToKickBot) {
          await extra.reply('❌ Cannot kick myself!');
          return;
        }
        await sock.groupParticipantsUpdate(chatId, usersToKick, 'remove');
        const usernames = usersToKick.map((jid) => `@${jid.split('@')[0]}`);
        const text = `✅ ${usernames.join(', ')} has been kicked successfully.`;
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: usersToKick,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Kick command error:', error);
        await extra.reply('❌ Failed to kick user(s). Make sure I am admin.');
      }
    },
  },

  // ---- .kickactive (ka) ----
  {
    name: 'kickactive',
    aliases: ['ka', 'removeactive', 'kickchatty', 'kickact', 'activekick'],
    description: 'Remove all active members (who have sent messages) from the group',
    usage: '.kickactive',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        await extra.react('⏳');
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata.participants || [];
        // Resolve bot identity to skip
        const botId = sock.user?.id || '';
        const botLid = sock.user?.lid || '';
        const botPhone = botId.split('@')[0].split(':')[0];
        const botLidNum = botLid.split('@')[0].split(':')[0];
        const isBot = (jid) => {
          const phone = (jid || '').split('@')[0].split(':')[0];
          return phone === botPhone || (botLidNum && phone === botLidNum);
        };
        // Skip admins/superadmins (don't kick group leaders)
        const adminIds = new Set(
          participants
            .filter((p) => p.admin === 'admin' || p.admin === 'superadmin')
            .map((p) => p.id),
        );
        // Pull every JID that has ever been recorded as active in this group
        const activeList = getActiveUsers(chatId, 9999);
        const activeSet = new Set(activeList.map((a) => a.jid));
        // A participant is active if EITHER their id OR lid appears in active set
        const toKick = participants.filter((p) => {
          if (isBot(p.id) || isBot(p.lid)) return false;
          if (adminIds.has(p.id)) return false;
          return activeSet.has(p.id) || (p.lid && activeSet.has(p.lid));
        });
        if (toKick.length === 0) {
          await extra.react('✅');
          return extra.reply('✅ No active members to remove. No tracked activity yet.');
        }
        const jids = toKick.map((p) => p.id);
        const tagLines = jids.map((jid) => `@${jid.split('@')[0].split(':')[0]}`).join(' ');
        await sock.sendMessage(chatId, {
          text: `🚨 *Removing ${toKick.length} active member(s)*:\n\n${tagLines}`,
          mentions: jids,
        });
        await sock.groupParticipantsUpdate(chatId, jids, 'remove');
        await extra.react('✅');
        await sock.sendMessage(
          chatId,
          {
            text: `✅ Removed *${toKick.length}* active member(s) successfully.`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Kickactive command error:', error);
        try {
          await extra.react('❌');
        } catch (_) {}
        await extra.reply('❌ Failed to remove active members. Make sure I am admin.');
      }
    },
  },

  // ---- .kickall (kia) ----
  {
    name: 'kickall',
    aliases: ['kia', 'kickeveryone', 'removeall', 'allkick'],
    description:
      'Remove all regular members from a group while keeping admins, the bot, and the command sender safe.',
    usage: '.kickall --confirm [announcement message]',
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, sender, isGroup, isOwner, isAdmin, isBotAdmin, reply, react } = extra;
      const say =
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
      if (!isGroup) return say('❌ This command only works in groups.');
      if (isOwner !== true && isAdmin !== true) {
        return say('❌ Only a group admin or bot owner can use this command.');
      }
      if (isBotAdmin !== true) return say('❌ The bot must be a group admin.');
      const commandArgs = Array.isArray(args) ? args : [];
      if (String(commandArgs[0] || '').toLowerCase() !== '--confirm') {
        return say(
          '⚠️ This removes every regular member. To proceed, run: .kickall --confirm [optional announcement]',
        );
      }
      const announcement = commandArgs.slice(1).join(' ').trim();
      if (announcement.length > 1000) {
        return say('❌ Announcement is too long (maximum 1000 characters).');
      }
      const chatId = from || msg.key?.remoteJid;
      if (!chatId) return say('❌ Could not identify this group.');
      const senderIds = [sender, msg.key?.participant, msg.key?.participantAlt]
        .map(normalizeJid)
        .filter(Boolean);
      const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber]
        .map(normalizeJid)
        .filter(Boolean);
      if (!senderIds.length || !botIds.length) {
        return say(
          '❌ Cannot safely identify the command sender or bot account; no members were removed.',
        );
      }
      const protectedIds = new Set([...senderIds, ...botIds]);
      try {
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata?.participants;
        if (!Array.isArray(participants) || participants.length === 0) {
          return say('❌ Could not safely read the group member list; no members were removed.');
        }
        const targets = participants.filter((participant) => {
          if (
            !participant ||
            participant.admin ||
            participant.isAdmin === true ||
            participant.isSuperAdmin === true
          ) {
            return false;
          }
          const ids = participantJids(participant);
          if (!ids.length || ids.some((jid) => protectedIds.has(jid))) return false;
          return true;
        });
        if (targets.length === 0) {
          return say('ℹ️ Nobody eligible to remove; admins, the bot, and you are kept.');
        }
        if (announcement) {
          await sock.sendMessage(
            chatId,
            {
              text: announcement,
            },
            {
              quoted: msg,
            },
          );
        }
        const targetJids = targets.map((participant) =>
          [participant.id, participant.jid, participant.phoneNumber, participant.lid].find(
            (value) => typeof value === 'string' && normalizeJid(value),
          ),
        );
        await sock.groupParticipantsUpdate(chatId, targetJids, 'remove');
        if (typeof react === 'function') {
          try {
            await react('✅');
          } catch {
            /* Reaction is best-effort after a successful removal. */
          }
        }
        return say(
          `✅ Kickall complete: removed ${targetJids.length} regular member${targetJids.length === 1 ? '' : 's'} from ${metadata.subject || 'this group'}. Group admins, the bot, and you were kept.`,
        );
      } catch (error) {
        console.error('[kickall] group removal failed:', error?.message || error);
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch {
            /* Ignore reaction failure. */
          }
        }
        return say(
          '❌ Kickall failed. No success is reported; check the bot’s group permissions and try again.',
        );
      }
    },
  },

  // ---- .kickinactive (ki) ----
  {
    name: 'kickinactive',
    aliases: ['ki', 'kickinnactive', 'removeinactive', 'kickidle', 'kickinact', 'idlekick'],
    description: 'Remove all inactive members (no tracked messages) from the group',
    usage: '.kickinactive',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const chatId = extra.from;
        await extra.react('⏳');
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata.participants || [];
        // Resolve bot identity to skip
        const botId = sock.user?.id || '';
        const botLid = sock.user?.lid || '';
        const botPhone = botId.split('@')[0].split(':')[0];
        const botLidNum = botLid.split('@')[0].split(':')[0];
        const isBot = (jid) => {
          const phone = (jid || '').split('@')[0].split(':')[0];
          return phone === botPhone || (botLidNum && phone === botLidNum);
        };
        // Skip admins/superadmins (don't kick group leaders)
        const adminIds = new Set(
          participants
            .filter((p) => p.admin === 'admin' || p.admin === 'superadmin')
            .map((p) => p.id),
        );
        // Collect every JID variant (id + lid) that has been seen as active
        const allParticipantIds = participants.flatMap((p) => [p.id, p.lid].filter(Boolean));
        const inactiveSet = new Set(getInactiveUsers(chatId, allParticipantIds));
        // A participant is inactive only if BOTH their id AND lid are inactive
        const toKick = participants.filter((p) => {
          if (isBot(p.id) || isBot(p.lid)) return false;
          if (adminIds.has(p.id)) return false;
          const idInactive = inactiveSet.has(p.id);
          const lidInactive = !p.lid || inactiveSet.has(p.lid);
          return idInactive && lidInactive;
        });
        if (toKick.length === 0) {
          await extra.react('✅');
          return extra.reply('✅ No inactive members to remove. Everyone has been active!');
        }
        const jids = toKick.map((p) => p.id);
        const tagLines = jids.map((jid) => `@${jid.split('@')[0].split(':')[0]}`).join(' ');
        await sock.sendMessage(chatId, {
          text: `🧹 *Removing ${toKick.length} inactive member(s)* (no message activity tracked):\n\n${tagLines}`,
          mentions: jids,
        });
        await sock.groupParticipantsUpdate(chatId, jids, 'remove');
        await extra.react('✅');
        await sock.sendMessage(
          chatId,
          {
            text: `✅ Removed *${toKick.length}* inactive member(s) successfully.`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Kickinactive command error:', error);
        try {
          await extra.react('❌');
        } catch (_) {}
        await extra.reply('❌ Failed to remove inactive members. Make sure I am admin.');
      }
    },
  },

  // ---- .killgc (kil) ----
  {
    name: 'killgc',
    aliases: ['kil', 'killgv', 'killgroup'],
    description: 'Kick all members from a group and leave. Optionally pass a group link.',
    usage: '.killgc [group link]',
    botAdminNeeded: true,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const replyTo = extra.from;
      const inviteCode = extractInviteCode(args[0]);
      try {
        let targetGroupJid;
        // ── Mode A: group link provided
        if (inviteCode) {
          try {
            targetGroupJid = await sock.groupAcceptInvite(inviteCode);
          } catch (joinErr) {
            const msg406 = joinErr.message?.includes('406') || joinErr.output?.statusCode === 406;
            if (msg406) {
              try {
                const preview = await sock.groupGetInviteInfo(inviteCode);
                targetGroupJid = preview.id;
              } catch (_) {
                return extra.reply('❌ Already in that group but could not resolve its ID.');
              }
            } else {
              return extra.reply(`❌ Could not join group: ${joinErr.message}`);
            }
          }
          // ── Remote admin check — required before doing anything else ───
          const meta = await sock.groupMetadata(targetGroupJid);
          if (!Array.isArray(meta?.participants) || meta.participants.length === 0) {
            return extra.reply(
              '❌ Could not load the complete group member list. No members were removed.',
            );
          }
          if (!(await botIsAdmin(sock, meta))) {
            await sock.groupLeave(targetGroupJid).catch(() => {});
            return extra.reply('❌ Bot is not admin in that group. Aborting.');
          }
          // Fall through to kick logic below using this meta (skip re-fetch)
          return await runKill(sock, targetGroupJid, meta, replyTo, extra, true);
        } else {
          if (!extra.isGroup) {
            return extra.reply(
              '❌ Run this inside a group, or pass a group link:\n' +
                '`.killgc https://chat.whatsapp.com/XXXX`',
            );
          }
          targetGroupJid = extra.from;
          const meta = await sock.groupMetadata(targetGroupJid);
          if (!Array.isArray(meta?.participants) || meta.participants.length === 0) {
            return extra.reply(
              '❌ Could not load the complete group member list. No members were removed.',
            );
          }
          if (!(await botIsAdmin(sock, meta))) {
            return extra.reply('❌ Bot is not admin in this group. Aborting.');
          }
          return await runKill(sock, targetGroupJid, meta, replyTo, extra, false);
        }
      } catch (error) {
        console.error('[killgc]', error.message);
        await sock
          .sendMessage(replyTo, {
            text: `❌ Kill GC failed: ${error.message}`,
          })
          .catch(() => {});
      }
    },
  },

  // ---- .listeners (le) ----
  {
    name: 'listeners',
    aliases: ['le', 'protections', 'groupsettings', 'antistatus', 'grouplisteners'],
    description: 'Show active group listeners and protections supported by this bot',
    usage: '.listeners',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isAdmin, isOwner, groupMetadata, prefix, reply } = extra || {};
      if (!isGroup || !from || !String(from).endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isAdmin && !isOwner) {
        return reply('❌ You must be a group admin to use this command.');
      }
      try {
        const settings = database.getGroupSettings(from) || {};
        const enabled = (key) => Boolean(settings[key]);
        const state = (key) => (enabled(key) ? 'ON ✅' : 'OFF ❌');
        const icon = (key) => (enabled(key) ? '✅' : '❌');
        const pfx = typeof prefix === 'string' && prefix ? prefix : '.';
        const lines = [
          `👂 *Listeners in ${groupMetadata?.subject || 'this group'}*`,
          '',
          `${icon('antipromote')} *Anti-Promote* — ${state('antipromote')}  (${pfx}antipromote on/off)`,
          `${icon('antidemote')} *Anti-Demote* — ${state('antidemote')}  (${pfx}antidemote on/off)`,
          `${icon('antigroupmention')} *Anti-Group-Mention* — ${state('antigroupmention')}  (${pfx}antigroupmention on/off)`,
          `${icon('antigroupcall')} *Anti-Group-Call* — ${state('antigroupcall')}  (${pfx}antigroupcall on/off)`,
          `${icon('welcome')} *Welcome message* — ${state('welcome')}  (${pfx}welcome on/off)`,
          `${icon('goodbye')} *Goodbye message* — ${state('goodbye')}  (${pfx}goodbye on/off)`,
          '',
          '_This list includes only listeners implemented by this bot. Source-only History, Event message, and Anti-Mass-Mention settings are not available here._',
        ];
        return await reply(lines.join('\n'));
      } catch (error) {
        console.error('[listeners] failed to read group settings:', error.message || error);
        return reply('❌ Could not read this group’s listener settings.');
      }
    },
  },

  // ---- .listoffline (lo) ----
  {
    name: 'listoffline',
    aliases: ['lo', 'listinactive', 'inactiveusers', 'inactivemembers', 'offlinelist'],
    description: 'List all group members not currently reported online',
    usage: '.listoffline',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, reply, groupName } = extra;
      if (!isGroup)
        return reply(global.mess?.notgroup || '❌ This command can only be used in groups.');
      try {
        const { metadata, members } = await loadRosterAndPresence(sock, from);
        const offlineMembers = members.filter((member) => !member.online);
        if (!offlineMembers.length) {
          return reply(
            `✅ All ${members.length} members with visible presence are online in *${metadata.subject || groupName || 'this group'}*. WhatsApp may hide some statuses.`,
          );
        }
        const title = `⚪ *OFFLINE MEMBERS — ${metadata.subject || groupName || 'This Group'}*\nNot currently reported online: ${offlineMembers.length}\n`;
        await sendMemberPages(sock, msg, msg.key?.remoteJid || from, title, offlineMembers);
      } catch (error) {
        return reply('❌ Could not load the full group member list or presence updates.');
      }
    },
  },

  // ---- .listonline (lio) ----
  {
    name: 'listonline',
    aliases: ['lio', 'listactive', 'activeusers', 'activemembers', 'onlinelist'],
    description: 'List every group member whose online presence is visible to the bot',
    usage: '.listonline',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, reply, groupName } = extra;
      if (!isGroup)
        return reply(global.mess?.notgroup || '❌ This command can only be used in groups.');
      try {
        const { metadata, members } = await listonlineLoadRosterAndPresence(sock, from);
        const onlineMembers = members.filter((member) => member.online);
        if (!onlineMembers.length) {
          return reply(
            `🟡 No members are currently reported online in *${metadata.subject || groupName || 'this group'}*. WhatsApp may hide some members’ presence.`,
          );
        }
        const title = `🟢 *ONLINE MEMBERS — ${metadata.subject || groupName || 'This Group'}*\nCurrently visible online: ${onlineMembers.length}`;
        await listonlineSendMemberPages(
          sock,
          msg,
          msg.key?.remoteJid || from,
          title,
          onlineMembers,
        );
      } catch (error) {
        console.error('[listonline] failed to load group presence:', error?.message || error);
        return reply('❌ Could not load the full group member list or presence updates.');
      }
    },
  },

  // ---- .listrequests (lrs) ----
  {
    name: 'listrequests',
    aliases: ['lrs', 'joinrequests', 'listjoinrequests', 'pendingrequests', 'pendinglist'],
    description: 'List pending join requests in the group',
    usage: '.listrequests',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, reply } = extra;
      if (!isGroup) return reply('❌ This command only works in groups.');
      if (!isBotAdmin) return reply('❌ The bot must be an admin to list join requests.');
      if (!isAdmin && !isOwner) return reply('❌ Only group admins can use this command.');
      try {
        const pendingJids = await fetchAutoApprovePendingJids(sock, from);
        if (pendingJids.length === 0) {
          return reply('📭 No pending join requests in this group.');
        }
        const entries = pendingJids.map((jid, index) => ({
          jid,
          line: `${index + 1}. @${jid.split('@')[0]}`,
        }));
        const list = entries.map((entry) => entry.line).join('\n');
        const text = `📋 *PENDING JOIN REQUESTS*\n\n📊 Total: *${entries.length}* request(s)\n\n${list}\n\n_Use the group approval or rejection commands to manage requests._`;
        await sock.sendMessage(
          from,
          {
            text,
            mentions: entries.map((entry) => entry.jid),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[listrequests] failed to list requests:', error.message || error);
        return reply('❌ Failed to list join requests. Please try again later.');
      }
    },
  },

  // ---- .mute ----
  {
    name: 'mute',
    aliases: ['silence', 'closegroup', 'mutegroup'],
    description: 'Mute a user (auto-deletes their messages) or lock the whole group',
    usage: '.mute @user OR .mute (locks group)',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const jid = extra.from;
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        const quoted = ctx?.participant && ctx.stanzaId ? ctx.participant : null;
        const target = mentioned[0] || quoted;
        // ── No target → lock whole group
        if (!target) {
          await sock.groupSettingUpdate(jid, 'announcement');
          return extra.reply(
            '🔒 *Group Locked*\n\nOnly admins can send messages now.\nUse `.unmute` to reopen.',
          );
        }
        // ── Validate target
        const botId = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
        if (botId && (target === botId || target === sock.user?.id)) {
          return extra.reply('🤖 I cannot mute myself!');
        }
        const isTargetAdmin = extra.groupMetadata?.participants?.some(
          (p) =>
            (p.id === target || p.lid === target) &&
            (p.admin === 'admin' || p.admin === 'superadmin'),
        );
        if (isTargetAdmin) {
          return extra.reply('❌ Cannot mute a group admin!');
        }
        // ── Mute the user
        muteDatabase.muteUser(jid, target);
        muteDatabase.clearWarnings(jid, target);
        // wipe their warns too

        const num = target.split('@')[0];
        await sock.sendMessage(
          jid,
          {
            text:
              `🔇 *User Muted*\n\n` +
              `👤 @${num} has been muted.\n` +
              `🗑️ Their messages will be automatically deleted.\n` +
              `⚠️ Their warnings have been cleared.\n\n` +
              `_Use .unmute @user to restore their access._`,
            mentions: [target],
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[mute] error:', err);
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .permission (per) ----
  {
    name: 'permission',
    aliases: ['per', 'grouppermission', 'gcpermission', 'groupedit', 'gcpermissions'],
    description: 'Set who can edit group information',
    usage: '.permission admins|all',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, prefix, reply, react } = extra;
      const setting = (args || []).join(' ').trim().toLowerCase();
      const commandPrefix = prefix || '.';
      if (!isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isBotAdmin) return reply('❌ The bot must be an admin in this group.');
      if (!isAdmin && !isOwner) {
        return reply('❌ You must be a group admin to change group permissions.');
      }
      if (!setting) {
        return reply(
          `🔐 *Group Information Permissions*\n\n` +
            `• \`${commandPrefix}permission admins\` — only admins can edit group info\n` +
            `• \`${commandPrefix}permission all\` — all members can edit group info`,
        );
      }
      const adminsOnly = ['admin', 'admins', 'locked', 'lock'].includes(setting);
      const allMembers = ['all', 'members', 'unlocked', 'unlock'].includes(setting);
      if (!adminsOnly && !allMembers) {
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        }
        return reply(
          `❌ Choose \`${commandPrefix}permission admins\` or \`${commandPrefix}permission all\`.`,
        );
      }
      const mode = adminsOnly ? 'locked' : 'unlocked';
      try {
        await sock.groupSettingUpdate(from, mode);
      } catch (error) {
        console.error('[permission] WhatsApp setting failed:', error?.message || error);
        if (typeof react === 'function') {
          try {
            await react('❌');
          } catch (_) {}
        }
        return reply(
          '❌ Failed to update group information permissions. Check the bot’s admin status and try again.',
        );
      }
      try {
        database.updateGroupSettings(from, {
          groupInfoPermission: mode,
        });
      } catch (error) {
        console.error('[permission] database persistence failed:', error?.message || error);
        return reply(
          '⚠️ WhatsApp changed group permissions, but the bot could not save them to the database.',
        );
      }
      if (typeof react === 'function') {
        try {
          await react('✅');
        } catch (_) {}
      }
      return reply(
        adminsOnly
          ? '🔐 Group information can now be edited by *admins only*. The setting was saved to the database.'
          : '🔓 Group information can now be edited by *all members*. The setting was saved to the database.',
      );
    },
  },

  // ---- .promote (pro) ----
  {
    name: 'promote',
    aliases: ['pro', 'makeadmin', 'promoteuser'],
    description: 'Promote member to admin',
    usage: '.promote @user',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let target;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        if (mentioned && mentioned.length > 0) {
          target = mentioned[0];
        } else if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          target = ctx.participant;
        } else {
          return extra.reply(
            '❌ Please mention or reply to the user to promote!\n\nExample: .promote @user',
          );
        }
        // Fetch FRESH group metadata to avoid stale cache
        const freshMetadata = await sock.groupMetadata(extra.from);
        // Use findParticipant for LID-aware matching with fresh metadata
        const foundParticipant = promoteFindParticipant(freshMetadata.participants, target);
        if (!foundParticipant) {
          return extra.reply('❌ User not found in group!');
        }
        // Check if already admin using fresh data
        if (foundParticipant.admin === 'admin' || foundParticipant.admin === 'superadmin') {
          return extra.reply('❌ This user is already an admin!');
        }
        await sock.groupParticipantsUpdate(extra.from, [target], 'promote');
        await sock.sendMessage(
          extra.from,
          {
            text: `✅ @${target.split('@')[0]} is now an admin!`,
            mentions: [target],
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

  // ---- .promoteall (pa) ----
  {
    name: 'promoteall',
    aliases: ['pa', 'promoteeveryone', 'makealladmin', 'allpromote'],
    description: 'Promote all regular members to admin; group owner and bot are protected.',
    usage: '.promoteall confirm',
    botAdminNeeded: true,
    groupOnly: true,
    ownerOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isOwner, isSudo, isBotAdmin, reply, react } = extra;
      if (!isOwner && !isSudo) {
        return reply('❌ Only the bot owner can use this command.');
      }
      if (!isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isBotAdmin) {
        return reply('❌ The bot must be a group admin to promote members.');
      }
      if (!args.some((arg) => String(arg).toLowerCase() === 'confirm')) {
        return reply(
          '⚠️ This will promote every regular member in the group. Confirm with `.promoteall confirm`.',
        );
      }
      try {
        const metadata = await sock.groupMetadata(from);
        const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
        if (participants.length === 0) {
          return reply('❌ Could not read the group member list. Try again.');
        }
        const bareId = (jid) =>
          String(jid || '')
            .split('@')[0]
            .split(':')[0];
        const protectedIds = new Set(
          [sock.user?.id, sock.user?.lid, metadata.owner, metadata.creator]
            .filter(Boolean)
            .map(bareId),
        );
        const targets = participants.filter((participant) => {
          if (!participant || participant.admin) return false;
          const candidateIds = [
            participant.id,
            participant.phoneNumber,
            participant.pn,
            participant.userJid,
            participant.lid,
          ].filter((jid) => typeof jid === 'string' && jid);
          if (!candidateIds.length) return false;
          if (candidateIds.some((jid) => protectedIds.has(bareId(jid)))) return false;
          return typeof participant.id === 'string' && participant.id.length > 0;
        });
        const groupName = metadata.subject || 'this group';
        if (targets.length === 0) {
          return reply(
            `ℹ️ Everybody is already an admin or otherwise protected in *${groupName}*.`,
          );
        }
        const targetJids = targets.map((participant) => participant.id);
        await sock.groupParticipantsUpdate(from, targetJids, 'promote');
        try {
          await react('✅');
        } catch (_) {}
        const names = targets
          .slice(0, 10)
          .map((participant) => `• @${bareId(participant.id)}`)
          .join('\n');
        const more = targets.length > 10 ? `\n…and ${targets.length - 10} more` : '';
        return reply(
          `👑 *Promoteall done:* promoted ${targets.length} member${targets.length === 1 ? '' : 's'} to admin in *${groupName}*.\n\n${names}${more}`,
          {
            mentions: targetJids.slice(0, 10),
          },
        );
      } catch (error) {
        try {
          await react('❌');
        } catch (_) {}
        return reply(
          `❌ *Promoteall failed:* ${String(error?.message || 'The group update was rejected.').slice(0, 300)}`,
        );
      }
    },
  },

  // ---- .reject (rej) ----
  {
    name: 'reject',
    aliases: ['rej', 'rejectjoin', 'declinejoin', 'decline', 'rejectrequest'],
    description: 'Reject pending group join requests',
    usage: '.reject all | @user',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply, react } = extra;
      const sub = args[0]?.toLowerCase();
      const getPending = async () => {
        try {
          return await fetchAutoApprovePendingJids(sock, from);
        } catch {
          return [];
        }
      };
      // ── reject all
      if (sub === 'all') {
        const jids = await getPending();
        if (!jids.length) return reply(`⚠️ No pending join requests.`);
        await sock.groupRequestParticipantsUpdate(from, jids, 'reject');
        await react('✅');
        return await sock.sendMessage(
          from,
          {
            text: `🚫 *Rejected ${jids.length} join request${jids.length !== 1 ? 's' : ''}.*`,
          },
          {
            quoted: msg,
          },
        );
      }
      // ── reject @user
      const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.participant;
      let targetJid = mentioned[0] || quoted || null;
      if (!targetJid && args[0]) {
        const num = args[0].replace(/\D/g, '');
        if (num.length >= 7) targetJid = `${num}@s.whatsapp.net`;
      }
      if (!targetJid) {
        return reply(
          `❌ *Usage:*\n` +
            `  .reject all — reject all pending requests\n` +
            `  .reject @user — reject a specific user`,
        );
      }
      await sock.groupRequestParticipantsUpdate(from, [targetJid], 'reject');
      await react('✅');
      const num = targetJid.split('@')[0];
      return await sock.sendMessage(
        from,
        {
          text: `🚫 *@${num}*'s join request has been rejected.`,
          mentions: [targetJid],
        },
        {
          quoted: msg,
        },
      );
    },
  },

  // ---- .rejectall (ra) ----
  {
    name: 'rejectall',
    aliases: ['ra', 'declineall', 'rejecteall', 'allreject'],
    description: 'Reject all pending group join requests after confirmation',
    usage: '.rejectall confirm',
    adminOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, isGroup, isAdmin, isOwner, isBotAdmin, reply, react } = extra;
      if (!isGroup || typeof from !== 'string' || !from.endsWith('@g.us')) {
        return reply('❌ This command only works in groups.');
      }
      if (!isAdmin && !isOwner) {
        return reply('❌ You must be a group admin to use this command.');
      }
      if (!isBotAdmin) {
        return reply('❌ The bot must be a group admin to reject join requests.');
      }
      if (String(args?.[0] || '').toLowerCase() !== 'confirm' || args.length !== 1) {
        return reply(
          '⚠️ This rejects every pending join request. To proceed, run: .rejectall confirm',
        );
      }
      if (
        typeof sock.groupRequestParticipantsList !== 'function' ||
        typeof sock.groupRequestParticipantsUpdate !== 'function'
      ) {
        return reply('❌ This WhatsApp runtime does not support group join-request management.');
      }
      try {
        const jids = await fetchAutoApprovePendingJids(sock, from);
        if (!jids.length) return reply('📭 No pending join requests in this group.');
        await sock.groupRequestParticipantsUpdate(from, jids, 'reject');
        try {
          if (typeof react === 'function') await react('✅');
        } catch (_) {}
        return reply(`✅ Successfully rejected *${jids.length}* pending join request(s).`);
      } catch (error) {
        try {
          if (typeof react === 'function') await react('❌');
        } catch (_) {}
        return reply(
          `❌ Failed to reject pending join requests: ${error?.message || 'WhatsApp request failed.'}`,
        );
      }
    },
  },

  // ---- .resetwarn (rw) ----
  {
    name: 'resetwarn',
    aliases: ['rw', 'resetwarning', 'clearwarn', 'unwarn', 'delwarn', 'clearwarnings'],
    description: 'Reset all warnings for a user',
    usage: '.resetwarn @user',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        let target;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        if (mentioned && mentioned.length > 0) {
          target = mentioned[0];
        } else if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
          target = ctx.participant;
        } else {
          return extra.reply(
            '❌ Please mention or reply to the user to reset warnings!\n\nExample: .resetwarn @user',
          );
        }
        // Get current warnings before clearing
        const currentWarnings = resetwarnDatabase.getWarnings(extra.from, target);
        if (currentWarnings.count === 0) {
          return extra.reply(`✅ @${target.split('@')[0]} has no warnings to reset.`, {
            mentions: [target],
          });
        }
        // Clear all warnings
        resetwarnDatabase.clearWarnings(extra.from, target);
        await sock.sendMessage(
          extra.from,
          {
            text: `✅ *Warnings Reset*\n\n👤 User: @${target.split('@')[0]}\n⚠️ Previous warnings: ${currentWarnings.count}\n\nAll warnings have been cleared.`,
            mentions: [target],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('ResetWarn command error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .revokelink (rl) ----
  {
    name: 'revokelink',
    aliases: ['rl', 'resetlink', 'revoke', 'newlink', 'revokeinvite'],
    description: 'Reset the group invite link (old links stop working)',
    usage: '.revokelink',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        if (extra.react) await extra.react('🔁').catch(() => {});
        const code = await sock.groupRevokeInvite(extra.from);
        if (!code) throw new Error('WhatsApp did not return a new invite code.');
        const link = `https://chat.whatsapp.com/${code}`;
        const name = extra.groupMetadata?.subject || 'this group';
        if (extra.react) await extra.react('✅').catch(() => {});
        await extra.reply(
          `🔁 *Invite link reset*\n\n` +
            `Group: *${name}*\n` +
            `New link:\n${link}\n\n` +
            `⚠️ Every old link for this group is now dead.`,
        );
      } catch (error) {
        console.error('[revokelink]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        const denied = /not-authorized|401|403|forbidden/i.test(error.message || '');
        await extra.reply(
          denied
            ? '❌ I cannot reset the link. Make sure the bot is an admin.'
            : `❌ Failed to reset link: ${error.message}`,
        );
      }
    },
  },

  // ---- .setgdesc (sgd) ----
  {
    name: 'setgdesc',
    aliases: ['sgd', 'setdesc', 'setgroupdesc', 'setdescription', 'gdescset'],
    description: 'Change or clear the group description',
    usage: '.setgdesc <text> | .setgdesc clear | reply + .setgdesc',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const raw = (args || []).join(' ').trim();
      const quoted = getQuotedText(msg);
      const current = extra.groupMetadata?.desc?.trim() || '';
      const groupName = extra.groupMetadata?.subject || 'This group';
      const clear = ['clear', 'off', 'remove', 'delete', 'none'].includes(raw.toLowerCase());
      const next = clear ? '' : raw || quoted;
      if (!next && !clear) {
        return extra.reply(
          `📝 *Group Description*\n\n` +
            `Group: *${groupName}*\n` +
            `Current:\n${current || '_No description set._'}\n\n` +
            `*Usage:*\n` +
            `  .setgdesc Welcome to the group\n` +
            `  .setgdesc   _(reply to a message)_\n` +
            `  .setgdesc clear`,
        );
      }
      try {
        if (extra.react) await extra.react('✏️').catch(() => {});
        // Passing undefined deletes the description (Baileys rc14).
        await sock.groupUpdateDescription(extra.from, clear ? undefined : next);
        if (extra.react) await extra.react('✅').catch(() => {});
        if (clear) {
          return extra.reply('✅ Group description *removed*.');
        }
        await extra.reply(`✅ *Group description updated*\n\n${next}`);
      } catch (error) {
        console.error('[setgdesc]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        const denied = /not-authorized|401|403|forbidden/i.test(error.message || '');
        await extra.reply(
          denied
            ? '❌ I do not have permission to change the description. Make sure the bot is admin and the group is not locked.'
            : `❌ Failed to update description: ${error.message}`,
        );
      }
    },
  },

  // ---- .setgname (sgn) ----
  {
    name: 'setgname',
    aliases: ['sgn', 'setsubject', 'setgroupname', 'gname', 'gnameset'],
    description: 'Change the group name',
    usage: '.setgname <new name>',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const current = extra.groupMetadata?.subject || 'this group';
      const name = (args || []).join(' ').trim();
      if (!name) {
        return extra.reply(
          `🏷️ *Group Name*\n\n` +
            `Current: *${current}*\n\n` +
            `Usage: .setgname <new name>\n` +
            `Example: .setgname June-X Hangout`,
        );
      }
      if (name.length > MAX_SUBJECT) {
        return extra.reply(`❌ Group name is too long (${name.length}/${MAX_SUBJECT} characters).`);
      }
      try {
        if (extra.react) await extra.react('✏️').catch(() => {});
        await sock.groupUpdateSubject(extra.from, name);
        if (extra.react) await extra.react('✅').catch(() => {});
        await extra.reply(`✅ *Group name updated*\n\n${current}  →  *${name}*`);
      } catch (error) {
        console.error('[setgname]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        const denied = /not-authorized|401|403|forbidden/i.test(error.message || '');
        await extra.reply(
          denied
            ? '❌ I do not have permission to change the group name. Make sure the bot is admin and the group is not locked.'
            : `❌ Failed to update group name: ${error.message}`,
        );
      }
    },
  },

  // ---- .setgoodbye (sg) ----
  {
    name: 'setgoodbye',
    aliases: ['sg', 'goodbyetext', 'goodbyeset'],
    description: 'Set the goodbye message (use @user for the member)',
    usage: '.setgoodbye <message>',
    adminOnly: true,
    botAdminNeeded: true,
    desc: 'Set custom goodbye message',
    groupOnly: true,
    execute: async (sock, msg, args) => {
      try {
        const groupId = msg.key.remoteJid;
        if (!args.length) {
          const groupSettings = setgoodbyeDb.getGroupSettings(groupId);
          return await sock.sendMessage(
            groupId,
            {
              text: `📝 *Current Goodbye Message*\n\n${groupSettings.goodbyeMessage}\n\n*Usage:* .setgoodbye <message>\n\n*Tip:* Use @user to mention the member who left`,
            },
            {
              quoted: msg,
            },
          );
        }
        const goodbyeMessage = args.join(' ');
        if (goodbyeMessage.length > 500) {
          return await sock.sendMessage(
            groupId,
            {
              text: '❌ Goodbye message is too long! Maximum 500 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        setgoodbyeDb.updateGroupSettings(groupId, {
          goodbyeMessage,
        });
        await sock.sendMessage(
          groupId,
          {
            text: `✅ Goodbye message updated!\n\n*Preview:*\n${goodbyeMessage.replace('@user', '@' + msg.key.participant.split('@')[0])}`,
            mentions: [msg.key.participant],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Set Goodbye Error:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: `❌ Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .setgroupprofile (sgp) ----
  {
    name: 'setgroupprofile',
    aliases: ['sgp', 'setgrouppp', 'setgrouppic', 'groupprofileset'],
    description: "Set the group's profile picture",
    usage: '.setgroupprofile (send or reply to an image)',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        let imageMessage = null;
        // Check if image is directly attached to this message
        if (msg.message?.imageMessage) {
          imageMessage = msg;
        }
        // Check if image is in a quoted/replied message
        if (!imageMessage) {
          const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
          if (quoted?.imageMessage) {
            imageMessage = {
              key: {
                remoteJid: chatId,
                fromMe: false,
                id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                participant: msg.message.extendedTextMessage.contextInfo.participant,
              },
              message: quoted,
            };
          }
        }
        if (!imageMessage) {
          return extra.reply('❌ Please send an image or reply to an image with this command.');
        }
        await sock.sendMessage(chatId, {
          react: {
            text: '🖼️',
            key: msg.key,
          },
        });
        const buffer = await downloadMediaMessage(
          imageMessage,
          'buffer',
          {},
          {
            logger: undefined,
          },
        );
        await sock.updateProfilePicture(chatId, buffer);
        await extra.reply('✅ Group profile picture updated successfully!');
      } catch (error) {
        console.error('setgroupprofile error:', error);
        if (error.message?.includes('not-authorized') || error.output?.statusCode === 401) {
          return extra.reply('❌ I do not have permission to change the group picture.');
        }
        extra.reply('❌ Failed to update group profile picture.');
      }
    },
  },

  // ---- .setsticker (ses) ----
  {
    name: 'setsticker',
    aliases: ['ses', 'stickeraction', 'stickertrigger', 'stickerset'],
    description: 'Set a sticker to trigger a group action on the quoted member when sent',
    usage: '.setsticker <action> - reply to a sticker .setsticker list .setsticker clear <action>',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const sub = args[0]?.toLowerCase();
        if (!sub) {
          const actionLines = setstickerValidActions
            .map((a) => `  • *${a}* — ${ACTION_DESC[a]}`)
            .join('\n');
          return extra.reply(
            `🎭 *Set Sticker Trigger*\n━━━━━━━━━━━━━━━\n\n` +
              `Reply to a sticker with:\n` +
              `*.setsticker <action>*\n\n` +
              `When an admin replies to a member's message with that sticker, the action is applied to the *quoted member*.\n\n` +
              `*Actions:*\n${actionLines}\n\n` +
              `*Other commands:*\n` +
              `  .setsticker list\n` +
              `  .setsticker clear <action>`,
          );
        }
        const groupSettings = setstickerDatabase.getGroupSettings(extra.from);
        const stickerActions = groupSettings.stickerActions || {};
        if (sub === 'list') {
          const entries = Object.entries(stickerActions);
          if (!entries.length) return extra.reply('📋 No sticker triggers set for this group.');
          const lines = entries
            .map(([action]) => `  • *${action}* → ${ACTION_DESC[action]} ✅`)
            .join('\n');
          return extra.reply(
            `📋 *Sticker Triggers*\n━━━━━━━━━━━━━━━\n\n${lines}\n\n` +
              `_Reply to a member's message with the set sticker to trigger the action._`,
          );
        }
        if (sub === 'clear') {
          const toClear = args[1]?.toLowerCase();
          if (!toClear || !setstickerValidActions.includes(toClear)) {
            return extra.reply(
              `❌ Specify a valid action to clear:\n${setstickerValidActions.join(', ')}`,
            );
          }
          if (!stickerActions[toClear]) {
            return extra.reply(`❌ No sticker trigger set for *${toClear}*.`);
          }
          delete stickerActions[toClear];
          setstickerDatabase.updateGroupSettings(extra.from, {
            stickerActions,
          });
          return extra.reply(`✅ Sticker trigger for *${toClear}* cleared.`);
        }
        if (!setstickerValidActions.includes(sub)) {
          return extra.reply(
            `❌ Invalid action. Valid actions:\n${setstickerValidActions.join(', ')}`,
          );
        }
        const ctx = extractContextInfo(msg);
        const quotedSticker = ctx?.quotedMessage?.stickerMessage;
        if (!quotedSticker) {
          return extra.reply('❌ Please *reply to a sticker* to set it as the trigger!');
        }
        // Use fileSha256 as primary, fileEncSha256 as fallback
        const hash =
          toBase64Hash(quotedSticker.fileSha256) || toBase64Hash(quotedSticker.fileEncSha256);
        if (!hash)
          return extra.reply('❌ Could not read sticker fingerprint. Try a different sticker.');
        // Store both hashes so the trigger can match on either
        stickerActions[sub] = {
          fileSha256: toBase64Hash(quotedSticker.fileSha256) || null,
          fileEncSha256: toBase64Hash(quotedSticker.fileEncSha256) || null,
        };
        setstickerDatabase.updateGroupSettings(extra.from, {
          stickerActions,
        });
        return extra.reply(
          `✅ *Sticker trigger set!*\n\n` +
            `⚡ Action: *${sub}*\n` +
            `📌 ${ACTION_DESC[sub]}\n\n` +
            `_When an admin replies to a member's message with this sticker, *${sub}* will be applied to the quoted member._`,
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .setwelcome (sw) ----
  {
    name: 'setwelcome',
    aliases: ['sw', 'welcometext', 'welcomeset'],
    description: 'Set the welcome message',
    usage: '.setwelcome <message> | .setwelcome nopp | .setwelcome reset',
    adminOnly: true,
    botAdminNeeded: true,
    desc: 'Set custom welcome/goodbye message or toggle no-profile-photo mode',
    groupOnly: true,
    execute: async (sock, msg, args) => {
      try {
        const groupId = msg.key.remoteJid;
        const groupSettings = setwelcomeDb.getGroupSettings(groupId);
        // No args: show current settings
        if (!args.length) {
          const noppStatus = groupSettings.welcomeNoPP
            ? '✅ ON (text only)'
            : '❌ OFF (with profile photo)';
          return await sock.sendMessage(
            groupId,
            {
              text:
                `📝 *Welcome Settings*\n\n` +
                `*Message:*\n${groupSettings.welcomeMessage}\n\n` +
                `*No-photo mode (nopp):* ${noppStatus}\n\n` +
                `*Variables you can use:*\n` +
                `• @user — member's phone number\n` +
                `• @group — group name\n` +
                `• groupDesc — group description\n` +
                `• time — current time\n` +
                `• #memberCount — member count\n` +
                `• botName — bot name\n\n` +
                `*Commands:*\n` +
                `• .setwelcome <message> — set custom message\n` +
                `• .setwelcome nopp — toggle no-photo mode\n` +
                `• .setwelcome reset — restore default message`,
            },
            {
              quoted: msg,
            },
          );
        }
        const input = args.join(' ').trim();
        // nopp toggle
        if (input.toLowerCase() === 'nopp') {
          const newNoPP = !groupSettings.welcomeNoPP;
          setwelcomeDb.updateGroupSettings(groupId, {
            welcomeNoPP: newNoPP,
          });
          return await sock.sendMessage(
            groupId,
            {
              text:
                `🖼️ *No-photo mode* is now *${newNoPP ? 'ON' : 'OFF'}*.\n\n` +
                (newNoPP
                  ? 'Welcome & goodbye messages will be sent as *text only* (no profile photo).'
                  : 'Welcome & goodbye messages will include the *member profile photo* (or group photo as fallback).'),
            },
            {
              quoted: msg,
            },
          );
        }
        // reset to default
        if (input.toLowerCase() === 'reset') {
          setwelcomeDb.updateGroupSettings(groupId, {
            welcomeMessage: setwelcomeDb.getDefaultGroupSettings().welcomeMessage,
          });
          return await sock.sendMessage(
            groupId,
            {
              text: `✅ Welcome message reset to default.`,
            },
            {
              quoted: msg,
            },
          );
        }
        // Set custom message
        if (input.length > 500) {
          return await sock.sendMessage(
            groupId,
            {
              text: '❌ Welcome message is too long! Maximum 500 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        setwelcomeDb.updateGroupSettings(groupId, {
          welcomeMessage: input,
        });
        const preview = input
          .replace(/@user/g, '@' + (msg.key.participant || msg.key.remoteJid).split('@')[0])
          .replace(/@group/g, 'This Group')
          .replace(/groupDesc/g, 'Group description here')
          .replace(
            /time/g,
            new Date().toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            }),
          )
          .replace(/#memberCount/g, '?')
          .replace(/botName/g, setwelcomeDb.getBotSetting('botName'));
        await sock.sendMessage(
          groupId,
          {
            text: `✅ *Welcome message updated!*\n\n*Preview:*\n${preview}`,
            mentions: [msg.key.participant],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Set Welcome Error:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: `❌ Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .staff (staf) ----
  {
    name: 'staff',
    aliases: ['staf', 'admins', 'adminlist', 'stafflist'],
    description: 'Show group staff / admin list with group info',
    usage: '.staff',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const { from, reply } = extra;
      try {
        const groupMetadata = await sock.groupMetadata(from);
        const participants = groupMetadata.participants;
        const admins = participants.filter((p) => p.admin);
        let pp;
        try {
          pp = await sock.profilePictureUrl(from, 'image');
        } catch {
          pp = null;
        }
        const owner =
          groupMetadata.owner || admins.find((p) => p.admin === 'superadmin')?.id || null;
        const adminList = admins.map((v, i) => `${i + 1}. @${v.id.split('@')[0]}`).join('\n');
        const createdDate = groupMetadata.creation
          ? new Date(groupMetadata.creation * 1000).toLocaleDateString()
          : 'Unknown';
        const text = [
          `ℹ️ *GROUP STAFF*`,
          ``,
          `📛 *Group:* ${groupMetadata.subject}`,
          owner ? `👑 *Owner:* @${owner.split('@')[0]}` : null,
          `📅 *Created:* ${createdDate}`,
          `👥 *Members:* ${participants.length}`,
          `🛡️ *Admins:* ${admins.length}`,
          ``,
          `📋 *Admin List:*`,
          adminList,
        ]
          .filter(Boolean)
          .join('\n');
        const mentions = [...admins.map((v) => v.id), owner].filter(Boolean);
        if (pp) {
          await sock.sendMessage(
            from,
            {
              image: {
                url: pp,
              },
              caption: text,
              mentions,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            from,
            {
              text,
              mentions,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (err) {
        console.error('[STAFF] Error:', err.message);
        await reply('❌ Failed to fetch group staff info.');
      }
    },
  },

  // ---- .tagall (ta) ----
  {
    name: 'tagall',
    aliases: ['ta', 'mentionall', 'everyone', 'taggc'],
    description: 'Tag all group members',
    usage: '.tagall <message>',
    adminOnly: false,
    botAdminNeeded: false,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const message = args.join(' ') || 'Everyone!';
        const participants = extra.groupMetadata.participants.map((p) => p.id);
        let text = `📢 *GROUP ANNOUNCEMENT*\n\n`;
        text += `${message}\n\n`;
        text += `👥 Tagged Members:\n`;
        participants.forEach((participant, index) => {
          text += `${index + 1}. @${participant.split('@')[0]}\n`;
        });
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: participants,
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

  // ---- .unmute (unm) ----
  {
    name: 'unmute',
    aliases: ['unm', 'unsilence', 'opengroup', 'unmutegroup'],
    description: 'Unmute a user or reopen the group',
    usage: '.unmute @user OR .unmute (opens group)',
    adminOnly: true,
    botAdminNeeded: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const jid = extra.from;
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const mentioned = ctx?.mentionedJid || [];
        const quoted = ctx?.participant && ctx.stanzaId ? ctx.participant : null;
        const target = mentioned[0] || quoted;
        // ── No target → open whole group
        if (!target) {
          await sock.groupSettingUpdate(jid, 'not_announcement');
          return extra.reply('🔓 *Group Opened*\n\nAll members can send messages again.');
        }
        // ── Unmute specific user
        const removed = unmuteDatabase.unmuteUser(jid, target);
        const num = target.split('@')[0];
        if (!removed) {
          return extra.reply(`ℹ️ @${num} is not muted.`);
        }
        await sock.sendMessage(
          jid,
          {
            text:
              `🔊 *User Unmuted*\n\n` +
              `👤 @${num} has been unmuted.\n` +
              `✅ Their messages will no longer be deleted.`,
            mentions: [target],
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[unmute] error:', err);
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .vcf ----
  {
    name: 'vcf',
    aliases: ['vcard', 'contacts', 'exportcontacts', 'exportvcf'],
    description: 'Export all group members as a VCF contacts file',
    usage: '.vcf',
    adminOnly: true,
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      try {
        await sock.sendMessage(chatId, {
          react: {
            text: '📇',
            key: msg.key,
          },
        });
        const participants = extra.groupMetadata?.participants || [];
        const groupName = extra.groupMetadata?.subject || 'Group';
        // Nudge LID resolution before scanning
        await vcfPreloadLidResolution(sock, participants);
        const botJid = sock.user?.id || '';
        const botPhone =
          (await vcfResolvePhone(sock, botJid)) || botJid.split('@')[0].split(':')[0];
        const validNumbers = [];
        for (const p of participants) {
          // 1. phoneNumber field attached by Baileys v7 groupMetadata()
          let phone = null;
          if (p.phoneNumber) {
            const dec = jidDecode(p.phoneNumber);
            phone = dec?.user?.split(':')[0] || String(p.phoneNumber).split('@')[0].split(':')[0];
          }
          // 2. Full LID resolution (in-memory store → file fallback)
          if (!phone) phone = await vcfResolvePhone(sock, p.id);
          // 3. Last resort — strip plain @s.whatsapp.net JID
          if (!phone && (p.id || '').endsWith('@s.whatsapp.net')) {
            phone = p.id.replace('@s.whatsapp.net', '').split(':')[0];
          }
          if (!phone) continue;
          const digits = phone.replace(/\D/g, '');
          if (!/^\d{7,15}$/.test(digits)) continue;
          if (digits === botPhone) continue;
          // skip bot itself

          validNumbers.push(digits);
        }
        if (validNumbers.length === 0) {
          return await sock.sendMessage(
            chatId,
            {
              text: '❌ No valid phone numbers found in this group.',
            },
            {
              quoted: msg,
            },
          );
        }
        // Build VCF content
        let vcfContent = '';
        validNumbers.forEach((num, index) => {
          vcfContent += `BEGIN:VCARD\n`;
          vcfContent += `VERSION:3.0\n`;
          vcfContent += `FN:${groupName} ${index + 1}\n`;
          vcfContent += `ORG:${groupName};\n`;
          vcfContent += `TEL;TYPE=CELL,VOICE:+${num}\n`;
          vcfContent += `END:VCARD\n`;
        });
        // Write to temp file
        const tempDir = path.join(os.tmpdir(), 'june-x-temp');
        if (!fs.existsSync(tempDir))
          fs.mkdirSync(tempDir, {
            recursive: true,
          });
        const safeName = groupName.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 40);
        const filePath = path.join(tempDir, `${safeName}_contacts.vcf`);
        fs.writeFileSync(filePath, vcfContent);
        const fileBuffer = fs.readFileSync(filePath);
        await sock.sendMessage(
          chatId,
          {
            document: fileBuffer,
            mimetype: 'text/vcard',
            fileName: `${safeName}_contacts.vcf`,
            caption: `📇 *${groupName}* — ${validNumbers.length} contact(s) exported`,
          },
          {
            quoted: msg,
          },
        );
        fs.unlinkSync(filePath);
      } catch (error) {
        console.error('[vcf]', error.message);
        await sock.sendMessage(
          chatId,
          {
            text: `🚫 Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .warn ----
  {
    name: 'warn',
    aliases: ['warning', 'warnuser', 'warninguser'],
    description: 'Warn a user (groups and PM)',
    usage: '.warn @user <reason>',
    adminOnly: false,
    botAdminNeeded: false,
    groupOnly: false,
    async execute(sock, msg, args, extra) {
      try {
        const isGroup = extra.from.endsWith('@g.us');
        const isOwner = msg.key.fromMe || extra.isOwner;
        const configuredMaxWarnings = Number(warnDatabase.getBotSetting('maxWarnings'));
        const maxWarnings =
          Number.isInteger(configuredMaxWarnings) &&
          configuredMaxWarnings >= 1 &&
          configuredMaxWarnings <= 20
            ? configuredMaxWarnings
            : 3;
        let target;
        let reason;
        if (isGroup) {
          // Admin check (group only)
          const senderId = msg.key.participant || msg.participant;
          const senderIsAdmin =
            extra.isAdmin !== undefined
              ? extra.isAdmin
              : extra.groupMetadata?.participants?.some(
                  (p) =>
                    (p.id === senderId || p.lid === senderId) &&
                    (p.admin === 'admin' || p.admin === 'superadmin'),
                );
          if (!senderIsAdmin && !isOwner) {
            return extra.reply('❌ Only group admins can use this command!');
          }
          const ctx = msg.message?.extendedTextMessage?.contextInfo;
          const mentioned = ctx?.mentionedJid || [];
          if (mentioned.length > 0) {
            target = mentioned[0];
          } else if (ctx?.participant && ctx.stanzaId && ctx.quotedMessage) {
            target = ctx.participant;
          } else {
            return extra.reply(
              '❌ Please mention or reply to the user to warn!\n\nExample: .warn @user Breaking rules',
            );
          }
          reason = args.slice(mentioned.length > 0 ? 1 : 0).join(' ') || 'No reason specified';
          // Prevent warning the bot itself
          const botId = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
          const botLid = sock.user?.lid || null;
          if (botId && (target === botId || target === botLid || target === sock.user?.id)) {
            return extra.reply('🤖 I cannot warn myself!');
          }
          // Cannot warn admins
          const foundParticipant = extra.groupMetadata.participants.find(
            (p) =>
              (p.id === target || p.lid === target) &&
              (p.admin === 'admin' || p.admin === 'superadmin'),
          );
          if (foundParticipant) {
            return extra.reply('❌ Cannot warn an admin!');
          }
        } else {
          // PM: only the owner can warn the person in this chat
          if (!isOwner) {
            return extra.reply('❌ Only the owner can use this command in PM!');
          }
          target = extra.from;
          reason = args.join(' ') || 'No reason specified';
        }
        const warningCount = warnDatabase.addWarning(extra.from, target, reason);
        const text = `⚠️ @${target.split('@')[0]}\nWarning: ${warningCount}/${maxWarnings}`;
        await sock.sendMessage(
          extra.from,
          {
            text,
            mentions: [target],
          },
          {
            quoted: msg,
          },
        );
        // Max warnings reached
        if (warningCount >= maxWarnings) {
          if (isGroup) {
            if (extra.isBotAdmin) {
              await sock.groupParticipantsUpdate(extra.from, [target], 'remove');
              warnDatabase.clearWarnings(extra.from, target);
            }
          } else {
            await sock.updateBlockStatus(target, 'block');
            warnDatabase.clearWarnings(extra.from, target);
          }
        }
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .welcome (wel) ----
  {
    name: 'welcome',
    aliases: ['wel', 'welcomeon', 'welcomeoff', 'welcomemsg'],
    description: 'Turn welcome messages on or off',
    usage: '.welcome <on|off>',
    adminOnly: true,
    botAdminNeeded: true,
    desc: 'Enable/disable welcome messages',
    groupOnly: true,
    execute: async (sock, msg, args) => {
      try {
        const groupId = msg.key.remoteJid;
        const action = args[0]?.toLowerCase();
        if (!action || !['on', 'off'].includes(action)) {
          const groupSettings = database.getGroupSettings(groupId);
          const status = groupSettings.welcome ? '✅ Enabled' : '❌ Disabled';
          return await sock.sendMessage(
            groupId,
            {
              text: `👋 *Welcome Messages*\n\nStatus: ${status}\nMessage: ${groupSettings.welcomeMessage}\n\nUsage: .welcome on/off\n\nTo customize: .setwelcome <message>`,
            },
            {
              quoted: msg,
            },
          );
        }
        const enable = action === 'on';
        database.updateGroupSettings(groupId, {
          welcome: enable,
        });
        await sock.sendMessage(
          groupId,
          {
            text: `✅ Welcome messages ${enable ? 'enabled' : 'disabled'}!${enable ? '\n\nNew members will now receive welcome messages.' : ''}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Welcome Error:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: `❌ Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },
];
