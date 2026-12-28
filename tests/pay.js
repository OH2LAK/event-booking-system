'use strict';
// Online payments against local stand-ins for every payment service (no real accounts, no network).
// Run it on an empty database. Start the app with STRIPE_API_BASE, PAYPAL_API_BASE, SUMUP_API_BASE,
// SQUARE_API_BASE, VIPPS_API_BASE, MERCADOPAGO_API_BASE and RAZORPAY_API_BASE=http://127.0.0.1:<MOCK_PORT>, PUBLIC_URL=https://pay.test.example, then:
//   BASE_URL=http://localhost:3000 MOCK_PORT=12111 SETUP_PASSWORD=... node tests/pay.js
const http = require('http'), crypto = require('crypto');
const { signIn } = require('./adminSession');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const PUBLIC = 'https://pay.test.example';
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra || ''))); if (!ok) failed++; };

// ---- the stand-in providers ----
const sessions = {}, orders = {}, seen = [], checkouts = {}, squares = {}, vippses = {}, mps = {}, plinks = {};
let n = 0;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    const send = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const u = req.url, form = new URLSearchParams(body);
    seen.push({ url: u, auth: req.headers.authorization, body });
    if (u === '/v1/webhook_endpoints') return /bad/.test(req.headers.authorization) ? send(401, { error: { message: 'Invalid API Key' } }) : send(200, { id: 'we_1', secret: 'whsec_test' });
    if (u === '/v1/checkout/sessions') {
      const id = 'cs_test_' + (++n) + 'abcdef';
      sessions[id] = { id, payment_status: 'unpaid', amount_total: Number(form.get('line_items[0][price_data][unit_amount]')), currency: form.get('line_items[0][price_data][currency]'), payment_intent: 'pi_' + n };
      return send(200, { id, url: 'https://checkout.stripe.test/' + id });
    }
    if (u.startsWith('/v1/checkout/sessions/')) return send(200, sessions[u.split('/').pop()]);
    if (u === '/v1/oauth2/token') return send(200, { access_token: 'tok' });
    if (u === '/v1/notifications/webhooks') return send(201, { id: 'WH-1' });
    if (u === '/v1/notifications/verify-webhook-signature') return send(200, { verification_status: JSON.parse(body).transmission_sig === 'good' ? 'SUCCESS' : 'FAILURE' });
    if (u === '/v2/checkout/orders') { const id = 'ORDER' + (++n); orders[id] = JSON.parse(body).purchase_units[0].amount; return send(201, { id }); }
    const cap = /^\/v2\/checkout\/orders\/(\w+)\/capture$/.exec(u);
    if (cap) return send(201, { purchase_units: [{ payments: { captures: [{ id: 'CAP' + cap[1], status: 'COMPLETED', amount: orders[cap[1]] }] } }] });
    // SumUp
    if (u === '/v1/merchants/MCTEST') return send(200, { merchant_code: 'MCTEST', sandbox: /test/.test(req.headers.authorization) });
    if (u === '/v0.1/checkouts') { const id = 'su' + (++n); const j = JSON.parse(body); checkouts[id] = { id, status: 'PENDING', amount: j.amount, currency: j.currency, transactions: [] }; return send(201, { id, hosted_checkout_url: 'https://sumup.test/' + id }); }
    if (u.startsWith('/v0.1/checkouts/')) return send(200, checkouts[u.split('/').pop()]);
    // Square
    if (u.startsWith('/v2/locations/')) return send(200, { location: { id: 'L1', currency: 'EUR' } });
    if (u === '/v2/webhooks/subscriptions') return send(200, { subscription: { id: 'sub1' } });
    if (u === '/v2/online-checkout/payment-links') { const id = 'sqo' + (++n); squares[id] = { money: JSON.parse(body).quick_pay.price_money, done: false }; return send(200, { payment_link: { order_id: id, url: 'https://square.test/' + id } }); }
    if (u.startsWith('/v2/orders/')) { const id = u.split('/').pop(); return send(200, { order: { tenders: squares[id].done ? [{ payment_id: 'pay-' + id }] : [] } }); }
    if (u.startsWith('/v2/payments/pay-')) { const q = squares[u.split('pay-')[1]]; return send(200, { payment: { id: u.split('/').pop(), status: 'COMPLETED', amount_money: q.money, refunded_money: { amount: q.refunded || 0, currency: q.money.currency } } }); }
    // Vipps MobilePay
    if (u === '/accesstoken/get') return send(200, { access_token: 'vt' });
    if (u === '/webhooks/v1/webhooks') return send(201, { id: 'vh1' });
    if (u === '/epayment/v1/payments') { const j = JSON.parse(body); vippses[j.reference] = { amount: j.amount, state: 'CREATED', aggregate: { authorizedAmount: { value: 0 }, capturedAmount: { value: 0 }, refundedAmount: { value: 0 } } }; return send(201, { redirectUrl: 'https://vipps.test/' + j.reference }); }
    const vc = /^\/epayment\/v1\/payments\/([\w-]+)(\/capture)?$/.exec(u);
    if (vc) { const q = vippses[vc[1]]; if (vc[2]) q.aggregate.capturedAmount.value += JSON.parse(body).modificationAmount.value; return send(200, q); }
    // Mercado Pago
    if (u === '/users/me') return send(200, { site_id: 'MLB' });
    if (u === '/checkout/preferences') { const j = JSON.parse(body); mps[j.external_reference] = { amount: j.items[0].unit_price, currency: j.items[0].currency_id, done: false }; return send(201, { init_point: 'https://mp.test/x' }); }
    if (u.startsWith('/v1/payments/search')) { const q = mps[new URL(u, 'http://x').searchParams.get('external_reference')]; return send(200, { results: q.done ? [{ id: 77, status: 'approved', transaction_amount: q.amount, currency_id: q.currency }] : [] }); }
    // Razorpay
    if (u === '/v1/payments?count=1') return send(200, { items: [] });
    if (u === '/v1/payment_links') { const id = 'plink_' + (++n); const j = JSON.parse(body); plinks[id] = { id, status: 'created', amount: j.amount, currency: j.currency, amount_paid: 0, payments: [] }; return send(200, { id, short_url: 'https://rzp.test/' + id }); }
    if (u.startsWith('/v1/payment_links/')) return send(200, plinks[u.split('/').pop()]);
    if (u.startsWith('/v1/payments/rzpay_')) return send(200, { amount_refunded: 0 });
    send(404, {});
  });
});

let cookie = '';
async function rpc(method, ...args) {
  const r = await fetch(`${BASE}/api/rpc/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ args }) });
  const j = await r.json();
  return j.result !== undefined ? j.result : Object.assign({ status: r.status }, j);
}
const page = async p => { const r = await fetch(BASE + p, { redirect: 'manual' }); return { status: r.status, text: await r.text() }; };
const post = async (p, opts) => fetch(BASE + p, Object.assign({ method: 'POST', redirect: 'manual' }, opts || {}));
const stripeHook = (event, secret = 'whsec_test') => {
  const raw = JSON.stringify(event), t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
  return post('/pay/webhook/stripe', { headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${t},v1=${v1}` }, body: raw });
};
const row = async ref => (await rpc('getAdminData')).rows.find(b => b.BookingRef === ref);
let dayKey = 'd1';
async function book(callsign) {
  const r = await rpc('submitBooking', { callsign, name: 'Pay Tester', email: callsign.toLowerCase() + '@test.example', type: 'dayvisitor', visitorDays: [dayKey], privacyAck: true });
  if (!r.success) throw new Error('booking failed: ' + r.error);
  return r;
}

(async () => {
  await new Promise(r => mock.listen(Number(process.env.MOCK_PORT || 12111), '127.0.0.1', r));
  cookie = await signIn(BASE, 'setup');
  const cfg = await rpc('getEventConfig');
  await rpc('saveEventConfig', Object.assign({}, cfg.values, { EVENT_NAME: 'Pay Test Event', EVENT_SHORT: 'PayTest', ORGANIZER: 'Test Club', CURRENCY: 'EUR', LANGUAGES: 'en,fi' }));
  dayKey = (await rpc('getStructure')).structure.days[0].key;
  await rpc('saveAdminSettings', null, { REGISTRATION_OPEN: true, MEETING_FEE_DAY: 25 });

  let r = await book('OH2AAA');
  check('no payment link before any method is set up', r.payUrl === '', r.payUrl);
  r = await rpc('savePaymentMethods', { iban: 'FI2112345600000785', holder: 'Test Club' });
  check('methods need the responsibility statement first', r.success === false, r);
  await rpc('acceptPaymentResponsibility', true);
  r = await rpc('savePaymentMethods', { iban: 'FI0012345600000785', holder: 'x' });
  check('a wrong IBAN is refused', r.success === false, r);
  r = await rpc('savePaymentMethods', { iban: 'FI21 1234 5600 0007 85', holder: 'Test Club', mobilepay: '12345', paypalme: 'testclub' });
  check('manual methods saved', r.success, r);

  const b1 = await book('OH2BBB');
  check('a booking gets a payment link', /^\/pay\/\d+\.[\w-]{27}$/.test(b1.payUrl), b1);
  let p = await page(b1.payUrl);
  check('pay page shows amount, IBAN, reference, QR, MobilePay, PayPal.me', p.status === 200 && p.text.includes('FI21 1234 5600 0007 85') && /RF\d\d /.test(p.text) && p.text.includes('<svg') && p.text.includes('12345') && p.text.includes('paypal.me/testclub'), p.status);
  check('no online buttons without accounts', !p.text.includes('/stripe"') && !p.text.includes('paypal.com/sdk'));
  p = await page(b1.payUrl.slice(0, -3) + 'xyz');
  check('a changed link is refused', p.status === 404);

  // Stripe
  r = await rpc('connectPaymentProvider', 'stripe', { secretKey: 'pk_test_123' });
  check('publishable key refused', r.success === false, r);
  r = await rpc('connectPaymentProvider', 'stripe', { secretKey: 'sk_test_bad' });
  check('a key Stripe refuses is not saved', r.success === false && /Invalid API Key/.test(r.error), r);
  r = await rpc('connectPaymentProvider', 'stripe', { secretKey: 'rk_test_good1234' });
  check('test key connected, webhook registered', r.success && seen.some(x => x.url === '/v1/webhook_endpoints' && x.body.includes(encodeURIComponent(PUBLIC + '/pay/webhook/stripe'))), r);
  let o = await rpc('getPaymentOverview');
  check('overview never returns the key', !JSON.stringify(o).includes('rk_test_good1234') && !JSON.stringify(o).includes('whsec_test') && o.stripe.webhook);
  r = await rpc('setPaymentProviderEnabled', 'stripe', true);
  check('test keys cannot be offered to guests', r.success === false, r);
  p = await page(b1.payUrl);
  check('guests do not see test-mode Stripe', !p.text.includes('/stripe"'));
  const testPath = o.testUrl.replace(PUBLIC, '');
  p = await page(testPath);
  check('organizer test page offers Stripe', p.status === 200 && p.text.includes('/stripe"'), p.status);
  let res = await post(testPath + '/stripe');
  let sid = String(res.headers.get('location')).split('/').pop();
  check('test payment goes to Stripe Checkout', res.status === 303 && sessions[sid] && sessions[sid].amount_total === 100, res.status);
  sessions[sid].payment_status = 'paid';
  p = await page(testPath + '?session_id=' + sid);
  o = await rpc('getPaymentOverview');
  check('test payment is recorded on return', !!o.stripe.lastTest && o.recent.some(x => x.test), o.stripe);

  r = await rpc('connectPaymentProvider', 'stripe', { secretKey: 'rk_live_good1234' });
  r = await rpc('setPaymentProviderEnabled', 'stripe', true);
  check('live keys can be offered', r.success, r);
  res = await post(b1.payUrl + '/stripe');
  sid = String(res.headers.get('location')).split('/').pop();
  check('guest is charged the amount due', res.status === 303 && sessions[sid].amount_total === 2500, sessions[sid]);
  const done = { type: 'checkout.session.completed', data: { object: Object.assign({}, sessions[sid], { payment_status: 'paid' }) } };
  res = await stripeHook(done, 'whsec_wrong');
  check('a wrong webhook signature is refused', res.status === 400 && (await row(b1.bookingRef)).PaymentStatus === 'UNPAID');
  res = await stripeHook({ type: done.type, data: { object: Object.assign({}, done.data.object, { amount_total: 100 }) } });
  check('a wrong amount does not mark the booking paid', (await row(b1.bookingRef)).PaymentStatus === 'UNPAID');
  res = await stripeHook(done);
  check('webhook marks the booking paid', res.status === 200 && (await row(b1.bookingRef)).PaymentStatus === 'PAID');
  await stripeHook(done);
  o = await rpc('getPaymentOverview');
  check('a repeated webhook counts once', o.recent.filter(x => x.ref === b1.bookingRef).length === 1);
  p = await page(b1.payUrl);
  check('nothing more to pay', p.text.includes('nothing to pay') && !p.text.includes('/stripe"'));
  await stripeHook({ type: 'charge.refunded', data: { object: { payment_intent: done.data.object.payment_intent, amount_refunded: 2500, currency: 'eur' } } });
  check('a refund reopens the booking', (await row(b1.bookingRef)).PaymentStatus === 'UNPAID');

  // PayPal
  r = await rpc('connectPaymentProvider', 'paypal', { clientId: 'cid', secret: 'sec', mode: 'live' });
  r = await rpc('setPaymentProviderEnabled', 'paypal', true);
  check('PayPal connected and offered', r.success, r);
  const b2 = await book('OH2CCC');
  p = await page(b2.payUrl);
  check('pay page loads PayPal buttons with Venmo enabled', p.text.includes('paypal.com/sdk/js?client-id=cid') && p.text.includes('enable-funding=venmo'));
  res = await post(b2.payUrl + '/paypal');
  const order = (await res.json()).id;
  res = await post(b2.payUrl + '/paypal/' + order);
  check('PayPal capture marks the booking paid', (await res.json()).paid && (await row(b2.bookingRef)).PaymentStatus === 'PAID');
  res = await post(b1.payUrl + '/paypal/' + order);
  check('an order cannot be used through another booking link', res.status === 404);
  const refund = { event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { amount: { value: '10.00' }, links: [{ rel: 'up', href: 'https://x/v2/payments/captures/CAP' + order }] } };
  const hook = sig => post('/pay/webhook/paypal', { headers: { 'Content-Type': 'application/json', 'paypal-transmission-id': '1', 'paypal-transmission-sig': sig }, body: JSON.stringify(refund) });
  check('PayPal webhook with a bad signature refused', (await hook('bad')).status === 400 && (await row(b2.bookingRef)).PaymentStatus === 'PAID');
  check('partial refund reopens the booking', (await hook('good')).status === 200 && (await row(b2.bookingRef)).PaymentStatus === 'UNPAID');
  p = await page(b2.payUrl);
  check('only the refunded part is due', p.text.includes('class="sum">€10') || /class="sum">[^<]*10[^<]*</.test(p.text), p.text.match(/class="sum">[^<]*/));

  const x = await rpc('exportBooking', b2.bookingRef);
  check('personal data export includes payments', x.data.payments.length === 1);
  await rpc('eraseBooking', b2.bookingRef, {});
  o = await rpc('getPaymentOverview');
  check('erasing a booking removes its payment records', !o.recent.some(y => y.ref === b2.bookingRef));
  check('privacy notice mentions payments', (await page('/privacy?lang=en')).text.includes('payment service chosen by the organizer'));

  // ---- services with their own payment page ----
  const hookTo = (provider, body, query) => post('/pay/webhook/' + provider + (query || ''), { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const paid = async ref => (await row(ref)).PaymentStatus === 'PAID';
  const go = async (path, provider) => { const res = await post(path + '/' + provider); return { status: res.status, url: String(res.headers.get('location')) }; };
  await rpc('setPaymentProviderEnabled', 'stripe', false);
  await rpc('setPaymentProviderEnabled', 'paypal', false);

  r = await rpc('connectPaymentProvider', 'sumup', { apiKey: 'sup_sk_test_x', merchantCode: 'MCTEST' });
  o = await rpc('getPaymentOverview');
  const hosted = id => o.hosted.find(h => h.id === id);
  check('SumUp sandbox account detected as test', r.success && hosted('sumup').mode === 'test' && !JSON.stringify(o).includes('sup_sk_test_x'), r);
  check('SumUp test account cannot be offered', (await rpc('setPaymentProviderEnabled', 'sumup', true)).success === false);
  let g = await go(testPath, 'sumup');
  check('SumUp test payment starts', g.status === 303 && g.url.startsWith('https://sumup.test/'), g);
  checkouts[g.url.split('/').pop()].status = 'PAID';
  o = await rpc('getPaymentOverview');
  check('"Check result" records the SumUp test payment', !!hosted('sumup').lastTest, hosted('sumup'));

  await rpc('connectPaymentProvider', 'sumup', { apiKey: 'sup_sk_live_x', merchantCode: 'MCTEST' });
  await rpc('setPaymentProviderEnabled', 'sumup', true);
  r = await rpc('connectPaymentProvider', 'square', { accessToken: 'sqtok-secret', mode: 'live' });
  check('Square connected with webhook', r.success && (await rpc('setPaymentProviderEnabled', 'square', true)).success, r);
  r = await rpc('connectPaymentProvider', 'vipps', { clientId: 'c', clientSecret: 's', subscriptionKey: 'k', msn: '123456', mode: 'live' });
  check('Vipps MobilePay connected', r.success && (await rpc('setPaymentProviderEnabled', 'vipps', true)).success, r);
  r = await rpc('connectPaymentProvider', 'razorpay', { keyId: 'rzp_live_abc', keySecret: 'sec' });
  check('Razorpay connected', r.success && (await rpc('setPaymentProviderEnabled', 'razorpay', true)).success, r);
  r = await rpc('connectPaymentProvider', 'mercadopago', { accessToken: 'APP_USR-1', mode: 'live' });
  check('Mercado Pago refused for a EUR event', r.success === false, r);
  r = await rpc('connectPaymentProvider', 'constructor', {});
  check('unknown provider refused', r.success === false, r);

  const b3 = await book('OH2DDD');
  p = await page(b3.payUrl);
  check('pay page offers the four services', ['sumup', 'square', 'vipps', 'razorpay'].every(x => p.text.includes('/' + x + '"')) && !p.text.includes('/mercadopago"'));
  check('unknown button refused', (await post(b3.payUrl + '/constructor')).status === 404);

  g = await go(b3.payUrl, 'sumup');
  let id = g.url.split('/').pop();
  await hookTo('sumup', { event_type: 'CHECKOUT_STATUS_CHANGED', id });
  check('a webhook alone does not mark anything paid', !await paid(b3.bookingRef));
  checkouts[id].status = 'PAID';
  await hookTo('sumup', { event_type: 'CHECKOUT_STATUS_CHANGED', id });
  check('SumUp payment marks the booking paid', await paid(b3.bookingRef));

  const b4 = await book('OH2EEE');
  g = await go(b4.payUrl, 'square');
  id = g.url.split('/').pop();
  check('Square asked for the amount due in cents', squares[id].money.amount === 2500, squares[id]);
  squares[id].done = true;
  await hookTo('square', { type: 'payment.updated', data: { object: { payment: { id: 'pay-' + id, order_id: id } } } });
  check('Square payment marks the booking paid', await paid(b4.bookingRef));
  squares[id].refunded = 2500;
  await hookTo('square', { type: 'refund.updated', data: { object: { refund: { payment_id: 'pay-' + id } } } });
  check('Square refund reopens the booking', !await paid(b4.bookingRef));

  const b5 = await book('OH2FFF');
  g = await go(b5.payUrl, 'vipps');
  id = g.url.split('/').pop();
  p = await page(b5.payUrl + '?back=1');
  check('unapproved Vipps payment shows as pending', !await paid(b5.bookingRef) && p.text.includes('not confirmed'), p.text.match(/card warn">[^<]*/));
  vippses[id].state = 'AUTHORIZED';
  vippses[id].aggregate.authorizedAmount.value = 2500;
  await page(b5.payUrl + '?back=1');
  check('approved Vipps payment is captured and marks the booking paid', vippses[id].aggregate.capturedAmount.value === 2500 && await paid(b5.bookingRef));

  const b6 = await book('OH2GGG');
  g = await go(b6.payUrl, 'razorpay');
  id = g.url.split('/').pop();
  Object.assign(plinks[id], { status: 'paid', amount_paid: 100, payments: [{ payment_id: 'rzpay_1', status: 'captured' }] });
  await hookTo('razorpay', { event: 'payment_link.paid', payload: { payment_link: { entity: { id } } } });
  check('Razorpay: a wrong amount does not mark the booking paid', !await paid(b6.bookingRef));
  plinks[id].amount_paid = 2500;
  await hookTo('razorpay', { event: 'payment_link.paid', payload: { payment_link: { entity: { id } } } });
  check('Razorpay payment marks the booking paid', await paid(b6.bookingRef));

  await rpc('saveEventConfig', Object.assign({}, cfg.values, { EVENT_NAME: 'Pay Test Event', EVENT_SHORT: 'PayTest', ORGANIZER: 'Test Club', CURRENCY: 'BRL', LANGUAGES: 'en,fi' }));
  r = await rpc('connectPaymentProvider', 'mercadopago', { accessToken: 'APP_USR-1', mode: 'live' });
  check('Mercado Pago connected for a BRL event', r.success && (await rpc('setPaymentProviderEnabled', 'mercadopago', true)).success, r);
  const b7 = await book('OH2HHH');
  await go(b7.payUrl, 'mercadopago');
  const mpRef = Object.keys(mps).pop();
  mps[mpRef].done = true;
  await hookTo('mercadopago', {}, '?ref=' + mpRef);
  check('Mercado Pago payment marks the booking paid', await paid(b7.bookingRef));
  r = await rpc('disconnectPaymentProvider', 'mercadopago');
  check('keys can be removed', r.success && !(await rpc('getPaymentOverview')).hosted.find(h => h.id === 'mercadopago').configured);

  console.log(failed ? failed + ' check(s) FAILED' : 'all checks passed');
  mock.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
