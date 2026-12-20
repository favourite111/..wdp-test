// commands/ai/ai.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
const dns = require('dns').promises;
const net = require('net');

// Helpers for ai commands (35 commands)

function createAiModelExecute(name, path) {
  return async function execute(sock, msg, args, extra) {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const q = args.join(' ').trim() || quotedText;
    if (!q) return extra.reply(`Usage: .${name} <question>`);
    try {
      await extra.react('⏳');
      const answer = await askApix(path, q);
      await sock.sendMessage(
        msg.key.remoteJid,
        {
          text: answer,
        },
        {
          quoted: msg,
        },
      );
      await extra.react('✅');
    } catch (err) {
      console.error(`[${name}]`, err.message);
      await extra.react('❌');
    }
  };
}

function cleanResult(r) {
  if (r == null) return '';
  if (typeof r === 'string') return r.trim();
  if (typeof r === 'object') {
    const v = r.response || r.message || r.text || r.answer || r.content || r.result;
    if (v) return cleanResult(v);
    return JSON.stringify(r, null, 2);
  }
  return String(r).trim();
}

async function askApix(path, q) {
  const key = process.env.APIX_KEY || 'wxa_f_dae028d023';
  const url = `https://apix.wolvarex.com/api/ai/${path}?q=${encodeURIComponent(q)}${key ? `&key=${encodeURIComponent(key)}` : ''}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === false || data.success === false) {
      throw new Error(data.message || data.error || 'API error');
    }
    const out = cleanResult(data.result);
    if (!out) throw new Error('Empty response');
    return out;
  } finally {
    clearTimeout(timer);
  }
}

// Helpers for .crb


const API_URL = 'https://apiz.xcasper.space/api/ai/cerebras';

const MAX_QUERY_LENGTH = 2000;

const MAX_REPLY_LENGTH = 4000;

// Helpers for .gpt4


const chatgpt4oApiUrl = 'https://apiz.xcasper.space/api/ai/chatgpt4o';

const chatgpt4oMaxQueryLength = 2000;

const chatgpt4oMaxReplyLength = 3500;

// Helpers for .grok


const grokApiUrl = 'https://apiz.xcasper.space/api/ai/grok';

const grokMaxQueryLength = 2000;

const grokMaxReplyLength = 6000;

// Helpers for .hf


const huggingfaceApiUrl = 'https://apiz.xcasper.space/api/ai/huggingface';

const huggingfaceMaxQueryLength = 2000;

const huggingfaceMaxReplyLength = 8000;

// Helpers for .lmg


const letmegptApiUrl = 'https://apiz.xcasper.space/api/ai/letmegpt';

const MAX_PROMPT_LENGTH = 2000;

const MAX_RESPONSE_BYTES = 512 * 1024;

// Helpers for .open


const MODEL = 'meta-llama/llama-3.1-405b-instruct';

const openrouterApiUrl = 'https://openrouter.ai/api/v1/chat/completions';

// Helpers for .pimg


const pollinationsImageApiUrl = 'https://apiz.xcasper.space/api/ai/pollinations-image';

const IMAGE_MAX_BYTES = 12 * 1024 * 1024;

const PROMPT_MAX_LENGTH = 500;

function isPublicAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const octets = address.split('.').map(Number);
    const [a, b] = octets;
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 2) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0)
    );
  }
  if (version !== 6) return false;
  const normalized = address.toLowerCase().split('%')[0];
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    return net.isIP(mapped) === 4 && isPublicAddress(mapped);
  }
  // Only global-unicast 2000::/3 addresses are accepted.
  const first = parseInt(normalized.split(':')[0] || '0', 16);
  return first >= 0x2000 && first <= 0x3fff && !normalized.startsWith('2001:db8:');
}

async function getPinnedPublicAddresses(hostname) {
  if (net.isIP(hostname)) {
    if (!isPublicAddress(hostname)) throw new Error('Image service returned a non-public address.');
    return [
      {
        address: hostname,
        family: net.isIP(hostname),
      },
    ];
  }
  const addresses = await dns.lookup(hostname, {
    all: true,
    verbatim: true,
  });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error('Image service returned a non-public address.');
  }
  return addresses;
}

function pinnedLookup(addresses) {
  return (_hostname, options, callback) => {
    const opts = typeof options === 'object' && options !== null ? options : {};
    const cb = typeof options === 'function' ? options : callback;
    const candidates = opts.family
      ? addresses.filter((item) => item.family === opts.family)
      : addresses;
    if (!candidates.length) return cb(new Error('No safe address available.'));
    if (opts.all) return cb(null, candidates);
    return cb(null, candidates[0].address, candidates[0].family);
  };
}

async function fetchImage(imageUrl) {
  let parsed;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new Error('Image service returned an invalid image URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Image service returned an unsafe image URL.');
  }
  const addresses = await getPinnedPublicAddresses(parsed.hostname);
  const response = await axios.get(parsed.href, {
    responseType: 'arraybuffer',
    timeout: 30000,
    maxRedirects: 0,
    maxContentLength: IMAGE_MAX_BYTES,
    maxBodyLength: IMAGE_MAX_BYTES,
    lookup: pinnedLookup(addresses),
    validateStatus: (status) => status >= 200 && status < 300,
  });
  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  const image = Buffer.from(response.data);
  if (!contentType.startsWith('image/') || image.length === 0 || image.length > IMAGE_MAX_BYTES) {
    throw new Error('The image service returned invalid image data.');
  }
  return {
    image,
    contentType,
  };
}

// ai commands

const commands = [
  // ---- .gpt ----
  {
    name: 'gpt',
    aliases: ['gptai', 'askgpt', 'chatgptai'],
    description: 'Chat with GPT',
    usage: '.gpt <question>',
    execute: createAiModelExecute('gpt', 'gpt'),
  },

  // ---- .claude (cla) ----
  {
    name: 'claude',
    aliases: ['cla', 'clude', 'claudeai'],
    description: 'Chat with Claude-style AI',
    usage: '.claude <question>',
    execute: createAiModelExecute('claude', 'claude'),
  },

  // ---- .mistral (mis) ----
  {
    name: 'mistral',
    aliases: ['mis', 'mistralai', 'askmistral'],
    description: 'Chat with Mistral',
    usage: '.mistral <question>',
    execute: createAiModelExecute('mistral', 'mistral'),
  },

  // ---- .gemini (gem) ----
  {
    name: 'gemini',
    aliases: ['gem', 'geminiai', 'askgemini'],
    description: 'Chat with Gemini',
    usage: '.gemini <question>',
    execute: createAiModelExecute('gemini', 'gemini'),
  },

  // ---- .deepseek (dee) ----
  {
    name: 'deepseek',
    aliases: ['dee', 'deepseekai', 'askdeepseek'],
    description: 'Chat with DeepSeek',
    usage: '.deepseek <question>',
    execute: createAiModelExecute('deepseek', 'deepseek'),
  },

  // ---- .venice (ven) ----
  {
    name: 'venice',
    aliases: ['ven', 'veniceai', 'askvenice'],
    description: 'Chat with Venice AI',
    usage: '.venice <question>',
    execute: createAiModelExecute('venice', 'venice'),
  },

  // ---- .groq ----
  {
    name: 'groq',
    aliases: ['groqai', 'askgroq', 'groqchat'],
    description: 'Chat with Groq (fast inference)',
    usage: '.groq <question>',
    execute: createAiModelExecute('groq', 'groq'),
  },

  // ---- .cohere (coh) ----
  {
    name: 'cohere',
    aliases: ['coh', 'cohereai', 'askcohere'],
    description: 'Chat with Cohere',
    usage: '.cohere <question>',
    execute: createAiModelExecute('cohere', 'cohere'),
  },

  // ---- .llama (lla) ----
  {
    name: 'llama',
    aliases: ['lla', 'llamaai', 'askllama'],
    description: "Chat with LLaMA (Meta's open model)",
    usage: '.llama <question>',
    execute: createAiModelExecute('llama', 'llama'),
  },

  // ---- .mixtral (mix) ----
  {
    name: 'mixtral',
    aliases: ['mix', 'mixtralai', 'askmixtral'],
    description: 'Chat with Mixtral',
    usage: '.mixtral <question>',
    execute: createAiModelExecute('mixtral', 'mixtral'),
  },

  // ---- .phi ----
  {
    name: 'phi',
    aliases: ['phiai', 'askphi', 'microsoftphi'],
    description: "Chat with Phi (Microsoft's model)",
    usage: '.phi <question>',
    execute: createAiModelExecute('phi', 'phi'),
  },

  // ---- .qwen ----
  {
    name: 'qwen',
    aliases: ['qwenai', 'askqwen', 'qwenchat'],
    description: "Chat with Qwen (Alibaba's model)",
    usage: '.qwen <question>',
    execute: createAiModelExecute('qwen', 'qwen'),
  },

  // ---- .falcon (fal) ----
  {
    name: 'falcon',
    aliases: ['fal', 'falconai', 'askfalcon'],
    description: "Chat with Falcon (TII's model)",
    usage: '.falcon <question>',
    execute: createAiModelExecute('falcon', 'falcon'),
  },

  // ---- .vicuna (vic) ----
  {
    name: 'vicuna',
    aliases: ['vic', 'vicunaai', 'askvicuna'],
    description: 'Chat with Vicuna',
    usage: '.vicuna <question>',
    execute: createAiModelExecute('vicuna', 'vicuna'),
  },

  // ---- .openchat (oc) ----
  {
    name: 'openchat',
    aliases: ['oc', 'openchatai', 'askopenchat'],
    description: 'Chat with OpenChat',
    usage: '.openchat <question>',
    execute: createAiModelExecute('openchat', 'openchat'),
  },

  // ---- .wizard (wiz) ----
  {
    name: 'wizard',
    aliases: ['wiz', 'wizardai', 'askwizard'],
    description: 'Chat with WizardLM',
    usage: '.wizard <question>',
    execute: createAiModelExecute('wizard', 'wizard'),
  },

  // ---- .zephyr (zep) ----
  {
    name: 'zephyr',
    aliases: ['zep', 'zephyrai', 'askzephyr'],
    description: 'Chat with Zephyr',
    usage: '.zephyr <question>',
    execute: createAiModelExecute('zephyr', 'zephyr'),
  },

  // ---- .codellama (cl) ----
  {
    name: 'codellama',
    aliases: ['cl', 'codellamaai', 'askcodellama'],
    description: 'Chat with CodeLlama (code AI)',
    usage: '.codellama <question>',
    execute: createAiModelExecute('codellama', 'codellama'),
  },

  // ---- .starcoder (scr) ----
  {
    name: 'starcoder',
    aliases: ['scr', 'starcoderai', 'askstarcoder'],
    description: 'Chat with StarCoder (code generation)',
    usage: '.starcoder <question>',
    execute: createAiModelExecute('starcoder', 'starcoder'),
  },

  // ---- .dolphin (dol) ----
  {
    name: 'dolphin',
    aliases: ['dol', 'dolphinai', 'askdolphin'],
    description: 'Chat with Dolphin',
    usage: '.dolphin <question>',
    execute: createAiModelExecute('dolphin', 'dolphin'),
  },

  // ---- .nous ----
  {
    name: 'nous',
    aliases: ['nousai', 'asknous', 'hermes'],
    description: 'Chat with Nous Hermes',
    usage: '.nous <question>',
    execute: createAiModelExecute('nous', 'nous'),
  },

  // ---- .openhermes (ope) ----
  {
    name: 'openhermes',
    aliases: ['ope', 'openhermesai', 'askopenhermes'],
    description: 'Chat with OpenHermes',
    usage: '.openhermes <question>',
    execute: createAiModelExecute('openhermes', 'openhermes'),
  },

  // ---- .neural (neu) ----
  {
    name: 'neural',
    aliases: ['neu', 'neuralai', 'askneural'],
    description: 'Chat with NeuralChat',
    usage: '.neural <question>',
    execute: createAiModelExecute('neural', 'neural'),
  },

  // ---- .solar (sol) ----
  {
    name: 'solar',
    aliases: ['sol', 'solarai', 'asksolar'],
    description: 'Chat with Solar',
    usage: '.solar <question>',
    execute: createAiModelExecute('solar', 'solar'),
  },

  // ---- .yi ----
  {
    name: 'yi',
    aliases: ['yiai', 'askyi', 'yichat'],
    description: 'Chat with Yi (bilingual model)',
    usage: '.yi <question>',
    execute: createAiModelExecute('yi', 'yi'),
  },

  // ---- .tinyllama (tin) ----
  {
    name: 'tinyllama',
    aliases: ['tin', 'tinyllamaai', 'asktinyllama'],
    description: 'Chat with TinyLlama',
    usage: '.tinyllama <question>',
    execute: createAiModelExecute('tinyllama', 'tinyllama'),
  },

  // ---- .orca ----
  {
    name: 'orca',
    aliases: ['orcaai', 'askorca', 'orcachat'],
    description: 'Chat with Orca',
    usage: '.orca <question>',
    execute: createAiModelExecute('orca', 'orca'),
  },

  // ---- .command (com) ----
  {
    name: 'command',
    aliases: ['com', 'commandai', 'askcommand'],
    description: 'Chat with Command R by Cohere',
    usage: '.command <question>',
    execute: createAiModelExecute('command', 'command'),
  },

  // ---- .nemotron (nem) ----
  {
    name: 'nemotron',
    aliases: ['nem', 'nemotronai', 'asknemotron'],
    description: "Chat with Nemotron (NVIDIA's model)",
    usage: '.nemotron <question>',
    execute: createAiModelExecute('nemotron', 'nemotron'),
  },

  // ---- .internlm (int) ----
  {
    name: 'internlm',
    aliases: ['int', 'internlmai', 'askinternlm'],
    description: 'Chat with InternLM',
    usage: '.internlm <question>',
    execute: createAiModelExecute('internlm', 'internlm'),
  },

  // ---- .chatglm (cg) ----
  {
    name: 'chatglm',
    aliases: ['cg', 'chatglmai', 'askchatglm'],
    description: 'Chat with ChatGLM (bilingual)',
    usage: '.chatglm <question>',
    execute: createAiModelExecute('chatglm', 'chatglm'),
  },

  // ---- .blackbox (bla) ----
  {
    name: 'blackbox',
    aliases: ['bla', 'blackboxai', 'askblackbox'],
    description: 'Chat with Blackbox AI (coding assistant)',
    usage: '.blackbox <question>',
    execute: createAiModelExecute('blackbox', 'blackbox'),
  },

  // ---- .replit (rep) ----
  {
    name: 'replit',
    aliases: ['rep', 'replitai', 'askreplit'],
    description: 'Chat with Replit (coding assistant)',
    usage: '.replit <question>',
    execute: createAiModelExecute('replit', 'replit'),
  },

  // ---- .notegpt (not) ----
  {
    name: 'notegpt',
    aliases: ['not', 'notegptai', 'asknotegpt'],
    description: 'Chat with NoteGPT',
    usage: '.notegpt <question>',
    execute: createAiModelExecute('notegpt', 'notegpt'),
  },

  // ---- .notegpt-deepseek (note) ----
  {
    name: 'notegpt-deepseek',
    aliases: ['note', 'notedeepseek', 'notegptds'],
    description: 'Chat with NoteGPT DeepSeek',
    usage: '.notegpt-deepseek <question>',
    execute: createAiModelExecute('notegpt-deepseek', 'notegpt-deepseek'),
  },

  // ---- .cerebras (crb) ----
  {
    name: 'cerebras',
    aliases: ['crb', 'cere', 'cerebrasai'],
    description: 'Chat with Cerebras AI',
    usage: '.cerebras <your message>',
    async execute(sock, msg, args, extra) {
      const query = (args || []).join(' ').trim();
      if (!query) {
        const prefix = extra?.prefix || '.';
        return extra.reply(
          `🤖 *Cerebras AI*\n\n` +
            `Usage: ${prefix}cerebras <your message>\n` +
            `Example: ${prefix}cerebras Hello`,
        );
      }
      if (query.length > MAX_QUERY_LENGTH) {
        return extra.reply(`Please keep your message under ${MAX_QUERY_LENGTH} characters.`);
      }
      try {
        const response = await axios.get(API_URL, {
          params: {
            prompt: query,
          },
          timeout: 30000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const data = response?.data;
        if (data?.success !== true || typeof data.reply !== 'string' || !data.reply.trim()) {
          return extra.reply(
            '❌ Could not get a response from Cerebras AI. Please try again later.',
          );
        }
        const answer = data.reply.trim().slice(0, MAX_REPLY_LENGTH);
        return await sock.sendMessage(
          extra.from,
          {
            text: answer,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[cerebras] API request failed:', error?.message || 'unknown error');
        return extra.reply('❌ Cerebras AI is temporarily unavailable. Please try again later.');
      }
    },
  },

  // ---- .chatgpt4o (gpt4) ----
  {
    name: 'chatgpt4o',
    aliases: ['gpt4', 'gpt4o', 'chatgpt', 'askchatgpt'],
    description: 'Ask ChatGPT-4o a question',
    usage: '.chatgpt4o <your message>',
    async execute(sock, msg, args, extra) {
      const from = extra?.from || msg.key?.remoteJid;
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      const reply =
        typeof extra?.reply === 'function'
          ? extra.reply
          : (text) =>
              sock.sendMessage(
                from,
                {
                  text,
                },
                {
                  quoted: msg,
                },
              );
      if (!query) {
        return reply(
          `🤖 *ChatGPT-4o*\n\n` +
            `Usage: ${extra?.prefix || '.'}chatgpt4o <your message>\n` +
            `Example: ${extra?.prefix || '.'}chatgpt4o Hello`,
        );
      }
      if (query.length > chatgpt4oMaxQueryLength) {
        return reply(
          `Your message is too long. Please keep it under ${chatgpt4oMaxQueryLength} characters.`,
        );
      }
      try {
        if (typeof sock.sendPresenceUpdate === 'function') {
          try {
            await sock.sendPresenceUpdate('composing', from);
          } catch (_) {
            // Typing indicators are optional; continue with the request.
          }
        }
        const response = await axios.get(chatgpt4oApiUrl, {
          params: {
            prompt: query,
          },
          timeout: 30000,
          maxContentLength: 64 * 1024,
          maxBodyLength: 64 * 1024,
        });
        const data = response?.data;
        if (data?.success !== true || typeof data.reply !== 'string' || !data.reply.trim()) {
          return reply('❌ Could not get a response from ChatGPT-4o. Please try again later.');
        }
        let answer = data.reply.trim();
        if (answer.length > chatgpt4oMaxReplyLength) {
          answer = `${answer.slice(0, chatgpt4oMaxReplyLength)}\n\n[Response shortened]`;
        }
        return await sock.sendMessage(
          from,
          {
            text: answer,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[chatgpt4o] request failed:', error?.message || 'unknown error');
        return reply('❌ ChatGPT-4o is temporarily unavailable. Please try again later.');
      }
    },
  },

  // ---- .grok ----
  {
    name: 'grok',
    aliases: ['grokai', 'askgrok', 'xai'],
    description: 'Ask Grok a question',
    usage: '.grok <your message>',
    async execute(sock, msg, args, extra) {
      const query = (Array.isArray(args) ? args : []).join(' ').trim();
      if (!query) {
        return extra.reply(
          `🤖 *Grok AI Chat*\n\n` +
            `Usage: ${extra.prefix || '.'}grok <your message>\n` +
            `Example: ${extra.prefix || '.'}grok Hello`,
        );
      }
      if (query.length > grokMaxQueryLength) {
        return extra.reply(`Please keep your question under ${grokMaxQueryLength} characters.`);
      }
      const chatId = extra.from || msg.key?.remoteJid;
      try {
        if (chatId && typeof sock.sendPresenceUpdate === 'function') {
          await sock.sendPresenceUpdate('composing', chatId).catch(() => {});
        }
        const response = await axios.get(grokApiUrl, {
          params: {
            query,
          },
          timeout: 30000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const reply =
          response.data?.success === true && typeof response.data.reply === 'string'
            ? response.data.reply.trim()
            : '';
        if (!reply) {
          return await extra.reply(
            '❌ Grok could not provide a response right now. Please try again later.',
          );
        }
        const safeReply =
          reply.length > grokMaxReplyLength ? `${reply.slice(0, grokMaxReplyLength)}…` : reply;
        return await sock.sendMessage(
          chatId,
          {
            text: safeReply,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[grok] request failed:', error.message || 'unknown error');
        return await extra.reply('❌ Grok is temporarily unavailable. Please try again later.');
      }
    },
  },

  // ---- .huggingface (hf) ----
  {
    name: 'huggingface',
    aliases: ['hf', 'huggingfaceai', 'askhf'],
    description: 'Chat with the Hugging Face AI service',
    usage: '.huggingface <your message>',
    async execute(sock, msg, args, extra) {
      const from = extra?.from || msg?.key?.remoteJid;
      const reply =
        typeof extra?.reply === 'function'
          ? extra.reply
          : (text) =>
              sock.sendMessage(
                from,
                {
                  text,
                },
                {
                  quoted: msg,
                },
              );
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      if (!query) {
        return reply(
          `🤖 *Hugging Face AI*\n\n` +
            `Usage: ${extra?.prefix || '.'}huggingface <your message>\n` +
            `Example: ${extra?.prefix || '.'}huggingface Hello`,
        );
      }
      if (query.length > huggingfaceMaxQueryLength) {
        return reply(
          `Please keep your message to ${huggingfaceMaxQueryLength} characters or fewer.`,
        );
      }
      if (typeof sock.sendPresenceUpdate === 'function') {
        try {
          await sock.sendPresenceUpdate('composing', from);
        } catch (_) {}
      }
      try {
        const response = await axios.get(huggingfaceApiUrl, {
          params: {
            prompt: query,
          },
          timeout: 30000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
        });
        const answer =
          response?.data?.success === true && typeof response.data.reply === 'string'
            ? response.data.reply.trim()
            : '';
        if (!answer) {
          return reply(
            '❌ The Hugging Face AI service did not return a response. Please try again later.',
          );
        }
        return reply(answer.slice(0, huggingfaceMaxReplyLength));
      } catch (error) {
        console.error('[huggingface] request failed:', error.message || error);
        return reply('❌ Could not reach the Hugging Face AI service. Please try again later.');
      }
    },
  },

  // ---- .letmegpt (lmg) ----
  {
    name: 'letmegpt',
    aliases: ['lmg', 'letme', 'letmegptai'],
    description: 'Chat with LetMeGPT AI',
    usage: '.letmegpt <your message>',
    async execute(sock, msg, args, extra) {
      const { from, prefix = '.', reply } = extra;
      const chatId = from || msg.key?.remoteJid;
      const query = (args || []).join(' ').trim();
      if (!query) {
        return reply(
          `🤖 *LETMEGPT AI*\n\n` +
            `Usage: ${prefix}letmegpt <your message>\n` +
            `Example: ${prefix}letmegpt Hello`,
        );
      }
      if (query.length > MAX_PROMPT_LENGTH) {
        return reply(`Please keep your message under ${MAX_PROMPT_LENGTH} characters.`);
      }
      try {
        await sock.sendPresenceUpdate('composing', chatId).catch(() => {});
        const response = await axios.get(letmegptApiUrl, {
          params: {
            prompt: query,
          },
          timeout: 30000,
          maxContentLength: MAX_RESPONSE_BYTES,
          maxBodyLength: MAX_RESPONSE_BYTES,
        });
        const data = response?.data;
        const answer = typeof data?.reply === 'string' ? data.reply.trim() : '';
        if (!data?.success || !answer) {
          return await reply('❌ LetMeGPT could not provide a response. Please try again later.');
        }
        return await sock.sendMessage(
          chatId,
          {
            text: answer.slice(0, 12000),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[letmegpt] request failed:', error.message);
        return await reply('❌ LetMeGPT is temporarily unavailable. Please try again later.');
      }
    },
  },

  // ---- .openrouter (open) ----
  {
    name: 'openrouter',
    aliases: ['open', 'router', 'openrouterai'],
    description: 'Chat with Llama 3.1 405B through OpenRouter',
    usage: '.openrouter <message>',
    async execute(sock, msg, args, extra) {
      const { from, reply, prefix } = extra || {};
      const chatId = from || msg?.key?.remoteJid;
      const query = Array.isArray(args) ? args.join(' ').trim() : '';
      if (!query) {
        return reply(
          `🤖 *OpenRouter AI*\n\n` +
            `Usage: ${prefix || '.'}openrouter <your message>\n` +
            `Model: Llama 3.1 405B`,
        );
      }
      if (query.length > 12000) {
        return reply('❌ Your message is too long. Please keep it under 12,000 characters.');
      }
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) {
        return reply(
          '⚙️ OpenRouter is not configured. Set the OPENROUTER_API_KEY environment variable and try again.',
        );
      }
      if (!chatId || typeof reply !== 'function') return;
      try {
        const response = await axios.post(
          openrouterApiUrl,
          {
            model: MODEL,
            messages: [
              {
                role: 'user',
                content: query,
              },
            ],
            max_tokens: 1024,
          },
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            timeout: 60000,
            maxContentLength: 1024 * 1024,
            maxBodyLength: 1024 * 1024,
          },
        );
        const answer = response.data?.choices?.[0]?.message?.content;
        if (typeof answer !== 'string' || !answer.trim()) {
          return await reply('❌ OpenRouter did not return a response. Please try again later.');
        }
        await sock.sendMessage(
          chatId,
          {
            text: answer.trim(),
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        const status = error.response?.status;
        console.error('[openrouter] request failed:', status || error.code || 'request error');
        const message =
          status === 401 || status === 403
            ? '❌ OpenRouter rejected the configured API key. Check OPENROUTER_API_KEY.'
            : '❌ Could not get a response from OpenRouter. Please try again later.';
        await reply(message);
      }
    },
  },

  // ---- .pollinations-image (pimg) ----
  {
    name: 'pollinations-image',
    aliases: ['pimg', 'pollinations', 'pollimage'],
    description: 'Generate an image from a text prompt using Pollinations AI',
    usage: '.pollinations-image <image description>',
    async execute(sock, msg, args, extra) {
      const chatId = extra?.from || msg?.key?.remoteJid;
      const reply =
        extra?.reply ||
        ((text) =>
          sock.sendMessage(
            chatId,
            {
              text,
            },
            {
              quoted: msg,
            },
          ));
      const prompt = Array.isArray(args) ? args.join(' ').trim() : '';
      if (!prompt) {
        return reply(
          '🎨 *Pollinations Image Generator*\n\n' +
            '*Usage:* .pollinations-image <image description>\n' +
            '*Example:* .pollinations-image a golden lion\n' +
            '*Model:* Flux',
        );
      }
      if (prompt.length > PROMPT_MAX_LENGTH) {
        return reply(`Please keep the image prompt to ${PROMPT_MAX_LENGTH} characters or fewer.`);
      }
      try {
        if (typeof sock.sendPresenceUpdate === 'function') {
          await sock.sendPresenceUpdate('composing', chatId).catch(() => {});
        }
        const response = await axios.get(pollinationsImageApiUrl, {
          params: {
            prompt,
            model: 'flux',
          },
          timeout: 90000,
          maxRedirects: 0,
          maxContentLength: 1024 * 1024,
        });
        const data = response.data;
        if (data?.success === false) throw new Error('Image generation was unsuccessful.');
        const imageUrl = data?.data?.image_url || data?.image_url;
        if (typeof imageUrl !== 'string' || !imageUrl) {
          throw new Error('The image service returned no image URL.');
        }
        const { image, contentType } = await fetchImage(imageUrl);
        await sock.sendMessage(
          chatId,
          {
            image,
            mimetype: contentType.split(';')[0],
            caption: `🎨 *Generated Image*\n\n📝 *Prompt:* ${prompt}\n🎨 *Model:* Flux\n🎯 *Source:* Pollinations AI`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[pollinations-image] generation failed:', error.message || error);
        return reply('❌ Image generation failed. Please try again later.');
      }
    },
  },
];
