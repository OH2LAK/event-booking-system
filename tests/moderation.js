'use strict';
// Language filter end to end. Run the server with MODERATION=1 and REPORT_URL=mailto:abuse@example.org on an empty
// database, then:  BASE=http://localhost:3000 node tests/moderation.js  (sign-in as in the other tests, see adminSession.js)
const assert = require('assert');
const { signIn } = require('./adminSession');
const BASE = process.env.BASE || process.env.BASE_URL || 'http://localhost:3000';
let cookie = '';
const rpc = async (method, ...args) => {
  const r = await fetch(`${BASE}/api/rpc/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie }, body: JSON.stringify({ args }) });
  return (await r.json()).result;
};
const book = (callsign, name) => rpc('submitBooking', { callsign, name, email: `${callsign.toLowerCase()}@example.org`, type: 'dayvisitor', visitorDays: days, privacyAck: true, publishConsent: true });

let days = [];
(async () => {
  cookie = await signIn(BASE, 'setup');
  assert.ok(cookie, 'setup login');

  days = [(await rpc('getAvailability')).config.STRUCTURE.days[0].key];
  const refused = await book('OH9AAA', 'Vittupää fuckhead');
  assert.strictEqual(refused.success, false, JSON.stringify(refused));
  const flagged = await book('OH9BBB', 'Dick Jones');
  assert.strictEqual(flagged.success, true, JSON.stringify(flagged));
  const fine = await book('OH9CCC', 'Anna Virtanen');
  assert.strictEqual(fine.success, true, JSON.stringify(fine));

  const listed = async () => (await rpc('getPublicGuestList')).map(g => g.callsign).sort();
  assert.deepStrictEqual(await listed(), ['OH9CCC']);
  const rows = (await rpc('getAdminData', '')).rows;
  assert.strictEqual(rows.find(r => r.Callsign === 'OH9BBB').Flagged, 'YES');
  assert.strictEqual((await rpc('updateBooking', '', flagged.bookingRef, { Flagged: 'NO' }, false)).success, true);
  assert.deepStrictEqual(await listed(), ['OH9BBB', 'OH9CCC']);

  const bad = await rpc('saveEventConfig', { EVENT_NAME: 'Kuole Putin Huilo' });
  assert.strictEqual(bad.success, false);
  assert.ok(/language/.test(bad.error), bad.error);

  const values = (await rpc('getEventConfig')).values;
  const saved = await rpc('saveEventConfig', Object.assign({}, values, { EVENT_NAME: 'Filter Test Camp', EVENT_SHORT: 'FTC', ORGANIZER: 'Test Club' }));
  assert.ok(saved.success, JSON.stringify(saved));
  for (const page of ['/', '/book']) assert.ok((await (await fetch(BASE + page)).text()).includes('mailto:abuse@example.org'), 'report link on ' + page);
  console.log('moderation (server): all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
