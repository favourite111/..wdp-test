'use strict';

// Channel messages do not reliably identify their author. The experiment
// delegates to a restricted command handler, never grants owner privileges.
const FIVE_MINUTES = 5 * 60 * 1000;
const MAX_TRACKED = 2048;
const CHANNEL_JID = /^[^@\s]+@newsletter$/;

function messageText(message) {
    let content = message?.message;
    for (let depth = 0; depth < 4 && content; depth++) {
        const wrapped = content.ephemeralMessage?.message || content.viewOnceMessage?.message || content.viewOnceMessageV2?.message;
        if (!wrapped) break;
        content = wrapped;
    }
    return content?.conversation || content?.extendedTextMessage?.text || '';
}

function createChannelCommandExperiment({ sock, dispatch, getPrefix = () => '.', enabled = true, now = Date.now, log = () => {} }) {
    const seen = new Map();
    const outgoing = new Map();
    const channelQueues = new Map();
    const queueSizes = new Map();
    const safeLog = (message) => { try { log(message); } catch (_) {} };
    const keyFor = (jid, id) => JSON.stringify([jid, id]);
    const remember = (map, key, expiry) => {
        if (map.size >= MAX_TRACKED) map.delete(map.keys().next().value);
        map.set(key, expiry);
    };
    const wrappedSock = new Proxy(sock, {
        get(target, property) {
            const value = Reflect.get(target, property, target);
            if (property === 'sendMessage' && typeof value === 'function') {
                return async (...args) => {
                    const result = await value.apply(target, args);
                    const jid = args[0];
                    const id = result?.key?.id;
                    if (typeof jid === 'string' && CHANNEL_JID.test(jid) && id) {
                        remember(outgoing, keyFor(jid, id), now() + FIVE_MINUTES);
                    }
                    return result;
                };
            }
            return typeof value === 'function' ? value.bind(target) : value;
        }
    });

    return async function observe(message, type) {
        const jid = message?.key?.remoteJid;
        if (!enabled || typeof jid !== 'string' || !CHANNEL_JID.test(jid)) return;
        const text = messageText(message);
        const prefix = String(getPrefix() ?? '.');
        // A prefix is mandatory in channels to avoid accidental auto-dispatch.
        if (!prefix || typeof text !== 'string' || !text.trim().startsWith(prefix)) return;
        const trimmed = text.trim();
        const eventType = type === 'notify' || type === 'append' ? type : 'other';
        const fromMe = typeof message?.key?.fromMe === 'boolean' ? String(message.key.fromMe) : 'unknown';
        safeLog(`[Channel test] event=${eventType} fromMe=${fromMe} command=true`);
        if (type !== 'notify' || !message?.key?.id) return;
        const current = now();
        const timestamp = Number(message.messageTimestamp);
        if (!Number.isFinite(timestamp) || timestamp <= 0 || current - timestamp * 1000 > FIVE_MINUTES || timestamp * 1000 - current > 60000) return;
        const queued = queueSizes.get(jid) || 0;
        if (queued >= 20) {
            safeLog('[Channel test] command queue full');
            return;
        }
        queueSizes.set(jid, queued + 1);
        const previous = channelQueues.get(jid) || Promise.resolve();
        const task = previous.catch(() => {}).then(async () => {
            const started = now();
            if (started - timestamp * 1000 > FIVE_MINUTES) return;
            for (const map of [seen, outgoing]) for (const [oldKey, expiry] of map) if (expiry <= started) map.delete(oldKey);
            const key = keyFor(jid, message.key.id);
            if (seen.has(key) || outgoing.has(key)) return;
            remember(seen, key, started + FIVE_MINUTES);
            const name = trimmed.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase();
            const isPing = ['ping', 'p', 'pong', 'speed'].includes(name) && trimmed.slice(prefix.length).trim().split(/\s+/).length === 1;
            try {
                if (isPing) {
                    // Keep the channel path proven live; regular ping uses quoting/editing.
                    await wrappedSock.sendMessage(jid, { text: '🏓 Pong! June Ultra is online.' });
                    safeLog('[Channel test] ping send completed; check channel for delivery');
                } else {
                    // Do not let commands grant privileges from the unreliable fromMe bit.
                    const untrustedMessage = { ...message, key: { ...message.key, fromMe: false } };
                    await dispatch(wrappedSock, untrustedMessage, trimmed);
                    safeLog('[Channel test] command processing completed');
                }
            } catch (_) {
                // General commands may already have side effects: never replay them.
                if (isPing) seen.delete(key);
                safeLog('[Channel test] command processing failed');
            }
        });
        channelQueues.set(jid, task);
        try { await task; }
        finally {
            const remaining = (queueSizes.get(jid) || 1) - 1;
            if (remaining) queueSizes.set(jid, remaining); else queueSizes.delete(jid);
            if (channelQueues.get(jid) === task) channelQueues.delete(jid);
        }
    };
}

module.exports = { createChannelCommandExperiment, messageText };
