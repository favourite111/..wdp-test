// commands/stalker/stalker.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const axios = require('axios');
const APIs = require('../../utils/ai/api');
const database = require('../../database');

// Helpers for .dns

const API_URL = 'https://apis.xcasper.space/api/stalker/dns';

const MAX_OUTPUT_LENGTH = 9000;

function clean(value, maxLength = 180) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function normalizeDomain(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.length > 300) return null;
  let parsed;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    (parsed.pathname !== '/' && parsed.pathname !== '') ||
    parsed.search ||
    parsed.hash
  )
    return null;
  let hostname = parsed.hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  const labels = hostname.split('.');
  if (
    hostname.length > 253 ||
    labels.length < 2 ||
    labels.some(
      (label) =>
        label.length < 1 || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
    )
  )
    return null;
  return hostname;
}

function appendRecords(lines, title, records, limit = 10) {
  if (!Array.isArray(records) || !records.length) return;
  lines.push(`\n📌 *${title} (${records.length})*`);
  for (const record of records.slice(0, limit)) {
    const data = clean(record?.data, 220);
    if (!data) continue;
    const ttl =
      record?.ttl === undefined || record?.ttl === null ? '' : ` (TTL: ${clean(record.ttl, 20)}s)`;
    lines.push(`  • ${data}${ttl}`);
  }
  if (records.length > limit) lines.push(`  … and ${records.length - limit} more`);
}

function formatResult(data) {
  const lines = [`🔍 *DNS LOOKUP: ${clean(data.domain, 200) || 'domain'}*`, ''];
  const summary = data.summary;
  const dns = data.dns;
  if (summary && typeof summary === 'object') {
    lines.push('📋 *SUMMARY*');
    if (Array.isArray(summary.ipAddresses) && summary.ipAddresses.length) {
      lines.push(
        `🌐 *IPv4:* ${summary.ipAddresses
          .slice(0, 8)
          .map((v) => clean(v, 70))
          .filter(Boolean)
          .join(', ')}`,
      );
    }
    if (Array.isArray(summary.ipv6Addresses) && summary.ipv6Addresses.length) {
      lines.push(`🌐 *IPv6:* ${clean(summary.ipv6Addresses[0], 70)}`);
      if (summary.ipv6Addresses.length > 1)
        lines.push(`   +${summary.ipv6Addresses.length - 1} more`);
    }
    for (const [key, label] of [
      ['mailServers', 'Mail Servers'],
      ['nameServers', 'Name Servers'],
    ]) {
      if (Array.isArray(summary[key]) && summary[key].length) {
        lines.push(
          `${key === 'mailServers' ? '📧' : '🖧'} *${label}:* ${summary[key]
            .slice(0, 8)
            .map((v) => clean(v, 100))
            .filter(Boolean)
            .join(', ')}`,
        );
      }
    }
    if (summary.webServer) lines.push(`🖥️ *Web Server:* ${clean(summary.webServer)}`);
    if (summary.poweredBy) lines.push(`⚡ *Powered By:* ${clean(summary.poweredBy)}`);
    lines.push(`🔒 *SSL:* ${summary.ssl ? 'Yes ✅' : 'No ❌'}`);
    lines.push(`☁️ *Cloudflare:* ${summary.cloudflare ? 'Yes ☁️' : 'No'}`);
    if (summary.statusCode !== undefined)
      lines.push(`📡 *Status:* ${clean(summary.statusCode, 30)}`);
    lines.push('');
  }
  if (dns && typeof dns === 'object') {
    lines.push(
      `📚 *DNS RECORDS${dns.totalRecords !== undefined ? ` (${clean(dns.totalRecords, 20)} total)` : ''}*`,
    );
    appendRecords(lines, `A Records`, dns.A);
    appendRecords(lines, `AAAA Records`, dns.AAAA);
    appendRecords(lines, `CNAME Records`, dns.CNAME);
    appendRecords(lines, `MX Records`, dns.MX);
    appendRecords(lines, `NS Records`, dns.NS);
    if (Array.isArray(dns.TXT) && dns.TXT.length) {
      lines.push(`\n📌 *TXT Records (${dns.TXT.length})*`);
      for (const record of dns.TXT.slice(0, 3)) {
        const text = clean(record?.data, 50);
        if (text)
          lines.push(
            `  • ${text}${record?.ttl == null ? '' : ` (TTL: ${clean(record.ttl, 20)}s)`}`,
          );
      }
      if (dns.TXT.length > 3) lines.push(`  … and ${dns.TXT.length - 3} more TXT records`);
    }
    lines.push('');
  }
  const email = data.emailSecurity;
  if (email && typeof email === 'object') {
    lines.push('📧 *EMAIL SECURITY*');
    lines.push(`🛡️ *SPF:* ${email.spf ? 'Yes ✅' : 'No ❌'}`);
    lines.push(`🔐 *DMARC:* ${email.dmarc ? 'Yes ✅' : 'No ❌'}`);
    lines.push(`🔑 *DKIM:* ${email.dkim ? 'Yes ✅' : 'No ❌'}`, '');
  }
  const headers = data.security?.headers;
  if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
    const entries = Object.entries(headers).filter(([, value]) => typeof value === 'boolean');
    const present = entries.filter(([, value]) => value).length;
    lines.push('🔒 *SECURITY HEADERS*', `✅ *Present:* ${present}/${entries.length}`);
    const names = {
      'strict-transport-security': 'HSTS',
      'x-frame-options': 'X-Frame',
      'x-content-type-options': 'X-Content-Type',
      'content-security-policy': 'CSP',
      'x-xss-protection': 'X-XSS',
      'referrer-policy': 'Referrer-Policy',
    };
    const missing = entries
      .filter(([, value]) => !value)
      .map(([key]) => names[key] || clean(key, 60));
    if (missing.length) lines.push(`❌ *Missing:* ${missing.slice(0, 12).join(', ')}`);
    lines.push('');
  }
  const server = data.server;
  if (server && typeof server === 'object') {
    lines.push('🖥️ *SERVER INFO*');
    if (server.statusCode !== undefined || server.statusText)
      lines.push(
        `📡 *Status:* ${clean(server.statusCode, 20)} ${clean(server.statusText, 80)}`.trim(),
      );
    lines.push(`🔒 *SSL:* ${server.ssl ? 'Yes ✅' : 'No ❌'}`);
    lines.push(`🔄 *Redirected:* ${server.redirected ? 'Yes' : 'No'}`);
    if (server.headers?.server) lines.push(`🖥️ *Server:* ${clean(server.headers.server)}`);
    if (server.headers?.['x-powered-by'])
      lines.push(`⚡ *Powered By:* ${clean(server.headers['x-powered-by'])}`);
  }
  lines.push('', '> dnsstalk');
  const result = lines.join('\n');
  return result.length > MAX_OUTPUT_LENGTH
    ? `${result.slice(0, MAX_OUTPUT_LENGTH - 24)}\n… (output shortened)`
    : result;
}

// Helpers for .gits

const DEFAULT_USER = 'torvalds';

// Helpers for .stal

const getBotName = () => database.getBotSetting('botName');

// stalker commands

const commands = [
  // ---- .dnsstalk (dns) ----
  {
    name: 'dnsstalk',
    aliases: ['dns', 'dnslookup', 'dnsinfo', 'dnsrecords'],
    description: 'Get DNS records and domain information',
    usage: '.dnsstalk <domain>',
    async execute(sock, msg, args, extra) {
      const reply =
        typeof extra?.reply === 'function'
          ? extra.reply
          : (text) =>
              sock.sendMessage(
                extra?.from || msg.key?.remoteJid,
                {
                  text,
                },
                {
                  quoted: msg,
                },
              );
      const input = Array.isArray(args) ? args[0] : '';
      if (!input) {
        return reply(
          `🔍 *DNS STALKER*\n\nUsage: ${extra?.prefix || '.'}dnsstalk <domain>\nExample: ${extra?.prefix || '.'}dnsstalk example.com`,
        );
      }
      const domain = normalizeDomain(input);
      if (!domain)
        return reply(
          '❌ Enter a valid domain name only (for example: example.com); URLs with paths, ports, or credentials are not accepted.',
        );
      try {
        const response = await axios.get(API_URL, {
          params: {
            domain,
          },
          timeout: 15000,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
          headers: {
            Accept: 'application/json',
          },
        });
        if (!response.data?.success) {
          return reply(
            `❌ Could not retrieve DNS information for ${domain}. Check the domain and try again.`,
          );
        }
        return reply(formatResult(response.data));
      } catch (error) {
        console.error('[dnsstalk] lookup failed:', error.message || error);
        if (error.response?.status === 404) {
          return reply(`❌ Domain "${domain}" was not found or is unreachable.`);
        }
        return reply(
          '❌ DNS lookup failed; the lookup service may be unavailable. Please try again later.',
        );
      }
    },
  },

  // ---- .gitstalk (gits) ----
  {
    name: 'gitstalk',
    aliases: ['gits', 'githubstalk', 'ghstalk', 'githubinfo'],
    description: 'Look up a GitHub profile',
    usage: '.gitstalk <username>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 GITHUB STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}gitstalk <username>\n` +
              `➥ Usage      ➜ Stalk a GitHub profile\n` +
              `➥ Example    ➜ ${prefix}gitstalk ${DEFAULT_USER}\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const username = args[0].replace('@', '').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const raw = await APIs.stalkGitHub(username);
        const d = raw?.result || raw?.data || raw;
        if (!d || (!d.login && !d.username)) {
          throw new Error('User not found on GitHub');
        }
        const json = JSON.stringify(raw, null, 2);
        const jsonTruncated = json.length > 900 ? json.slice(0, 900) + '\n... (truncated)' : json;
        const jsonCaption = `\`\`\`json\n${jsonTruncated}\n\`\`\``;
        let avatarBuffer = null;
        const avatarUrl = d.avatar_url || d.avatar;
        if (avatarUrl) {
          try {
            const imgRes = await axios.get(avatarUrl, {
              responseType: 'arraybuffer',
              timeout: 10000,
            });
            if (imgRes.data.length > 500) avatarBuffer = Buffer.from(imgRes.data);
          } catch {}
        }
        if (avatarBuffer) {
          await sock.sendMessage(
            jid,
            {
              image: avatarBuffer,
              caption: jsonCaption,
            },
            {
              quoted: m,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: jsonCaption,
            },
            {
              quoted: m,
            },
          );
        }
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [GITSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *GitHub Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Check the username and try again.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .igstalk (igst) ----
  {
    name: 'igstalk',
    aliases: ['igst', 'instastalk', 'iginfo', 'instagramstalk', 'instainfo'],
    description: 'Look up an Instagram profile',
    usage: '.igstalk <username>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 INSTAGRAM STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}igstalk <username>\n` +
              `➥ Usage      ➜ Stalk an Instagram profile\n` +
              `➥ Example    ➜ ${prefix}igstalk giftedtechnexus\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const username = args[0].replace('@', '').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const d = await APIs.stalkInstagram(username);
        let avatarBuffer = null;
        if (d.avatar) {
          try {
            const imgRes = await axios.get(d.avatar, {
              responseType: 'arraybuffer',
              timeout: 10000,
            });
            if (imgRes.data.length > 500) avatarBuffer = Buffer.from(imgRes.data);
          } catch {}
        }
        const caption =
          `┏━━『 📸 INSTAGRAM PROFILE 』━━\n` +
          `➥ Full Name  ➜ ${d.full_name || 'N/A'}\n` +
          `➥ Username   ➜ @${d.username || username}\n` +
          `➥ Bio        ➜ ${d.description || 'N/A'}\n` +
          `➥ Posts      ➜ ${d.posts || '0'}\n` +
          `➥ Followers  ➜ ${d.followers || '0'}\n` +
          `➥ Following  ➜ ${d.following || '0'}\n` +
          `➥ Private    ➜ ${d.is_private ? 'Yes' : 'No'}\n` +
          `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
          `┗━━━━━━━━━━━━━━━━`;
        if (avatarBuffer) {
          await sock.sendMessage(
            jid,
            {
              image: avatarBuffer,
              caption,
            },
            {
              quoted: m,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: caption,
            },
            {
              quoted: m,
            },
          );
        }
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [IGSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *Instagram Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Check the username and try again.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .ipstalk (ips) ----
  {
    name: 'ipstalk',
    aliases: ['ips', 'ipinfo2', 'iplookup', 'iptrack', 'ipinfo3'],
    description: 'Look up an IP address',
    usage: '.ipstalk <IP address>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 IP STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}ipstalk <IP address>\n` +
              `➥ Usage      ➜ Look up IP address info\n` +
              `➥ Example    ➜ ${prefix}ipstalk 41.90.70.195\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const address = args[0].trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const d = await APIs.stalkIp(address);
        let caption =
          `┏━━『 🌐 IP ADDRESS INFO 』━━\n` +
          `➥ IP         ➜ ${address}\n` +
          `➥ Country    ➜ ${d.country || 'N/A'}\n` +
          `➥ Continent  ➜ ${d.continent || 'N/A'}\n` +
          `➥ Country Code ➜ ${d.countryCode || 'N/A'}\n` +
          `➥ ASN        ➜ ${d.asn || 'N/A'}\n` +
          `➥ ISP/AS Name ➜ ${d.asName || 'N/A'}\n` +
          `➥ AS Domain  ➜ ${d.asDomain || 'N/A'}`;
        if (d.continentCode) caption += `\n➥ Continent Code ➜ ${d.continentCode}`;
        caption += `\n➥ Powered By ➜ ${database.getBotSetting('botName')}\n┗━━━━━━━━━━━━━━━━`;
        await sock.sendMessage(
          jid,
          {
            text: caption,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [IPSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *IP Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Make sure the IP address is valid.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .npmstalk (npm) ----
  {
    name: 'npmstalk',
    aliases: ['npm', 'npminfo', 'npmlookup', 'pkgstalk', 'packageinfo'],
    description: 'Look up an NPM package',
    usage: '.npmstalk <package name>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 NPM PACKAGE STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}npmstalk <package name>\n` +
              `➥ Usage      ➜ Look up an NPM package\n` +
              `➥ Example    ➜ ${prefix}npmstalk express\n` +
              `➥ Example    ➜ ${prefix}npmstalk gifted-btns\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const packagename = args.join(' ').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const d = await APIs.stalkNpm(packagename);
        const name = d.name || packagename;
        const version = d.version || d['dist-tags']?.latest || 'N/A';
        const description = d.description || 'No description';
        const author = d.author?.name || d.author || 'N/A';
        const license = d.license || 'N/A';
        const homepage = d.homepage || `https://npmjs.com/package/${name}`;
        const downloads = d.downloads || d.weeklyDownloads || 'N/A';
        const keywords = Array.isArray(d.keywords)
          ? d.keywords.slice(0, 5).join(', ')
          : d.keywords || 'N/A';
        const created =
          d.created || d.time?.created
            ? new Date(d.created || d.time.created).toLocaleDateString()
            : 'N/A';
        const modified =
          d.modified || d.time?.modified
            ? new Date(d.modified || d.time?.modified).toLocaleDateString()
            : 'N/A';
        let caption =
          `┏━━『 📦 NPM PACKAGE INFO 』━━\n` +
          `➥ Package    ➜ ${name}\n` +
          `➥ Version    ➜ ${version}\n` +
          `➥ Description ➜ ${description}\n` +
          `➥ Author     ➜ ${author}\n` +
          `➥ License    ➜ ${license}\n` +
          `➥ Keywords   ➜ ${keywords}`;
        if (downloads !== 'N/A') caption += `\n➥ Downloads  ➜ ${downloads}`;
        caption +=
          `\n➥ Created    ➜ ${created}\n` +
          `➥ Updated    ➜ ${modified}\n` +
          `➥ Homepage   ➜ ${homepage}\n` +
          `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
          `┗━━━━━━━━━━━━━━━━`;
        await sock.sendMessage(
          jid,
          {
            text: caption,
          },
          {
            quoted: m,
          },
        );
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [NPMSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *NPM Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Check the package name and try again.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .stalkercmd (stal) ----
  {
    name: 'stalkercmd',
    aliases: ['stal', 'smenu', 'stalkermenu', 'stalkercmds', 'stalkmenu'],
    description: 'Show all stalker commands',
    usage: '.stalkercmd',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const botName = getBotName();
      const commandsText =
        `┏━━『 🕵️ STALKER COMMANDS 』━━\n` +
        `➥ WhatsApp Channel ➜ wachannel <URL>\n` +
        `➥ TikTok           ➜ tiktokstalk <username>\n` +
        `➥ Twitter/X        ➜ twitterstalk <username>\n` +
        `➥ IP Address       ➜ ipstalk <IP>\n` +
        `➥ Instagram        ➜ igstalk <username>\n` +
        `➥ NPM Package      ➜ npmstalk <package>\n` +
        `➥ GitHub           ➜ gitstalk <username>\n` +
        `➥ Powered By       ➜ ${botName}\n` +
        `┗━━━━━━━━━━━━━━━━`;
      await sock.sendMessage(
        jid,
        {
          text: commandsText,
        },
        {
          quoted: m,
        },
      );
    },
  },

  // ---- .tiktokstalk (tis) ----
  {
    name: 'tiktokstalk',
    aliases: ['tis', 'ttstalk', 'tikstalk', 'tiktokinfo', 'ttinfo'],
    description: 'Look up a TikTok profile',
    usage: '.tiktokstalk <username>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 TIKTOK STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}tiktokstalk <username>\n` +
              `➥ Usage      ➜ Stalk a TikTok profile\n` +
              `➥ Example    ➜ ${prefix}tiktokstalk tiktokuser\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const username = args[0].replace('@', '').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const d = await APIs.stalkTikTok(username);
        let avatarBuffer = null;
        if (d.avatar) {
          try {
            const imgRes = await axios.get(d.avatar, {
              responseType: 'arraybuffer',
              timeout: 10000,
            });
            if (imgRes.data.length > 500) avatarBuffer = Buffer.from(imgRes.data);
          } catch {}
        }
        const lines = [
          `┏━━『 🎵 TIKTOK PROFILE 』━━`,
          `➥ Name       ➜ ${d.name}`,
          `➥ Username   ➜ @${d.username}`,
          `➥ Bio        ➜ ${d.bio}`,
          `➥ Followers  ➜ ${Number(d.followers).toLocaleString()}`,
          `➥ Following  ➜ ${Number(d.following).toLocaleString()}`,
          `➥ Likes      ➜ ${Number(d.likes).toLocaleString()}`,
        ];
        if (d.videos !== null) lines.push(`➥ Videos     ➜ ${d.videos}`);
        lines.push(`➥ Verified   ➜ ${d.verified ? 'Yes ✔️' : 'No'}`);
        lines.push(`➥ Private    ➜ ${d.private ? 'Yes' : 'No'}`);
        if (d.profileUrl) lines.push(`➥ Profile    ➜ ${d.profileUrl}`);
        lines.push(`➥ Powered By ➜ ${database.getBotSetting('botName')}`, `┗━━━━━━━━━━━━━━━━`);
        const caption = lines.join('\n');
        if (avatarBuffer) {
          await sock.sendMessage(
            jid,
            {
              image: avatarBuffer,
              caption,
            },
            {
              quoted: m,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: caption,
            },
            {
              quoted: m,
            },
          );
        }
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [TIKTOKSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *TikTok Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Check the username and try again.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .twitterstalk (tws) ----
  {
    name: 'twitterstalk',
    aliases: ['tws', 'twstalk', 'xstalk', 'twitterinfo', 'xinfo'],
    description: 'Look up a Twitter/X profile',
    usage: '.twitterstalk <username>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 TWITTER/X STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}twitterstalk <username>\n` +
              `➥ Usage      ➜ Stalk a Twitter/X profile\n` +
              `➥ Example    ➜ ${prefix}twitterstalk giftedmauriceke\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const username = args[0].replace('@', '').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const d = await APIs.stalkTwitter(username);
        let avatarBuffer = null;
        const avatarUrl = d.avatar || d.profile_image_url || d.profile_image_url_https;
        if (avatarUrl) {
          try {
            const imgRes = await axios.get(avatarUrl.replace('_normal', '_400x400'), {
              responseType: 'arraybuffer',
              timeout: 10000,
            });
            if (imgRes.data.length > 500) avatarBuffer = Buffer.from(imgRes.data);
          } catch {}
        }
        let caption =
          `┏━━『 🐦 TWITTER/X PROFILE 』━━\n` +
          `➥ Name       ➜ ${d.name || 'N/A'}\n` +
          `➥ Username   ➜ @${d.username || d.screen_name || username}\n` +
          `➥ Bio        ➜ ${d.bio || d.description || 'N/A'}\n` +
          `➥ Followers  ➜ ${(d.followers || d.followers_count || 0).toLocaleString()}\n` +
          `➥ Following  ➜ ${(d.following || d.friends_count || 0).toLocaleString()}\n` +
          `➥ Tweets     ➜ ${(d.tweets || d.statuses_count || 0).toLocaleString()}\n` +
          `➥ Verified   ➜ ${d.verified ? 'Yes' : 'No'}`;
        if (d.location) caption += `\n➥ Location   ➜ ${d.location}`;
        if (d.website || d.url) caption += `\n➥ Website    ➜ ${d.website || d.url}`;
        caption += `\n➥ Powered By ➜ ${database.getBotSetting('botName')}\n┗━━━━━━━━━━━━━━━━`;
        if (avatarBuffer) {
          await sock.sendMessage(
            jid,
            {
              image: avatarBuffer,
              caption,
            },
            {
              quoted: m,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: caption,
            },
            {
              quoted: m,
            },
          );
        }
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [TWITTERSTALK] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *Twitter Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Check the username and try again.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },

  // ---- .wachannel (wacs) ----
  {
    name: 'wachannel',
    aliases: ['wacs', 'channelstalk', 'wachannelstalk', 'wachannelinfo'],
    description: 'Look up a WhatsApp channel',
    usage: '.wachannel <channel URL>',
    async execute(sock, m, args, extra) {
      const jid = m.key.remoteJid;
      const prefix = database.getBotSetting('prefix') || '.';
      if (!args || !args[0]) {
        return sock.sendMessage(
          jid,
          {
            text:
              `┏━━『 🔍 WHATSAPP CHANNEL STALKER 』━━\n` +
              `➥ Command    ➜ ${prefix}wachannel <channel URL>\n` +
              `➥ Usage      ➜ Stalk a WhatsApp channel\n` +
              `➥ Example    ➜ ${prefix}wachannel https://whatsapp.com/channel/...\n` +
              `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
              `┗━━━━━━━━━━━━━━━━`,
          },
          {
            quoted: m,
          },
        );
      }
      const url = args.join(' ').trim();
      await sock.sendMessage(jid, {
        react: {
          text: '🔍',
          key: m.key,
        },
      });
      try {
        const { followers, img, description } = await APIs.stalkWachannel(url);
        let profileBuffer = null;
        if (img) {
          try {
            const imgRes = await axios.get(img, {
              responseType: 'arraybuffer',
              timeout: 10000,
            });
            if (imgRes.data.length > 500) profileBuffer = Buffer.from(imgRes.data);
          } catch {}
        }
        const caption =
          `┏━━『 📢 WHATSAPP CHANNEL INFO 』━━\n` +
          `➥ Followers  ➜ ${followers || 'N/A'}\n` +
          `➥ Description ➜ ${description || 'N/A'}\n` +
          `➥ URL        ➜ ${url}\n` +
          `➥ Powered By ➜ ${database.getBotSetting('botName')}\n` +
          `┗━━━━━━━━━━━━━━━━`;
        if (profileBuffer) {
          await sock.sendMessage(
            jid,
            {
              image: profileBuffer,
              caption,
            },
            {
              quoted: m,
            },
          );
        } else {
          await sock.sendMessage(
            jid,
            {
              text: caption,
            },
            {
              quoted: m,
            },
          );
        }
        await sock.sendMessage(jid, {
          react: {
            text: '✅',
            key: m.key,
          },
        });
      } catch (error) {
        console.error('❌ [WACHANNEL] Error:', error.message);
        await sock.sendMessage(jid, {
          react: {
            text: '❌',
            key: m.key,
          },
        });
        await sock.sendMessage(
          jid,
          {
            text: `❌ *Channel Stalk Failed*\n\n⚠️ ${error.message}\n\n💡 Make sure you provide a valid WhatsApp channel URL.`,
          },
          {
            quoted: m,
          },
        );
      }
    },
  },
];
