// commands/reaction/reaction.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

// Helpers for reactions commands (58 commands)

function createReactionExecute(api) {
  return async (sock, msg, args, extra) => {
    await fetchReactionImage({
      sock,
      msg,
      extra,
      command: api,
    });
  };
}

// ─── File type checks ───────────────────────────────────────────
const isGif = (buf) => buf.length > 6 && buf.slice(0, 4).toString('ascii') === 'GIF8';

const isMp4 = (buf) => buf.length > 12 && buf.slice(4, 8).toString('ascii') === 'ftyp';

// ─── GIF → MP4 (so WhatsApp plays it as an animated GIF) ────────
const gifToMp4 = (gifBuffer) =>
  new Promise((resolve, reject) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const input = path.join(os.tmpdir(), `${id}.gif`);
    const output = path.join(os.tmpdir(), `${id}.mp4`);
    const cleanup = () => {
      try {
        fs.unlinkSync(input);
      } catch (_) {}
      try {
        fs.unlinkSync(output);
      } catch (_) {}
    };
    fs.writeFileSync(input, gifBuffer);
    execFile(
      'ffmpeg',
      [
        '-y',
        '-i',
        input,
        '-movflags',
        'faststart',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-an',
        output,
      ],
      {
        timeout: 30000,
      },
      (err) => {
        if (err) {
          cleanup();
          return reject(err);
        }
        try {
          const mp4 = fs.readFileSync(output);
          cleanup();
          resolve(mp4);
        } catch (e) {
          cleanup();
          reject(e);
        }
      },
    );
  });

// ─── Sources ────────────────────────────────────────────────────
// Live GIF endpoints from https://nekos.best/api/v2/endpoints (png-only ones excluded)
const NEKOS_ENDPOINTS = new Set([
  'angry',
  'baka',
  'bite',
  'bleh',
  'blowkiss',
  'blush',
  'bonk',
  'bored',
  'carry',
  'clap',
  'confused',
  'cry',
  'cuddle',
  'dance',
  'facepalm',
  'feed',
  'handhold',
  'handshake',
  'happy',
  'highfive',
  'hug',
  'kabedon',
  'kick',
  'kiss',
  'lappillow',
  'laugh',
  'lurk',
  'nod',
  'nom',
  'nope',
  'nya',
  'pat',
  'peck',
  'poke',
  'pout',
  'punch',
  'run',
  'salute',
  'shake',
  'shocked',
  'shoot',
  'shrug',
  'sip',
  'slap',
  'sleep',
  'smile',
  'smug',
  'spin',
  'stare',
  'tableflip',
  'teehee',
  'think',
  'thumbsup',
  'tickle',
  'wag',
  'wave',
  'wink',
  'yawn',
  'yeet',
]);

const NEKOS_NAME_MAP = {
  thinking: 'think',
  kick3: 'kick',
  surprised: 'shocked',
};

const KNIGHT_API = 'https://knightbotapi.stream/api/gif';

const KNIGHT_KEY = 'knight';

// The 29 types KnightBot's /api/gif supports
const KNIGHT_TYPES = new Set([
  'angry',
  'bite',
  'blush',
  'bonk',
  'bored',
  'confused',
  'cry',
  'cuddle',
  'dance',
  'facepalm',
  'feed',
  'handhold',
  'happy',
  'highfive',
  'hug',
  'kiss',
  'laugh',
  'pat',
  'poke',
  'punch',
  'shrug',
  'sleep',
  'slap',
  'smile',
  'smug',
  'tickle',
  'wave',
  'wink',
  'yeet',
]);

const fromKnight = async (apiName) => {
  if (!KNIGHT_TYPES.has(apiName)) return null;
  try {
    const { data } = await axios.get(KNIGHT_API, {
      params: {
        apikey: KNIGHT_KEY,
        type: apiName,
      },
      timeout: 15000,
    });
    if (data?.success === false) return null;
    return data?.result?.url || data?.result?.image || null;
  } catch (_) {
    return null;
  }
};

const fromNekos = async (apiName) => {
  if (!NEKOS_ENDPOINTS.has(apiName)) return null;
  try {
    const { data } = await axios.get(`https://nekos.best/api/v2/${apiName}`, {
      timeout: 15000,
    });
    return data?.results?.[0]?.url || null;
  } catch (_) {
    return null;
  }
};

const fromWaifu = async (command) => {
  try {
    const { data } = await axios.get(`https://api.waifu.pics/sfw/${command}`, {
      timeout: 15000,
    });
    return data?.url || null;
  } catch (_) {
    return null;
  }
};

// ─── De-duplication: never repeat the same GIF back-to-back ─────
const RECENT_LIMIT = 15;

// remembered URLs per command
const MAX_ROLLS = 4;

// re-fetch attempts when a repeat comes back
const recentUrls = new Map();

const isRecent = (command, url) => recentUrls.get(command)?.includes(url) || false;

const remember = (command, url) => {
  const list = recentUrls.get(command) || [];
  list.push(url);
  while (list.length > RECENT_LIMIT) list.shift();
  recentUrls.set(command, list);
};

// One pass over the sources (KnightBot → nekos.best → waifu.pics).
// Returns the first URL not seen recently, or a repeat if every source repeated.
const getImageUrl = async (command) => {
  const apiName = NEKOS_NAME_MAP[command] || command;
  // KnightBot and nekos.best share many types, so randomise which goes first.
  // That mixes both GIF pools; the other one is still the fallback.
  const pool = [() => fromKnight(apiName), () => fromNekos(apiName)];
  if (Math.random() < 0.5) pool.reverse();
  const sources = [...pool, () => fromWaifu(command)];
  let repeat = null;
  for (const source of sources) {
    const url = await source();
    if (!url) continue;
    if (!isRecent(command, url)) return url;
    repeat = repeat || url;
  }
  return repeat;
};

// Re-rolls until a fresh GIF comes back (or attempts run out)
const pickFreshUrl = async (command) => {
  let lastRepeat = null;
  for (let i = 0; i < MAX_ROLLS; i++) {
    const url = await getImageUrl(command);
    if (!url) break;
    // no source returned anything
    if (!isRecent(command, url)) return url;
    // fresh
    lastRepeat = url;
  }
  return lastRepeat;
};

// ─── Main sender ────────────────────────────────────────────────
const fetchReactionImage = async ({ sock, msg, extra, command }) => {
  const from = extra.from || msg.key.remoteJid;
  try {
    const imageUrl = await pickFreshUrl(command);
    if (!imageUrl) throw new Error('No image URL returned from any source');
    remember(command, imageUrl);
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 20000,
    });
    const buffer = Buffer.from(response.data);
    const label = command.replace(/[0-9]/g, '').replace(/_/g, ' ');
    const caption = `_${label.charAt(0).toUpperCase() + label.slice(1)}_`;
    // GIF / MP4 results are always sent as a looping video (gifPlayback)
    if (isGif(buffer) || isMp4(buffer)) {
      try {
        const mp4 = isMp4(buffer) ? buffer : await gifToMp4(buffer);
        await sock.sendMessage(
          from,
          {
            video: mp4,
            gifPlayback: true,
            mimetype: 'video/mp4',
            caption,
          },
          {
            quoted: msg,
          },
        );
        return;
      } catch (_) {
        // ffmpeg missing or conversion failed, fall through to image
      }
    }
    // Last resort (still pictures, or ffmpeg unavailable)
    await sock.sendMessage(
      from,
      {
        image: buffer,
        caption,
      },
      {
        quoted: msg,
      },
    );
  } catch (error) {
    await extra.reply(global.mess?.error || '❌ Failed to fetch reaction image.');
  }
};


// reaction commands

const commands = [
  // ---- .kiss ----
  {
    name: 'kiss',
    aliases: ['kissgif', 'kissreact', 'gifkiss'],
    description: 'Send a kiss reaction GIF',
    usage: '.kiss',
    command: ['kiss', 'cium', 'beso'],
    execute: createReactionExecute('kiss'),
  },

  // ---- .cry ----
  {
    name: 'cry',
    aliases: ['crygif', 'cryreact', 'gifcry'],
    description: 'Send a cry reaction GIF',
    usage: '.cry',
    command: ['cry'],
    execute: createReactionExecute('cry'),
  },

  // ---- .blush (blu) ----
  {
    name: 'blush',
    aliases: ['blu', 'blushgif', 'blushreact'],
    description: 'Send a blush reaction GIF',
    usage: '.blush',
    command: ['blush'],
    execute: createReactionExecute('blush'),
  },

  // ---- .dance (dan) ----
  {
    name: 'dance',
    aliases: ['dan', 'dancegif', 'dancereact'],
    description: 'Send a dance reaction GIF',
    usage: '.dance',
    command: ['dance'],
    execute: createReactionExecute('dance'),
  },

  // ---- .killgif (kll) ----
  {
    name: 'killgif',
    aliases: ['kll', 'killgifgif', 'killgifreact'],
    description: 'Send a kill reaction GIF',
    usage: '.killgif',
    command: ['killgif'],
    execute: createReactionExecute('kill'),
  },

  // ---- .hug ----
  {
    name: 'hug',
    aliases: ['huggif', 'hugreact', 'gifhug'],
    description: 'Send a hug reaction GIF',
    usage: '.hug',
    command: ['hug'],
    execute: createReactionExecute('hug'),
  },

  // ---- .kickgif (kg) ----
  {
    name: 'kickgif',
    aliases: ['kg', 'kickgifgif', 'kickgifreact'],
    description: 'Send a kick reaction GIF',
    usage: '.kickgif',
    command: ['kickgif', 'kick3'],
    execute: createReactionExecute('kick'),
  },

  // ---- .slap ----
  {
    name: 'slap',
    aliases: ['slapgif', 'slapreact', 'gifslap'],
    description: 'Send a slap reaction GIF',
    usage: '.slap',
    command: ['slap'],
    execute: createReactionExecute('slap'),
  },

  // ---- .happy (hap) ----
  {
    name: 'happy',
    aliases: ['hap', 'happygif', 'happyreact'],
    description: 'Send a happy reaction GIF',
    usage: '.happy',
    command: ['happy'],
    execute: createReactionExecute('happy'),
  },

  // ---- .bully (bul) ----
  {
    name: 'bully',
    aliases: ['bul', 'bullygif', 'bullyreact'],
    description: 'Send a bully reaction GIF',
    usage: '.bully',
    command: ['bully'],
    execute: createReactionExecute('bully'),
  },

  // ---- .pat ----
  {
    name: 'pat',
    aliases: ['patgif', 'patreact', 'gifpat'],
    description: 'Send a head pat reaction GIF',
    usage: '.pat',
    command: ['pat', 'headpat'],
    execute: createReactionExecute('pat'),
  },

  // ---- .wink ----
  {
    name: 'wink',
    aliases: ['winkgif', 'winkreact', 'gifwink'],
    description: 'Send a wink reaction GIF',
    usage: '.wink',
    command: ['wink'],
    execute: createReactionExecute('wink'),
  },

  // ---- .poke ----
  {
    name: 'poke',
    aliases: ['pokegif', 'pokereact', 'gifpoke'],
    description: 'Send a poke reaction GIF',
    usage: '.poke',
    command: ['poke'],
    execute: createReactionExecute('poke'),
  },

  // ---- .cuddle (cud) ----
  {
    name: 'cuddle',
    aliases: ['cud', 'cuddlegif', 'cuddlereact'],
    description: 'Send a cuddle reaction GIF',
    usage: '.cuddle',
    command: ['cuddle'],
    execute: createReactionExecute('cuddle'),
  },

  // ---- .highfive (hig) ----
  {
    name: 'highfive',
    aliases: ['hig', 'highfivegif', 'highfivereact'],
    description: 'Send a high five reaction GIF',
    usage: '.highfive',
    command: ['highfive', 'hi5'],
    execute: createReactionExecute('highfive'),
  },

  // ---- .smile (smil) ----
  {
    name: 'smile',
    aliases: ['smil', 'smilegif', 'smilereact'],
    description: 'Send a smile reaction GIF',
    usage: '.smile',
    command: ['smile'],
    execute: createReactionExecute('smile'),
  },

  // ---- .wave ----
  {
    name: 'wave',
    aliases: ['wavegif', 'wavereact', 'gifwave'],
    description: 'Send a wave reaction GIF',
    usage: '.wave',
    command: ['wave'],
    execute: createReactionExecute('wave'),
  },

  // ---- .bite ----
  {
    name: 'bite',
    aliases: ['bitegif', 'bitereact', 'gifbite'],
    description: 'Send a bite reaction GIF',
    usage: '.bite',
    command: ['bite'],
    execute: createReactionExecute('bite'),
  },

  // ---- .lick ----
  {
    name: 'lick',
    aliases: ['lickgif', 'lickreact', 'giflick'],
    description: 'Send a lick reaction GIF',
    usage: '.lick',
    command: ['lick'],
    execute: createReactionExecute('lick'),
  },

  // ---- .bonk ----
  {
    name: 'bonk',
    aliases: ['bonkgif', 'bonkreact', 'gifbonk'],
    description: 'Send a bonk reaction GIF',
    usage: '.bonk',
    command: ['bonk'],
    execute: createReactionExecute('bonk'),
  },

  // ---- .yeet ----
  {
    name: 'yeet',
    aliases: ['yeetgif', 'yeetreact', 'gifyeet'],
    description: 'Send a yeet reaction GIF',
    usage: '.yeet',
    command: ['yeet'],
    execute: createReactionExecute('yeet'),
  },

  // ---- .glomp (glo) ----
  {
    name: 'glomp',
    aliases: ['glo', 'glompgif', 'glompreact'],
    description: 'Send a glomp reaction GIF',
    usage: '.glomp',
    command: ['glomp'],
    execute: createReactionExecute('glomp'),
  },

  // ---- .stab ----
  {
    name: 'stab',
    aliases: ['stabgif', 'stabreact', 'gifstab'],
    description: 'Send a stab reaction GIF',
    usage: '.stab',
    command: ['stab'],
    execute: createReactionExecute('stab'),
  },

  // ---- .nom ----
  {
    name: 'nom',
    aliases: ['nomgif', 'nomreact', 'gifnom'],
    description: 'Send a nom reaction GIF',
    usage: '.nom',
    command: ['nom'],
    execute: createReactionExecute('nom'),
  },

  // ---- .tickle (tic) ----
  {
    name: 'tickle',
    aliases: ['tic', 'ticklegif', 'ticklereact'],
    description: 'Send a tickle reaction GIF',
    usage: '.tickle',
    command: ['tickle'],
    execute: createReactionExecute('tickle'),
  },

  // ---- .throw (thr) ----
  {
    name: 'throw',
    aliases: ['thr', 'throwgif', 'throwreact'],
    description: 'Send a throw reaction GIF',
    usage: '.throw',
    command: ['throw'],
    execute: createReactionExecute('throw'),
  },

  // ---- .facepalm (fac) ----
  {
    name: 'facepalm',
    aliases: ['fac', 'facepalmgif', 'facepalmreact'],
    description: 'Send a facepalm reaction GIF',
    usage: '.facepalm',
    command: ['facepalm'],
    execute: createReactionExecute('facepalm'),
  },

  // ---- .feed ----
  {
    name: 'feed',
    aliases: ['feedgif', 'feedreact', 'giffeed'],
    description: 'Send a feed reaction GIF',
    usage: '.feed',
    command: ['feed'],
    execute: createReactionExecute('feed'),
  },

  // ---- .spank (spa) ----
  {
    name: 'spank',
    aliases: ['spa', 'spankgif', 'spankreact'],
    description: 'Send a spank reaction GIF',
    usage: '.spank',
    command: ['spank'],
    execute: createReactionExecute('spank'),
  },

  // ---- .handhold (han) ----
  {
    name: 'handhold',
    aliases: ['han', 'handholdgif', 'handholdreact'],
    description: 'Send a handhold reaction GIF',
    usage: '.handhold',
    command: ['handhold', 'holdhands'],
    execute: createReactionExecute('handhold'),
  },

  // ---- .shoot (shoo) ----
  {
    name: 'shoot',
    aliases: ['shoo', 'shootgif', 'shootreact'],
    description: 'Send a shoot reaction GIF',
    usage: '.shoot',
    command: ['shoot'],
    execute: createReactionExecute('shoot'),
  },

  // ---- .punch (pun) ----
  {
    name: 'punch',
    aliases: ['pun', 'punchgif', 'punchreact'],
    description: 'Send a punch reaction GIF',
    usage: '.punch',
    command: ['punch'],
    execute: createReactionExecute('punch'),
  },

  // ---- .stare (str) ----
  {
    name: 'stare',
    aliases: ['str', 'staregif', 'starereact'],
    description: 'Send a stare reaction GIF',
    usage: '.stare',
    command: ['stare'],
    execute: createReactionExecute('stare'),
  },

  // ---- .comfort (comf) ----
  {
    name: 'comfort',
    aliases: ['comf', 'comfortgif', 'comfortreact'],
    description: 'Send a comfort reaction GIF',
    usage: '.comfort',
    command: ['comfort'],
    execute: createReactionExecute('comfort'),
  },

  // ---- .boop ----
  {
    name: 'boop',
    aliases: ['boopgif', 'boopreact', 'gifboop'],
    description: 'Send a boop reaction GIF',
    usage: '.boop',
    command: ['boop', 'boopnose'],
    execute: createReactionExecute('boop'),
  },

  // ---- .sleep (sle) ----
  {
    name: 'sleep',
    aliases: ['sle', 'sleepgif', 'sleepreact'],
    description: 'Send a sleep reaction GIF',
    usage: '.sleep',
    command: ['sleep'],
    execute: createReactionExecute('sleep'),
  },

  // ---- .shrug (shr) ----
  {
    name: 'shrug',
    aliases: ['shr', 'shruggif', 'shrugreact'],
    description: 'Send a shrug reaction GIF',
    usage: '.shrug',
    command: ['shrug'],
    execute: createReactionExecute('shrug'),
  },

  // ---- .sip ----
  {
    name: 'sip',
    aliases: ['sipgif', 'sipreact', 'gifsip'],
    description: 'Send a sip reaction GIF',
    usage: '.sip',
    command: ['sip'],
    execute: createReactionExecute('sip'),
  },

  // ---- .clap ----
  {
    name: 'clap',
    aliases: ['clapgif', 'clapreact', 'gifclap'],
    description: 'Send a clap reaction GIF',
    usage: '.clap',
    command: ['clap'],
    execute: createReactionExecute('clap'),
  },

  // ---- .nervous (ner) ----
  {
    name: 'nervous',
    aliases: ['ner', 'nervousgif', 'nervousreact'],
    description: 'Send a nervous reaction GIF',
    usage: '.nervous',
    command: ['nervous'],
    execute: createReactionExecute('nervous'),
  },

  // ---- .scream (scre) ----
  {
    name: 'scream',
    aliases: ['scre', 'screamgif', 'screamreact'],
    description: 'Send a scream reaction GIF',
    usage: '.scream',
    command: ['scream'],
    execute: createReactionExecute('scream'),
  },

  // ---- .pout ----
  {
    name: 'pout',
    aliases: ['poutgif', 'poutreact', 'gifpout'],
    description: 'Send a pout reaction GIF',
    usage: '.pout',
    command: ['pout'],
    execute: createReactionExecute('pout'),
  },

  // ---- .bored (bor) ----
  {
    name: 'bored',
    aliases: ['bor', 'boredgif', 'boredreact'],
    description: 'Send a bored reaction GIF',
    usage: '.bored',
    command: ['bored'],
    execute: createReactionExecute('bored'),
  },

  // ---- .laugh (lau) ----
  {
    name: 'laugh',
    aliases: ['lau', 'laughgif', 'laughreact'],
    description: 'Send a laugh reaction GIF',
    usage: '.laugh',
    command: ['laugh'],
    execute: createReactionExecute('laugh'),
  },

  // ---- .shy ----
  {
    name: 'shy',
    aliases: ['shygif', 'shyreact', 'gifshy'],
    description: 'Send a shy reaction GIF',
    usage: '.shy',
    command: ['shy'],
    execute: createReactionExecute('shy'),
  },

  // ---- .confused (con) ----
  {
    name: 'confused',
    aliases: ['con', 'confusedgif', 'confusedreact'],
    description: 'Send a confused reaction GIF',
    usage: '.confused',
    command: ['confused'],
    execute: createReactionExecute('confused'),
  },

  // ---- .angry (ang) ----
  {
    name: 'angry',
    aliases: ['ang', 'angrygif', 'angryreact'],
    description: 'Send an angry reaction GIF',
    usage: '.angry',
    command: ['angry'],
    execute: createReactionExecute('angry'),
  },

  // ---- .excited (exc) ----
  {
    name: 'excited',
    aliases: ['exc', 'excitedgif', 'excitedreact'],
    description: 'Send an excited reaction GIF',
    usage: '.excited',
    command: ['excited'],
    execute: createReactionExecute('excited'),
  },

  // ---- .fear ----
  {
    name: 'fear',
    aliases: ['feargif', 'fearreact', 'giffear'],
    description: 'Send a fear reaction GIF',
    usage: '.fear',
    command: ['fear'],
    execute: createReactionExecute('fear'),
  },

  // ---- .surprised (sur) ----
  {
    name: 'surprised',
    aliases: ['sur', 'surprisedgif', 'surprisedreact'],
    description: 'Send a surprised reaction GIF',
    usage: '.surprised',
    command: ['surprised'],
    execute: createReactionExecute('surprised'),
  },

  // ---- .thinking (thi) ----
  {
    name: 'thinking',
    aliases: ['thi', 'thinkinggif', 'thinkingreact'],
    description: 'Send a thinking reaction GIF',
    usage: '.thinking',
    command: ['thinking'],
    execute: createReactionExecute('thinking'),
  },

  // ---- .embarrassed (emb) ----
  {
    name: 'embarrassed',
    aliases: ['emb', 'embarrassedgif', 'embarrassedreact'],
    description: 'Send an embarrassed reaction GIF',
    usage: '.embarrassed',
    command: ['embarrassed'],
    execute: createReactionExecute('embarrassed'),
  },

  // ---- .tired (tir) ----
  {
    name: 'tired',
    aliases: ['tir', 'tiredgif', 'tiredreact'],
    description: 'Send a tired reaction GIF',
    usage: '.tired',
    command: ['tired'],
    execute: createReactionExecute('tired'),
  },

  // ---- .sad ----
  {
    name: 'sad',
    aliases: ['sadgif', 'sadreact', 'gifsad'],
    description: 'Send a sad reaction GIF',
    usage: '.sad',
    command: ['sad'],
    execute: createReactionExecute('sad'),
  },

  // ---- .love ----
  {
    name: 'love',
    aliases: ['lovegif', 'lovereact', 'giflove'],
    description: 'Send a love reaction GIF',
    usage: '.love',
    command: ['love'],
    execute: createReactionExecute('love'),
  },

  // ---- .peace (pea) ----
  {
    name: 'peace',
    aliases: ['pea', 'peacegif', 'peacereact'],
    description: 'Send a peace reaction GIF',
    usage: '.peace',
    command: ['peace'],
    execute: createReactionExecute('peace'),
  },

  // ---- .victory (vict) ----
  {
    name: 'victory',
    aliases: ['vict', 'victorygif', 'victoryreact'],
    description: 'Send a victory reaction GIF',
    usage: '.victory',
    command: ['victory', 'victorysign'],
    execute: createReactionExecute('victory'),
  },

  // ---- .point (poi) ----
  {
    name: 'point',
    aliases: ['poi', 'pointgif', 'pointreact'],
    description: 'Send a point reaction GIF',
    usage: '.point',
    command: ['point'],
    execute: createReactionExecute('point'),
  },
];
