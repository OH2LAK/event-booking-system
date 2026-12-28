'use strict';
// Payment page (/pay/<token>) and the providers' webhooks. The webhook routes need the raw body, so server.js mounts
// them before the JSON parser.
const express = require('express');
const { CONFIG } = require('./config');
const db = require('./db');
const i18n = require('./i18n');
const demo = require('./demo');
const eventConfig = require('./eventConfig');
const payments = require('./payments');
const stripe = require('./payments/stripe');
const paypal = require('./payments/paypal');
const payPage = require('./payPage');
const { HOSTED } = require('./payments/hosted');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const raw = express.raw({ type: () => true, limit: '200kb' });
const webhooks = express.Router();

async function stripeDone(state) {
  if (!state.paid) return;
  const p = await payments.findByRef('stripe', state.id);
  if (!p) return;
  const amount = state.amountMinor / (stripe.minor(1, state.currency));
  await payments.markPaid('stripe', state.id, { amount, currency: state.currency, captureRef: state.intent });
}

webhooks.post('/pay/webhook/stripe', raw, async (req, res, next) => {
  try {
    const event = Buffer.isBuffer(req.body) && stripe.verifyWebhook(req.body, req.get('stripe-signature'), payments.stripeCfg().webhookSecret);
    if (!event) return res.status(400).json({ error: 'bad signature' });
    const o = (event.data && event.data.object) || {};
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') await stripeDone(stripe.sessionState(o));
    else if (event.type === 'checkout.session.async_payment_failed') await payments.markFailed('stripe', o.id);
    else if (event.type === 'charge.refunded') await payments.markRefunded('stripe', o.payment_intent, o.amount_refunded / stripe.minor(1, String(o.currency).toUpperCase()));
    res.json({ received: true });
  } catch (e) { next(e); }
});

webhooks.post('/pay/webhook/paypal', raw, async (req, res, next) => {
  try {
    let event;
    try { event = JSON.parse(req.body.toString('utf8')); } catch (_) { return res.status(400).json({ error: 'bad body' }); }
    const cfg = payments.paypalCfg();
    if (!cfg.secret || !await paypal.verifyWebhook(cfg, req.headers, event)) return res.status(400).json({ error: 'bad signature' });
    const r = event.resource || {};
    if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
      const orderId = ((r.supplementary_data || {}).related_ids || {}).order_id;
      const s = paypal.captureState(r);
      if (orderId) await payments.markPaid('paypal', orderId, { amount: s.amount, currency: s.currency, captureRef: s.captureId });
    } else if (event.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
      const up = (r.links || []).find(l => l.rel === 'up');
      const captureId = up && String(up.href).split('/').pop();
      const total = ((r.seller_payable_breakdown || {}).total_refunded_amount || r.amount || {}).value;
      await payments.markRefunded('paypal', captureId, total === undefined ? null : Number(total));
    }
    res.json({ received: true });
  } catch (e) { next(e); }
});

// SumUp, Square, Vipps MobilePay, Mercado Pago, Razorpay: the call only tells which payment to look up
webhooks.post('/pay/webhook/:provider', raw, async (req, res, next) => {
  try {
    const provider = req.params.provider;
    if (!has(HOSTED, provider)) return res.status(404).json({ error: 'Not found' });
    let body = {};
    try { body = JSON.parse(req.body.toString('utf8')); } catch (_) { /* some services send an empty body */ }
    await payments.hook(provider, HOSTED[provider].hookRefs(body, req.query));
    res.json({ received: true });
  } catch (e) {
    db.logEvent('ERROR', 'payment_webhook_failed', '', `${req.params.provider}: ${e.message}`);
    res.status(502).json({ error: 'Try again later' }); // the service retries
  }
});

const router = express.Router();
const headers = res => res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
const tries = new Map(); // payment attempts per address: 20 in 15 minutes
function tooMany(ip) {
  const now = Date.now();
  const list = (tries.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  list.push(now);
  if (tries.size > 5000) tries.clear();
  tries.set(ip, list);
  return list.length > 20;
}

// Which online providers this visitor may use: the organizer's test link shows connected test accounts, guests only live ones.
function offered(subj) {
  const out = { stripe: false, paypal: false, hosted: [] };
  if (demo.enabled) return out;
  out.hosted = payments.hostedOffered(!!subj.test);
  if (!subj.test) return Object.assign(out, { stripe: payments.stripeLive(), paypal: payments.paypalLive() });
  const s = payments.stripeCfg(), p = payments.paypalCfg();
  return Object.assign(out, { stripe: !!s.secretKey && s.mode === 'test', paypal: !!p.secret && p.mode === 'test' });
}
const allowed = (on, provider) => (provider === 'stripe' || provider === 'paypal' ? on[provider] : on.hosted.some(h => h.id === provider));

router.get('/pay/:token', async (req, res, next) => {
  try {
    headers(res);
    const lang = i18n.pickLang(req);
    const subj = eventConfig.isConfigured() ? await payments.subject(req.params.token) : null;
    if (!subj) return res.status(404).type('html').send(payPage.invalid(lang, i18n.switcher(lang, req)));
    let notice = '';
    // Coming back from Stripe: ask Stripe what happened (works even when the webhook is late or missing)
    const sid = String(req.query.session_id || '');
    if (/^cs_[A-Za-z0-9_]{5,250}$/.test(sid)) {
      try {
        const p = await payments.findByRef('stripe', sid);
        if (p && (subj.test ? p.test : p.booking_id === subj.booking.id)) {
          const state = await stripe.getCheckout(payments.stripeCfg(), sid);
          await stripeDone(state);
          notice = state.paid ? 'ok' : 'pending';
        }
      } catch (e) { db.logEvent('ERROR', 'payment_check_failed', '', e.message); notice = 'pending'; }
    }
    if (req.query.paid === '1' && !notice) notice = 'ok';
    // SumUp, Square, Vipps MobilePay, Mercado Pago, Razorpay: ask about unfinished payments
    if (!demo.enabled) {
      const found = await payments.refresh(subj);
      if (found.arrived) notice = 'ok';
      else if (req.query.back === '1' && found.pending && !notice) notice = 'pending';
    }
    if (subj.booking) subj.booking = (await db.query('SELECT * FROM bookings WHERE id = $1', [subj.booking.id])).rows[0];
    const due = subj.test ? null : await payments.due(subj.booking);
    let html = payPage.page(lang, i18n.switcher(lang, req), { token: req.params.token, subj, due, notice, online: offered(subj), manual: payments.manualCfg(), paypalClientId: payments.paypalCfg().clientId, currency: subj.test ? (CONFIG.CURRENCY || 'EUR') : subj.booking.currency });
    html = html.replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR);
    res.type('html').send(html);
  } catch (e) { next(e); }
});

router.post('/pay/:token/:provider', express.urlencoded({ extended: false }), async (req, res, next) => {
  try {
    headers(res);
    const provider = req.params.provider;
    const subj = await payments.subject(req.params.token);
    if (!subj || !allowed(offered(subj), provider)) return res.status(404).json({ error: 'Not available' });
    if (tooMany(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const p = await payments.start(provider, subj, !!subj.test);
    const page = payments.baseUrl() + '/pay/' + req.params.token;
    if (!p) return provider !== 'paypal' ? res.redirect(303, page) : res.status(409).json({ error: 'Nothing to pay' });
    if (provider === 'stripe') {
      const s = await stripe.createCheckout(payments.stripeCfg(), Object.assign(p, { returnUrl: page, cancelUrl: page }));
      await payments.setProviderRef(p.paymentId, s.id);
      return res.redirect(303, s.url);
    }
    if (has(HOSTED, provider)) {
      const c = await HOSTED[provider].create(payments.hostedCfg(provider), Object.assign(p, { returnUrl: page + '?back=1', hookUrl: payments.baseUrl() + '/pay/webhook/' + provider }));
      if (!c.ref || !/^https?:\/\//.test(String(c.url))) throw new Error(provider + ' gave no payment page');
      await payments.setProviderRef(p.paymentId, c.ref);
      return res.redirect(303, c.url);
    }
    const o = await paypal.createOrder(payments.paypalCfg(), p);
    await payments.setProviderRef(p.paymentId, o.id);
    res.json({ id: o.id });
  } catch (e) {
    db.logEvent('ERROR', 'payment_start_failed', '', e.message);
    if (req.params.provider !== 'paypal') return res.status(502).type('text/plain').send('The payment service did not accept the request. Please try again later or contact the organizers.');
    res.status(502).json({ error: 'The payment service did not accept the request.' });
  }
});

router.post('/pay/:token/paypal/:order', async (req, res, next) => {
  try {
    headers(res);
    const subj = await payments.subject(req.params.token);
    const p = subj && await payments.findByRef('paypal', req.params.order);
    if (!p || (subj.test ? !p.test : p.booking_id !== subj.booking.id)) return res.status(404).json({ error: 'Not found' });
    const s = await paypal.capture(payments.paypalCfg(), req.params.order);
    const ok = s.paid && await payments.markPaid('paypal', req.params.order, { amount: s.amount, currency: s.currency, captureRef: s.captureId });
    res.json({ paid: !!ok });
  } catch (e) {
    db.logEvent('ERROR', 'payment_capture_failed', '', e.message);
    res.status(502).json({ error: 'The payment could not be completed.' });
  }
});

module.exports = { webhooks, router };
