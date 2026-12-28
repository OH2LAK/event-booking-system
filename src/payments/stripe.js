'use strict';
// Stripe Checkout with the organizer's own Stripe account. Which payment methods the guest sees (cards, Apple/Google Pay,
// MobilePay, Swish, iDEAL, BLIK, Bancontact ...) is decided in the organizer's Stripe Dashboard, not here.
const crypto = require('crypto');
const { call } = require('./http');

const BASE = () => process.env.STRIPE_API_BASE || 'https://api.stripe.com'; // overridden by the tests only
const ZERO = ['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'];
const minor = (amount, cur) => (ZERO.includes(cur) ? Math.round(amount) : Math.round(amount * 100));
const modeOf = key => (/^(sk|rk)_live_/.test(key) ? 'live' : (/^(sk|rk)_test_/.test(key) ? 'test' : ''));

const api = (cfg, path, method, form) => call(BASE() + path, { method, form, headers: { Authorization: 'Bearer ' + cfg.secretKey } });

const EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'charge.refunded'];
async function createWebhook(cfg, url) {
  const form = [['url', url], ['description', 'Event booking system']].concat(EVENTS.map(e => ['enabled_events[]', e]));
  const r = await api(cfg, '/v1/webhook_endpoints', 'POST', form);
  return { id: r.id, secret: r.secret };
}

async function createCheckout(cfg, p) {
  const form = [
    ['mode', 'payment'], ['client_reference_id', String(p.paymentId)],
    ['line_items[0][quantity]', '1'],
    ['line_items[0][price_data][currency]', p.currency.toLowerCase()],
    ['line_items[0][price_data][unit_amount]', String(minor(p.amount, p.currency))],
    ['line_items[0][price_data][product_data][name]', p.description.slice(0, 120)],
    ['success_url', p.returnUrl + (p.returnUrl.includes('?') ? '&' : '?') + 'session_id={CHECKOUT_SESSION_ID}'],
    ['cancel_url', p.cancelUrl],
    ['metadata[booking_ref]', p.ref], ['payment_intent_data[metadata][booking_ref]', p.ref],
  ];
  if (p.email) form.push(['customer_email', p.email]);
  const s = await api(cfg, '/v1/checkout/sessions', 'POST', form);
  return { id: s.id, url: s.url };
}

// The state of a checkout session, as { paid, amountMinor, currency, intent }
const sessionState = s => ({ id: s.id, paid: s.payment_status === 'paid', amountMinor: s.amount_total, currency: String(s.currency || '').toUpperCase(), intent: typeof s.payment_intent === 'string' ? s.payment_intent : '' });
const getCheckout = async (cfg, id) => sessionState(await api(cfg, '/v1/checkout/sessions/' + encodeURIComponent(id), 'GET'));

// Verifies the Stripe-Signature header (t=..,v1=..) against the raw request body.
function verifyWebhook(raw, header, secret, now = Date.now()) {
  if (!secret || !header) return null;
  const parts = String(header).split(',').map(x => x.split('='));
  const t = (parts.find(x => x[0] === 't') || [])[1];
  if (!t || Math.abs(now / 1000 - Number(t)) > 300) return null;
  const want = crypto.createHmac('sha256', secret).update(t + '.').update(raw).digest();
  const ok = parts.filter(x => x[0] === 'v1').some(x => { const got = Buffer.from(x[1] || '', 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
  if (!ok) return null;
  try { return JSON.parse(raw.toString('utf8')); } catch (_) { return null; }
}

module.exports = { createWebhook, createCheckout, getCheckout, sessionState, verifyWebhook, minor, modeOf };
