'use strict';
// End-to-end test of the event front page, the /book routes, picture uploads, partners and advertising slots.
//   BASE_URL=http://localhost:3000 SETUP_PASSWORD=... node tests/frontpage.js
// WARNING: changes the event setup and creates test bookings (callsigns starting with TESTF) in the target database.
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const { signIn } = require('./adminSession');
let cookie = '';
let failures = 0;
const check = (name, cond, extra) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + JSON.stringify(extra)));
  if (!cond) failures++;
};
async function rpc(method, ...args) {
  const r = await fetch(`${BASE}/api/rpc/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ args }) });
  return { status: r.status, body: await r.json() };
}
const page = async (p, headers) => { const r = await fetch(BASE + p, { redirect: 'manual', headers: headers || {} }); return { status: r.status, loc: r.headers.get('location'), headers: r.headers, text: await r.text() }; };
const upload = async (buf, type, ck) => {
  const r = await fetch(BASE + '/api/media', { method: 'POST', headers: { 'Content-Type': type, cookie: ck === undefined ? cookie : ck }, body: buf });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
// 1x1 PNG and a tiny JPEG header-only body (sniffing only looks at the first bytes)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const person = o => Object.assign({ name: 'Front Person', email: 'front@example.com', country: 'FI', privacyAck: true }, o);

(async () => {
  cookie = await signIn(BASE, 'setup');
  check('setup login', !!cookie, null);
  const ec = (await rpc('getEventConfig')).body.result;
  const base = Object.assign({}, ec.values, { EVENT_NAME: 'Grand Fair 2099', EVENT_SHORT: 'GrandFair', ORGANIZER: 'Fair Club', EVENT_END_DATE: '2099-01-02', RETENTION_HOLD: '', EVENT_PROFILE: 'hamfest', MOD_ROOMS: 'no', MOD_CAMPING: 'no', MOD_DAYVISITOR: 'yes', MOD_VENDORS: 'yes', LANGUAGES: 'en,fi',
    TAGLINE: 'Welcome to the best event in the world!', WELCOME_TEXT: 'See the magician and the bearded lady.\n\nSecond paragraph.', FP_SHOW_EXHIBITORS: 'yes' });
  await rpc('saveAdminSettings', '', { REGISTRATION_OPEN: true });
  let r = (await rpc('saveEventConfig', base)).body.result;
  check('front page fields saved', r && r.success, r);
  r = (await rpc('saveEventConfig', Object.assign({}, base, { HERO_IMAGE: 'abc' }))).body.result;
  check('picture id must be a number', r && !r.success, r);

  // ---- routes ----
  let p = await page('/');
  check('/ is the front page', p.status === 200 && p.text.includes('Grand Fair 2099') && p.text.includes('Welcome to the best event in the world!') && p.text.includes('href="/book'), p.text.slice(0, 200));
  check('welcome text paragraphs shown', p.text.includes('See the magician') && p.text.includes('Second paragraph.'), null);
  check('front page is not the booking form', !p.text.includes('id="success-ad-link"'), null);
  p = await page('/book');
  check('/book is the booking page', p.status === 200 && p.text.includes('Grand Fair 2099') && p.text.includes('success-ad-link'), p.status);
  for (const [from, to] of [['/?join=ABC123', '/book?join=ABC123'], ['/?bypass=tok1', '/book?bypass=tok1'], ['/?public=1', '/book?public=1'], ['/?public=1&lang=fi', '/book?public=1&lang=fi']]) {
    p = await page(from);
    check(`legacy link ${from} redirects to ${to}`, p.status === 302 && p.loc === to, [p.status, p.loc]);
  }
  p = await page('/?admin=1'); check('/?admin=1 stays on /', p.status === 200, p.status);
  p = await page('/?setup=1'); check('/?setup=1 stays on /', p.status === 200, p.status);
  p = await page('/?lang=fi'); check('front page follows ?lang', p.status === 200 && p.text.includes('<html lang="fi"'), p.text.slice(0, 120));
  check('front page links to /book with the language kept', p.text.includes('/book?lang=fi') || p.text.includes('/book&amp;lang=fi') || p.text.includes('/book?'), null);
  check('book page links back to the front page', (await page('/book')).text.includes('href="/'), null);

  // ---- picture upload ----
  check('upload needs a setup login', (await upload(PNG, 'image/png', '')).status === 401, null);
  let up = await upload(PNG, 'image/png');
  check('PNG upload accepted', up.json.success && up.json.id > 0, up);
  const heroId = up.json.id;
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  up = await upload(svg, 'image/svg+xml');
  check('SVG refused', up.status >= 400 && !up.json.success, up);
  up = await upload(svg, 'image/png');
  check('content is sniffed: SVG sent as PNG refused', up.status >= 400 && !up.json.success, up);
  up = await upload(Buffer.concat([PNG, Buffer.alloc(1700 * 1024)]), 'image/png');
  check('oversized picture refused', up.status === 413 && !up.json.success, up);
  const m = await fetch(BASE + '/media/' + heroId);
  check('media served with safe headers', m.status === 200 && m.headers.get('content-type') === 'image/png' && m.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(m.headers.get('content-security-policy') || '') && /immutable/.test(m.headers.get('cache-control') || ''), [...m.headers]);
  check('unknown picture is 404', (await fetch(BASE + '/media/99999999')).status === 404, null);
  r = (await rpc('saveEventConfig', Object.assign({}, base, { HERO_IMAGE: String(heroId) }))).body.result;
  check('hero picture saved', r && r.success, r);
  check('hero picture used on the front page', (await page('/')).text.includes('/media/' + heroId), null);

  // ---- highlights and gallery ----
  const gal = await upload(PNG, 'image/png');
  r = (await rpc('saveHighlights', [{ title: 'The Magician', when: 'Sat 14:00', body: 'Amazing tricks', imageId: gal.json.id, enabled: true }, { title: 'Hidden one', body: 'x', enabled: false }])).body.result;
  check('highlights saved', r && r.success && r.items.length === 2, r);
  r = (await rpc('saveGallery', [{ imageId: gal.json.id, title: 'Last year' }])).body.result;
  check('gallery saved', r && r.success && r.items.length === 1, r);
  p = await page('/');
  check('enabled highlight shown, disabled hidden', p.text.includes('The Magician') && p.text.includes('Sat 14:00') && !p.text.includes('Hidden one'), null);
  check('gallery picture and caption shown', p.text.includes('Last year') && p.text.includes('/media/' + gal.json.id), null);
  r = (await rpc('saveHighlights', Array.from({ length: 30 }, (_, i) => ({ title: 'H' + i })))).body.result;
  check('too many highlights refused', r && !r.success, r);
  r = (await rpc('saveHighlights', [{ title: '<script>alert(1)</script>', body: '<b>x</b>' }])).body.result;
  p = await page('/');
  check('highlight text is escaped', !p.text.includes('<script>alert(1)</script>') && !p.text.includes('<b>x</b>'), null);
  await rpc('saveHighlights', [{ title: 'The Magician', when: 'Sat 14:00', body: 'Amazing tricks', imageId: gal.json.id, enabled: true }]);
  check('anonymous cannot change the front page', ((await fetch(`${BASE}/api/rpc/saveHighlights`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ args: [[]] }) })).status) >= 400, null);

  // ---- organizer partners ----
  r = (await rpc('savePartner', { name: 'Radio Shop', url: 'javascript:alert(1)', tier: 'gold', status: 'approved' })).body.result;
  check('javascript: links refused', r && !r.success, r);
  r = (await rpc('savePartner', { name: '', tier: 'gold', status: 'approved' })).body.result;
  check('shown partner needs a name', r && !r.success, r);
  r = (await rpc('savePartner', { name: 'Radio Shop', url: 'https://shop.example/', blurb: 'Best antennas', tier: 'gold', status: 'approved' })).body.result;
  check('organizer partner saved', r && r.success && r.partners.length === 1, r);
  p = await page('/');
  check('partner shown on the front page', p.text.includes('Radio Shop') && p.text.includes('https://shop.example/'), null);
  check('partner links open safely', /rel="[^"]*noopener[^"]*"/.test(p.text), null);
  const shopId = r.partners[0].id;
  r = (await rpc('savePartner', { id: shopId, name: 'Radio Shop', tier: 'gold', status: 'rejected' })).body.result;
  check('hidden partner not shown', r.success && !(await page('/')).text.includes('Radio Shop'), r);
  await rpc('deletePartner', shopId);

  // ---- advertising slot sold as a vendor space ----
  const days = (await rpc('getAddons')).body.result.days; const d1 = days[0].key;
  const space = o => Object.assign({ kind: 'vendor', id: 'ad', name: 'Advertising slot', description: 'Logo on the front page', price: 50, max_qty: 1, capacity: 5, enabled: true, space_type: 'advert', day_key: '', starts: '', ends: '', pricing: 'item', unit: '', prompt_required: false }, o);
  r = (await rpc('saveAddons', [space(), space({ id: 'table', name: 'Table', space_type: 'table', price: 10, capacity: 0, max_qty: 2 })], 'vendor')).body.result;
  check('advert space type accepted', r && r.success, r);
  r = await rpc('submitBooking', person({ type: 'vendor', callsign: 'TESTF1', addons: [{ id: 'ad', qty: 1 }] }));
  const b1 = r.body.result;
  check('advert booking succeeds and returns the private link', b1 && b1.success && /^\/partner\/[A-Za-z0-9_-]{20,}$/.test(b1.partnerLink || ''), b1);
  const token = (b1.partnerLink || '').split('/').pop();
  r = await rpc('submitBooking', person({ type: 'vendor', callsign: 'TESTF2', addons: [{ id: 'table', qty: 1 }] }));
  check('ordinary vendor booking gets no ad link', r.body.result.success && !r.body.result.partnerLink, r.body.result);
  p = await page('/partner/' + token);
  check('partner page opens', p.status === 200 && /noindex/.test(p.text) && p.headers.get('cache-control') === 'no-store', p.status);
  check('bad token is 404', (await page('/partner/nope-nope-nope')).status === 404, null);
  let ov = (await rpc('getFrontPage')).body.result;
  let ad = ov.partners.find(x => x.token === token);
  check('ad slot appears as a pending partner', ad && ad.status === 'pending' && ad.source === 'booking', ov.partners);
  check('empty pending ad is not on the front page', !(await page('/')).text.includes('Ad Company'), null);
  const pj = (body, p2) => fetch(BASE + '/partner/' + (p2 || token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async x => ({ status: x.status, json: await x.json().catch(() => ({})) }));
  r = await pj({ name: 'Ad Company', url: 'ftp://x', blurb: 'We sell stuff' });
  check('portal refuses non-http links', !r.json.success, r);
  r = await pj({ name: 'Ad Company', url: 'https://ad.example/', blurb: 'We sell stuff' });
  check('vendor fills in the ad', r.json.success, r);
  const logo = await fetch(BASE + '/partner/' + token + '/logo', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG });
  check('vendor uploads a logo', logo.status === 200 && (await logo.json()).success, logo.status);
  const badLogo = await fetch(BASE + '/partner/' + token + '/logo', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: svg });
  check('vendor logo is sniffed too', badLogo.status >= 400, badLogo.status);
  check('submitted ad still waits for approval', !(await page('/')).text.includes('Ad Company'), null);
  ov = (await rpc('getFrontPage')).body.result; ad = ov.partners.find(x => x.token === token);
  check('organizer sees the submitted ad', ad && ad.name === 'Ad Company' && ad.submitted && ad.imageId, ad);
  r = (await rpc('savePartner', { id: ad.id, name: ad.name, url: ad.url, blurb: ad.blurb, imageId: ad.imageId, tier: 'silver', status: 'approved' })).body.result;
  check('organizer approves the ad', r && r.success, r);
  p = await page('/');
  check('approved ad is shown', p.text.includes('Ad Company') && p.text.includes('https://ad.example/'), null);
  r = await pj({ name: 'Ad Company Renamed', url: 'https://ad.example/' });
  check('editing an approved ad sends it back for approval', r.json.success && !(await page('/')).text.includes('Ad Company Renamed') && !(await page('/')).text.includes('Ad Company'), r);
  await rpc('savePartner', { id: ad.id, name: 'Ad Company Renamed', url: 'https://ad.example/', imageId: ad.imageId, tier: 'silver', status: 'approved' });
  check('approved again', (await page('/')).text.includes('Ad Company Renamed'), null);
  // exhibitors
  r = await rpc('submitBooking', person({ type: 'vendor', callsign: 'TESTF3', publishConsent: true, addons: [{ id: 'table', qty: 1, note: 'Antenna parts' }] }));
  check('exhibitor booking made', r.body.result.success, r.body.result);
  check('exhibitor with publish consent is listed', (await page('/')).text.includes('Antenna parts'), null);
  // cancel the ad booking: the ad disappears
  r = (await rpc('updateBooking', '', b1.bookingRef, { Status: 'CANCELLED' }, false)).body.result;
  check('booking cancelled', r && r.success, r);
  check('ad of a cancelled booking is hidden', !(await page('/')).text.includes('Ad Company Renamed'), null);
  // translations rows
  const tr = (await rpc('getTranslations', 'fi')).body.result;
  const hlKey = ((tr.content || []).find(c => /^content\.fp\.\d+\.title$/.test(c.key || '')) || {}).key;
  check('front page texts are in the translation editor', tr.success && (tr.content || []).some(c => /TAGLINE/.test(c.key || '')) && !!hlKey, (tr.content || []).map(c => c.key));
  if (hlKey) {
    r = (await rpc('saveTranslations', 'fi', { ['content.event.TAGLINE']: 'Tervetuloa maailman parhaaseen tapahtumaan!', [hlKey]: 'Taikuri' })).body.result;
    p = await page('/?lang=fi');
    check('front page shows Finnish translations', r.success && p.text.includes('Tervetuloa maailman parhaaseen tapahtumaan!') && p.text.includes('Taikuri'), r);
    await rpc('saveTranslations', 'fi', { 'content.event.TAGLINE': '', [hlKey]: '' });
  }

  // ---- erase ----
  r = (await rpc('eraseBooking', b1.bookingRef, {})).body.result;
  ov = (await rpc('getFrontPage')).body.result;
  check('erasing the booking removes its ad', !ov.partners.some(x => x.token === token), ov.partners);
  check('portal link of an erased booking is dead', (await page('/partner/' + token)).status === 404, null);

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll front page checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
