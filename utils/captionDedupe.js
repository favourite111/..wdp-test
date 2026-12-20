'use strict';

/**
 * One clean caption: duplicate-caption removal for outgoing payloads.
 *
 * The same prose used to be able to reach WhatsApp twice in one
 * message — as both `text` and `caption` on a media/button payload
 * (the encoder renders the body AND the caption), as a `title` /
 * `subtitle` / `footer` that was already a line of the body, as the
 * common footer appended to text AND caption, or as the whole caption
 * repeated inside itself. This module collapses those to ONE copy.
 *
 * Rules (content is never lost, only exact/contained repeats go):
 * - Media (image/video/document) or button/list payloads have ONE
 *   body slot — `caption` with media, `text` without. Identical or
 *   contained text+caption keep the containing copy; genuinely
 *   different text and caption are merged once into that one slot,
 *   so both parts still show, in a single caption/body.
 * - Plain payloads (no media, no buttons): identical/contained
 *   text+caption keep one copy in `text`; genuinely different
 *   text and caption are both kept, exactly as built.
 * - `title` / `subtitle` / `footer` (and header / interactive
 *   header+footer equivalents) are dropped only when they already
 *   appear in the body as a whole line / leading / trailing block,
 *   or repeat each other. A title merely mentioned inside a body
 *   sentence is kept.
 * - A caption/body that repeats itself verbatim (whole field twice,
 *   or the same substantial block twice in a row) keeps one copy.
 * - Mentions, media, button rows/IDs, URLs and every other field
 *   are untouched. Copy-on-write: an unchanged payload is returned
 *   as the same object, and the caller's payload is never mutated.
 *
 * Comparison is formatting-insensitive (case, whitespace, WhatsApp
 * * _ ~ ` markers, leading `>`, emoji/box decoration, punctuation
 * such as the hyphen in `JuneX-Ultra`, and fancy-unicode fonts —
 * NFKD plus a reverse map for the fonts NFKD cannot fold, e.g.
 * smallcaps/superscript/bubbles), so `> Powered by JuneX` in the
 * body matches a `Powered by JuneX` footer field, `🎵 Song` matches
 * a `Song` title, and a plain footer matches its 𝐟𝐚𝐧𝐜𝐲 twin.
 *
 * Credit equivalence: downloaders already end their caption with a
 * bot-credit line (`June-X Ultra` — the default bot name —,
 * `> June-X Ultra`,
 * `*DOWNLOADED BY JUNEX ULTRA*`, a `Made by JuneX-Ultra` footer
 * field). Appending the common footer `© 𝐉𝐔𝐍𝐄𝐗 𝐔𝐋𝐓𝐑𝐀` under
 * that rendered TWO captions saying the same thing — the exact
 * report after the first dedupe fix, which only matched the footer
 * verbatim. A credit line for the same name now counts as the
 * footer already being present (see bodyAlreadyCredits).
 *
 * Exemptions live in the callers: utils/outgoingPayload.js never
 * runs this on __keepFancy (menu / CONNECTED / previews) or payment
 * payloads, and utils/juneButtons.js preserves __keepFancy payloads
 * as built.
 */

const { FONTS } = require('./text/fontConverter');

const CAPTION_MEDIA = ['image', 'video', 'document'];
// Media WhatsApp cannot caption: a `caption` beside audio/sticker is
// either dropped by the encoder or rendered as a second body, so it
// folds into the one `text` body instead.
const NON_CAPTION_MEDIA = ['audio', 'sticker'];
const BUTTON_FIELDS = [
  'buttons',
  'interactiveButtons',
  'nativeFlow',
  'templateButtons',
  'sections',
];

// Reverse map for the .setfont fonts NFKD cannot fold back to ASCII
// (smallcaps ᴊᴜɴᴇx, superscript, inverted, bubbles 🅐…): a caption
// fonted at the source must still match its plain twin, or the twin
// is appended/rendered as a second caption.
const FONT_CHAR_MAP = new Map();
for (const font of Object.values(FONTS || {})) {
  for (const [chars, ascii] of [
    [font.lower, 'abcdefghijklmnopqrstuvwxyz'],
    [font.upper, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    [font.digits, '0123456789'],
  ]) {
    if (!chars) continue;
    [...chars].forEach((ch, i) => {
      // Plain ASCII glyphs appear inside some font tables (inverted
      // `n` is the glyph for `u`); mapping them would corrupt normal
      // text (`JuneX` -> `jnuex`), so only fancy glyphs are mapped.
      if (ascii[i] && ch !== ascii[i] && !/^[A-Za-z0-9]$/.test(ch)) {
        FONT_CHAR_MAP.set(ch, ascii[i]);
      }
    });
  }
}

/** Formatting-insensitive form used only for comparison. */
function normalizeForCompare(text) {
  if (typeof text !== 'string') return '';
  let mapped = '';
  for (const ch of text) mapped += FONT_CHAR_MAP.get(ch) || ch;
  return mapped
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // combining marks (accents, strikethrough)
    .toLowerCase()
    // Emoji, box-drawing, ©, * _ ~ ` > and other punctuation are
    // decoration for comparison: `🎵 Song` == `Song`,
    // `JuneX-Ultra` == `JuneX Ultra`, `✨ Powered by X ✨` ==
    // `Powered by X`. Words and digits are what identify a repeat.
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CREDIT_PREFIX_RE =
  /^(?:downloaded by|made by|powered by|fetched by|created by|brought to you by|via|by)\s+/;

/** The name a credit line credits: `Made by JuneX-Ultra` -> `junex ultra`. */
function creditCore(text) {
  return normalizeForCompare(text).replace(CREDIT_PREFIX_RE, '');
}

/**
 * True when one body line already credits the same name as `credit`
 * (a footer field or the common footer): the line is the name alone
 * (`JuneX-Ultra`, `> JuneX-Ultra`), a credit phrase for it
 * (`*DOWNLOADED BY JUNEX ULTRA*`, `Made by JuneX-Ultra`), or the
 * short form of it (`JuneX` for `© JUNEX ULTRA`). A title that
 * merely mentions the name (`JuneX Ultra - Song Title`) is not a
 * credit line and does not count.
 */
function bodyAlreadyCredits(body, credit) {
  const core = creditCore(credit);
  if (!core || core.length < 3 || !isNonEmptyString(body)) return false;
  const coreWords = core.split(' ').length;
  // Brand spacing is not identity: the bot name is `June-X Ultra`
  // while the common footer is `© JUNEX ULTRA` — compare with spaces
  // removed so `june x ultra` and `junex ultra` are the same brand.
  const compact = (value) => value.replace(/\s+/g, '');
  const coreCompact = compact(core);
  return String(body)
    .split('\n')
    .some((line) => {
      const stripped = creditCore(line);
      if (!stripped) return false;
      const strippedCompact = compact(stripped);
      if (strippedCompact === coreCompact) return true;
      // Credit phrase ending in the name, with only a short prefix.
      if (
        strippedCompact.endsWith(coreCompact) &&
        stripped.split(' ').length <= coreWords + 2
      ) {
        return true;
      }
      // Short form of the credited name standing alone as a line.
      return strippedCompact.length >= 4 && coreCompact.startsWith(strippedCompact);
    });
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/** True when `needle` already appears (formatting-insensitively) in `haystack`. */
function containsText(haystack, needle) {
  const n = normalizeForCompare(needle);
  if (!n) return true;
  return normalizeForCompare(haystack).includes(n);
}

/**
 * True when `field` already appears in `body` as a whole line, a
 * leading block, or a trailing block — the shapes a repeated
 * title/footer actually takes. A mere mention inside a sentence
 * (`Open the Menu below` vs title `Menu`) does not count.
 */
function appearsAsBlock(body, field) {
  const f = normalizeForCompare(field);
  if (!f || f.length < 2) return false;
  const b = normalizeForCompare(body);
  if (!b) return false;
  if (b === f || b.startsWith(`${f} `) || b.endsWith(` ${f}`)) {
    // Leading/trailing only counts when the field is its own line(s)
    // in the original, or the whole body. Check line structure below
    // before accepting a start/end match that is really a sentence.
    if (b === f) return true;
  }
  const fieldLines = String(field)
    .split('\n')
    .map(normalizeForCompare)
    .filter(Boolean);
  const bodyLines = String(body)
    .split('\n')
    .map(normalizeForCompare)
    .filter(Boolean);
  if (!fieldLines.length || !bodyLines.length) return false;
  // Whole-line sequence match anywhere in the body.
  for (let i = 0; i + fieldLines.length <= bodyLines.length; i += 1) {
    let match = true;
    for (let j = 0; j < fieldLines.length; j += 1) {
      if (bodyLines[i + j] !== fieldLines[j]) { match = false; break; }
    }
    if (match) return true;
  }
  return false;
}

/**
 * Merge two body strings into one, keeping each unique part once.
 * Identical/contained: the containing copy wins, formatting intact.
 * Different: primary first, then secondary, blank-line separated.
 */
function mergeUniqueText(primary, secondary) {
  const a = isNonEmptyString(primary) ? primary : '';
  const b = isNonEmptyString(secondary) ? secondary : '';
  if (!a) return b;
  if (!b) return a;
  if (containsText(a, b)) return a;
  if (containsText(b, a)) return b;
  return `${a.trimEnd()}\n\n${b.trim()}`;
}

/**
 * Remove a verbatim self-repeat inside one caption/body: the whole
 * field twice, or the same substantial block twice in a row.
 * Intentional short repeats (a lyric line, `ha`) are left alone.
 */
function dedupeRepeatedBlocks(text) {
  if (!isNonEmptyString(text)) return text;

  // Whole field = A + A (paragraph halves or line halves).
  for (const separator of ['\n\n', '\n']) {
    const parts = text.trim().split(separator === '\n\n' ? /\n\s*\n/ : '\n');
    if (parts.length >= 2 && parts.length % 2 === 0) {
      const half = parts.length / 2;
      const first = parts.slice(0, half).map(normalizeForCompare).join('\n');
      const second = parts.slice(half).map(normalizeForCompare).join('\n');
      if (first && first === second && first.length >= 8) {
        return parts.slice(0, half).join(separator);
      }
    }
  }

  // Same substantial paragraph twice in a row (e.g. footer appended
  // to a caption that already ended with it, twice over).
  const paragraphs = text.split(/\n\s*\n/);
  if (paragraphs.length > 1) {
    const kept = [];
    let changed = false;
    for (const paragraph of paragraphs) {
      const norm = normalizeForCompare(paragraph);
      const prev = kept.length ? normalizeForCompare(kept[kept.length - 1]) : '';
      if (norm && norm === prev && norm.length >= 8) {
        changed = true;
        continue;
      }
      kept.push(paragraph);
    }
    if (changed) return kept.join('\n\n');
  }

  // Same substantial line twice in a row (title line repeated).
  const lines = text.split('\n');
  if (lines.length > 1) {
    const kept = [];
    let changed = false;
    for (const line of lines) {
      const norm = normalizeForCompare(line);
      const prev = kept.length ? normalizeForCompare(kept[kept.length - 1]) : '';
      if (norm && norm === prev && norm.length >= 8) {
        changed = true;
        continue;
      }
      kept.push(line);
    }
    if (changed) return kept.join('\n');
  }

  return text;
}

function hasCaptionMedia(payload) {
  return CAPTION_MEDIA.some((kind) => payload[kind]);
}

function hasButtons(payload) {
  return BUTTON_FIELDS.some(
    (field) => Array.isArray(payload[field]) && payload[field].length > 0,
  );
}

/**
 * Collapse duplicate captions/bodies/titles/footers in one payload.
 * Returns the same object when nothing was duplicated.
 */
function dedupeCaptionPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload;
  if (payload.react || payload.delete || payload.protocolMessage) return payload;

  let next = payload;
  const set = (field, value) => {
    if (next[field] === value) return;
    next = { ...next, [field]: value };
  };
  const remove = (field) => {
    if (!(field in next)) return;
    next = { ...next };
    delete next[field];
  };

  // 1. A caption/body repeating itself verbatim keeps one copy.
  for (const field of ['text', 'caption']) {
    if (isNonEmptyString(next[field])) set(field, dedupeRepeatedBlocks(next[field]));
  }

  const media = hasCaptionMedia(next);
  const buttons = hasButtons(next);

  // Audio/sticker cannot carry a caption: fold it into the one text
  // body (merged once when both differ) instead of leaving a second
  // body slot for the encoder to render or drop unpredictably.
  if (!media && NON_CAPTION_MEDIA.some((kind) => next[kind]) && isNonEmptyString(next.caption)) {
    set('text', mergeUniqueText(next.text || '', next.caption));
    remove('caption');
  }
  const interactive =
    next.interactiveMessage && typeof next.interactiveMessage === 'object'
      ? next.interactiveMessage
      : null;

  // 2. One body slot: fold text+caption into a single caption/body.
  if (isNonEmptyString(next.text) && isNonEmptyString(next.caption)) {
    if (media || buttons) {
      // Caption is the body with media; text is the body without.
      const slot = media ? 'caption' : 'text';
      const other = media ? 'text' : 'caption';
      set(slot, mergeUniqueText(next[slot], next[other]));
      remove(other);
    } else if (containsText(next.text, next.caption)) {
      remove('caption');
    } else if (containsText(next.caption, next.text)) {
      set('text', next.caption);
      remove('caption');
    }
    // Plain payload, genuinely different text and caption: both kept.
  } else if (media && isNonEmptyString(next.text) && !isNonEmptyString(next.caption)) {
    // Media + text only: the encoder renders text as a second body
    // (or drops the media header), so the one caption is the text.
    // Only when buttons are present is this forced by the encoder;
    // a plain media+text payload is left exactly as built.
    if (buttons) {
      set('caption', next.text);
      remove('text');
    }
  } else if (!media && buttons && isNonEmptyString(next.caption) && !isNonEmptyString(next.text)) {
    set('text', next.caption);
    remove('caption');
  }

  // Empty duplicate slots go too (caption: '' beside a real text on a
  // button payload would otherwise become an empty second body).
  if (buttons && next.caption === '' && isNonEmptyString(next.text)) remove('caption');
  if (buttons && media && next.text === '' && isNonEmptyString(next.caption)) remove('text');

  // Plain payloads keeping genuinely different text AND caption must
  // still not carry the same substantial block twice — e.g. a common
  // footer appended to both fields. The shared leading/trailing
  // paragraph stays in `text` and comes out of `caption`.
  if (isNonEmptyString(next.text) && isNonEmptyString(next.caption)) {
    const textParas = next.text.split(/\n\s*\n/);
    let captionParas = next.caption.split(/\n\s*\n/);
    const shared = (a, b) => {
      const norm = normalizeForCompare(a);
      return norm.length >= 8 && norm === normalizeForCompare(b);
    };
    if (
      captionParas.length > 1 &&
      shared(textParas[textParas.length - 1], captionParas[captionParas.length - 1])
    ) {
      captionParas = captionParas.slice(0, -1);
    }
    if (captionParas.length > 1 && shared(textParas[0], captionParas[0])) {
      captionParas = captionParas.slice(1);
    }
    const caption = captionParas.join('\n\n').trim();
    if (caption !== next.caption) {
      if (caption) set('caption', caption);
      else remove('caption');
    }
  }

  const body = isNonEmptyString(next.caption)
    ? next.caption
    : isNonEmptyString(next.text)
      ? next.text
      : '';

  // 3. Title/subtitle/footer already in the body (or repeating each
  //    other) render twice — keep the body copy only.
  const seen = [];
  for (const field of ['title', 'subtitle', 'footer']) {
    const value = next[field];
    if (!isNonEmptyString(value)) continue;
    if (body && appearsAsBlock(body, value)) {
      remove(field);
      continue;
    }
    // A footer field crediting the same name the body already
    // credits (`Made by JuneX-Ultra` under a `© JUNEX ULTRA` caption
    // line, or vice versa) renders as a second caption.
    if (field === 'footer' && body && bodyAlreadyCredits(body, value)) {
      remove(field);
      continue;
    }
    if (
      seen.some(
        (earlier) =>
          normalizeForCompare(earlier) === normalizeForCompare(value) ||
          (field === 'footer' && bodyAlreadyCredits(earlier, value)),
      )
    ) {
      remove(field);
      continue;
    }
    seen.push(value);
  }

  // Header object { title, subtitle } against the same body.
  if (next.header && typeof next.header === 'object') {
    let header = next.header;
    for (const field of ['title', 'subtitle']) {
      const value = header[field];
      if (!isNonEmptyString(value)) continue;
      const repeatsBody = body && appearsAsBlock(body, value);
      const repeatsTop =
        (isNonEmptyString(next.title) &&
          normalizeForCompare(next.title) === normalizeForCompare(value)) ||
        (field === 'subtitle' &&
          isNonEmptyString(header.title) &&
          normalizeForCompare(header.title) === normalizeForCompare(value));
      if (repeatsBody || repeatsTop) {
        header = { ...header };
        delete header[field];
      }
    }
    if (header !== next.header) {
      if (Object.keys(header).length === 0) remove('header');
      else set('header', header);
    }
  }

  // 4. Nested interactive message: header/body/footer must not repeat
  //    each other, and a top-level text/caption must not repeat them.
  if (interactive) {
    let mapped = interactive;
    const partText = (part) =>
      part && typeof part === 'object' && isNonEmptyString(part.text) ? part.text : '';
    let bodyText = partText(mapped.body);
    let footerText = partText(mapped.footer);

    if (bodyText) bodyText = dedupeRepeatedBlocks(bodyText);
    if (footerText) footerText = dedupeRepeatedBlocks(footerText);

    // Top-level body repeating the interactive body/footer goes;
    // a genuinely different one is merged into the body once.
    for (const field of ['text', 'caption']) {
      const value = next[field];
      if (!isNonEmptyString(value)) continue;
      if (
        (bodyText && containsText(bodyText, value)) ||
        (footerText && containsText(footerText, value))
      ) {
        remove(field);
      } else if (bodyText) {
        bodyText = mergeUniqueText(bodyText, value);
        remove(field);
      } else if (footerText) {
        // Footer carries the prose (menu-style): the different
        // top-level text becomes the body, footer stays as built.
        bodyText = value;
        remove(field);
      }
    }

    if (bodyText && footerText) {
      if (
        appearsAsBlock(bodyText, footerText) ||
        containsText(bodyText, footerText) ||
        bodyAlreadyCredits(bodyText, footerText)
      ) {
        footerText = '';
      } else if (containsText(footerText, bodyText)) {
        bodyText = '';
      }
    }

    const applyPart = (field, text) => {
      const part = mapped[field];
      if (!part || typeof part !== 'object') {
        if (text) mapped = { ...mapped, [field]: { text } };
        return;
      }
      if (part.text === text) return;
      if (!text && (part.text === null || part.text === undefined)) return;
      if (!text && Object.keys(part).length === 1) {
        mapped = { ...mapped };
        delete mapped[field];
      } else {
        mapped = { ...mapped, [field]: { ...part, text: text || undefined } };
      }
    };
    applyPart('body', bodyText);
    applyPart('footer', footerText);

    if (mapped.header && typeof mapped.header === 'object') {
      let header = mapped.header;
      const against = bodyText || footerText;
      for (const field of ['title', 'subtitle']) {
        const value = header[field];
        if (!isNonEmptyString(value)) continue;
        if (
          (against && appearsAsBlock(against, value)) ||
          (field === 'subtitle' &&
            isNonEmptyString(header.title) &&
            normalizeForCompare(header.title) === normalizeForCompare(value))
        ) {
          header = { ...header };
          delete header[field];
        }
      }
      if (header !== mapped.header) {
        if (Object.keys(header).length === 0) {
          mapped = { ...mapped };
          delete mapped.header;
        } else {
          mapped = { ...mapped, header };
        }
      }
    }

    if (mapped !== interactive) set('interactiveMessage', mapped);

    // Header media carrying its own caption beside the interactive
    // body: some encoders copy the payload caption into BOTH
    // header.<media>Message.caption and body.text, and clients
    // render both — two captions in one message. The body copy is
    // the one kept.
    const header = next.interactiveMessage && next.interactiveMessage.header;
    if (header && typeof header === 'object' && bodyText) {
      let nextHeader = header;
      for (const kind of ['imageMessage', 'videoMessage', 'documentMessage']) {
        const mediaMsg = header[kind];
        if (
          mediaMsg &&
          isNonEmptyString(mediaMsg.caption) &&
          (containsText(bodyText, mediaMsg.caption) ||
            appearsAsBlock(bodyText, mediaMsg.caption))
        ) {
          const copy = { ...mediaMsg };
          delete copy.caption;
          nextHeader = { ...nextHeader, [kind]: copy };
        }
      }
      if (nextHeader !== header) {
        set('interactiveMessage', { ...next.interactiveMessage, header: nextHeader });
      }
    }
  }

  // Link-preview / ad-reply card: title/body that repeat the caption
  // render as a second caption above it. Drop only the repeating
  // fields; a genuinely different card (thumbnail, source) stays.
  const adReply =
    next.contextInfo && typeof next.contextInfo === 'object'
      ? next.contextInfo.externalAdReply
      : null;
  if (adReply && typeof adReply === 'object' && body) {
    let nextAd = adReply;
    for (const field of ['title', 'body']) {
      const value = adReply[field];
      if (!isNonEmptyString(value)) continue;
      const repeatsBody =
        appearsAsBlock(body, value) ||
        (normalizeForCompare(value).length >= 8 && containsText(body, value));
      const repeatsTitle =
        field === 'body' &&
        isNonEmptyString(adReply.title) &&
        normalizeForCompare(adReply.title) === normalizeForCompare(value);
      if (repeatsBody || repeatsTitle) {
        nextAd = { ...nextAd };
        delete nextAd[field];
      }
    }
    if (nextAd !== adReply) {
      set('contextInfo', { ...next.contextInfo, externalAdReply: nextAd });
    }
  }

  // Raw proto shapes a caller might hand the encoder directly:
  // buttonsMessage/templateMessage/listMessage content+footer slots
  // must not repeat the top-level body/footer.
  for (const [proto, fields] of [
    ['buttonsMessage', ['contentText', 'footerText']],
    ['listMessage', ['description', 'footerText', 'title']],
    ['templateMessage', ['hydratedContentText', 'hydratedFooterText']],
  ]) {
    const node = next[proto];
    if (!node || typeof node !== 'object') continue;
    let nextNode = node;
    for (const field of fields) {
      const value = node[field];
      if (!isNonEmptyString(value)) continue;
      const repeats =
        (body && (appearsAsBlock(body, value) || containsText(body, value))) ||
        (isNonEmptyString(next.footer) &&
          normalizeForCompare(next.footer) === normalizeForCompare(value));
      if (repeats) {
        nextNode = { ...nextNode };
        delete nextNode[field];
      }
    }
    if (nextNode !== node) set(proto, nextNode);
  }

  return next;
}

/**
 * Append the common footer at most once, to ONE field: the caption
 * for caption media, otherwise the text (caption if that is the only
 * body). Never appends when the footer is already present — in
 * text, caption, the footer field, or the title, in any font/case —
 * and never when the payload already carries a credit line for the
 * same name (`JuneX-Ultra`, `> JuneX-Ultra`,
 * `*DOWNLOADED BY JUNEX ULTRA*`, `Made by JuneX-Ultra` footer field):
 * that credit IS the caption, and the common footer under it was
 * the second caption users kept seeing on TikTok/Facebook/Instagram/
 * Spotify/SoundCloud/Twitter downloads.
 *
 * Scope: the common footer is a media/button credit. Plain text
 * (usage, errors, info) and caption-less audio/sticker get no
 * invented footer; caption-less image/video/document still gets it
 * as its single caption. Album senders mark items after the first
 * `__skipCommonFooter` (stripped in utils/outgoingPayload.js) so a
 * 10-image album does not repeat the footer caption on every item.
 */
function appendFooterOnce(payload, footer) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload;
  if (!isNonEmptyString(footer)) return payload;
  if (payload.react || payload.delete || payload.edit || payload.protocolMessage) return payload;
  if (payload.__skipCommonFooter === true) return payload;

  const media = hasCaptionMedia(payload);
  const buttons = hasButtons(payload);
  const interactive =
    payload.interactiveMessage && typeof payload.interactiveMessage === 'object'
      ? payload.interactiveMessage
      : null;
  if (!media && !buttons && !interactive) return payload;

  // Already present means a credit line for the same name (or the
  // whole multi-line footer verbatim) — not a mere mention inside a
  // title/sentence, which still gets its footer.
  const alreadyPresent = (value) =>
    isNonEmptyString(value) &&
    (bodyAlreadyCredits(value, footer) ||
      (footer.includes('\n') && containsText(value, footer)));
  for (const field of ['text', 'caption', 'footer', 'title', 'subtitle']) {
    if (alreadyPresent(payload[field])) return payload;
  }
  if (interactive) {
    for (const part of [interactive.body, interactive.footer]) {
      if (part && alreadyPresent(part.text)) return payload;
    }
  }

  const slot = media
    ? 'caption'
    : isNonEmptyString(payload.text)
      ? 'text'
      : isNonEmptyString(payload.caption)
        ? 'caption'
        : null;

  if (!slot) {
    // No body at all: caption-less media carries the footer as its
    // one caption; a body-less button payload carries it as text.
    if (media) return { ...payload, caption: footer };
    if (buttons) return { ...payload, text: footer };
    return payload;
  }

  const current = payload[slot];
  if (!isNonEmptyString(current)) return { ...payload, [slot]: footer };
  return { ...payload, [slot]: `${current.trimEnd()}\n\n${footer}` };
}

module.exports = {
  normalizeForCompare,
  containsText,
  appearsAsBlock,
  mergeUniqueText,
  dedupeRepeatedBlocks,
  dedupeCaptionPayload,
  appendFooterOnce,
  creditCore,
  bodyAlreadyCredits,
  hasCaptionMedia,
  hasButtons,
};
