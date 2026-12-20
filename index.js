require('./utils/text/redactLogPaths').install();

require('./utils/runtime/shutdown').enforceShutdownChain();

process.on('warning', (warning) => {
    const message = String(warning?.message || '');

    if (
        warning?.code === 'SECURITY WARNING' ||
        message.includes('SECURITY WARNING') ||
        message.includes('The SSL modes') ||
        message.includes('pg-connection-string')
    ) {
        return;
    }

    console.warn(`\x1b[33m[ NODE WARNING ] ${message || String(warning)}\x1b[0m`);
});
// ── chalk
// chalk v5+ is ESM-only: require() returns the namespace object and the callable
// instance lives on .default. June resolves it the same way
// (require("chalk").default). Without this, every chalk.blue.bold() call throws
// "Cannot read properties of undefined (reading 'bold')" on boot.
// Declared first so log() can use it before any other module loads.
const chalkImport = require('chalk')
const chalk = chalkImport?.default ?? chalkImport
try { chalk.level = Math.max(chalk.level || 0, 1) } catch (_) {}

require('dotenv').config();

const FFMPEG_PATH = require('./utils/media/ffmpegPath');
// fluent-ffmpeg is loaded lazily by the media helpers that use it;
// loading it (and its dependency tree) at boot wastes RAM on 512MB hosts.
const { ensureFfmpegRuntime } = require('./utils/media/ffmpegRuntime');
if (FFMPEG_PATH() === 'ffmpeg') {
    ensureFfmpegRuntime();
}
if (FFMPEG_PATH() === 'ffmpeg') {
    log('[ BOOT ] WARNING: no ffmpeg binary found (PATH, /usr/bin, /usr/local/bin, data/ffmpeg, ffmpeg-static). Sticker/media conversion may fail until the runtime binary finishes downloading.', 'yellow');
} else {
    log('[ BOOT ] ffmpeg binary available.', 'green');
}

// Build identity: no longer printed as its own boot line — it stays in the
// startup table's Build row, where it sits with the rest of the runtime status
// instead of adding a line to the console.
const buildInfo = require('./utils/buildInfo');

if (process.env.JUNE_START_TIME) {
    const startTime = parseInt(process.env.JUNE_START_TIME);
    process.uptime = () => (Date.now() - startTime) / 1000;
}

// Suppress known noisy Signal logs while keeping path redaction active.
const originalWrite = process.stdout.write;
const originalWriteError = process.stderr.write;
const originalLog = console.log;
let suppressSignalStackUntil = 0;

const SIGNAL_NOISE_PATTERNS = [
    'closing session: sessionentry',
    'sessionentry {',
    'failed to decrypt message with any known session',
    'session error: error: bad mac',
    'bad mac error: bad mac',
    'decrypted message with closed session',
    'incoming prekey bundle',
];

// Convert output chunks to safe text for log filtering.
function outputText(chunk) {
    if (typeof chunk === 'string') return chunk;
    if (Buffer.isBuffer(chunk)) return chunk.toString('utf8');
    try { return String(chunk); } catch (_) { return ''; }
}

// Identify noisy libsignal warnings that should stay out of the console.
function shouldSuppressSignalNoise(chunk) {
    const message = outputText(chunk);
    const lower = message.toLowerCase();
    const isKnownNoise = SIGNAL_NOISE_PATTERNS.some((pattern) => lower.includes(pattern));

    if (isKnownNoise) {
        suppressSignalStackUntil = Date.now() + 2500;
        return true;
    }

    const isLibsignalFrame =
        lower.includes('/libsignal/') ||
        lower.includes('session_cipher.js') ||
        lower.includes('queue_job.js') ||
        /^\s*at\s/.test(message) ||
        lower.trim() === '...';

    return Date.now() < suppressSignalStackUntil && isLibsignalFrame;
}

// Complete suppressed stream writes without emitting their content.
function acknowledgeSuppressedWrite(encoding, callback) {
    const done = typeof encoding === 'function' ? encoding : callback;
    if (typeof done === 'function') {
        try { done(); } catch (_) {}
    }
    return true;
}

process.stdout.write = function (chunk, encoding, callback) {
    if (shouldSuppressSignalNoise(chunk)) {
        return acknowledgeSuppressedWrite(encoding, callback);
    }
    return originalWrite.apply(this, arguments);
};

process.stderr.write = function (chunk, encoding, callback) {
    if (shouldSuppressSignalNoise(chunk)) {
        return acknowledgeSuppressedWrite(encoding, callback);
    }
    return originalWriteError.apply(this, arguments);
};

console.log = function (message, ...optionalParams) {
    if (shouldSuppressSignalNoise(message)) return;
    originalLog.apply(console, [message, ...optionalParams]);
};

const fs = require('fs')
const BOOT_DEBUG = /^(1|true|yes|on)$/i.test(String(process.env.DEBUG || ''))
const path = require('path')
const os = require('os')

const {
    default: makeWASocket,
    Browsers,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    jidNormalizedUser,
    makeCacheableSignalKeyStore,
    configureMessageSecretStore,
    flushMessageSecretStore,
    delay
} = require('@whiskeysockets/baileys')

// ── June auth layer
// WhatsApp auth, login and connection handling lives in these two modules and is
// wired in below. See utils/juneAuth.js and utils/juneLogin.js.
const juneAuth = require('./utils/store/juneAuth')
const juneLogin = require('./utils/store/juneLogin')
juneAuth.bindVersionFetcher(fetchLatestBaileysVersion)

// Login method for this run. Resolved at boot by resolveLoginMethod(), which shows
// the three-way menu when stdin is a TTY and no usable session exists.
//   'session' -> a JUNE-X~ handle was supplied
//   'number'  -> pairing code for a phone number
//   'qr'      -> scan a QR from the terminal
// `--qr-code` forces QR and skips the menu; otherwise pairing code is the default
// when there is no TTY to ask on.
const forcedQrMode = process.argv.includes('--qr-code')
let loginMethod = forcedQrMode ? 'qr' : 'number'
let usePairingCode = !forcedQrMode
const isMobileApi = process.argv.includes('--mobile')

// awesome-phonenumber is what June validates with; shape check as a fallback.
let _parsePhoneNumber;
let _parsePhoneNumberTried = false;
const getParsePhoneNumber = () => {
    if (!_parsePhoneNumberTried) {
        _parsePhoneNumberTried = true;
        try { _parsePhoneNumber = require('awesome-phonenumber').parsePhoneNumber; } catch (_) { _parsePhoneNumber = null; }
    }
    return _parsePhoneNumber;
};

function juneFallbackNumber() {
    if (process.env.PAIRING_NUMBER) return String(process.env.PAIRING_NUMBER)
    try {
        const owners = juneDatabase.getOwners?.() || []
        if (Array.isArray(owners) && owners[0]) return String(owners[0])
    } catch (_) { /* db not ready yet */ }
    const fromEnv = String(process.env.OWNER_NUMBER || process.env.PN || '').trim()
    if (fromEnv) return fromEnv
    return ''
}

// June only builds its readline prompt when stdin is a TTY and no PAIRING_NUMBER is set.
// Reassignable: after a loggedOut the prompt is closed, and re-running the login
// menu needs it back without a process restart.
let junePhonePrompt = juneLogin.createPhonePrompt(process.env.PAIRING_NUMBER)
const resetJunePhonePrompt = () => {
    try { junePhonePrompt.close() } catch (_) {}
    junePhonePrompt = juneLogin.createPhonePrompt(process.env.PAIRING_NUMBER)
    return junePhonePrompt
}
const askForJunePhoneNumber = (prompt) => {
    if (junePhonePrompt.isOpen()) return junePhonePrompt.askForPhoneNumber(prompt)
    return Promise.resolve(juneFallbackNumber())
}

const NodeCache = require('node-cache')
const pino = require('pino')
const readline = require('readline')
const { rmSync } = require('fs')
let _moment;
const getMoment = () => (_moment ||= require('moment-timezone'));
let _lolcatjs;
const getLolcat = () => (_lolcatjs ||= require('lolcatjs'));
const { normalizeJidWithLid, resolvePhone } = require('./utils/jidHelper')
const messageConsoleLog = require('./utils/messageConsoleLog')
const { ensureAppStateSynced } = require('./utils/appState/chatPatch')
const { runFileSweep, startScheduledCleanups, stopScheduledCleanups } = require('./utils/runtime/cleanup')
const { createMessageStore } = require('./utils/messageStore')
const {
    envInt: memoryEnvInt,
    trimMap: trimMemoryMap,
    trimSet: trimMemorySet,
    registerMemoryCleaner,
    runMemoryCleaners,
    configureAxiosMemoryLimits,
} = require('./utils/runtime/memory')
try { configureAxiosMemoryLimits(require('axios')) } catch (_) {}
const { wrapSockSanitized } = require('./utils/outgoingPayload')
const {
    atomicWriteFile,
    createDiskManager,
} = require('./utils/juneDb/runtimeProtection')
const juneDatabase = require('./database')
const replayDrain = require('./utils/juneDb/replayDrain')

// Outgoing replies are delivered exactly as commands produce them
// (utils/outgoingPayload.js): no plain-text simplification. The wrapper
// applies the selected font (.setfont) to every reply's display text
// (text/caption/footer/title/button labels/list rows; IDs, URLs, copy
// text, mentions and media untouched), strips the internal
// __keepFancy flag (menu, CONNECTED card and font previews are exempt
// from fonting), applies the database common footer (media-download
// commands only, as originally), leaves payment payloads untouched,
// and redacts local deployment paths. fontStyle 'normal' = replies
// byte-identical to what the commands produced.

process.env.PUPPETEER_SKIP_DOWNLOAD = 'true'
process.env.PUPPETEER_SKIP_CHROMIUM_DOWNLOAD = 'true'

// Write concise colored application notifications without message/command dumps.
// Skips ANSI codes and leading blank lines so multi-line messages never log an empty line.
function log(message, color = 'cyan', isError = false) {
    const raw = message instanceof Error ? message.message : String(message);
    const clean = raw.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '').trim();
    const firstLine = clean.split(/\r?\n/, 1)[0].replace(/\s+/g, ' ').trim();
    const text = firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
    const paint = chalk[color] || chalk.white;
    const output = `${chalk.blue.bold('[ JUNEX ULTRA ]')} ${paint(text)}`;
    if (isError) console.error(output);
    else console.log(output);
}
global.log = log;

const { maskBotId } = require('./utils/text/redact');

const STARTUP_REPORT_WIDTH = 62

// Newsletters used for automatic reactions.
const CHANNEL_REACTION_JIDS = Object.freeze([
    '120363405182019728@newsletter',
    '120363419521878542@newsletter',
    '120363402430393036@newsletter',
    '120363410755199140@newsletter'
])

// Channels the bot follows on connect - the same four it reacts to.
const AUTO_FOLLOW_CHANNEL_JIDS = Object.freeze([
    '120363405182019728@newsletter',
    '120363419521878542@newsletter',
    '120363402430393036@newsletter',
    '120363410755199140@newsletter'
])
// Newsletter auto-follow is enabled by default; set AUTO_FOLLOW_NEWSLETTERS=false to disable it.
const AUTO_FOLLOW_NEWSLETTERS = !/^(?:0|false|no|off)$/i.test(String(process.env.AUTO_FOLLOW_NEWSLETTERS || '').trim())

// Groups the bot joins on connect. Empty codes are dropped before use.
// Set AUTO_JOIN_GROUPS=false to skip joining without clearing the list.
const AUTO_JOIN_GROUP_INVITES = Object.freeze([
    'EgdPpO8uq3SDpNuzXxPEqC',
    'Km0ShKvOhH63PK0JpcQTH0'
])
const AUTO_JOIN_GROUPS = !/^(?:0|false|no|off)$/i.test(String(process.env.AUTO_JOIN_GROUPS || '').trim())

function isAlreadyFollowingError(error) {
    const candidates = [
        error?.statusCode,
        error?.output?.statusCode,
        error?.data?.statusCode,
        error?.data?.status
    ]
    const statusCode = candidates.map(Number).find(status => Number.isInteger(status))
    const message = String(error?.message || error || '').toLowerCase()
    return statusCode === 409 || message.includes('already') || message.includes('conflict')
}

// 401 with no numeric code anywhere: Baileys sometimes reports a revoked session
// only as text. Treat an explicit 'logged out' / 'loggedout' as 401 so the caller's
// loggedOut branch fires instead of falling through to a blind reconnect.
function normaliseDisconnectStatus(error) {
    const direct = [
        error?.statusCode,
        error?.output?.statusCode,
        error?.data?.statusCode,
        error?.data?.status,
    ].map(Number).find(n => Number.isInteger(n))
    if (direct !== undefined) return direct
    const message = String(error?.message || error || '').toLowerCase()
    if (message.includes('logged out') || message.includes('loggedout') || message.includes('unlinked')) {
        return 401
    }
    return undefined
}

function isMalformedNewsletterResponse(error) {
    const message = String(error?.message || error || '')
    // "unexpected token / not valid JSON" is official Baileys; "non-JSON payload"
    // is JuneX-Baileys' wording for the same binary MEX response.
    return /unexpected token|is not valid json|invalid json|non-json payload/i.test(message)
}

/**
 * Accept the configured group invites. Mirrors followConfiguredNewsletters:
 * never throws, reports per-invite, and treats "already a member" as success
 * because a second connect must not look like a failure.
 */
async function joinConfiguredGroups(sock, invites = AUTO_JOIN_GROUP_INVITES) {
    if (!sock || typeof sock.groupAcceptInvite !== 'function' || !AUTO_JOIN_GROUPS) {
        return { joined: [], alreadyJoined: [], failed: [], skipped: 0 }
    }

    const configured = Array.isArray(invites) ? invites : []
    const codes = [...new Set(
        configured
            .filter((code) => typeof code === 'string')
            .map((code) => code.trim())
            .filter(Boolean)
    )]
    const skipped = configured.length - codes.length
    const result = { joined: [], alreadyJoined: [], failed: [], skipped }

    for (const code of codes) {
        try {
            await sock.groupAcceptInvite(code)
            result.joined.push(code)
        } catch (error) {
            const message = String(error?.message || error || '').toLowerCase()
            if (message.includes('already') || message.includes('conflict') || message.includes('409')) {
                result.alreadyJoined.push(code)
            } else {
                result.failed.push({ code, reason: error?.message || String(error) })
            }
        }
    }
    return result
}

/** One line for the startup report. */
function describeJoinResult(result) {
    if (!result) return { label: 'not run', status: 'not_set' }
    if (!AUTO_JOIN_GROUPS) return { label: 'disabled', status: 'not_set' }
    const { joined = [], alreadyJoined = [], failed = [], skipped = 0 } = result
    if (joined.length) {
        return { label: `${joined.length} joined${alreadyJoined.length ? ` · ${alreadyJoined.length} already` : ''}`, status: 'connected' }
    }
    if (alreadyJoined.length && !failed.length) {
        return { label: 'joined already', status: 'connected' }
    }
    if (failed.length) {
        return { label: `${failed.length} failed`, status: 'warning' }
    }
    if (skipped) return { label: 'no invites set', status: 'not_set' }
    return { label: 'not set', status: 'not_set' }
}

/** One line for the startup report. */
function describeFollowResult(result) {
    if (!result) return { label: 'not run', status: 'not_set' }
    if (!AUTO_FOLLOW_NEWSLETTERS) return { label: 'disabled', status: 'not_set' }
    const { followed = [], alreadyFollowing = [], failed = [], skipped = 0 } = result
    if (followed.length) {
        return { label: `${followed.length} followed${alreadyFollowing.length ? ` · ${alreadyFollowing.length} already` : ''}`, status: 'connected' }
    }
    if (alreadyFollowing.length && !failed.length) {
        return { label: 'following already', status: 'connected' }
    }
    if (failed.length) {
        return { label: `${failed.length} failed`, status: 'warning' }
    }
    if (skipped) return { label: 'no channels set', status: 'not_set' }
    return { label: 'not set', status: 'not_set' }
}

async function followConfiguredNewsletters(sock, jids = AUTO_FOLLOW_CHANNEL_JIDS, retryDelaysMs = [1000, 2500]) {
    if (!sock || typeof sock.newsletterFollow !== 'function') {
        return { followed: [], alreadyFollowing: [], failed: [], skipped: 0 }
    }

    const configuredJids = Array.isArray(jids) ? jids : []
    const newsletters = [...new Set(configuredJids
        .filter(jid => typeof jid === 'string')
        .map(jid => jid.trim())
        .filter(jid => /^\d+@newsletter$/i.test(jid)))]
    const skipped = configuredJids.length - newsletters.length
    
    const delays = Array.isArray(retryDelaysMs)
        ? retryDelaysMs.filter(delay => Number.isFinite(delay) && delay >= 0)
        : []
    const result = { followed: [], alreadyFollowing: [], failed: [], skipped }
    for (const jid of newsletters) {
        let succeeded = false
        let lastError

        for (let attempt = 0; attempt <= delays.length; attempt += 1) {
            try {
                await sock.newsletterFollow(jid)
                result.followed.push(jid)
                succeeded = true
                break
            } catch (error) {
                lastError = error
                if (isAlreadyFollowingError(error)) {
                    result.alreadyFollowing.push(jid)
                    succeeded = true
                    break
                }

                // A malformed MEX response is not helped by repeating the same request.
                if (isMalformedNewsletterResponse(error)) break

                if (attempt < delays.length) {
                    await new Promise(resolve => setTimeout(resolve, delays[attempt]))
                }
            }
        }

        if (!succeeded) {
            const message = String(lastError?.message || lastError || 'Unknown newsletter follow error')
            result.failed.push({ jid, error: message })
        }
    }

    return result
}
// Remove terminal formatting and normalize startup text.
function startupPlain(value) {
    return String(value ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
}

// Fit startup report values into the requested display width.
function startupFit(value, width) {
    const text = startupPlain(value)
    return text.length > width
        ? `${text.slice(0, Math.max(0, width - 1))}…`
        : text.padEnd(width)
}

// Select the status icon used in the startup report.
function startupStatusIcon(status) {
    const normalized = String(status || '').toLowerCase()
    if (['ok', 'ready', 'connected', 'active', 'online', 'enabled', 'passed'].includes(normalized)) {
        return chalk.green('✓')
    }
    if (['warn', 'warning', 'degraded', 'fallback', 'connecting'].includes(normalized)) {
        return chalk.yellow('!')
    }
    if (['off', 'disabled', 'not_set', 'unavailable', 'error', 'failed'].includes(normalized)) {
        return chalk.red('×')
    }
    return chalk.cyan('•')
}

// Format a startup status value for display.
function startupStatusText(status, label) {
    const normalized = String(status || '').toLowerCase()
    const text = label || status || 'unknown'
    if (['ok', 'ready', 'connected', 'active', 'online', 'enabled', 'passed'].includes(normalized)) {
        return chalk.green(text)
    }
    if (['warn', 'warning', 'degraded', 'fallback', 'connecting'].includes(normalized)) {
        return chalk.yellow(text)
    }
    if (['off', 'disabled', 'not_set', 'unavailable', 'error', 'failed'].includes(normalized)) {
        return chalk.red(text)
    }
    return chalk.cyan(text)
}

// Build one aligned row for the startup report.
function startupRow(label, value, status) {
    const left = startupFit(label, 18)
    const right = status
        ? `${startupStatusIcon(status)} ${startupStatusText(status, value)}`
        : startupPlain(value)
    return `│  ${chalk.gray(left)} : ${right}`
}

// Build a titled startup report section.
function startupHeading(title) {
    return `│  ${chalk.cyan.bold(`◆ ${title}`)}`
}

// Build a startup report divider.
function startupSeparator() {
    return `│  ${chalk.gray('─'.repeat(STARTUP_REPORT_WIDTH - 4))}`
}

// Format an enabled or disabled startup setting.
function startupToggleValue(enabled) {
    return enabled ? chalk.green('•ON') : chalk.red('•OFF')
}

// Format two related startup settings on one line.
function startupTogglePair(leftLabel, leftEnabled, rightLabel, rightEnabled) {
    const left = `${chalk.gray(startupFit(leftLabel, 12))} ${startupToggleValue(leftEnabled)}`
    const right = `${chalk.gray(startupFit(rightLabel, 12))} ${startupToggleValue(rightEnabled)}`
    return `│  ${left} ${chalk.gray('│')} ${right}`
}

// Read feature toggle values shown during startup.
function getStartupToggleState() {
    const db = juneDatabase
    const statusSettings = db.loadSettings?.() || {}
    const _presence = (() => { try { return require('./utils/presenceSettings').getModes(); } catch (_) { return { pm: 'off', group: 'off' }; } })();
    const _anyTyping = _presence.pm === 'typing' || _presence.group === 'typing';
    const _anyRecording = _presence.pm === 'recording' || _presence.group === 'recording' || _presence.pm === 'recordtype' || _presence.group === 'recordtype';
    const _anyRecordType = _presence.pm === 'recordtype' || _presence.group === 'recordtype';
    const autoReact = (() => {
        try {
            return Boolean(require('./utils/autoReact').load().enabled)
        } catch (_) {
            return Boolean(db.getBotSetting?.('autoReact') ?? juneDatabase.getBotSetting('autoReact'))
        }
    })()
    const autoDownload = Boolean(db.getAutoDownloadStatusSettings().enabled)
    const antideleteMode = db.getAntideleteMode()
    const antideleteStatus = db.isAntideleteStatusEnabled()

    return {
        autoStatusView: Boolean(statusSettings.enabled),
        autoStatusReact: Boolean(statusSettings.react),
        autoTyping: _anyTyping,
        autoRecording: _anyRecording,
        autoRecordType: _anyRecordType,
        autoDownload,
        alwaysOnline: Boolean(db.getBotSetting?.('alwaysOnline')),
        antideleteStatus,
        autoReact,
        antiDelete: antideleteMode !== 'off',
        autoRead: (() => {
            const mode = db.getBotSetting?.('autoReadMode');
            return Boolean(mode) && String(mode).toLowerCase() !== 'off';
        })(),
        // AutoBio state is namespaced by bot number, which is not known at
        // report time, so read the key that holds the most recent state.
        autoBio: (() => {
            try {
                const rows = db.getAllBotSettings?.() || {}
                const key = Object.keys(rows).find((k) => k.startsWith('autobio:state:'))
                return Boolean(key && rows[key]?.enabled)
            } catch {
                return false
            }
        })(),
    }
}

// Render the complete bot startup report.
function printStartupReport(data = {}) {
    const now = data.time || new Date().toLocaleTimeString();
    const platform = data.platform || os.platform();
    const mode = String(data.mode || 'public').toUpperCase();
    const commandCount = data.commandCount ?? '—';
    
    const dbInfo = data.databaseInfo || getExternalDatabaseStatus();
    
    let databaseRows = [
        startupHeading('DATABASE'),
        startupRow('SQLite', data.sqliteLabel || 'ready', data.sqliteStatus || 'ready'),
        startupRow('Driver', data.sqliteDriver || 'sql.js-fallback'),
        startupRow('Schema', data.schemaVersion ? `v${data.schemaVersion}` : '—'),
        startupRow('Integrity', data.integrityLabel || 'passed', data.integrityStatus || 'passed'),
        startupRow('Remote mirror', data.remoteLabel || 'SQLite only',
            (data.remoteLabel || '').includes('connected') ? 'connected' : 'not_set'),
    ];
    
    const configuredExternal = (dbInfo.databases || []).filter((entry) => entry.configured)
    databaseRows.push(startupSeparator());
    databaseRows.push(startupHeading(
        configuredExternal.length > 0 ? 'EXTERNAL DATABASE' : 'EXTERNAL DATABASES'
    ));

    if (configuredExternal.length === 0) {
        for (const entry of dbInfo.databases || []) {
            databaseRows.push(startupRow(entry.name, 'not configured', 'not_set'));
        }
    } else {
        for (const entry of configuredExternal) {
            databaseRows.push(startupRow(
                entry.name,
                entry.connected ? 'connected' : 'unavailable — SQLite fallback',
                entry.connected ? 'connected' : 'warning'
            ));
        }
    }
    
    const lines = [
        `┌${'─'.repeat(48- 2)}┐`,
        `┃${chalk.cyan('┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓').padEnd(10 - 1)}┃`,
        `┃${chalk.white.bold('        🤖 JUNE X (•ˇ_ˇ•) ULTRA STARTING...').padEnd(66 - 1)}┃`,
        `┃${chalk.cyan('┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛').padEnd(10 - 1)}┃`,
        `├${'─'.repeat(48 - 2)}┤`,
        startupHeading('SYSTEM'),
        startupRow('Platform', platform),
        startupRow('Node.js', data.nodeVersion || process.version),
        startupRow('Build', data.buildLabel || buildInfo.short(), 'ready'),
        startupRow('Time', now),
        startupRow('Startup', data.startupTime || '—'),
        startupSeparator(),
        startupHeading('CONFIGURATION'),
        startupRow('Prefix', data.prefix ?? '.'),
        startupRow('Mode', mode, 'active'),
        startupRow('Owner', data.owner || 'configured'),
        startupRow('Commands', `${commandCount} loaded${data.aliasCount ? ` (+${data.aliasCount} aliases)` : ''}`, 'ready'),
        startupSeparator(),
        ...databaseRows,
        startupSeparator(),
        startupHeading('TOGGLES'),
        startupTogglePair('Status View', data.toggles?.autoStatusView, 'Status React', data.toggles?.autoStatusReact),
        startupTogglePair('Typing', data.toggles?.autoTyping, 'Recording', data.toggles?.autoRecording),
        startupTogglePair('Record+Type', data.toggles?.autoRecordType, 'Auto-Save', data.toggles?.autoDownload),
        startupTogglePair('Auto-React', data.toggles?.autoReact, 'Always-On', data.toggles?.alwaysOnline),
        startupTogglePair('Anti-Delete', data.toggles?.antiDelete, 'Anti-Status', data.toggles?.antideleteStatus),
        startupTogglePair('Auto-Bio', data.toggles?.autoBio, 'Auto-Read', data.toggles?.autoRead),
        startupSeparator(),
        startupHeading('RUNTIME PROTECTION'),
        startupRow('Disk manager', data.diskManagerLabel || 'active', data.diskManagerStatus || 'active'),
        startupRow('Atomic writes', data.atomicWritesLabel || 'enabled', data.atomicWritesStatus || 'enabled'),
        startupRow('Cache limits', data.cacheLabel || 'enabled', data.cacheStatus || 'enabled'),
        startupRow('Telemetry', data.telemetryLabel || 'enabled', data.telemetryStatus || 'enabled'),
        startupRow('Shutdown', data.shutdownLabel || 'protected', data.shutdownStatus || 'active'),
        startupSeparator(),
        startupHeading('AUTHENTICATION'),
        startupRow('Session', data.sessionLabel || 'restored', data.sessionStatus || 'ready'),
        startupRow('Auth source', data.authSource || 'SQLite'),
        startupRow('Signal keys', data.signalKeysLabel || 'verified', data.signalKeysStatus || 'ready'),
        startupSeparator(),
        startupHeading('CONNECTION'),
        startupRow('WhatsApp', data.whatsappLabel || 'connecting', data.whatsappStatus || 'connecting'),
        startupRow('Account', data.accountLabel || 'hidden', data.accountStatus),
        startupRow('Group join', data.groupJoinLabel || 'not set', data.groupJoinStatus),
        startupRow('Channels', data.channelFollowLabel || 'not set', data.channelFollowStatus),
        `│  ${chalk.gray('─'.repeat(49 - 4))}`,
        `│  ${chalk.gray.bold('(•ˇ_ˇ•)  JUNE SYSTEM REPORT SUMMARY   (•ˇ_ˇ•)')}`,
  `│  ${chalk.gray('─'.repeat(49- 4))}`,
        `┗${'━'.repeat(46)}┛`,
    ];
    
    console.log(lines.join('\n'));
    
    const configuredExternalForLog = (dbInfo.databases || []).filter((entry) => entry.configured)
    const connectedExternal = configuredExternalForLog.filter((entry) => entry.connected)
    if (connectedExternal.length > 0) {
        log(`[ DATABASE ] External database connected: ${connectedExternal.map((entry) => entry.name).join(', ')}`, 'green');
    }
    if (configuredExternalForLog.some((entry) => !entry.connected)) {
        log('[ DATABASE ] A configured external database is unavailable; using SQLite safely.', 'yellow');
    }
    if (configuredExternalForLog.length === 0) {
        log('[ DATABASE ] No external database configured (using SQLite only)', 'cyan');
    }
}

// One CONNECTED card per process by default: a reopened socket is not a restart,
// and the card used to reappear after every reconnect. JUNE_WELCOME_EVERY_RECONNECT=1
// restores a card per connection; JUNE_WELCOME_COOLDOWN_MIN sets a floor (minutes).
const WELCOME_COOLDOWN_MIN = Math.max(0, parseInt(process.env.JUNE_WELCOME_COOLDOWN_MIN || '30', 10) || 0)
const welcomeGate = require('./utils/runtime/welcomeGate').createWelcomeGate({
    everyReconnect: /^(?:1|true|yes|on)$/i.test(String(process.env.JUNE_WELCOME_EVERY_RECONNECT || '').trim()),
    cooldownMs: WELCOME_COOLDOWN_MIN * 60 * 1000,
})

global.isBotConnected = false
global.connectDebounceTimeout = null
global.errorRetryCount = 0
    
global.isReconnecting = false
global._consecutive500Count = 0
global._conflictCount = 0
global._lastConflictLogTime = 0
global._suppressedConflictCount = 0
global._conflictSummaryTimer = null    
global._reconnectTimer = null
global._shutdownRequested = false
global.startupReportPrinted = false

global.startupStartedAt = process.env.JUNE_START_TIME 
    ? parseInt(process.env.JUNE_START_TIME) 
    : Date.now()

global._activeIntervals = []

global.botState   = 'disconnected'
global.currentSock = null
global.connectedAt = null

// Socket lifecycle guards: one connect attempt at a time, events only from the
// current socket generation, and one pending reconnect timer at most.
let socketGeneration = 0
let connectInFlight = null
let connectFailureCount = 0
let nextPairingAttempt = 1
// Bumped when the session is intentionally wiped, so a queued creds save from
// the old session cannot recreate files after the wipe.
let sessionEpoch = 0
let credsSaveChain = Promise.resolve()
const TERMINAL_DISCONNECT_CODES = new Set([403, 411, 440])

function isCurrentSocket(sock, generation) {
    return !global._shutdownRequested &&
        (generation === undefined || generation === socketGeneration) &&
        (!sock || global.currentSock === sock)
}

function invalidateCurrentSocket(sock) {
    socketGeneration += 1
    if (!sock || global.currentSock === sock) global.currentSock = null
}

function endSocketQuietly(sock, reason) {
    if (!sock) return
    try { sock.ev?.removeAllListeners?.() } catch (_) {}
    try {
        if (typeof sock.end === 'function') sock.end(new Error(reason))
        else sock.ws?.close?.()
    } catch (_) {
        try { sock.ws?.close?.() } catch (_) {}
    }
}

function scheduleReconnect(delayMs, opts = {}) {
    if (global._shutdownRequested || global._reconnectTimer) return false
    const waitMs = Math.max(0, Number(delayMs) || 0)
    global._reconnectTimer = setTimeout(() => {
        global._reconnectTimer = null
        if (global._shutdownRequested) return
        connectSocket(opts).catch((err) => log(`[ RECONNECT ] ${err?.message || err}`, 'red', true))
    }, waitMs)
    return true
}

function nextConnectFailureDelay() {
    connectFailureCount += 1
    return Math.min(5000 * Math.pow(1.6, connectFailureCount - 1), 60000)
}

global.__CORE__ = __dirname
global.__ROOT__ = __dirname

// Apply saved runtime settings before the bot connects.
async function applyPersistedRuntimeSettings() {
    try {
        await juneDatabase.ready;
        const db = juneDatabase;
        try {
          const _m = require('./utils/presenceSettings').getModes();
          juneDatabase.setBotSetting('autoTyping', _m.pm === 'typing' || _m.group === 'typing');
          juneDatabase.setBotSetting('autoRecording', _m.pm === 'recording' || _m.group === 'recording' || _m.pm === 'recordtype' || _m.group === 'recordtype');
          juneDatabase.setBotSetting('autoRecordType', _m.pm === 'recordtype' || _m.group === 'recordtype');
        } catch (_) {}

    } catch (e) {
        log(`[ SETTINGS ] Could not load runtime settings: ${e.message}`, 'yellow');
    }
}

let handler = null
const { saveSession, getSession, clearSession } = juneDatabase

// Every auth consumer uses juneAuth.SESSION_DIR. It defaults to an absolute
// <cwd>/session path and may be overridden with JUNE_SESSION_DIR.
const sessionDir = juneAuth.SESSION_DIR
log(`[ SESSION ] Directory: ${sessionDir}`, 'cyan')

// Message secrets are what make an edit of an older message decryptable, and a
// restart used to lose them. Keep them beside the session they belong to, so
// they die with it and a re-pair can never inherit stale keys.
const juneSecretLogger = {
    level: 'warn',
    warn: (payload, message) => {
        const text = typeof payload === 'string' ? payload : message;
        const code = payload && payload.code ? ` (${payload.code})` : '';
        log(`[ ANTI-EDIT ] ${text}${code}`, 'yellow');
    },
    debug: () => {},
    info: () => {},
    error: () => {},
    trace: () => {},
    child: () => juneSecretLogger
};

try {
    configureMessageSecretStore({
        file: path.join(sessionDir, 'msgsecrets.json'),
        logger: juneSecretLogger
    });
} catch (error) {
    log(`[ ANTI-EDIT ] Could not enable the message secret store: ${error.message}`, 'yellow');
}
const credsPath = path.join(sessionDir, 'creds.json')
const envPath = path.join(process.cwd(), '.env')

if (!fs.existsSync(envPath)) {
    const defaultEnv = [
        '# June Ultra — Environment Variables',
        `# Official session mechanism: pair at ${juneAuth.SERVER_URL}/pair`,
        '# and paste your JUNE-X~ Session ID here.',
        'SESSION_ID=',
        '',
        '# Optional: override bot port (default 5000)',
        '# PORT=5000',
    ].join('\n')
    atomicWriteFile(envPath, defaultEnv, 'utf8')
    log('[ .env ] No .env file found — created with default template.', 'green')
}

// Read and normalize the configured session handle.
//
// Parsing lives in utils/store/envSessionId.js so the tolerant forms (.env with
// spaces, quotes, `export`, CRLF, BOM) are covered by tests instead of assumed.
function readSessionIDFromEnv() {
    try {
        return require('./utils/store/envSessionId').readSessionIdFromEnvFile(envPath)
    } catch (e) {
        log(`[ .env ] Failed to read SESSION_ID: ${e.message}`, 'red', true)
        return ''
    }
}

const _rawSessionID = readSessionIDFromEnv()
if (_rawSessionID) process.env.SESSION_ID = _rawSessionID

// Read the persisted session error state.
function getPersistedSessionErrorState() {
    try {
        return juneDatabase.getSessionErrorState()
    } catch (error) {
        log(`Error loading session retry state: ${error.message}`, 'red', true)
        return { count: 0, last_error_timestamp: 0 }
    }
}

// Persist the current session error state.
function setPersistedSessionErrorState(state) {
    try {
        return juneDatabase.setSessionErrorState(state)
    } catch (error) {
        log(`Error saving session retry state: ${error.message}`, 'red', true)
        return { count: 0, last_error_timestamp: 0 }
    }
}

// Clear the persisted session error state.
function clearPersistedSessionErrorState() {
    try {
        juneDatabase.clearSessionErrorState()
        return true
    } catch (error) {
        log(`Failed to clear session retry state: ${error.message}`, 'red', true)
        return false
    }
}

let diskManager = null
// Run cleanup tasks used during emergency recovery.
function runEmergencyCleanup() {
    try { juneDatabase.pruneAntideleteData?.() } catch (_) {}
    try { runFileSweep(null) } catch (_) {}
    try { cleanupExpiredSessionQuarantines('low-disk cleanup') } catch (_) {}
    try { Promise.resolve(juneDatabase.flushBackup?.()).catch(() => {}) } catch (_) {}
}

diskManager = createDiskManager({
    root: __dirname,
    cleanup: ({ aggressive }) => {
        runEmergencyCleanup()
        log(`[ DISK ] Low storage detected; ${aggressive ? 'emergency ' : ''}cleanup completed.`, 'yellow')
    },
})
global.diskManager = diskManager

// One readline interface for the whole process. junePhonePrompt (created above) is
// the owner; a second interface on the same stdin would consume the first one's
// queued lines, which is what made a login answer vanish and the phone prompt
// reappear later. `question()` therefore borrows junePhonePrompt and never opens
// its own.
// A blank line above the prompt is written here, not baked into the prompt text:
// readline's first act is \x1b[1G\x1b[0J (cursor to column 0, erase below), so a
// prompt beginning with \n puts the newline *after* the erase and the next redraw
// wipes whatever the user typed.
const question = (text) => {
    if (!junePhonePrompt.isOpen()) return Promise.resolve('')
    process.stdout.write('\n')
    return junePhonePrompt.askForPhoneNumber(text)
}

// Persist the selected login method.
async function saveLoginMethod(method) {
    return juneDatabase.setStoredLoginMethod(method)
}

// Read the previously selected login method.
async function getLastLoginMethod() {
    return juneDatabase.getStoredLoginMethod()
}

// Remove the saved login method.
function clearLoginMethod() {
    return juneDatabase.clearStoredLoginMethod()
}

// Resolve how this run should authenticate, folding the answer into `loginMethod`
// and `usePairingCode`.
//
// The menu is offered only when there is a terminal to ask on and no usable session
// already exists, so an unattended panel or an already-paired bot never blocks on a
// prompt. `--qr-code` skips it entirely.
async function resolveLoginMethod() {
    // Local credentials that are actually usable make the choice pointless.
    // A valid local session still has to honour a remembered QR choice. The old
    // early return set usePairingCode = false and kept whatever loginMethod the
    // process started with ('number'), so a user who had picked QR once was pushed
    // onto the QR render path on every subsequent boot even with working creds.
    if (sessionExists() && validateSession()) {
        const rememberMethod = await getLastLoginMethod()
        if (rememberMethod === 'qr') {
            loginMethod = 'qr'
            usePairingCode = false
        } else {
            loginMethod = 'session'
            usePairingCode = false
        }
        return loginMethod
    }

    // A configured SESSION_ID means the operator already answered this question in
    // .env. Asking again from the menu is how a panel with a perfectly good handle
    // sat at "Choose Any WhatsApp Login method" on every boot: nothing in this
    // function ever looked at SESSION_ID, so the handle was only used after the
    // prompt had already blocked startup.
    const envSessionId = String(process.env.SESSION_ID || '').trim()
    if (SESSION_ID_PREFIX_RE.test(envSessionId)) {
        loginMethod = 'session'
        usePairingCode = false
        const shortId = envSessionId.length > 9 ? `${envSessionId.slice(0, 9)}…` : envSessionId
        juneAuth.printLog('info', `Session ID found in .env (${shortId}) — loading it, no prompt.`)
        return loginMethod
    }

    if (forcedQrMode) {
        usePairingCode = false
        juneAuth.printLog('info', 'QR login selected (--qr-code).')
        return loginMethod
    }

    if (!process.stdin.isTTY || !junePhonePrompt.isOpen()) {
        // No terminal: keep the configured default (pairing code) without asking.
        return loginMethod
    }

    // No local session and no usable SESSION_ID — say so before prompting, otherwise
    // the menu looks like the bot ignored a configured handle.
    juneAuth.printLog('info', envSessionId ? 'SESSION_ID in .env is not a JUNE-X~ handle — asking.' : 'No local session and no SESSION_ID in .env — asking.')

    const previous = await getLastLoginMethod()
    if (previous) {
        juneAuth.printLog('info', 'Last login method: ' + previous)
    }

    while (true) {
        log('Choose Any WhatsApp Login method:', 'green')
        log('1. ✓Enter Session ID', 'yellow')
        log('2. ✓Enter Phone Number', 'yellow')
        log('3. ✓Scan QR Code', 'yellow')

        const answer = String(await question(chalk.greenBright('Your choice (1, 2 or 3): '))).trim()

        if (answer === '1') {
            log('Enter your Session ID ', 'yellow')
            log('Accepted format: JUNE-X~tQh...)', 'yellow')
            const sessionId = String(await question(chalk.greenBright('Your Session ID: '))).trim()
            if (!SESSION_ID_PREFIX_RE.test(sessionId)) {
                log('Invalid Session ID! It must be a JUNE-X~ Session ID (pair on the website).', 'red')
                process.exit(1)
            }
            process.env.SESSION_ID = sessionId
            global.SESSION_ID = sessionId
            await saveLoginMethod('session')
            loginMethod = 'session'
            usePairingCode = false
            return loginMethod
        }

        if (answer === '2') {
            // Ask until we get something that is actually a phone number. The old
            // check was `length < 7`, which accepted 22 digits of garbage; that then
            // failed the stricter check in the socket branch and exited the process.
            let phone = ''
            while (true) {
                log('Enter your WhatsApp phone number with country code.', 'green')
                log('Example: 2547xxxxxxxx', 'green')
                const typed = String(await question(chalk.greenBright('Your phone number: ')))
                    .trim()
                    .replace(/[^0-9]/g, '')
                if (juneLogin.isValidPhoneNumber(typed)) {
                    phone = typed
                    break
                }
                // console.error, not `log`: a readline interface suppresses stdout
                // writes that do not end in a newline, so the old message was often
                // invisible and the prompt just re-appeared with no explanation.
                console.error(
                    chalk.red('Invalid phone number. Use country code and digits only, e.g. 254712345678.'),
                )
            }
            global.phoneNumber = phone
            await saveLoginMethod('number')
            loginMethod = 'number'
            usePairingCode = true
            // Free stdin for the socket; the number is already known.
            junePhonePrompt.close()
            return loginMethod
        }

        if (answer === '3') {
            log('Open WhatsApp -> Settings -> Linked Devices -> Link a Device and scan the code below.', 'green')
            await saveLoginMethod('qr')
            loginMethod = 'qr'
            usePairingCode = false
            return loginMethod
        }

        log('Invalid option! Please choose 1, 2 or 3.', 'red')
    }
}

// Check whether local session credentials exist.
function sessionExists() {
    return fs.existsSync(credsPath)
}

// June validateSession(): creds.json must carry noiseKey, signedIdentityKey and
// signedPreKey and be registered — the registered flag OR a paired account
// identity (me.id/me.lid/account), because pairing-server bundles can be saved
// before Baileys flips registered to true. Such creds are healed to
// registered:true, never discarded; validation never deletes the session dir.
function validateSession() {
    return juneAuth.validateSession()
}

// June prepareSession(): valid local credentials win; the session server is only
// consulted when they are missing/invalid and a SESSION_ID is configured.
async function prepareSession() {
    return juneAuth.prepareSession(String(process.env.SESSION_ID || '').trim())
}

// Check whether the local file session is usable. Same rule as
// validateSession(): required keys + (registered flag or paired identity).
// A lone noiseKey/registrationId is fresh pairing state, not a usable session;
// registered:false WITH keys + me.id is a usable paired session.
function hasUsableFileSession() {
    if (!sessionExists()) return false
    try {
        const parsed = JSON.parse(fs.readFileSync(credsPath, 'utf8'))
        // A v2 bundle sitting in creds.json: judge its creds entry (validateSession
        // repairs it in place on the boot path).
        const creds = juneAuth.isSessionBundle(parsed)
            ? (typeof parsed.files['creds.json'] === 'string'
                ? JSON.parse(parsed.files['creds.json'])
                : parsed.files['creds.json'])
            : parsed
        return juneAuth.assessCreds(creds).valid
    } catch (_) {
        return false
    }
}

// Remove leftover session quarantine folders from earlier runs.
// Multi-file auth keeps everything in ./session, so a quarantine is just an
// abandoned copy of an old session directory.
function cleanupExpiredSessionQuarantines(source = 'startup') {
    const removed = []
    try {
        const parent = path.dirname(sessionDir)
        const base = path.basename(sessionDir) + '.quarantine-'
        for (const entry of fs.readdirSync(parent)) {
            if (!entry.startsWith(base)) continue
            try {
                fs.rmSync(path.join(parent, entry), { recursive: true, force: true })
                removed.push(entry)
            } catch (_) { /* leave it for the next sweep */ }
        }
    } catch (_) { /* no parent dir yet */ }
    if (removed.length > 0) {
        log(`[ SESSION ] Removed ${removed.length} quarantine(s) during ${source}.`, 'yellow')
    }
    return { removed }
}

const SESSION_ID_PREFIX_RE = /^june-x~/i
const LEGACY_SESSION_PREFIXES = ['JUNE-MD:~', 'Ultra-X:~', 'June-Ultra:~', 'June::~', 'ultra-x:~', 'June-X:~']

// Validate and migrate the current session format.
async function checkAndHandleSessionFormat() {
    const sessionId = process.env.SESSION_ID
    if (sessionId && sessionId.trim() !== '') {
        if (LEGACY_SESSION_PREFIXES.some(p => sessionId.trim().startsWith(p))) {
            log(chalk.black.bgRedBright('[ERROR]: The raw-session SESSION_ID format was RETIRED.'), 'white')
            log(chalk.white.bgRedBright('Your SESSION_ID is an old Ultra-X:~/JUNE-MD:~/June-Ultra:~ base64 string.'), 'white')
            log(chalk.white.bgRedBright('These no longer work. Migrate now:'), 'white')
            log(chalk.white.bgRedBright(`  1. Pair at ${juneAuth.SERVER_URL}/pair`), 'white')
            log(chalk.white.bgRedBright('  2. Set SESSION_ID to your new JUNE-X~ Session ID'), 'white')
            log(chalk.white.bgRedBright('  3. Restart the bot. Exiting in 30 seconds...'), 'white')
            await delay(30000)
            process.exit(1)
        }
        if (!SESSION_ID_PREFIX_RE.test(sessionId.trim())) {
            log('[ERROR]: Invalid SESSION_ID format.', 'yellow')
            log('[SESSION ID] Must be a JUNE-X~ Session ID (e.g. JUNE-X~ab12cd).', 'yellow')
            log(`Get one at ${juneAuth.SERVER_URL}/pair — then restart. Exiting in 20 seconds...`, 'yellow')
            await delay(20000)
            process.exit(1)
        }
    }
}

// Detect the host platform for runtime behavior.
function detectPlatform() {
  if (process.env.JHP_PLATFORM) return "🚴 𝗝.𝗛.𝗣";
  if (process.env.DYNO) return '☁️ Heroku';
  if (process.env.RENDER) return '⚡ Render';
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID) return '🚉 Railway';
  if (process.env.REPLIT_SLUG || process.env.REPL_ID) return '🔵 Replit';
  if (process.env.PREFIX && process.env.PREFIX.includes('termux')) return '📱 Termux';
  if (process.env.PORTS && process.env.CYPHERX_HOST_ID) return '🌀 CypherX Platform';
  if (process.env.P_SERVER_UUID) return '🖥️ Panel';
  if (process.env.LXC) return '🐦‍⬛ Linux Container (LXC)';
  switch (os.platform()) {
    case 'win32': return '🪟 Windows';
    case 'darwin': return '🍎 macOS';
    case 'linux': return '🐧 Linux';
    default: return '❓ Unknown';
  }
}

// Send the owner welcome message after connection.
async function sendWelcomeMessage(sock) {
    // Baileys can emit more than one `open` update for the same socket. Mark
    // the socket before the delay so duplicate events cannot queue duplicates.
    if (global.isBotConnected || global._welcomeSocket === sock) return
    global._welcomeSocket = sock

    // Suppress the card on a reconnect, but keep the connection state correct so
    // duplicate `open` events on this socket stay harmless.
    if (!welcomeGate.shouldSend()) {
        global.isBotConnected = true
        juneAuth.printLog('info', 'Reconnected — connection card already sent this run.')
        return
    }

    await delay(1500)
    try {
        if (!sock.user || global.isBotConnected || global._welcomeSocket !== sock) return
        global.isBotConnected = true
        const botJid = sock.user.id.split(':')[0] + '@s.whatsapp.net'
        const connectedNumber = botJid.split('@')[0]
        const prefix = juneDatabase.getBotSetting('prefix') === '' ? 'none' : (juneDatabase.getBotSetting('prefix') || '.')
        const platform = detectPlatform()
        const ownerName = (Array.isArray(juneDatabase.getOwnerNames()) ? juneDatabase.getOwnerNames()[0] : juneDatabase.getOwnerNames()) || 'Bot Owner'
        const timeZone = juneDatabase.getTimeZone()
        const connectedTime = new Date().toLocaleString('en-GB', {
            timeZone,
            dateStyle: 'medium',
            timeStyle: 'medium',
        })

        const welcomeText = [
            '┏━━━✧ CONNECTED ✧━━━━',
            `┃✧ Prefix: [ ${prefix} ]`,
            `┃✧ Bot: ${juneDatabase.getBotSetting('botName') || 'June-X Ultra'}`,
            `┃✧ Version: v${juneDatabase.VERSION}`,
            `┃✧ Owner: ${ownerName}`,
            `┃✧ Connected: @${ownerName && ownerName !== 'Bot Owner' ? `\u2068${ownerName}\u2069` : connectedNumber}`,
            `┃✧ Platform: ${platform}`,
            '┃✧ Status: online',
            `┃✧ Time (${timeZone}): ${connectedTime}`,
            `┃✧ TGroup: @${String(process.env.TG_GROUP || 'JOXG').replace(/^@/, '')}`,
            `┃✧ Telegram: @${String(process.env.TG_USERNAME || 'supremLord').replace(/^@/, '')}`,
            '┗━━━━━━━━━━━━━━━',
        ].join('\n')

        let outgoingText = welcomeText
        if (global._credsOnlyWarmStart) {
            global._credsOnlyWarmStart = false
            log(`[ AUTH ] Baileys is rebuilding your WhatsApp auth keys… this can take a few minutes on a whale-sized account. Early replies may be slow.`, 'yellow')
            outgoingText = `${welcomeText}\n\nSession restored. First replies may be slow for 2-3 minutes while keys rebuild.`
        }

        await sock.sendMessage(botJid, {
            text: outgoingText,
            mentions: [botJid],
            __keepFancy: true,
        })

        clearPersistedSessionErrorState()
        global.errorRetryCount = 0
    } catch (e) {
        log(`Welcome message error: ${e.message}`, 'red', true)
        global.isBotConnected = false
        // The card never went out, so the gate must forget it — otherwise a send
        // that failed at boot would silence the card for the rest of the run.
        welcomeGate.reset()
        if (global._welcomeSocket === sock) global._welcomeSocket = null
    }
}

// Extract connection status codes across Boom, HTTP-client, and native Error shapes.
function getConnectionErrorStatus(error) {
    const candidates = [
        error?.output?.statusCode,
        error?.statusCode,
        error?.status,
        error?.response?.status,
        error?.cause?.output?.statusCode,
        error?.cause?.statusCode,
        error?.cause?.status,
        error?.cause?.response?.status,
    ]
    const status = candidates.map(Number).find((value) => Number.isInteger(value) && value > 0)
    return status || null
}

// Check session integrity and clean invalid auth data.
// Check required environment configuration.
function checkEnvStatus() {
    const explicit = String(process.env.JUNE_ENV_WATCH || '').trim().toLowerCase();
    const productionHost = String(process.env.NODE_ENV || '').toLowerCase() === 'production' ||
        process.env.DYNO || process.env.RENDER || process.env.RENDER_SERVICE_ID || process.env.P_SERVER_UUID;
    if (/^(0|false|no|off)$/.test(explicit) || (productionHost && !/^(1|true|yes|on)$/.test(explicit))) {
        return;
    }
    try {
        global._envWatcher = fs.watch(envPath, { persistent: false }, (eventType, filename) => {
            if (filename && eventType === 'change') {
                if (global._suppressEnvWatcherUntil && Date.now() < global._suppressEnvWatcherUntil) {
                    return
                }
                log(chalk.black.bgBlueBright('[ENV CHANGED] Restarting to apply new configuration...'), 'white')
                process.exit(1)
            }
        })
    } catch (e) {
        log(`⚠️ .env watcher failed: ${e.message}`, 'yellow')
    }
}

const STORE_MAX_CHATS = memoryEnvInt('JUNE_MAX_STORED_CHATS', 150, { min: 10, max: 5000 })
const STORE_MAX_PER_CHAT = memoryEnvInt('JUNE_MAX_MESSAGES_PER_CHAT', 10, { min: 1, max: 100 })
const STORE_MAX_MESSAGES = memoryEnvInt('JUNE_MAX_STORED_MESSAGES', 750, { min: 50, max: 20000 })
const store = createMessageStore({
    maxPerChat: STORE_MAX_PER_CHAT,
    maxChats: STORE_MAX_CHATS,
    maxMessages: STORE_MAX_MESSAGES,
})

const processedMessages = new Set()
const PROCESSED_MESSAGES_MAX = memoryEnvInt('JUNE_PROCESSED_MESSAGES_MAX', 5000, { min: 100, max: 100000 })
const processedMessagesTimer = setInterval(() => processedMessages.clear(), 5 * 60 * 1000)
processedMessagesTimer.unref?.()

const MEMORY_WATCHDOG_INTERVAL_MS = memoryEnvInt('JUNE_MEMORY_WATCHDOG_MS', 60 * 1000, { min: 10000, max: 3600000 })
const MEMORY_WARN_RSS_MB = memoryEnvInt('JUNE_RSS_WARN_MB', 350, { min: 128, max: 8192 })

function trimPresenceStore(maxEntries, maxAgeMs = 60 * 60 * 1000) {
    const presence = global.presenceStore
    if (!presence || typeof presence !== 'object') return 0
    let removed = 0
    const cutoff = Date.now() - maxAgeMs
    for (const [jid, entry] of Object.entries(presence)) {
        if ((entry?.updatedAt || 0) < cutoff) {
            delete presence[jid]
            removed += 1
        }
    }
    const keys = Object.keys(presence)
    while (keys.length > maxEntries) {
        delete presence[keys.shift()]
        removed += 1
    }
    return removed
}

registerMemoryCleaner('index', () => {
    const counts = {}
    const beforeChats = store.messages.size
    store.evictOldestChats(Math.floor(store.maxChats / 2))
    counts.messageStoreChats = beforeChats - store.messages.size
    counts.processedMessages = trimMemorySet(processedMessages, Math.floor(PROCESSED_MESSAGES_MAX / 2))
    counts.statusParticipants = trimMemoryMap(
        global.statusStore,
        Math.floor(memoryEnvInt('JUNE_STATUS_STORE_MAX', 200, { min: 10, max: 5000 }) / 2),
    )
    counts.viewedIds = trimMemorySet(global._sViewedIds, 250)
    counts.reactedIds = trimMemorySet(global._sReactedIds, 250)
    counts.presence = trimPresenceStore(
        Math.floor(memoryEnvInt('JUNE_PRESENCE_MAX', 2000, { min: 100, max: 50000 }) / 2),
    )
    const contacts = global.currentSock?.botContacts
    counts.contacts = trimMemoryMap(
        contacts,
        Math.floor(memoryEnvInt('JUNE_CONTACTS_MAX', 6000, { min: 100, max: 100000 }) / 2),
    )
    if (Array.isArray(global._sReactQueue) && global._sReactQueue.length > 25) {
        counts.statusReactQueue = global._sReactQueue.length - 25
        global._sReactQueue.splice(0, counts.statusReactQueue)
    }
    return counts
})

// Monitor memory usage and trigger safe cleanup when needed. The default
// threshold is deliberately well below a 512MB Heroku/Render limit: at
// 440MB there may not be enough headroom left for one media conversion.
function memoryWatchdog() {
    try {
        const usage = process.memoryUsage()
        const rssMB = usage.rss / (1024 * 1024)
        if (rssMB < MEMORY_WARN_RSS_MB) return
        runMemoryCleaners()
        if (typeof global.gc === 'function') {
            try { global.gc() } catch (_) {}
        }
        const afterMB = process.memoryUsage().rss / (1024 * 1024)
        // One short line only: heap vs external tells whether the memory is
        // JS objects or buffers/native code, without dumping cache details.
        const heapMB = Math.round(usage.heapUsed / (1024 * 1024))
        const extMB = Math.round(usage.external / (1024 * 1024))
        log(`[MEM] RSS ${Math.round(rssMB)}MB heap ${heapMB}MB ext ${extMB}MB - cache cleaned, now ${Math.round(afterMB)}MB.`, 'yellow')
    } catch (error) {
        log(`[MEM] Watchdog error: ${error.message}`, 'red', true)
    }
}
const memoryWatchdogTimer = setInterval(() => memoryWatchdog(), MEMORY_WATCHDOG_INTERVAL_MS)
memoryWatchdogTimer.unref?.()

// Summarize the optional remote backend's health.
function getExternalDatabaseStatus() {
    const status = (() => {
        try { return juneDatabase.getRemoteStatus() } catch (_) { return null }
    })()

    const databases = []
    if (status?.configured) {
        databases.push({
            name: status.name === 'postgres' ? 'PostgreSQL' : 'MongoDB',
            configured: true,
            connected: status.available === true,
            error: status.available ? null : (status.lastError || 'connection unavailable'),
        })
    }

    return {
        configured: databases.some((entry) => entry.configured),
        connected: databases.some((entry) => entry.connected),
        databases,
    }
}

// Identify WhatsApp system JIDs that should be ignored.
const isSystemJid = (jid) => !jid ||
    jid.includes('@broadcast') ||
    jid.includes('status.broadcast') ||
    jid.includes('@newsletter')

// ── June pairing code + connection.update

// June formats the code XXXX-XXXX, prints it with its own styling, and retries
// up to 3 times — wiping ./session and recreating the socket between attempts.
async function generatePairingCode(sock, number, attempt = 1) {
    const currentAttempt = Number.isFinite(Number(attempt)) ? Number(attempt) : 1
    if (!isCurrentSocket(sock)) return false
    const ok = await juneLogin.requestAndPrintPairingCode(sock, number)
    if (ok) {
        nextPairingAttempt = 1
        junePhonePrompt.close()
        return true
    }
    // The socket may have been replaced (or shutdown started) while the
    // pairing request was in flight; never wipe a newer socket's session.
    if (!isCurrentSocket(sock)) return false
    if (currentAttempt < 3) {
        nextPairingAttempt = currentAttempt + 1
        sessionEpoch += 1
        invalidateCurrentSocket(sock)
        endSocketQuietly(sock, 'pairing retry')
        juneLogin.wipeSessionDir()
        await delay(3000)
        if (!global._shutdownRequested) {
            await connectSocket({ pairingAttempt: nextPairingAttempt })
        }
        return false
    }
    nextPairingAttempt = 1
    juneAuth.printLog('error', 'All 3 pairing attempts failed. Please restart manually.')
    return false
}

// App-state collections (archive/mute/pin/clear/…) only get an initial sync
// from Baileys' first history-sync notification. With syncFullHistory off —
// and especially with an imported SESSION_ID bundle that carries no
// app-state-sync-version keys — that sync may never run, leaving every
// collection at version 0; the first chatModify patch then refuses with
// 'app state "regular_high" has never been synced locally … version -1'.
// So once per socket, shortly after open (giving the phone a moment to share
// the app-state sync key on a fresh pairing), resync all collections in the
// background: sequential (one batch in memory at a time), non-blocking, and
// silent when the fork has no resyncAppState. Commands issued before this
// finishes are still covered by chatPatch's resync-and-retry-once.
function scheduleAppStateResync(sock, generation) {
    if (sock.__juneAppStateResyncStarted) return
    if (typeof sock.resyncAppState !== 'function') return
    sock.__juneAppStateResyncStarted = true
    const timer = setTimeout(() => {
        if (!isCurrentSocket(sock, generation)) return
        ensureAppStateSynced(sock)
            .then(() => log('[ APP-STATE ] synced', 'green'))
            .catch((err) => log(`[ APP-STATE ] sync failed: ${err?.message || err}`, 'yellow'))
    }, 3000)
    timer.unref?.()
}

// connection.update handling:
//   qr        → render only when pairing is disabled (--qr-code)
//   open      → reset the close counter, log success, announce the account
//   close     → 401/loggedOut wipes ./session and reconnects; anything else backs
//               off exponentially (5 s × 1.6^n, capped at 60 s)
//   405       → drop the cached WA Web version so the next attempt resolves a new one
function attachJuneConnectionHandler(sock, state, generation) {
    sock.ev.on('connection.update', async (update) => {
        if (!isCurrentSocket(sock, generation)) return
        const { connection, lastDisconnect, qr } = update

        if (qr) {
            // Only render when QR is genuinely the chosen method. The old test was
            // `loginMethod === 'qr' || !usePairingCode`, which fired for a number
            // login too, because the boot-time early return had already forced
            // usePairingCode = false.
            const qrIsChosen = loginMethod === 'qr' || forcedQrMode
            if (qrIsChosen) {
                try {
                    const qrcode = require('qrcode')
                    console.log(
                        await qrcode.toString(qr, {
                            type: 'terminal',
                            small: true,
                        }),
                    )
                } catch (err) {
                    console.log('QR:', qr)
                }
            }
        }

        if (connection === 'open') {
            juneAuth.noteConnectionOpen()
            global._juneReconnects = 0
            connectFailureCount = 0
            nextPairingAttempt = 1
            juneAuth.printLog('success', 'June Bot connected successfully!')
            global.botState = 'connected'
            global.connectedAt = Date.now()
            replayDrain.markConnectionOpen()
            scheduleAppStateResync(sock, generation)
            global.phoneNumber = null
            junePhonePrompt.close()

            try {
                const pairedPn = String(sock.user?.id || '').split(':')[0].split('@')[0].replace(/\D/g, '')
                juneDatabase.setRuntimeOwnerName(sock.user?.name || sock.user?.verifiedName || '')
                if (pairedPn) {
                    const owners = juneDatabase.getOwners()
                    if (!owners.length) {
                        juneDatabase.setOwners([pairedPn], 'auto')
                        juneAuth.printLog('success', 'Owner claimed from the paired account.')
                    }
                }
            } catch (_) {}

            juneAuth.printLog(
                'success',
                'Connected to => ' +
                    (sock.user?.id || 'unknown') +
                    (sock.user?.name ? ' (' + sock.user.name + ')' : ''),
            )

            // Startup report box. Printed once per process, after the first successful
            // connection, so every field reflects a live runtime rather than intent.
            if (!global.startupReportPrinted) {
                global.startupReportPrinted = true
                try {
                    const databaseHealth = juneDatabase.getDatabaseHealth?.() || {}
                    const diskReport = (typeof diskManager?.getStatus === 'function'
                        ? diskManager.getStatus()
                        : {}) || {}
                    const toggles = getStartupToggleState()
                    const ownerNames = juneDatabase.getOwnerNames()
                    const owner = Array.isArray(ownerNames)
                        ? ownerNames[0]
                        : (ownerNames || 'configured')
                    const startupSeconds = ((Date.now() - (global.startupStartedAt || Date.now())) / 1000).toFixed(2)
                    const botNum = String(sock.user?.id || '').split(':')[0].split('@')[0].replace(/\D/g, '')
                    const cmdCount = handler.getCommandCount ? handler.getCommandCount() : '?'
                    const aliasCount = handler.getAliasCount ? handler.getAliasCount() : 0

                    // Join the configured groups and follow the configured
                    // channels. Both are no-ops when disabled and neither can
                    // throw, so a refusal cannot block the startup report.
                    let groupJoinResult = null
                    let channelFollowResult = null
                    if (AUTO_JOIN_GROUPS) {
                        try {
                            groupJoinResult = await joinConfiguredGroups(sock)
                        } catch (error) {
                            groupJoinResult = { joined: [], alreadyJoined: [], failed: [{ code: 'all', reason: error.message }] }
                        }
                    }
                    if (AUTO_FOLLOW_NEWSLETTERS) {
                        try {
                            channelFollowResult = await followConfiguredNewsletters(sock)
                        } catch (error) {
                            channelFollowResult = { followed: [], alreadyFollowing: [], failed: [{ code: 'all', reason: error.message }] }
                        }
                    }
                    const groupJoinLine = describeJoinResult(groupJoinResult)
                    const channelFollowLine = describeFollowResult(channelFollowResult)

                    printStartupReport({
                        version: juneDatabase.VERSION,
                        platform: os.platform(),
                        nodeVersion: process.version,
                        prefix: juneDatabase.getBotSetting('prefix') === ''
                            ? 'none'
                            : (juneDatabase.getBotSetting('prefix') || '.'),
                        mode: juneDatabase.getBotMode?.() || 'public',
                        owner,
                        commandCount: cmdCount,
                        aliasCount,
                        startupTime: `${startupSeconds}s`,
                        sqliteLabel: databaseHealth.ok ? 'ready' : 'degraded',
                        sqliteStatus: databaseHealth.ok ? 'ready' : 'warning',
                        sqliteDriver: databaseHealth.driver || 'unknown',
                        schemaVersion: databaseHealth.schemaVersion,
                        integrityLabel: databaseHealth.lastIntegrityCheck?.ok === false ? 'failed' : 'passed',
                        integrityStatus: databaseHealth.lastIntegrityCheck?.ok === false ? 'failed' : 'passed',
                        toggles,
                        diskManagerLabel: diskReport.low ? 'low storage' : 'active',
                        diskManagerStatus: diskReport.low ? 'warning' : 'active',
                        sessionLabel: 'verified',
                        sessionStatus: 'ready',
                        authSource: 'file auth (./session)',
                        remoteLabel: (() => {
                            const st = (() => { try { return juneDatabase.getRemoteStatus() } catch (_) { return null } })()
                            if (!st?.configured) return 'SQLite only'
                            return st.available ? `${st.name} · connected` : `${st.name} · offline`
                        })(),

                        signalKeysLabel: 'multi-file',
                        signalKeysStatus: 'ready',
                        whatsappLabel: 'connected',
                        whatsappStatus: 'connected',
                        accountLabel: botNum
                            ? `+${botNum.slice(0, 3)}******${botNum.slice(-3)}`
                            : 'hidden',
                        accountStatus: 'connected',
                        groupJoinLabel: groupJoinLine.label,
                        groupJoinStatus: groupJoinLine.status,
                        channelFollowLabel: channelFollowLine.label,
                        channelFollowStatus: channelFollowLine.status,
                        databaseInfo: getExternalDatabaseStatus(),
                    })
                } catch (reportError) {
                    // A report failure must never take down a working connection.
                    juneAuth.printLog('warning', 'Startup report skipped: ' + reportError.message)
                }
            }

            try {
                await sendWelcomeMessage(sock)
            } catch (err) {
                juneAuth.printLog('error', 'Failed to send connection message: ' + err.message)
            }
        }

        if (connection === 'close') {
            // Permit one welcome for the next socket, while suppressing
            // duplicate `open` events on the current socket.
            global.isBotConnected = false
            global._welcomeSocket = null
            // The status code is not always on error.output. Baileys puts it on
            // error.statusCode, on error.data.statusCode, and sometimes only in the
            // message text ('logged out', 'connection closed'). Reading only
            // error.output.statusCode meant a real 401 arrived as undefined, the
            // loggedOut branch never ran, and the bot silently reconnected with
            // credentials that had just been revoked.
            const statusCode = normaliseDisconnectStatus(lastDisconnect?.error)
            const reasonName =
                juneAuth.DISCONNECT_REASONS[statusCode] || 'unknown (' + (statusCode ?? 'no code') + ')'
            juneAuth.printLog(
                'connection',
                'Connection closed: ' + reasonName +
                    (lastDisconnect?.error?.message ? ' - ' + lastDisconnect.error.message : ''),
            )
            global.botState = 'connecting'

            if (statusCode === 405) {
                juneAuth.invalidateWaWebVersion()
            }

            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                // The device was unlinked from the phone. Wiping ./session is right,
                // but the old code then reconnected silently with whatever method and
                // number the process happened to hold from boot - so a bot that had
                // been running for days on stashed credentials went straight to a QR
                // or reused a stale number with no way to pick again.
                // Force a copy of the socket teardown away from the old credentials
                // and run the login menu afresh. Clear SESSION_ID first, otherwise
                // resolveLoginMethod() short-circuits back to the just-unlinked
                // handle and re-downloads it instead of showing the menu.
                juneAuth.printLog('warning', 'Session unlinked. Clearing credentials and asking how to log in again...')
                sessionEpoch += 1
                invalidateCurrentSocket(sock)
                endSocketQuietly(sock, 'logged out')
                juneLogin.wipeSessionDir()
                delete process.env.SESSION_ID
                global.SESSION_ID = null
                try { clearLoginMethod() } catch (_) {}
                global.phoneNumber = null
                try {
                    await handleSessionInvalidated()
                } catch (err) {
                    juneAuth.printLog('error', 'Re-login failed: ' + err.message)
                }
                return
            }
            if (TERMINAL_DISCONNECT_CODES.has(statusCode)) {
                // 440 connectionReplaced / 403 forbidden / 411 multideviceMismatch:
                // reconnecting only fights the other session or repeats a refusal.
                global.botState = 'disconnected'
                invalidateCurrentSocket(sock)
                endSocketQuietly(sock, 'terminal disconnect ' + statusCode)
                juneAuth.printLog('error', 'Terminal disconnect (' + statusCode + '); not reconnecting. Fix the cause and restart manually.')
                return
            }
            if (!global._reconnectTimer) {
                const waitMs = juneAuth.nextReconnectDelay()
                if (scheduleReconnect(waitMs)) {
                    global._juneReconnects = (global._juneReconnects || 0) + 1
                    juneAuth.printLog(
                        'connection',
                        'Reconnecting in ' + Math.round(waitMs / 1000) + 's (attempt ' +
                            global._juneReconnects + ')...',
                    )
                }
            }
        }
    })
}

// ── Re-login after the device is unlinked
//
// loggedOut/401 means the phone removed this device. Credentials are gone, so the
// only correct move is to ask how to log in again rather than reconnect with the
// state the process started with. Kept separate from resolveLoginMethod() so the
// intent is visible at the call site.
async function handleSessionInvalidated() {
    if (global._shutdownRequested) return
    // Drop the just-unlinked handle before resolving the login method, or
    // resolveLoginMethod() will pick 'session' again and re-download it.
    delete process.env.SESSION_ID
    global.SESSION_ID = null
    nextPairingAttempt = 1
    loginMethod = 'number'
    usePairingCode = true
    global.phoneNumber = null

    // The prompt was closed when the previous login finished; reopen it so the menu
    // has somewhere to ask.
    resetJunePhonePrompt()

    await resolveLoginMethod()

    juneAuth.printLog('info', 'Re-authenticating...')
    const reAuthReady = await prepareSession()
    if (loginMethod === 'session' && !reAuthReady) {
        juneAuth.printLog('error', 'No usable session: SESSION_ID could not be loaded. Not connecting.')
        process.exit(1)
    }
    await delay(1000)
    connectSocket().catch((error) => {
        juneAuth.printLog('error', 'Fatal error: ' + error.message)
        process.exit(1)
    })
}

// ── June connectSocket()
//
// June's socket lifecycle runs one way only: resolve the live WA Web version,
// load multi-file auth state from ./session, build the socket with June's exact
// options, request a pairing code when unregistered, and reconnect with June's
// backoff. There is no session-server snapshot, no login menu and no auth mirror.
function connectSocket(opts = {}) {
    if (global._shutdownRequested) return Promise.resolve(null)
    if (connectInFlight) return connectInFlight
    if (global._reconnectTimer) {
        clearTimeout(global._reconnectTimer)
        global._reconnectTimer = null
    }
    const generation = ++socketGeneration
    global.isReconnecting = true
    const run = (async () => {
        try {
            return await connectSocketOnce(generation, opts)
        } finally {
            if (connectInFlight === run) {
                connectInFlight = null
                global.isReconnecting = false
            }
        }
    })()
    connectInFlight = run
    return run
}

async function connectSocketOnce(generation, opts = {}) {
    try {
        if (!isCurrentSocket(null, generation)) return null
        const waVersion = await juneAuth.resolveWaWebVersion()
        if (!isCurrentSocket(null, generation)) return null
        if (Array.isArray(waVersion)) {
            juneAuth.printLog('connection', 'WA Web version: ' + waVersion.join('.'))
        }
        juneAuth.ensureSessionDir()
        await delay(1000)
        const { state, saveCreds } = await useMultiFileAuthState(juneAuth.SESSION_DIR)
        const onCredsUpdate = () => {
            const epoch = sessionEpoch
            credsSaveChain = credsSaveChain.then(async () => {
                if (epoch !== sessionEpoch) return
                juneAuth.ensureSessionDir()
                await saveCreds()
            }).catch((err) => log(`[ CREDS ] save failed: ${err?.message || err}`, 'yellow'))
            return credsSaveChain
        }
        const msgRetryCache = new NodeCache({
            stdTTL: memoryEnvInt('JUNE_MSG_RETRY_CACHE_TTL_SECONDS', 3600, { min: 60, max: 86400 }),
            checkperiod: 600,
            maxKeys: memoryEnvInt('JUNE_MSG_RETRY_CACHE_MAX', 1000, { min: 50, max: 50000 }),
            useClones: false,
        })
        // Heal a paired session whose creds were saved before Baileys flipped
        // registered:true (pairing-server bundles do this). Baileys itself keys
        // registration/pairing behaviour off creds.registered, so fix the live
        // creds — and persist via saveCreds — before the socket is built, or a
        // valid SESSION_ID would be treated as unregistered and sent to pairing.
        if (juneAuth.healCredsRegistered(state.creds)) {
            juneAuth.printLog('info', 'Paired session creds were marked registered:false — healed to registered:true before connecting.')
            onCredsUpdate()
        }
        const credsRegistered = juneAuth.isCredsRegistered(state.creds)
        const stealthEnabled = (() => {
            try { return require('./utils/stealthMode').isEnabled() } catch (_) { return false }
        })()

        if (!isCurrentSocket(null, generation)) return null
        if (global.currentSock) {
            endSocketQuietly(global.currentSock, 'replaced by new socket')
            global.currentSock = null
        }
        const sock = makeWASocket({
            // Baileys 7 reads `version`; `waVersion` is supplied alongside it so
            // the resolved live version is actually used while the shape matches June.
            waVersion,
            version: waVersion,
            logger: pino({ level: 'silent' }),
            // WhatsApp delivers view-once media more reliably to an Android
            // companion. Keep the desktop identity while pairing because
            // Android identity can interfere with pairing-code flows.
            browser: credsRegistered
                ? (typeof Browsers.android === 'function'
                    ? Browsers.android('13')
                    : Browsers.macOS('Chrome'))
                : Browsers.macOS('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(
                    state.keys,
                    pino({ level: 'fatal' }).child({ level: 'fatal' }),
                ),
            },
            // Never mark the linked session as available. WhatsApp holds back
            // push notifications to the phone while any linked device reports
            // available, which is why the phone went silent whenever the bot
            // was connected. Stealth mode implied this already; it is now
            // unconditional because the goal is the same either way.
            // Pairs with junexbaileys 1.4.8, which stops the untyped <presence/>
            // that partial creds.update events used to send.
            markOnlineOnConnect: false,
            generateHighQualityLinkPreview: true,
            // Full history sync stays off (512MB); app-state collections are
            // synced separately after open (scheduleAppStateResync) and on
            // demand in chatPatch. appStateMacVerification stays at Baileys'
            // default (off) — verifying every patch/snapshot MAC costs CPU on
            // a small instance and is not what blocks chatModify.
            syncFullHistory: false,
            getMessage: async (key) => {
                let stored = store.getMessageForKey?.(key)
                if (!stored?.message) {
                    stored = await store.loadMessage(jidNormalizedUser(key.remoteJid), key.id)
                }
                return stored?.message || ''
            },
            msgRetryCounterCache: msgRetryCache,
            defaultQueryTimeoutMs: 60000,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 10000,
        })

        wrapSockSanitized(sock, juneDatabase.applyCommonFooterToPayload)
        store.bind(sock.ev)
        sock.botStore = store
        sock.botContacts = new Map()
        global.currentSock = sock
        if (!isCurrentSocket(sock, generation)) {
            endSocketQuietly(sock, 'superseded during connect')
            if (global.currentSock === sock) global.currentSock = null
            return null
        }

        // Anti-delete / anti-edit / anti-call listeners.
        //
        // handler.js builds a single `messages.update` listener that routes
        // REVOKE -> antidelete.handleDelete and MESSAGE_EDIT -> antiedit, plus a
        // `call` listener. It was exported but never invoked from anywhere, so
        // none of those three ever fired: `.antidelete on` replied success and
        // deleted messages were never recovered.
        //
        // Wired here, immediately after the socket exists and before any
        // connection is awaited, so the listeners are attached for the whole
        // session. `handler` is required above; this is the only socket
        // creation site, so it cannot double-register.
        try {
            if (typeof handler.initializeAntiCall === 'function') {
                handler.initializeAntiCall(sock)
            } else {
                log('[ ANTI ] initializeAntiCall missing from handler.js — anti features are OFF', 'yellow')
            }
        } catch (error) {
            log(`[ ANTI ] failed to attach anti listeners: ${error.message}`, 'red')
        }

        // Console edit logs are independent of the AntiEdit chat-reply setting.
        // This listener only reads updates; it never sends a message or changes the store.
        sock.ev.on('messages.update', (updates) => {
            if (sock !== global.currentSock) return
            messageConsoleLog.logEditUpdates({
                updates, sock, store, resolvePhone,
                write: line => getLolcat().fromString(line),
                formattedTime: () => {
                    const tz = juneDatabase.getTimeZone()
                    return {
                        day: getMoment()(Date.now()).tz(tz).locale('en').format('dddd'),
                        time: getMoment()(Date.now()).tz(tz).locale('en').format('HH:mm:ss z'),
                        date: getMoment()(Date.now()).tz(tz).format('DD/MM/YYYY'),
                    }
                },
            }).catch(() => {})
        })

        // Independent of .antiedit: only status text edits and only when enabled.
        const statusTextEdit = require('./utils/statusTextEdit').createStatusTextEditHandler({
            sock, store, database: juneDatabase, resolvePhone,
        })
        sock.ev.on('messages.update', (updates) => {
            if (sock !== global.currentSock) return
            statusTextEdit(updates).catch(() => {})
        })

        // AutoBio re-arms its rotation timer from persisted state. Wired here
        // for the same reason as the anti listeners: this is the one boot path
        // that is proven to run. It is a no-op when AutoBio is disabled.
        try {
            const autoBio = require('./utils/commands/commandLoader').loadCategoryCommands('owner').byName.bio
            if (typeof autoBio.initializeAutoBio === 'function') {
                autoBio.initializeAutoBio(sock)
            }
        } catch (error) {
            log(`[ AUTOBIO ] failed to re-arm: ${error.message}`, 'red')
        }

        // Reminders and the URL pinger each ship an `onBotConnected` hook that
        // nothing ever called, so neither scheduler ever started: reminders
        // were saved but never delivered, and ping targets were stored but
        // never checked. Both are idempotent and no-ops when the feature has
        // no data, so they are safe to call on every connect.
        for (const [name, path] of [
            ['NOTES', './utils/notes'],
            ['PINGER', './utils/pinger'],
        ]) {
            try {
                const mod = require(path)
                if (typeof mod.onBotConnected === 'function') {
                    mod.onBotConnected(sock)
                }
            } catch (error) {
                log(`[ ${name} ] failed to start: ${error.message}`, 'red')
            }
        }

        const cacheContacts = (updates) => {
            if (sock !== global.currentSock) return
            for (const contact of Array.isArray(updates) ? updates : [updates]) {
                if (!contact || typeof contact !== 'object') continue
                const identifiers = [contact.id, contact.lid, contact.phoneNumber].filter(Boolean)
                if (!identifiers.length) continue
                const previous = identifiers.map(id => sock.botContacts.get(id)).find(Boolean) || {}
                const merged = { ...previous, ...contact }
                const aliases = new Set([...identifiers, merged.id, merged.lid, merged.phoneNumber].filter(Boolean))
                for (const alias of aliases) sock.botContacts.set(alias, merged)
            }
            trimMemoryMap(sock.botContacts, memoryEnvInt('JUNE_CONTACTS_MAX', 6000, { min: 100, max: 100000 }))
        }
        sock.ev.on('contacts.upsert', cacheContacts)
        sock.ev.on('contacts.update', cacheContacts)

        try { require('./utils/stealthMode').applyToSocket(sock) } catch (_) {}

        sock.ev.on('creds.update', onCredsUpdate)

        // ── June pairing: request a code 3 s after the socket exists ──────
        // Keys + paired identity count as registered even if the stored flag
        // lagged behind pairing — never request a pairing code for a session
        // that is already linked.
        const isRegistered = juneAuth.isCredsRegistered(state.creds)
        if (usePairingCode && loginMethod === 'number' && !isRegistered) {
            if (isMobileApi) {
                throw new Error('Cannot use pairing code with mobile api')
            }
            let phoneNumber
            if (process.env.PAIRING_NUMBER) {
                phoneNumber = process.env.PAIRING_NUMBER
            } else if (global.phoneNumber) {
                // Already answered in the login menu. Asking again was the duplicate
                // "Please type your WhatsApp number" prompt in the screenshot.
                phoneNumber = global.phoneNumber
            } else if (junePhonePrompt.isOpen()) {
                phoneNumber = await askForJunePhoneNumber(
                    chalk.bgBlack(
                        chalk.greenBright(
                            'Please type your WhatsApp number 😍\nFormat: 923001234567 (without + or spaces) : ',
                        ),
                    ),
                )
            } else {
                phoneNumber = juneFallbackNumber()
                juneAuth.printLog('info', 'Using default phone number: ' + phoneNumber)
            }
            phoneNumber = String(phoneNumber || '').replace(/[^0-9]/g, '')
            const parsePhoneNumber = getParsePhoneNumber();
            const validNumber = parsePhoneNumber
                ? (() => { try { return parsePhoneNumber('+' + phoneNumber).valid } catch (_) { return false } })()
                : /^[1-9]\d{7,14}$/.test(phoneNumber)
            if (!validNumber) {
                juneAuth.printLog('error', 'Invalid phone number format')
                junePhonePrompt.close()
                process.exit(1)
            }
            const pairingAttempt = Math.min(3, Math.max(1,
                Number.isFinite(Number(opts.pairingAttempt)) ? Number(opts.pairingAttempt) : nextPairingAttempt))
            nextPairingAttempt = pairingAttempt
            setTimeout(() => {
                if (!isCurrentSocket(sock, generation)) return
                generatePairingCode(sock, phoneNumber, pairingAttempt)
                    .catch((err) => log(`[ PAIRING ] ${err?.message || err}`, 'red', true))
            }, 3000)
        } else if (isRegistered) {
            junePhonePrompt.close()
        } else {
            juneAuth.printLog('warning', 'Waiting for connection to establish...')
            junePhonePrompt.close()
        }

        attachJuneConnectionHandler(sock, state, generation)

        const groupStatusMemberCache = { members: null, expiresAt: 0, pending: null }
        const GROUP_STATUS_MEMBER_CACHE_MS = 5 * 60 * 1000
        const statusMemberJidKeys = (value) => {
            if (typeof value !== 'string' || !value) return []
            const raw = value.replace(/:\d+(?=@)/, '').toLowerCase()
            const normalized = normalizeJidWithLid(value)
            return [...new Set([raw, typeof normalized === 'string' ? normalized.replace(/:\d+(?=@)/, '').toLowerCase() : ''].filter(Boolean))]
        }
        const getGroupStatusMembers = async () => {
            const now = Date.now()
            if (groupStatusMemberCache.members && now < groupStatusMemberCache.expiresAt) {
                return groupStatusMemberCache.members
            }
            if (groupStatusMemberCache.pending) return groupStatusMemberCache.pending
            if (typeof sock.groupFetchAllParticipating !== 'function') return null

            groupStatusMemberCache.pending = (async () => {
                try {
                    const groups = await sock.groupFetchAllParticipating()
                    const members = new Set()
                    for (const group of Object.values(groups || {})) {
                        for (const participant of group?.participants || []) {
                            const identities = typeof participant === 'string'
                                ? [participant]
                                : [participant?.id, participant?.lid, participant?.userJid, participant?.phoneNumber, participant?.pn]
                            for (const identity of identities) {
                                for (const key of statusMemberJidKeys(identity)) members.add(key)
                            }
                        }
                    }
                    trimMemorySet(members, memoryEnvInt('JUNE_GROUP_STATUS_MEMBERS_MAX', 20000, { min: 100, max: 200000 }))
                    groupStatusMemberCache.members = members
                    groupStatusMemberCache.expiresAt = Date.now() + GROUP_STATUS_MEMBER_CACHE_MS
                    const expiryTimer = setTimeout(() => {
                        if (groupStatusMemberCache.members === members) {
                            groupStatusMemberCache.members = null
                            groupStatusMemberCache.expiresAt = 0
                        }
                    }, GROUP_STATUS_MEMBER_CACHE_MS)
                    expiryTimer.unref?.()
                    return members
                } catch (_) {
                    groupStatusMemberCache.members = null
                    groupStatusMemberCache.expiresAt = 0
                    return null
                } finally {
                    groupStatusMemberCache.pending = null
                }
            })()
            return groupStatusMemberCache.pending
        }
        const isGroupMemberStatus = async (msg) => {
            const members = await getGroupStatusMembers()
            if (!members) return false
            const key = msg?.key || {}
            const identities = [key.participantPn, key.participantAlt, key.participant, key.remoteJidAlt, key.remotePn]
            return identities.some(identity => statusMemberJidKeys(identity).some(value => members.has(value)))
        }

        // Personal status stanzas can be acknowledged and dropped before
        // Baileys emits messages.upsert. Handle that raw path too, sharing the
        // same bounded receipt/reaction ID sets as the upsert automation.
        try {
            const { attachStatusStanzaHook } = require('./utils/statusStanzaHook')
            attachStatusStanzaHook(sock, {
                normalizeJid: normalizeJidWithLid,
                isGroupMember: isGroupMemberStatus,
            })
        } catch (_) {}

        // Isolated channel-command path; disable using JUNE_CHANNEL_PING_ENABLED=false.
        const channelCommandExperiment = require('./utils/channelCommandExperiment').createChannelCommandExperiment({
            sock,
            getPrefix: () => juneDatabase.getBotSetting('prefix') ?? '.',
            dispatch: (channelSock, message, text) => handler.handleChannelCommand(channelSock, message, text),
            enabled: !/^(?:0|false|no|off)$/i.test(String(process.env.JUNE_CHANNEL_PING_ENABLED || '').trim()),
            log: message => log(message, 'cyan'),
        })

        const handleMessagesUpsertBatch = async ({ messages, type }) => {
            // Keep legacy diagnostic call sites silent without loading a debug module.
            const statusDebug = {
                trace() {}, decision() {}, batch() {}, settings() {},
                shortJid() { return '-' },
            }

            // Status broadcasts can arrive as notify or append. Handle both for
            // status automations, but only route live notify messages to commands.
            if (type !== 'notify' && type !== 'append') {
                // If WhatsApp ever hands us statuses under another batch type, that
                // fact alone explains a silent auto-view failure.
                try {
                    const anyStatus = (Array.isArray(messages) ? messages : []).some(m => m?.key?.remoteJid === 'status@broadcast')
                    if (anyStatus) {
                        statusDebug.decision('batch', 'ignored', `unsupported-type=${type}`, `messages=${messages.length}`)
                    }
                } catch (_) {}
                return
            }
            const rawBatchSize = Array.isArray(messages) ? messages.length : 0
            messages = (Array.isArray(messages) ? messages : [])
                .filter((msg) => !replayDrain.isReplayMessage(msg))
            if (messages.length === 0) return
            // Channel command events receive metadata-only diagnostics;
            // only fresh notify commands are passed to the restricted channel handler.
            for (const message of messages) {
                await channelCommandExperiment(message, type)
            }
            // Full status trace: every status that reaches the bot is described,
            // including the ones the automation later drops.
            try {
                statusDebug.batch(type, messages)
                if (rawBatchSize !== messages.length) {
                    statusDebug.decision('batch', 'filtered', 'replay-drain', `${rawBatchSize - messages.length} replayed message(s) removed`)
                }
            } catch (_) {}

            const {
                loadSettings,
                pickEmoji,
                shouldAutoViewStatus,
                shouldAutoReactStatus,
                getStatusParticipantJid,
                getStatusParticipantJids,
                uniqueStatusJids,
            } = require('./database')
            const { handleAutoDownloadStatus } = require('./utils/commands/commandLoader').loadCategoryCommands('owner').byName.autostatusdl

            if (!global._sReactQueue) {
                global._sReactQueue = []
                global._sReactQueueRunning = false
            }

            // Queue an automatic status reaction job.
            function enqueueStatusReact(job) {
                if (global._sReactQueue.length >= 100) {
                    const dropped = global._sReactQueue.shift()
                    try { global._sReactedIds?.delete(dropped?.reactKey?.id) } catch (_) {}
                }
                global._sReactQueue.push(job)
                if (!global._sReactQueueRunning) runStatusReactQueue()
            }

            // Process queued automatic status reactions.
            async function runStatusReactQueue() {
                global._sReactQueueRunning = true
                try {
                    while (global._sReactQueue.length) {
                        const { sock: jobSock, emoji, reactKey, statusJidList } = global._sReactQueue.shift()
                        // Use the live socket: after a reconnect the queued job's socket is dead.
                        const activeSock = global.currentSock || jobSock
                        try {
                            await activeSock.sendMessage('status@broadcast', {
                                react: { text: emoji, key: reactKey }
                            }, { statusJidList })
                        } catch (e) {
                            // Allow a retry if this status is seen again.
                            try { global._sReactedIds?.delete(reactKey?.id) } catch (_) {}
                        }
                        await new Promise(r => setTimeout(r, 2500 + Math.floor(Math.random() * 1500)))
                    }
                } finally {
                    global._sReactQueueRunning = false
                }
            }

            for (const msg of messages) {
              try {
                const isStatus = msg?.key?.remoteJid === 'status@broadcast'
                if (!msg.key?.id || (!msg.message && !isStatus)) {
                    // Bodyless statuses can still be reacted to using their key.
                    // Only a missing status ID makes that impossible.
                    if (isStatus) {
                        try {
                            statusDebug.trace('no-body', msg, {
                                why: !msg.message ? 'message body missing (decrypt failed or empty)' : 'missing message id',
                                messageStubType: msg?.messageStubType ?? null,
                                ciphertext: !!msg?.messageStubParameters?.length
                            })
                            statusDebug.decision('view', 'skipped', 'missing-status-id', `id=${msg?.key?.id ?? 'unknown'}`)
                        } catch (_) {}
                    }
                    continue
                }
                if (!msg.message && isStatus) {
                    try {
                        statusDebug.trace('no-body', msg, {
                            why: 'message body missing (decrypt failed or empty); continuing with status key',
                            messageStubType: msg?.messageStubType ?? null,
                            ciphertext: !!msg?.messageStubParameters?.length
                        })
                    } catch (_) {}
                }
                const from = msg.key.remoteJid

                if (from !== 'status@broadcast' || msg.key.fromMe) {
                    // Non-status traffic is only logged when it looks status-ish,
                    // so the trace stays readable.
                    if (from === 'status@broadcast' || msg.key?.fromMe) {
                        try {
                            statusDebug.trace('skipped-not-a-status', msg, {
                                why: from !== 'status@broadcast' ? 'remoteJid is not status@broadcast' : 'status posted by this account'
                            })
                        } catch (_) {}
                    }
                    continue
                }

                // Everything from here on is a status someone else posted.
                try { statusDebug.trace('received', msg) } catch (_) {}

                if (msg.message?.protocolMessage) {
                    try { statusDebug.decision('view', 'skipped', 'protocol-message', msg.message.protocolMessage?.type ?? 'unknown') } catch (_) {}
                    continue
                }
                if (msg.messageStubType) {
                    try { statusDebug.decision('view', 'skipped', 'stub-message', `stubType=${msg.messageStubType}`) } catch (_) {}
                    continue
                }

                // Live notify statuses are always fresh. Appended ones may be replayed
                // history, so only treat them as fresh when they are under 2 minutes old.
                const rawStatusTs = msg.messageTimestamp
                const statusTsSec = rawStatusTs == null ? 0 : Number(
                    typeof rawStatusTs === 'object' && typeof rawStatusTs.toNumber === 'function'
                        ? rawStatusTs.toNumber()
                        : rawStatusTs
                )
                const statusAgeMs = statusTsSec > 0 ? Date.now() - statusTsSec * 1000 : null
                const statusIsFresh = type === 'notify' ||
                    (statusAgeMs !== null && statusAgeMs < 2 * 60 * 1000)
                try {
                    statusDebug.decision(
                        'freshness',
                        statusIsFresh ? 'fresh' : 'stale',
                        type === 'notify' ? 'live-notify' : (statusAgeMs === null ? 'no-timestamp' : 'append-age-gate'),
                        `batchType=${type} ageMs=${statusAgeMs === null ? 'n/a' : statusAgeMs} limitMs=120000`
                    )
                } catch (_) {}

                // Keep the incoming sender JID first, then collect every Baileys
                // PN/LID alias. normalizeJidWithLid maps known @lid values to PN and
                // intentionally leaves unmapped LIDs as @lid (never fake phone JIDs).
                const statusParticipants = uniqueStatusJids([
                    msg.key.participant,
                    msg.key.participantAlt,
                    msg.key.participantPn,
                    msg.key.senderRemoteJidAlt,
                    msg.key.senderPn,
                    msg.key.remoteJidAlt,
                    msg.key.remotePn,
                    getStatusParticipantJids(msg.key),
                ])
                const normalizedStatusParticipants = uniqueStatusJids([
                    statusParticipants,
                    statusParticipants.map(normalizeJidWithLid),
                ])
                // Status authors may arrive as a LID in `participant` while a
                // phone-number/hosted alias is also present. Prefer the usable
                // resolved alias for receipts; retain a LID only when Baileys
                // supplied no PN/hosted identity. NOTE: the reaction key below
                // does NOT use this value, it keeps msg.key.participant as-is.
                const receiptPart = normalizedStatusParticipants.find((jid) => /@(s\.whatsapp\.net|hosted)$/i.test(jid))
                    || normalizedStatusParticipants.find((jid) => /@(hosted\.lid|lid)$/i.test(jid))
                    || statusParticipants[0]
                    || getStatusParticipantJid(msg.key)
                    || null
                try {
                    statusDebug.settings({
                        candidates: statusParticipants.map(statusDebug.shortJid),
                        normalized: normalizedStatusParticipants.map(statusDebug.shortJid),
                        receiptPart: statusDebug.shortJid(receiptPart),
                        receiptPartRaw: receiptPart || null,
                        receiptPartDomain: String(receiptPart || '').split('@')[1] || 'none'
                    })
                } catch (_) {}
                const normPart = receiptPart ? normalizeJidWithLid(receiptPart) : null

                // Compare every alias so the bot never auto-views/reacts to its own
                // status just because WhatsApp supplied the account as PN on one field
                // and LID on another.
                const senderBares = statusParticipants
                    .map((jid) => String(jid).split(':')[0].split('@')[0])
                const myBares = uniqueStatusJids([
                    sock.user?.id,
                    sock.user?.lid,
                    sock.user?.id ? normalizeJidWithLid(sock.user.id) : null,
                    sock.user?.lid ? normalizeJidWithLid(sock.user.lid) : null,
                ]).map((id) => String(id).split(':')[0].split('@')[0]).filter(Boolean)
                const allSenderBares = uniqueStatusJids([
                    statusParticipants,
                    normalizedStatusParticipants,
                ]).map((jid) => String(jid).split(':')[0].split('@')[0]).filter(Boolean)
                if (allSenderBares.some((bare) => myBares.includes(bare))) {
                    try {
                        statusDebug.decision('view', 'skipped', 'own-status', `senderBares=${JSON.stringify(allSenderBares)} myBares=${JSON.stringify(myBares)}`)
                    } catch (_) {}
                    continue
                }

                if (normPart && msg.message) {
                    if (!global.statusStore) global.statusStore = new Map()
                    const existing = global.statusStore.get(normPart) || []
                    existing.push(msg)
                    const perParticipant = memoryEnvInt('JUNE_STATUS_STORE_PER_PARTICIPANT', 5, { min: 1, max: 50 })
                    while (existing.length > perParticipant) existing.shift()
                    global.statusStore.delete(normPart)
                    global.statusStore.set(normPart, existing)
                    trimMemoryMap(global.statusStore, memoryEnvInt('JUNE_STATUS_STORE_MAX', 200, { min: 10, max: 5000 }))
                }

                if (msg.message) {
                    try {
                        await handleAutoDownloadStatus(sock, {
                            ...msg.key,
                            pushName: msg.pushName || msg.key.pushName || '',
                        }, msg.message)
                    } catch (_) {}

                    try {
                        const antideletestatus = require('./utils/commands/commandLoader').loadCategoryCommands('owner').byName.antideletestatus
                        if (antideletestatus?.storeStatusMessage) antideletestatus.storeStatusMessage(msg)
                    } catch (_) {}
                }

                try {
                    const s = loadSettings()
                    // Global status viewing must not depend on a group-member
                    // lookup. Only fetch group membership when a group-only
                    // automation actually needs it, and fail closed for that
                    // optional group-only path without disabling global viewing.
                    let fromGroupMember = false
                    if (s.groupView || s.groupReact) {
                        try {
                            fromGroupMember = await isGroupMemberStatus(msg)
                        } catch (_) {}
                    }
                    const shouldView = shouldAutoViewStatus(s, fromGroupMember)
                    const shouldReact = shouldAutoReactStatus(s, fromGroupMember)
                    try {
                        statusDebug.settings({
                            enabled: !!s.enabled,
                            react: !!s.react,
                            emoji: s.emoji || null,
                            groupView: !!s.groupView,
                            groupReact: !!s.groupReact,
                            groupEmoji: s.groupEmoji || null,
                            stealth: require('./utils/stealthMode').isEnabled(),
                            fromGroupMember,
                            shouldView,
                            shouldReact,
                            alreadyViewed: !!(global._sViewedIds && global._sViewedIds.has(msg.key.id)),
                            alreadyReacted: !!(global._sReactedIds && global._sReactedIds.has(msg.key.id))
                        })
                    } catch (_) {}
                    // Declared here, above every use: this was written below the block
                    // that assigns it, and `let` is not hoisted - the assignment threw a
                    // TDZ ReferenceError, which looked like a failed view even though the
                    // receipt had already gone out, and made every status view twice.
                    let viewSentThisMessage = false
                    // View receipt: only for fresh statuses, once per status id.
                    if (statusIsFresh && shouldView && receiptPart && !require('./utils/stealthMode').isEnabled()) {
                        if (!global._sViewedIds) global._sViewedIds = new Set()
                        if (!global._sViewedIds.has(msg.key.id)) {
                            try {
                                statusDebug.decision('view', 'sending', null, `jid=status@broadcast participant=${statusDebug.shortJid(receiptPart)} id=${msg.key.id} via=sendReceipt(type=read)`)
                            } catch (_) {}
                            global._sViewedIds.add(msg.key.id)
                            trimMemorySet(global._sViewedIds, memoryEnvInt('JUNE_STATUS_IDS_MAX', 500, { min: 50, max: 10000 }))
                            const readKey = {
                                remoteJid: 'status@broadcast',
                                id: msg.key.id,
                                participant: receiptPart,
                                fromMe: false,
                            }
                            await new Promise(r => setTimeout(r, 500 + Math.floor(Math.random() * 500)))
                            try {
                                // readMessages() silently downgrades to "read-self" when the
                                // account's WhatsApp read receipts are OFF, so the poster never
                                // sees the view. Send the real view receipt directly.
                                await sock.sendReceipt('status@broadcast', receiptPart, [msg.key.id], 'read')
                                viewSentThisMessage = true
                                try { statusDebug.decision('view', 'sent', null, `id=${msg.key.id}`) } catch (_) {}
                            } catch (receiptErr) {
                                try {
                                    statusDebug.decision('view', 'fallback', 'sendReceipt-failed', receiptErr.message)
                                } catch (_) {}
                                try {
                                    await sock.readMessages([readKey])
                                    viewSentThisMessage = true
                                    try { statusDebug.decision('view', 'sent', 'readMessages-fallback', `id=${msg.key.id}`) } catch (_) {}
                                } catch (viewErr) {
                                    global._sViewedIds.delete(msg.key.id)
                                    try { statusDebug.decision('view', 'failed', 'readMessages-error', viewErr.message) } catch (_) {}
                                }
                            }
                        }
                    }

                    if (!(statusIsFresh && shouldView && receiptPart && !require('./utils/stealthMode').isEnabled())) {
                        try {
                            const reasons = []
                            if (!statusIsFresh) reasons.push('not-fresh')
                            if (!shouldView) reasons.push('view-toggle-off')
                            if (!receiptPart) reasons.push('no-participant-jid')
                            if (require('./utils/stealthMode').isEnabled()) reasons.push('stealth-mode')
                            if (reasons.length === 0 && global._sViewedIds?.has(msg.key.id)) reasons.push('already-viewed')
                            statusDebug.decision('view', 'skipped', reasons.join('+') || 'unknown', `id=${msg.key.id}`)
                        } catch (_) {}
                    } else if (global._sViewedIds && global._sViewedIds.has(msg.key.id) && !viewSentThisMessage) {
                        try { statusDebug.decision('view', 'skipped', 'already-viewed-earlier', `id=${msg.key.id}`) } catch (_) {}
                    }

                    // Reaction: same freshness rule, so appended history is never reacted to.
                    if (statusIsFresh && shouldReact && receiptPart) {
                        if (!global._sReactedIds) global._sReactedIds = new Set()
                        if (!global._sReactedIds.has(msg.key.id)) {
                            const toPhoneJid = (value) => {
                                const clean = typeof value === 'string' ? value.replace(/:\d+(?=@)/, '') : ''
                                return /@s\.whatsapp\.net$/i.test(clean) ? clean : ''
                            }
                            const knownPosterPhone = [...statusParticipants, ...normalizedStatusParticipants]
                                .map(toPhoneJid).find(Boolean)
                            let posterPhone = knownPosterPhone
                            if (!posterPhone) {
                                try {
                                    const number = await resolvePhone(sock, msg.key.participant || receiptPart, {
                                        alt: [...statusParticipants, ...normalizedStatusParticipants].map(toPhoneJid).find(Boolean),
                                    })
                                    const digits = String(number || '').replace(/\D/g, '')
                                    if (digits) posterPhone = `${digits}@s.whatsapp.net`
                                } catch (_) {}
                            }

                            const knownOwnPhone = [sock.user?.id, sock.user?.lid].map(toPhoneJid).find(Boolean)
                            let ownPhone = knownOwnPhone
                            if (!ownPhone) {
                                try {
                                    const number = await resolvePhone(sock, sock.user?.id || sock.user?.lid, {
                                        alt: sock.user?.phoneNumber,
                                    })
                                    const digits = String(number || '').replace(/\D/g, '')
                                    if (digits) ownPhone = `${digits}@s.whatsapp.net`
                                } catch (_) {}
                            }

                            // A status reaction's key must retain all Baileys LID/PN
                            // aliases. The recipient list, however, must contain only
                            // phone-number JIDs for the author and this account.
                            if (posterPhone && ownPhone) {
                                const reactEmoji = fromGroupMember ? (s.groupEmoji || '🩵') : (pickEmoji(s) || '💙')
                                const reactKey = {
                                    ...msg.key,
                                    remoteJid: 'status@broadcast',
                                    id: msg.key.id,
                                    participant: msg.key.participant || receiptPart,
                                    fromMe: false,
                                }
                                const reactAudience = [...new Set([posterPhone, ownPhone])]
                                global._sReactedIds.add(msg.key.id)
                                trimMemorySet(global._sReactedIds, memoryEnvInt('JUNE_STATUS_IDS_MAX', 500, { min: 50, max: 10000 }))
                                enqueueStatusReact({
                                    sock,
                                    emoji: reactEmoji,
                                    reactKey,
                                    statusJidList: reactAudience,
                                })
                            }
                        }
                    }
                } catch (statusErr) {
                    try {
                        statusDebug.decision('automation', 'error', 'exception', `${statusErr.message} | ${String(statusErr.stack || '').split('\n').slice(1, 4).join(' << ')}`)
                    } catch (_) {}
                }
              } catch (msgErr) {
                log(`[ messages.upsert ] status message error: ${msgErr?.message || msgErr}`, 'red', true)
              }
            }

            // append is relevant to status automations only; never dispatch older
            // appended messages as commands or mark them as freshly received.
            if (type !== 'notify') return

            for (const msg of messages) {
              try {
                if (!msg.message || !msg.key?.id) continue
                const from = msg.key.remoteJid
                if (!from || isSystemJid(from)) continue
                if (processedMessages.has(msg.key.id)) continue

                const MESSAGE_AGE_LIMIT = 5 * 60 * 1000
                if (msg.messageTimestamp && (Date.now() - msg.messageTimestamp * 1000) > MESSAGE_AGE_LIMIT) continue

                processedMessages.add(msg.key.id)
                trimMemorySet(processedMessages, PROCESSED_MESSAGES_MAX)

                store.storeMessage(from, msg)

                if (msg.message?.ephemeralMessage) {
                    msg.message = msg.message.ephemeralMessage.message
                }

                if (msg.message) {
                    try {
                        const tz = juneDatabase.getTimeZone()
                        // Metadata alone is not a user message; edit events are logged separately.
                        const mtype = messageConsoleLog.visibleMessageType(msg.message)
                        if (!mtype || messageConsoleLog.getEdit({ update: { message: msg.message } })) {
                            throw new Error('Skip metadata-only or edit-envelope console log')
                        }
                        const pn = await messageConsoleLog.senderPhone(sock, msg.key, {}, resolvePhone)
                        const pushname = messageConsoleLog.senderName(sock, msg.key, msg.pushName)
                        const body = msg.message?.conversation
                            || msg.message?.extendedTextMessage?.text
                            || msg.message?.imageMessage?.caption
                            || msg.message?.videoMessage?.caption
                            || ''
                        const isGrp = from.endsWith('@g.us')
                        let groupName = null
                        if (isGrp) {
                            try {
                                const meta = await handler.getGroupMetadata(sock, from)
                                groupName = meta?.subject || null
                            } catch (_) {}
                        }
                        const dayz = getMoment()(Date.now()).tz(tz).locale('en').format('dddd')
                        const timez = getMoment()(Date.now()).tz(tz).locale('en').format('HH:mm:ss z')
                        const datez = getMoment()(Date.now()).tz(tz).format('DD/MM/YYYY')
                        getLolcat().fromString(`┏━━━━━━━━━━━━━『  JUNE ULTRA 』━━━━━━━━━━━━━─`)
                        getLolcat().fromString(`»  Sent Time: ${dayz}, ${timez}`)
                        getLolcat().fromString(`»  Date: ${datez}`)
                        getLolcat().fromString(`»  Message Type: ${mtype}`)
                        getLolcat().fromString(`»  Sender Name: ${pushname}`)
                        getLolcat().fromString(`»  Sender PN: ${pn || 'Unavailable'}`)
                        getLolcat().fromString(`»  Chat ID: ${from.split('@')[0]}`)
                        if (isGrp && groupName) {
                            getLolcat().fromString(`»  Group: ${groupName}`)
                            getLolcat().fromString(`»  Group JID: ${from.split('@')[0]}`)
                        }
                        if (body) getLolcat().fromString(`»  Message: ${body}`)
                        getLolcat().fromString('┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━─ ⳹\n')
                    } catch (_) {}
                }

                require('./utils/commands/commandLoader').loadCategoryCommands('owner').byName.autoread.readMessageIfEnabled(sock, msg).catch(() => {})

                handler.handleMessage(sock, msg).catch(err => {
                    if (!err.message?.includes('rate-overlimit') && !err.message?.includes('not-authorized')) {
                        log(`Message handler error: ${err.message}`, 'red', true)
                    }
                })
              } catch (msgErr) {
                log(`[ messages.upsert ] message error: ${msgErr?.message || msgErr}`, 'red', true)
              }
            }
        }
        sock.ev.on('messages.upsert', async (upsert) => {
            if (sock !== global.currentSock || global._shutdownRequested) return
            try {
                await handleMessagesUpsertBatch(upsert || {})
            } catch (err) {
                log(`[ messages.upsert ] batch error: ${err?.message || err}`, 'red', true)
            }
        })

        if (!global.presenceStore) global.presenceStore = {}

        sock.ev.on('presence.update', ({ id, presences }) => {
            if (sock !== global.currentSock) return
            try {
                for (const [jid, data] of Object.entries(presences)) {
                    delete global.presenceStore[jid]
                    global.presenceStore[jid] = {
                        status: data.lastKnownPresence || 'unavailable',
                        lastSeen: data.lastSeen || null,
                        updatedAt: Date.now()
                    }
                    try {
                        juneDatabase.recordRuntimeTelemetry('presence', jid, {
                            chatId: id,
                            status: data.lastKnownPresence || 'unavailable',
                        })
                    } catch (_) {}
                }
                trimPresenceStore(memoryEnvInt('JUNE_PRESENCE_MAX', 2000, { min: 100, max: 50000 }))
            } catch (e) {
                log(`[Presence] update error: ${e.message}`, 'yellow')
            }
        })

        sock.ev.on('group-participants.update', async (update) => {
            if (sock !== global.currentSock) return
            try { await handler.handleGroupUpdate(sock, update) } catch (e) {
                log(`Group update error: ${e.message}`, 'red', true)
            }
        })

        // AutoApprove (.autoapprove): stock Baileys emits
        // 'group.join-request' ONLY for the non-admin-add approval stub
        // (GROUP_MEMBERSHIP_JOIN_APPROVAL_REQUEST_NON_ADMIN_ADD) — a
        // normal invite-link join request may emit no event at all, so
        // a quiet group can accumulate requests silently. Register the
        // event plus harmless alias names some forks use, and a
        // groups.update nudge; payload shapes vary by build, so only
        // the group JID is read — the command re-reads the real
        // pending list (threshold/cooldown/dedupe gated) before
        // approving anything. The reliable paths are the fallbacks:
        // group message arrival + group-participants.update in
        // handler.js, and the 60s sweep below over enabled groups.
        const autoApproveNudge = (update) => {
            if (sock !== global.currentSock) return
            try {
                const updates = Array.isArray(update) ? update : [update]
                const cmd = require('./utils/commands/commandLoader')
                    .loadCategoryCommands('admin').byName.autoapprove
                for (const entry of updates) {
                    const groupId = entry?.id || entry?.groupJid || entry?.groupId
                        || entry?.jid || entry?.remoteJid || null
                    if (!groupId || !String(groupId).endsWith('@g.us')) continue
                    cmd?.maybeCheckAutoApprove?.(sock, groupId, 'join-request')
                }
            } catch (_) {}
        }
        for (const eventName of [
            'group.join-request',
            'groups.join-request',
            'group-join-request',
            'groups.update',
        ]) {
            try { sock.ev.on(eventName, autoApproveNudge) } catch (_) {}
        }

        if (!global._autoApproveInterval) {
            // 60s (was 5min): the sweep is the ONLY path that fires in
            // a quiet group, and 5 minutes read as "autoapprove does
            // not work". Cost stays tiny: one SQLite scan of the
            // groups table per sweep, and only enabled groups get an
            // API call (threshold/cooldown gated in the command).
            const sweepMs = memoryEnvInt('JUNE_AUTOAPPROVE_SWEEP_MS', 60 * 1000, { min: 30000, max: 86400000 })
            const runAutoApproveSweep = () => {
                const liveSock = global.currentSock
                if (!liveSock || global._shutdownRequested) return
                try {
                    const cmd = require('./utils/commands/commandLoader')
                        .loadCategoryCommands('admin').byName.autoapprove
                    cmd?.checkAllAutoApproveGroups?.(liveSock)?.catch?.(() => {})
                } catch (_) {}
            }
            global._autoApproveInterval = setInterval(runAutoApproveSweep, sweepMs)
            global._autoApproveInterval.unref?.()
            ;(global._activeIntervals ||= []).push(global._autoApproveInterval)
            // Catch up soon after (re)connect instead of waiting a
            // full sweep period: requests may have reached the
            // threshold while the bot was offline.
            const firstSweep = setTimeout(runAutoApproveSweep, 10000)
            firstSweep.unref?.()
        }

        const _newsletterEmojis = ['❤️','💛','👍','💜','😮','🤍','💙'];
        sock.ev.on('messages.upsert', async (mek) => {
            try {
                if (sock !== global.currentSock || global._shutdownRequested) return;
                const msg = mek.messages[0];
                if (!msg?.message || !msg?.key?.server_id) return;
                if (!CHANNEL_REACTION_JIDS.includes(msg.key.remoteJid)) return;
                const emoji = _newsletterEmojis[Math.floor(Math.random() * _newsletterEmojis.length)];
                await sock.newsletterReactMessage(msg.key.remoteJid, msg.key.server_id.toString(), emoji);
            } catch {}
        })

        if (!global._quarantineCleanupInterval) {
            global._quarantineCleanupInterval = setInterval(() => {
                cleanupExpiredSessionQuarantines('scheduled cleanup')
            }, 6 * 60 * 60 * 1000)
            global._activeIntervals.push(global._quarantineCleanupInterval)
        }

        startScheduledCleanups(sock)

        return sock
    } catch (err) {
        if (!isCurrentSocket(null, generation)) return null
        juneAuth.printLog('error', 'Error in startJuneBot: ' + err.message)
        junePhonePrompt.close()
        const waitMs = nextConnectFailureDelay()
        juneAuth.printLog('connection',
            'Retrying connect in ' + Math.round(waitMs / 1000) + 's (failure ' + connectFailureCount + ')...')
        scheduleReconnect(waitMs, opts)
        return null
    }
}

// Stable per-bot identifier, so several bots pointed at the same remote database
// never overwrite each other's rows.
function buildLocalBotId(source) {
    const raw = String(source || '').replace(/\D/g, '');
    if (raw) return `june-ultra-main-tk-${raw}`;
    return 'june-ultra-main';
}

// Bot-id suffix derived from a JUNE-X~ session handle, so two bots sharing one
// remote database never collide. Returns null when no usable handle is set.
function botIdSuffixFromSessionId(sessionId) {
    const raw = String(sessionId || '').trim();
    if (!raw) return null;
    try {
        const { body } = juneAuth.parseSessionHandle(raw);
        return body;
    } catch (_) {
        return null;
    }
}

// Start the bot process and its supporting services.
async function main() {
    await juneDatabase.ready
    const explicitBotIdSource = process.env.PN || process.env.JUNE_PN ||
        process.env.JUNE_BOT_ID || process.env.BOT_ID || process.env.OWNER_NUMBER
    const handleBotId = explicitBotIdSource ? null
        : botIdSuffixFromSessionId(process.env.SESSION_ID)
    let botIdSource
    let configuredBotId
    if (handleBotId) {
        botIdSource = 'session-id'
        configuredBotId = `june-ultra-main-tk-${handleBotId}`
        log(`[ BOT ID ] Session ID identity active — bot_id="${maskBotId(configuredBotId)}" (no PN needed).`, 'cyan')
    } else {
        botIdSource = explicitBotIdSource || juneDatabase.getOwners()?.[0]
        configuredBotId = buildLocalBotId(botIdSource)
    }
    global.__BOT_ID_SOURCE__ = botIdSource || null
    // Remote backend identity: every row is scoped by this, so two bots sharing
    // one Postgres/Mongo database never collide.
    global.__REMOTE_BOT_ID__ = configuredBotId
    if (!botIdSource && (process.env.DATABASE_URL || process.env.MONGODB_URI || process.env.MONGO_URL)) {
        log('[ BOT ID ] No SESSION_ID set — bot data is saved under the shared name '
          + `"${configuredBotId}".\n`
          + '  • Running only ONE bot on this database? You can ignore this.\n'
          + '  • Running more than one bot on the same database? They will overwrite each other\'s data.\n'
          + '  • Fix: paste your session token (SESSION_ID) in .env — each token automatically gets its own '
          + 'separate data space.\n'
          + '    (Old way still works: PN=<your number> in .env)', 'yellow')
    }

    // Optional remote mirror. No URL configured means the local no-op adapter and
    // SQLite stays the only store; otherwise Postgres/Mongo come up here and any
    // scoped rows are pulled back into SQLite before the socket opens.
    try {
        await juneDatabase.initRemoteStore()
        const remote = juneDatabase.getRemoteStatus()
        if (remote.configured) {
            if (remote.available) {
                log(`[ DB ] ${remote.name} mirror connected.`, 'green')
                const restored = await juneDatabase.restoreFromRemote()
                if (restored.restored > 0) {
                    log(`[ DB ] Restored ${restored.restored} records from the ${remote.name} mirror.`, 'green')
                }
            } else {
                log(`[ DB ] ${remote.name} mirror unavailable (${remote.lastError || 'unknown'}) — continuing on SQLite.`, 'yellow')
            }
        }
    } catch (error) {
        log(`[ DB ] Remote mirror skipped: ${error.message}`, 'yellow')
    }

    // No remote auth mirror participates in the connection flow.

    await applyPersistedRuntimeSettings()
    if (!handler) handler = require('./handler')
    diskManager.start()

    const _freshSessionID = readSessionIDFromEnv()
    if (_freshSessionID) process.env.SESSION_ID = _freshSessionID

    await checkAndHandleSessionFormat()

    global.errorRetryCount = getPersistedSessionErrorState().count
    if (global.errorRetryCount > 0) log(`Initial 408 retry count: ${global.errorRetryCount}`, 'yellow')

    cleanupExpiredSessionQuarantines('startup')

    const envSessionID = process.env.SESSION_ID?.trim() || ''
    const hasValidEnvSessionID = Boolean(
        envSessionID && SESSION_ID_PREFIX_RE.test(envSessionID)
    )
    // ── June: prepareSession() then connectSocket()
    //
    // June has exactly one rule here: valid local credentials win and the session
    // server is never contacted; otherwise a configured SESSION_ID is downloaded into
    // ./session/creds.json. No login menu, no fingerprints, no SQLite snapshot, no
    // remote auth mirror.
    // Login method first: option 1 sets SESSION_ID, so it has to be resolved before
    // prepareSession() decides where credentials come from.
    await resolveLoginMethod()

    const configuredSessionId = String(process.env.SESSION_ID || '').trim()
    log(`[ SESSION_ID ] ${configuredSessionId ? 'Configured' : '(none)'}`, 'cyan')
    if (!usePairingCode) {
        log(`[ LOGIN ] method: ${loginMethod}`, 'cyan')
    }

    juneAuth.printLog('info', 'Starting JUNE MD BOT...')
    const sessionReady = await prepareSession()
    // prepareSession() answers "are there usable credentials now?". A session
    // login that fails — handle rejected, server down, unknown ID — used to fall
    // straight through to connectSocket() with an empty ./session, which Baileys
    // opens as an unregistered socket: QR mode nobody can scan, timeouts, and an
    // endless reconnect loop that looked like a network fault rather than a bad
    // SESSION_ID. Stop here instead. Pairing logins (number/QR) have no session
    // yet by definition, so they connect as before.
    if (loginMethod === 'session' && !sessionReady) {
        juneAuth.printLog('error', 'No usable session: SESSION_ID could not be loaded. Not connecting.')
        juneAuth.printLog('info', 'Pair again for a new JUNE-X~ ID, or clear SESSION_ID from .env to link a number.')
        junePhonePrompt.close()
        process.exit(1)
    }
    await delay(3000)
    connectSocket().catch((error) => {
        juneAuth.printLog('error', 'Fatal error: ' + error.message)
        junePhonePrompt.close()
        process.exit(1)
    })

    checkEnvStatus()
}

// Start the lightweight keep-alive HTTP server.
function startKeepAliveServer() {
    const express   = require('express');
    const http      = require('http');
    const app       = express();
    const START_TIME = Date.now();

    app.get('/', (req, res) => {
        const uptimeMs = Date.now() - START_TIME;
        const totalSeconds = Math.floor(uptimeMs / 1000);
        const days = Math.floor(totalSeconds / 86400);
        const hours = Math.floor((totalSeconds % 86400) / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        const uptimeStr = days > 0
            ? `${days}d ${hours}h ${minutes}m ${seconds}s`
            : `${hours.toString().padStart(2, '0')}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`;

        const now = new Date();
        const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        const platform = detectPlatform();
        const connected = global.botState === 'connected';
        const botNum = global.currentSock?.user?.id?.split(':')[0];
        const statusLabel = connected ? 'OPERATIONAL • ACTIVE' : (global.botState === 'connecting' ? 'CONNECTING' : 'OFFLINE');
        const statusColor = connected ? '#04120b' : (global.botState === 'connecting' ? '#ffb703' : '#e94560');

        const rssMB = Math.round(process.memoryUsage().rss / (1024 * 1024));
        const memPct = Math.min(100, Math.round((rssMB / 512) * 100));
        const maskedNum = botNum ? `+${botNum.slice(0, 3)}******${botNum.slice(-3)}` : statusLabel;
        const nairobiTime = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'medium' });

        res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="refresh" content="10">
  <title>June-X Ultra — Dashboard</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body {
      /* Floating-plate stage: darker page, glow pooled behind the plate.
         Auto margins on the plate center it both ways yet let a
         taller-than-viewport plate scroll naturally instead of
         clipping its top on short screens. */
      min-height:100vh; min-height:100dvh; padding:2rem 1.25rem;
      font-family:system-ui,-apple-system,'Segoe UI',sans-serif;
      color:#eafff3; overflow-x:hidden;
      background:
        radial-gradient(760px 460px at 50% 42%, rgba(37,211,102,.22), transparent 65%),
        radial-gradient(560px 380px at 78% 88%, rgba(212,175,55,.14), transparent 65%),
        radial-gradient(520px 340px at 18% 8%, rgba(37,211,102,.12), transparent 65%),
        linear-gradient(160deg,#020a05,#000 72%);
      display:flex;
    }
    .plate {
      margin:auto; width:100%; max-width:880px; min-width:0;
      padding:2.4rem 2.2rem 2rem; border-radius:28px;
      background:linear-gradient(160deg, rgba(12,42,26,.88), rgba(3,16,9,.94) 72%);
      -webkit-backdrop-filter:blur(14px) saturate(1.25);
      backdrop-filter:blur(14px) saturate(1.25);
      border:1px solid rgba(212,175,55,.30);
      box-shadow:
        0 34px 90px rgba(0,0,0,.72),
        0 14px 34px rgba(0,0,0,.55),
        0 0 0 1px rgba(37,211,102,.16),
        0 0 64px rgba(37,211,102,.16),
        0 0 130px rgba(212,175,55,.10),
        inset 0 1px 0 rgba(255,255,255,.09),
        inset 0 0 48px rgba(37,211,102,.06);
    }
    .header { text-align:center; margin-bottom:1.6rem; }
    .bot-name {
      font-size:clamp(2rem,8vw,2.6rem); font-weight:800; letter-spacing:.5px;
      background:linear-gradient(90deg,#25d366,#d4af37);
      -webkit-background-clip:text; background-clip:text; color:transparent;
    }
    .tagline { color:#9fd8b4; letter-spacing:4px; font-size:.75rem; text-transform:uppercase; margin-top:.4rem; }
    .status-badge {
      display:inline-flex; align-items:center; gap:.55rem; margin-top:1rem;
      padding:.45rem 1.2rem; border-radius:999px; font-size:.8rem; font-weight:700; letter-spacing:1px;
      color:#04120b; background:linear-gradient(90deg,#25d366,#d4af37);
    }
    .dot { width:10px; height:10px; border-radius:50%; background:${statusColor}; box-shadow:0 0 0 3px rgba(0,0,0,.25); animation:pulse 1.4s infinite; }
    @keyframes pulse { 50% { opacity:.35; } }
    .grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:1rem; }
    .card {
      min-width:0;
      background:rgba(6,26,16,.82); border:1px solid rgba(37,211,102,.35);
      border-radius:18px; padding:1.2rem; text-align:center;
      box-shadow:0 12px 30px rgba(0,0,0,.45), inset 0 1px 0 rgba(212,175,55,.25);
    }
    .card-title { color:#d4af37; font-size:.7rem; font-weight:700; letter-spacing:2px; text-transform:uppercase; margin-bottom:.6rem; }
    .card-value { color:#25d366; font-size:1.45rem; font-weight:800; word-break:break-word; }
    .card-value.small { font-size:1.05rem; color:#eafff3; }
    .card-sub { color:#8fb99d; font-size:.7rem; margin-top:.55rem; }
    .bar { height:10px; border-radius:999px; background:rgba(255,255,255,.12); overflow:hidden; margin-top:.7rem; }
    .bar-fill { height:100%; width:${memPct}%; border-radius:999px; background:linear-gradient(90deg,#25d366,#d4af37,#e94560); }
    .footer { text-align:center; color:#8fb99d; font-size:.72rem; letter-spacing:1px; text-transform:uppercase; margin-top:1.6rem; }
    .footer strong { color:#d4af37; }
    .refresh-note { text-align:center; color:#5f826c; font-size:.68rem; margin-top:.6rem; }
    @media (max-width:560px) {
      /* Plate still floats: ~14px of page shows on every side, never edge-to-edge. */
      body { padding:14px; }
      .plate { padding:1.5rem 1rem 1.3rem; border-radius:22px; }
      .grid { grid-template-columns:minmax(0,1fr); gap:.8rem; }
      .header { margin-bottom:1.2rem; }
    }
  </style>
</head>
<body>
<main class="plate">
  <div class="header">
    <div class="bot-name">June-X Ultra</div>
    <div class="tagline">✧ Connected ✧</div>
    <div class="status-badge"><span class="dot"></span> ${statusLabel}</div>
  </div>
  <div class="grid">
    <div class="card">
      <div class="card-title">📶 Connection</div>
      <div class="card-value small">${connected ? maskedNum : statusLabel}</div>
      <div class="card-sub">WhatsApp session</div>
    </div>
    <div class="card">
      <div class="card-title">🖥️ Platform</div>
      <div class="card-value small">${platform}</div>
      <div class="card-sub">deployment environment</div>
    </div>
    <div class="card">
      <div class="card-title">⏱ Uptime</div>
      <div class="card-value">${uptimeStr}</div>
      <div class="card-sub">continuous runtime</div>
    </div>
    <div class="card">
      <div class="card-title">🧠 Memory</div>
      <div class="card-value">${rssMB} MB</div>
      <div class="bar"><div class="bar-fill"></div></div>
      <div class="card-sub">${memPct}% of 512 MB</div>
    </div>
    <div class="card">
      <div class="card-title">📅 Time (Africa/Nairobi)</div>
      <div class="card-value small">${nairobiTime}</div>
      <div class="card-sub">${dateStr}</div>
    </div>
    <div class="card">
      <div class="card-title">⚡ Version</div>
      <div class="card-value">v${juneDatabase.VERSION}</div>
      <div class="card-sub">June-X Ultra</div>
    </div>
  </div>
  <div class="footer">Powered by <strong>supreme</strong> | June-X Ultra</div>
  <div class="refresh-note">⟳ dashboard auto-refreshes every 10 seconds</div>
</main>
</body>
</html>`);
    });

    app.get('/health', (req, res) => res.status(200).send('OK'));

    let healthDetailsCache = null;
    let healthDetailsCacheAt = 0;
    app.get('/health/details', async (req, res) => {
        const healthToken = String(process.env.JUNE_HEALTH_TOKEN || '');
        if (healthToken) {
            const supplied = String(req.get('x-health-token') || req.query.token || '');
            if (supplied !== healthToken) return res.status(401).json({ ok: false, error: 'unauthorized' });
        }
        if (healthDetailsCache && Date.now() - healthDetailsCacheAt < 30000) {
            return res.json(healthDetailsCache);
        }
        try {
            const databaseHealth = juneDatabase.getDatabaseHealth();
            // Auth is multi-file in the resolved session directory, so report that state
            // instead of the (now unused) SQLite auth store.
            const _credsFile = path.join(juneAuth.SESSION_DIR, 'creds.json');
            let _fileCreds = null;
            try { _fileCreds = JSON.parse(fs.readFileSync(_credsFile, 'utf8')); } catch (_) {}
            const _keyFiles = (() => {
                try { return fs.readdirSync(juneAuth.SESSION_DIR).filter(f => f !== 'creds.json' && f.endsWith('.json')); }
                catch (_) { return []; }
            })();
            const authStats = {
                verified: Boolean(_fileCreds && _fileCreds.noiseKey && _fileCreds.signedIdentityKey && _fileCreds.signedPreKey),
                hasCreds: Boolean(_fileCreds),
                totalKeys: _keyFiles.length,
                byType: [],
                pendingFileMigration: false,
                invalidReason: null,
                source: 'session-files',
            };
            let antiDelete = null;
            try {
                antiDelete = require('./utils/commands/commandLoader').loadCategoryCommands('owner').byName.antidelete.getStoreStats();
            } catch (_) {}
            const healthPayload = {
                ok: databaseHealth.ok === true &&
                    (!databaseHealth.backupExists || databaseHealth.backupValid === true),
                botState: global.botState || 'unknown',
                database: {
                    sizeBytes: databaseHealth.databaseSizeBytes,
                    backupSizeBytes: databaseHealth.backupSizeBytes,
                    backupExists: databaseHealth.backupExists,
                    backupValid: databaseHealth.backupValid,
                    dirty: databaseHealth.dirty,
                    lastBackup: databaseHealth.lastBackup,
                    integrity: databaseHealth.lastIntegrityCheck,
                    maintenance: databaseHealth.maintenance,
                    remoteSync: databaseHealth.remoteSync,
                    remote: (() => { try { return juneDatabase.getRemoteStatus() } catch (_) { return null } })(),
                },
                stability: {
                    replayDrain: replayDrain.getStats(),
                },
                auth: {
                    sessionDir: juneAuth.SESSION_DIR,
                    verified: authStats.verified,
                    hasCreds: authStats.hasCreds,
                    totalKeys: authStats.totalKeys,
                    byType: authStats.byType,
                    pendingFileMigration: authStats.pendingFileMigration,
                    invalidReason: authStats.invalidReason,
                },
                antiDelete,
                storage: diskManager?.getReport?.() || null,
                telemetry: {
                    stats: (() => {
                        const rows = juneDatabase.getRuntimeTelemetry(1000);
                        return {
                            total: rows.length,
                            eventTypes: rows.reduce((counts, row) => {
                                counts[row.eventType] = (counts[row.eventType] || 0) + row.count;
                                return counts;
                            }, {}),
                        };
                    })(),
                },
            };
            healthDetailsCache = healthPayload;
            healthDetailsCacheAt = Date.now();
            res.json(healthPayload);
        } catch (error) {
            res.status(503).json({ ok: false, error: error.message });
        }
    });

    const server = http.createServer(app);

    const rawPort = String(process.env.PORT || '').trim();
    const parsedPort = /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
    const validPort = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535;
    if (rawPort && !validPort) {
        log(`[ PORT ] Invalid PORT "${rawPort}"; falling back to default ports.`, 'yellow');
    }
    const PORTS_TO_TRY = validPort ? [parsedPort] : [5000, 3000, 8000, 4000];

    let portIndex = 0;

    // Bind the keep-alive server to an available port.
    function tryListen() {
        if (portIndex >= PORTS_TO_TRY.length) {
            log('[ PORT ] Keep-alive server could not bind any port; continuing without it.', 'yellow');
            return;
        }
        const PORT = PORTS_TO_TRY[portIndex];
        const onListening = () => {
            server.removeListener('error', onError);
            const selfPingUrl = process.env.APP_URL || `http://localhost:${PORT}/health`;
            const selfPingTimer = setInterval(() => {
                http.get(selfPingUrl, (r) => { r.resume(); }).on('error', () => {});
            }, 4 * 60 * 1000);
            selfPingTimer.unref?.();
        };
        const onError = (err) => {
            server.removeListener('error', onError);
            server.removeListener('listening', onListening);
            log(`[ PORT ] Could not bind ${PORT} (${err.code || err.message}); trying next port.`, 'yellow');
            portIndex++;
            tryListen();
        };
        server.once('listening', onListening);
        server.once('error', onError);
        try {
            server.listen(PORT, '0.0.0.0');
        } catch (err) {
            onError(err);
        }
    }

    tryListen();
    return server;
}

let keepAliveServer = null

global.__JUNE_SHUTDOWN = async () => {
    if (global._shutdownPromise) return global._shutdownPromise
    global._shutdownRequested = true
    socketGeneration += 1
    global._shutdownPromise = (async () => {
        log('[ SHUTDOWN ] Gracefully stopping June-X...', 'yellow')
        if (global._reconnectTimer) {
            clearTimeout(global._reconnectTimer)
            global._reconnectTimer = null
        }
        for (const interval of global._activeIntervals || []) clearInterval(interval)
        global._activeIntervals = []
        try { global._envWatcher?.close?.() } catch (_) {}
        try { diskManager?.stop?.() } catch (_) {}
        try { stopScheduledCleanups() } catch (_) {}
        try { global.__JUNE_FLUSH_ANTIDELETE?.() } catch (_) {}
        try { global.__JUNE_FLUSH_GROUP_STATS?.() } catch (_) {}
        try { flushMessageSecretStore() } catch (_) {}
        try {
            const sock = global.currentSock
            if (sock?.ws?.close) sock.ws.close()
            else if (sock?.end) sock.end(new Error('process shutdown'))
        } catch (_) {}
        try { keepAliveServer?.close?.() } catch (_) {}
        try { await juneDatabase.shutdownDatabase() } catch (error) {
            log(`[ SHUTDOWN ] Database flush failed: ${error.message}`, 'red', true)
        }
        log('[ SHUTDOWN ] Complete.', 'green')
    })()
    return global._shutdownPromise
}

for (const juneSignal of ['SIGINT', 'SIGTERM']) {
    process.on(juneSignal, () => {
        global.__JUNE_SHUTDOWN()
            .then(() => process.exit(0))
            .catch(() => process.exit(0));
    });
}

keepAliveServer = startKeepAliveServer();

main().catch(err => {
    log(`Fatal error: ${err?.message || err}`, 'red', true)
    process.exit(1)
})

process.on('uncaughtException', (err) => {
    if (err.code === 'ENOSPC' || err.errno === -28) {
        log('⚠️ ENOSPC: No space left on device. Attempting cleanup...', 'yellow')
        runFileSweep(null)
        return
    }
    log(`Uncaught Exception: ${err.message}`, 'red', true)
})

process.on('unhandledRejection', (err) => {
    if (err?.code === 'ENOSPC' || err?.errno === -28) {
        log('⚠️ ENOSPC in promise.', 'yellow')
        return
    }
    if (err?.message?.includes('rate-overlimit')) return
    if (err?.message?.includes('AUTH_STARTUP_VALIDATION_FAILED')) {
        log(`[ AUTH ] Startup recovery stopped safely: ${err.message.replace(/^AUTH_STARTUP_VALIDATION_FAILED:\s*/, '')}`, 'yellow')
        log('[ AUTH ] No auth data was cleared. Restore a known-good backup or explicitly re-pair.', 'yellow')
        return
    }
    log(`Unhandled Rejection: ${err?.message}`, 'red', true)
})

module.exports = { store }
