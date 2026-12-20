/**
 * chatPatch — one guarded door into `sock.chatModify`.
 *
 * Every App-State command funnels through here. The reason is the library's own
 * warning:
 *
 *   "If you send a malformed or inconsistent chatModify update, WhatsApp may log
 *    you out of all your devices and require you to log in again. Always pass the
 *    correct lastMessages array when the API requires it."
 *
 * A logout is the worst possible failure mode here, so this module refuses to
 * build a patch that is missing something the call requires, rather than passing
 * a half-formed object to the library and hoping.
 *
 * The exact ChatModification shape differs per operation, and only some of them
 * want `lastMessages`:
 *
 *   { archive: boolean, lastMessages: [...] }   lastMessages REQUIRED
 *   { delete: true,      lastMessages: [...] }   lastMessages REQUIRED
 *   { clear,             lastMessages: [...] }   lastMessages REQUIRED
 *   { markRead: boolean, lastMessages: [...] }   lastMessages REQUIRED
 *   { pin: boolean }                             no lastMessages
 *   { mute: number|null }                        no lastMessages
 *   { star: { messages: [...], star: boolean } } no lastMessages
 *   { pushNameSetting: string }                  no lastMessages
 *
 * Unsynced collections: a patch carries (local collection version - 1), so a
 * collection that has never synced locally (version 0 — e.g. an imported
 * SESSION_ID bundle with no app-state-sync-version keys, or a first sync that
 * never ran because syncFullHistory is off) makes the loader's Baileys fork
 * refuse with: app state "<name>" has never been synced locally (version 0);
 * refusing to send a patch that would carry version -1. That is recoverable:
 * resync that one collection, then retry the patch ONCE. If the resync API is
 * missing or fails, the caller gets the clean 'app-state-unsynced' reason —
 * never the raw library error, and never a retry loop.
 */

// Operations that cannot be sent without a lastMessages array.
// Operations that cannot be sent without a lastMessages array.
//
// `clear` and `markRead` are here because both reconcile against the chat's
// newest message. `deleteForMe` is NOT: it carries its own key + timestamp and
// must not be given a lastMessages array.
const NEEDS_LAST_MESSAGES = new Set(['archive', 'delete', 'clear', 'markRead']);

// Operations where sending a lastMessages array is actively wrong.
const FORBIDS_LAST_MESSAGES = new Set([
    'pin', 'mute', 'star', 'pushNameSetting', 'deleteForMe',
    'addChatLabel', 'removeChatLabel', 'addMessageLabel', 'removeMessageLabel',
]);

// How many stored messages to send as the reconciliation payload. WhatsApp only
// needs one; a couple is harmless and covers the case where the newest entry is
// something it will not accept (a reaction, a revoke).
const DEFAULT_LAST_MESSAGES = 2;

// Baileys' five app-state collections (ALL_WA_PATCH_NAMES).
const APP_STATE_COLLECTIONS = [
    'critical_block',
    'critical_unblock_low',
    'regular_high',
    'regular_low',
    'regular',
];

// Which collection each chatModify operation writes to, per Baileys'
// chatModificationToAppPatch. Note this is NOT "everything is regular_high":
// archive/pin/markRead/star are regular_low, labels are regular, and the
// push name is critical_block. Only mute/clear/delete/deleteForMe are
// regular_high (the collection in the live .clearchat error).
const OP_COLLECTION = {
    mute: 'regular_high',
    clear: 'regular_high',
    delete: 'regular_high',
    deleteForMe: 'regular_high',
    archive: 'regular_low',
    markRead: 'regular_low',
    pin: 'regular_low',
    star: 'regular_low',
    pushNameSetting: 'critical_block',
    addChatLabel: 'regular',
    removeChatLabel: 'regular',
    addMessageLabel: 'regular',
    removeMessageLabel: 'regular',
};

function isChatModifySupported(sock) {
    return typeof sock?.chatModify === 'function';
}

/**
 * Normalise whatever the store handed us into the { key, messageTimestamp } pair
 * the library expects. Returns null for anything unusable, so a bad entry is
 * dropped instead of poisoning the patch.
 */
function toLastMessage(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const key = msg.key;
    if (!key || typeof key !== 'object' || !key.id || !key.remoteJid) return null;

    let ts = msg.messageTimestamp;
    if (ts && typeof ts.toNumber === 'function') ts = ts.toNumber();
    ts = Number(ts);
    if (!Number.isFinite(ts) || ts <= 0) return null;

    return {
        key: {
            remoteJid: key.remoteJid,
            fromMe: Boolean(key.fromMe),
            id: key.id,
            ...(key.participant ? { participant: key.participant } : {}),
        },
        messageTimestamp: ts,
    };
}

/**
 * Pull the newest stored messages for a chat.
 *
 * The in-memory store is a plain Map<jid, Map<id, msg>> and Map preserves
 * insertion order, so iterating backwards gives newest-first.
 */
function collectLastMessages(sock, jid, limit = DEFAULT_LAST_MESSAGES) {
    const chat = sock?.botStore?.messages?.get?.(jid);
    if (!chat || !chat.size) return [];

    const out = [];
    const entries = [...chat.values()];
    for (let i = entries.length - 1; i >= 0 && out.length < limit; i -= 1) {
        const normalised = toLastMessage(entries[i]);
        if (normalised) out.push(normalised);
    }
    return out;
}

/**
 * Is this the fork's "collection never synced locally" refusal? Returns the
 * collection name from the message when it names a known one, '' when it is
 * that refusal but names none we recognise, and null for any other error.
 */
function unsyncedCollection(err) {
    const message = String(err?.message || err || '');
    if (!/never been synced locally/i.test(message)) return null;
    const named = message.match(/app state\s+"([^"]+)"/i)?.[1];
    return APP_STATE_COLLECTIONS.includes(named) ? named : '';
}

// One in-flight resync per (socket, collection): a burst of App-State
// commands (or the on-connect sync racing a command) shares a single resync
// instead of stampeding the same collection. WeakMap so dead sockets from
// reconnects are not retained.
const resyncInFlight = new WeakMap();

function resyncOne(sock, collection) {
    let perSock = resyncInFlight.get(sock);
    if (!perSock) {
        perSock = new Map();
        resyncInFlight.set(sock, perSock);
    }
    let pending = perSock.get(collection);
    if (!pending) {
        // isInitialSync=false: continue from the saved version, apply changes
        // normally (read markers/deletions are not suppressed).
        pending = Promise.resolve()
            .then(() => sock.resyncAppState([collection], false))
            .finally(() => {
                if (perSock.get(collection) === pending) perSock.delete(collection);
            });
        perSock.set(collection, pending);
    }
    return pending;
}

/**
 * Resync the given collections (default: all five), one at a time so only a
 * single snapshot/patch batch is in memory at once on a 512MB instance.
 * Throws if the runtime has no resyncAppState or a resync fails; callers
 * decide whether that is fatal (chatPatch) or just a log line (on-connect).
 */
async function ensureAppStateSynced(sock, collections = APP_STATE_COLLECTIONS) {
    if (typeof sock?.resyncAppState !== 'function') {
        throw new Error('resyncAppState unavailable');
    }
    const wanted = [...new Set(
        (Array.isArray(collections) ? collections : [collections])
            .filter((name) => APP_STATE_COLLECTIONS.includes(name)),
    )];
    for (const collection of wanted) {
        // Sequential on purpose (memory); a shared in-flight resync is awaited,
        // not duplicated.
        await resyncOne(sock, collection);
    }
    return wanted;
}

/**
 * Send an app-state patch, after checking it carries whatever it requires.
 *
 * @returns {Promise<{ok: boolean, reason?: string}>} — throws only on a real
 *          network/protocol failure, so callers can tell "we refused to send"
 *          apart from "WhatsApp rejected it". The one exception handled here
 *          is the unsynced-collection refusal: resync + one retry, or the
 *          clean 'app-state-unsynced' reason.
 */
async function applyChatPatch(sock, jid, patch, { lastMessages } = {}) {
    if (!jid) return { ok: false, reason: 'no-chat' };
    if (!isChatModifySupported(sock)) return { ok: false, reason: 'unsupported' };
    if (!patch || typeof patch !== 'object') return { ok: false, reason: 'empty-patch' };

    const op = Object.keys(patch).find((k) => NEEDS_LAST_MESSAGES.has(k));
    if (op) {
        const messages = Array.isArray(lastMessages) && lastMessages.length
            ? lastMessages.filter(toLastMessage)
            : collectLastMessages(sock, jid);

        // Refusing here is the point of this module: an archive/delete/clear/
        // markRead with an empty lastMessages array is exactly the "inconsistent"
        // update the library warns can log the account out.
        if (!messages.length) return { ok: false, reason: 'no-last-message' };

        patch = { ...patch, lastMessages: messages };
    }

    // A lastMessages array on an operation that does not take one is itself an
    // "inconsistent" patch. Strip it rather than trusting the caller.
    const forbidden = Object.keys(patch).find((k) => FORBIDS_LAST_MESSAGES.has(k));
    if (forbidden && 'lastMessages' in patch) {
        const { lastMessages: _drop, ...rest } = patch;
        patch = rest;
    }

    try {
        await sock.chatModify(patch, jid);
        return { ok: true };
    } catch (err) {
        const unsynced = unsyncedCollection(err);
        // Anything else is a real failure: keep throwing it, exactly as before.
        if (unsynced === null) throw err;

        // The collection named in the error wins; otherwise fall back to this
        // operation's known collection, and only if that is unknown too,
        // resync every collection once.
        const opKey = Object.keys(patch).find((k) => OP_COLLECTION[k]);
        const collections = unsynced
            ? [unsynced]
            : (opKey ? [OP_COLLECTION[opKey]] : APP_STATE_COLLECTIONS);

        try {
            await ensureAppStateSynced(sock, collections);
        } catch (_) {
            // No resync API, no app-state key yet, or the sync itself failed.
            // Report cleanly instead of leaking the raw library error.
            return { ok: false, reason: 'app-state-unsynced' };
        }

        // Retry exactly once — never loop, even if it refuses again.
        try {
            await sock.chatModify(patch, jid);
            return { ok: true };
        } catch (retryErr) {
            if (unsyncedCollection(retryErr) !== null) {
                return { ok: false, reason: 'app-state-unsynced' };
            }
            throw retryErr;
        }
    }
}

/** Human-readable explanation for each refusal above. */
function explain(reason) {
    switch (reason) {
        case 'unsupported':
            return '❌ This Baileys runtime does not support chat modification (no `chatModify`).';
        case 'no-chat':
            return '❌ Could not resolve which chat this refers to.';
        case 'no-last-message':
            return '❌ This chat has no message in memory yet, and this operation cannot be sent without one.\n\nSend any message in the chat, then try again.';
        case 'empty-patch':
            return '❌ Internal error: empty patch. Nothing was sent.';
        case 'app-state-unsynced':
            return '❌ WhatsApp app state has not synced to this device yet, so that change could not be sent.\n\nWait a moment after connecting (open WhatsApp on your phone if needed), then try again.';
        default:
            return `❌ Could not apply that change (${reason || 'unknown reason'}).`;
    }
}

module.exports = {
    applyChatPatch,
    collectLastMessages,
    ensureAppStateSynced,
    unsyncedCollection,
    isChatModifySupported,
    explain,
    NEEDS_LAST_MESSAGES,
    FORBIDS_LAST_MESSAGES,
    APP_STATE_COLLECTIONS,
    OP_COLLECTION,
};
