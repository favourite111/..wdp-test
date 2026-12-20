// June authentication layer for .wdp (June-X Ultra).
//
// Owns WhatsApp authentication end to end: session directory resolution, session
// validation and restore, WA Web version resolution, the console formatter and the
// reconnect backoff shared by every connection attempt.
//
// Design notes
// ------------
//  * One absolute directory is used by every consumer (downloader, validator,
//    useMultiFileAuthState). JUNE_SESSION_DIR may override the default.
//  * Baileys 7 reads `version`; a `waVersion` key is also set (see index.js) so the
//    resolved live version is honoured without breaking the config shape.
//  * Delays, retry counts and the disconnect table below are the fixed values this
//    runtime ships with.

'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { resolveSessionDir } = require('./sessionPath');

// Chainable no-op stand-in, used only if chalk is missing entirely.
function makeChalkFallback() {
    const passthrough = (...args) => args.join(' ');
    return new Proxy(passthrough, {
        get(_t, prop) {
            if (prop === 'level') return 0;
            return new Proxy(passthrough, this);
        },
        apply(_t, _this, args) { return args.join(' '); },
    });
}

let chalk;
try {
    // chalk v5+ is ESM-only, so require() returns the namespace and the callable
    // instance lives on .default.
    const imported = require('chalk');
    chalk = imported?.default ?? imported;
} catch (_) {
    chalk = makeChalkFallback();
}

// Console formatting — printLog()

const TIME_ZONE = process.env.TIMEZONE || 'Africa/Harare';

function printLog(type, message) {
    const timeOptions = {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        timeZone: TIME_ZONE,
    };
    const stamp = new Date().toLocaleTimeString('en-US', timeOptions);
    const colorMap = {
        info: chalk.blue,
        success: chalk.green,
        warning: chalk.yellow,
        error: chalk.red,
        connection: chalk.cyan,
        store: chalk.magenta,
    };
    const emojiMap = {
        info: '💡',
        success: '✅',
        warning: '⚠️',
        error: '❌',
        connection: '🔌',
        store: '🗄️',
    };
    const paint = colorMap[type] || chalk.white;
    const line = emojiMap[type] || '•';
    console.log(
        chalk.gray.bold('[' + stamp + ']') + ' ' + paint(line) + ' ' + paint(message),
    );
}

// Session directory

const SESSION_DIR = resolveSessionDir();

function ensureSessionDir(sessionDir = SESSION_DIR) {
    if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
    }
    return sessionDir;
}

// Session-server downloader

// Console output from this module goes through the bot's own log() when it is
// available (index.js sets global.log), so lines carry the runtime's colour and
// prefix instead of landing as raw white text in the middle of the boot log.
// Falls back to console.log when the module is used standalone, e.g. in tests.
function botLog(message, color = 'cyan') {
    if (typeof global.log === 'function') {
        try { return global.log(message, color); } catch (_) { /* fall through */ }
    }
    console.log(message);
}

// JUNE-X~ handles from the session server.
//
// Protocol:
//   handle : "JUNE-X~" + 4–20 letters/digits   (default body length 6)
//   fetch  : GET <server>/session/<handle>   Accept: text/plain
//   body   : "<prefix>~<base64(gzip(PAYLOAD))>"
//
// PAYLOAD comes in two shapes and both must work:
//
//   v2 bundle : { v: 2, files: { "creds.json": {...},
//                                "app-state-sync-key-<id>.json": {...},
//                                "app-state-sync-version-<id>.json": {...},
//                                "device-list-<id>.json": {...},
//                                "identity-key-<id>.json": {...} } }
//   legacy    : the creds.json object itself
//
// Session servers built after 2026-12-04 send v2 bundles from the pairing-code
// route, so writing the payload straight to creds.json leaves {v,files} where
// noiseKey/signedIdentityKey belong — validateSession() then treats the session
// as broken, clears the directory and the bot silently re-pairs. Bundles are
// therefore unpacked file by file. The QR route on those same servers still
// sends the legacy shape, and older servers only ever sent it, so the
// creds-only path stays as the fallback.
//
// The old JSON format ({ success, session }) is still understood too.
const DEFAULT_SESSION_SERVER_URL = 'https://main-june-server.cloud.mistral.run';
const SERVER_URL = (process.env.SESSION_SERVER_URL || DEFAULT_SESSION_SERVER_URL).replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = Number(process.env.SESSION_TIMEOUT_MS) || 20000;

const HANDLE_PREFIX = /^june-x~/i;
const HANDLE_BODY = /^[A-Za-z0-9]{4,20}$/;
const TERMINAL_STATUSES = new Set([401, 403, 404, 410]);

/** "june-x~abc123" -> { handle: "JUNE-X~abc123", body: "abc123" } */
function parseSessionHandle(raw) {
    const input = String(raw || '').trim();
    if (!input) {
        throw new Error('No session ID given. Set SESSION_ID in .env or config.js.');
    }
    if (!HANDLE_PREFIX.test(input)) {
        throw new Error(
            'Invalid session ID. It must look like "JUNE-X~abc123" (prefix "JUNE-X~" + 4-20 letters/digits).',
        );
    }
    const body = input.slice(7);
    if (!HANDLE_BODY.test(body)) {
        throw new Error(
            `Invalid session ID body "${body}". Expected 4-20 letters or digits after "JUNE-X~".`,
        );
    }
    return { handle: 'JUNE-X~' + body, body };
}

/** base64 -> gunzip -> JSON, or a plain JSON body */
function decodeSessionPayload(payload) {
    const raw = String(payload || '').trim();
    if (!raw) throw new Error('Session server returned an empty response.');

    // legacy JSON shape: { success, session }
    if (raw.startsWith('{')) {
        let parsed;
        try {
            parsed = JSON.parse(raw);
        } catch {
            parsed = null;
        }
        if (parsed) {
            if (parsed.success === false) throw new Error('Session server returned a failure response.');
            const blob = parsed.session || parsed.creds || parsed;
            if (blob && typeof blob === 'object') return blob;
        }
    }

    // current shape: "<prefix>~<base64(gzip(json))>"
    const tilde = raw.indexOf('~');
    const encoded = tilde >= 0 ? raw.slice(tilde + 1) : raw;
    try {
        const buf = Buffer.from(encoded, 'base64');
        const json = zlib.gunzipSync(buf).toString('utf8');
        const parsed = JSON.parse(json);
        if (parsed && typeof parsed === 'object') return parsed;
    } catch {
        /* fall through to the error below */
    }

    // last attempt: maybe it is gzipped but not base64-wrapped
    try {
        const json = zlib.gunzipSync(Buffer.from(encoded, 'latin1')).toString('utf8');
        const parsed = JSON.parse(json);
        if (parsed && typeof parsed === 'object') return parsed;
    } catch {
        /* ignore */
    }

    throw new Error('Session server returned an invalid session blob (not gzip+base64 JSON).');
}

/** GET <server>/session/<handle> and return the credentials object */
async function fetchSessionCredentials(handle) {
    const url = `${SERVER_URL}/session/${encodeURIComponent(handle)}`;
    let response;
    try {
        response = await fetch(url, {
            headers: { Accept: 'text/plain, application/json' },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
    } catch (cause) {
        throw new Error(`Session server unreachable (${SERVER_URL}): ${cause.message}`);
    }

    const bodyText = (await response.text()).trim();

    if (!response.ok) {
        if (TERMINAL_STATUSES.has(response.status)) {
            throw new Error(
                `Session ID ${handle} was rejected by the session server (HTTP ${response.status}). ` +
                'It is unknown or has been revoked — generate a new one.',
            );
        }
        const detail = bodyText && bodyText.length < 200 ? ` — ${bodyText}` : '';
        throw new Error(`Session server returned HTTP ${response.status}${detail}`);
    }

    return decodeSessionPayload(bodyText);
}

/** Files a v2 bundle may carry. Anything else in the payload is ignored. */
const BUNDLE_FILE_RE = /^(creds\.json|app-state-sync-key-.*\.json|app-state-sync-version-.*\.json|device-list-.*\.json|identity-key-.*\.json)$/;

/**
 * True for the v2 all-in-one payload, false for a plain creds object.
 * A bundle with no creds.json is still a bundle — writeSessionBundle() rejects it
 * loudly rather than letting {v,files} be saved as if it were credentials.
 */
function isSessionBundle(payload) {
    return Boolean(
        payload &&
        typeof payload === 'object' &&
        payload.v === 2 &&
        payload.files &&
        typeof payload.files === 'object' &&
        !Array.isArray(payload.files),
    );
}

// Creds assessment — what "registered" actually means.
//
// Baileys flips `registered` to true when pairing completes, but a pairing
// server can snapshot and bundle the creds BEFORE that flip lands in the file
// it saves. The bundle then carries `registered: false` next to a fully
// paired session: noiseKey/signedIdentityKey/signedPreKey plus `me.id` (the
// paired account). Trusting the flag alone rejected that valid SESSION_ID as
// "Session not registered" and deleted the downloaded session directory.
//
// Rule used everywhere (validateSession, pairing-code decision, browser
// identity, usable-session check): required keys + a paired account identity
// (me.id / me.lid / account) IS a registered session, whatever the flag says,
// and the flag is healed back to true. `deviceId`/`phoneId`/`platform` do NOT
// count as identity — fresh, unpaired Baileys creds already carry those, and
// treating them as paired would stop pairing codes from ever being requested.
const REQUIRED_CRED_FIELDS = ['noiseKey', 'signedIdentityKey', 'signedPreKey'];

function hasKeyMaterial(value) {
    if (!value) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Buffer.isBuffer(value)) return value.length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') {
        // BufferJSON revival shape: { type: 'Buffer', data: [...] }
        if (value.type === 'Buffer' && Array.isArray(value.data)) return value.data.length > 0;
        if (Object.keys(value).length === 0) return false;
        // Key pairs ({ private, public }) and signed pre-keys ({ keyPair, ... }):
        // a present-but-empty half is broken key material, not a session.
        for (const half of ['private', 'public', 'keyPair']) {
            if (half in value && !hasKeyMaterial(value[half])) return false;
        }
        return true;
    }
    return false;
}

function nonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

/** Which paired-account identity the creds carry, or null. Never returns the value. */
function credsIdentity(creds) {
    if (!creds || typeof creds !== 'object') return null;
    const me = creds.me;
    if (nonEmptyString(me)) return 'me';
    if (me && typeof me === 'object') {
        if (nonEmptyString(me.id)) return 'me.id';
        if (nonEmptyString(me.lid)) return 'me.lid';
        if (nonEmptyString(me.phoneNumber)) return 'me.phoneNumber';
    }
    const account = creds.account;
    if (nonEmptyString(account)) return 'account';
    if (account && typeof account === 'object') {
        if (nonEmptyString(account.id) || nonEmptyString(account.jid) || nonEmptyString(account.lid)) {
            return 'account.id';
        }
        // The ADV account block only exists after pairing completes.
        if (account.accountSignature || account.deviceSignature || account.details) return 'account';
    }
    if (nonEmptyString(creds.id) && creds.id.includes('@')) return 'id';
    return null;
}

/**
 * Assess a creds object (file JSON with BufferJSON shapes, or live Baileys
 * creds with real Buffers — both work).
 *   valid      — usable as a paired session right now
 *   registered — effective registration (flag, or keys + paired identity)
 *   reason     — 'ok' | 'missing-fields' | 'unregistered' | 'not-credentials'
 *   needsHeal  — valid, but the stored `registered` flag is not true yet
 */
function assessCreds(creds) {
    if (!creds || typeof creds !== 'object' || Array.isArray(creds)) {
        return {
            valid: false, registered: false, reason: 'not-credentials',
            missing: [...REQUIRED_CRED_FIELDS], identity: null, needsHeal: false,
        };
    }
    const missing = REQUIRED_CRED_FIELDS.filter((field) => !hasKeyMaterial(creds[field]));
    const identity = credsIdentity(creds);
    const flagged = creds.registered === true;
    const registered = flagged || (missing.length === 0 && Boolean(identity));
    if (missing.length > 0) {
        return { valid: false, registered, reason: 'missing-fields', missing, identity, needsHeal: false };
    }
    if (!flagged && !identity) {
        // Fresh pairing state: keys exist, but no account was ever linked.
        return { valid: false, registered: false, reason: 'unregistered', missing, identity, needsHeal: false };
    }
    return { valid: true, registered: true, reason: 'ok', missing, identity, needsHeal: !flagged };
}

/** Effective registration for pairing/browser decisions. Keys + identity count. */
function isCredsRegistered(creds) {
    return assessCreds(creds).registered;
}

/**
 * Heal `registered` to true in place when the creds are a valid paired
 * session whose flag was saved before Baileys flipped it. Returns true when
 * it changed something. Never heals an unregistered or key-less creds object.
 */
function healCredsRegistered(creds) {
    if (!assessCreds(creds).needsHeal) return false;
    creds.registered = true;
    return true;
}

/** Human reason for an assessment — field names only, never session secrets. */
function describeSessionAssessment(assessment) {
    if (!assessment) return 'unknown reason';
    switch (assessment.reason) {
        case 'ok': return 'valid registered session credentials';
        case 'missing-fields':
            return `creds.json is missing required fields (${(assessment.missing || []).join(', ')})`;
        case 'unregistered':
            return 'creds.json is not registered yet (no paired account identity — me.id/me.lid/account missing)';
        case 'missing-file': return 'creds.json not found in the session directory';
        case 'empty-file': return 'creds.json is empty';
        case 'invalid-json': return 'creds.json contains invalid JSON';
        case 'not-credentials': return 'creds.json does not contain a credentials object';
        default: return String(assessment.reason || 'unknown reason');
    }
}

let lastSessionAssessment = null;
function getLastSessionAssessment() {
    return lastSessionAssessment;
}

/**
 * Write every file of a v2 bundle into the session directory and return the
 * creds object.
 *
 * Filenames arrive from a remote server, so they are allowlisted by shape and
 * checked for separators — a bundle must never be able to write outside
 * SESSION_DIR. Files of the same family that the bundle does not mention are
 * removed, so keys from a previous pairing cannot linger next to a fresh one.
 * Unrelated files in the directory (msgsecrets.json, …) are left alone.
 */
function writeSessionBundle(files, sessionDir = SESSION_DIR) {
    ensureSessionDir(sessionDir);

    const names = Object.keys(files).filter((name) => {
        if (typeof name !== 'string' || !BUNDLE_FILE_RE.test(name)) return false;
        if (name.includes('/') || name.includes('\\') || name.includes('..')) return false;
        return true;
    });

    const credsEntry = files['creds.json'];
    if (!names.includes('creds.json') || !credsEntry) {
        throw new Error('Session bundle is missing creds.json.');
    }

    // Parse/serialize everything BEFORE writing, so a corrupt entry rejects
    // the whole bundle instead of leaving half a session on disk. Bundle
    // entries may be objects or JSON strings; both shapes occur.
    const texts = new Map();
    let creds = null;
    for (const name of names) {
        const value = files[name];
        let parsed;
        try {
            parsed = typeof value === 'string' ? JSON.parse(value) : value;
        } catch (_) {
            throw new Error(`Session bundle file ${name} contains invalid JSON.`);
        }
        if (name === 'creds.json') {
            // A paired bundle can carry registered:false (saved before Baileys
            // flipped the flag). Heal it on the way in so no later reader —
            // Baileys included — sees a paired session marked unregistered.
            creds = parsed && typeof parsed === 'object' ? { ...parsed } : parsed;
            if (healCredsRegistered(creds)) {
                printLog('info', 'Session creds carried registered:false with a paired account identity — healed to registered:true.');
            }
            texts.set(name, JSON.stringify(creds, null, 2));
        } else {
            texts.set(name, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
        }
    }

    for (const name of names) {
        fs.writeFileSync(path.join(sessionDir, name), texts.get(name), 'utf8');
    }

    // Drop same-family files this bundle did not bring.
    for (const existing of fs.readdirSync(sessionDir)) {
        if (!BUNDLE_FILE_RE.test(existing)) continue;
        if (names.includes(existing)) continue;
        try {
            fs.rmSync(path.join(sessionDir, existing), { force: true });
        } catch (_) { /* non-fatal: an unremovable stale key is not worth a crash */ }
    }

    return creds;
}

/**
 * Persist a session payload locally and return its credentials object.
 * Accepts either the v2 bundle or the legacy creds-only object.
 */
async function saveSessionCredentials(payload, sessionDir = SESSION_DIR) {
    if (isSessionBundle(payload)) {
        const creds = writeSessionBundle(payload.files, sessionDir);
        printLog('success', `Session bundle unpacked (${Object.keys(payload.files).length} files)`);
        return creds;
    }
    ensureSessionDir(sessionDir);
    // Same registered:false heal as the bundle path (legacy creds-only shape).
    const creds = payload && typeof payload === 'object' ? { ...payload } : payload;
    if (healCredsRegistered(creds)) {
        printLog('info', 'Session creds carried registered:false with a paired account identity — healed to registered:true.');
    }
    const credsPath = path.join(sessionDir, 'creds.json');
    fs.writeFileSync(credsPath, JSON.stringify(creds, null, 2), 'utf8');
    return creds;
}

/**
 * Download a session from the session server and store it locally.
 * Called from index.js as: await downloadSession(config.sessionId)
 */
async function downloadSession(sessionId, sessionDir = SESSION_DIR) {
    const { handle } = parseSessionHandle(sessionId);
    // No handle, no URL: the operator knows what they configured, and a session
    // ID is a credential — it does not belong in a log line that gets pasted into
    // a support chat.
    botLog('[ 🔄 ] Downloading session credentials', 'cyan');
    const payload = await fetchSessionCredentials(handle);
    const bundled = isSessionBundle(payload);
    const creds = await saveSessionCredentials(payload, sessionDir);
    botLog(`[ ✅ ] Session saved (${bundled ? 'v2 bundle' : 'creds only'})`, 'green');
    return creds;
}

// Session validation
//
// A session is usable when creds.json carries the required keys AND is
// registered — where registered means the flag is true OR the creds carry a
// paired account identity (see assessCreds). A pairing-server bundle saved
// before Baileys flipped `registered` is therefore valid and gets healed to
// registered:true in place.
//
// validateSession NEVER deletes the session directory. The old code wiped it
// on registered:false — destroying a downloaded, valid bundle — and wiping
// truly-unregistered creds would also throw away the keys the pairing-code
// flow is about to use. Clearing a session is an explicit operator/logout
// action (index.js clearSessionFiles), not a validation side effect.
function validateSession(sessionDir = SESSION_DIR) {
    const credsPath = path.join(sessionDir, 'creds.json');
    // Self-heal first: a bundle in creds.json is repairable offline, and every
    // entry point that decides "is there a session?" comes through here. Judging
    // it as broken without trying is what left a restorable session sitting at
    // "creds.json is missing required fields".
    try { repairBundledSession(sessionDir); } catch (_) {}
    try {
        if (!fs.existsSync(credsPath)) {
            lastSessionAssessment = {
                valid: false, registered: false, reason: 'missing-file',
                missing: [...REQUIRED_CRED_FIELDS], identity: null, needsHeal: false,
            };
            return false;
        }
        const fileContents = fs.readFileSync(credsPath, 'utf8');
        if (!fileContents || fileContents.trim().length === 0) {
            lastSessionAssessment = {
                valid: false, registered: false, reason: 'empty-file',
                missing: [...REQUIRED_CRED_FIELDS], identity: null, needsHeal: false,
            };
            printLog('warning', 'Session data invalid / not usable: creds.json is empty. Keeping session files.');
            return false;
        }
        let parsed;
        try {
            parsed = JSON.parse(fileContents);
        } catch (err) {
            lastSessionAssessment = {
                valid: false, registered: false, reason: 'invalid-json',
                missing: [...REQUIRED_CRED_FIELDS], identity: null, needsHeal: false,
            };
            printLog('warning', 'Session data invalid / not usable: creds.json contains invalid JSON. Keeping session files.');
            return false;
        }

        const assessment = assessCreds(parsed);
        lastSessionAssessment = assessment;
        if (!assessment.valid) {
            if (assessment.reason === 'unregistered') {
                printLog(
                    'warning',
                    'Session not registered yet: creds.json has no paired account identity ' +
                        '(me.id/me.lid/account missing). Keeping session files for pairing.',
                );
            } else {
                printLog(
                    'warning',
                    `Session data invalid / not usable: ${describeSessionAssessment(assessment)}. Keeping session files.`,
                );
            }
            return false;
        }

        if (assessment.needsHeal) {
            // Paired session, stale flag: write registered:true back so Baileys
            // and every later boot see the session as registered. Everything
            // else in creds.json (BufferJSON key shapes included) is preserved.
            parsed.registered = true;
            const tmpPath = `${credsPath}.tmp-${process.pid}`;
            try {
                fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2), 'utf8');
                fs.renameSync(tmpPath, credsPath);
                lastSessionAssessment = { ...assessment, needsHeal: false, healed: true };
                printLog(
                    'success',
                    'Session creds carried registered:false with a paired account identity — ' +
                        'healed to registered:true. Valid session, keeping credentials.',
                );
            } catch (err) {
                try { fs.rmSync(tmpPath, { force: true }); } catch (_) {}
                // The session is still valid; index.js also heals the live
                // Baileys creds in memory before connecting.
                printLog(
                    'warning',
                    `Session is valid and paired, but registered:true could not be saved (${err.message}). Continuing anyway.`,
                );
            }
            return true;
        }

        printLog('success', 'Valid and registered session credentials found');
        return true;
    } catch (err) {
        printLog('error', 'Error checking session validity: ' + err.message);
        return false;
    }
}

/**
 * Split a v2 bundle that is sitting in session/creds.json into the individual
 * files, without any network call.
 *
 * This is the recovery path for a bot that was built before the bundle fix and
 * stored the whole payload where the credentials belong. It matters because the
 * download-only fix cannot reach it: a panel that restores session/ from a
 * backup, or that waits at the login menu without a SESSION_ID, never calls
 * downloadSession() — so the envelope simply sat there, "creds.json is missing
 * required fields" on every boot, with nothing attempting to repair it.
 *
 * Returns true when it repaired something.
 */
function repairBundledSession(sessionDir = SESSION_DIR) {
    const credsPath = path.join(sessionDir, 'creds.json');
    try {
        if (!fs.existsSync(credsPath)) return false;
        const parsed = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
        if (!isSessionBundle(parsed)) return false;

        if (!fs.existsSync(credsPath + '.bundle-backup')) {
            fs.copyFileSync(credsPath, credsPath + '.bundle-backup');
        }
        const creds = writeSessionBundle(parsed.files, sessionDir);
        printLog(
            'warning',
            `creds.json was a v2 session bundle, not credentials — unpacked ${Object.keys(parsed.files).length} files in place. ` +
                'Copies of the old file kept as creds.json.bundle-backup.',
        );
        return Boolean(creds && creds.noiseKey);
    } catch (err) {
        printLog('error', `Could not repair session/creds.json: ${err.message}`);
        return false;
    }
}

/**
 * June prepareSession().
 *
 * Local credentials always win: the session server is only contacted when no valid
 * local session exists AND a SESSION_ID is configured. Truly-unregistered local
 * creds (fresh pairing state) are kept, not deleted: with a SESSION_ID the
 * downloaded bundle replaces them, without one the pairing-code/QR flow uses
 * them to link a number.
 */
async function prepareSession(sessionId, sessionDir = SESSION_DIR) {
    ensureSessionDir(sessionDir);
    // A bundle in creds.json is repairable with no network — do it before
    // validateSession() can reject the session and send the user to re-pair.
    repairBundledSession(sessionDir);
    if (!sessionId) {
        if (validateSession(sessionDir)) {
            printLog('success', 'Existing session found. Using saved credentials');
            return true;
        }
        return false;
    }
    if (validateSession(sessionDir)) {
        return true;
    }
    try {
        await downloadSession(sessionId, sessionDir);
        await delay(2000);
        if (validateSession(sessionDir)) {
            printLog('success', 'Session file verified and valid');
            await delay(1000);
            return true;
        }
        printLog(
            'error',
            `Session data invalid / not usable: ${describeSessionAssessment(getLastSessionAssessment())}. ` +
                'The downloaded session was kept on disk; pair again for a new SESSION_ID if this persists.',
        );
        return false;
    } catch (err) {
        printLog('error', 'Error downloading session: ' + err.message);
        return false;
    }
}

// WhatsApp Web version resolution

// Baileys pins a WA Web version at publish time. Once that pin ages out, WhatsApp
// rejects the handshake with 405 "Connection Failure" and the bot loops forever.
// So ask web.whatsapp.com for the live version instead of trusting the pin.
let consecutiveCloses = 0;
let cachedWaWebVersion = null;
let cachedWaWebVersionAt = 0;
const WA_VERSION_TTL_MS = 6 * 60 * 60 * 1000;

let fetchLatestBaileysVersionRef = null;
function bindVersionFetcher(fn) {
    fetchLatestBaileysVersionRef = fn;
}

async function resolveWaWebVersion() {
    const now = Date.now();
    if (cachedWaWebVersion && now - cachedWaWebVersionAt < WA_VERSION_TTL_MS) return cachedWaWebVersion;

    // 1) Baileys' own live resolver (present in newer builds)
    try {
        const baileysModule = require('@whiskeysockets/baileys');
        if (typeof baileysModule.fetchLatestWaWebVersion === 'function') {
            const result = await baileysModule.fetchLatestWaWebVersion();
            if (result?.version && result.isLatest !== false) {
                cachedWaWebVersion = result.version;
                cachedWaWebVersionAt = now;
                return result.version;
            }
        }
    } catch { /* ignore */ }

    // 2) read client_revision straight out of web.whatsapp.com/sw.js
    try {
        const response = await fetch('https://web.whatsapp.com/sw.js', {
            headers: { 'user-agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(10000),
        });
        const body = await response.text();
        const match = /client_revision\D{0,8}(\d{7,})/.exec(body);
        if (match) {
            const version = [2, 3000, Number(match[1])];
            cachedWaWebVersion = version;
            cachedWaWebVersionAt = now;
            return version;
        }
    } catch { /* ignore */ }

    // 3) fall back to whatever Baileys ships
    try {
        const { version } = await fetchLatestBaileysVersionRef();
        return version;
    } catch {
        return undefined;
    }
}

function invalidateWaWebVersion() {
    cachedWaWebVersion = null;
    cachedWaWebVersionAt = 0;
}

function noteConnectionOpen() {
    consecutiveCloses = 0;
}

function nextReconnectDelay() {
    consecutiveCloses += 1;
    return Math.min(5000 * Math.pow(1.6, consecutiveCloses - 1), 60000);
}

// Baileys disconnect codes -> readable names (shown in the console on connection close)
const DISCONNECT_REASONS = {
    401: 'loggedOut (session unlinked)',
    408: 'timedOut (no response from WhatsApp)',
    411: 'multideviceMismatch',
    428: 'connectionClosed (socket dropped)',
    440: 'connectionReplaced (same session open somewhere else!)',
    500: 'badSession (session file is broken)',
    501: 'restartRequired',
    503: 'unavailable (WhatsApp service unavailable)',
    515: 'restartRequired (needs a restart)',
};


function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
    SESSION_DIR,
    SERVER_URL,
    DEFAULT_SESSION_SERVER_URL,
    printLog,
    ensureSessionDir,
    validateSession,
    prepareSession,
    downloadSession,
    parseSessionHandle,
    decodeSessionPayload,
    isSessionBundle,
    writeSessionBundle,
    repairBundledSession,
    saveSessionCredentials,
    REQUIRED_CRED_FIELDS,
    assessCreds,
    isCredsRegistered,
    credsIdentity,
    healCredsRegistered,
    describeSessionAssessment,
    getLastSessionAssessment,
    resolveWaWebVersion,
    invalidateWaWebVersion,
    bindVersionFetcher,
    noteConnectionOpen,
    nextReconnectDelay,
    DISCONNECT_REASONS,
    delay,
};
