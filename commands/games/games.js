// commands/games/games.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const fs = require('fs');
const path = require('path');
const { sendRichApp, RICH_FALLBACK } = require('../../utils/richApp');
const { randomUUID } = require('crypto');
const { generateWAMessageFromContent } = require('@whiskeysockets/baileys');

// Helpers for .bub


const APP_HTML = fs.readFileSync(path.join(__dirname, 'bubble-app.html'), 'utf8');

// Helpers for .bird


const flappyAppHtml = fs.readFileSync(path.join(__dirname, 'flappy-app.html'), 'utf8');

// Helpers for .worm

/**
 * .snake — live Snake mini-app on the in-chat canvas (same channel as .tetris).
 * June skinned: dark card, green neon. Start on first control tap; swipe the
 * board or use the buttons / arrow keys. Session best score per card.
 */

const snakeAppHtml = fs.readFileSync(path.join(__dirname, 'snake-app.html'), 'utf8');

// Helpers for .sok


const sokobanAppHtml = fs.readFileSync(path.join(__dirname, 'sokoban-app.html'), 'utf8');

// Helpers for .tet

// .tetris — live Tetris canvas mini-app.

const tetrisAppHtml = fs.readFileSync(path.join(__dirname, 'tetris-app.html'), 'utf8');

const FALLBACK_TEXT =
  '╭─❏ 「 TETRIS 」\n' + '│ This mini-app could not render on this client.\n' + '╰───────────────';

/** Wrap the HTML app in WhatsApp's GenAI unified-response payload. */
function buildPayload(html) {
  return {
    __typename: 'GenAIUnifiedResponse',
    response_id: randomUUID(),
    sections: [
      {
        __typename: 'GenAIUnifiedResponseSection',
        view_model: {
          __typename: 'GenAISingleLayoutViewModel',
          primitive: {
            __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
            trusted_sources: [],
            payload: String(html).trim(),
          },
        },
      },
    ],
  };
}

/** Build the relayable botForwardedMessage for one jid. */
function buildMessage(jid) {
  const data = Buffer.from(JSON.stringify(buildPayload(tetrisAppHtml))).toString('base64');
  return generateWAMessageFromContent(
    jid,
    {
      botForwardedMessage: {
        message: {
          richResponseMessage: {
            messageType: 1,
            unifiedResponse: {
              data,
            },
            contextInfo: {
              isForwarded: true,
              forwardOrigin: 4,
            },
          },
        },
      },
    },
    {},
  );
}

// Helpers for .2048


const tilesAppHtml = fs.readFileSync(path.join(__dirname, 'tiles-app.html'), 'utf8');

// games commands

const commands = [
  // ---- .bubble (bub) ----
  {
    name: 'bubble',
    aliases: ['bub', 'bubbleshooter', 'shooter', 'bubbles'],
    description: 'Play a live Bubble Shooter mini-app',
    usage: '.bubble',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, APP_HTML, chatId);
      } catch (error) {
        console.error('[Bubble]', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('BUBBLE SHOOTER'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .flappy (bird) ----
  {
    name: 'flappy',
    aliases: ['bird', 'flappybird', 'playflappy'],
    description: 'Play a live Flappy flying mini-app',
    usage: '.flappy',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, flappyAppHtml, chatId);
      } catch (error) {
        console.error('[Flappy]', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('FLAPPY'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .snake (worm) ----
  {
    name: 'snake',
    aliases: ['worm', 'snakegame', 'playsnake'],
    description: 'Play a live Snake canvas mini-app (renders inside WhatsApp)',
    usage: '.snake',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, snakeAppHtml, chatId);
      } catch (error) {
        console.error('[Snake] mini-app unavailable:', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('SNAKE'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .sokoban (sok) ----
  {
    name: 'sokoban',
    aliases: ['sok', 'boxpush', 'boxes', 'boxgame'],
    description: 'Play a live Sokoban box-pushing mini-app',
    usage: '.sokoban',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, sokobanAppHtml, chatId);
      } catch (error) {
        console.error('[Sokoban]', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('SOKOBAN'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .tetris (tet) ----
  {
    name: 'tetris',
    aliases: ['tet', 'blocks', 'brickgame', 'tetrisgame'],
    description: 'Play a live Tetris canvas mini-app (renders inside WhatsApp)',
    usage: '.tetris',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        let jid = chatId;
        let built = buildMessage(jid);
        try {
          await sock.relayMessage(jid, built.message, {
            messageId: built.key.id,
          });
        } catch (relayError) {
          // LID chats sometimes refuse the raw @lid jid — retry on the alt.
          const alt = msg.key.remoteJidAlt;
          if (!alt || alt === jid) throw relayError;
          jid = alt;
          built = buildMessage(jid);
          await sock.relayMessage(jid, built.message, {
            messageId: built.key.id,
          });
        }
      } catch (error) {
        console.error('[Tetris] HTML app unavailable:', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: FALLBACK_TEXT,
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .tiles (2048) ----
  {
    name: 'tiles',
    aliases: ['2048', 'tilegame', 'play2048'],
    description: 'Play a live sliding tiles puzzle',
    usage: '.tiles',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, tilesAppHtml, chatId);
      } catch (error) {
        console.error('[Tiles]', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('TILES'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },
];
