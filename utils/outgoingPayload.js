'use strict';

/**
 * Outgoing payload preparation for sock.sendMessage.
 *
 * Replies are delivered exactly as the commands produce them: boxes,
 * emojis and footers are NOT rewritten or simplified. On top of that
 * exact delivery, the bot's selected font (`.setfont`, the `fontStyle`
 * bot setting) is applied here, centrally, so EVERY command reply is
 * fonted — not just the menu and the few commands that called
 * applyFont at the source. With `fontStyle: 'normal'` replies are
 * byte-identical to what the command produced.
 *
 * Fonted display fields: text, caption, footer, title, subtitle,
 * buttonText, button display text (row `text`/`buttonText`/
 * `displayText`, template-button `displayText`, and `display_text` /
 * `title` inside a parseable `buttonParamsJson`), and list/interactive
 * section titles plus row titles/descriptions/headers.
 *
 * Never fonted: button IDs / row IDs, URLs, copy text (`copy`,
 * `copy_code`), call numbers, mentions/JIDs, media bytes and file
 * names, and payment-request payload fields. Inside text/caption,
 * applyFont itself preserves URLs, @mentions, JIDs/emails and code.
 *
 * Exemptions (no font conversion at all):
 * - `__keepFancy` payloads — the exact CONNECTED card, the menu (font
 *   already applied at the source), and font/fancy previews
 *   (.setfont list + confirmation, .fancy output), which must stay
 *   readable as previews. The flag is stripped here so it never
 *   reaches WhatsApp/Baileys.
 * - Payment payloads (menu style 6): fields reach Baileys untouched;
 *   the menu note was already font-applied at the source.
 * - react / delete / protocol payloads: not prose. A rebuilt payload
 *   could drop the reaction/delete key, so they pass through apart
 *   from the internal flag. Edit payloads keep their edit key and
 *   only their text/caption is fonted.
 * - relayMessage raw payloads never pass through here at all.
 *
 * Album items after the first may carry `__skipCommonFooter`:
 * dedupe and font still apply, only the common footer is skipped,
 * and the flag is stripped here like `__keepFancy`.
 *
 * One clean caption (utils/captionDedupe.js): duplicate text+caption,
 * title/subtitle/footer already in the body, and a caption repeating
 * itself collapse to ONE copy — before the common footer is applied
 * and again after it, so the footer can never land in two fields or
 * beside a footer field that already carries it. Genuinely different
 * text and caption are both kept (merged once into the single
 * caption/body slot on media/button payloads). __keepFancy and
 * payment payloads are exempt and pass through unchanged.
 *
 * Also still done here, as the original bot did:
 * - apply the database common footer, which itself only appends for
 *   media-download commands in that command context (see
 *   database.applyCommonFooterToPayload) — appended before fonting,
 *   so the footer is fonted too; payment payloads are exempt;
 * - redact local deployment paths from text/caption (child-process
 *   errors can contain them; they must never leak into a reply).
 *   Redaction runs before fonting so the path pattern still matches.
 *
 * Everything is copy-on-write: the caller's payload is never mutated,
 * and a payload nothing changed in is returned as the same object.
 * Fonting is idempotent (already-converted fancy unicode is left
 * alone, strikethrough does not double-combine), so a payload prepared
 * twice — e.g. handler extra.reply on an unwrapped socket, then the
 * wrapped socket — is not corrupted.
 */

const { applyFont, getCurrentFont, FONTS } = require('./text/fontConverter');
const { dedupeCaptionPayload } = require('./captionDedupe');

// Child-process errors can contain local deployment paths; never expose
// those in WhatsApp replies.
const POSIX_PATH_RE = /(?<![\w./:%-])(?:\/[^\s"'`,;)\]}>]+){2,}/g;
const WIN_PATH_RE = /(?<![\w.])(?:[A-Za-z]:[\\/][^\s"'`,;)\]}>]+)/g;
const PATH_REPLACEMENT = '[path]';

function sanitizeOutgoingText(text) {
  if (typeof text !== 'string') return text;
  try {
    return text.replace(WIN_PATH_RE, PATH_REPLACEMENT).replace(POSIX_PATH_RE, PATH_REPLACEMENT);
  } catch (_) {
    return text;
  }
}

function stripKeepFancyFlag(content) {
  if (!content || typeof content !== 'object') return content;
  if (!('__keepFancy' in content) && !('__skipCommonFooter' in content)) return content;
  const { __keepFancy, __skipCommonFooter, ...rest } = content;
  return rest;
}

function isPaymentPayload(content) {
  return Boolean(
    content &&
    typeof content === 'object' &&
    (content.requestPaymentFrom ||
      content.amount1000 !== undefined ||
      content.currencyCodeIso4217 ||
      content.expiryTimestamp !== undefined)
  );
}

/** Resolve the font for one payload; `options.fontName` pins it (tests). */
function resolveFontName(options) {
  if (options && typeof options.fontName === 'string') return options.fontName;
  if (options && typeof options.font === 'string') return options.font;
  try {
    return getCurrentFont() || 'normal';
  } catch (_) {
    return 'normal';
  }
}

function isFontActive(fontName) {
  return Boolean(fontName && fontName !== 'normal' && FONTS[fontName]);
}

/** Copy-on-write: return `obj` unchanged, or a clone with field mapped. */
function mapField(obj, field, fn) {
  if (!obj || typeof obj !== 'object' || typeof obj[field] !== 'string') return obj;
  const next = fn(obj[field]);
  return next === obj[field] ? obj : { ...obj, [field]: next };
}

function mapFields(obj, fields, fn) {
  let next = obj;
  for (const field of fields) next = mapField(next, field, fn);
  return next;
}

/** List sections: [{ title, rows: [{ title, description, header, id/rowId }] }]. */
function fontSections(sections, convert) {
  if (!Array.isArray(sections)) return sections;
  let changed = false;
  const next = sections.map((section) => {
    if (!section || typeof section !== 'object') return section;
    let out = mapField(section, 'title', convert);
    if (Array.isArray(section.rows)) {
      let rowsChanged = false;
      const rows = section.rows.map((row) => {
        if (!row || typeof row !== 'object') return row;
        // Row title/description/header are display; id/rowId are not.
        const mapped = mapFields(row, ['title', 'description', 'header'], convert);
        if (mapped !== row) rowsChanged = true;
        return mapped;
      });
      if (rowsChanged) out = { ...out, rows };
    }
    if (out !== section) changed = true;
    return out;
  });
  return changed ? next : sections;
}

/**
 * Font the display text inside a native-flow `buttonParamsJson` string.
 * Only display_text / title / list sections are touched — id, url,
 * copy_code, phone_number and friends stay byte-identical. Unparseable
 * JSON is returned exactly as given.
 */
function fontButtonParamsJson(json, convert) {
  if (typeof json !== 'string') return json;
  let params;
  try {
    params = JSON.parse(json);
  } catch (_) {
    return json;
  }
  if (!params || typeof params !== 'object' || Array.isArray(params)) return json;
  let next = mapFields(params, ['display_text', 'title'], convert);
  if (Array.isArray(params.sections)) {
    const sections = fontSections(params.sections, convert);
    if (sections !== params.sections) next = { ...next, sections };
  }
  return next === params ? json : JSON.stringify(next);
}

/** One button row, in any shape the commands / juneButtons produce. */
function fontButtonRow(row, convert) {
  if (!row || typeof row !== 'object') return row;
  // Display label only: id / url / copy / call are never converted.
  let next = mapFields(row, ['text', 'buttonText', 'displayText', 'title'], convert);
  if (Array.isArray(row.sections)) {
    const sections = fontSections(row.sections, convert);
    if (sections !== row.sections) next = { ...next, sections };
  }
  for (const field of ['buttonParamsJson', 'paramsJson']) {
    if (typeof row[field] === 'string') {
      const json = fontButtonParamsJson(row[field], convert);
      if (json !== row[field]) next = { ...next, [field]: json };
    }
  }
  // Template buttons: { quickReplyButton|urlButton|callButton: { displayText, … } }
  for (const field of ['quickReplyButton', 'urlButton', 'callButton']) {
    const sub = row[field];
    if (sub && typeof sub === 'object') {
      const mapped = mapField(sub, 'displayText', convert);
      if (mapped !== sub) next = { ...next, [field]: mapped };
    }
  }
  return next;
}

function fontButtonRows(rows, convert) {
  if (!Array.isArray(rows)) return rows;
  let changed = false;
  const next = rows.map((row) => {
    const mapped = fontButtonRow(row, convert);
    if (mapped !== row) changed = true;
    return mapped;
  });
  return changed ? next : rows;
}

/**
 * Font every display field of a payload (already flag-stripped, footer
 * applied, text/caption path-redacted). Copy-on-write throughout.
 */
function applyFontToPayload(content, fontName) {
  if (!content || typeof content !== 'object' || !isFontActive(fontName)) return content;
  const convert = (text) => {
    try {
      return applyFont(text, fontName);
    } catch (_) {
      return text; // fonting must never break a send
    }
  };

  let next = mapFields(
    content,
    ['text', 'caption', 'footer', 'title', 'subtitle', 'buttonText'],
    convert,
  );

  for (const field of ['buttons', 'interactiveButtons', 'nativeFlow', 'templateButtons']) {
    if (Array.isArray(content[field])) {
      const rows = fontButtonRows(content[field], convert);
      if (rows !== content[field]) next = { ...next, [field]: rows };
    }
  }

  if (Array.isArray(content.sections)) {
    const sections = fontSections(content.sections, convert);
    if (sections !== content.sections) next = { ...next, sections };
  }

  // Interactive header object: { header: { title, subtitle } }
  if (content.header && typeof content.header === 'object') {
    const header = mapFields(content.header, ['title', 'subtitle'], convert);
    if (header !== content.header) next = { ...next, header };
  }

  // Nested interactive message sent via sendMessage (relayMessage raw
  // payloads never reach here): header/body/footer text + flow buttons.
  const interactive = content.interactiveMessage;
  if (interactive && typeof interactive === 'object') {
    let mapped = interactive;
    if (interactive.header && typeof interactive.header === 'object') {
      const header = mapFields(interactive.header, ['title', 'subtitle'], convert);
      if (header !== interactive.header) mapped = { ...mapped, header };
    }
    if (interactive.body && typeof interactive.body === 'object') {
      const body = mapField(interactive.body, 'text', convert);
      if (body !== interactive.body) mapped = { ...mapped, body };
    }
    if (interactive.footer && typeof interactive.footer === 'object') {
      const footer = mapField(interactive.footer, 'text', convert);
      if (footer !== interactive.footer) mapped = { ...mapped, footer };
    }
    const flow = interactive.nativeFlowMessage;
    if (flow && typeof flow === 'object' && Array.isArray(flow.buttons)) {
      const buttons = fontButtonRows(flow.buttons, convert);
      if (buttons !== flow.buttons) {
        mapped = { ...mapped, nativeFlowMessage: { ...flow, buttons } };
      }
    }
    if (mapped !== interactive) next = { ...next, interactiveMessage: mapped };
  }

  // Link-preview / ad-reply card text is display; its URLs are not.
  const contextInfo = content.contextInfo;
  const adReply = contextInfo && typeof contextInfo === 'object'
    ? contextInfo.externalAdReply
    : null;
  if (adReply && typeof adReply === 'object') {
    const mapped = mapFields(adReply, ['title', 'body'], convert);
    if (mapped !== adReply) {
      next = { ...next, contextInfo: { ...contextInfo, externalAdReply: mapped } };
    }
  }

  return next;
}

/**
 * Prepare one outgoing payload. `applyCommonFooter` is
 * database.applyCommonFooterToPayload, passed in by index.js so this
 * module stays free of database side effects (and unit-testable).
 * `options.fontName` pins the font instead of the bot setting.
 */
function prepareOutgoingPayload(content, applyCommonFooter, options) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return content;

  // Reactions, deletes and protocol messages are not prose.
  if (content.react || content.delete || content.protocolMessage) {
    return stripKeepFancyFlag(content);
  }

  // Style-6 payment menu: fields reach Baileys untouched.
  if (isPaymentPayload(content)) return stripKeepFancyFlag(content);

  const keepFancy = content.__keepFancy === true;
  // Exempt payloads never need the setting (or the database) read.
  const fontName = keepFancy ? 'normal' : resolveFontName(options);
  const fontActive = isFontActive(fontName) && !keepFancy;

  let outgoing = stripKeepFancyFlag(content);

  // Edits: no common footer; keep the edit key, font only the prose.
  // With no font selected (or an exempt payload) they pass through
  // exactly as before.
  if (content.edit) {
    // One clean caption on edits too (edit key preserved); exempt
    // __keepFancy edits pass through exactly as built.
    const deduped = keepFancy ? outgoing : dedupeCaptionPayload(outgoing);
    if (!fontActive) return deduped;
    let next = deduped;
    for (const field of ['text', 'caption']) {
      next = mapField(next, field, (text) =>
        applyFont(sanitizeOutgoingText(text), fontName));
    }
    return next;
  }

  // Collapse duplicate captions first so the common footer sees one
  // body slot, then again after it so a footer appended to both
  // text and caption (or beside an identical footer field) still
  // ends up exactly once. Exempt payloads are never deduped.
  if (!keepFancy) outgoing = dedupeCaptionPayload(outgoing);
  // Album items after the first carry __skipCommonFooter so the
  // footer caption is not repeated on every image; the flag was
  // stripped above and never reaches WhatsApp.
  if (typeof applyCommonFooter === 'function' && content.__skipCommonFooter !== true) {
    outgoing = applyCommonFooter(outgoing);
  }
  if (!outgoing || typeof outgoing !== 'object') return outgoing;
  if (!keepFancy) outgoing = dedupeCaptionPayload(outgoing);

  // Path redaction first (the pattern needs the original ASCII), then
  // the selected font. Copy-on-write so the caller's payload and every
  // other field (mentions, media) stay as built.
  let next = outgoing;
  for (const field of ['text', 'caption']) {
    next = mapField(next, field, sanitizeOutgoingText);
  }
  if (fontActive) next = applyFontToPayload(next, fontName);
  return next;
}

function wrapSockSanitized(sock, applyCommonFooter, options) {
  if (!sock || typeof sock.sendMessage !== 'function' || sock.__juneTextSanitized) return sock;
  const originalSendMessage = sock.sendMessage.bind(sock);
  sock.sendMessage = (jid, content, opts) =>
    originalSendMessage(jid, prepareOutgoingPayload(content, applyCommonFooter, options), opts);
  sock.__juneTextSanitized = true;
  return sock;
}

module.exports = {
  dedupeCaptionPayload,
  sanitizeOutgoingText,
  stripKeepFancyFlag,
  isPaymentPayload,
  applyFontToPayload,
  prepareOutgoingPayload,
  wrapSockSanitized,
};
