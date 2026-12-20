// commands/ephoto360/ephoto360.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

/**
 * Ephoto360 Text Effects
 */

const axios = require('axios');
let _cheerio;
const getCheerio = () => (_cheerio ||= require('cheerio'));
const database = require('../../database');

// Helpers for ephoto360 commands (36 commands)

async function ephoto(url, text) {
  let form = new FormData();
  let gT = await axios.get(url, {
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/105.0.0.0 Safari/537.36',
    },
  });
  let $ = getCheerio().load(gT.data);
  let token = $('input[name=token]').val();
  let build_server = $('input[name=build_server]').val();
  let build_server_id = $('input[name=build_server_id]').val();
  form.append('text[]', text);
  form.append('token', token);
  form.append('build_server', build_server);
  form.append('build_server_id', build_server_id);
  let res = await axios({
    url,
    method: 'POST',
    data: form,
    headers: {
      Accept: '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/105.0.0.0 Safari/537.36',
      cookie: gT.headers['set-cookie']?.join('; '),
      'Content-Type': 'multipart/form-data',
    },
  });
  let $$ = getCheerio().load(res.data);
  let json = JSON.parse($$('input[name=form_value_input]').val());
  json['text[]'] = json.text;
  delete json.text;
  let { data } = await axios.post(
    'https://en.ephoto360.com/effect/create-image',
    new URLSearchParams(json),
    {
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/105.0.0.0 Safari/537.36',
        cookie: gT.headers['set-cookie'].join('; '),
      },
    },
  );
  return build_server + data.image;
}

function createEphotoExecute(name, url) {
  return async function execute(sock, msg, args, extra) {
    const { from, reply } = extra || {};
    const chatId = from || msg.key.remoteJid;
    const text = args.join(' ');
    const prefix = database.getBotSetting('prefix') || '.';
    if (!text) {
      const replyFn =
        reply ||
        ((t) =>
          sock.sendMessage(
            chatId,
            {
              text: t,
            },
            {
              quoted: msg,
            },
          ));
      return replyFn(`*Example: ${prefix}${name} vin*`);
    }
    try {
      const result = await ephoto(url, text);
      await sock.sendMessage(
        chatId,
        {
          image: {
            url: result,
          },
          caption: database.getBotSetting('botName'),
        },
        {
          quoted: msg,
        },
      );
    } catch (err) {
      console.error(`Error in ${name} command:`, err);
      const replyFn =
        reply ||
        ((t) =>
          sock.sendMessage(
            chatId,
            {
              text: t,
            },
            {
              quoted: msg,
            },
          ));
      replyFn('*❌ An error occurred while generating the effect.*');
    }
  };
}

function createEphotoApiExecute(name, buildUrl, waitMsg) {
  return async function execute(sock, msg, args, extra) {
    const { from, reply } = extra || {};
    const chatId = from || msg.key.remoteJid;
    const text = args.join(' ');
    const prefix = database.getBotSetting('prefix') || '.';
    const replyFn =
      reply ||
      ((t) =>
        sock.sendMessage(
          chatId,
          {
            text: t,
          },
          {
            quoted: msg,
          },
        ));
    if (!text) return replyFn(`*Example: ${prefix}${name} vin*`);
    try {
      await replyFn(waitMsg);
      const apiUrl = buildUrl(encodeURIComponent(text));
      await sock.sendMessage(
        chatId,
        {
          image: {
            url: apiUrl,
          },
          caption: database.getBotSetting('botName'),
        },
        {
          quoted: msg,
        },
      );
    } catch (err) {
      console.error(`Error in ${name} command:`, err);
      replyFn('❌ Error generating effect. Please try again later.');
    }
  };
}

// ephoto360 commands

const commands = [
  // ---- .luxurygold (lg) ----
  {
    name: 'luxurygold',
    aliases: ['lg', 'goldtext', 'goldfx', 'luxurygoldeffect'],
    description: 'Create a luxury gold text effect',
    usage: '.luxurygold <text>',
    execute: createEphotoExecute(
      'luxurygold',
      'https://en.ephoto360.com/create-a-luxury-gold-text-effect-online-594.html',
    ),
  },

  // ---- .advancedglow (adg) ----
  {
    name: 'advancedglow',
    aliases: ['adg', 'aglow', 'advancedgloweffect'],
    description: 'Create an advanced glow text effect',
    usage: '.advancedglow <text>',
    execute: createEphotoExecute(
      'advancedglow',
      'https://en.ephoto360.com/advanced-glow-effects-74.html',
    ),
  },

  // ---- .blackpinklogo (bll) ----
  {
    name: 'blackpinklogo',
    aliases: ['bll', 'bplogo', 'blackpinklogoeffect'],
    description: 'Create a Blackpink logo style text',
    usage: '.blackpinklogo <text>',
    execute: createEphotoExecute(
      'blackpinklogo',
      'https://en.ephoto360.com/create-blackpink-logo-online-free-607.html',
    ),
  },

  // ---- .blackpinkstyle (blac) ----
  {
    name: 'blackpinkstyle',
    aliases: ['blac', 'bpstyle', 'blackpinkstyleeffect'],
    description: 'Create a Blackpink style text effect',
    usage: '.blackpinkstyle <text>',
    execute: createEphotoExecute(
      'blackpinkstyle',
      'https://en.ephoto360.com/online-blackpink-style-logo-maker-effect-711.html',
    ),
  },

  // ---- .cartoonstyle (co) ----
  {
    name: 'cartoonstyle',
    aliases: ['co', 'cartoonfx', 'cartoonstyleeffect'],
    description: 'Create a cartoon style graffiti text effect',
    usage: '.cartoonstyle <text>',
    execute: createEphotoExecute(
      'cartoonstyle',
      'https://en.ephoto360.com/create-a-cartoon-style-graffiti-text-effect-online-668.html',
    ),
  },

  // ---- .deadpool (dea) ----
  {
    name: 'deadpool',
    aliases: ['dea', 'deadpoolfx', 'deadpooleffect'],
    description: 'Create a green neon light text effect',
    usage: '.deadpool <text>',
    execute: createEphotoExecute(
      'deadpool',
      'https://en.ephoto360.com/create-light-effects-green-neon-online-429.html',
    ),
  },

  // ---- .effectclouds (ec) ----
  {
    name: 'effectclouds',
    aliases: ['ec', 'cloudsfx', 'effectcloudseffect'],
    description: 'Write text in clouds in the sky',
    usage: '.effectclouds <text>',
    execute: createEphotoExecute(
      'effectclouds',
      'https://en.ephoto360.com/write-text-effect-clouds-in-the-sky-online-619.html',
    ),
  },

  // ---- .flagtext (flt) ----
  {
    name: 'flagtext',
    aliases: ['flt', 'flagfx', 'flagtexteffect'],
    description: 'Create a 3D flag text effect',
    usage: '.flagtext <text>',
    execute: createEphotoExecute(
      'flagtext',
      'https://en.ephoto360.com/nigeria-3d-flag-text-effect-online-free-753.html',
    ),
  },

  // ---- .freecreate (fc) ----
  {
    name: 'freecreate',
    aliases: ['fc', 'freefx', 'freecreateeffect'],
    description: 'Create a 3D hologram text effect',
    usage: '.freecreate <text>',
    execute: createEphotoExecute(
      'freecreate',
      'https://en.ephoto360.com/free-create-a-3d-hologram-text-effect-441.html',
    ),
  },

  // ---- .galaxystyle (gal) ----
  {
    name: 'galaxystyle',
    aliases: ['gal', 'galaxyfx', 'galaxystyleeffect'],
    description: 'Create a galaxy style name logo',
    usage: '.galaxystyle <text>',
    execute: createEphotoExecute(
      'galaxystyle',
      'https://en.ephoto360.com/create-galaxy-style-free-name-logo-438.html',
    ),
  },

  // ---- .galaxywallpaper (gw) ----
  {
    name: 'galaxywallpaper',
    aliases: ['gw', 'galaxywp', 'galaxywallpapereffect'],
    description: 'Create a galaxy wallpaper with your text',
    usage: '.galaxywallpaper <text>',
    execute: createEphotoExecute(
      'galaxywallpaper',
      'https://en.ephoto360.com/create-galaxy-wallpaper-mobile-online-528.html',
    ),
  },

  // ---- .makingneon (mn) ----
  {
    name: 'makingneon',
    aliases: ['mn', 'makeneon', 'makingneoneffect'],
    description: 'Create neon light text with galaxy style',
    usage: '.makingneon <text>',
    execute: createEphotoExecute(
      'makingneon',
      'https://en.ephoto360.com/making-neon-light-text-effect-with-galaxy-style-521.html',
    ),
  },

  // ---- .matrixfx (maf) ----
  {
    name: 'matrixfx',
    aliases: ['maf', 'matrixtext', 'matrixfxeffect'],
    description: 'Create a matrix style text effect',
    usage: '.matrixfx <text>',
    execute: createEphotoExecute(
      'matrixfx',
      'https://en.ephoto360.com/matrix-text-effect-154.html',
    ),
  },

  // ---- .royaltext (rt) ----
  {
    name: 'royaltext',
    aliases: ['rt', 'royalfx', 'royaltexteffect'],
    description: 'Create a royal text effect',
    usage: '.royaltext <text>',
    execute: createEphotoExecute(
      'royaltext',
      'https://en.ephoto360.com/royal-text-effect-online-free-471.html',
    ),
  },

  // ---- .sandfx (san) ----
  {
    name: 'sandfx',
    aliases: ['san', 'sandtext', 'sandfxeffect'],
    description: 'Write text in sand on a beach',
    usage: '.sandfx <text>',
    execute: createEphotoExecute(
      'sandfx',
      'https://en.ephoto360.com/write-in-sand-summer-beach-online-576.html',
    ),
  },

  // ---- .summerbeach (sum) ----
  {
    name: 'summerbeach',
    aliases: ['sum', 'beachfx', 'summerbeacheffect'],
    description: 'Write text on a summer beach',
    usage: '.summerbeach <text>',
    execute: createEphotoExecute(
      'summerbeach',
      'https://en.ephoto360.com/write-in-sand-summer-beach-online-free-595.html',
    ),
  },

  // ---- .topography (topo) ----
  {
    name: 'topography',
    aliases: ['topo', 'topofx', 'topographyeffect'],
    description: 'Create typography text effect on pavement',
    usage: '.topography <text>',
    execute: createEphotoExecute(
      'topography',
      'https://en.ephoto360.com/create-typography-text-effect-on-pavement-online-774.html',
    ),
  },

  // ---- .typography (typ) ----
  {
    name: 'typography',
    aliases: ['typ', 'typefx', 'typographyeffect'],
    description: 'Create a typography pavement text effect',
    usage: '.typography <text>',
    execute: createEphotoExecute(
      'typography',
      'https://en.ephoto360.com/create-typography-text-effect-on-pavement-online-774.html',
    ),
  },

  // ---- .flag3dtext (ft) ----
  {
    name: 'flag3dtext',
    aliases: ['ft', 'flag3d', 'flag3dtexteffect'],
    description: 'Create a 3D American flag text effect',
    usage: '.flag3dtext <text>',
    execute: createEphotoExecute(
      'flag3dtext',
      'https://en.ephoto360.com/free-online-american-flag-3d-text-effect-generator-725.html',
    ),
  },

  // ---- .glitchtext (gt) ----
  {
    name: 'glitchtext',
    aliases: ['gt', 'textglitch', 'glitchtexteffect'],
    description: 'Create a digital glitch text effect',
    usage: '.glitchtext <text>',
    execute: createEphotoExecute(
      'glitchtext',
      'https://en.ephoto360.com/create-digital-glitch-text-effects-online-767.html',
    ),
  },

  // ---- .dragonball (db) ----
  {
    name: 'dragonball',
    aliases: ['db', 'dragonballfx', 'dragonballeffect'],
    description: 'Create a Dragon Ball style text effect',
    usage: '.dragonball <text>',
    execute: createEphotoExecute(
      'dragonball',
      'https://en.ephoto360.com/create-dragon-ball-style-text-effects-online-809.html',
    ),
  },

  // ---- .multicoloredneon (mun) ----
  {
    name: 'multicoloredneon',
    aliases: ['mun', 'multicneon', 'multicoloredneoneffect'],
    description: 'Create multicolored neon light signatures',
    usage: '.multicoloredneon <text>',
    execute: createEphotoExecute(
      'multicoloredneon',
      'https://en.ephoto360.com/create-multicolored-neon-light-signatures-591.html',
    ),
  },

  // ---- .neonglitch (ng) ----
  {
    name: 'neonglitch',
    aliases: ['ng', 'neonglitchfx', 'neonglitcheffect'],
    description: 'Create impressive neon glitch text effect',
    usage: '.neonglitch <text>',
    execute: createEphotoExecute(
      'neonglitch',
      'https://en.ephoto360.com/create-impressive-neon-glitch-text-effects-online-768.html',
    ),
  },

  // ---- .papercutstyle (pape) ----
  {
    name: 'papercutstyle',
    aliases: ['pape', 'papercutfx', 'papercutstyleeffect'],
    description: 'Create a 3D multicolor paper cut style text',
    usage: '.papercutstyle <text>',
    execute: createEphotoExecute(
      'papercutstyle',
      'https://en.ephoto360.com/multicolor-3d-paper-cut-style-text-effect-658.html',
    ),
  },

  // ---- .pixelglitch (pix) ----
  {
    name: 'pixelglitch',
    aliases: ['pix', 'pixelglitchfx', 'pixelglitcheffect'],
    description: 'Create a pixel glitch text effect',
    usage: '.pixelglitch <text>',
    execute: createEphotoExecute(
      'pixelglitch',
      'https://en.ephoto360.com/create-pixel-glitch-text-effect-online-769.html',
    ),
  },

  // ---- .glowingtext (glit) ----
  {
    name: 'glowingtext',
    aliases: ['glit', 'glowtxt', 'glowingtexteffect'],
    description: 'Create glowing text effect',
    usage: '.glowingtext <text>',
    execute: createEphotoExecute(
      'glowingtext',
      'https://en.ephoto360.com/create-glowing-text-effects-online-706.html',
    ),
  },

  // ---- .gradienttext (grt) ----
  {
    name: 'gradienttext',
    aliases: ['grt', 'gradienttxt', 'gradienttexteffect'],
    description: 'Create a 3D gradient text effect',
    usage: '.gradienttext <text>',
    execute: createEphotoExecute(
      'gradienttext',
      'https://en.ephoto360.com/create-3d-gradient-text-effect-online-600.html',
    ),
  },

  // ---- .graffiti (gra) ----
  {
    name: 'graffiti',
    aliases: ['gra', 'graffitifx', 'graffitieffect'],
    description: 'Create a graffiti text effect',
    usage: '.graffiti <text>',
    execute: createEphotoExecute(
      'graffiti',
      'https://en.ephoto360.com/cute-girl-painting-graffiti-text-effect-667.html',
    ),
  },

  // ---- .incandescent (ide) ----
  {
    name: 'incandescent',
    aliases: ['ide', 'incandescentfx', 'incandescenteffect'],
    description: 'Create incandescent bulb text effect',
    usage: '.incandescent <text>',
    execute: createEphotoExecute(
      'incandescent',
      'https://en.ephoto360.com/text-effects-incandescent-bulbs-219.html',
    ),
  },

  // ---- .lighteffects (les) ----
  {
    name: 'lighteffects',
    aliases: ['les', 'lightfx', 'lighteffectsstyle'],
    description: 'Create light/neon text effects',
    usage: '.lighteffects <text>',
    execute: createEphotoExecute(
      'lighteffects',
      'https://en.ephoto360.com/create-light-effects-green-neon-online-429.html',
    ),
  },

  // ---- .logomaker (lom) ----
  {
    name: 'logomaker',
    aliases: ['lom', 'logomake', 'logomakereffect'],
    description: 'Create a bear logo with text',
    usage: '.logomaker <text>',
    execute: createEphotoExecute(
      'logomaker',
      'https://en.ephoto360.com/free-bear-logo-maker-online-673.html',
    ),
  },

  // ---- .royal (roy) ----
  {
    name: 'royal',
    aliases: ['roy', 'royal2', 'royaleffect'],
    description: 'Create a royal logo (via external API)',
    usage: '.royal <text>',
    execute: createEphotoApiExecute(
      'royal',
      (t) => `https://api.nekolabs.my.id/ephoto/royal-text?text=${t}`,
      '👑 Creating royal logo... Please wait ⏳',
    ),
  },

  // ---- .textonwetglass (to) ----
  {
    name: 'textonwetglass',
    aliases: ['to', 'wetglass', 'wetfx', 'textonwetglasseffect'],
    description: 'Create a wet glass text effect (via external API)',
    usage: '.textonwetglass <text>',
    execute: createEphotoApiExecute(
      'textonwetglass',
      (t) => `https://api.nekolabs.web.id/ephoto/text-on-wet-glass?text=${t}`,
      '💧 Creating text on wet glass effect... Please wait ⏳',
    ),
  },

  // ---- .bear ----
  {
    name: 'bear',
    aliases: ['bearlogo', 'bearlogoeffect', 'bearlogostyle'],
    description: 'Create a bear logo (via external API)',
    usage: '.bear <text>',
    execute: createEphotoApiExecute(
      'bear',
      (t) => `https://api.nekolabs.my.id/ephoto/bear-logo?text=${t}`,
      '🐻 Creating bear logo... Please wait ⏳',
    ),
  },

  // ---- .papercut (pap) ----
  {
    name: 'papercut',
    aliases: ['pap', '3dpaper', 'paper3d', 'papercuteffect'],
    description: 'Create a 3D paper cut style (via external API)',
    usage: '.papercut <text>',
    execute: createEphotoApiExecute(
      'papercut',
      (t) => `https://api.nekolabs.my.id/ephoto/3d-paper-cut-style?text=${t}`,
      '✂️ Creating 3D paper cut style... Please wait ⏳',
    ),
  },

  // ---- .hologram (hol) ----
  {
    name: 'hologram',
    aliases: ['hol', '3dhologram', 'hologram3d', 'hologrameffect'],
    description: 'Create a 3D hologram text (via external API)',
    usage: '.hologram <text>',
    execute: createEphotoApiExecute(
      'hologram',
      (t) => `https://api.nekolabs.my.id/ephoto/3d-hologram-text?text=${t}`,
      '✨ Creating 3D hologram text... Please wait ⏳',
    ),
  },
];
