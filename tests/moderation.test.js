'use strict';
// Language filter: what is refused, what is only flagged, and that the shipped texts pass.  node tests/moderation.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = require('../src/moderation');

const expect = (verdict, ...texts) => texts.forEach(t => assert.strictEqual(m.check(t), verdict, `${t}: expected ${verdict}, got ${m.check(t)}`));
expect('block', 'fuckhead', 'f u c k', 'Vittupää', 'VITTU123', 'v1ttu', 'Kuole Putin Huilo');
expect('flag', 'Dick Jones', 'Matti Kulli', 'Perkele');
expect(null, 'sovittu', 'Levitunturi', 'Scunthorpe', 'Erik Finskas', 'OH2LAK', 'Cockburn', 'Anna Virtanen', 'Jan de Vries', 'Lars Hora', 'Nordic VHF Meeting', '');
assert.strictEqual(m.checkAll(['OH2ABC', 'Dick Jones']), 'flag');
assert.strictEqual(m.blockedIn({ a: ['fine', { b: 'Vittu' }] }), true);
assert.strictEqual(m.blockedIn({ a: ['fine', 12, null] }), false);

const dir = path.join(__dirname, '..', 'src', 'locales');
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  for (const [k, v] of Object.entries(require(path.join(dir, f)))) assert.notStrictEqual(m.check(v), 'block', `${f} ${k}`);
}
console.log('moderation: all checks passed');
