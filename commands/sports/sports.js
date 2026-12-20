// commands/sports/sports.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');

// Helpers for sports commands (49 commands)

const API_BASE = 'https://keithhostdeploysite-22l75uk5-ff0ccc337078.herokuapp.com';

const REQUEST_TIMEOUT_MS = 25000;

const OUTPUT_LIMIT = 12000;

const LIST_LIMIT = 25;

const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
};

async function request(path, params = {}) {
  try {
    const { data } = await axios.get(`${API_BASE}${path}`, {
      params,
      timeout: REQUEST_TIMEOUT_MS,
      headers: HEADERS,
    });
    if (data?.status === false || data?.success === false) {
      throw new Error(data.error || data.message || 'Sports API reported an unsuccessful request');
    }
    return data?.result ?? data;
  } catch (error) {
    const body = error?.response?.data;
    const detail = body?.error || body?.message || error.message || 'Request failed';
    const status = error?.response?.status;
    throw new Error(status ? `HTTP ${status}: ${detail}` : detail);
  }
}


const LIST_KEYS = [
  'games',
  'upcomingMatches',
  'matches',
  'standings',
  'scorers',
  'items',
  'list',
  'results',
  'players',
  'teams',
  'venues',
  'events',
];

function findList(value, depth = 0) {
  if (depth > 4 || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) return value;
  for (const key of LIST_KEYS) {
    const candidate = value[key];
    if (Array.isArray(candidate)) return candidate;
    if (key === 'games' && candidate && typeof candidate === 'object') {
      return Object.values(candidate);
    }
  }
  for (const key of ['data', 'result', 'response']) {
    const nested = findList(value[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

function displayDate(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'number' || /^\d{10,13}$/.test(String(value))) {
    let timestamp = Number(value);
    if (timestamp < 100000000000) timestamp *= 1000;
    const date = new Date(timestamp);
    if (!Number.isNaN(date.getTime()))
      return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  }
  return String(value);
}

function formatMatch(row, index) {
  const home = row.homeTeam || row.team1?.name || row.p1 || row.home || row.home_name;
  const away = row.awayTeam || row.team2?.name || row.p2 || row.away || row.away_name;
  if (!home && !away) return null;
  const score1 = row.team1?.score ?? row.R?.r1 ?? row.homeScore ?? row.score1;
  const score2 = row.team2?.score ?? row.R?.r2 ?? row.awayScore ?? row.score2;
  const score =
    score1 !== undefined || score2 !== undefined ? ` *${score1 ?? '-'}–${score2 ?? '-'}*` : '';
  const status = row.status || row.R?.st || row.timeDesc || row.cm;
  const date = displayDate(row.date || row.startTime || row.dt);
  const time = row.tm ? String(row.tm) : '';
  const competition = row.competition || row.league || row.tournament;
  const lines = [`${index + 1}. *${home || '?'}* vs *${away || '?'}*${score}`];
  if (competition) lines.push(`   🏆 ${competition}`);
  if (date || time) lines.push(`   📅 ${[date, time].filter(Boolean).join(' ')}`);
  if (status) lines.push(`   🔄 ${status}`);
  return lines.join('\n');
}

function formatRecord(row, index) {
  const match = formatMatch(row, index);
  if (match) return match;
  if (row && typeof row === 'object') {
    const label =
      row.name || row.player || row.team || row.teamName || row.title || row.competition;
    const stats = Object.entries(row)
      .filter(([key, value]) => value !== undefined && value !== null && typeof value !== 'object')
      .slice(0, 8)
      .map(([key, value]) => `${key}: ${value}`)
      .join(' | ');
    return `${index + 1}. ${label ? `*${label}* — ` : ''}${stats || JSON.stringify(row)}`;
  }
  return `${index + 1}. ${String(row)}`;
}

function formatResponse(data) {
  const list = findList(data);
  if (list?.length) {
    const shown = list.slice(0, LIST_LIMIT).map(formatRecord).join('\n\n');
    const remainder = list.length > LIST_LIMIT ? `\n\n…and ${list.length - LIST_LIMIT} more.` : '';
    return `${shown}${remainder}`;
  }
  if (data === undefined || data === null) return '_No data returned._';
  if (typeof data === 'string') return data.slice(0, OUTPUT_LIMIT);
  const json = JSON.stringify(data, null, 2);
  return json.length > OUTPUT_LIMIT
    ? `${json.slice(0, OUTPUT_LIMIT - 30)}\n… (response shortened)`
    : json;
}

async function react(sock, msg, emoji) {
  try {
    await sock.sendMessage(msg.key.remoteJid, {
      react: {
        text: emoji,
        key: msg.key,
      },
    });
  } catch (_) {}
}

async function sendResult(sock, msg, extra, title, path, params = {}) {
  await react(sock, msg, '⏳');
  try {
    const data = await request(path, params);
    const text = `┏━━『 ${title} 』━━\n\n${formatResponse(data)}`;
    const chunks = [];
    for (let offset = 0; offset < text.length; offset += 3500) {
      chunks.push(text.slice(offset, offset + 3500));
    }
    for (let index = 0; index < chunks.length; index++) {
      await sock.sendMessage(
        msg.key.remoteJid,
        {
          text: chunks[index],
        },
        {
          quoted: index === 0 ? msg : undefined,
        },
      );
      if (index < chunks.length - 1) await new Promise((resolve) => setTimeout(resolve, 350));
    }
    await react(sock, msg, '✅');
  } catch (error) {
    await react(sock, msg, '❌');
    await extra.reply(`❌ ${title} failed: ${error.message}`);
  }
}

function createSportsQueryExecute(name, path, title) {
  return async function execute(sock, msg, args, extra) {
    const query = args.join(' ').trim();
    if (!query) return extra.reply(`Usage: .${name} <search text>`);
    return sendResult(sock, msg, extra, title, path, {
      q: query,
    });
  };
}

function createSportsEndpointExecute(path, title) {
  return async function execute(sock, msg, args, extra) {
    return sendResult(sock, msg, extra, title, path);
  };
}

const LEAGUES = [
  {
    code: 'epl',
    name: 'Premier League',
    aliases: ['premierleague', 'pl'],
  },
  {
    code: 'bundesliga',
    name: 'Bundesliga',
    aliases: ['buli'],
  },
  {
    code: 'euros',
    name: 'Euros',
    aliases: ['euro'],
  },
  {
    code: 'fifa',
    name: 'FIFA',
  },
  {
    code: 'laliga',
    name: 'La Liga',
    aliases: ['laliga'],
  },
  {
    code: 'ligue1',
    name: 'Ligue 1',
  },
  {
    code: 'seriea',
    name: 'Serie A',
  },
  {
    code: 'ucl',
    name: 'UEFA Champions League',
    aliases: ['championsleague'],
  },
];

const LEAGUE_OPERATIONS = new Set([
  'upcomingmatches',
  'upcoming',
  'matches',
  'standings',
  'scorers',
]);

function leagueUsage(league) {
  return [
    `.${league.code} upcoming`,
    `.${league.code} matches`,
    `.${league.code} standings`,
    `.${league.code} scorers`,
  ];
}

function sportsHelp() {
  const leagueLines = LEAGUES.flatMap((league) => leagueUsage(league));
  return [
    '┏━━『 SPORTS COMMANDS 』━━',
    '',
    'LIVE SCORES',
    '• .sports live — live football scores',
    '• .livescore2 — live scores and highlights',
    '',
    'SEARCH',
    '• .playersearch <name>',
    '• .teamsearch <name>',
    '• .venuesearch <name>',
    '• .gameevents <match/player/team>',
    '',
    'LEAGUES',
    ...leagueLines.map((command) => `• ${command}`),
    '',
    'OTHER',
    '• .fifastandings',
    '• .bet',
    '• .footballnews',
  ].join('\n');
}

function createLeagueExecute(league) {
  return async function execute(sock, msg, args, extra) {
    const requested = (args[0] || '').toLowerCase();
    if (!requested) {
      return extra.reply(
        [
          `┏━━『 ${league.name.toUpperCase()} COMMANDS 』━━`,
          '',
          ...leagueUsage(league).map((command) => `• ${command}`),
        ].join('\n'),
      );
    }
    const operation = requested === 'upcoming' ? 'upcomingmatches' : requested;
    if (!LEAGUE_OPERATIONS.has(operation)) {
      return extra.reply(
        `Usage:\n${leagueUsage(league)
          .map((command) => `• ${command}`)
          .join('\n')}`,
      );
    }
    const title = `${league.name} ${operation === 'upcomingmatches' ? 'upcoming matches' : operation}`;
    return sendResult(sock, msg, extra, title, `/${league.code}/${operation}`);
  };
}

// sports commands

const commands = [
  // ---- .sports (spo) ----
  {
    name: 'sports',
    aliases: ['spo', 'sportz', 'livegames', 'livescore', 'sportmenu'],
    description: 'Show sports command usage and available football commands',
    usage: '.sports [live]',
    async execute(sock, msg, args, extra) {
      const action = (args[0] || '').toLowerCase();
      if (['live', 'scores', 'livescore'].includes(action)) {
        return sendResult(sock, msg, extra, 'LIVE FOOTBALL SCORES', '/livescore');
      }
      return extra.reply(sportsHelp());
    },
  },

  // ---- .livescore2 (ls2) ----
  {
    name: 'livescore2',
    aliases: ['ls2', 'livehighlights', 'livescores'],
    description: 'Show live scores with available highlight and stream details',
    usage: '.livescore2',
    async execute(sock, msg, args, extra) {
      return sendResult(sock, msg, extra, 'LIVE SCORES + HIGHLIGHTS', '/livescore2');
    },
  },

  // ---- .playersearch (pes) ----
  {
    name: 'playersearch',
    aliases: ['pes', 'sportplayer', 'findplayer'],
    description: 'SPORT PLAYER SEARCH',
    usage: '.playersearch <search text>',
    execute: createSportsQueryExecute('playersearch', '/sport/playersearch', 'SPORT PLAYER SEARCH'),
  },

  // ---- .teamsearch (tes) ----
  {
    name: 'teamsearch',
    aliases: ['tes', 'sportteam', 'findteam'],
    description: 'SPORT TEAM SEARCH',
    usage: '.teamsearch <search text>',
    execute: createSportsQueryExecute('teamsearch', '/sport/teamsearch', 'SPORT TEAM SEARCH'),
  },

  // ---- .venuesearch (vs) ----
  {
    name: 'venuesearch',
    aliases: ['vs', 'sportvenue', 'findvenue'],
    description: 'SPORT VENUE SEARCH',
    usage: '.venuesearch <search text>',
    execute: createSportsQueryExecute('venuesearch', '/sport/venuesearch', 'SPORT VENUE SEARCH'),
  },

  // ---- .gameevents (ge) ----
  {
    name: 'gameevents',
    aliases: ['ge', 'sportevents', 'matchevents'],
    description: 'GAME EVENTS HISTORY',
    usage: '.gameevents <search text>',
    execute: createSportsQueryExecute('gameevents', '/sport/gameevents', 'GAME EVENTS HISTORY'),
  },

  // ---- .fifastandings (ffa) ----
  {
    name: 'fifastandings',
    aliases: ['ffa', 'fifatable', 'worldcup'],
    description: 'Show FIFA standings and competition information',
    usage: '.fifastandings',
    async execute(sock, msg, args, extra) {
      return sendResult(sock, msg, extra, 'FIFA STANDINGS', '/fifastandings');
    },
  },

  // ---- .bet ----
  {
    name: 'bet',
    aliases: ['surebet', 'bettingtips', 'betting'],
    description: 'Show available sure-bet odds tips',
    usage: '.bet',
    async execute(sock, msg, args, extra) {
      return sendResult(sock, msg, extra, 'SURE BET TIPS / ODDS', '/bet');
    },
  },

  // ---- .footballnews (fn) ----
  {
    name: 'footballnews',
    aliases: ['fn', 'sportnews', 'footballlatest'],
    description: 'Show the latest football news',
    usage: '.footballnews',
    async execute(sock, msg, args, extra) {
      return sendResult(sock, msg, extra, 'FOOTBALL NEWS', '/football/news');
    },
  },

  // ---- .epl ----
  {
    name: 'epl',
    aliases: ['premierleague', 'pl', 'premierleaguefixtures'],
    description: 'Premier League fixtures, results, standings, and scorers',
    usage: '.epl upcoming | .epl matches | .epl standings | .epl scorers',
    execute: createLeagueExecute({
      code: 'epl',
      name: 'Premier League',
    }),
  },

  // ---- .bundesliga (buli) ----
  {
    name: 'bundesliga',
    aliases: ['buli', 'bundesligafixtures', 'bundesligatable'],
    description: 'Bundesliga fixtures, results, standings, and scorers',
    usage: '.bundesliga upcoming | .bundesliga matches | .bundesliga standings | .bundesliga scorers',
    execute: createLeagueExecute({
      code: 'bundesliga',
      name: 'Bundesliga',
    }),
  },

  // ---- .euros (euro) ----
  {
    name: 'euros',
    aliases: ['euro', 'eurosfixtures', 'eurostable'],
    description: 'Euros fixtures, results, standings, and scorers',
    usage: '.euros upcoming | .euros matches | .euros standings | .euros scorers',
    execute: createLeagueExecute({
      code: 'euros',
      name: 'Euros',
    }),
  },

  // ---- .fifa ----
  {
    name: 'fifa',
    aliases: ['fifaleague', 'fifafootball', 'fifacup'],
    description: 'FIFA fixtures, results, standings, and scorers',
    usage: '.fifa upcoming | .fifa matches | .fifa standings | .fifa scorers',
    execute: createLeagueExecute({
      code: 'fifa',
      name: 'FIFA',
    }),
  },

  // ---- .laliga (lal) ----
  {
    name: 'laliga',
    aliases: ['lal', 'laligafixtures', 'laligatable'],
    description: 'La Liga fixtures, results, standings, and scorers',
    usage: '.laliga upcoming | .laliga matches | .laliga standings | .laliga scorers',
    execute: createLeagueExecute({
      code: 'laliga',
      name: 'La Liga',
    }),
  },

  // ---- .ligue1 (lig) ----
  {
    name: 'ligue1',
    aliases: ['lig', 'ligue1fixtures', 'ligue1table'],
    description: 'Ligue 1 fixtures, results, standings, and scorers',
    usage: '.ligue1 upcoming | .ligue1 matches | .ligue1 standings | .ligue1 scorers',
    execute: createLeagueExecute({
      code: 'ligue1',
      name: 'Ligue 1',
    }),
  },

  // ---- .seriea (ser) ----
  {
    name: 'seriea',
    aliases: ['ser', 'serieafixtures', 'serieatable'],
    description: 'Serie A fixtures, results, standings, and scorers',
    usage: '.seriea upcoming | .seriea matches | .seriea standings | .seriea scorers',
    execute: createLeagueExecute({
      code: 'seriea',
      name: 'Serie A',
    }),
  },

  // ---- .ucl ----
  {
    name: 'ucl',
    aliases: ['championsleague', 'championsleaguefixtures', 'championsleaguetable'],
    description: 'UEFA Champions League fixtures, results, standings, and scorers',
    usage: '.ucl upcoming | .ucl matches | .ucl standings | .ucl scorers',
    execute: createLeagueExecute({
      code: 'ucl',
      name: 'UEFA Champions League',
    }),
  },

  // ---- .eplupcomingmatches (eplu) ----
  {
    name: 'eplupcomingmatches',
    aliases: ['eplu', 'eplnext', 'nextepl'],
    description: 'Premier League UPCOMING MATCHES',
    usage: '.eplupcomingmatches',
    execute: createSportsEndpointExecute('/epl/upcomingmatches', 'Premier League UPCOMING MATCHES'),
  },

  // ---- .eplmatches (eplm) ----
  {
    name: 'eplmatches',
    aliases: ['eplm', 'eplgames', 'eplresults'],
    description: 'Premier League MATCHES',
    usage: '.eplmatches',
    execute: createSportsEndpointExecute('/epl/matches', 'Premier League MATCHES'),
  },

  // ---- .eplstandings (epls) ----
  {
    name: 'eplstandings',
    aliases: ['epls', 'epltable', 'eplleague'],
    description: 'Premier League STANDINGS',
    usage: '.eplstandings',
    execute: createSportsEndpointExecute('/epl/standings', 'Premier League STANDINGS'),
  },

  // ---- .eplscorers (esr) ----
  {
    name: 'eplscorers',
    aliases: ['esr', 'epltopscorers', 'eplgoals'],
    description: 'Premier League TOP SCORERS',
    usage: '.eplscorers',
    execute: createSportsEndpointExecute('/epl/scorers', 'Premier League TOP SCORERS'),
  },

  // ---- .bundesligaupcomingmatches (bnd) ----
  {
    name: 'bundesligaupcomingmatches',
    aliases: ['bnd', 'bundesliganext', 'nextbundesliga'],
    description: 'Bundesliga UPCOMING MATCHES',
    usage: '.bundesligaupcomingmatches',
    execute: createSportsEndpointExecute(
      '/bundesliga/upcomingmatches',
      'Bundesliga UPCOMING MATCHES',
    ),
  },

  // ---- .bundesligamatches (bun) ----
  {
    name: 'bundesligamatches',
    aliases: ['bun', 'bundesligagames', 'bundesligaresults'],
    description: 'Bundesliga MATCHES',
    usage: '.bundesligamatches',
    execute: createSportsEndpointExecute('/bundesliga/matches', 'Bundesliga MATCHES'),
  },

  // ---- .bundesligastandings (bund) ----
  {
    name: 'bundesligastandings',
    aliases: ['bund', 'bundesligaleague', 'bundesligaranking'],
    description: 'Bundesliga STANDINGS',
    usage: '.bundesligastandings',
    execute: createSportsEndpointExecute('/bundesliga/standings', 'Bundesliga STANDINGS'),
  },

  // ---- .bundesligascorers (bsr) ----
  {
    name: 'bundesligascorers',
    aliases: ['bsr', 'bundesligatopscorers', 'bundesligagoals'],
    description: 'Bundesliga TOP SCORERS',
    usage: '.bundesligascorers',
    execute: createSportsEndpointExecute('/bundesliga/scorers', 'Bundesliga TOP SCORERS'),
  },

  // ---- .eurosupcomingmatches (rsp) ----
  {
    name: 'eurosupcomingmatches',
    aliases: ['rsp', 'eurosnext', 'nexteuros'],
    description: 'Euros UPCOMING MATCHES',
    usage: '.eurosupcomingmatches',
    execute: createSportsEndpointExecute('/euros/upcomingmatches', 'Euros UPCOMING MATCHES'),
  },

  // ---- .eurosmatches (eur) ----
  {
    name: 'eurosmatches',
    aliases: ['eur', 'eurosgames', 'eurosresults'],
    description: 'Euros MATCHES',
    usage: '.eurosmatches',
    execute: createSportsEndpointExecute('/euros/matches', 'Euros MATCHES'),
  },

  // ---- .eurosstandings (rss) ----
  {
    name: 'eurosstandings',
    aliases: ['rss', 'eurosleague', 'eurosranking'],
    description: 'Euros STANDINGS',
    usage: '.eurosstandings',
    execute: createSportsEndpointExecute('/euros/standings', 'Euros STANDINGS'),
  },

  // ---- .eurosscorers (eusr) ----
  {
    name: 'eurosscorers',
    aliases: ['eusr', 'eurostopscorers', 'eurosgoals'],
    description: 'Euros TOP SCORERS',
    usage: '.eurosscorers',
    execute: createSportsEndpointExecute('/euros/scorers', 'Euros TOP SCORERS'),
  },

  // ---- .fifaupcomingmatches (ffp) ----
  {
    name: 'fifaupcomingmatches',
    aliases: ['ffp', 'fifanext', 'nextfifa'],
    description: 'FIFA UPCOMING MATCHES',
    usage: '.fifaupcomingmatches',
    execute: createSportsEndpointExecute('/fifa/upcomingmatches', 'FIFA UPCOMING MATCHES'),
  },

  // ---- .fifamatches (ffm) ----
  {
    name: 'fifamatches',
    aliases: ['ffm', 'fifagames', 'fifaresults'],
    description: 'FIFA MATCHES',
    usage: '.fifamatches',
    execute: createSportsEndpointExecute('/fifa/matches', 'FIFA MATCHES'),
  },

  // ---- .fifaleaguestandings (fif) ----
  {
    name: 'fifaleaguestandings',
    aliases: ['fif', 'fifaleaguetable', 'fifaleagueleague'],
    description: 'FIFA STANDINGS',
    usage: '.fifaleaguestandings',
    execute: createSportsEndpointExecute('/fifa/standings', 'FIFA STANDINGS'),
  },

  // ---- .fifascorers (fsr) ----
  {
    name: 'fifascorers',
    aliases: ['fsr', 'fifatopscorers', 'fifagoals'],
    description: 'FIFA TOP SCORERS',
    usage: '.fifascorers',
    execute: createSportsEndpointExecute('/fifa/scorers', 'FIFA TOP SCORERS'),
  },

  // ---- .laligaupcomingmatches (llgp) ----
  {
    name: 'laligaupcomingmatches',
    aliases: ['llgp', 'laliganext', 'nextlaliga'],
    description: 'La Liga UPCOMING MATCHES',
    usage: '.laligaupcomingmatches',
    execute: createSportsEndpointExecute('/laliga/upcomingmatches', 'La Liga UPCOMING MATCHES'),
  },

  // ---- .laligamatches (lali) ----
  {
    name: 'laligamatches',
    aliases: ['lali', 'laligagames', 'laligaresults'],
    description: 'La Liga MATCHES',
    usage: '.laligamatches',
    execute: createSportsEndpointExecute('/laliga/matches', 'La Liga MATCHES'),
  },

  // ---- .laligastandings (llg) ----
  {
    name: 'laligastandings',
    aliases: ['llg', 'laligaleague', 'laligaranking'],
    description: 'La Liga STANDINGS',
    usage: '.laligastandings',
    execute: createSportsEndpointExecute('/laliga/standings', 'La Liga STANDINGS'),
  },

  // ---- .laligascorers (lsr) ----
  {
    name: 'laligascorers',
    aliases: ['lsr', 'laligatopscorers', 'laligagoals'],
    description: 'La Liga TOP SCORERS',
    usage: '.laligascorers',
    execute: createSportsEndpointExecute('/laliga/scorers', 'La Liga TOP SCORERS'),
  },

  // ---- .ligue1upcomingmatches (lg1p) ----
  {
    name: 'ligue1upcomingmatches',
    aliases: ['lg1p', 'ligue1next', 'nextligue1'],
    description: 'Ligue 1 UPCOMING MATCHES',
    usage: '.ligue1upcomingmatches',
    execute: createSportsEndpointExecute('/ligue1/upcomingmatches', 'Ligue 1 UPCOMING MATCHES'),
  },

  // ---- .ligue1matches (ligu) ----
  {
    name: 'ligue1matches',
    aliases: ['ligu', 'ligue1games', 'ligue1results'],
    description: 'Ligue 1 MATCHES',
    usage: '.ligue1matches',
    execute: createSportsEndpointExecute('/ligue1/matches', 'Ligue 1 MATCHES'),
  },

  // ---- .ligue1standings (lg1) ----
  {
    name: 'ligue1standings',
    aliases: ['lg1', 'ligue1league', 'ligue1ranking'],
    description: 'Ligue 1 STANDINGS',
    usage: '.ligue1standings',
    execute: createSportsEndpointExecute('/ligue1/standings', 'Ligue 1 STANDINGS'),
  },

  // ---- .ligue1scorers (lisr) ----
  {
    name: 'ligue1scorers',
    aliases: ['lisr', 'ligue1topscorers', 'ligue1goals'],
    description: 'Ligue 1 TOP SCORERS',
    usage: '.ligue1scorers',
    execute: createSportsEndpointExecute('/ligue1/scorers', 'Ligue 1 TOP SCORERS'),
  },

  // ---- .serieaupcomingmatches (srp) ----
  {
    name: 'serieaupcomingmatches',
    aliases: ['srp', 'serieanext', 'nextseriea'],
    description: 'Serie A UPCOMING MATCHES',
    usage: '.serieaupcomingmatches',
    execute: createSportsEndpointExecute('/seriea/upcomingmatches', 'Serie A UPCOMING MATCHES'),
  },

  // ---- .serieamatches (seri) ----
  {
    name: 'serieamatches',
    aliases: ['seri', 'serieagames', 'seriearesults'],
    description: 'Serie A MATCHES',
    usage: '.serieamatches',
    execute: createSportsEndpointExecute('/seriea/matches', 'Serie A MATCHES'),
  },

  // ---- .serieastandings (srs) ----
  {
    name: 'serieastandings',
    aliases: ['srs', 'seriealeague', 'seriearanking'],
    description: 'Serie A STANDINGS',
    usage: '.serieastandings',
    execute: createSportsEndpointExecute('/seriea/standings', 'Serie A STANDINGS'),
  },

  // ---- .serieascorers (sesr) ----
  {
    name: 'serieascorers',
    aliases: ['sesr', 'serieatopscorers', 'serieagoals'],
    description: 'Serie A TOP SCORERS',
    usage: '.serieascorers',
    execute: createSportsEndpointExecute('/seriea/scorers', 'Serie A TOP SCORERS'),
  },

  // ---- .uclupcomingmatches (uclu) ----
  {
    name: 'uclupcomingmatches',
    aliases: ['uclu', 'uclnext', 'nextucl'],
    description: 'UEFA Champions League UPCOMING MATCHES',
    usage: '.uclupcomingmatches',
    execute: createSportsEndpointExecute(
      '/ucl/upcomingmatches',
      'UEFA Champions League UPCOMING MATCHES',
    ),
  },

  // ---- .uclmatches (uclm) ----
  {
    name: 'uclmatches',
    aliases: ['uclm', 'uclgames', 'uclresults'],
    description: 'UEFA Champions League MATCHES',
    usage: '.uclmatches',
    execute: createSportsEndpointExecute('/ucl/matches', 'UEFA Champions League MATCHES'),
  },

  // ---- .uclstandings (ucls) ----
  {
    name: 'uclstandings',
    aliases: ['ucls', 'ucltable', 'uclleague'],
    description: 'UEFA Champions League STANDINGS',
    usage: '.uclstandings',
    execute: createSportsEndpointExecute('/ucl/standings', 'UEFA Champions League STANDINGS'),
  },

  // ---- .uclscorers (usr) ----
  {
    name: 'uclscorers',
    aliases: ['usr', 'ucltopscorers', 'uclgoals'],
    description: 'UEFA Champions League TOP SCORERS',
    usage: '.uclscorers',
    execute: createSportsEndpointExecute('/ucl/scorers', 'UEFA Champions League TOP SCORERS'),
  },
];
