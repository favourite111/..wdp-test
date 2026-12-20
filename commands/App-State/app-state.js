// commands/App-State/app-state.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

// archive / unarchive — app-state `regular.archive`.

const { applyChatPatch, explain } = require('../../utils/appState/chatPatch');
const { getQuotedKey } = require('../../utils/viewOnce/quotedMessageKey');

// Helpers for .arch, .una

function createArchiveExecute(shouldArchive) {
  return async function execute(sock, msg, args, extra = {}) {
    const chatId = extra.from || msg.key?.remoteJid;
    const reply = extra.reply;
    if (!chatId) return reply('❌ Could not resolve this chat.');
    try {
      const result = await applyChatPatch(sock, chatId, {
        archive: shouldArchive,
      });
      if (!result.ok) return reply(explain(result.reason));
      return reply(shouldArchive ? '📥 Chat archived.' : '📤 Chat unarchived.');
    } catch (err) {
      return reply(
        `❌ Failed to ${shouldArchive ? 'archive' : 'unarchive'} this chat.\n\n_${err?.message || 'unknown error'}_`,
      );
    }
  };
}

// Helpers for .cm, .cu

// WhatsApp's sentinel for a mute with no end time.
const MUTE_FOREVER = -1;

const OFFSETS = {
  '8h': {
    ms: 8 * 60 * 60 * 1000,
    label: '8 hours',
  },
  '1d': {
    ms: 24 * 60 * 60 * 1000,
    label: '24 hours',
  },
  '1w': {
    ms: 7 * 24 * 60 * 60 * 1000,
    label: '1 week',
  },
  '30d': {
    ms: 30 * 24 * 60 * 60 * 1000,
    label: '30 days',
  },
};

// What the user would reasonably type for each of WhatsApp's three options.
const ALIASES = {
  '8h': '8h',
  '8hours': '8h',
  '8hour': '8h',
  8: '8h',
  '1d': '1d',
  '1day': '1d',
  '24h': '1d',
  '24hours': '1d',
  '1w': '1w',
  '1week': '1w',
  '7d': '1w',
  '7days': '1w',
  week: '1w',
  '30d': '30d',
  '30days': '30d',
  '1m': '30d',
  always: 'always',
  forever: 'always',
  never: 'always',
  inf: 'always',
  0: 'always',
};

/**
 * @returns {{kind:'offset', ms:number, label:string} | {kind:'always'} | null}
 *          null means "not a valid choice" — never a silent default.
 */
function resolveDuration(args) {
  const raw = String((Array.isArray(args) ? args[0] : args) || '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  const key = ALIASES[raw] || raw;
  if (key === 'always')
    return {
      kind: 'always',
    };
  if (OFFSETS[key])
    return {
      kind: 'offset',
      ...OFFSETS[key],
    };
  // A bare number is hours, but only 1-8760 (one year).
  const hours = Number(raw);
  if (Number.isFinite(hours) && hours >= 1 && hours <= 8760) {
    return {
      kind: 'offset',
      ms: Math.round(hours * 60 * 60 * 1000),
      label: `${hours} hour${hours === 1 ? '' : 's'}`,
    };
  }
  return null;
}

/** The exact value to hand to chatModify. */
function muteValueFor(choice) {
  return choice.kind === 'always' ? MUTE_FOREVER : Date.now() + choice.ms;
}

function usageText() {
  return (
    '🔕 *Pick how long to mute this chat.*\n\n' +
    '*Usage:* `.chatmute 8h`\n\n' +
    '*Options:*\n' +
    '• `8h` — 8 hours\n' +
    '• `1w` — 1 week\n' +
    '• `always` — until you unmute\n' +
    '• `1d` / `30d` — or any number of hours, e.g. `.chatmute 3`\n\n' +
    '_No default: a mute with the wrong duration expires without telling you._\n' +
    '_To mute a group member instead, use `.mute @user`._'
  );
}

// Helpers for .cc

function guard(target, extra, verb, onAllow) {
  const chatId = target;
  const isGroup = String(chatId || '').endsWith('@g.us');
  const isOwnerOrSudo = Boolean(extra.isOwner || extra.isSudo);
  // Group: admins or the bot owner may clear it.
  if (isGroup && !isOwnerOrSudo && !extra.isAdmin) {
    return extra.reply(`❌ Only group admins or bot owner can ${verb} this chat.`);
  }
  // DM: only the bot owner may clear it.
  if (!isGroup && !isOwnerOrSudo && !extra.fromMe) {
    return extra.reply(`❌ Only the bot owner can ${verb} DM chats.`);
  }
  return onAllow();
}

// Helpers for .lab, .unl

// The library exposes the label list on the socket when the fork supports it.
// Every accessor is optional, so each one is probed defensively.
function readLabels(sock) {
  try {
    const raw = sock?.labels || sock?.labelList || sock?.store?.labels || null;
    if (!raw) return null;
    if (raw instanceof Map) return [...raw.values()];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'object') return Object.values(raw);
    return null;
  } catch (_) {
    return null;
  }
}

function labelIdAndName(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = entry.id ?? entry.labelId ?? entry.ID;
  const name = entry.name ?? entry.label ?? entry.text ?? entry.color;
  if (id === undefined || id === null) return null;
  return {
    id: String(id),
    name: name === undefined ? '' : String(name),
  };
}

function labelUsageText(verb) {
  return (
    `*Usage:* \`.${verb} <labelId>\`\n\n` +
    '*Example:* `.label 2`\n\n' +
    '_Labels must be created on your phone first — a linked device cannot make one._\n' +
    '_Find the id on your phone: Settings -> Chats -> Labels._'
  );
}

function createLabelExecute(shouldAdd) {
  const name = shouldAdd ? 'label' : 'unlabel';
  const op = shouldAdd ? 'addChatLabel' : 'removeChatLabel';
  return async function execute(sock, msg, args, extra = {}) {
    const chatId = extra.from || msg.key?.remoteJid;
    const reply = extra.reply;
    if (!chatId) return reply('❌ Could not resolve this chat.');
    const labelId = String((Array.isArray(args) ? args[0] : args) || '').trim();
    if (!labelId) return reply(labelUsageText(name));
    // Help early with a name instead of an id, which is the usual mistake.
    const known = readLabels(sock);
    if (known) {
      const byName = known
        .map(labelIdAndName)
        .filter(Boolean)
        .find((l) => l.name.toLowerCase() === labelId.toLowerCase());
      if (byName) {
        return reply(
          `❌ *"${labelId}" is a label name, not an id.*\n\n` +
            `Use \`.${name} ${byName.id}\` instead.\n\n` +
            '_Find the id on your phone: Settings -> Chats -> Labels._',
        );
      }
    }
    try {
      const result = await applyChatPatch(sock, chatId, {
        [op]: {
          labelId,
        },
      });
      if (!result.ok) return reply(explain(result.reason));
      return reply(shouldAdd ? `🏷️ Label ${labelId} added.` : `🏷️ Label ${labelId} removed.`);
    } catch (err) {
      return reply(
        `❌ Failed to ${shouldAdd ? 'add' : 'remove'} that label.\n\n_${err?.message || 'unknown error'}_\n\n` +
          '_If the id is right, check the label still exists on your phone._',
      );
    }
  };
}

// Helpers for .mr

function createMarkExecute(shouldMarkRead) {
  return async function execute(sock, msg, args, extra = {}) {
    const chatId = extra.from || msg.key?.remoteJid;
    const reply = extra.reply;
    if (!chatId) return reply('❌ Could not resolve this chat.');
    try {
      const result = await applyChatPatch(sock, chatId, {
        markRead: shouldMarkRead,
      });
      if (!result.ok) return reply(explain(result.reason));
      return reply(shouldMarkRead ? '✅ Chat marked read.' : '🟢 Chat marked unread.');
    } catch (err) {
      return reply(
        `❌ Failed to mark this chat ${shouldMarkRead ? 'read' : 'unread'}.\n\n_${err?.message || 'unknown error'}_`,
      );
    }
  };
}

// Helpers for .pin, .unp

function createPinExecute(shouldPin) {
  const name = shouldPin ? 'pin' : 'unpin';
  return async function execute(sock, msg, args, extra = {}) {
    const reply = extra.reply;
    // The generic ownerOnly handler also accepts sudo users. This action
    // changes the account's chat list, so restrict it to actual owners.
    if (extra.isOwner !== true) return reply('🔒 This command is owner-only.');
    const parts = Array.isArray(args) ? args : [];
    if (parts.length > 1 || (parts.length === 1 && !/^\+?[1-9]\d{6,14}$/.test(parts[0]))) {
      return reply(`❌ Use .${name} or .${name} 2348012345678 (international number).`);
    }
    const chatId = parts.length
      ? `${parts[0].replace(/^\+/, '')}@s.whatsapp.net`
      : extra.from || msg.key?.remoteJid;
    if (!chatId) return reply('❌ Could not resolve this chat.');
    try {
      // No lastMessages: pin is a pure chat-metadata patch.
      const result = await applyChatPatch(sock, chatId, {
        pin: shouldPin,
      });
      if (!result.ok) return reply(explain(result.reason));
      return reply(shouldPin ? '📌 Chat pinned.' : '📍 Chat unpinned.');
    } catch (err) {
      return reply(
        `❌ Failed to ${shouldPin ? 'pin' : 'unpin'} this chat.\n\n_${err?.message || 'unknown error'}_`,
      );
    }
  };
}

// Helpers for .pn

const MAX_LEN = 25;

// Helpers for .star, .uns

const NO_QUOTE =
  '❌ *Reply to the message you want to %s.*\n\n' +
  '*Usage:* `.star` / `.unstar` as a reply\n' +
  '*Batch:* `.star 3` stars the last 3 messages in this chat\n\n' +
  '_Starred messages are visible only to you, in your own app state._';

function parseCount(args) {
  const raw = Array.isArray(args) ? args[0] : args;
  if (raw === undefined || raw === null || raw === '') return 1;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(Math.floor(n), 50);
}

/** Newest N message keys from the in-memory store, newest first. */
function recentKeys(sock, jid, count) {
  const chat = sock?.botStore?.messages?.get?.(jid);
  if (!chat || !chat.size) return [];
  const out = [];
  const entries = [...chat.values()];
  for (let i = entries.length - 1; i >= 0 && out.length < count; i -= 1) {
    const key = entries[i]?.key;
    if (!key?.id) continue;
    out.push({
      id: key.id,
      fromMe: Boolean(key.fromMe),
      ...(key.participant
        ? {
            participant: key.participant,
          }
        : {}),
    });
  }
  return out;
}

/** Turn a resolved quoted key into a star mutation entry. */
function toStarEntry(key) {
  if (!key?.id) return null;
  return {
    id: key.id,
    fromMe: Boolean(key.fromMe),
    ...(key.participant
      ? {
          participant: key.participant,
        }
      : {}),
  };
}

function createStarExecute(shouldStar) {
  const verb = shouldStar ? 'starred' : 'unstarred';
  return async function execute(sock, msg, args, extra = {}) {
    const chatId = extra.from || msg.key?.remoteJid;
    const reply = extra.reply;
    if (!chatId) return reply('❌ Could not resolve this chat.');
    try {
      let messages = [];
      // 1) A reply wins: star exactly the quoted message.
      const quoted = await getQuotedKey(sock, msg, chatId);
      const quotedEntry = toStarEntry(quoted);
      if (quotedEntry) {
        messages = [quotedEntry];
      } else {
        // 2) No reply, no explicit count, nothing to do safely.
        const wantsBatch = String(args?.[0] ?? '').trim() !== '';
        if (!wantsBatch) {
          return reply(NO_QUOTE.replace('%s', shouldStar ? 'star' : 'unstar'));
        }
        messages = recentKeys(sock, chatId, parseCount(args));
      }
      if (!messages.length) {
        return reply(
          '❌ No messages are in memory for this chat, so there is nothing to ' +
            `${shouldStar ? 'star' : 'unstar'}.\n\n_Reply to a specific message instead._`,
        );
      }
      // One patch per message: chatModificationToAppPatch only reads
      // messages[0], so batching in a single call does nothing.
      let done = 0;
      let firstFailure = null;
      let firstFailureIsReason = false;
      for (const entry of messages) {
        try {
          const result = await applyChatPatch(sock, chatId, {
            star: {
              messages: [entry],
              star: shouldStar,
            },
          });
          if (result.ok) done += 1;
          else if (!firstFailure) {
            firstFailure = result.reason;
            firstFailureIsReason = true;
          }
        } catch (err) {
          if (!firstFailure) firstFailure = err?.message || 'unknown error';
        }
      }
      if (!done) {
        return reply(explain(firstFailure || 'unknown reason'));
      }
      // A refusal reason is shown via explain() (clean text), never as a raw
      // code or library error.
      const failureText = firstFailureIsReason
        ? explain(firstFailure).split('\n')[0].replace(/^❌\s*/, '')
        : firstFailure;
      const partial =
        done < messages.length
          ? `\n\n_${messages.length - done} of ${messages.length} failed${failureText ? ': ' + failureText : ''}_`
          : '';
      return reply(
        `${shouldStar ? '⭐' : '☆'} ${done} message${done === 1 ? '' : 's'} ${verb}.${partial}`,
      );
    } catch (err) {
      return reply(
        `❌ Failed to ${shouldStar ? 'star' : 'unstar'}.\n\n_${err?.message || 'unknown error'}_`,
      );
    }
  };
}

// App-State commands

const commands = [
  // ---- .archive (arch) ----
  {
    name: 'archive',
    aliases: ['arch', 'archivechat', 'chatarchive'],
    description: 'Archive the current chat (app state)',
    usage: '.archive',
    groupOnly: false,
    ownerOnly: false,
    execute: createArchiveExecute(true),
  },

  // ---- .unarchive (una) ----
  {
    name: 'unarchive',
    aliases: ['una', 'unarch', 'restorechat'],
    description: 'Unarchive the current chat (app state)',
    usage: '.unarchive',
    groupOnly: false,
    ownerOnly: false,
    execute: createArchiveExecute(false),
  },

  // ---- .chatmute (cm) ----
  {
    name: 'chatmute',
    aliases: ['cm', 'cmute', 'mutechat', 'mutenotifications'],
    description: 'Mute this chat for a chosen duration (app state)',
    usage: '.chatmute <8h|1w|always|1d|30d|hours>',
    groupOnly: false,
    ownerOnly: false,
    async execute(sock, msg, args, extra = {}) {
      const chatId = extra.from || msg.key?.remoteJid;
      const reply = extra.reply;
      if (!chatId) return reply('❌ Could not resolve this chat.');
      const choice = resolveDuration(args);
      if (!choice) return reply(usageText());
      try {
        const value = muteValueFor(choice);
        const result = await applyChatPatch(sock, chatId, {
          mute: value,
        });
        if (!result.ok) return reply(explain(result.reason));
        if (choice.kind === 'always') {
          return reply('🔕 Chat muted until you unmute it.');
        }
        const until = new Date(value);
        return reply(
          `🔕 Chat muted for ${choice.label} (until ${until.toISOString().replace('T', ' ').slice(0, 16)} UTC).`,
        );
      } catch (err) {
        return reply(`❌ Failed to mute this chat.\n\n_${err?.message || 'unknown error'}_`);
      }
    },
  },

  // ---- .chatunmute (cu) ----
  {
    name: 'chatunmute',
    aliases: ['cu', 'cunmute', 'unmutechat', 'unmutenotifications'],
    description: 'Unmute notifications for this chat (app state)',
    usage: '.chatunmute',
    groupOnly: false,
    ownerOnly: false,
    async execute(sock, msg, args, extra = {}) {
      const chatId = extra.from || msg.key?.remoteJid;
      const reply = extra.reply;
      if (!chatId) return reply('❌ Could not resolve this chat.');
      try {
        // null, not 0. Both produce muted:false, but null is the documented
        // unmute and does not depend on the || undefined quirk.
        const result = await applyChatPatch(sock, chatId, {
          mute: null,
        });
        if (!result.ok) return reply(explain(result.reason));
        return reply('🔔 Chat unmuted.');
      } catch (err) {
        return reply(`❌ Failed to unmute this chat.\n\n_${err?.message || 'unknown error'}_`);
      }
    },
  },

  // ---- .clearchat (cc) ----
  {
    name: 'clearchat',
    aliases: ['cc', 'clearconversation', 'clearchatmsgs'],
    description: 'Clear all messages from this chat but keep the chat itself (app state)',
    usage: '.clearchat',
    groupOnly: false,
    ownerOnly: false,
    async execute(sock, msg, args, extra = {}) {
      const chatId = extra.from || msg.key?.remoteJid;
      const reply = extra.reply;
      if (!chatId) return reply('❌ Could not resolve this chat.');
      return guard(chatId, extra, 'clear', async () => {
        try {
          const result = await applyChatPatch(sock, chatId, {
            clear: true,
          });
          if (!result.ok) return reply(explain(result.reason));
          return reply('_To remove the chat itself_ use .deletechat.');
        } catch (err) {
          return reply(`❌ Failed to clear this chat.\n\n_${err?.message || 'unknown error'}_`);
        }
      });
    },
  },

  // ---- .deletechat (dc) ----
  {
    name: 'deletechat',
    aliases: ['dc', 'removechat', 'chatremove'],
    description: 'Delete this chat from your chat list entirely (app state)',
    usage: '.deletechat',
    groupOnly: false,
    ownerOnly: false,
    async execute(sock, msg, args, extra = {}) {
      const chatId = extra.from || msg.key?.remoteJid;
      const reply = extra.reply;
      if (!chatId) return reply('❌ Could not resolve this chat.');
      const isGroup = String(chatId || '').endsWith('@g.us');
      const isOwnerOrSudo = Boolean(extra.isOwner || extra.isSudo);
      if (isGroup && !isOwnerOrSudo && !extra.isAdmin) {
        return reply('❌ Only group admins or bot owner can delete this chat.');
      }
      if (!isGroup && !isOwnerOrSudo && !extra.fromMe) {
        return reply('❌ Only the bot owner can delete DM chats.');
      }
      try {
        // Only the outcome of a FAILED patch is worth a message, and that
        // reply is safe because the chat still exists.
        //
        // Success must stay silent. `reply` is bound to `from`, so it sends
        // into the chat that was just deleted — and WhatsApp re-creates a
        // chat to hold an incoming message. Confirming the deletion with a
        // message therefore undoes it: the chat reappears with one
        // notification in it, which is what happened on 2026-12-03.
        //
        // There is no second channel to report through (no DMs to owner
        // from here), so a successful delete says nothing.
        const result = await applyChatPatch(sock, chatId, {
          delete: true,
        });
        if (!result.ok) return reply(explain(result.reason));
        return;
      } catch (err) {
        return reply(`❌ Failed to delete this chat.\n\n_${err?.message || 'unknown error'}_`);
      }
    },
  },

  // ---- .label (lab) ----
  {
    name: 'label',
    aliases: ['lab', 'addlabel', 'labelchat'],
    description: 'Attach an existing label to this chat (app state)',
    usage: '.label <labelId>',
    groupOnly: false,
    ownerOnly: false,
    execute: createLabelExecute(true),
  },

  // ---- .unlabel (unl) ----
  {
    name: 'unlabel',
    aliases: ['unl', 'removelabel', 'unlabelchat'],
    description: 'Detach a label from this chat (app state)',
    usage: '.unlabel <labelId>',
    groupOnly: false,
    ownerOnly: false,
    execute: createLabelExecute(false),
  },

  // ---- .markunread (mr) ----
  {
    name: 'markunread',
    aliases: ['mr', 'unread', 'unreadchat', 'markasunread'],
    description: 'Mark this chat unread so it stands out (app state)',
    usage: '.markunread',
    groupOnly: false,
    ownerOnly: false,
    execute: createMarkExecute(false),
  },

  // ---- .pin ----
  {
    name: 'pin',
    aliases: ['pinchat', 'pintop', 'pinthis'],
    description: 'Pin this chat or a phone-number chat to the top of your chat list',
    usage: '.pin [international number]',
    groupOnly: false,
    ownerOnly: true,
    execute: createPinExecute(true),
  },

  // ---- .unpin (unp) ----
  {
    name: 'unpin',
    aliases: ['unp', 'unpinchat', 'unpinthis'],
    description: 'Unpin this chat or a phone-number chat from your chat list',
    usage: '.unpin [international number]',
    groupOnly: false,
    ownerOnly: true,
    execute: createPinExecute(false),
  },

  // ---- .pushname (pn) ----
  {
    name: 'pushname',
    aliases: ['pn', 'setpushname', 'namepush'],
    description: 'Change the push name people see when they have not saved you (app state)',
    usage: '.pushname <new name>',
    groupOnly: false,
    ownerOnly: true,
    async execute(sock, msg, args, extra = {}) {
      const reply = extra.reply;
      const chatId = extra.from || msg.key?.remoteJid;
      // The name is whatever follows the command, spaces included.
      const raw = Array.isArray(args) ? args.join(' ') : String(args || '');
      const name = raw.trim();
      if (!name) {
        return reply(
          '❌ *Give the new push name.*\n\n' +
            '*Usage:* `.pushname June Ultra`\n\n' +
            `_Max ${MAX_LEN} characters._\n` +
            '_This is the name shown to people who have not saved your number._',
        );
      }
      if (name.length > MAX_LEN) {
        return reply(`❌ Too long — ${name.length}/${MAX_LEN} characters.`);
      }
      try {
        const result = await applyChatPatch(sock, chatId, {
          pushNameSetting: name,
        });
        if (!result.ok) return reply(explain(result.reason));
        return reply(`✅ Push name set: ${name}`);
      } catch (err) {
        return reply(`❌ Failed to change the push name.\n\n_${err?.message || 'unknown error'}_`);
      }
    },
  },

  // ---- .star ----
  {
    name: 'star',
    aliases: ['favourite', 'favorite', 'starchat'],
    description: 'Star a replied-to message, or the last N messages (app state)',
    usage: '.star (as a reply) | .star <count>',
    groupOnly: false,
    ownerOnly: false,
    execute: createStarExecute(true),
  },

  // ---- .unstar (uns) ----
  {
    name: 'unstar',
    aliases: ['uns', 'unfavourite', 'unfavorite', 'unfav'],
    description: 'Unstar a replied-to message, or the last N messages (app state)',
    usage: '.unstar (as a reply) | .unstar <count>',
    groupOnly: false,
    ownerOnly: false,
    execute: createStarExecute(false),
  },
];
