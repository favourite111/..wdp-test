'use strict';

// Experimental opt-in: anyone able to post in an allowlisted channel can
// trigger only .ping. Channel IDs do not authenticate individual admins.
const FIVE_MINUTES = 5 * 60 * 1000;
const MAX_TRACKED = 2048;
const CHANNEL_JID = /^\d+@newsletter$/;

function parseChannelAllowlist(value) {
    return new Set(String(value || '').split(/[\s,;]+/).map(x => x.trim()).filter(x => CHANNEL_JID.test(x)));
}

function messageText(message) {
    let content = message?.message;
    for (let depth = 0; depth < 4 && content; depth++) {
        const wrapped = content.ephemeralMessage?.message || content.viewOnceMessage?.message || content.viewOnceMessageV2?.message;
        if (!wrapped) break;
        content = wrapped;
    }
    return content?.conversation || content?.extendedTextMessage?.text || '';
}

function createChannelPingExperiment({ sock, allowlist, now = Date.now, log = () => {} }) {
    const allowed = allowlist instanceof Set ? new Set([...allowlist].filter(x => CHANNEL_JID.test(x))) : parseChannelAllowlist(allowlist);
    const seen = new Map();
    const safeLog = (message) => { try { log(message); } catch (_) {} };

    return async function observe(message, type) {
        const jid = message?.key?.remoteJid;
        if (!allowed.has(jid)) return;
        const text = messageText(message);
        const isPing = typeof text === 'string' && text.trim().toLowerCase() === '.ping';
        // Metadata only: no channel IDs, message IDs, content, names or credentials.
        const eventType = type === 'notify' || type === 'append' ? type : 'other';
        const fromMe = typeof message?.key?.fromMe === 'boolean' ? String(message.key.fromMe) : 'unknown';
        safeLog(`[Channel test] event=${eventType} fromMe=${fromMe} ping=${isPing}`);
        if (type !== 'notify' || !isPing || !message?.key?.id) return;
        const current = now();
        const timestamp = Number(message.messageTimestamp);
        // Fail closed if time is missing, invalid, too old, or far in the future.
        if (!Number.isFinite(timestamp) || timestamp <= 0 || current - timestamp * 1000 > FIVE_MINUTES || timestamp * 1000 - current > 60000) return;
        for (const [key, expiry] of seen) if (expiry <= current) seen.delete(key);
        const key = JSON.stringify([jid, message.key.id]);
        if (seen.has(key)) return;
        if (seen.size >= MAX_TRACKED) seen.delete(seen.keys().next().value);
        seen.set(key, current + FIVE_MINUTES); // also suppress concurrent deliveries
        try {
            await sock.sendMessage(jid, { text: '🏓 Pong! June Ultra is online.' });
            safeLog('[Channel test] ping send completed; check channel for delivery');
        } catch (_) {
            seen.delete(key);
            safeLog('[Channel test] ping send failed');
        }
    };
}

module.exports = { createChannelPingExperiment, parseChannelAllowlist, messageText };
