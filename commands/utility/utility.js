// commands/utility/utility.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

/**
 * Translate2 Command - Translate text with source→target language note
 */

let _fetch;
const getFetch = () => (_fetch ||= require('node-fetch'));
/**
 * Weather Command - Get weather information using OpenWeather API
 */

const axios = require('axios');
// Pin / Unpin Message Commands

const { getQuotedKey } = require('../../utils/viewOnce/quotedMessageKey');
// WaMe Command — extract a number from a quoted message and build a wa.me link

const { resolvePhone, isLidJid } = require('../../utils/jidHelper');
const { sendButtons } = require('../../utils/juneButtons');
const database = require('../../database');

// Helpers for .pinm, .unpi

// ── Durations ─────────────────────────────────────────────────────────────────

const DURATIONS = {
  '24h': {
    seconds: 86400,
    label: '24 hours',
  },
  '1d': {
    seconds: 86400,
    label: '24 hours',
  },
  '7d': {
    seconds: 604800,
    label: '7 days',
  },
  '30d': {
    seconds: 2592000,
    label: '30 days',
  },
};

const NO_QUOTE = (verb) =>
  `❌ *Reply to the message you want ${verb}.*\n\n` +
  `*Usage:* _${verb === 'pinned' ? '.pinmsg' : '.unpinmsg'}_ (as a reply)\n\n` +
  '_In a group, the bot needs to be an admin._';

// Helpers for .tr2

// Map of ISO 639-1 codes to language names
const LANG_NAMES = {
  af: 'Afrikaans',
  sq: 'Albanian',
  am: 'Amharic',
  ar: 'Arabic',
  hy: 'Armenian',
  az: 'Azerbaijani',
  eu: 'Basque',
  be: 'Belarusian',
  bn: 'Bengali',
  bs: 'Bosnian',
  bg: 'Bulgarian',
  ca: 'Catalan',
  ceb: 'Cebuano',
  ny: 'Chichewa',
  zh: 'Chinese',
  co: 'Corsican',
  hr: 'Croatian',
  cs: 'Czech',
  da: 'Danish',
  nl: 'Dutch',
  en: 'English',
  eo: 'Esperanto',
  et: 'Estonian',
  tl: 'Filipino',
  fi: 'Finnish',
  fr: 'French',
  fy: 'Frisian',
  gl: 'Galician',
  ka: 'Georgian',
  de: 'German',
  el: 'Greek',
  gu: 'Gujarati',
  ht: 'Haitian Creole',
  ha: 'Hausa',
  haw: 'Hawaiian',
  iw: 'Hebrew',
  hi: 'Hindi',
  hmn: 'Hmong',
  hu: 'Hungarian',
  is: 'Icelandic',
  ig: 'Igbo',
  id: 'Indonesian',
  ga: 'Irish',
  it: 'Italian',
  ja: 'Japanese',
  jw: 'Javanese',
  kn: 'Kannada',
  kk: 'Kazakh',
  km: 'Khmer',
  ko: 'Korean',
  ku: 'Kurdish',
  ky: 'Kyrgyz',
  lo: 'Lao',
  la: 'Latin',
  lv: 'Latvian',
  lt: 'Lithuanian',
  lb: 'Luxembourgish',
  mk: 'Macedonian',
  mg: 'Malagasy',
  ms: 'Malay',
  ml: 'Malayalam',
  mt: 'Maltese',
  mi: 'Maori',
  mr: 'Marathi',
  mn: 'Mongolian',
  my: 'Myanmar',
  ne: 'Nepali',
  no: 'Norwegian',
  ps: 'Pashto',
  fa: 'Persian',
  pl: 'Polish',
  pt: 'Portuguese',
  pa: 'Punjabi',
  ro: 'Romanian',
  ru: 'Russian',
  sm: 'Samoan',
  gd: 'Scots Gaelic',
  sr: 'Serbian',
  st: 'Sesotho',
  sn: 'Shona',
  sd: 'Sindhi',
  si: 'Sinhala',
  sk: 'Slovak',
  sl: 'Slovenian',
  so: 'Somali',
  es: 'Spanish',
  su: 'Sundanese',
  sw: 'Swahili',
  sv: 'Swedish',
  tg: 'Tajik',
  ta: 'Tamil',
  te: 'Telugu',
  th: 'Thai',
  tr: 'Turkish',
  uk: 'Ukrainian',
  ur: 'Urdu',
  uz: 'Uzbek',
  vi: 'Vietnamese',
  cy: 'Welsh',
  xh: 'Xhosa',
  yi: 'Yiddish',
  yo: 'Yoruba',
  zu: 'Zulu',
};

function getLangName(code) {
  if (!code || code === 'auto') return 'Auto-detected';
  return LANG_NAMES[code.toLowerCase()] || code.toUpperCase();
}

// Helpers for .wame

// ── JID normalisation ─────────────────────────────────────────────────────────

/**
 * Strip device-suffix and domain from any JID format:
 *   254792021944:10@s.whatsapp.net  →  254792021944
 *   254792021944@s.whatsapp.net     →  254792021944
 *   254792021944                    →  254792021944
 */
function stripJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  return jid.split(':')[0].split('@')[0];
}

/**
 * Given any participant JID (including @lid variants), return a clean digit-only
 * phone number. resolvePhone uses the SQLite lid_map and may learn a new mapping
 * from Baileys' in-memory state while the bot is connected.
 */
async function jidToNumber(sock, jid, options = {}) {
  if (!jid || typeof jid !== 'string') return null;
  const resolved = await resolvePhone(sock, jid, options);
  if (resolved) return String(resolved).replace(/\D/g, '');
  // LID digits are an internal account identifier, not a phone number.
  if (isLidJid(jid)) return null;
  // Regular phone JID fallback: strip :xx device suffix and @domain.
  const raw = stripJid(jid);
  return raw ? raw.replace(/\D/g, '') : null;
}

// ── Country-code map (longest prefix matched first: 3 → 2 → 1) ──────────────
const COUNTRY_CODES = {
  355: {
    name: 'Albania',
    flag: '🇦🇱',
  },
  213: {
    name: 'Algeria',
    flag: '🇩🇿',
  },
  376: {
    name: 'Andorra',
    flag: '🇦🇩',
  },
  244: {
    name: 'Angola',
    flag: '🇦🇴',
  },
  374: {
    name: 'Armenia',
    flag: '🇦🇲',
  },
  994: {
    name: 'Azerbaijan',
    flag: '🇦🇿',
  },
  973: {
    name: 'Bahrain',
    flag: '🇧🇭',
  },
  880: {
    name: 'Bangladesh',
    flag: '🇧🇩',
  },
  375: {
    name: 'Belarus',
    flag: '🇧🇾',
  },
  501: {
    name: 'Belize',
    flag: '🇧🇿',
  },
  229: {
    name: 'Benin',
    flag: '🇧🇯',
  },
  975: {
    name: 'Bhutan',
    flag: '🇧🇹',
  },
  591: {
    name: 'Bolivia',
    flag: '🇧🇴',
  },
  387: {
    name: 'Bosnia & Herzegovina',
    flag: '🇧🇦',
  },
  267: {
    name: 'Botswana',
    flag: '🇧🇼',
  },
  673: {
    name: 'Brunei',
    flag: '🇧🇳',
  },
  359: {
    name: 'Bulgaria',
    flag: '🇧🇬',
  },
  226: {
    name: 'Burkina Faso',
    flag: '🇧🇫',
  },
  257: {
    name: 'Burundi',
    flag: '🇧🇮',
  },
  855: {
    name: 'Cambodia',
    flag: '🇰🇭',
  },
  237: {
    name: 'Cameroon',
    flag: '🇨🇲',
  },
  238: {
    name: 'Cape Verde',
    flag: '🇨🇻',
  },
  236: {
    name: 'Central African Republic',
    flag: '🇨🇫',
  },
  235: {
    name: 'Chad',
    flag: '🇹🇩',
  },
  269: {
    name: 'Comoros',
    flag: '🇰🇲',
  },
  242: {
    name: 'Congo (Brazzaville)',
    flag: '🇨🇬',
  },
  243: {
    name: 'Congo (Kinshasa)',
    flag: '🇨🇩',
  },
  682: {
    name: 'Cook Islands',
    flag: '🇨🇰',
  },
  506: {
    name: 'Costa Rica',
    flag: '🇨🇷',
  },
  385: {
    name: 'Croatia',
    flag: '🇭🇷',
  },
  357: {
    name: 'Cyprus',
    flag: '🇨🇾',
  },
  420: {
    name: 'Czech Republic',
    flag: '🇨🇿',
  },
  253: {
    name: 'Djibouti',
    flag: '🇩🇯',
  },
  593: {
    name: 'Ecuador',
    flag: '🇪🇨',
  },
  503: {
    name: 'El Salvador',
    flag: '🇸🇻',
  },
  240: {
    name: 'Equatorial Guinea',
    flag: '🇬🇶',
  },
  291: {
    name: 'Eritrea',
    flag: '🇪🇷',
  },
  372: {
    name: 'Estonia',
    flag: '🇪🇪',
  },
  268: {
    name: 'Eswatini',
    flag: '🇸🇿',
  },
  251: {
    name: 'Ethiopia',
    flag: '🇪🇹',
  },
  679: {
    name: 'Fiji',
    flag: '🇫🇯',
  },
  358: {
    name: 'Finland',
    flag: '🇫🇮',
  },
  594: {
    name: 'French Guiana',
    flag: '🇬🇫',
  },
  689: {
    name: 'French Polynesia',
    flag: '🇵🇫',
  },
  241: {
    name: 'Gabon',
    flag: '🇬🇦',
  },
  220: {
    name: 'Gambia',
    flag: '🇬🇲',
  },
  995: {
    name: 'Georgia',
    flag: '🇬🇪',
  },
  233: {
    name: 'Ghana',
    flag: '🇬🇭',
  },
  350: {
    name: 'Gibraltar',
    flag: '🇬🇮',
  },
  502: {
    name: 'Guatemala',
    flag: '🇬🇹',
  },
  224: {
    name: 'Guinea',
    flag: '🇬🇳',
  },
  245: {
    name: 'Guinea-Bissau',
    flag: '🇬🇼',
  },
  592: {
    name: 'Guyana',
    flag: '🇬🇾',
  },
  509: {
    name: 'Haiti',
    flag: '🇭🇹',
  },
  504: {
    name: 'Honduras',
    flag: '🇭🇳',
  },
  354: {
    name: 'Iceland',
    flag: '🇮🇸',
  },
  353: {
    name: 'Ireland',
    flag: '🇮🇪',
  },
  972: {
    name: 'Israel',
    flag: '🇮🇱',
  },
  962: {
    name: 'Jordan',
    flag: '🇯🇴',
  },
  254: {
    name: 'Kenya',
    flag: '🇰🇪',
  },
  686: {
    name: 'Kiribati',
    flag: '🇰🇮',
  },
  965: {
    name: 'Kuwait',
    flag: '🇰🇼',
  },
  996: {
    name: 'Kyrgyzstan',
    flag: '🇰🇬',
  },
  856: {
    name: 'Laos',
    flag: '🇱🇦',
  },
  371: {
    name: 'Latvia',
    flag: '🇱🇻',
  },
  961: {
    name: 'Lebanon',
    flag: '🇱🇧',
  },
  266: {
    name: 'Lesotho',
    flag: '🇱🇸',
  },
  231: {
    name: 'Liberia',
    flag: '🇱🇷',
  },
  218: {
    name: 'Libya',
    flag: '🇱🇾',
  },
  423: {
    name: 'Liechtenstein',
    flag: '🇱🇮',
  },
  370: {
    name: 'Lithuania',
    flag: '🇱🇹',
  },
  352: {
    name: 'Luxembourg',
    flag: '🇱🇺',
  },
  261: {
    name: 'Madagascar',
    flag: '🇲🇬',
  },
  265: {
    name: 'Malawi',
    flag: '🇲🇼',
  },
  960: {
    name: 'Maldives',
    flag: '🇲🇻',
  },
  223: {
    name: 'Mali',
    flag: '🇲🇱',
  },
  356: {
    name: 'Malta',
    flag: '🇲🇹',
  },
  692: {
    name: 'Marshall Islands',
    flag: '🇲🇭',
  },
  222: {
    name: 'Mauritania',
    flag: '🇲🇷',
  },
  230: {
    name: 'Mauritius',
    flag: '🇲🇺',
  },
  262: {
    name: 'Mayotte / Réunion',
    flag: '🇾🇹',
  },
  373: {
    name: 'Moldova',
    flag: '🇲🇩',
  },
  377: {
    name: 'Monaco',
    flag: '🇲🇨',
  },
  976: {
    name: 'Mongolia',
    flag: '🇲🇳',
  },
  382: {
    name: 'Montenegro',
    flag: '🇲🇪',
  },
  212: {
    name: 'Morocco',
    flag: '🇲🇦',
  },
  258: {
    name: 'Mozambique',
    flag: '🇲🇿',
  },
  264: {
    name: 'Namibia',
    flag: '🇳🇦',
  },
  674: {
    name: 'Nauru',
    flag: '🇳🇷',
  },
  977: {
    name: 'Nepal',
    flag: '🇳🇵',
  },
  687: {
    name: 'New Caledonia',
    flag: '🇳🇨',
  },
  505: {
    name: 'Nicaragua',
    flag: '🇳🇮',
  },
  227: {
    name: 'Niger',
    flag: '🇳🇪',
  },
  234: {
    name: 'Nigeria',
    flag: '🇳🇬',
  },
  683: {
    name: 'Niue',
    flag: '🇳🇺',
  },
  968: {
    name: 'Oman',
    flag: '🇴🇲',
  },
  680: {
    name: 'Palau',
    flag: '🇵🇼',
  },
  970: {
    name: 'Palestine',
    flag: '🇵🇸',
  },
  507: {
    name: 'Panama',
    flag: '🇵🇦',
  },
  675: {
    name: 'Papua New Guinea',
    flag: '🇵🇬',
  },
  595: {
    name: 'Paraguay',
    flag: '🇵🇾',
  },
  974: {
    name: 'Qatar',
    flag: '🇶🇦',
  },
  389: {
    name: 'North Macedonia',
    flag: '🇲🇰',
  },
  250: {
    name: 'Rwanda',
    flag: '🇷🇼',
  },
  685: {
    name: 'Samoa',
    flag: '🇼🇸',
  },
  239: {
    name: 'São Tomé & Príncipe',
    flag: '🇸🇹',
  },
  966: {
    name: 'Saudi Arabia',
    flag: '🇸🇦',
  },
  221: {
    name: 'Senegal',
    flag: '🇸🇳',
  },
  381: {
    name: 'Serbia',
    flag: '🇷🇸',
  },
  248: {
    name: 'Seychelles',
    flag: '🇸🇨',
  },
  232: {
    name: 'Sierra Leone',
    flag: '🇸🇱',
  },
  421: {
    name: 'Slovakia',
    flag: '🇸🇰',
  },
  386: {
    name: 'Slovenia',
    flag: '🇸🇮',
  },
  677: {
    name: 'Solomon Islands',
    flag: '🇸🇧',
  },
  252: {
    name: 'Somalia',
    flag: '🇸🇴',
  },
  211: {
    name: 'South Sudan',
    flag: '🇸🇸',
  },
  249: {
    name: 'Sudan',
    flag: '🇸🇩',
  },
  597: {
    name: 'Suriname',
    flag: '🇸🇷',
  },
  963: {
    name: 'Syria',
    flag: '🇸🇾',
  },
  992: {
    name: 'Tajikistan',
    flag: '🇹🇯',
  },
  255: {
    name: 'Tanzania',
    flag: '🇹🇿',
  },
  670: {
    name: 'Timor-Leste',
    flag: '🇹🇱',
  },
  228: {
    name: 'Togo',
    flag: '🇹🇬',
  },
  676: {
    name: 'Tonga',
    flag: '🇹🇴',
  },
  216: {
    name: 'Tunisia',
    flag: '🇹🇳',
  },
  993: {
    name: 'Turkmenistan',
    flag: '🇹🇲',
  },
  688: {
    name: 'Tuvalu',
    flag: '🇹🇻',
  },
  256: {
    name: 'Uganda',
    flag: '🇺🇬',
  },
  380: {
    name: 'Ukraine',
    flag: '🇺🇦',
  },
  971: {
    name: 'United Arab Emirates',
    flag: '🇦🇪',
  },
  598: {
    name: 'Uruguay',
    flag: '🇺🇾',
  },
  998: {
    name: 'Uzbekistan',
    flag: '🇺🇿',
  },
  678: {
    name: 'Vanuatu',
    flag: '🇻🇺',
  },
  967: {
    name: 'Yemen',
    flag: '🇾🇪',
  },
  260: {
    name: 'Zambia',
    flag: '🇿🇲',
  },
  263: {
    name: 'Zimbabwe',
    flag: '🇿🇼',
  },
  // 2-digit
  20: {
    name: 'Egypt',
    flag: '🇪🇬',
  },
  27: {
    name: 'South Africa',
    flag: '🇿🇦',
  },
  30: {
    name: 'Greece',
    flag: '🇬🇷',
  },
  31: {
    name: 'Netherlands',
    flag: '🇳🇱',
  },
  32: {
    name: 'Belgium',
    flag: '🇧🇪',
  },
  33: {
    name: 'France',
    flag: '🇫🇷',
  },
  34: {
    name: 'Spain',
    flag: '🇪🇸',
  },
  36: {
    name: 'Hungary',
    flag: '🇭🇺',
  },
  39: {
    name: 'Italy',
    flag: '🇮🇹',
  },
  40: {
    name: 'Romania',
    flag: '🇷🇴',
  },
  41: {
    name: 'Switzerland',
    flag: '🇨🇭',
  },
  43: {
    name: 'Austria',
    flag: '🇦🇹',
  },
  44: {
    name: 'United Kingdom',
    flag: '🇬🇧',
  },
  45: {
    name: 'Denmark',
    flag: '🇩🇰',
  },
  46: {
    name: 'Sweden',
    flag: '🇸🇪',
  },
  47: {
    name: 'Norway',
    flag: '🇳🇴',
  },
  48: {
    name: 'Poland',
    flag: '🇵🇱',
  },
  49: {
    name: 'Germany',
    flag: '🇩🇪',
  },
  51: {
    name: 'Peru',
    flag: '🇵🇪',
  },
  52: {
    name: 'Mexico',
    flag: '🇲🇽',
  },
  53: {
    name: 'Cuba',
    flag: '🇨🇺',
  },
  54: {
    name: 'Argentina',
    flag: '🇦🇷',
  },
  55: {
    name: 'Brazil',
    flag: '🇧🇷',
  },
  56: {
    name: 'Chile',
    flag: '🇨🇱',
  },
  57: {
    name: 'Colombia',
    flag: '🇨🇴',
  },
  58: {
    name: 'Venezuela',
    flag: '🇻🇪',
  },
  60: {
    name: 'Malaysia',
    flag: '🇲🇾',
  },
  61: {
    name: 'Australia',
    flag: '🇦🇺',
  },
  62: {
    name: 'Indonesia',
    flag: '🇮🇩',
  },
  63: {
    name: 'Philippines',
    flag: '🇵🇭',
  },
  64: {
    name: 'New Zealand',
    flag: '🇳🇿',
  },
  65: {
    name: 'Singapore',
    flag: '🇸🇬',
  },
  66: {
    name: 'Thailand',
    flag: '🇹🇭',
  },
  81: {
    name: 'Japan',
    flag: '🇯🇵',
  },
  82: {
    name: 'South Korea',
    flag: '🇰🇷',
  },
  84: {
    name: 'Vietnam',
    flag: '🇻🇳',
  },
  86: {
    name: 'China',
    flag: '🇨🇳',
  },
  90: {
    name: 'Turkey',
    flag: '🇹🇷',
  },
  91: {
    name: 'India',
    flag: '🇮🇳',
  },
  92: {
    name: 'Pakistan',
    flag: '🇵🇰',
  },
  93: {
    name: 'Afghanistan',
    flag: '🇦🇫',
  },
  94: {
    name: 'Sri Lanka',
    flag: '🇱🇰',
  },
  95: {
    name: 'Myanmar',
    flag: '🇲🇲',
  },
  98: {
    name: 'Iran',
    flag: '🇮🇷',
  },
  // 1-digit
  1: {
    name: 'USA / Canada',
    flag: '🇺🇸',
  },
  7: {
    name: 'Russia / Kazakhstan',
    flag: '🇷🇺',
  },
};

function detectCountry(num) {
  for (const len of [3, 2, 1]) {
    const prefix = num.substring(0, len);
    if (COUNTRY_CODES[prefix]) {
      return {
        dialCode: prefix,
        local: num.substring(len),
        country: COUNTRY_CODES[prefix],
      };
    }
  }
  return null;
}

// utility commands

const commands = [
  // ---- .pinmsg (pinm) ----
  {
    name: 'pinmsg',
    aliases: ['pinm', 'pinmessage', 'pinquoted'],
    description: 'Pin a quoted message in a chat or group',
    usage: '.pinmsg [24h|7d|30d] (reply to a message)',
    async execute(sock, msg, args, extra) {
      const jid = extra.from;
      const raw = (args[0] || '').toLowerCase();
      if (raw && !DURATIONS[raw]) {
        return extra.reply(
          `❌ Unknown duration *${args[0]}*.\n\n` +
            '*Usage:* reply to a message with one of:\n' +
            '  _.pinmsg 24h_ → pin for 24 hours\n' +
            '  _.pinmsg 7d_ → pin for 7 days\n' +
            '  _.pinmsg 30d_ → pin for 30 days\n' +
            '  _.pinmsg_ → 7 days by default',
        );
      }
      const duration = DURATIONS[raw || '7d'];
      const quotedKey = await getQuotedKey(sock, msg, jid);
      if (!quotedKey) return extra.reply(NO_QUOTE('pinned'));
      await extra.react('📌');
      try {
        await sock.sendMessage(jid, {
          pin: quotedKey,
          type: 1,
          // PIN_FOR_ALL
          time: duration.seconds,
        });
        await extra.react('✅');
        await extra.reply(
          `📌 *Message Pinned*\n\n` +
            `Duration: *${duration.label}*\n\n` +
            '_Reply to it with_ *.unpinmsg* _to remove the pin._',
        );
      } catch (err) {
        console.error('[pinmsg]', err.message);
        await extra.react('❌');
        const admin = jid.endsWith('@g.us') ? ' Make sure the bot is an admin in this group.' : '';
        await extra.reply(`❌ Failed to pin message.${admin}\n\n_${err.message}_`);
      }
    },
  },

  // ---- .unpinmsg (unpi) ----
  {
    name: 'unpinmsg',
    aliases: ['unpi', 'unpinmessage', 'unpinquoted'],
    description: 'Unpin a quoted message in a chat or group',
    usage: '.unpinmsg (reply to the pinned message)',
    async execute(sock, msg, args, extra) {
      const jid = extra.from;
      const quotedKey = await getQuotedKey(sock, msg, jid);
      if (!quotedKey) return extra.reply(NO_QUOTE('unpinned'));
      await extra.react('📌');
      try {
        await sock.sendMessage(jid, {
          pin: quotedKey,
          type: 2,
          // UNPIN_FOR_ALL
          time: 0,
        });
        await extra.react('✅');
        await extra.reply(
          '📌 *Message Unpinned*\n\n' +
            'The message is no longer pinned in this chat.\n\n' +
            '_Reply to a message with_ *.pinmsg* _to pin it again._',
        );
      } catch (err) {
        console.error('[unpinmsg]', err.message);
        await extra.react('❌');
        const admin = jid.endsWith('@g.us') ? ' Make sure the bot is an admin in this group.' : '';
        await extra.reply(`❌ Failed to unpin message.${admin}\n\n_${err.message}_`);
      }
    },
  },

  // ---- .translate2 (tr2) ----
  {
    name: 'translate2',
    aliases: ['tr2', 'trt2', 'translator2'],
    description: 'Translate text with source→target language note',
    usage: '.translate2 <lang> (reply) | .translate2 <text> <lang>',
    async execute(sock, msg, args) {
      try {
        const chatId = msg.key.remoteJid;
        await sock.sendPresenceUpdate('composing', chatId);
        let textToTranslate = '';
        let targetLang = '';
        const quotedMessage = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (quotedMessage) {
          // Replying to a message — all args = target lang
          textToTranslate =
            quotedMessage.conversation ||
            quotedMessage.extendedTextMessage?.text ||
            quotedMessage.imageMessage?.caption ||
            quotedMessage.videoMessage?.caption ||
            '';
          targetLang = args.join(' ').trim() || 'en';
        } else {
          // Direct: .translate2 <text> <lang>  OR  .translate2 <text>  (→ en)
          if (args.length < 1) {
            return await sock.sendMessage(
              chatId,
              {
                text:
                  `*TRANSLATOR 2*\n\n` +
                  `*Usage:*\n` +
                  `• Reply to a message: _.translate2 <lang>_\n` +
                  `• Direct: _.translate2 <text> <lang>_\n` +
                  `• No lang = defaults to English\n\n` +
                  `*Examples:*\n` +
                  `_.trt2 Bonjour fr_  →  translates to French\n` +
                  `_.trt2 Hello_  →  translates to English\n\n` +
                  `*Common codes:* en es fr de it pt ru ja ko zh ar hi sw`,
              },
              {
                quoted: msg,
              },
            );
          }
          // Detect if last arg is a lang code (2-5 chars, letters only)
          const lastArg = args[args.length - 1];
          const isLangCode = /^[a-zA-Z]{2,5}$/.test(lastArg) && args.length >= 2;
          if (isLangCode) {
            targetLang = lastArg.toLowerCase();
            textToTranslate = args.slice(0, -1).join(' ');
          } else {
            // No lang code provided — default to English
            targetLang = 'en';
            textToTranslate = args.join(' ');
          }
        }
        if (!textToTranslate.trim()) {
          return await sock.sendMessage(
            chatId,
            {
              text: '❌ No text to translate.',
            },
            {
              quoted: msg,
            },
          );
        }
        // ── Translation with 3-API fallback ──────────────────────────────

        let translatedText = null;
        let detectedLang = null;
        // API 1 — Google Translate (unofficial)
        try {
          const res = await getFetch()(
            `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&ld&q=${encodeURIComponent(textToTranslate)}`,
          );
          if (res.ok) {
            const data = await res.json();
            if (data?.[0]?.[0]?.[0]) {
              translatedText = data[0].map((s) => s?.[0] || '').join('');
              detectedLang = data?.[2] || null;
            }
          }
        } catch {
          /* fall through */
        }
        // API 2 — MyMemory
        if (!translatedText) {
          try {
            const res = await getFetch()(
              `https://api.mymemory.translated.net/get?q=${encodeURIComponent(textToTranslate)}&langpair=auto|${targetLang}`,
            );
            if (res.ok) {
              const data = await res.json();
              if (data?.responseData?.translatedText) {
                translatedText = data.responseData.translatedText;
                // MyMemory returns "XX|YY" in langpair
                const lp = data?.responseData?.detectedLanguage;
                if (lp) detectedLang = lp.split('|')[0].toLowerCase();
              }
            }
          } catch {
            /* fall through */
          }
        }
        // API 3 — dreaded.site
        if (!translatedText) {
          try {
            const res = await getFetch()(
              `https://api.dreaded.site/api/translate?text=${encodeURIComponent(textToTranslate)}&lang=${targetLang}`,
            );
            if (res.ok) {
              const data = await res.json();
              if (data?.translated) translatedText = data.translated;
            }
          } catch {
            /* all failed */
          }
        }
        if (!translatedText) {
          return await sock.sendMessage(
            chatId,
            {
              text: '❌ Translation failed. Please try again later.',
            },
            {
              quoted: msg,
            },
          );
        }
        // ── Build reply ───────────────────────────────────────────────────

        const fromLabel = getLangName(detectedLang);
        const toLabel = getLangName(targetLang);
        const reply = `${translatedText}\n\n` + `_(${fromLabel} → ${toLabel})_`;
        await sock.sendMessage(
          chatId,
          {
            text: reply,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('❌ Error in translate2 command:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: '❌ Failed to translate. Please try again later.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .wame ----
  {
    name: 'wame',
    aliases: ['walink', 'whatslink', 'openwa', 'chatlink'],
    description: 'Generate a wa.me link from a quoted message, phone number, or WhatsApp username',
    usage: '.wame (reply to a message) | .wame <number> | .wame @username',
    async execute(sock, msg, args, extra) {
      try {
        let rawNumber = null;
        let source = null;
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const quoted = ctx?.quotedMessage;
        // WhatsApp username links use wa.me/<username> and do not require
        // the private phone number. Accept either `@username` or `username`.
        const usernameInput = args.join('').trim().replace(/^@/, '');
        if (/[A-Za-z]/.test(usernameInput) && /^[A-Za-z0-9._-]{1,64}$/.test(usernameInput)) {
          const usernameLink = `https://wa.me/${encodeURIComponent(usernameInput)}`;
          return sock.sendMessage(
            extra.from,
            {
              text: `🔗 *WhatsApp Username Link*\n\n👤 *Username:* @${usernameInput}\n🌐 *Link:* ${usernameLink}`,
            },
            {
              quoted: msg,
            },
          );
        }
        // ── 1. Quoted message sender JID (handles :xx suffix and @lid) ────
        if (quoted && (ctx?.participant || ctx?.participantAlt || ctx?.participantPn)) {
          const quotedJid = ctx.participant || ctx.participantAlt || ctx.participantPn;
          const altJid =
            quotedJid === ctx.participant
              ? ctx.participantAlt || ctx.participantPn
              : ctx.participant || ctx.participantAlt || ctx.participantPn;
          const chatJid = msg.key?.remoteJid;
          rawNumber = await jidToNumber(sock, quotedJid, {
            alt: altJid,
            groupJid: String(chatJid || '').endsWith('@g.us') ? chatJid : null,
            groupMetadata: extra.groupMetadata,
          });
          if (rawNumber) source = 'quoted sender';
        }
        // ── 2. Phone number inside quoted message text ────────────────────
        if (!rawNumber && quoted) {
          const quotedText =
            quoted.conversation ||
            quoted.extendedTextMessage?.text ||
            quoted.imageMessage?.caption ||
            quoted.videoMessage?.caption ||
            quoted.documentMessage?.caption ||
            '';
          const match = quotedText.match(/\+?(\d[\d\s\-().]{6,}\d)/);
          if (match) {
            rawNumber = match[1].replace(/\D/g, '');
            source = 'text in quoted message';
          }
        }
        // ── 3. Args fallback: .wame 254712345678 ─────────────────────────
        if (!rawNumber && args.length > 0) {
          rawNumber = args.join('').replace(/\D/g, '');
          source = 'provided number';
        }
        // ── Nothing found ─────────────────────────────────────────────────
        if (!rawNumber || rawNumber.length < 7) {
          return extra.reply(
            '❌ No phone number found. If the person uses a WhatsApp username, enter it directly.\n\n' +
              '*Usage:*\n' +
              '• Reply to any message → `.wame`\n' +
              '• Direct number → `.wame 254712345678`\n' +
              '• WhatsApp username → `.wame @username`',
          );
        }
        // ── Detect country and build output ───────────────────────────────
        const info = detectCountry(rawNumber);
        const link = `https://wa.me/${rawNumber}`;
        let text = `🔗 *WhatsApp Link*\n\n`;
        if (info) {
          text += `${info.country.flag} *Country:* ${info.country.name}\n`;
          text += `📞 *Dial Code:* +${info.dialCode}\n`;
          text += `🔢 *Local Number:* ${info.local}\n`;
          text += `📱 *Full Number:* +${rawNumber}\n`;
        } else {
          text += `📱 *Number:* +${rawNumber}\n`;
        }
        text += `🌐 *Link:* ${link}\n\n`;
        text += `_Source: ${source}_`;
        await sock.sendMessage(
          extra.from,
          {
            text,
          },
          {
            quoted: msg,
          },
        );
      } catch (err) {
        console.error('[wame] error:', err);
        await extra.reply(`❌ Error: ${err.message}`);
      }
    },
  },

  // ---- .weather (w) ----
  {
    name: 'weather',
    aliases: ['w', 'clima', 'forecast'],
    description: 'Get weather for a city',
    usage: '.weather <city>',
    async execute(sock, msg, args, extra) {
      try {
        if (args.length === 0) {
          return extra.reply('❌ Please provide a city name!\nExample: .weather London');
        }
        const city = args.join(' ');
        // Key comes from the environment only — never hardcode it in source.
        // The previously committed key must be treated as exposed: rotate/revoke it.
        const apiKey = process.env.OPENWEATHER_API_KEY;
        if (!apiKey) {
          return extra.reply(
            '❌ Weather is not configured. Ask the owner to set OPENWEATHER_API_KEY.',
          );
        }
        await sock.sendMessage(extra.from, { react: { text: '⏳', key: msg.key } });
        const { data: w } = await axios.get(
          `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`,
        );
        // Wind direction from degrees
        const getWindDir = (deg) => {
          const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          return dirs[Math.round(deg / 45) % 8];
        };
        // Sunrise & sunset formatting
        const formatTime = (unix) => {
          const d = new Date(unix * 1000);
          return d.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
        };
        const text =
          `┏━━『 🌤️ *WEATHER INFO* 』━━\n\n` +
          `🏙️ *City:* ${w.name}, ${w.sys.country}\n` +
          `🌍 *Coordinates:* ${w.coord.lat}°N, ${w.coord.lon}°E\n\n` +
          `┃ *Conditions*\n` +
          `☁️ *Weather:* ${w.weather[0].main}\n` +
          `📋 *Description:* ${w.weather[0].description.charAt(0).toUpperCase() + w.weather[0].description.slice(1)}\n\n` +
          `┃ *Temperature*\n` +
          `🌡️ *Temp:* ${w.main.temp}°C\n` +
          `🔥 *Feels Like:* ${w.main.feels_like}°C\n` +
          `⬆️ *Max:* ${w.main.temp_max}°C\n` +
          `⬇️ *Min:* ${w.main.temp_min}°C\n\n` +
          `┃ *Atmosphere*\n` +
          `💧 *Humidity:* ${w.main.humidity}%\n` +
          `🌬️ *Wind:* ${w.wind.speed} m/s ${getWindDir(w.wind.deg)}\n` +
          `👁️ *Visibility:* ${(w.visibility / 1000).toFixed(1)} km\n` +
          `🔵 *Pressure:* ${w.main.pressure} hPa\n\n` +
          `┃ *Sun*\n` +
          `🌅 *Sunrise:* ${formatTime(w.sys.sunrise)}\n` +
          `🌇 *Sunset:* ${formatTime(w.sys.sunset)}\n\n` +
          `┗━━━━━━━━━━━━━━━━`;
        await sock.sendMessage(extra.from, { react: { text: '✅', key: msg.key } });
        await sendButtons(
          sock,
          extra.from,
          {
            text,
            footer: `> Powered by ${database.getBotSetting('botName')}`,
            buttons: [
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '🌍 Full Forecast',
                  url: `https://openweathermap.org/city/${w.id}`,
                }),
              },
              {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                  display_text: '📋 Copy City Name',
                  copy_code: `${w.name}, ${w.sys.country}`,
                }),
              },
            ],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('WEATHER ERROR:', error);
        await sock.sendMessage(extra.from, { react: { text: '❌', key: msg.key } });
        if (error.response?.status === 404) {
          await extra.reply(
            `❌ City *"${args.join(' ')}"* not found!\nCheck the spelling and try again.`,
          );
        } else if (error.response?.status === 401) {
          await extra.reply('❌ Invalid API key!');
        } else {
          await extra.reply('❌ Failed to fetch weather: ' + (error.message || 'Unknown error'));
        }
      }
    },
  },
];
