'use strict';
// Guest payments. The organizer is the seller: every account, key, fee and contract is the organizer's own, and the money
// goes from the guest to the organizer. This software never receives or holds it; it only calls the provider.
const crypto = require('crypto');
const db = require('../db');
const { CONFIG } = require('../config');
const secrets = require('../adminCrypto');
const demo = require('../demo');
const stripe = require('./stripe');
const paypal = require('./paypal');
const manual = require('./manual');
const { HOSTED } = require('./hosted');

const PROVIDERS = ['stripe', 'paypal'].concat(Object.keys(HOSTED));
const known = provider => PROVIDERS.includes(provider);
const nameOfProvider = provider => ({ stripe: 'Stripe', paypal: 'PayPal' }[provider] || (HOSTED[provider] || {}).name || provider);

const RESPONSIBILITY = 'I understand that the payment accounts, contracts, fees, refunds, disputes, accounting, taxes and the testing of the payment methods are the responsibility of the event organizer. The software and its hosting provider only connect to the services the organizer has set up, and never receive or hold any money.';

// ---- settings (one row; API keys are encrypted with a key derived from SESSION_SECRET) ----
const blank = () => PROVIDERS.reduce((o, k) => Object.assign(o, { [k]: {} }), { manual: {} });
let cache = blank();
async function load() {
  const r = await db.query('SELECT config FROM payment_settings WHERE id = 1');
  cache = Object.assign(blank(), r.rows.length ? r.rows[0].config : {});
}
async function store(next) {
  await db.query('INSERT INTO payment_settings (id, config, updated_at) VALUES (1,$1,now()) ON CONFLICT (id) DO UPDATE SET config = EXCLUDED.config, updated_at = now()', [JSON.stringify(next)]);
  cache = next;
}
const stripeCfg = () => Object.assign({}, cache.stripe, { secretKey: secrets.decrypt(cache.stripe.secretKey), webhookSecret: secrets.decrypt(cache.stripe.webhookSecret) });
const paypalCfg = () => Object.assign({}, cache.paypal, { secret: secrets.decrypt(cache.paypal.secret) });

// The saved settings of one hosted service, with its secret fields decrypted
function hostedCfg(id) {
  const c = Object.assign({}, cache[id]);
  HOSTED[id].fields.forEach(f => { if (f.secret && c[f.key]) c[f.key] = secrets.decrypt(c[f.key]); });
  return c;
}
const connected = id => !!(cache[id] && cache[id].mode && (cache[id].secretKey || cache[id].secret || HOSTED[id]));
const currencyOk = id => !HOSTED[id].currencies || HOSTED[id].currencies.includes(currency());

const baseUrl = () => String(process.env.PUBLIC_URL || CONFIG.FRIENDLY_URL || '').replace(/\/+$/, '');
const currency = () => CONFIG.CURRENCY || 'EUR';

// Guests see an online provider only when it is switched on AND has live keys. Test keys are for the organizer's test payment.
const stripeLive = () => !!(cache.stripe.enabled && cache.stripe.mode === 'live');
const paypalLive = () => !!(cache.paypal.enabled && cache.paypal.mode === 'live' && paypal.CURRENCIES.includes(currency()));
const hostedLive = id => !!(cache[id].enabled && cache[id].mode === 'live' && currencyOk(id));
const hostedOffered = test => Object.keys(HOSTED).filter(id => (test ? cache[id].mode === 'test' : hostedLive(id))).map(id => ({ id, name: HOSTED[id].name }));
const hasManual = () => Object.keys(cache.manual).some(k => k !== 'holder' && k !== 'bic' && cache.manual[k]);
const anyForGuests = () => !demo.enabled ? (stripeLive() || paypalLive() || hostedOffered(false).length > 0 || hasManual()) : hasManual();

// ---- payment links: /pay/<booking id>.<signature> ----
const sign = s => crypto.createHmac('sha256', 'ebs-pay|' + (process.env.SESSION_SECRET || 'change-me-session-secret')).update(s).digest('base64url').slice(0, 27);
const linkToken = row => row.id + '.' + sign(`b|${row.id}|${row.booking_ref}|${new Date(row.created_at).getTime()}`);
const testToken = () => 'test.' + sign('test');
const linkFor = row => baseUrl() + '/pay/' + linkToken(row);
async function subject(token) {
  const [id] = String(token || '').split('.');
  if (id === 'test') return secrets.safeEq(token, testToken()) ? { test: true } : null;
  if (!/^\d{1,9}$/.test(id)) return null;
  const r = await db.query('SELECT * FROM bookings WHERE id = $1', [id]);
  return r.rows.length && secrets.safeEq(token, linkToken(r.rows[0])) ? { booking: r.rows[0] } : null;
}

async function received(client, row) {
  const r = await (client || db).query("SELECT COALESCE(SUM(amount - refunded),0) AS s FROM payments WHERE booking_id = $1 AND status = 'paid' AND NOT test AND currency = $2", [row.id, row.currency]);
  return Math.max(Number(r.rows[0].s), Number(row.paid_total || 0));
}
async function due(row) {
  if (row.payment_status !== 'UNPAID' || row.status === 'CANCELLED') return 0;
  return Math.max(0, Math.round((Number(row.total_price) - await received(null, row)) * 100) / 100);
}

// A round small amount for the organizer's test payment (providers have minimum amounts)
const testAmount = cur => ({ JPY: 100, KRW: 1000, ISK: 100, HUF: 200, SEK: 20, NOK: 20, DKK: 20, CZK: 30, PLN: 5 }[cur] || 1);

// Creates the local record of a payment attempt. subj = { booking } or { test: true }
async function start(provider, subj, test) {
  const b = subj.booking;
  const cur = b ? b.currency : currency();
  const amount = b ? await due(b) : testAmount(cur);
  if (!(amount > 0)) return null;
  const r = await db.query('INSERT INTO payments (booking_id, provider, amount, currency, test) VALUES ($1,$2,$3,$4,$5) RETURNING id', [b ? b.id : null, provider, amount, cur, test]);
  return { paymentId: r.rows[0].id, amount, currency: cur, ref: b ? b.booking_ref : 'TEST',
    description: `${CONFIG.EVENT_SHORT} ${b ? b.booking_ref : 'test payment'}`, email: b ? b.email : '' };
}
const setProviderRef = (paymentId, ref) => db.query('UPDATE payments SET provider_ref = $2 WHERE id = $1', [paymentId, ref]);
const findByRef = async (provider, ref) => (await db.query('SELECT * FROM payments WHERE provider = $1 AND provider_ref = $2', [provider, ref])).rows[0];

// Marks a payment as received, exactly once. The provider's amount and currency must match what was asked for.
async function markPaid(provider, ref, got) {
  const p = await findByRef(provider, ref);
  if (!p) return false;
  if (got.currency !== p.currency || Math.abs(got.amount - Number(p.amount)) > 0.005) {
    db.logEvent('ERROR', 'payment_mismatch', '', `${provider} ${ref}: got ${got.amount} ${got.currency}, expected ${p.amount} ${p.currency}`);
    return false;
  }
  const done = await db.withBookingLock(async client => {
    const u = await client.query("UPDATE payments SET status = 'paid', paid_at = now(), capture_ref = $2 WHERE id = $1 AND status IN ('pending','failed') RETURNING *", [p.id, got.captureRef || '']);
    if (!u.rows.length) return null;
    if (p.test || !p.booking_id) return {};
    const b = (await client.query('SELECT * FROM bookings WHERE id = $1', [p.booking_id])).rows[0];
    if (!b) return {};
    const sum = Math.round((Number(b.paid_total || 0) + Number(p.amount)) * 100) / 100;
    const paid = b.payment_status === 'UNPAID' && sum >= Number(b.total_price);
    await client.query("UPDATE bookings SET paid_total = $2, payment_status = CASE WHEN $3 THEN 'PAID' ELSE payment_status END, paid_at = CASE WHEN $3 THEN now() ELSE paid_at END WHERE id = $1", [b.id, sum, paid]);
    return { booking: Object.assign(b, { paid_total: sum }), paid, amount: Number(p.amount) };
  });
  if (!done) return true; // already recorded
  db.logEvent('OK', p.test ? 'payment_test_ok' : 'payment_received', done.booking ? done.booking.callsign : '', `${provider} ${p.amount} ${p.currency}${done.booking ? ' ref=' + done.booking.booking_ref : ''}`);
  if (done.booking) {
    const emails = require('../emails');
    try { await emails.sendPaymentReceipt(done.booking, done.amount); } catch (e) { db.logEvent('ERROR', 'email_failed', done.booking.callsign, e.message); }
    await require('../webhooks').emit(done.paid ? 'booking.paid' : 'booking.updated', done.booking.booking_ref, { changed: ['paymentStatus'] });
  }
  return true;
}

// Money returned in the provider's dashboard: record it and reopen the booking when it is no longer covered.
async function markRefunded(provider, captureRef, totalRefunded) {
  if (!captureRef) return;
  const changed = await db.withBookingLock(async client => {
    const p = (await client.query("SELECT * FROM payments WHERE provider = $1 AND capture_ref = $2 AND status = 'paid'", [provider, captureRef])).rows[0];
    if (!p) return null;
    const refunded = Math.min(Number(p.amount), totalRefunded === null ? Number(p.amount) : totalRefunded);
    const delta = Math.round((refunded - Number(p.refunded)) * 100) / 100;
    if (delta <= 0) return null;
    await client.query('UPDATE payments SET refunded = $2 WHERE id = $1', [p.id, refunded]);
    if (p.test || !p.booking_id) return null;
    const r = await client.query(`UPDATE bookings SET paid_total = GREATEST(0, COALESCE(paid_total,0) - $2),
      payment_status = CASE WHEN payment_status = 'PAID' AND COALESCE(paid_total,0) - $2 < total_price THEN 'UNPAID' ELSE payment_status END
      WHERE id = $1 RETURNING booking_ref, callsign`, [p.booking_id, delta]);
    return r.rows[0] && Object.assign(r.rows[0], { delta, currency: p.currency });
  });
  if (!changed) return;
  db.logEvent('WARN', 'payment_refunded', changed.callsign, `${provider} ${changed.delta} ${changed.currency} ref=${changed.booking_ref}`);
  await require('../webhooks').emit('booking.updated', changed.booking_ref, { changed: ['paymentStatus'] });
}
const markFailed = (provider, ref) => db.query("UPDATE payments SET status = 'failed' WHERE provider = $1 AND provider_ref = $2 AND status = 'pending'", [provider, ref]);

// ---- hosted services: the state is always read from the service itself ----
async function reconcile(p) {
  const adapter = HOSTED[p.provider];
  if (!cache[p.provider].mode) return false;
  const s = await adapter.check(hostedCfg(p.provider), p);
  let became = false;
  if (s.paid) {
    if (p.status !== 'paid') became = await markPaid(p.provider, p.provider_ref, { amount: s.amount, currency: s.currency, captureRef: s.captureRef });
    if (s.refunded > 0) await markRefunded(p.provider, s.captureRef, s.refunded);
  } else if (s.failed) await markFailed(p.provider, p.provider_ref);
  return became;
}
// Looks up recent unfinished payments: of one booking, of the organizer's tests, or all of them. Returns how many arrived.
async function refresh(subj) {
  const where = !subj ? 'TRUE' : (subj.test ? 'test' : 'booking_id = $2');
  const args = [Object.keys(HOSTED)];
  if (subj && !subj.test) args.push(subj.booking.id);
  const r = await db.query(`SELECT * FROM payments WHERE provider = ANY($1) AND ${where} AND status = 'pending' AND provider_ref IS NOT NULL
    AND created_at > now() - interval '48 hours' ORDER BY created_at DESC LIMIT ${subj ? 4 : 30}`, args);
  let arrived = 0;
  for (const p of r.rows) {
    try { if (await reconcile(p)) arrived++; } catch (e) { db.logEvent('ERROR', 'payment_check_failed', '', `${p.provider}: ${e.message}`); }
  }
  return { arrived, pending: r.rows.length - arrived };
}
// A webhook named these references: look those of our own payments up
async function hook(provider, refs) {
  for (const ref of refs.filter(x => typeof x === 'string' && x).slice(0, 4)) {
    const r = await db.query('SELECT * FROM payments WHERE provider = $1 AND (provider_ref = $2 OR capture_ref = $2) LIMIT 1', [provider, ref]);
    if (r.rows.length) await reconcile(r.rows[0]);
  }
}
// Catches payments whose webhook never arrived and whose payer did not come back
setInterval(() => { if (!demo.enabled && Object.keys(HOSTED).some(id => cache[id].mode)) refresh(null).catch(() => {}); }, 10 * 60 * 1000).unref();

// ---- admin (event setup account) ----
async function overview() {
  await refresh({ test: true });
  const recent = (await db.query(`SELECT p.provider, p.amount, p.refunded, p.currency, p.test, p.status, p.created_at, b.booking_ref
    FROM payments p LEFT JOIN bookings b ON b.id = p.booking_id WHERE p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 15`)).rows;
  const lastTest = {};
  (await db.query("SELECT provider, max(paid_at) AS at FROM payments WHERE test AND status = 'paid' GROUP BY provider")).rows.forEach(r => { lastTest[r.provider] = r.at; });
  const s = cache.stripe, p = cache.paypal;
  return {
    success: true, demo: demo.enabled, currency: currency(), publicUrl: baseUrl(), https: baseUrl().startsWith('https://'),
    responsibility: RESPONSIBILITY, accepted: cache.accepted || null,
    manual: cache.manual, manualFields: manual.FIELDS.map(f => ({ key: f.key, label: f.label, hint: f.hint || '' })),
    stripe: { configured: !!s.secretKey, mode: s.mode || '', enabled: !!s.enabled, keyHint: s.keyHint || '', webhook: !!s.webhookSecret, lastTest: lastTest.stripe || null, webhookUrl: baseUrl() + '/pay/webhook/stripe' },
    paypal: { configured: !!p.secret, mode: p.mode || 'test', enabled: !!p.enabled, clientId: p.clientId || '', webhook: !!p.webhookId, lastTest: lastTest.paypal || null, webhookUrl: baseUrl() + '/pay/webhook/paypal', currencyOk: paypal.CURRENCIES.includes(currency()) },
    hosted: Object.values(HOSTED).map(a => {
      const c = cache[a.id];
      return { id: a.id, name: a.name, intro: a.intro, steps: a.steps, testHelp: a.testHelp, chooseMode: a.chooseMode,
        fields: a.fields.map(f => ({ key: f.key, label: f.label, secret: !!f.secret, placeholder: f.placeholder || '' })),
        configured: !!c.mode, mode: c.mode || '', enabled: !!c.enabled, keyHint: c.keyHint || '', webhook: !!c.webhookId,
        manualWebhook: a.manualWebhook || '', webhookUrl: baseUrl() + '/pay/webhook/' + a.id,
        currencies: a.currencies, currencyOk: currencyOk(a.id), lastTest: lastTest[a.id] || null };
    }),
    testUrl: baseUrl() + '/pay/' + testToken(),
    recent: recent.map(r => ({ provider: r.provider, amount: Number(r.amount), refunded: Number(r.refunded), currency: r.currency, test: r.test, at: r.created_at, ref: r.booking_ref || '' })),
  };
}

const no = error => ({ success: false, error });
const clean = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);

async function accept(actor, yes) {
  if (demo.enabled) return no('Payment settings are switched off in the demo.');
  if (yes !== true) return no('Tick the box to continue.');
  await store(Object.assign({}, cache, { accepted: { by: actor, at: new Date().toISOString() } }));
  return { success: true };
}
function gate() {
  if (demo.enabled) return 'Payment settings are switched off in the demo.';
  if (!cache.accepted) return 'Accept the responsibility statement first (step 1).';
  return '';
}

async function saveManual(input) {
  if (gate()) return no(gate());
  const out = {};
  for (const f of manual.FIELDS) {
    let v = clean((input || {})[f.key], f.max);
    if (f.key === 'iban' || f.key === 'bic') v = v.replace(/\s+/g, '').toUpperCase();
    if (v && f.test && !f.test(v)) return no(f.label + ': this does not look right, please check it.');
    if (v) out[f.key] = v;
  }
  if (out.iban && !out.holder) return no('Enter the account holder name for bank transfers.');
  await store(Object.assign({}, cache, { manual: out }));
  return { success: true };
}

// Saves the organizer's own keys, checks that they work and registers the webhook at the provider.
async function connect(provider, input) {
  if (gate()) return no(gate());
  input = input || {};
  const hookUrl = baseUrl() + '/pay/webhook/' + provider;
  const https = hookUrl.startsWith('https://');
  let next, warning = '';
  try {
    if (provider === 'stripe') {
      const secretKey = clean(input.secretKey, 250);
      const mode = stripe.modeOf(secretKey);
      if (!mode) return no('This is not a Stripe secret or restricted key. It starts with sk_test_, rk_test_, sk_live_ or rk_live_ (not pk_).');
      next = { secretKey: secrets.encrypt(secretKey), keyHint: secretKey.slice(0, 8) + '…' + secretKey.slice(-4), mode, enabled: false };
      const manualSecret = clean(input.webhookSecret, 250);
      if (manualSecret) next.webhookSecret = secrets.encrypt(manualSecret);
      else if (https) {
        const h = await stripe.createWebhook({ secretKey }, hookUrl);
        Object.assign(next, { webhookId: h.id, webhookSecret: secrets.encrypt(h.secret) });
      } else warning = 'This site has no https address, so no webhook was created. Payments are confirmed only when the payer returns to the site.';
    } else if (provider === 'paypal') {
      const cfg = { clientId: clean(input.clientId, 200), secret: clean(input.secret, 200), mode: input.mode === 'live' ? 'live' : 'test' };
      if (!cfg.clientId || !cfg.secret) return no('Enter both the Client ID and the Secret.');
      await paypal.token(cfg);
      next = { clientId: cfg.clientId, secret: secrets.encrypt(cfg.secret), mode: cfg.mode, enabled: false };
      if (https) next.webhookId = (await paypal.createWebhook(cfg, hookUrl)).id;
      else warning = 'This site has no https address, so no webhook was created. Payments are confirmed only when the payer returns to the site.';
    } else if (Object.prototype.hasOwnProperty.call(HOSTED, provider)) {
      const adapter = HOSTED[provider];
      const cfg = { mode: input.mode === 'live' ? 'live' : 'test' };
      for (const f of adapter.fields) {
        cfg[f.key] = clean(input[f.key], 1500);
        if (!cfg[f.key] && !f.optional) return no('Enter: ' + f.label);
      }
      if (!currencyOk(provider)) return no(`${adapter.name} cannot take ${currency()}, the currency of this event.`);
      const found = await adapter.connect(cfg, https && !adapter.manualWebhook ? hookUrl : '', currency());
      Object.assign(cfg, found);
      const first = adapter.fields[0];
      const shown = String(cfg[first.key]);
      next = Object.assign({}, cfg, { enabled: false, keyHint: first.secret ? '…' + shown.slice(-4) : shown.slice(0, 16) });
      adapter.fields.forEach(f => { if (f.secret) next[f.key] = secrets.encrypt(next[f.key]); });
      if (!https) warning = 'This site has no https address, so the service cannot report payments by itself.';
    } else return no('Unknown payment provider');
  } catch (e) {
    return no(nameOfProvider(provider) + ' refused: ' + e.message);
  }
  await store(Object.assign({}, cache, { [provider]: next }));
  return { success: true, warning };
}
async function setEnabled(provider, on) {
  if (gate()) return no(gate());
  if (!known(provider)) return no('Unknown payment provider');
  const c = cache[provider];
  if (on && !connected(provider)) return no('Connect the account first.');
  if (on && HOSTED[provider] && !currencyOk(provider)) return no(`${HOSTED[provider].name} cannot take ${currency()}.`);
  if (on && c.mode !== 'live') return no('These are test keys. Guests can only be offered a payment method that has live keys.');
  await store(Object.assign({}, cache, { [provider]: Object.assign({}, c, { enabled: !!on }) }));
  return { success: true };
}
async function disconnect(provider) {
  if (demo.enabled) return no('Payment settings are switched off in the demo.');
  if (!known(provider)) return no('Unknown payment provider');
  await store(Object.assign({}, cache, { [provider]: {} }));
  return { success: true };
}

module.exports = { load, overview, accept, saveManual, connect, setEnabled, disconnect, subject, due, received, start, setProviderRef, findByRef, markPaid, markRefunded, markFailed,
  linkFor, hostedCfg, hostedOffered, refresh, hook, stripeCfg, paypalCfg, stripeLive, paypalLive, anyForGuests, manualCfg: () => cache.manual, baseUrl };
