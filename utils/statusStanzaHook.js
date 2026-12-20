'use strict';

const database = require('../database');
const stealthMode = require('./stealthMode');

const MAX_IDS = 500;
const REACT_DELAY_MS = 2500;

function boundedSet(globalKey) {
  if (!(global[globalKey] instanceof Set)) global[globalKey] = new Set();
  return global[globalKey];
}

function remember(set, id) {
  if (set.has(id)) return false;
  set.add(id);
  if (set.size > MAX_IDS) set.delete(set.values().next().value);
  return true;
}

function cleanJid(jid) {
  return typeof jid === 'string' ? jid.replace(/:\d+(?=@)/, '') : '';
}

function phoneJid(value, normalizeJid) {
  if (typeof value !== 'string' || !value) return '';
  let normalized = '';
  try { normalized = normalizeJid(value); } catch (_) {}
  const jid = cleanJid(normalized || value);
  return /@s\.whatsapp\.net$/i.test(jid) ? jid : '';
}

async function resolvePhoneJid(sock, candidates, normalizeJid) {
  for (const candidate of candidates) {
    const direct = phoneJid(candidate, normalizeJid);
    if (direct) return direct;
  }

  let resolvePhone;
  try { ({ resolvePhone } = require('./jidHelper')); } catch (_) {}
  if (typeof resolvePhone !== 'function') return '';

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue;
    try {
      const number = await resolvePhone(sock, candidate, {
        alt: candidates.find((jid) => typeof jid === 'string' && /@s\.whatsapp\.net$/i.test(cleanJid(jid))),
      });
      const digits = String(number || '').replace(/\D/g, '');
      if (digits) return `${digits}@s.whatsapp.net`;
    } catch (_) {}
  }
  return '';
}

function bareJid(jid) {
  return cleanJid(jid).split('@')[0];
}

function jidDomain(jid) {
  return typeof jid === 'string' && jid.includes('@') ? jid.split('@').pop() : 'unknown';
}

function attachStatusStanzaHook(sock, options = {}) {
  const ws = sock?.ws;
  if (!ws || typeof ws.on !== 'function') return false;
  if (sock.__wdpStatusStanzaHook) return true;
  sock.__wdpStatusStanzaHook = true;

  const normalizeJid = typeof options.normalizeJid === 'function' ? options.normalizeJid : (jid) => jid;
  const isGroupMember = typeof options.isGroupMember === 'function' ? options.isGroupMember : async () => false;
  const reactQueue = [];
  let queueRunning = false;

  async function drainReactQueue() {
    if (queueRunning) return;
    queueRunning = true;
    try {
      while (reactQueue.length) {
        const job = reactQueue.shift();
        try {
          const liveSock = global.currentSock || sock;
          await liveSock.sendMessage('status@broadcast', {
            react: { text: job.emoji, key: job.key },
          }, { statusJidList: job.statusJidList });
        } catch (error) {
          boundedSet('_sReactedIds').delete(job.key.id);
        }
        if (reactQueue.length) {
          await new Promise((resolve) => setTimeout(resolve, REACT_DELAY_MS + Math.floor(Math.random() * 1000)));
        }
      }
    } finally {
      queueRunning = false;
      if (reactQueue.length) void drainReactQueue();
    }
  }

  ws.on('CB:status', async (node) => {
    try {
      const attrs = node?.attrs || {};
      const id = typeof attrs.id === 'string' ? attrs.id : '';
      const from = typeof attrs.from === 'string' ? attrs.from : '';
      if (!id || !from || from.endsWith('@newsletter')) return;

      const participant = from === 'status@broadcast'
        ? (typeof attrs.participant === 'string' ? attrs.participant
          : typeof attrs.participantPn === 'string' ? attrs.participantPn
          : typeof attrs.participantAlt === 'string' ? attrs.participantAlt : '')
        : /@(s\.whatsapp\.net|hosted|hosted\.lid|lid)$/i.test(from) ? from : '';
      if (!participant) return;

      const participantAliases = [
        attrs.participantPn,
        attrs.participantAlt,
        attrs.senderRemoteJidAlt,
        attrs.senderPn,
      ].filter((jid) => typeof jid === 'string' && jid);
      const allParticipantIds = [participant, ...participantAliases]
        .flatMap((jid) => [jid, normalizeJid(jid)])
        .filter(Boolean)
        .map(bareJid);
      const selfIds = [sock.user?.id, sock.user?.lid]
        .filter(Boolean)
        .flatMap((jid) => [jid, normalizeJid(jid)])
        .filter(Boolean)
        .map(bareJid);
      if (allParticipantIds.some((jid) => selfIds.includes(jid))) return;

      const settings = database.loadSettings();
      let groupMember = false;
      if (settings.groupView || settings.groupReact) {
        try {
          groupMember = await isGroupMember({
            key: {
              remoteJid: 'status@broadcast',
              participant,
              participantPn: attrs.participantPn,
              participantAlt: attrs.participantAlt,
            },
          });
        } catch (_) { /* optional group-only feature; fail closed */ }
      }

      const viewEnabled = database.shouldAutoViewStatus(settings, groupMember);
      const reactEnabled = database.shouldAutoReactStatus(settings, groupMember);
      const receiptJid = participantAliases
        .map((jid) => phoneJid(jid, normalizeJid))
        .find(Boolean)
        || phoneJid(participant, normalizeJid)
        || [normalizeJid(participant), participant]
          .find((jid) => typeof jid === 'string' && /@(s\.whatsapp\.net|hosted)$/i.test(jid))
        || participant;

      if (viewEnabled && !stealthMode.isEnabled()) {
        const viewed = boundedSet('_sViewedIds');
        if (remember(viewed, id)) {
          try {
            if (typeof sock.sendReceipt === 'function') {
              await sock.sendReceipt('status@broadcast', receiptJid, [id], 'read');
            } else {
              await sock.readMessages([{
                remoteJid: 'status@broadcast', id, participant: receiptJid, fromMe: false,
              }]);
            }
          } catch (error) {
            viewed.delete(id);
            console.warn(`[AUTO-STATUS-VIEW] failed id=${id} participantDomain=${jidDomain(receiptJid)}: ${error?.message || error}`);
          }
        }
      }

      if (reactEnabled) {
        const posterPhoneJid = await resolvePhoneJid(sock, [
          ...participantAliases,
          participant,
        ], normalizeJid);
        const ownPhoneJid = await resolvePhoneJid(sock, [sock.user?.id, sock.user?.lid], normalizeJid);

        // Do not mark this status as handled unless both parties' PN JIDs are
        // available. messages.upsert may provide participantAlt if this raw
        // stanza did not, and must retain the opportunity to retry with it.
        if (!posterPhoneJid || !ownPhoneJid) {
          return;
        }

        const reacted = boundedSet('_sReactedIds');
        if (remember(reacted, id)) {
          const emoji = groupMember ? (settings.groupEmoji || '🩵') : (database.pickEmoji(settings) || '💙');
          const key = {
            remoteJid: 'status@broadcast',
            id,
            participant,
            fromMe: false,
          };
          const participantAlt = participantAliases
            .map((jid) => phoneJid(jid, normalizeJid))
            .find(Boolean);
          if (participantAlt) key.participantAlt = participantAlt;
          else if (!phoneJid(participant, normalizeJid)) key.participantAlt = posterPhoneJid;
          if (typeof attrs.participantPn === 'string') key.participantPn = attrs.participantPn;

          const audience = [...new Set([posterPhoneJid, ownPhoneJid])];
          reactQueue.push({
            emoji,
            key,
            statusJidList: audience,
          });
          if (reactQueue.length > 100) {
            const dropped = reactQueue.shift();
            boundedSet('_sReactedIds').delete(dropped.key.id);
          }
          void drainReactQueue();
        }
      }
    } catch (error) {
      console.warn(`[AUTO-STATUS] raw stanza handler failed: ${error?.message || error}`);
    }
  });

  return true;
}

module.exports = { attachStatusStanzaHook };
