// commands/aivideo/aivideo.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
let _mumaker;
const getMumaker = () => (_mumaker ||= require('mumaker'));
const database = require('../../database');
const { maxMediaBytes } = require('../../utils/runtime/memory');

// Helpers: ephotoVideo

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

function resultUrlFrom(data) {
  return data?.url || data?.image || data?.img || data?.result?.url || data?.result?.image || null;
}

async function generateEphoto(effectUrl, text) {
  const encodedText = encodeURIComponent(text);
  const fallbackEndpoints = [
    `https://api-photooxy.vercel.app/api/ephoto360?url=${encodeURIComponent(effectUrl)}&text=${encodedText}`,
    `https://widipe.com/ephoto360?url=${encodeURIComponent(effectUrl)}&text=${encodedText}`,
  ];
  for (const endpoint of fallbackEndpoints) {
    try {
      const response = await axios.get(endpoint, {
        timeout: 15000,
        headers: {
          'User-Agent': USER_AGENT,
        },
      });
      const url = resultUrlFrom(response.data);
      if (url) return url;
    } catch {
      // Try the next provider.
    }
  }
  try {
    const result = await getMumaker().ephoto(effectUrl, text);
    const url = resultUrlFrom(result);
    if (url) return url;
  } catch (error) {
    console.error(`[AIVIDEO] Ephoto fallback failed: ${error.message}`);
  }
  return null;
}

async function downloadMedia(url, timeout = 45000) {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout,
    maxContentLength: maxMediaBytes(),
    maxBodyLength: maxMediaBytes(),
    headers: {
      'User-Agent': USER_AGENT,
      Accept: '*/*',
      Referer: 'https://en.ephoto360.com/',
    },
  });
  const buffer = Buffer.from(response.data);
  if (!buffer.length) throw new Error('Generated media is empty');
  if (buffer.length > 50 * 1024 * 1024) {
    throw new Error(`Generated media is too large (${(buffer.length / 1024 / 1024).toFixed(2)}MB)`);
  }
  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  const isVideo = contentType.startsWith('video/') || /\.(mp4|webm|mov)(?:[?#]|$)/i.test(url);
  return {
    buffer,
    isVideo,
    mimetype: isVideo
      ? contentType.startsWith('video/')
        ? contentType
        : 'video/mp4'
      : 'image/jpeg',
    sizeMB: (buffer.length / 1024 / 1024).toFixed(2),
  };
}

async function sendGeneratedMedia(sock, msg, media, { videoCaption, imageCaption }) {
  const content = media.isVideo
    ? {
        video: media.buffer,
        caption: videoCaption,
        mimetype: media.mimetype,
        gifPlayback: false,
      }
    : {
        image: media.buffer,
        caption: imageCaption,
      };
  return sock.sendMessage(msg.key.remoteJid, content, {
    quoted: msg,
  });
}

const ephotoVideo = {
  generateEphoto,
  downloadMedia,
  sendGeneratedMedia,
};

// Helpers for .iv

const {
  generateEphoto: introvideoGenerateEphoto,
  downloadMedia: introvideoDownloadMedia,
  sendGeneratedMedia: introvideoSendGeneratedMedia,
} = ephotoVideo;

const EFFECT_URLS = [
  'https://en.ephoto360.com/free-logo-intro-video-maker-online-558.html',
  'https://en.ephoto360.com/free-logo-intro-video-maker-online-582.html',
  'https://en.ephoto360.com/create-digital-glitch-text-effect-online-772.html',
];

// Helpers for .lp

const lightningpubgEffectUrls = [
  'https://en.ephoto360.com/lightning-pubg-video-logo-maker-online-615.html',
  'https://en.ephoto360.com/create-pubg-style-glitch-video-avatar-581.html',
  'https://en.ephoto360.com/create-gaming-logo-pubg-style-online-free-575.html',
  'https://en.ephoto360.com/pubg-battlegrounds-logo-maker-online-free-576.html',
];

// Helpers for .lv

const lovevideoEffectUrls = [
  'https://en.ephoto360.com/create-sweet-love-video-cards-online-734.html',
  'https://en.ephoto360.com/create-romantic-luxury-video-wedding-invitations-online-580.html',
  'https://en.ephoto360.com/write-text-on-love-hearts-261.html',
  'https://en.ephoto360.com/love-hearts-name-generator-353.html',
];

// Helpers for .tv

function extractVideoUrl(html) {
  if (typeof html !== 'string') return null;
  const patterns = [
    /<video[^>]+src=["']([^"']+)["']/i,
    /<a[^>]+href=["']([^"']+\.(?:mp4|webm|mov)(?:\?[^"']*)?)["']/i,
    /<iframe[^>]+src=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1].startsWith('http') ? match[1] : `https://en.ephoto360.com${match[1]}`;
    }
  }
  return null;
}

async function generateTigerVideo(text) {
  const pageUrl = 'https://en.ephoto360.com/create-digital-tiger-logo-video-effect-723.html';
  try {
    const response = await axios.post(
      pageUrl,
      new URLSearchParams({
        text,
        submit: 'Create',
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'Mozilla/5.0',
          Referer: pageUrl,
        },
        timeout: 30000,
        maxRedirects: 5,
      },
    );
    const url = extractVideoUrl(response.data);
    if (url) return url;
  } catch (error) {
    console.error(`[TIGERVIDEO] Primary API failed: ${error.message}`);
  }
  const fallbacks = [
    `https://api.ephoto360.com/create-digital-tiger-logo-video-effect-723?text=${encodeURIComponent(text)}`,
    `https://ephoto-api.vercel.app/api/tiger-video?text=${encodeURIComponent(text)}`,
    `https://api.textpro.me/create-tiger-video?text=${encodeURIComponent(text)}`,
  ];
  for (const url of fallbacks) {
    try {
      const response = await axios.get(url, {
        timeout: 15000,
      });
      const result =
        response.data?.url || response.data?.result?.url || extractVideoUrl(response.data);
      if (result) return result;
    } catch {
      // Try the next provider.
    }
  }
  return null;
}

// Helpers for .vgen

function getVideoFile(video) {
  return video?.video_files
    ?.filter((file) => file?.link)
    ?.sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.link;
}

// aivideo commands

const commands = [
  // ---- .introvideo (iv) ----
  {
    name: 'introvideo',
    aliases: ['iv', 'intro', 'logointro', 'introanimation', 'videointro', 'introvid'],
    description: 'Create a logo intro video with your text',
    usage: '.introvideo <text>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      await sock.sendMessage(jid, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      try {
        const text = args.join(' ').trim();
        if (!text) {
          return sock.sendMessage(
            jid,
            {
              text: `🎬 Logo intro video\n\nUsage: ${prefix}introvideo <text>\nMaximum: 30 characters\nExample: ${prefix}introvideo ${database.getBotSetting('botName') || 'JUNE-X'}`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (text.length > 30) {
          return sock.sendMessage(
            jid,
            {
              text: '❌ Text is too long! Please use maximum 30 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        let resultUrl = null;
        for (const effectUrl of EFFECT_URLS) {
          resultUrl = await introvideoGenerateEphoto(effectUrl, text);
          if (resultUrl) break;
        }
        if (!resultUrl) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Failed to generate intro video for "${text}". Please try again later.`,
            },
            {
              quoted: msg,
            },
          );
        }
        const media = await introvideoDownloadMedia(resultUrl, 45000);
        await introvideoSendGeneratedMedia(sock, msg, media, {
          videoCaption: `🎬 *LOGO INTRO VIDEO*\n📝 *Text:* ${text}`,
          imageCaption: `🎬 *LOGO INTRO EFFECT*\n📝 *Text:* ${text}`,
        });
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[INTROVIDEO] Error:', error);
        await sock.sendMessage(
          jid,
          {
            text: `❌ Error generating intro video:\n${error.message}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .lightningpubg (lp) ----
  {
    name: 'lightningpubg',
    aliases: ['lp', 'pubgvideo', 'pubglightning', 'pubglogo', 'pubgintro', 'lightningpubgvideo', 'pubgvid'],
    description: 'Create a lightning PUBG video logo with your text',
    usage: '.lightningpubg <text>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      await sock.sendMessage(jid, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      try {
        const text = args.join(' ').trim();
        if (!text) {
          return sock.sendMessage(
            jid,
            {
              text: `⚡ Lightning PUBG video\n\nUsage: ${prefix}lightningpubg <text>\nMaximum: 25 characters\nExample: ${prefix}lightningpubg ${database.getBotSetting('botName') || 'JUNE-X'}`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (text.length > 25) {
          return sock.sendMessage(
            jid,
            {
              text: '❌ Text is too long! Please use maximum 25 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        let resultUrl = null;
        for (const effectUrl of lightningpubgEffectUrls) {
          resultUrl = await introvideoGenerateEphoto(effectUrl, text);
          if (resultUrl) break;
        }
        if (!resultUrl) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Failed to generate lightning PUBG effect for "${text}". Please try again later.`,
            },
            {
              quoted: msg,
            },
          );
        }
        const media = await introvideoDownloadMedia(resultUrl, 45000);
        await introvideoSendGeneratedMedia(sock, msg, media, {
          videoCaption: `⚡ *LIGHTNING PUBG VIDEO LOGO*\n📝 *Text:* ${text}`,
          imageCaption: `⚡ *LIGHTNING PUBG EFFECT*\n📝 *Text:* ${text}`,
        });
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[LIGHTNINGPUBG] Error:', error);
        await sock.sendMessage(
          jid,
          {
            text: `❌ Error generating lightning PUBG video:\n${error.message}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .lovevideo (lv) ----
  {
    name: 'lovevideo',
    aliases: ['lv', 'lovecard', 'sweetlove', 'loveanimation', 'lovegreeting', 'romanticvideo', 'lovevid'],
    description: 'Create a sweet love video card with your text',
    usage: '.lovevideo <text>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      await sock.sendMessage(jid, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      try {
        const text = args.join(' ').trim();
        if (!text) {
          return sock.sendMessage(
            jid,
            {
              text: `💖 Love video card\n\nUsage: ${prefix}lovevideo <text>\nMaximum: 50 characters\nExample: ${prefix}lovevideo I love ${database.getBotSetting('botName') || 'you'}`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (text.length > 50) {
          return sock.sendMessage(
            jid,
            {
              text: '❌ Text is too long! Please use maximum 50 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        let resultUrl = null;
        for (const effectUrl of lovevideoEffectUrls) {
          resultUrl = await introvideoGenerateEphoto(effectUrl, text);
          if (resultUrl) break;
        }
        if (!resultUrl) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Failed to generate love video for "${text}". Please try again later.`,
            },
            {
              quoted: msg,
            },
          );
        }
        const media = await introvideoDownloadMedia(resultUrl, 45000);
        await introvideoSendGeneratedMedia(sock, msg, media, {
          videoCaption: `💖 *SWEET LOVE VIDEO CARD*\n📝 *Message:* ${text}`,
          imageCaption: `💖 *SWEET LOVE CARD*\n📝 *Message:* ${text}`,
        });
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[LOVEVIDEO] Error:', error);
        await sock.sendMessage(
          jid,
          {
            text: `❌ Error generating love video:\n${error.message}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .tigervideo (tv) ----
  {
    name: 'tigervideo',
    aliases: ['tv', 'tigerlogo', 'tigertext', 'tigervid', 'tigeranimation', 'vidtiger'],
    description: 'Create a digital tiger logo video with your text',
    usage: '.tigervideo <text>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      await sock.sendMessage(jid, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      try {
        const text = args.join(' ').trim();
        if (!text) {
          return sock.sendMessage(
            jid,
            {
              text: `🐯 Digital tiger logo video\n\nUsage: ${prefix}tigervideo <text>\nMaximum: 30 characters\nExamples:\n${prefix}tigervideo ${database.getBotSetting('botName') || 'JUNE-X'}\n${prefix}tigervideo TIGER KING`,
            },
            {
              quoted: msg,
            },
          );
        }
        if (text.length > 30) {
          return sock.sendMessage(
            jid,
            {
              text: '❌ Text is too long! Please use maximum 30 characters.',
            },
            {
              quoted: msg,
            },
          );
        }
        const videoUrl = await generateTigerVideo(text);
        if (!videoUrl) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ Failed to generate tiger video for "${text}". Please try again later.`,
            },
            {
              quoted: msg,
            },
          );
        }
        const media = await introvideoDownloadMedia(videoUrl);
        if (!media.isVideo) throw new Error('The tiger provider returned a non-video result');
        await sock.sendMessage(
          jid,
          {
            video: media.buffer,
            caption: `🐯 *DIGITAL TIGER VIDEO*\n📝 *Text:* ${text}`,
            mimetype: media.mimetype,
            gifPlayback: false,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (error) {
        console.error('[TIGERVIDEO] Error:', error);
        await sock.sendMessage(
          jid,
          {
            text: `❌ Error generating tiger video:\n${error.message}`,
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      }
    },
  },

  // ---- .videogen (vgen) ----
  {
    name: 'videogen',
    aliases: ['vgen', 'genvideo', 'makevideo'],
    description: 'Fetch a short video from a keyword',
    usage: '.videogen <keyword>',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      const query = args.join(' ').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      if (!query) {
        return sock.sendMessage(
          jid,
          {
            text: `🎬 Video generator\n\nUsage: ${prefix}videogen <keyword>\nExample: ${prefix}videogen wolf anime`,
          },
          {
            quoted: msg,
          },
        );
      }
      const apiKey = process.env.PEXELS_API_KEY?.trim();
      if (!apiKey) {
        return sock.sendMessage(
          jid,
          {
            text: '❌ Video search is not configured. Add `PEXELS_API_KEY` to the June-X environment before using this command.',
          },
          {
            quoted: msg,
          },
        );
      }
      try {
        const response = await axios.get('https://api.pexels.com/videos/search', {
          params: {
            query,
            per_page: 3,
          },
          headers: {
            Authorization: apiKey,
          },
          timeout: 30000,
        });
        const videos = response.data?.videos || [];
        if (!videos.length) {
          return sock.sendMessage(
            jid,
            {
              text: `❌ No videos found for "${query}".`,
            },
            {
              quoted: msg,
            },
          );
        }
        const videoUrl = getVideoFile(videos[Math.floor(Math.random() * videos.length)]);
        if (!videoUrl) throw new Error('The video service returned no playable file');
        await sock.sendMessage(
          jid,
          {
            video: {
              url: videoUrl,
            },
            caption: `🎬 Video result for: "${query}"\n${database.getBotSetting('botName') || 'JuneX-Ultra'} Video`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[VIDEOGEN] Error:', error);
        await sock.sendMessage(
          jid,
          {
            text: `⚠️ Failed to fetch video: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .videomenu (vm) ----
  {
    name: 'videomenu',
    aliases: ['vm', 'vidmenu', 'aividmenu', 'videoeffects', 'videocmds'],
    description: 'Show AI video effect commands',
    usage: '.videomenu',
    async execute(sock, msg, args, extra = {}) {
      const jid = msg.key.remoteJid;
      const prefix = extra.prefix || database.getBotSetting('prefix') || '.';
      const commandsText = [
        '🎬 AI video commands',
        '',
        `${prefix}tigervideo`,
        `${prefix}introvideo`,
        `${prefix}lightningpubg`,
        `${prefix}lovevideo`,
        `${prefix}videogen`,
      ].join('\n');
      return sock.sendMessage(
        jid,
        {
          text: commandsText,
        },
        {
          quoted: msg,
        },
      );
    },
  },
];

commands.helpers = { ephotoVideo };
