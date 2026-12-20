'use strict';

// Logging helpers only. They never alter the message or send WhatsApp messages.
function messageText(message) {
    let current = message;
    const seen = new Set();
    for (let depth = 0; current && typeof current === 'object' && depth < 10 && !seen.has(current); depth++) {
        seen.add(current);
        if (typeof current.conversation === 'string') return current.conversation;
        for (const kind of ['extendedTextMessage', 'imageMessage', 'videoMessage', 'documentMessage']) {
            const content = current[kind];
            if (typeof content?.text === 'string') return content.text;
            if (typeof content?.caption === 'string') return content.caption;
        }
        const wrapper = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
            'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'deviceSentMessage', 'editedMessage']
            .find(key => current[key]?.message && typeof current[key].message === 'object');
        if (wrapper) { current = current[wrapper].message; continue; }
        if (current.protocolMessage?.editedMessage) { current = current.protocolMessage.editedMessage; continue; }
        if (current.message && typeof current.message === 'object') { current = current.message; continue; }
        break;
    }
    return null;
}

function getEdit(update) {
    const content = update?.update?.message;
    const protocol = content?.protocolMessage || content?.editedMessage?.message?.protocolMessage;
    const edited = protocol?.editedMessage || content?.editedMessage?.message;
    if (!edited || typeof edited !== 'object') return null;
    const text = messageText(edited);
    return { key: { ...update.key, ...(protocol?.key || {}) }, text, editedMessage: edited };
}

function visibleMessageType(message) {
    if (!message || typeof message !== 'object') return null;
    return Object.keys(message).find(key => key !== 'messageContextInfo') || null;
}

// A chat identifier does not identify the sender in groups; only use our
// account name when WhatsApp explicitly marks the message as ours.
function senderName(sock, key = {}, pushName, fallback = 'N/A') {
    if (typeof pushName === 'string' && pushName.trim()) return pushName;
    const ownName = sock?.user?.name;
    if (key?.fromMe === true && typeof ownName === 'string' && ownName.trim()) return ownName;
    return fallback;
}

function phoneDigits(value) {
    if (typeof value !== 'string') return null;
    if (/^\d+$/.test(value)) return value;
    const match = value.match(/^(\d+)(?::\d+)?@(s\.whatsapp\.net|c\.us|hosted)$/i);
    return match?.[1] || null;
}

async function senderPhone(sock, key = {}, originalKey = {}, resolvePhone) {
    const fromMe = key.fromMe ?? originalKey.fromMe;
    if (fromMe) {
        const self = sock?.user || {};
        const direct = [self.phoneNumber, self.id].map(phoneDigits).find(Boolean);
        if (direct) return direct;
        const selfId = self.lid || self.id;
        if (!selfId || typeof resolvePhone !== 'function') return null;
        try { return phoneDigits(await resolvePhone(sock, selfId, { alt: self.phoneNumber })); } catch { return null; }
    }
    const chat = key.remoteJid || originalKey.remoteJid || '';
    const isGroup = chat.endsWith('@g.us');
    const usesParticipant = isGroup || chat === 'status@broadcast';
    const sender = usesParticipant ? (key.participant || originalKey.participant) : chat;
    const alt = usesParticipant
        ? (key.participantAlt || key.participantPn || originalKey.participantAlt || originalKey.participantPn)
        : (key.remoteJidAlt || key.remotePn || originalKey.remoteJidAlt || originalKey.remotePn);
    const direct = [typeof sender === 'string' && sender.includes('@') ? sender : null, alt].map(phoneDigits).find(Boolean);
    if (direct) return direct;
    // Do not resolve a group ID, status, or arbitrary identifier as a phone number.
    if (!sender || !/@(lid|hosted\.lid)$/i.test(sender) || typeof resolvePhone !== 'function') return null;
    try { return phoneDigits(await resolvePhone(sock, sender, { alt, groupJid: isGroup ? chat : undefined })); } catch { return null; }
}

async function logEditUpdates({ updates, sock, store, resolvePhone, write, formattedTime }) {
    for (const item of updates || []) {
        try {
            const edit = getEdit(item);
            if (!edit) continue;
            const original = store.getMessageForKey?.(edit.key);
            const originalText = messageText(original?.message);
            const chat = edit.key.remoteJid || original?.key?.remoteJid || '';
            const pn = await senderPhone(sock, edit.key, original?.key, resolvePhone);
            const { day, time, date } = formattedTime();
            write('┏━━━━━━━━━━━━━『  JUNE ULTRA 』━━━━━━━━━━━━━─');
            write(`»  Sent Time: ${day}, ${time}`);
            write(`»  Date: ${date}`);
            write('»  Message Type: Edited Message');
            write(`»  Sender Name: ${senderName(sock, edit.key, original?.pushName || item.update?.pushName, 'Unavailable')}`);
            write(`»  Sender PN: ${pn || 'Unavailable'}`);
            write(`»  Chat ID: ${chat ? chat.split('@')[0] : 'Unavailable'}`);
            write(`»  Original: ${originalText === null ? 'Unavailable' : originalText}`);
            write(`»  Edited to: ${edit.text === null ? 'Unavailable' : edit.text}`);
            write('┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━─ ⳹\n');
        } catch (_) {}
    }
}

module.exports = { messageText, getEdit, visibleMessageType, senderName, senderPhone, logEditUpdates };
