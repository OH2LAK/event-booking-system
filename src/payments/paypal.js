'use strict';
// PayPal Checkout with the organizer's own PayPal business account. The buttons are drawn by PayPal's JavaScript SDK on the
// payment page; Venmo appears there by itself for US organizers charging USD to buyers in the US.
const { call } = require('./http');

const BASE = cfg => process.env.PAYPAL_API_BASE || (cfg.mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
const CURRENCIES = ['AUD', 'BRL', 'CAD', 'CNY', 'CZK', 'DKK', 'EUR', 'HKD', 'HUF', 'ILS', 'JPY', 'MYR', 'MXN', 'TWD', 'NZD', 'NOK', 'PHP', 'PLN', 'GBP', 'SGD', 'SEK', 'CHF', 'THB', 'USD'];
const value = (amount, cur) => (['HUF', 'JPY', 'TWD'].includes(cur) ? String(Math.round(amount)) : Number(amount).toFixed(2));

async function token(cfg) {
  const r = await call(BASE(cfg) + '/v1/oauth2/token', { method: 'POST', form: [['grant_type', 'client_credentials']], headers: { Authorization: 'Basic ' + Buffer.from(cfg.clientId + ':' + cfg.secret).toString('base64') } });
  return r.access_token;
}
async function api(cfg, path, method, json) {
  return call(BASE(cfg) + path, { method, json, headers: { Authorization: 'Bearer ' + await token(cfg) } });
}

const EVENTS = ['PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.DENIED'];
async function createWebhook(cfg, url) {
  const r = await api(cfg, '/v1/notifications/webhooks', 'POST', { url, event_types: EVENTS.map(name => ({ name })) });
  return { id: r.id };
}

async function createOrder(cfg, p) {
  const r = await api(cfg, '/v2/checkout/orders', 'POST', {
    intent: 'CAPTURE',
    purchase_units: [{ reference_id: p.ref.slice(0, 250), custom_id: String(p.paymentId), description: p.description.slice(0, 120), amount: { currency_code: p.currency, value: value(p.amount, p.currency) } }],
  });
  return { id: r.id };
}
const captureState = c => ({ paid: c.status === 'COMPLETED', amount: Number(c.amount && c.amount.value), currency: c.amount && c.amount.currency_code, captureId: c.id });
async function capture(cfg, orderId) {
  const r = await api(cfg, '/v2/checkout/orders/' + encodeURIComponent(orderId) + '/capture', 'POST', {});
  const c = (((r.purchase_units || [])[0] || {}).payments || {}).captures || [];
  return c[0] ? captureState(c[0]) : { paid: false };
}

async function verifyWebhook(cfg, headers, event) {
  if (!cfg.webhookId || !headers['paypal-transmission-id']) return false;
  const r = await api(cfg, '/v1/notifications/verify-webhook-signature', 'POST', {
    transmission_id: headers['paypal-transmission-id'], transmission_time: headers['paypal-transmission-time'], cert_url: headers['paypal-cert-url'],
    auth_algo: headers['paypal-auth-algo'], transmission_sig: headers['paypal-transmission-sig'], webhook_id: cfg.webhookId, webhook_event: event,
  });
  return r.verification_status === 'SUCCESS';
}

module.exports = { CURRENCIES, token, createWebhook, createOrder, capture, captureState, verifyWebhook, value };
