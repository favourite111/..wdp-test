'use strict';

/**
 * Menu style 6: official Baileys payment-request menu.
 *
 * Upstream @whiskeysockets/baileys sendMessage content form:
 *   {
 *     text,                       // becomes the payment note
 *     requestPaymentFrom,         // JID of the person asked to pay
 *     amount1000,                 // amount x 1000
 *     currencyCodeIso4217,        // e.g. 'USD'
 *     expiryTimestamp,            // seconds since epoch
 *   }
 * Baileys converts that to proto requestPaymentMessage
 * { expiryTimestamp, amount1000, currencyCodeIso4217, requestFrom,
 *   noteMessage: { extendedTextMessage: { text } } }.
 *
 * Amount/currency are configurable:
 *   MENU_PAYMENT_AMOUNT    (default 1)
 *   MENU_PAYMENT_CURRENCY  (default USD)
 * Invalid values fall back to the defaults.
 *
 * Known WhatsApp limitation: requestPaymentMessage is a business-account
 * construct. On personal numbers the payment note (which carries the menu
 * text) may not render and the amount may show as unavailable. The owner
 * explicitly wants the official payment menu anyway; if the send itself
 * throws, the caller falls back to the full menu as normal text.
 */

const DEFAULT_MENU_PAYMENT_AMOUNT = 1;
const DEFAULT_MENU_PAYMENT_CURRENCY = 'USD';
const MENU_PAYMENT_EXPIRY_SECONDS = 24 * 60 * 60; // 24 hours

function resolveMenuPaymentConfig(env = process.env) {
  const rawAmount = Number(env && env.MENU_PAYMENT_AMOUNT);
  const amount1000 = Number.isFinite(rawAmount) && rawAmount > 0
    ? Math.round(rawAmount * 1000)
    : 0;
  const amount = amount1000 >= 1 ? amount1000 / 1000 : DEFAULT_MENU_PAYMENT_AMOUNT;

  const rawCurrency = String((env && env.MENU_PAYMENT_CURRENCY) || '').trim().toUpperCase();
  const currencyCodeIso4217 = /^[A-Z]{3}$/.test(rawCurrency)
    ? rawCurrency
    : DEFAULT_MENU_PAYMENT_CURRENCY;

  return {
    amount,
    amount1000: Math.round(amount * 1000),
    currencyCodeIso4217,
  };
}

/**
 * Pick the requesting user's JID for requestPaymentFrom.
 * Prefers a phone JID (@s.whatsapp.net / @hosted) over a LID, strips any
 * device suffix, and never returns a group/broadcast/newsletter JID.
 * Returns null when no usable user JID is among the candidates.
 */
function resolveRequestPaymentFrom(candidates) {
  const list = (Array.isArray(candidates) ? candidates : [candidates])
    .filter(Boolean)
    .map((value) => String(value).trim())
    .filter(Boolean);

  const parsed = [];
  for (const value of list) {
    if (/^\d+$/.test(value)) {
      parsed.push({ user: value, server: 's.whatsapp.net' });
      continue;
    }
    const match = value.match(/^([^@:]+)(?::\d+)?@([a-z.]+)$/i);
    if (!match) continue;
    const server = match[2].toLowerCase() === 'c.us' ? 's.whatsapp.net' : match[2].toLowerCase();
    parsed.push({ user: match[1], server });
  }

  const phone = parsed.find((p) => p.server === 's.whatsapp.net' || p.server === 'hosted');
  if (phone) return `${phone.user}@${phone.server}`;

  const lid = parsed.find((p) => p.server === 'lid' || p.server === 'hosted.lid');
  if (lid) return `${lid.user}@${lid.server}`;

  return null;
}

function buildPaymentMenuPayload({ text, requestPaymentFrom, env, now } = {}) {
  const { amount1000, currencyCodeIso4217 } = resolveMenuPaymentConfig(env);
  const nowSeconds = Math.floor((typeof now === 'number' ? now : Date.now()) / 1000);
  return {
    text,
    requestPaymentFrom,
    amount1000,
    currencyCodeIso4217,
    expiryTimestamp: nowSeconds + MENU_PAYMENT_EXPIRY_SECONDS,
    // Internal flag only; index.js strips it before the payload reaches
    // WhatsApp/Baileys, leaving the payment fields untouched.
    __keepFancy: true,
  };
}

/**
 * Send the style-6 payment menu. If there is no usable requester JID or
 * the payment send throws, log it and fall back to the full menu as a
 * normal text message so the menu still lands. A fallback failure
 * propagates to the caller.
 */
async function sendPaymentMenu(sock, chatId, { text, requestPaymentFrom, env, now } = {}, opts, fallbackPayload) {
  if (requestPaymentFrom) {
    try {
      const payload = buildPaymentMenuPayload({ text, requestPaymentFrom, env, now });
      return await sock.sendMessage(chatId, payload, opts);
    } catch (error) {
      console.error('Menu style 6 payment request failed, falling back to text menu:', error?.message || error);
    }
  } else {
    console.error('Menu style 6: no usable requester JID, falling back to text menu.');
  }
  return sock.sendMessage(chatId, fallbackPayload, opts);
}

module.exports = {
  DEFAULT_MENU_PAYMENT_AMOUNT,
  DEFAULT_MENU_PAYMENT_CURRENCY,
  MENU_PAYMENT_EXPIRY_SECONDS,
  resolveMenuPaymentConfig,
  resolveRequestPaymentFrom,
  buildPaymentMenuPayload,
  sendPaymentMenu,
};
