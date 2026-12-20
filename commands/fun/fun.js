// commands/fun/fun.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
/**
 * Joke Command - Send random jokes
 */

const APIs = require('../../utils/ai/api');
const MediaAPIs = require('../../utils/media/api');
const fs = require('fs');
const path = require('path');
const ffmpegPath = require('../../utils/media/ffmpegPath');
const database = require('../../database');
const { envInt: memoryEnvInt, trimMap: trimMemoryMap, registerMemoryCleaner } = require('../../utils/runtime/memory');
// TicTacToe Game

const TicTacToe = require('../../utils/tictactoe');
const { exec } = require('child_process');
const { getTempDir, deleteTempFile } = require('../../utils/runtime/tempManager');
const { sendRichApp, RICH_FALLBACK } = require('../../utils/richApp');

// Helpers for .bomb

/**
 * Bomb Game - Interactive number guessing game
 * Thanks To Kasan
 */

// Store game state per user
const gameState = new Map();
const GAME_STATE_MAX = memoryEnvInt('JUNE_GAME_STATE_MAX', 200, { min: 10, max: 5000 });

// Helpers for .sm

const BASE = 'https://api.shizo.top/tools/meme-search';

// Helpers for .pies

const piesBASE = 'https://api.shizo.top/pies';

const VALID_COUNTRIES = [
  'india',
  'malaysia',
  'thailand',
  'china',
  'indonesia',
  'japan',
  'korea',
  'vietnam',
];

// Helpers for .xo

// Sentinel JID for the AI opponent (never matches a real user)
const BOT_ID = 'bot@tictactoe.local';

const BOT_TAG = '🤖 Bot';

// Store games globally
const games = {};
const TIC_TAC_TOE_MAX_ROOMS = memoryEnvInt('JUNE_TICTACTOE_MAX_ROOMS', 200, { min: 10, max: 5000 });
const TIC_TAC_TOE_TTL_MS = 15 * 60 * 1000;
function pruneTicTacToeRooms(now = Date.now()) {
  let removed = 0;
  for (const [id, room] of Object.entries(games)) {
    if (now - (room.createdAt || 0) > TIC_TAC_TOE_TTL_MS) { delete games[id]; removed += 1; }
  }
  const ids = Object.keys(games);
  while (ids.length > TIC_TAC_TOE_MAX_ROOMS) { delete games[ids.shift()]; removed += 1; }
  return removed;
}
registerMemoryCleaner('fun-games', () => {
  let removed = pruneTicTacToeRooms();
  const now = Date.now();
  for (const [sender, game] of gameState) {
    if (now - (game.createdAt || 0) > 3 * 60 * 1000) {
      clearTimeout(game.timeoutId);
      gameState.delete(sender);
      removed += 1;
    }
  }
  return removed + trimMemoryMap(gameState, Math.floor(GAME_STATE_MAX / 2));
});

// ───────────────────────── helpers ─────────────────────────
const SYMBOLS = {
  X: '❎',
  O: '⭕',
  1: '1️⃣',
  2: '2️⃣',
  3: '3️⃣',
  4: '4️⃣',
  5: '5️⃣',
  6: '6️⃣',
  7: '7️⃣',
  8: '8️⃣',
  9: '9️⃣',
};

const renderBoard = (game) => {
  const arr = game.render().map((v) => SYMBOLS[v] || v);
  return `${arr.slice(0, 3).join('')}\n${arr.slice(3, 6).join('')}\n${arr.slice(6).join('')}`;
};

const playerLabel = (jid) => (jid === BOT_ID ? BOT_TAG : `@${jid.split('@')[0]}`);

const mentionsOf = (...jids) => jids.filter((j) => j && j !== BOT_ID);

/** Minimax: returns the best move index (0-8) for `botSym` on `boardArr`. */
function bestBotMove(boardArr, botSym, humanSym) {
  const board = boardArr.slice();
  const checkWin = (b) => {
    const lines = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6],
    ];
    for (const [a, b2, c] of lines) {
      if (b[a] && b[a] === b[b2] && b[a] === b[c]) return b[a];
    }
    return null;
  };
  const minimax = (b, isMax, depth) => {
    const w = checkWin(b);
    if (w === botSym) return 10 - depth;
    if (w === humanSym) return depth - 10;
    if (b.every((c) => c)) return 0;
    let best = isMax ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = isMax ? botSym : humanSym;
      const score = minimax(b, !isMax, depth + 1);
      b[i] = null;
      best = isMax ? Math.max(best, score) : Math.min(best, score);
    }
    return best;
  };
  let bestScore = -Infinity;
  let bestMove = board.findIndex((c) => !c);
  for (let i = 0; i < 9; i++) {
    if (board[i]) continue;
    board[i] = botSym;
    const score = minimax(board, false, 0);
    board[i] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = i;
    }
  }
  return bestMove;
}

// ───────────────────────── move handler ─────────────────────────
async function handleTicTacToeMove(sock, msg, extra) {
  try {
    const { sender, from } = extra;
    const text = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim();
    const room = Object.values(games).find(
      (r) =>
        r.id.startsWith('tictactoe') &&
        [r.game.playerX, r.game.playerO].includes(sender) &&
        r.state === 'PLAYING',
    );
    if (!room) return false;
    const isSurrender = /^(surrender|give up)$/i.test(text);
    if (!isSurrender && !/^[1-9]$/.test(text)) return false;
    // Surrender bypasses turn check
    if (sender !== room.game.currentTurn && !isSurrender) {
      await sock.sendMessage(from, {
        text: '❌ Not your turn!',
      });
      return true;
    }
    if (isSurrender) {
      const winner = sender === room.game.playerX ? room.game.playerO : room.game.playerX;
      await sock.sendMessage(from, {
        text: `🏳️ ${playerLabel(sender)} surrendered! ${playerLabel(winner)} wins!`,
        mentions: mentionsOf(sender, winner),
      });
      delete games[room.id];
      return true;
    }
    // Apply the human move
    const ok = room.game.turn(sender === room.game.playerO, parseInt(text) - 1);
    if (!ok) {
      await sock.sendMessage(from, {
        text: '❌ Invalid move! That position is already taken.',
      });
      return true;
    }
    // If bot mode and it's the bot's turn (and game not over), make the bot move
    if (
      room.botMode &&
      !room.game.winner &&
      room.game.turns < 9 &&
      room.game.currentTurn === BOT_ID
    ) {
      const botSym = 'O';
      const humanSym = 'X';
      const idx = bestBotMove(room.game.board, botSym, humanSym);
      room.game.turn(true, idx);
    }
    await sendBoard(sock, room);
    if (room.game.winner || (room.game.turns === 9 && !room.game.winner)) {
      delete games[room.id];
    }
    return true;
  } catch (error) {
    console.error('Error in tictactoe move:', error);
    return false;
  }
}

async function sendBoard(sock, room) {
  const winner = room.game.winner;
  const isTie = room.game.turns === 9 && !winner;
  let status;
  if (winner) {
    status =
      winner === BOT_ID
        ? `🤖 ${BOT_TAG} wins! Better luck next time.`
        : `🎉 ${playerLabel(winner)} wins the game!`;
  } else if (isTie) {
    status = `🤝 It's a draw!`;
  } else {
    const sym = room.game.currentTurn === room.game.playerX ? '❎' : '⭕';
    status = `🎲 Turn: ${playerLabel(room.game.currentTurn)} (${sym})`;
  }
  const text =
    `🎮 *Tic-Tac-Toe${room.botMode ? ' vs ' + BOT_TAG : ''}*\n\n` +
    `${status}\n\n` +
    `${renderBoard(room.game)}\n\n` +
    `▢ ❎ ${playerLabel(room.game.playerX)}\n` +
    `▢ ⭕ ${playerLabel(room.game.playerO)}` +
    (!winner && !isTie ? `\n\n• Type *1-9* to move\n• Type *surrender* to give up` : '');
  const mentions = mentionsOf(
    room.game.playerX,
    room.game.playerO,
    winner || room.game.currentTurn,
  );
  await sock.sendMessage(room.x, {
    text,
    mentions,
  });
  if (!room.botMode && room.x !== room.o) {
    await sock.sendMessage(room.o, {
      text,
      mentions,
    });
  }
}

// Helpers for .tod

/**
 * .tod — Truth or Dare wheel (TEST VERSION) on the in-chat mini-app channel.
 * Spin the wheel → lands on 💙 Truth or 💗 Dare → shows a random prompt.
 * Beautiful purple/pink carnival palette. Text versions (.dare/.truth) are
 * untouched — if this test version is approved we retire those.
 */

const APP_HTML = fs.readFileSync(path.join(__dirname, 'tod-app.html'), 'utf8');

// Helpers for .ttt2

// .ttt2 — Tic-Tac-Toe 2 (TEST VERSION — candidate to replace fun/tictactoe.js)

const GAME_HTML = fs.readFileSync(path.join(__dirname, 'ttt2-app.html'), 'utf8');

// Store room games globally (handler reads this too)
const ttt2Games = {};

// ───────────────────────── card helpers ─────────────────────────
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// pushName when we have it, else the tail of the phone number
const displayName = (jid, pname) =>
  pname || (jid ? '••' + String(jid.split('@')[0]).slice(-4) : 'Player');

function winLine(b) {
  const L = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const l of L) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return l;
  return null;
}

const CARD_CSS = `*{box-sizing:border-box}html,body{margin:0;width:100%;background:transparent;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;overflow-x:hidden}
body{padding:4px}.card{width:268px;margin:0;padding:12px;border-radius:18px;background:linear-gradient(160deg,#041f22 0%,#062e33 55%,#021417 100%);color:#d7fbf6;box-shadow:0 8px 24px #0009;border:1px solid #0e6e63;text-align:center}
h1{margin:0;font-size:15px;letter-spacing:.5px;background:linear-gradient(90deg,#2dd4bf,#fbbf24);-webkit-background-clip:text;background-clip:text;color:transparent}
.mode{margin:2px 0 10px;font-size:10px;color:#fbbf24;font-weight:700;letter-spacing:2px}
.big{font-size:38px;margin:4px 0 2px}
.wt{font-size:13.5px;font-weight:800;color:#fbbf24;letter-spacing:1px;margin:0 0 8px}
.dur{font-size:12px;color:#a7e8de;line-height:1.55;margin:0}
.dur b{color:#2dd4bf}
.div{height:1px;margin:10px 6px;background:linear-gradient(90deg,transparent,#0e6e63,transparent)}
.vs{display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin:0 2px 8px}
.vs span{max-width:108px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vs .px{color:#2dd4bf}.vs .po{color:#fbbf24}
#bd{width:216px;height:216px;margin:0 auto;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.cell{cursor:pointer;border-radius:14px;background:#06272b;border:1px solid #0e5f57;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800;color:#2a5f57}
.cell.x{color:#2dd4bf}.cell.o{color:#fbbf24}
.cell.win{background:#0e5f57;box-shadow:0 0 16px #2dd4b788}
.cell:active{transform:scale(.95);background:#0a3d38}
@keyframes ttpulse{0%,100%{box-shadow:0 0 0 0 #2dd4b755}50%{box-shadow:0 0 0 6px #2dd4b71f}}
.turn{animation:ttpulse 1.8s infinite}
.turn{margin:10px 0 2px;font-size:13px;font-weight:700;color:#a7e8de;background:#06272b;border:1px solid #0e5f57;border-radius:10px;padding:8px}
.fin{margin:10px 0 2px;font-size:14px;font-weight:800;border-radius:10px;padding:9px}
.fin.win{color:#04262b;background:linear-gradient(135deg,#2dd4bf,#0d9488)}
.fin.draw{color:#2b1a02;background:linear-gradient(135deg,#fbbf24,#d97706)}
.fin.lose{color:#2b1a02;background:linear-gradient(135deg,#f87171,#b91c1c);color:#2b0505}
.hint{margin:8px 0 0;font-size:10px;color:#5da99d}
.hint b{color:#a7e8de}`;

function shell(badge, inner, extra) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CARD_CSS}</style></head><body><div class="card">
<h1>🎮 TIC-TAC-TOE 2</h1>
<p class="mode">${badge}</p>
${inner}
${extra || ''}
</div></body></html>`;
}

// PvP cards can't send taps back to the bot — so every tap answers with a
// coach bubble telling the player exactly what to type instead.
const COACH_JS = `<script>
(function(){
var tip=document.createElement('div');
tip.style.cssText='position:fixed;left:50%;bottom:18px;transform:translateX(-50%) translateY(20px);background:#0e5f57;color:#d7fbf6;font-size:12px;font-weight:700;padding:9px 14px;border-radius:999px;border:1px solid #2dd4bf;opacity:0;transition:all .25s;white-space:nowrap;z-index:9;box-shadow:0 4px 14px #000a;pointer-events:none';
document.body.appendChild(tip);
var tm=null;
function show(m){tip.textContent=m;tip.style.opacity='1';tip.style.transform='translateX(-50%) translateY(0)';if(tm)clearTimeout(tm);tm=setTimeout(function(){tip.style.opacity='0';tip.style.transform='translateX(-50%) translateY(20px)';},2200);}
var cells=document.querySelectorAll('.cell');
for(var i=0;i<cells.length;i++){(function(el){
 el.addEventListener('click',function(){
  if(el.className.indexOf('win')>=0){show('🎉 game over — .ttt2 start for a rematch');return;}
  var t=el.textContent;
  if(t==='\u2716'||t==='\u25C9'){show('taken — pick an empty number');return;}
  show('\u270D type '+t+' in the chat to play it');
  el.style.transform='scale(.94)';setTimeout(function(){el.style.transform='';},160);
 });
})(cells[i]);}
})();
</script>`;

function boardHtml(game) {
  const line = winLine(game.board);
  let cells = '';
  for (let i = 0; i < 9; i++) {
    const v = game.board[i];
    const cls =
      'cell' +
      (v === 'X' ? ' x' : v === 'O' ? ' o' : '') +
      (line && line.includes(i) ? ' win' : '');
    cells += `<div class="${cls}">${v === 'X' ? '✖' : v === 'O' ? '◉' : i + 1}</div>`;
  }
  return `<div id="bd">${cells}</div>`;
}

/** Live / finished room board card */
function stateCard(room, bannerOverride) {
  const g = room.game;
  const nameX = esc(displayName(g.playerX, room.pnameX));
  const nameO = esc(displayName(g.playerO, room.pnameO));
  const players = `<div class="vs"><span class="px">✖ ${nameX}</span><span class="po">◉ ${nameO}</span></div>`;
  let banner;
  if (bannerOverride) banner = `<div class="fin lose">${bannerOverride}</div>`;
  else if (g.winner)
    banner = `<div class="fin win">🎉 ${esc(g.winner === g.playerX ? nameX : nameO)} wins!</div>`;
  else if (g.turns >= 9) banner = `<div class="fin draw">🤝 It's a draw!</div>`;
  else {
    const isX = g.currentTurn === g.playerX;
    banner = `<div class="turn">🎲 ${esc(displayName(g.currentTurn, isX ? room.pnameX : room.pnameO))}'s turn (${isX ? '✖' : '◉'})</div>`;
  }
  const over = g.winner || g.turns >= 9;
  const hint = over
    ? `<p class="hint">run <b>.ttt2 start</b> for a rematch</p>`
    : `<p class="hint">⌨️ cards can't tap in PvP — <b>type</b> <b>1-9</b> in chat · <b>surrender</b> to give up</p>`;
  return shell(
    over ? 'GAME OVER' : room.name ? 'ROOM · ' + esc(room.name) : 'PvP ROOM',
    players + boardHtml(g) + banner + hint,
    COACH_JS,
  );
}

function waitingCard() {
  return shell(
    'PvP ROOM',
    `<div class="big">⏳</div>
<div class="wt">WAITING FOR AN OPPONENT</div>
<p class="dur">someone should type<br><b>.ttt2 start</b> to join you</p>
<div class="div"></div>
<p class="dur">or <b>.ttt2 cancel</b> to drop the room</p>`,
  );
}

function noticeCard(emoji, title, sub) {
  return shell(
    'CARD MODE',
    `<div class="big">${emoji}</div>
<div class="wt">${title}</div>
<p class="dur">${sub}</p>`,
  );
}

/** Send a card, fall back to plain text only if the canvas channel fails. */
async function sendCard(sock, msg, chatId, html, fallbackText) {
  try {
    await sendRichApp(sock, msg, html, chatId);
  } catch (error) {
    console.error('[ttt2] card unavailable:', error.message);
    await sock
      .sendMessage(
        chatId,
        {
          text: fallbackText,
        },
        {
          quoted: msg,
        },
      )
      .catch(() => {});
  }
}

// ───────────────────── rich info card menu ─────────────────────
const INFO_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;background:transparent;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;overflow-x:hidden}
body{padding:4px}.card{width:268px;margin:0;padding:14px 12px;border-radius:18px;background:linear-gradient(160deg,#041f22 0%,#062e33 55%,#021417 100%);color:#d7fbf6;box-shadow:0 8px 24px #0009;border:1px solid #0e6e63;text-align:center}
h1{margin:0;font-size:16px;letter-spacing:.5px;background:linear-gradient(90deg,#2dd4bf,#fbbf24);-webkit-background-clip:text;background-clip:text;color:transparent}
.mode{margin:3px 0 12px;font-size:10px;color:#fbbf24;font-weight:700;letter-spacing:2px}
.row{display:flex;align-items:flex-start;text-align:left;background:#06272b;border:1px solid #0e5f57;border-radius:12px;padding:9px 10px;margin-bottom:8px}
.cmd{flex:0 0 auto;font-family:monospace;font-size:12px;font-weight:700;color:#2dd4bf;background:#04262b;border:1px solid #0e5f57;border-radius:8px;padding:3px 7px;margin-right:8px}
.what{font-size:11.5px;color:#a7e8de;line-height:1.45;padding-top:2px}
.div{height:1px;margin:12px 6px;background:linear-gradient(90deg,transparent,#0e6e63,transparent)}
.dur{font-size:11.5px;color:#a7e8de;line-height:1.5;text-align:center;margin:0}
.dur b{color:#fbbf24}
</style></head><body><div class="card">
<h1>🎮 TIC-TAC-TOE 2</h1>
<p class="mode">CARD MODE</p>
<div class="row"><span class="cmd">.ttt2 start</span><span class="what">open a room (another player runs the same to join)</span></div>
<div class="row"><span class="cmd">.ttt2 bot</span><span class="what">play against the bot</span></div>
<div class="row"><span class="cmd">.ttt2 cancel</span><span class="what">cancel your waiting/active game</span></div>
<div class="div"></div>
<p class="dur">During a game: type <b>1-9</b> to move, or <b>surrender</b> to give up.</p>
</div></body></html>`;

// ───────────────────────── move handler ─────────────────────────
async function handleTtt2Move(sock, msg, extra) {
  try {
    const { sender, from } = extra;
    const text = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim();
    const room = Object.values(ttt2Games).find(
      (r) =>
        r.id.startsWith('ttt2') &&
        [r.game.playerX, r.game.playerO].includes(sender) &&
        r.state === 'PLAYING',
    );
    if (!room) return false;
    const isSurrender = /^(surrender|give up)$/i.test(text);
    if (!isSurrender && !/^[1-9]$/.test(text)) return false;
    // Surrender bypasses turn check
    if (sender !== room.game.currentTurn && !isSurrender) {
      await sendCard(
        sock,
        msg,
        from,
        noticeCard('✋', 'NOT YOUR TURN', 'wait for your turn — check the 🎲 banner'),
        '❌ Not your turn!',
      );
      return true;
    }
    if (isSurrender) {
      const loserIsX = sender === room.game.playerX;
      const loser = loserIsX ? room.pnameX : room.pnameO;
      const winner = loserIsX ? room.pnameO : room.pnameX;
      await sendCard(
        sock,
        msg,
        room.x,
        stateCard(
          room,
          `🏳️ ${esc(displayName(sender, loser))} surrendered — ${esc(displayName(loserIsX ? room.game.playerO : room.game.playerX, winner))} wins!`,
        ),
        '🏳️ Surrender — game over.',
      );
      if (!room.botMode && room.x !== room.o) {
        await sendCard(
          sock,
          msg,
          room.o,
          stateCard(room, `🏳️ ${esc(displayName(sender, loser))} surrendered!`),
          '🏳️ Surrender — game over.',
        );
      }
      delete ttt2Games[room.id];
      return true;
    }
    // Apply the move
    const ok = room.game.turn(sender === room.game.playerO, parseInt(text) - 1);
    if (!ok) {
      await sendCard(
        sock,
        msg,
        from,
        noticeCard('✖', 'CELL ALREADY TAKEN', 'pick an empty number (1-9)'),
        '❌ Invalid move! That position is already taken.',
      );
      return true;
    }
    await sendCard(sock, msg, room.x, stateCard(room), '🎮 Tic-Tac-Toe 2');
    if (room.x !== room.o) {
      await sendCard(sock, msg, room.o, stateCard(room), '🎮 Tic-Tac-Toe 2');
    }
    if (room.game.winner || (room.game.turns === 9 && !room.game.winner)) {
      delete ttt2Games[room.id];
    }
    return true;
  } catch (error) {
    console.error('Error in ttt2 move:', error);
    return false;
  }
}

// fun commands

const commands = [
  // ---- .bomb ----
  {
    name: 'bomb',
    aliases: ['bom', 'bombgame', 'playbomb'],
    description: 'Play bomb game - pick numbers 1-9, avoid the bomb!',
    usage: '.bomb',
    gameState,
    async execute(sock, msg, args, extra) {
      try {
        const sender = extra.sender;
        const timeout = 180000;
        // 3 minutes

        // Check if user already has an active game
        if (gameState.has(sender)) {
          const game = gameState.get(sender);
          // Check if user wants to surrender
          const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
          if (text.toLowerCase().trim() === 'suren' || text.toLowerCase().trim() === 'surrender') {
            const bombBox = game.array.find((v) => v.emot === '💥');
            await extra.reply(
              `*You surrendered!* 💣\n\nThe bomb was in box number ${bombBox.number}.`,
            );
            clearTimeout(game.timeoutId);
            gameState.delete(sender);
            return;
          }
          // Check if user sent a number (1-9)
          const number = parseInt(text.trim());
          if (isNaN(number) || number < 1 || number > 9) {
            return;
          }
          // Find the box at this position
          const selectedBox = game.array.find((v) => v.position === number);
          if (!selectedBox || selectedBox.state) {
            return;
          }
          // Mark box as opened
          selectedBox.state = true;
          // Check if it's the bomb
          if (selectedBox.emot === '💥') {
            // Game over - hit the bomb!
            let teks = `💥 *B O M B  E X P L O D E D!*\n\n`;
            teks += `You selected box number ${selectedBox.number} and...\n\n`;
            teks += `💣 *BOOM!* 💣\n\n`;
            teks += `Game Over! Points deducted.\n\n`;
            teks += `*Final Result:*\n`;
            for (let i = 0; i < game.array.length; i += 3) {
              teks +=
                game.array
                  .slice(i, i + 3)
                  .map((v) => v.emot)
                  .join('') + '\n';
            }
            await sock.sendMessage(
              extra.from,
              {
                text: teks,
              },
              {
                quoted: game.msg,
              },
            );
            clearTimeout(game.timeoutId);
            gameState.delete(sender);
            return;
          }
          // Check if all safe boxes are opened (win condition)
          const safeBoxes = game.array.filter((v) => v.emot === '✅');
          const openedSafeBoxes = safeBoxes.filter((v) => v.state);
          if (openedSafeBoxes.length === safeBoxes.length) {
            // Win! All safe boxes opened
            let teks = `🎉 *YOU WIN!*\n\n`;
            teks += `Congratulations! You successfully opened all safe boxes!\n\n`;
            teks += `*Final Result:*\n`;
            for (let i = 0; i < game.array.length; i += 3) {
              teks +=
                game.array
                  .slice(i, i + 3)
                  .map((v) => v.emot)
                  .join('') + '\n';
            }
            teks += `\n✅ Points added!`;
            await sock.sendMessage(
              extra.from,
              {
                text: teks,
              },
              {
                quoted: game.msg,
              },
            );
            clearTimeout(game.timeoutId);
            gameState.delete(sender);
            return;
          }
          // Update game board
          let teks = `乂  *B O M B*\n\n`;
          teks += `Box number ${selectedBox.number} opened: ${selectedBox.emot}\n\n`;
          teks += `Send number *1* - *9* to open a box:\n\n`;
          for (let i = 0; i < game.array.length; i += 3) {
            teks +=
              game.array
                .slice(i, i + 3)
                .map((v) => (v.state ? v.emot : v.number))
                .join('') + '\n';
          }
          teks += `\nTimeout : [ *${timeout / 1000 / 60} minutes* ]\n`;
          teks += `Type *suren* to surrender.`;
          await sock.sendMessage(
            extra.from,
            {
              text: teks,
            },
            {
              quoted: game.msg,
            },
          );
          return;
        }
        // Start new game
        const bom = ['💥', '✅', '✅', '✅', '✅', '✅', '✅', '✅', '✅'].sort(
          () => Math.random() - 0.5,
        );
        const number = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
        const array = bom.map((v, i) => ({
          emot: v,
          number: number[i],
          position: i + 1,
          state: false,
        }));
        let teks = `乂  *B O M B*\n\n`;
        teks += `Send number *1* - *9* to open the *9* boxes below:\n\n`;
        for (let i = 0; i < array.length; i += 3) {
          teks +=
            array
              .slice(i, i + 3)
              .map((v) => (v.state ? v.emot : v.number))
              .join('') + '\n';
        }
        teks += `\nTimeout : [ *${timeout / 1000 / 60} minutes* ]\n`;
        teks += `If you get the box with the bomb, points will be deducted. Type *suren* to surrender.`;
        const gameMsg = await sock.sendMessage(
          extra.from,
          {
            text: teks,
            contextInfo: {
              externalAdReply: {
                title: 'Bomb Game',
                body: 'Avoid the bomb!',
                thumbnailUrl: 'https://telegra.ph/file/b3138928493e78b55526f.jpg',
                sourceUrl: '',
                mediaType: 1,
                renderLargerThumbnail: true,
              },
            },
          },
          {
            quoted: msg,
          },
        );
        // Set timeout
        const timeoutId = setTimeout(() => {
          if (gameState.has(sender)) {
            const game = gameState.get(sender);
            const bombBox = game.array.find((v) => v.emot === '💥');
            sock.sendMessage(
              extra.from,
              {
                text: `*Time's up!* ⏰\n\nThe bomb was in box number ${bombBox.number}.`,
              },
              {
                quoted: game.msg,
              },
            );
            gameState.delete(sender);
          }
        }, timeout);
        // Store game state
        trimMemoryMap(gameState, GAME_STATE_MAX - 1);
        gameState.set(sender, {
          createdAt: Date.now(),
          msg: gameMsg,
          array: array,
          timeoutId: timeoutId,
        });
        // Cleanup game state after timeout + 1 minute
        setTimeout(() => {
          if (gameState.has(sender)) {
            gameState.delete(sender);
          }
        }, timeout + 60000);
      } catch (error) {
        console.error('Error in bomb command:', error);
        return extra.reply('❌ Error: ' + (error.message || 'Unknown error occurred'));
      }
    },
  },

  // ---- .compliment (comp) ----
  {
    name: 'compliment',
    aliases: ['comp', 'praise', 'complements'],
    description: 'Send a random compliment',
    usage: '.compliment [@user]',
    desc: 'Get a random compliment',
    execute: async (sock, msg, args) => {
      try {
        const compliments = [
          "You're an awesome friend! 💙",
          'You light up the room! ✨',
          "You're someone's reason to smile! 😊",
          "You're even better than a unicorn! 🦄",
          "You're a gift to those around you! 🎁",
          "You're a smart cookie! 🍪",
          "You're awesome! 🌟",
          'You have the best laugh! 😄',
          "You're gorgeous! 💖",
          "You're more helpful than you realize! 🤝",
          'You have a great sense of humor! 😂',
          "You're really something special! ⭐",
          "You're an incredible friend! 🫂",
          'Your perspective is refreshing! 🌈',
          "You're making a difference! 🌍",
          "You're stronger than you think! 💪",
          'Your smile is contagious! 😁',
          "You're one of a kind! 💎",
          'You bring out the best in people! 👏',
          "You're inspiring! 🌟",
        ];
        const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        const randomCompliment = compliments[Math.floor(Math.random() * compliments.length)];
        if (mentioned.length > 0) {
          await sock.sendMessage(
            msg.key.remoteJid,
            {
              text: `${randomCompliment}`,
              mentions: mentioned,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await sock.sendMessage(
            msg.key.remoteJid,
            {
              text: `${randomCompliment}`,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        console.error('Compliment Error:', error);
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            text: `❌ Error: ${error.message}`,
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .fact ----
  {
    name: 'fact',
    aliases: ['randomfact', 'facts', 'didyouknow'],
    description: 'Get a random fact or quote',
    usage: '.fact',
    async execute(sock, msg, args, extra) {
      await extra.react('💡');
      try {
        const { data } = await axios.get('https://api.shizo.top/quote/quotes?apikey=shizo');
        if (!data.status || !data.result) {
          throw new Error('No result returned.');
        }
        await extra.reply(`💡 *Random Fact*\n\n_${data.result}_`);
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .flirt (fli) ----
  {
    name: 'flirt',
    aliases: ['fli', 'pickup', 'flirtline'],
    description: 'Send a random flirty pickup line',
    usage: '.flirt [@user]',
    desc: 'Get a random flirty pickup line',
    execute: async (sock, msg, args, extra) => {
      try {
        // Fetch flirt message from API
        const response = await axios.get('https://api.shizo.top/quote/flirt?apikey=shizo');
        if (!response.data || !response.data.status || !response.data.result) {
          throw new Error('Invalid API response');
        }
        const flirtText = response.data.result;
        const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        if (mentioned.length > 0) {
          await sock.sendMessage(
            extra.from,
            {
              text: flirtText,
              mentions: mentioned,
            },
            {
              quoted: msg,
            },
          );
        } else {
          await extra.reply(flirtText);
        }
      } catch (error) {
        console.error('Flirt Error:', error);
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .gayrate (gay) ----
  {
    name: 'gayrate',
    aliases: ['gay', 'gaytest', 'gaymeter'],
    description: 'Playful gay percentage. Reply or mention a user.',
    usage: '.gayrate (reply or @user)',
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
        const mentioned = ctx.mentionedJid || [];
        let targetId = null;
        if (mentioned.length) targetId = mentioned[0];
        else if (ctx.participant) targetId = ctx.participant;
        else targetId = extra.sender;
        const targetTag = `@${(targetId || extra.sender).split('@')[0]}`;
        // deterministic-ish but random: base on id to make repeatable so it's less spammy
        const base = (targetId || extra.sender)
          .toString()
          .split('')
          .reduce((s, c) => s + c.charCodeAt(0), 0);
        const percent = ((base % 101) + Math.floor(Math.random() * 7)) % 101;
        // 0-100

        const messages = [
          `${targetTag} is ${percent}% fabulous 🌈`,
          `💖 Compatibility with rainbows: ${percent}% for ${targetTag}`,
          `${targetTag} score: ${percent}% pure glitter ✨`,
        ];
        const out = messages[Math.floor(Math.random() * messages.length)];
        await sock.sendMessage(
          extra.from,
          {
            text: out,
            mentions: [targetId],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[gayrate] ERROR:', error);
        await extra.reply('❌ Something went wrong.');
      }
    },
  },

  // ---- .insult (burn) ----
  {
    name: 'insult',
    aliases: ['burn', 'insultme', 'roast'],
    description: 'Give a silly insult to a user. Reply or mention to target someone.',
    usage: '.insult (reply or @user)',
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
        const mentioned = ctx.mentionedJid || [];
        let targetId = null;
        if (mentioned.length) targetId = mentioned[0];
        else if (ctx.participant) targetId = ctx.participant;
        else targetId = extra.sender;
        const targetTag = `@${(targetId || extra.sender).split('@')[0]}`;
        const insults = [
          "You're as useful as a white crayon.",
          "I'd call you sharp, but that would be offensive to pencils.",
          "You're like a cloud. When you disappear, it's a beautiful day.",
          'You bring everyone so much joy... when you leave the room.',
          "If laziness was an Olympic sport, you'd come in fourth — so you wouldn't have to walk up to the podium.",
        ];
        const line = insults[Math.floor(Math.random() * insults.length)];
        await sock.sendMessage(
          extra.from,
          {
            text: `${line}`,
            mentions: [targetId],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[insult] ERROR:', error);
        await extra.reply('❌ Something went wrong.');
      }
    },
  },

  // ---- .joke ----
  {
    name: 'joke',
    aliases: ['jokes', 'randomjoke', 'funnyjoke'],
    description: 'Get random joke',
    usage: '.joke',
    async execute(sock, msg, args, extra) {
      try {
        const joke = await APIs.getJoke();
        let text = `${joke.setup}\n\n${joke.punchline}`;
        await extra.reply(text);
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .meme ----
  {
    name: 'meme',
    aliases: ['memes', 'randommeme', 'memepic'],
    description: 'Get random memes',
    usage: '.meme',
    async execute(sock, msg, args, extra) {
      try {
        const meme = await MediaAPIs.getMeme();
        const imageBuffer = await axios.get(meme.url, {
          responseType: 'arraybuffer',
        });
        await sock.sendMessage(
          extra.from,
          {
            image: Buffer.from(imageBuffer.data),
            caption: `😂 *${meme.title}*\n\n📱 From: r/${meme.subreddit}\n👤 By: ${meme.author}\n⬆️ Upvotes: ${meme.ups}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        await extra.reply(`❌ Error: ${error.message}`);
      }
    },
  },

  // ---- .memesearch (sm) ----
  {
    name: 'memesearch',
    aliases: ['sm', 'smeme', 'gifsearch', 'gif', 'findmeme'],
    description: 'Search for a meme',
    usage: '.memesearch <query>',
    desc: 'Search and get memes',
    execute: async (sock, msg, args, extra) => {
      try {
        const query = args.join(' ').trim();
        if (!query) {
          return await extra.reply('Usage: .memesearch <query>\n\nExample: .memesearch hello');
        }
        // Fetch meme from API
        const url = `${BASE}?apikey=shizo&query=${encodeURIComponent(query)}`;
        const response = await axios.get(url, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
          },
        });
        const mediaBuffer = Buffer.from(response.data);
        // Verify buffer is valid
        if (!mediaBuffer || mediaBuffer.length === 0) {
          throw new Error('Empty response from API');
        }
        // Check file size limits (WhatsApp has limits: 16MB for videos, 5MB for images)
        const maxVideoSize = 16 * 1024 * 1024;
        // 16MB
        const maxImageSize = 5 * 1024 * 1024;
        // 5MB

        // Check content type to determine if it's GIF, image, or video
        const contentType = response.headers['content-type'] || '';
        // Check file signature (magic bytes) for better detection
        const fileHeader = mediaBuffer.slice(0, 6).toString('ascii');
        const isGIF =
          fileHeader === 'GIF89a' || fileHeader === 'GIF87a' || contentType.includes('gif');
        // Determine media type and send accordingly
        if (isGIF) {
          // Check size for GIF
          if (mediaBuffer.length > maxVideoSize) {
            throw new Error(
              `GIF file too large: ${(mediaBuffer.length / 1024 / 1024).toFixed(2)}MB (max 16MB)`,
            );
          }
          // Convert GIF to MP4 for better WhatsApp compatibility
          const tempDir = getTempDir();
          const timestamp = Date.now();
          const gifPath = path.join(tempDir, `meme_gif_${timestamp}.gif`);
          const mp4Path = path.join(tempDir, `meme_mp4_${timestamp}.mp4`);
          let mp4Buffer = null;
          try {
            // Write GIF to temp file
            fs.writeFileSync(gifPath, mediaBuffer);
            // Convert GIF to MP4 using FFmpeg
            const ffmpegCmd = `"${ffmpegPath()}" -i "${gifPath}" -vf "fps=15,scale=512:512:flags=lanczos:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libx264 -pix_fmt yuv420p -movflags +faststart -fps_mode vfr -y "${mp4Path}"`;
            await new Promise((resolve, reject) => {
              exec(
                ffmpegCmd,
                {
                  maxBuffer: 10 * 1024 * 1024,
                },
                (error) => {
                  if (error) {
                    reject(error);
                  } else {
                    resolve();
                  }
                },
              );
            });
            // Read MP4 file
            if (!fs.existsSync(mp4Path)) {
              throw new Error('MP4 output file not found');
            }
            mp4Buffer = fs.readFileSync(mp4Path);
            // Check MP4 size
            if (mp4Buffer.length > maxVideoSize) {
              throw new Error(
                `MP4 file too large: ${(mp4Buffer.length / 1024 / 1024).toFixed(2)}MB`,
              );
            }
            // Send MP4 as video with gifPlayback
            const result = await sock.sendMessage(
              extra.from,
              {
                video: mp4Buffer,
                mimetype: 'video/mp4',
                gifPlayback: true,
              },
              {
                quoted: msg,
              },
            );
            if (!result) {
              throw new Error('Video send returned no result');
            }
          } catch (convertError) {
            // Fallback: try sending original GIF as document
            try {
              const result = await sock.sendMessage(
                extra.from,
                {
                  document: mediaBuffer,
                  mimetype: 'image/gif',
                  fileName: `meme_${query.replace(/\s+/g, '_')}.gif`,
                },
                {
                  quoted: msg,
                },
              );
              if (!result) {
                throw new Error('Document send returned no result');
              }
            } catch (docError) {
              throw new Error(`Failed to send meme: ${convertError.message}`);
            }
          } finally {
            // Cleanup temp files
            try {
              deleteTempFile(gifPath);
              deleteTempFile(mp4Path);
            } catch (cleanupError) {
              // Ignore cleanup errors
            }
          }
        } else if (contentType.includes('video') || contentType.includes('mp4')) {
          // Check size for video
          if (mediaBuffer.length > maxVideoSize) {
            throw new Error(
              `Video file too large: ${(mediaBuffer.length / 1024 / 1024).toFixed(2)}MB (max 16MB)`,
            );
          }
          await sock.sendMessage(
            extra.from,
            {
              video: mediaBuffer,
              mimetype: 'video/mp4',
            },
            {
              quoted: msg,
            },
          );
        } else {
          // Check size for image
          if (mediaBuffer.length > maxImageSize) {
            throw new Error(
              `Image file too large: ${(mediaBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`,
            );
          }
          await sock.sendMessage(
            extra.from,
            {
              image: mediaBuffer,
            },
            {
              quoted: msg,
            },
          );
        }
      } catch (error) {
        await extra.reply(`❌ Failed to fetch meme: ${error.message}`);
      }
    },
  },

  // ---- .paranoia (par) ----
  {
    name: 'paranoia',
    aliases: ['par', 'paranoiaq', 'paranoiagame'],
    description: 'Get a random paranoia question',
    usage: '.paranoia',
    async execute(sock, msg, args, extra) {
      await extra.react('😱');
      try {
        const { data } = await axios.get('https://api.truthordarebot.xyz/v1/paranoia');
        const question = data.question || data.result || JSON.stringify(data);
        await extra.reply(`😱 *Paranoia*\n\n_${question}_`);
      } catch (e) {
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .pickupline (rizz) ----
  {
    name: 'pickupline',
    aliases: ['rizz', 'rizzline', 'rizzup'],
    description: 'Get a random pickup line',
    usage: '.pickupline',
    async execute(sock, msg, args, extra) {
      await extra.react('😏');
      try {
        const { data } = await axios.get('https://api.jcwyt.com/pickup');
        // API returns plain text or { line: "..." }
        const line =
          typeof data === 'string' ? data : data.line || data.pickup || JSON.stringify(data);
        await extra.reply(`😏 *Pickup Line*\n\n_${line}_`);
      } catch (e) {
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .pies ----
  {
    name: 'pies',
    aliases: ['pie', 'india', 'malaysia', 'thailand', 'china', 'indonesia', 'japan', 'korea', 'vietnam', 'piepic'],
    description: 'Get a random pies image by country',
    usage: '.pies <country>',
    desc: 'Get random pies images by country',
    execute: async (sock, msg, args, extra) => {
      try {
        // Get the message text to extract the command used
        const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
        // Extract command from message (e.g., ".india" or ".pies india")
        const prefix = database.getBotSetting('prefix') || '.';
        const parts = text.trim().split(/\s+/);
        const commandUsed = parts[0]?.replace(prefix, '').toLowerCase() || '';
        let country = '';
        // If the command itself is a country name, use it
        if (VALID_COUNTRIES.includes(commandUsed)) {
          country = commandUsed;
        } else {
          // Otherwise, get country from args
          country = (args[0] || '').toLowerCase();
        }
        if (!country) {
          return await extra.reply(
            `Usage: .pies <country>\n\nCountries: ${VALID_COUNTRIES.join(', ')}`,
          );
        }
        if (!VALID_COUNTRIES.includes(country)) {
          return await extra.reply(
            `❌ Unsupported country: ${country}\n\nTry one of: ${VALID_COUNTRIES.join(', ')}`,
          );
        }
        // Fetch image from API
        const url = `${piesBASE}/${country}?apikey=shizo`;
        const response = await axios.get(url, {
          responseType: 'arraybuffer',
          headers: {
            'User-Agent': 'Mozilla/5.0',
          },
        });
        const imageBuffer = Buffer.from(response.data);
        // Verify it's an image
        const contentType = response.headers['content-type'] || '';
        if (!contentType.includes('image')) {
          throw new Error('API did not return an image');
        }
        await sock.sendMessage(
          extra.from,
          {
            image: imageBuffer,
            caption: `pies: ${country}`,
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('Error in pies command:', error);
        await extra.reply(`❌ Failed to fetch image: ${error.message}`);
      }
    },
  },

  // ---- .question (que) ----
  {
    name: 'question',
    aliases: ['que', 'randomq', 'trivia'],
    description: 'Get a random trivia question',
    usage: '.question',
    async execute(sock, msg, args, extra) {
      await extra.react('❓');
      try {
        const { data } = await axios.get(
          'https://opentdb.com/api.php?amount=1&type=multiple&encode=url3986',
        );
        if (data.response_code !== 0 || !data.results?.length) {
          return extra.reply('❌ Could not fetch a question. Try again.');
        }
        const q = data.results[0];
        // Decode URL-encoded strings
        const decode = (str) => decodeURIComponent(str);
        const question = decode(q.question);
        const category = decode(q.category);
        const difficulty = decode(q.difficulty);
        const correct = decode(q.correct_answer);
        // Shuffle all 4 options
        const options = [correct, ...q.incorrect_answers.map(decode)].sort(
          () => Math.random() - 0.5,
        );
        const labels = ['🅰️', '🅱️', '🅲️', '🅳️'];
        const optionList = options.map((opt, i) => `${labels[i]} ${opt}`).join('\n');
        // Find which label is the correct answer
        const correctLabel = labels[options.indexOf(correct)];
        const text =
          `❓ *Random Question*\n\n` +
          `📂 _${category}_ • 🔥 _${difficulty}_\n\n` +
          `*${question}*\n\n` +
          `${optionList}\n\n` +
          `||✅ Answer: ${correctLabel} ${correct}||`;
        await extra.reply(text);
      } catch (e) {
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .quotes (qs) ----
  {
    name: 'quotes',
    aliases: ['qs', 'quote', 'randomquote'],
    description: 'Get a random fact or quote',
    usage: '.quotes fact',
    async execute(sock, msg, args, extra) {
      await extra.react('💡');
      try {
        const { data } = await axios.get('https://api.shizo.top/quote/quotes?apikey=shizo');
        if (!data.status || !data.result) {
          throw new Error('No result returned.');
        }
        await extra.reply(`💡 *Random Fact*\n\n_${data.result}_`);
        await extra.react('✅');
      } catch (e) {
        await extra.react('❌');
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },

  // ---- .ship ----
  {
    name: 'ship',
    aliases: ['shipit', 'match', 'shipusers'],
    description: 'Ship two users randomly or mention/reply to specific users.',
    usage: '.ship (random) OR .ship @user1 @user2 OR reply with .ship',
    groupOnly: true,
    async execute(sock, msg, args, extra) {
      try {
        const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
        const mentioned = ctx.mentionedJid || [];
        let a = null;
        let b = null;
        // If two mentions -> use them
        if (mentioned.length >= 2) {
          a = mentioned[0];
          b = mentioned[1];
        } else if (mentioned.length === 1) {
          // one mention: pair mentioned with sender
          a = mentioned[0];
          b = extra.sender;
        } else if (ctx.participant) {
          // replied to someone: pair replied user with sender
          a = ctx.participant;
          b = extra.sender;
        } else {
          // No mentions or reply: select 2 random group members
          if (extra.isGroup && extra.groupMetadata?.participants) {
            const participants = extra.groupMetadata.participants
              .map((p) => p.id)
              .filter((id) => id !== sock.user.id);
            // Exclude bot

            if (participants.length >= 2) {
              // Randomly select 2 different users
              const shuffled = participants.sort(() => Math.random() - 0.5);
              a = shuffled[0];
              b = shuffled[1];
            } else {
              return extra.reply('❌ Not enough members to ship!');
            }
          } else {
            return extra.reply('❌ This command works only in groups!');
          }
        }
        // names (friendly)
        const nameOf = (id) => `@${id.split('@')[0]}`;
        // create a deterministic percent from concatenated ids
        const seed = (a + b).split('').reduce((s, c) => s + c.charCodeAt(0), 0);
        const love = Math.abs((seed * 7) % 101);
        // 0-100

        // fun ship phrases
        const hearts = ['💖', '💕', '💘', '💞', '💓'];
        const heart = hearts[Math.floor(Math.random() * hearts.length)];
        const phrases = [
          `${nameOf(a)} + ${nameOf(b)} = ${love}% ${heart}\nLooks promising!`,
          `${nameOf(a)} x ${nameOf(b)} = ${love}%\nNot bad, keep flirting 😉`,
          `${nameOf(a)} & ${nameOf(b)} Compatibility: ${love}%\n${love > 75 ? 'A strong match ❤️' : love > 40 ? 'Could work 🤝' : 'Mostly chaos 😂'}`,
        ];
        const out = phrases[Math.floor(Math.random() * phrases.length)];
        await sock.sendMessage(
          extra.from,
          {
            text: out,
            mentions: [a, b],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[ship] ERROR:', error);
        await extra.reply('❌ Something went wrong while shipping.');
      }
    },
  },

  // ---- .tictactoe (xo) ----
  {
    name: 'tictactoe',
    aliases: ['xo', 'ttt', 'tictac'],
    description: 'Play Tic-Tac-Toe (vs another player or vs the bot)',
    usage: '.tictactoe ttt start | .ttt bot | .ttt cancel',
    games,
    async execute(sock, msg, args, extra) {
      try {
        const { sender, from, reply } = extra;
        const sub = (args[0] || '').toLowerCase();
        // No args → show usage
        if (!sub) {
          return reply(
            `🎮 *Tic-Tac-Toe*\n` +
              `━━━━━━━━━━━━━━━\n` +
              `▢ \`.ttt start\`  – open a room (another player runs the same to join)\n` +
              `▢ \`.ttt bot\`    – play against the bot\n` +
              `▢ \`.ttt cancel\` – cancel your waiting/active game\n\n` +
              `During a game: type *1-9* to move, or *surrender* to give up.`,
          );
        }
        // Find any existing room this sender is in
        const existingRoom = Object.values(games).find(
          (r) => r.id.startsWith('tictactoe') && [r.game.playerX, r.game.playerO].includes(sender),
        );
        // ── cancel ────────────────────────────────────────────────
        if (sub === 'cancel') {
          if (!existingRoom) return reply('❌ You are not in any game.');
          delete games[existingRoom.id];
          return reply('🛑 Your tic-tac-toe game has been cancelled.');
        }
        if (existingRoom && existingRoom.state === 'PLAYING') {
          return reply('❌ You are still in a game. Type *surrender* to quit, or *.ttt cancel*.');
        }
        if (existingRoom && existingRoom.state === 'WAITING') {
          return reply('⏳ You already have a room waiting. Type *.ttt cancel* to drop it.');
        }
        // ── play vs bot ───────────────────────────────────────────
        if (sub === 'bot') {
          const room = {
            id: 'tictactoe-' + Date.now(),
            x: from,
            o: from,
            // same chat (vs bot)
            botMode: true,
            game: new TicTacToe(sender, BOT_ID),
            // human=X, bot=O
            state: 'PLAYING',
            createdAt: Date.now(),
          };
          pruneTicTacToeRooms();
          pruneTicTacToeRooms();
        games[room.id] = room;
          await sock.sendMessage(
            from,
            {
              text:
                `🎮 *Tic-Tac-Toe vs ${BOT_TAG}*\n\n` +
                `${renderBoard(room.game)}\n\n` +
                `▢ You: ❎  |  Bot: ⭕\n` +
                `▢ Your move first — type *1-9*\n` +
                `▢ Type *surrender* to give up`,
              mentions: mentionsOf(sender),
            },
            {
              quoted: msg,
            },
          );
          return;
        }
        // ── start / named room (multiplayer) ──────────────────────
        const roomName =
          sub === 'start' ? args.slice(1).join(' ').trim() || '' : args.join(' ').trim();
        // Look for existing waiting room
        const waiting = Object.values(games).find(
          (r) =>
            r.state === 'WAITING' &&
            r.id.startsWith('tictactoe') &&
            !r.botMode &&
            (roomName ? r.name === roomName : !r.name),
        );
        if (waiting) {
          // Join existing room
          waiting.o = from;
          waiting.game.playerO = sender;
          waiting.state = 'PLAYING';
          const text =
            `🎮 *Tic-Tac-Toe Started!*\n\n` +
            `${renderBoard(waiting.game)}\n\n` +
            `▢ ❎ ${playerLabel(waiting.game.playerX)}\n` +
            `▢ ⭕ ${playerLabel(waiting.game.playerO)}\n\n` +
            `🎲 Turn: ${playerLabel(waiting.game.currentTurn)}\n` +
            `▢ Type *1-9* to play, *surrender* to give up.`;
          await sock.sendMessage(from, {
            text,
            mentions: mentionsOf(waiting.game.playerX, waiting.game.playerO),
          });
          return;
        }
        // Create new waiting room
        const room = {
          id: 'tictactoe-' + Date.now(),
          x: from,
          o: '',
          game: new TicTacToe(sender, 'o'),
          // playerO will be set on join
          state: 'WAITING',
          createdAt: Date.now(),
        };
        if (roomName) room.name = roomName;
        pruneTicTacToeRooms();
        games[room.id] = room;
        await reply(
          `⏳ *Waiting for an opponent…*\n` +
            `Have someone type *.ttt start${roomName ? ' ' + roomName : ''}* to join.\n\n` +
            `Or type *.ttt cancel* to drop the room.`,
        );
      } catch (error) {
        console.error('Error in tictactoe command:', error);
        await extra.reply('❌ Error starting game. Please try again.');
      }
    },
    handleTicTacToeMove: handleTicTacToeMove,
  },

  // ---- .tod ----
  {
    name: 'tod',
    aliases: ['truthordare', 'spin', 'truthdare'],
    description: 'TEST: Truth or Dare wheel - mini-app version (render in chat)',
    usage: '.tod',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from || msg.key.remoteJid;
      try {
        await sendRichApp(sock, msg, APP_HTML, chatId);
      } catch (error) {
        console.error('[ToD] mini-app unavailable:', error.message);
        await sock
          .sendMessage(
            chatId,
            {
              text: RICH_FALLBACK('TRUTH OR DARE'),
            },
            {
              quoted: msg,
            },
          )
          .catch(() => {});
      }
    },
  },

  // ---- .ttt2 ----
  {
    name: 'ttt2',
    aliases: ['xo2', 'tictactoebot', 'tictac2'],
    description: 'TEST: Tic-Tac-Toe 2 - fully card based (menu, rooms, board)',
    usage: '.ttt2',
    games: ttt2Games,
    async execute(sock, msg, args, extra) {
      try {
        const { sender, from, reply } = extra;
        const chatId = from || msg.key.remoteJid;
        const pname = msg.pushName || null;
        const sub = (args[0] || '').toLowerCase();
        // No args → rich info card menu
        if (!sub || ['help', 'menu', 'info', '?'].includes(sub)) {
          await sendCard(
            sock,
            msg,
            chatId,
            INFO_HTML,
            '🎮 *Tic-Tac-Toe2 card mode*\n▢ `.ttt2 start` – open a room\n▢ `.ttt2 bot` – play vs bot\n▢ `.ttt2 cancel` – cancel\nDuring a game: type *1-9* or *surrender*.',
          );
          return;
        }
        // Find any existing room this sender is in
        const existingRoom = Object.values(ttt2Games).find(
          (r) => r.id.startsWith('ttt2') && [r.game.playerX, r.game.playerO].includes(sender),
        );
        // ── cancel ────────────────────────────────────────────────
        if (sub === 'cancel') {
          if (!existingRoom) {
            await sendCard(
              sock,
              msg,
              chatId,
              noticeCard('🤷', 'NOT IN ANY GAME', 'run <b>.ttt2 start</b> to open a room'),
              '❌ You are not in any game.',
            );
            return;
          }
          delete ttt2Games[existingRoom.id];
          await sendCard(
            sock,
            msg,
            chatId,
            noticeCard('🛑', 'ROOM CLOSED', 'your tic-tac-toe game was cancelled'),
            '🛑 Your tic-tac-toe game has been cancelled.',
          );
          return;
        }
        if (existingRoom && existingRoom.state === 'PLAYING') {
          await sendCard(
            sock,
            msg,
            chatId,
            noticeCard(
              '🎮',
              'ALREADY IN A GAME',
              'type <b>surrender</b> to quit, or <b>.ttt2 cancel</b>',
            ),
            '❌ You are still in a game. Type *surrender* to quit, or *.ttt2 cancel*.',
          );
          return;
        }
        if (existingRoom && existingRoom.state === 'WAITING') {
          await sendCard(
            sock,
            msg,
            chatId,
            noticeCard('⏳', 'ROOM ALREADY WAITING', 'type <b>.ttt2 cancel</b> to drop it'),
            '⏳ You already have a room waiting. Type *.ttt2 cancel* to drop it.',
          );
          return;
        }
        // ── play vs bot (canvas mini-app) ─────────────────────────
        if (sub === 'bot' || sub === 'cpu' || sub === 'ai') {
          try {
            await sendRichApp(sock, msg, GAME_HTML, chatId);
          } catch (error) {
            console.error('[ttt2] mini-app unavailable:', error.message);
            await sock
              .sendMessage(
                chatId,
                {
                  text: RICH_FALLBACK('TIC-TAC-TOE 2'),
                },
                {
                  quoted: msg,
                },
              )
              .catch(() => {});
          }
          return;
        }
        // ── start / named room (multiplayer, card based) ──────────
        const roomName =
          sub === 'start' ? args.slice(1).join(' ').trim() || '' : args.join(' ').trim();
        // Look for existing waiting room
        const waiting = Object.values(ttt2Games).find(
          (r) =>
            r.state === 'WAITING' &&
            r.id.startsWith('ttt2') &&
            (roomName ? r.name === roomName : !r.name),
        );
        if (waiting) {
          // Join existing room
          waiting.o = from;
          waiting.game.playerO = sender;
          waiting.pnameO = pname;
          waiting.state = 'PLAYING';
          await sendCard(sock, msg, chatId, stateCard(waiting), '🎮 Tic-Tac-Toe 2 Started!');
          return;
        }
        // Create new waiting room
        const room = {
          id: 'ttt2-' + Date.now(),
          x: from,
          o: '',
          game: new TicTacToe(sender, 'o'),
          // playerO will be set on join
          pnameX: pname,
          state: 'WAITING',
          createdAt: Date.now(),
        };
        if (roomName) room.name = roomName;
        ttt2Games[room.id] = room;
        await sendCard(
          sock,
          msg,
          chatId,
          waitingCard(),
          '⏳ Waiting for an opponent… have someone type .ttt2 start to join.',
        );
      } catch (error) {
        console.error('Error in ttt2 command:', error);
        await extra.reply('❌ Error starting game. Please try again.');
      }
    },
    handleTtt2Move: handleTtt2Move,
  },

  // ---- .wasted (rip) ----
  {
    name: 'wasted',
    aliases: ['rip', 'waste', 'wastedpic'],
    description: "Put a wasted effect on someone's profile picture",
    usage: '.wasted @user or reply to a message',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      // --- Resolve target user ---
      let userToWaste =
        msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] ||
        msg.message?.extendedTextMessage?.contextInfo?.participant ||
        null;
      if (!userToWaste) {
        return await sock.sendMessage(
          chatId,
          {
            text: '⚰️ Please mention someone or reply to their message to waste them!',
          },
          {
            quoted: msg,
          },
        );
      }
      await sock.sendMessage(chatId, {
        react: {
          text: '💀',
          key: msg.key,
        },
      });
      try {
        // --- Get profile picture ---
        let profilePic;
        try {
          profilePic = await sock.profilePictureUrl(userToWaste, 'image');
        } catch {
          profilePic = 'https://i.imgur.com/2wzGhpF.jpeg';
        }
        // --- Fetch wasted overlay ---
        const wastedResponse = await axios.get(
          `https://some-random-api.com/canvas/overlay/wasted?avatar=${encodeURIComponent(profilePic)}`,
          {
            responseType: 'arraybuffer',
            timeout: 15000,
          },
        );
        const username = userToWaste.split('@')[0];
        const caption = `⚰️ *Wasted:* @${username}\n` + `💀 _Rest in pieces!_`;
        // --- Send wasted image ---
        await sock.sendMessage(
          chatId,
          {
            image: Buffer.from(wastedResponse.data),
            caption: caption,
            mentions: [userToWaste],
          },
          {
            quoted: msg,
          },
        );
      } catch (error) {
        console.error('[WASTED] Error:', error?.message || error);
        await sock.sendMessage(
          chatId,
          {
            text: '❌ Failed to create wasted image. Try again later.',
          },
          {
            quoted: msg,
          },
        );
      }
    },
  },

  // ---- .wyr ----
  {
    name: 'wyr',
    aliases: ['wouldyourather', 'wouldyou', 'wyrq'],
    description: 'Would you rather question',
    usage: '.wyr',
    async execute(sock, msg, args, extra) {
      await extra.react('🤔');
      try {
        const { data } = await axios.get('https://api.truthordarebot.xyz/v1/wyr');
        const question = data.question;
        // The question comes as "Option A or Option B"
        const parts = question.split(' or ');
        const optA = parts[0]?.trim() || question;
        const optB = parts.slice(1).join(' or ')?.trim() || '';
        const text = optB
          ? `🤔 *Would You Rather...*\n\n🅰️ ${optA}\n\n*OR*\n\n🅱️ ${optB}`
          : `🤔 *Would You Rather...*\n\n${question}`;
        await extra.reply(text);
      } catch (e) {
        await extra.reply(`❌ Error: ${e.message}`);
      }
    },
  },
];
