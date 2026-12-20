'use strict';

const { getEdit, senderPhone, senderName } = require('./messageConsoleLog');
const STATUS_JID = 'status@broadcast';
const SETTING = 'antistatusTextEdit';

// Only this command has stylized copyable spellings; leave other commands alone.
function normalizeStatusTextEditCommand(value) {
    const raw = String(value || '').toLowerCase();
    return raw.normalize('NFKC').toLowerCase() === 'antistatustextedit' ? 'antistatustextedit' : raw;
}

// Extract text statuses and text captions on photo/video statuses.
function textStatus(message) {
    let node = message;
    const seen = new Set();
    for (let depth = 0; node && typeof node === 'object' && depth < 10 && !seen.has(node); depth++) {
        seen.add(node);
        if (typeof node.conversation === 'string') return node.conversation;
        if (typeof node.extendedTextMessage?.text === 'string') return node.extendedTextMessage.text;
        if (typeof node.imageMessage?.caption === 'string') return node.imageMessage.caption;
        if (typeof node.videoMessage?.caption === 'string') return node.videoMessage.caption;
        const wrapper = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'deviceSentMessage', 'editedMessage']
            .find(k => node[k]?.message && typeof node[k].message === 'object');
        if (wrapper) { node = node[wrapper].message; continue; }
        if (node.protocolMessage?.editedMessage) { node = node.protocolMessage.editedMessage; continue; }
        if (node.message && typeof node.message === 'object') { node = node.message; continue; }
        break;
    }
    return null;
}

// Deliver to the paired account itself, without inventing a phone number from a LID.
function selfChatJid(sock) {
    const id = sock?.user?.id;
    if (typeof id === 'string') {
        const match = id.match(/^(\d+)(?::\d+)?@(s\.whatsapp\.net|c\.us|lid|hosted|hosted\.lid)$/i);
        if (match) return `${match[1]}@${match[2].toLowerCase() === 'c.us' ? 's.whatsapp.net' : match[2].toLowerCase()}`;
    }
    const pn = sock?.user?.phoneNumber;
    if (typeof pn === 'string' && /^[1-9]\d{6,14}$/.test(pn)) return `${pn}@s.whatsapp.net`;
    return null;
}

function createStatusTextEditHandler({ sock, store, database, resolvePhone, now = Date.now, warn = message => console.warn(message) }) {
    const recent = new Map();
    return async function handleStatusTextEdits(updates) {
        if (database.getBotSetting(SETTING) !== true) return;
        for (const item of updates || []) {
            const edit = getEdit(item);
            if (!edit || edit.key.remoteJid !== STATUS_JID || edit.key.fromMe === true || !edit.key.id) continue;
            const edited = textStatus(edit.editedMessage);
            if (edited === null) continue;
            const original = store.getMessageForKey?.(edit.key);
            if (original?.key?.fromMe === true) continue;
            const destination = selfChatJid(sock);
            if (!destination) {
                warn('[ANTI STATUS TEXT EDIT] Could not identify the bot self-chat; notification not sent.');
                continue;
            }
            const oldText = textStatus(original?.message);
            const name = senderName(sock, edit.key, original?.pushName || item.update?.pushName, 'Unavailable');
            const poster = await senderPhone(sock, edit.key, original?.key, resolvePhone);
            const dedupeKey = `${edit.key.id}\0${edit.key.participant || original?.key?.participant || ''}\0${edited}`;
            const time = now();
            if (recent.has(dedupeKey) && time - recent.get(dedupeKey) < 5000) continue;
            recent.set(dedupeKey, time);
            if (recent.size > 500) recent.delete(recent.keys().next().value);
            const text = `📸 *EDITED STATUS TEXT*\n━━━━━━━━━━━━━━━\n` +
                `👤 *Sender:* ${name}\n📱 *Sender PN:* ${poster || 'Unavailable'}\n\n` +
                `📝 *Original:*\n${oldText === null ? 'Unavailable' : oldText}\n\n` +
                `✏️ *Edited to:*\n${edited}`;
            try {
                await sock.sendMessage(destination, { text });
            } catch (_) {
                // Allow a later event to retry; never print private status text.
                recent.delete(dedupeKey);
                warn('[ANTI STATUS TEXT EDIT] Could not deliver notification to the bot self-chat.');
            }
        }
    };
}

module.exports = { SETTING, normalizeStatusTextEditCommand, textStatus, selfChatJid, createStatusTextEditHandler };
