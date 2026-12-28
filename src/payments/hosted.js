'use strict';
// Payment services where the guest pays on the service's own page: SumUp, Square, Vipps MobilePay, Mercado Pago and
// Razorpay, each with the organizer's own account. Webhooks are never trusted as such: they only say which payment to
// look at, and the state is then read from the service with the organizer's key.
//
// Every adapter has:
//   connect(cfg, hookUrl)  checks the keys (and registers the webhook when the service allows it)
//   create(cfg, p)         -> { ref, url }   p = { paymentId, amount, currency, description, email, ref, returnUrl, hookUrl }
//   check(cfg, payment)    -> { paid, failed, amount, currency, captureRef, refunded }
//   hookRefs(body, query)  -> provider references mentioned by a webhook call
const crypto = require('crypto');
const { call } = require('./http');

// *_API_BASE overrides exist for the tests only
const base = (envName, live, test) => cfg => process.env[envName] || (cfg.mode === 'live' ? live : (test || live));
const ZERO = ['CLP', 'ISK', 'JPY', 'KRW', 'PYG', 'UGX', 'VND'];
const minor = (amount, cur) => Math.round(Number(amount) * (ZERO.includes(cur) ? 1 : 100));
const major = (value, cur) => Number(value || 0) / (ZERO.includes(cur) ? 1 : 100);
const enc = encodeURIComponent;
const unique = paymentId => `ebs-${String(paymentId).padStart(4, '0')}-${crypto.randomBytes(6).toString('hex')}`;
const bearer = token => ({ Authorization: 'Bearer ' + token });
const nothing = { paid: false, failed: false, refunded: 0 };
const fail = message => { throw new Error(message); };

// ---- SumUp: Hosted Checkout ----
const sumupBase = base('SUMUP_API_BASE', 'https://api.sumup.com');
const sumup = {
  id: 'sumup', name: 'SumUp', chooseMode: false,
  currencies: ['BGN', 'BRL', 'CHF', 'CLP', 'COP', 'CZK', 'DKK', 'EUR', 'GBP', 'HUF', 'NOK', 'PLN', 'RON', 'SEK', 'USD'],
  intro: 'Card payments (and Apple Pay / Google Pay where SumUp offers them) on a SumUp payment page. For organizers who already use SumUp card readers.',
  fields: [{ key: 'apiKey', label: 'API key', secret: true, placeholder: 'sup_sk_…' }, { key: 'merchantCode', label: 'Merchant code' }],
  steps: [
    'Create your own SumUp account. Fees and terms are between you and SumUp.',
    'For testing, create a <strong>sandbox merchant account</strong> in the SumUp dashboard.',
    'Create an <strong>API key</strong> at <a href="https://me.sumup.com/settings/api-keys" target="_blank" rel="noopener noreferrer">me.sumup.com → Settings → API keys</a> and copy your <strong>merchant code</strong>.',
    'Paste both below. Whether it is a sandbox or a live account is detected automatically.',
  ],
  testHelp: 'Use the test card details from the SumUp developer documentation.',
  async connect(cfg) {
    const m = await call(`${sumupBase(cfg)}/v1/merchants/${enc(cfg.merchantCode)}`, { headers: bearer(cfg.apiKey) });
    if (typeof m.sandbox !== 'boolean') fail('SumUp did not say whether this is a sandbox account.');
    return { mode: m.sandbox ? 'test' : 'live' };
  },
  async create(cfg, p) {
    const r = await call(`${sumupBase(cfg)}/v0.1/checkouts`, { method: 'POST', headers: bearer(cfg.apiKey), json: {
      checkout_reference: unique(p.paymentId), amount: p.amount, currency: p.currency, merchant_code: cfg.merchantCode,
      description: p.description, redirect_url: p.returnUrl, return_url: p.hookUrl, hosted_checkout: { enabled: true },
    } });
    return { ref: r.id, url: r.hosted_checkout_url };
  },
  async check(cfg, payment) {
    const c = await call(`${sumupBase(cfg)}/v0.1/checkouts/${enc(payment.provider_ref)}`, { headers: bearer(cfg.apiKey) });
    const tx = c.transactions || [];
    const refunded = tx.some(t => t.status === 'REFUNDED');
    return { paid: c.status === 'PAID' || refunded, failed: c.status === 'FAILED', amount: Number(c.amount), currency: c.currency,
      captureRef: c.id, refunded: refunded ? Number(c.amount) : 0 };
  },
  hookRefs: body => [body && body.id],
};

// ---- Square: payment links ----
const squareBase = base('SQUARE_API_BASE', 'https://connect.squareup.com', 'https://connect.squareupsandbox.com');
const squareApi = (cfg, path, method, json) => call(squareBase(cfg) + path, { method, json, headers: bearer(cfg.accessToken) });
const square = {
  id: 'square', name: 'Square', chooseMode: true,
  currencies: ['AUD', 'CAD', 'EUR', 'GBP', 'JPY', 'USD'],
  intro: 'Cards, Apple Pay, Google Pay and (in the US) Cash App Pay on a Square payment page. For sellers in the countries where Square operates.',
  fields: [{ key: 'accessToken', label: 'Access token', secret: true }, { key: 'locationId', label: 'Location ID (empty = main location)', optional: true }],
  steps: [
    'Create your own Square account. Fees and terms are between you and Square.',
    'Open <a href="https://developer.squareup.com/apps" target="_blank" rel="noopener noreferrer">developer.squareup.com/apps</a> and create an application.',
    'Start with <strong>Sandbox</strong>: copy the sandbox access token below and choose "Sandbox (test)". The webhook is created for you.',
    'For real payments repeat with the <strong>Production</strong> access token and mode "Live".',
  ],
  testHelp: 'In the Square sandbox use the test card <code>4111 1111 1111 1111</code>, any future date and CVV 111.',
  async connect(cfg, hookUrl, currency) {
    const loc = (await squareApi(cfg, '/v2/locations/' + enc(cfg.locationId || 'main'))).location || {};
    if (loc.currency !== currency) fail(`This Square location takes ${loc.currency || 'another currency'}, but the event is priced in ${currency}.`);
    const out = { locationId: loc.id };
    if (hookUrl) {
      const h = await squareApi(cfg, '/v2/webhooks/subscriptions', 'POST', { idempotency_key: crypto.randomUUID(),
        subscription: { name: 'Event booking system', enabled: true, event_types: ['payment.updated', 'refund.updated'], notification_url: hookUrl } });
      out.webhookId = (h.subscription || {}).id;
    }
    return out;
  },
  async create(cfg, p) {
    const body = { idempotency_key: crypto.randomUUID(),
      quick_pay: { name: p.description.slice(0, 120), price_money: { amount: minor(p.amount, p.currency), currency: p.currency }, location_id: cfg.locationId },
      checkout_options: { redirect_url: p.returnUrl } };
    if (p.email) body.pre_populated_data = { buyer_email: p.email };
    const l = (await squareApi(cfg, '/v2/online-checkout/payment-links', 'POST', body)).payment_link;
    return { ref: l.order_id, url: l.url };
  },
  async check(cfg, payment) {
    const order = (await squareApi(cfg, '/v2/orders/' + enc(payment.provider_ref))).order || {};
    for (const tender of order.tenders || []) {
      const x = (await squareApi(cfg, '/v2/payments/' + enc(tender.payment_id || tender.id))).payment || {};
      if (x.status !== 'COMPLETED') continue;
      const cur = x.amount_money.currency;
      return { paid: true, failed: false, amount: major(x.amount_money.amount, cur), currency: cur, captureRef: x.id, refunded: major((x.refunded_money || {}).amount, cur) };
    }
    return nothing;
  },
  hookRefs(body) {
    const o = ((body || {}).data || {}).object || {};
    return [(o.payment || {}).order_id, (o.payment || {}).id, (o.refund || {}).order_id, (o.refund || {}).payment_id];
  },
};

// ---- Vipps MobilePay: ePayment API (direct, without Stripe in between) ----
const vippsBase = base('VIPPS_API_BASE', 'https://api.vipps.no', 'https://apitest.vipps.no');
const vippsKeys = cfg => ({ 'Ocp-Apim-Subscription-Key': cfg.subscriptionKey, 'Merchant-Serial-Number': cfg.msn, 'Vipps-System-Name': 'event-booking-system', 'Vipps-System-Version': '1' });
async function vippsApi(cfg, path, method, json, idempotency) {
  const t = await call(vippsBase(cfg) + '/accesstoken/get', { method: 'POST', headers: Object.assign({ client_id: cfg.clientId, client_secret: cfg.clientSecret }, vippsKeys(cfg)) });
  const headers = Object.assign(bearer(t.access_token), vippsKeys(cfg));
  if (idempotency) headers['Idempotency-Key'] = idempotency;
  return call(vippsBase(cfg) + path, { method, json, headers });
}
const vipps = {
  id: 'vipps', name: 'Vipps MobilePay', chooseMode: true,
  currencies: ['DKK', 'EUR', 'NOK'],
  intro: 'Vipps (Norway, Sweden) and MobilePay (Finland, Denmark) directly with your own sales unit. The money is captured as soon as the payer approves.',
  fields: [{ key: 'clientId', label: 'client_id' }, { key: 'clientSecret', label: 'client_secret', secret: true },
    { key: 'subscriptionKey', label: 'Ocp-Apim-Subscription-Key (primary)', secret: true }, { key: 'msn', label: 'Merchant Serial Number (MSN)' }],
  steps: [
    'Order <strong>Payment Integration</strong> (ePayment) for your organization at <a href="https://portal.vippsmobilepay.com" target="_blank" rel="noopener noreferrer">portal.vippsmobilepay.com</a>. Vipps MobilePay reviews the order; fees and terms are between you and them.',
    'In the portal open <strong>For developers</strong> and copy the <strong>test</strong> keys of a test sales unit. Choose "Sandbox (test)".',
    'Paste the four values below. The webhook is created for you.',
    'For real payments repeat with the production keys and mode "Live".',
  ],
  testHelp: 'Approve the payment in the Vipps MobilePay <em>test app</em> with a test user from the portal.',
  async connect(cfg, hookUrl) {
    if (!/^\d{4,10}$/.test(cfg.msn)) fail('The Merchant Serial Number is 4–10 digits.');
    if (!hookUrl) { await vippsApi(cfg, '/webhooks/v1/webhooks', 'GET'); return {}; }
    const events = ['authorized', 'captured', 'refunded', 'aborted', 'expired', 'terminated'].map(e => `epayments.payment.${e}.v1`);
    const h = await vippsApi(cfg, '/webhooks/v1/webhooks', 'POST', { url: hookUrl, events });
    return { webhookId: h.id };
  },
  async create(cfg, p) {
    const reference = unique(p.paymentId);
    const r = await vippsApi(cfg, '/epayment/v1/payments', 'POST', { amount: { currency: p.currency, value: minor(p.amount, p.currency) },
      paymentMethod: { type: 'WALLET' }, reference, returnUrl: p.returnUrl, userFlow: 'WEB_REDIRECT', paymentDescription: p.description.slice(0, 100) }, reference);
    return { ref: reference, url: r.redirectUrl };
  },
  async check(cfg, payment) {
    const path = '/epayment/v1/payments/' + enc(payment.provider_ref);
    let x = await vippsApi(cfg, path, 'GET');
    const sum = (obj, key) => Number(((obj.aggregate || {})[key] || {}).value || 0);
    const cur = (x.amount || {}).currency;
    // Approved but not yet captured: take exactly the amount that was asked for, once (idempotency key)
    if (x.state === 'AUTHORIZED' && !sum(x, 'capturedAmount') && sum(x, 'authorizedAmount') === minor(payment.amount, payment.currency) && cur === payment.currency) {
      await vippsApi(cfg, path + '/capture', 'POST', { modificationAmount: { currency: cur, value: sum(x, 'authorizedAmount') } }, payment.provider_ref + '-capture');
      x = await vippsApi(cfg, path, 'GET');
    }
    const captured = sum(x, 'capturedAmount');
    return { paid: captured > 0, failed: !captured && ['ABORTED', 'EXPIRED', 'TERMINATED'].includes(x.state), amount: major(captured, cur), currency: cur,
      captureRef: payment.provider_ref, refunded: major(sum(x, 'refundedAmount'), cur) };
  },
  hookRefs: body => [body && body.reference],
};

// ---- Mercado Pago: Checkout Pro ----
const mpBase = base('MERCADOPAGO_API_BASE', 'https://api.mercadopago.com');
const mpApi = (cfg, path, method, json) => call(mpBase(cfg) + path, { method, json, headers: bearer(cfg.accessToken) });
const MP_SITES = { MLA: 'ARS', MLB: 'BRL', MLC: 'CLP', MCO: 'COP', MLM: 'MXN', MPE: 'PEN', MLU: 'UYU' };
const mercadopago = {
  id: 'mercadopago', name: 'Mercado Pago', chooseMode: true,
  currencies: Object.values(MP_SITES),
  intro: 'For organizers in Argentina, Brazil, Chile, Colombia, Mexico, Peru and Uruguay. The event must be priced in the local currency of your account.',
  fields: [{ key: 'accessToken', label: 'Access token', secret: true, placeholder: 'APP_USR-… or TEST-…' }],
  steps: [
    'Create your own Mercado Pago seller account. Fees and terms are between you and Mercado Pago.',
    'Open <a href="https://www.mercadopago.com/developers/panel/app" target="_blank" rel="noopener noreferrer">Your integrations</a> and create an application for <strong>Checkout Pro</strong>.',
    'Start with the <strong>test</strong> credentials and choose "Sandbox (test)". Paste the access token below.',
    'For real payments paste the <strong>production</strong> access token with mode "Live".',
  ],
  testHelp: 'Pay as a Mercado Pago <em>test buyer</em> with the test cards listed in the developer panel.',
  async connect(cfg, hookUrl, currency) {
    if (cfg.mode === 'live' && /^TEST-/.test(cfg.accessToken)) fail('This is a test token. Choose "Sandbox (test)".');
    const me = await mpApi(cfg, '/users/me');
    const local = MP_SITES[me.site_id];
    if (local !== currency) fail(`This account takes ${local || 'a currency this system does not know'}, but the event is priced in ${currency}.`);
    return {};
  },
  async create(cfg, p) {
    const ref = unique(p.paymentId);
    const body = { items: [{ title: p.description, quantity: 1, unit_price: p.amount, currency_id: p.currency }], external_reference: ref,
      back_urls: { success: p.returnUrl, pending: p.returnUrl, failure: p.returnUrl } };
    if (p.returnUrl.startsWith('https://')) Object.assign(body, { auto_return: 'approved', notification_url: p.hookUrl + '?ref=' + ref });
    if (p.email) body.payer = { email: p.email };
    const r = await mpApi(cfg, '/checkout/preferences', 'POST', body);
    return { ref, url: r.init_point };
  },
  async check(cfg, payment) {
    const r = await mpApi(cfg, '/v1/payments/search?external_reference=' + enc(payment.provider_ref));
    const results = r.results || [];
    const x = results.find(y => ['approved', 'refunded', 'charged_back'].includes(y.status));
    if (!x) return nothing;
    return { paid: true, failed: false, amount: Number(x.transaction_amount), currency: x.currency_id, captureRef: String(x.id),
      refunded: x.status === 'approved' ? Number(x.transaction_amount_refunded || 0) : Number(x.transaction_amount) };
  },
  hookRefs: (body, query) => [query && query.ref],
};

// ---- Razorpay: payment links ----
const rzpBase = base('RAZORPAY_API_BASE', 'https://api.razorpay.com');
const rzpApi = (cfg, path, method, json) => call(rzpBase(cfg) + path, { method, json, headers: { Authorization: 'Basic ' + Buffer.from(cfg.keyId + ':' + cfg.keySecret).toString('base64') } });
const razorpay = {
  id: 'razorpay', name: 'Razorpay', chooseMode: false, manualWebhook: 'payment_link.paid, refund.processed',
  currencies: null, // INR, and other currencies when international payments are enabled for the account
  intro: 'UPI, cards, netbanking and wallets for organizers with a Razorpay account (India and a few other countries). Currencies other than the local one need international payments enabled by Razorpay.',
  fields: [{ key: 'keyId', label: 'Key ID', placeholder: 'rzp_test_… or rzp_live_…' }, { key: 'keySecret', label: 'Key secret', secret: true }],
  steps: [
    'Create your own Razorpay account. Fees and terms are between you and Razorpay.',
    'In the Razorpay Dashboard switch to <strong>Test mode</strong> and generate a key under <strong>Account & Settings → API keys</strong>.',
    'Paste the Key ID and Key secret below.',
    'Add the webhook yourself (address and events are shown below). Then repeat both with live keys.',
  ],
  testHelp: 'In test mode use the test UPI id <code>success@razorpay</code> or the test cards in the Razorpay documentation.',
  async connect(cfg) {
    const m = /^rzp_(live|test)_/.exec(cfg.keyId);
    if (!m) fail('A Razorpay Key ID starts with rzp_test_ or rzp_live_.');
    await rzpApi(cfg, '/v1/payments?count=1');
    return { mode: m[1] };
  },
  async create(cfg, p) {
    const r = await rzpApi(cfg, '/v1/payment_links', 'POST', { amount: minor(p.amount, p.currency), currency: p.currency, accept_partial: false,
      description: p.description, reference_id: unique(p.paymentId), callback_url: p.returnUrl, callback_method: 'get', reminder_enable: false });
    return { ref: r.id, url: r.short_url };
  },
  async check(cfg, payment) {
    const l = await rzpApi(cfg, '/v1/payment_links/' + enc(payment.provider_ref));
    if (l.status !== 'paid') return Object.assign({}, nothing, { failed: l.status === 'cancelled' || l.status === 'expired' });
    const done = (l.payments || []).find(y => y.status === 'captured') || (l.payments || [])[0] || {};
    const id = done.payment_id;
    const x = id ? await rzpApi(cfg, '/v1/payments/' + enc(id)) : {};
    return { paid: true, failed: false, amount: major(l.amount_paid, l.currency), currency: l.currency, captureRef: id || l.id, refunded: major(x.amount_refunded, l.currency) };
  },
  hookRefs(body) {
    const pl = (body || {}).payload || {};
    return [((pl.payment_link || {}).entity || {}).id, ((pl.refund || {}).entity || {}).payment_id];
  },
};

module.exports = { HOSTED: { sumup, square, vipps, mercadopago, razorpay }, minor, major };
