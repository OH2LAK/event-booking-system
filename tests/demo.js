'use strict';
// The public demo must not let visitors publish their own words or pictures, and must still let them try the settings.
// Start the app on an empty database with DEMO_MODE=1, ADMIN_PASSWORD and SETUP_PASSWORD, then:
//   BASE_URL=http://localhost:3000 SETUP_PASSWORD=... node tests/demo.js
const BASE = process.env.BASE_URL || 'http://localhost:3000';
let failed = 0, cookie = '';
const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra || '').slice(0, 400))); if (!ok) failed++; };
async function rpc(method, ...args) {
  const r = await fetch(`${BASE}/api/rpc/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ args }) });
  const j = await r.json();
  return j.result !== undefined ? j.result : Object.assign({ status: r.status }, j);
}
const refused = r => r.success === false && /public demo/.test(r.error);
const BAD = 'Some rude words';

(async () => {
  const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'setup@demo.invalid', password: process.env.SETUP_PASSWORD, mode: 'setup' }) });
  cookie = String(login.headers.get('set-cookie') || '').split(';')[0];
  check('signed in with the public demo account', login.ok && !!cookie, login.status);

  // Saving what is already there must keep working
  const cfg = await rpc('getEventConfig');
  let r = await rpc('saveEventConfig', cfg.values);
  check('event details save unchanged', r.success, r);
  r = await rpc('saveStructure', (await rpc('getStructure')).structure);
  check('structure saves unchanged', r.success, r);
  r = await rpc('saveRoomCatalog', (await rpc('getRoomCatalog')).rooms);
  check('rooms save unchanged', r.success, r);
  r = await rpc('saveSchedule', (await rpc('getSchedule')).items);
  check('programme saves unchanged', r.success, r);
  const fp = await rpc('getFrontPage');
  r = await rpc('saveHighlights', fp.highlights);
  check('highlights save unchanged', r.success, r);
  r = await rpc('saveGallery', fp.gallery);
  check('gallery saves unchanged', r.success, r);
  r = await rpc('saveAdminSettings', null, (await rpc('getAdminSettings')).settings);
  check('settings save unchanged', r.success, r);
  r = await rpc('saveEventConfig', Object.assign({}, cfg.values, { CURRENCY: 'SEK', ACCENT_COLOR: '#123456' }));
  check('codes and colours can be changed', r.success, r);

  // Own words are refused everywhere
  check('event name refused', refused(await rpc('saveEventConfig', Object.assign({}, cfg.values, { EVENT_NAME: BAD }))));
  check('announcement refused', refused(await rpc('saveAdminSettings', null, { ANNOUNCEMENT: BAD })));
  check('highlight refused', refused(await rpc('saveHighlights', [{ title: BAD, body: '' }])));
  check('translation refused', refused(await rpc('saveTranslations', 'fi', { 'form.payment': BAD })));
  check('a link of one\'s own refused', refused(await rpc('saveEventConfig', Object.assign({}, cfg.values, { ORGANIZER_URL: 'https://spam.example/x' }))));
  check('text hidden in a key refused', refused(await rpc('saveTranslations', 'fi', { [BAD]: '' })));

  // Bookings work, but what was typed is not kept
  const day = (await rpc('getStructure')).structure.days[0].key;
  r = await rpc('submitBooking', { callsign: 'RUDEWORD', name: BAD, email: 'rude@words.example', type: 'dayvisitor', visitorDays: [day], dietary: BAD, privacyAck: true, extra: BAD });
  check('a booking is accepted', r.success, r);
  const data = JSON.stringify(await rpc('getAdminData'));
  check('nothing typed is stored', !/rude|RUDEWORD/i.test(data), data.match(/.{0,60}rude.{0,60}/i));
  check('the guest is shown with a made-up name', data.includes('Demo Guest'));
  r = await rpc('updateBooking', null, r.bookingRef, { name: BAD, notes: BAD }, false);
  check('editing a booking keeps nothing typed either', !/rude words/i.test(JSON.stringify(await rpc('getAdminData'))), r);

  // A space that asks what you sell must be bookable with any text; a placeholder is stored instead
  const space = (await rpc('getAvailability')).addons.find(a => a.kind === 'vendor' && a.promptRequired);
  r = await rpc('submitBooking', { name: BAD, email: 'rude@words.example', type: 'vendor', privacyAck: true, addons: [{ id: space.id, qty: 1, note: BAD }] });
  check('a sales space with a required text can be booked', r.success, r);
  const stored = JSON.stringify(await rpc('getAdminData'));
  check('the sales text is replaced, not kept', stored.includes('Demo text') && !/rude/i.test(stored), stored.match(/.{0,60}rude.{0,60}/i));
  r = await rpc('submitBooking', { name: BAD, email: 'rude@words.example', type: 'vendor', privacyAck: true, addons: [{ id: space.id, qty: 1, note: '' }] });
  check('the required text is still required', !r.success, r);

  // A room booked in the demo can be joined by the next visitor
  const room = { id: '4S' };
  const nights = (await rpc('getStructure')).structure.days.slice(0, -1);
  const guest = { name: BAD, email: 'rude@words.example', country: 'Finland', privacyAck: true, nights: nights.map(n => n.key) };
  const first = await rpc('submitBooking', Object.assign({ callsign: 'OH2AAA', type: 'room', roomId: room.id }, guest));
  check('a room is booked', first.success, first);
  r = await rpc('submitBooking', Object.assign({ callsign: 'OH2BBB', type: 'room', joinExisting: true, roomRef: first.bookingRef }, guest));
  check('the new room can be joined', r.success, r);

  const up = await fetch(BASE + '/api/media', { method: 'POST', headers: { cookie, 'Content-Type': 'image/png' }, body: Buffer.from('89504e470d0a1a0a', 'hex') });
  check('picture upload refused', up.status === 400 && /demo/.test((await up.json()).error), up.status);

  const fb = await (await fetch(BASE + '/feedback')).text();
  check('feedback page served with all four kinds', ['translation', 'feature', 'bug', 'other'].every(k => fb.includes(`id="f-${k}"`)), fb.slice(0, 200));

  console.log(failed ? failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
