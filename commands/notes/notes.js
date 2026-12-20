// commands/notes/notes.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const notes = require('../../utils/notes');
const db = require('../../database');
// AddNote Command — save a personal note (text OR media)

const { normalizeMessageContent, downloadMediaMessage } = require('@whiskeysockets/baileys');

// Helpers for .an

const WA_MEDIA_TYPES = {
  imageMessage: 'image',
  videoMessage: 'video',
  documentMessage: 'document',
  stickerMessage: 'sticker',
};

/** Find media content on this message or the quoted message. */
function extractMedia(msg) {
  const scan = (content, mediaMsg) => {
    if (!content) return null;
    for (const [waType, kind] of Object.entries(WA_MEDIA_TYPES)) {
      if (content[waType])
        return {
          kind,
          node: content[waType],
          mediaMsg,
        };
    }
    if (content.audioMessage) {
      return {
        kind: content.audioMessage.ptt ? 'voice' : 'audio',
        node: content.audioMessage,
        mediaMsg,
      };
    }
    return null;
  };
  const content = normalizeMessageContent(msg.message);
  const direct = scan(content, msg);
  if (direct) return direct;
  // Reply flow: the quoted message carries the media
  const ctx = content?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (quoted) {
    const quotedContent =
      normalizeMessageContent(
        {
          __x: quoted,
        }.__x
          ? quoted
          : {
              conversation: '',
            },
      ) || quoted;
    const found = scan(quoted, {
      key: {
        remoteJid: msg.key.remoteJid,
        id: ctx.stanzaId,
        participant: ctx.participant,
        fromMe: !ctx.participant,
      },
      message: quoted,
    });
    if (found) return found;
  }
  return null;
}

// notes commands

const commands = [
  // ---- .addnote (an) ----
  {
    name: 'addnote',
    aliases: ['an', 'savenote', 'newnote', 'diary', 'savenotes'],
    description: 'Save a note (text or media, with #tags)',
    usage: '.addnote <note>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = db.getBotSetting('prefix') || '.';
      const caption = (args || []).join(' ').trim();
      try {
        const media = extractMedia(m);
        // ── Media note ────────────────────────────────────────────────
        if (media) {
          if (caption.length > notes.MAX_TEXT) {
            return sock.sendMessage(
              jid,
              {
                text: `❌ Caption too long (max ${notes.MAX_TEXT} characters).`,
              },
              {
                quoted: m,
              },
            );
          }
          const buffer = await downloadMediaMessage(media.mediaMsg, 'buffer', {});
          if (!buffer || buffer.length === 0) {
            return sock.sendMessage(
              jid,
              {
                text: '❌ Could not download the media — try again.',
              },
              {
                quoted: m,
              },
            );
          }
          const userId = notes.getUserId(m);
          const result = notes.saveMediaNote({
            userId,
            buffer,
            kind: media.kind,
            mime: media.node?.mimetype,
            filename: media.node?.fileName,
            caption,
          });
          if (result.error) {
            return sock.sendMessage(
              jid,
              {
                text: `❌ ${result.error}`,
              },
              {
                quoted: m,
              },
            );
          }
          await sock.sendMessage(jid, {
            react: {
              text: notes.KIND_META[media.kind].icon,
              key: m.key,
            },
          });
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 ✅ ${notes.KIND_META[media.kind].label.toUpperCase()} NOTE SAVED 』━━\n` +
                `➥ Note #     ➜ ${result.index}\n` +
                `➥ Type       ➜ ${notes.KIND_META[media.kind].icon} ${notes.KIND_META[media.kind].label} (${(buffer.length / 1048576).toFixed(2)}MB)\n` +
                (caption ? `➥ Caption    ➜ ${caption}\n` : '') +
                (result.note.tags.length ? `➥ Tags       ➜ ${result.note.tags.join(' ')}\n` : '') +
                `➥ Total Notes ➜ ${result.index}\n` +
                `➥ View All   ➜ ${prefix}mynotes · Get ➜ ${prefix}mynotes get ${result.index}\n` +
                `➥ Powered By ➜ ${db.getBotSetting('botName')}\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Text note ─────────────────────────────────────────────────
        if (!caption) {
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 📝 ADDNOTE 』━━\n` +
                `➥ Usage      ➜ ${prefix}addnote <your note>\n` +
                `➥ Example    ➜ ${prefix}addnote I will come tomorrow #plans\n` +
                `➥ Media      ➜ send/reply media with caption ${prefix}addnote <caption>\n` +
                `➥ View       ➜ ${prefix}mynotes\n` +
                `➥ Powered By ➜ ${db.getBotSetting('botName')}\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        if (caption.length > notes.MAX_TEXT) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Note too long (max ${notes.MAX_TEXT} characters).`,
            },
            {
              quoted: m,
            },
          );
        }
        const userId = notes.getUserId(m);
        const existing = notes.loadNotes(userId);
        if (existing.length >= notes.MAX_NOTES) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ You already have ${notes.MAX_NOTES} notes. Delete some via *${prefix}mynotes* before adding more.`,
            },
            {
              quoted: m,
            },
          );
        }
        const note = {
          id: notes.newId(),
          type: 'text',
          text: caption,
          tags: notes.parseTags(caption),
          savedAt: Date.now(),
        };
        existing.push(note);
        notes.saveNotes(userId, existing);
        await sock.sendMessage(jid, {
          react: {
            text: '📝',
            key: m.key,
          },
        });
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 ✅ NOTE SAVED 』━━\n` +
              `➥ Note #     ➜ ${existing.length}\n` +
              `➥ Text       ➜ ${note.text}\n` +
              (note.tags.length ? `➥ Tags       ➜ ${note.tags.join(' ')}\n` : '') +
              `➥ Total Notes ➜ ${existing.length}\n` +
              `➥ View All   ➜ ${prefix}mynotes\n` +
              `➥ Powered By ➜ ${db.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      } catch (err) {
        console.error('❌ [ADDNOTE] Error:', err.message);
        return sock.sendMessage(
          jid,
          {
            text: `❌ Failed to save note: ${err.message}`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .mynotes (myn) ----
  {
    name: 'mynotes',
    aliases: ['myn', 'notes', 'listnotes', 'shownotes', 'mydiary', 'viewnotes'],
    description: 'View and manage your saved notes',
    usage:
      '.myn [page|find <word>|get <num>|edit <num> <text>|remind <num> <time>|del <num>|clear|export]',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = db.getBotSetting('prefix') || '.';
      const userId = notes.getUserId(m);
      const all = notes.loadNotes(userId);
      const sub = (args[0] || '').toLowerCase();
      const fail = (text) =>
        sock.sendMessage(
          jid,
          {
            text,
          },
          {
            quoted: m,
          },
        );
      const usage =
        `➥ List      ➜ ${prefix}mynotes [page]\n` +
        `➥ Search    ➜ ${prefix}mynotes find <word> · Tag ➜ ${prefix}mynotes #tag\n` +
        `➥ Media     ➜ ${prefix}mynotes get <num>\n` +
        `➥ Edit      ➜ ${prefix}mynotes edit <num> <text>\n` +
        `➥ Remind    ➜ ${prefix}mynotes remind <num> <30m|2h|1d>\n` +
        `➥ Delete    ➜ ${prefix}mynotes del <num> · Clear ➜ ${prefix}mynotes clear\n` +
        `➥ Export    ➜ ${prefix}mynotes export`;
      try {
        // ── Search ─────────────────────────────────────────────────────
        if (sub === 'find' || sub === 'search') {
          const word = args.slice(1).join(' ').trim();
          if (!word) return fail(`🔍 *Usage:* ${prefix}mynotes find <word>`);
          const hits = all
            .map((n, i) => ({
              n,
              i: i + 1,
            }))
            .filter((x) => notes.matchesQuery(x.n, word));
          if (!hits.length) return fail(`🔍 No notes match *${word}*.`);
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 🔍 FOUND ${hits.length} 』━━\n` +
                hits
                  .slice(0, 25)
                  .map((x) => notes.renderLine(x.n, x.i))
                  .join('\n') +
                (hits.length > 25 ? `\n➥ …and ${hits.length - 25} more` : '') +
                `\n┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Tag filter ─────────────────────────────────────────────────
        if (sub.startsWith('#')) {
          const hits = all
            .map((n, i) => ({
              n,
              i: i + 1,
            }))
            .filter((x) => notes.matchesTag(x.n, sub));
          if (!hits.length) return fail(`🏷️ No notes with *${sub}*.`);
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 🏷️ ${sub} · ${hits.length} NOTE(S) 』━━\n` +
                hits.map((x) => notes.renderLine(x.n, x.i)).join('\n') +
                `\n┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Get (media playback) ───────────────────────────────────────
        if (sub === 'get') {
          const idx = parseInt(args[1], 10);
          if (!idx || idx < 1 || idx > all.length)
            return fail(`❌ Invalid number.\n*Usage:* ${prefix}mynotes get <num>`);
          const note = all[idx - 1];
          if (!note.type || note.type === 'text') {
            return fail(`📝 Note *${idx}* is a text note:\n\n${notes.noteText(note)}`);
          }
          const buffer = notes.getMedia(userId, note);
          if (!buffer) {
            return fail(
              `⚠️ The media for note *${idx}* is no longer available (host redeploy may have wiped it). The text notes always survive.`,
            );
          }
          await notes.sendMediaByKind(sock, jid, note, buffer);
          return sock.sendMessage(
            jid,
            {
              text: `📄 Note *${idx}*${note.caption ? ` — ${note.caption}` : ''}`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Edit ───────────────────────────────────────────────────────
        if (sub === 'edit') {
          const idx = parseInt(args[1], 10);
          const text = args.slice(2).join(' ').trim();
          if (!idx || idx < 1 || idx > all.length || !text) {
            return fail(`✏️ *Usage:* ${prefix}mynotes edit <num> <new text>`);
          }
          if (text.length > notes.MAX_TEXT)
            return fail(`❌ Too long (max ${notes.MAX_TEXT} characters).`);
          const note = all[idx - 1];
          if (note.type === 'text') note.text = text;
          else note.caption = text;
          note.tags = notes.parseTags(text);
          notes.saveNotes(userId, all);
          await sock.sendMessage(jid, {
            react: {
              text: '✏️',
              key: m.key,
            },
          });
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 ✏️ NOTE EDITED 』━━\n` +
                `➥ Note    ➜ ${idx}\n` +
                `➥ New text ➜ ${text}\n` +
                (note.tags.length ? `➥ Tags    ➜ ${note.tags.join(' ')}\n` : '') +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Remind ─────────────────────────────────────────────────────
        if (sub === 'remind') {
          const idx = parseInt(args[1], 10);
          const ms = notes.parseTimeSpec(args[2]);
          if (!idx || idx < 1 || idx > all.length || !ms) {
            return fail(`⏰ *Usage:* ${prefix}mynotes remind <num> <30m|2h|1d>`);
          }
          const note = all[idx - 1];
          const reminder = notes.addReminder({
            userId,
            userJid: `${userId}@s.whatsapp.net`,
            noteId: note.id,
            dueAt: Date.now() + ms,
            noteRef: note,
          });
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 ⏰ REMINDER SET 』━━\n` +
                `➥ Note   ➜ ${idx} · ${notes.noteIcon(note)} ${notes.noteText(note) || '(media note)'}\n` +
                `➥ I'll DM you in ➜ ${notes.describeDueAt(reminder.dueAt)}\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Delete one ─────────────────────────────────────────────────
        if (sub === 'del' || sub === 'delete' || sub === 'rm') {
          const idx = parseInt(args[1], 10);
          if (!idx || idx < 1 || idx > all.length) {
            return fail(`❌ Invalid number.\n*Usage:* ${prefix}mynotes del <number>`);
          }
          const removed = all.splice(idx - 1, 1)[0];
          notes.deleteMedia(userId, removed);
          notes.saveNotes(userId, all);
          await sock.sendMessage(jid, {
            react: {
              text: '🗑️',
              key: m.key,
            },
          });
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 🗑️ NOTE DELETED 』━━\n` +
                `➥ Note      ➜ ${notes.noteIcon(removed)} ${notes.noteText(removed) || `(${removed.type})`}\n` +
                `➥ Remaining ➜ ${all.length}\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Clear all ──────────────────────────────────────────────────
        if (sub === 'clear' || sub === 'clearall' || sub === 'wipe') {
          if (!all.length) return fail('📝 You have no notes to clear.');
          const count = all.length;
          notes.deleteAllMedia(userId);
          notes.saveNotes(userId, []);
          await sock.sendMessage(jid, {
            react: {
              text: '🧹',
              key: m.key,
            },
          });
          return sock.sendMessage(
            jid,
            {
              text: `┏━━『 🧹 NOTES CLEARED 』━━\n➥ Removed ➜ ${count} notes\n┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── Export ─────────────────────────────────────────────────────
        if (sub === 'export') {
          if (!all.length) return fail('📝 You have no notes to export.');
          const text = notes.buildExportText(userId, all);
          return sock.sendMessage(
            jid,
            {
              document: Buffer.from(text, 'utf8'),
              mimetype: 'text/plain',
              fileName: 'my-notes.txt',
              caption: `📝 ${all.length} note(s) exported`,
            },
            {
              quoted: m,
            },
          );
        }
        // ── List (with optional page number) ───────────────────────────
        if (!all.length) {
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 📝 MY NOTES 』━━\n` +
                `➥ You have no saved notes.\n` +
                `➥ Add one ➜ ${prefix}addnote <text> (or send media with a caption)\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        const page = parseInt(args[0], 10) || 1;
        const { slice, page: p, pages, total } = notes.paginate(all, page);
        const start = (p - 1) * notes.PAGE_SIZE;
        const mediaCount = all.filter((n) => n.type && n.type !== 'text').length;
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 📝 MY NOTES 』━━\n` +
              `➥ Total ➜ ${total}${mediaCount ? ` (${mediaCount} media)` : ''} · Page ${p}/${pages}\n` +
              slice.map((n, i) => notes.renderLine(n, start + i + 1)).join('\n') +
              '\n' +
              `➥ ${usage}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      } catch (err) {
        console.error('❌ [MYNOTES] Error:', err.message);
        return fail(`❌ Failed to load notes: ${err.message}`);
      }
    },
  },

  // ---- .note-remind (ntr) ----
  {
    name: 'note-remind',
    aliases: ['ntr', 'noteremind', 'remind-note', 'diaryremind', 'remindnote'],
    description: 'Save a note and get a reminder',
    usage: '.note-remind <time> <note>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = db.getBotSetting('prefix') || '.';
      try {
        const ms = notes.parseTimeSpec(args[0]);
        const text = args.slice(1).join(' ').trim();
        if (!ms || !text) {
          return sock.sendMessage(
            jid,
            {
              text:
                `┏━━『 ⏰ NOTE-REMIND 』━━\n` +
                `➥ Usage   ➜ ${prefix}note-remind <time> <note>\n` +
                `➥ Time    ➜ 30s · 30m · 2h · 1d (plain number = minutes)\n` +
                `➥ Example ➜ ${prefix}note-remind 30m Call mum #family\n` +
                `➥ On an existing note ➜ ${prefix}mynotes remind <num> <time>\n` +
                `┗━━━━━━━━━━━━━━━━`,
            },
            {
              quoted: m,
            },
          );
        }
        if (text.length > notes.MAX_TEXT) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Note too long (max ${notes.MAX_TEXT} characters).`,
            },
            {
              quoted: m,
            },
          );
        }
        const userId = notes.getUserId(m);
        const existing = notes.loadNotes(userId);
        if (existing.length >= notes.MAX_NOTES) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ You already have ${notes.MAX_NOTES} notes. Delete some first via *${prefix}mynotes*.`,
            },
            {
              quoted: m,
            },
          );
        }
        const note = {
          id: notes.newId(),
          type: 'text',
          text,
          tags: notes.parseTags(text),
          savedAt: Date.now(),
        };
        existing.push(note);
        notes.saveNotes(userId, existing);
        const reminder = notes.addReminder({
          userId,
          userJid: `${userId}@s.whatsapp.net`,
          noteId: note.id,
          dueAt: Date.now() + ms,
          noteRef: note,
        });
        await sock.sendMessage(jid, {
          react: {
            text: '⏰',
            key: m.key,
          },
        });
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 ⏰ NOTE + REMINDER SET 』━━\n` +
              `➥ Note #   ➜ ${existing.length}\n` +
              `➥ Text     ➜ ${note.text}\n` +
              (note.tags.length ? `➥ Tags     ➜ ${note.tags.join(' ')}\n` : '') +
              `➥ I'll DM you in ➜ ${notes.describeDueAt(reminder.dueAt)}\n` +
              `➥ View     ➜ ${prefix}mynotes\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      } catch (err) {
        console.error('❌ [NOTE-REMIND] Error:', err.message);
        return sock.sendMessage(
          jid,
          {
            text: `❌ Failed to set reminder: ${err.message}`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },
];
