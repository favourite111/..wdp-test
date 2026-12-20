// commands/anime/anime.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

/**
 * Hneko Command - Get random hneko anime images
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { getTempDir, deleteTempFile } = require('../../utils/runtime/tempManager');

// Helpers for .hne

const BASE = 'https://api.princetechn.com/api/anime/hneko';

const API_KEY = 'prince';

// Helpers for .hwa

const hwaifuBASE = 'https://api.princetechn.com/api/anime/hwaifu';

const hwaifuApiKey = 'prince';

// Helpers for .kon

const konachanBASE = 'https://api.princetechn.com/api/anime/konachan';

const konachanApiKey = 'prince';

// Helpers for .meg

const meguminBASE = 'https://api.princetechn.com/api/anime/megumin';

const meguminApiKey = 'prince';

// Helpers for .milf

const milfBASE = 'https://api.princetechn.com/api/anime/milf';

const milfApiKey = 'prince';

// Helpers for .ran

const randomBASE = 'https://api.princetechn.com/api/anime/random';

const randomApiKey = 'prince';

// anime commands

const commands = [
  // ---- .hneko (hne) ----
  {
    name: 'hneko',
    aliases: ['hne', 'hnekonsfw', 'hnekoimg'],
    description: 'Get a random NSFW hneko anime image',
    usage: '.hneko',
    desc: 'Get random hneko NSFW anime images',
    execute: async (sock, msg, args, extra) => {
      try {
        const url = `${BASE}?apikey=${API_KEY}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing image URL');
        }
        const imageUrl = response.data.result;
        if (!imageUrl || typeof imageUrl !== 'string') {
          throw new Error('Invalid image URL in API response');
        }
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'image/*',
          },
          timeout: 30000,
        });
        const imageBuffer = Buffer.from(imageResponse.data);
        if (!imageBuffer || imageBuffer.length === 0) {
          throw new Error('Empty image response');
        }
        const maxImageSize = 5 * 1024 * 1024;
        if (imageBuffer.length > maxImageSize) {
          throw new Error(
            `Image too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
          );
        }
        const contentType = imageResponse.headers['content-type'] || '';
        let extension = 'jpg';
        if (contentType.includes('png')) {
          extension = 'png';
        } else if (contentType.includes('jpeg')) {
          extension = 'jpg';
        } else if (imageUrl.match(/\.(png|jpg|jpeg)$/i)) {
          const match = imageUrl.match(/\.(png|jpg|jpeg)$/i);
          extension = match[1].toLowerCase();
        }
        const tempDir = getTempDir();
        const timestamp = Date.now();
        const tempImagePath = path.join(tempDir, `hneko_${timestamp}.${extension}`);
        let finalBuffer = null;
        try {
          fs.writeFileSync(tempImagePath, imageBuffer);
          finalBuffer = fs.readFileSync(tempImagePath);
          if (!finalBuffer || finalBuffer.length === 0) {
            throw new Error('Failed to read image from temp file');
          }
          await sock.sendMessage(
            extra.from,
            {
              image: finalBuffer,
            },
            {
              quoted: msg,
            },
          );
        } finally {
          try {
            deleteTempFile(tempImagePath);
          } catch (cleanupError) {}
        }
      } catch (error) {
        console.error('Error in hneko command:', error);
        if (error.response?.status === 404) {
          await extra.reply('❌ Image not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch hneko image: ${error.message}`);
        }
      }
    },
  },

  // ---- .hwaifu (hwa) ----
  {
    name: 'hwaifu',
    aliases: ['hwa', 'hwaifunsfw', 'hwaifuimg'],
    description: 'Get a random NSFW hwaifu anime image',
    usage: '.hwaifu',
    desc: 'Get random hwaifu NSFW anime images',
    execute: async (sock, msg, args, extra) => {
      try {
        const url = `${hwaifuBASE}?apikey=${hwaifuApiKey}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing image URL');
        }
        const imageUrl = response.data.result;
        if (!imageUrl || typeof imageUrl !== 'string') {
          throw new Error('Invalid image URL in API response');
        }
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'image/*',
          },
          timeout: 30000,
        });
        const imageBuffer = Buffer.from(imageResponse.data);
        if (!imageBuffer || imageBuffer.length === 0) {
          throw new Error('Empty image response');
        }
        const maxImageSize = 5 * 1024 * 1024;
        if (imageBuffer.length > maxImageSize) {
          throw new Error(
            `Image too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
          );
        }
        const contentType = imageResponse.headers['content-type'] || '';
        let extension = 'jpg';
        if (contentType.includes('png')) {
          extension = 'png';
        } else if (contentType.includes('jpeg')) {
          extension = 'jpg';
        } else if (imageUrl.match(/\.(png|jpg|jpeg)$/i)) {
          const match = imageUrl.match(/\.(png|jpg|jpeg)$/i);
          extension = match[1].toLowerCase();
        }
        const tempDir = getTempDir();
        const timestamp = Date.now();
        const tempImagePath = path.join(tempDir, `hwaifu_${timestamp}.${extension}`);
        let finalBuffer = null;
        try {
          fs.writeFileSync(tempImagePath, imageBuffer);
          finalBuffer = fs.readFileSync(tempImagePath);
          if (!finalBuffer || finalBuffer.length === 0) {
            throw new Error('Failed to read image from temp file');
          }
          await sock.sendMessage(
            extra.from,
            {
              image: finalBuffer,
            },
            {
              quoted: msg,
            },
          );
        } finally {
          try {
            deleteTempFile(tempImagePath);
          } catch (cleanupError) {}
        }
      } catch (error) {
        console.error('Error in hwaifu command:', error);
        if (error.response?.status === 404) {
          await extra.reply('❌ Image not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch hwaifu image: ${error.message}`);
        }
      }
    },
  },

  // ---- .konachan (kon) ----
  {
    name: 'konachan',
    aliases: ['kon', 'konachansfw', 'konachanimg'],
    description: 'Get a random SFW konachan anime image',
    usage: '.konachan',
    desc: 'Get random konachan SFW anime images',
    execute: async (sock, msg, args, extra) => {
      try {
        // Fetch JSON from API to get image URL
        const url = `${konachanBASE}?apikey=${konachanApiKey}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        // Extract image URL from response
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing image URL');
        }
        const imageUrl = response.data.result;
        if (!imageUrl || typeof imageUrl !== 'string') {
          throw new Error('Invalid image URL in API response');
        }
        // Download image from the URL
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'image/*',
          },
          timeout: 30000,
        });
        const imageBuffer = Buffer.from(imageResponse.data);
        // Verify buffer is valid
        if (!imageBuffer || imageBuffer.length === 0) {
          throw new Error('Empty image response');
        }
        // Check file size (WhatsApp image limit is 5MB)
        const maxImageSize = 5 * 1024 * 1024;
        // 5MB
        if (imageBuffer.length > maxImageSize) {
          throw new Error(
            `Image too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
          );
        }
        // Determine file extension from URL or content type
        const contentType = imageResponse.headers['content-type'] || '';
        let extension = 'jpg';
        if (contentType.includes('png')) {
          extension = 'png';
        } else if (contentType.includes('jpeg')) {
          extension = 'jpg';
        } else if (imageUrl.match(/\.(png|jpg|jpeg)$/i)) {
          const match = imageUrl.match(/\.(png|jpg|jpeg)$/i);
          extension = match[1].toLowerCase();
        }
        // Write to temp file first, then read back to ensure buffer is valid
        const tempDir = getTempDir();
        const timestamp = Date.now();
        const tempImagePath = path.join(tempDir, `konachan_${timestamp}.${extension}`);
        let finalBuffer = null;
        try {
          // Write buffer to temp file
          fs.writeFileSync(tempImagePath, imageBuffer);
          // Read back from file to ensure buffer is properly formed
          finalBuffer = fs.readFileSync(tempImagePath);
          if (!finalBuffer || finalBuffer.length === 0) {
            throw new Error('Failed to read image from temp file');
          }
          // Send the image
          await sock.sendMessage(
            extra.from,
            {
              image: finalBuffer,
            },
            {
              quoted: msg,
            },
          );
        } finally {
          // Cleanup temp file
          try {
            deleteTempFile(tempImagePath);
          } catch (cleanupError) {
            // Ignore cleanup errors
          }
        }
      } catch (error) {
        console.error('Error in konachan command:', error);
        // Handle specific error cases
        if (error.response?.status === 404) {
          await extra.reply('❌ Image not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch konachan image: ${error.message}`);
        }
      }
    },
  },

  // ---- .megumin (meg) ----
  {
    name: 'megumin',
    aliases: ['meg', 'meguminnsfw', 'meguminimg'],
    description: 'Get a random NSFW megumin anime image',
    usage: '.megumin',
    desc: 'Get random megumin NSFW anime images',
    execute: async (sock, msg, args, extra) => {
      try {
        const url = `${meguminBASE}?apikey=${meguminApiKey}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing image URL');
        }
        const imageUrl = response.data.result;
        if (!imageUrl || typeof imageUrl !== 'string') {
          throw new Error('Invalid image URL in API response');
        }
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'image/*',
          },
          timeout: 30000,
        });
        const imageBuffer = Buffer.from(imageResponse.data);
        if (!imageBuffer || imageBuffer.length === 0) {
          throw new Error('Empty image response');
        }
        const maxImageSize = 5 * 1024 * 1024;
        if (imageBuffer.length > maxImageSize) {
          throw new Error(
            `Image too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
          );
        }
        const contentType = imageResponse.headers['content-type'] || '';
        let extension = 'jpg';
        if (contentType.includes('png')) {
          extension = 'png';
        } else if (contentType.includes('jpeg')) {
          extension = 'jpg';
        } else if (imageUrl.match(/\.(png|jpg|jpeg)$/i)) {
          const match = imageUrl.match(/\.(png|jpg|jpeg)$/i);
          extension = match[1].toLowerCase();
        }
        const tempDir = getTempDir();
        const timestamp = Date.now();
        const tempImagePath = path.join(tempDir, `megumin_${timestamp}.${extension}`);
        let finalBuffer = null;
        try {
          fs.writeFileSync(tempImagePath, imageBuffer);
          finalBuffer = fs.readFileSync(tempImagePath);
          if (!finalBuffer || finalBuffer.length === 0) {
            throw new Error('Failed to read image from temp file');
          }
          await sock.sendMessage(
            extra.from,
            {
              image: finalBuffer,
            },
            {
              quoted: msg,
            },
          );
        } finally {
          try {
            deleteTempFile(tempImagePath);
          } catch (cleanupError) {}
        }
      } catch (error) {
        console.error('Error in megumin command:', error);
        if (error.response?.status === 404) {
          await extra.reply('❌ Image not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch megumin image: ${error.message}`);
        }
      }
    },
  },

  // ---- .milf ----
  {
    name: 'milf',
    aliases: ['milfnsfw', 'milfnsfwimg', 'milfnsfwimage'],
    description: 'Get a random NSFW milf anime image',
    usage: '.milf',
    desc: 'Get random milf NSFW anime images',
    execute: async (sock, msg, args, extra) => {
      try {
        const url = `${milfBASE}?apikey=${milfApiKey}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing image URL');
        }
        const imageUrl = response.data.result;
        if (!imageUrl || typeof imageUrl !== 'string') {
          throw new Error('Invalid image URL in API response');
        }
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'image/*',
          },
          timeout: 30000,
        });
        const imageBuffer = Buffer.from(imageResponse.data);
        if (!imageBuffer || imageBuffer.length === 0) {
          throw new Error('Empty image response');
        }
        const maxImageSize = 5 * 1024 * 1024;
        if (imageBuffer.length > maxImageSize) {
          throw new Error(
            `Image too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
          );
        }
        const contentType = imageResponse.headers['content-type'] || '';
        let extension = 'jpg';
        if (contentType.includes('png')) {
          extension = 'png';
        } else if (contentType.includes('jpeg')) {
          extension = 'jpg';
        } else if (imageUrl.match(/\.(png|jpg|jpeg)$/i)) {
          const match = imageUrl.match(/\.(png|jpg|jpeg)$/i);
          extension = match[1].toLowerCase();
        }
        const tempDir = getTempDir();
        const timestamp = Date.now();
        const tempImagePath = path.join(tempDir, `milf_${timestamp}.${extension}`);
        let finalBuffer = null;
        try {
          fs.writeFileSync(tempImagePath, imageBuffer);
          finalBuffer = fs.readFileSync(tempImagePath);
          if (!finalBuffer || finalBuffer.length === 0) {
            throw new Error('Failed to read image from temp file');
          }
          await sock.sendMessage(
            extra.from,
            {
              image: finalBuffer,
            },
            {
              quoted: msg,
            },
          );
        } finally {
          try {
            deleteTempFile(tempImagePath);
          } catch (cleanupError) {}
        }
      } catch (error) {
        console.error('Error in milf command:', error);
        if (error.response?.status === 404) {
          await extra.reply('❌ Image not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch milf image: ${error.message}`);
        }
      }
    },
  },

  // ---- .random (ran) ----
  {
    name: 'random',
    aliases: ['ran', 'animerandom', 'randomanime', 'randomimg'],
    description: 'Get a random anime with its details',
    usage: '.random',
    desc: 'Get random anime data',
    execute: async (sock, msg, args, extra) => {
      try {
        const url = `${randomBASE}?apikey=${randomApiKey}`;
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
          },
          timeout: 30000,
        });
        if (!response.data || !response.data.result) {
          throw new Error('Invalid API response: missing anime data');
        }
        const animeData = response.data.result;
        // Download thumbnail image
        let imageBuffer = null;
        if (animeData.thumbnail) {
          try {
            const imageResponse = await axios.get(animeData.thumbnail, {
              responseType: 'arraybuffer',
              headers: {
                'User-Agent': 'Mozilla/5.0',
                Accept: 'image/*',
              },
              timeout: 30000,
            });
            imageBuffer = Buffer.from(imageResponse.data);
            if (imageBuffer && imageBuffer.length > 0) {
              const maxImageSize = 5 * 1024 * 1024;
              if (imageBuffer.length > maxImageSize) {
                imageBuffer = null;
              }
            }
          } catch (imgError) {
            console.error('Error downloading thumbnail:', imgError);
            imageBuffer = null;
          }
        }
        // Build caption with anime info
        let caption = `*${animeData.title || 'Unknown'}*\n\n`;
        if (animeData.episodes) {
          caption += `📺 Episodes: ${animeData.episodes}\n`;
        }
        if (animeData.status) {
          caption += `📊 Status: ${animeData.status}\n`;
        }
        if (animeData.synopsis) {
          caption += `\n📝 ${animeData.synopsis}\n`;
        }
        if (animeData.link) {
          caption += `\n🔗 ${animeData.link}`;
        }
        // Send with image if available
        if (imageBuffer) {
          const contentType = 'image/jpeg';
          let extension = 'jpg';
          if (animeData.thumbnail.match(/\.(png|jpg|jpeg)$/i)) {
            const match = animeData.thumbnail.match(/\.(png|jpg|jpeg)$/i);
            extension = match[1].toLowerCase();
          }
          const tempDir = getTempDir();
          const timestamp = Date.now();
          const tempImagePath = path.join(tempDir, `anime_${timestamp}.${extension}`);
          try {
            fs.writeFileSync(tempImagePath, imageBuffer);
            const finalBuffer = fs.readFileSync(tempImagePath);
            await sock.sendMessage(
              extra.from,
              {
                image: finalBuffer,
                caption: caption,
              },
              {
                quoted: msg,
              },
            );
          } finally {
            try {
              deleteTempFile(tempImagePath);
            } catch (cleanupError) {}
          }
        } else {
          // Send text only if no image
          await sock.sendMessage(
            extra.from,
            {
              text: caption,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('Error in random command:', error);
        if (error.response?.status === 404) {
          await extra.reply('❌ Anime data not found. Please try again.');
        } else if (error.response?.status === 429) {
          await extra.reply('❌ Rate limit exceeded. Please try again later.');
        } else if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          await extra.reply('❌ Request timed out. Please try again.');
        } else {
          await extra.reply(`❌ Failed to fetch anime data: ${error.message}`);
        }
      }
    },
  },

  // ---- .waifu (wai) ----
  {
    name: 'waifu',
    aliases: ['wai', 'randomwaifu', 'waifuimg'],
    description: 'Get a random SFW waifu image',
    usage: '.waifu',
    async execute(sock, msg, args, extra) {
      await extra.react('✨');
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: 'https://api.shizo.top/sfw/waifu?apikey=shizo',
            },
            caption: '✨ *Random Waifu*',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .neko ----
  {
    name: 'neko',
    aliases: ['catgirl', 'nekogirl', 'catgirlimg'],
    description: 'Get a random SFW neko image',
    usage: '.neko',
    async execute(sock, msg, args, extra) {
      await extra.react('🐱');
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: 'https://api.shizo.top/sfw/neko?apikey=shizo',
            },
            caption: '🐱 *Random Neko*',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .loli ----
  {
    name: 'loli',
    aliases: ['animeloli', 'animeloliimg', 'animeloliimage'],
    description: 'Get a random SFW anime image',
    usage: '.loli',
    async execute(sock, msg, args, extra) {
      await extra.react('😜');
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: 'https://api.shizo.top/sfw/loli?apikey=shizo',
            },
            caption: '😊 *loli Anime*',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .shota (sho) ----
  {
    name: 'shota',
    aliases: ['sho', 'animeshota', 'shotaimg'],
    description: 'Get a random SFW sad anime image',
    usage: '.shota',
    async execute(sock, msg, args, extra) {
      await extra.react('😢');
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: 'https://api.shizo.top/sfw/shota?apikey=shizo',
            },
            caption: '😢 *Sad Anime*',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .husby (hus) ----
  {
    name: 'husby',
    aliases: ['hus', 'husband', 'husbando', 'husbyimg'],
    description: 'Get a random SFW anime husby image',
    usage: '.husby',
    async execute(sock, msg, args, extra) {
      await extra.react('💙');
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            image: {
              url: 'https://api.shizo.top/sfw/husbando?apikey=shizo',
            },
            caption: '💙 *Random Husby*',
          },
          {
            quoted: msg,
          },
        );
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },
];
