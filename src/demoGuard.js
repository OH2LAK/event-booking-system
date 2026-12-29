'use strict';
// Public demo only: visitors cannot publish their own words or pictures. The demo's passwords are public, so anything
// typed into it could be read by the next visitor.
//  - setup and settings: a text is accepted only when it is already part of the demo (or is a number, date, colour, code)
//  - bookings: a made-up name is stored in place of what was typed, and a placeholder for what a vendor sells (the form may
//    require it); other free text is dropped
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { CONFIG } = require('./config');
const eventConfig = require('./eventConfig');

const REFUSED = 'The public demo does not accept your own texts or pictures. Switch options on and off, change numbers and dates, or reorder. Your own installation has no such limit.';
const READ = /^(get|list|export)/;
const BOOKING = new Set(['submitBooking', 'updateBooking', 'changeAccommodation', 'changeRole', 'eraseBooking']);

const PATTERNS = [
  /^$/,
  /^-?\d{1,12}([.,]\d{1,6})?$/,                                              // numbers
  /^\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/,     // dates
  /^\d\d?[:.]\d\d$/,                                                          // times
  /^#[0-9a-fA-F]{3,8}$/,                                                      // colours
  /^[A-Z]{2,3}([,; ]+[A-Z]{2,3})*$/,                                          // country and currency codes
  /^[a-z]{2,3}(,\s*[a-z]{2,3})*$/,                                            // language codes
  /^[a-z]{1,2}\d{1,4}$/,                                                      // ids such as d1
];
const WORDS = ['true', 'false', 'yes', 'no', 'YES', 'NO', 'on', 'off', 'room', 'camper', 'tent', 'singlebed', 'dayvisitor', 'vendor',
  'CONFIRMED', 'CANCELLED', 'CHECKED_IN', 'NEEDS_ATTENTION', 'UNPAID', 'PAID', 'WAIVED'];

const clean = s => String(s).replace(/\r\n/g, '\n').trim();
let known = null;

function collect(v, into) {
  if (typeof v === 'string') into.add(clean(v));
  else if (Array.isArray(v)) v.forEach(x => collect(x, into));
  else if (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v)) Object.entries(v).forEach(([k, x]) => { into.add(k); collect(x, into); });
}
// Everything the demo already contains: built-in texts, configuration and the seeded database. Nothing a visitor typed
// can be in there, because this guard is what lets text in.
async function load() {
  const set = new Set(WORDS);
  const dir = path.join(__dirname, 'locales');
  fs.readdirSync(dir).filter(f => f.endsWith('.json')).forEach(f => collect(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), set));
  [CONFIG, eventConfig.FIELDS, eventConfig.PROFILES, eventConfig.COUNTRIES, eventConfig.QUICK_CURRENCIES, eventConfig.current()].forEach(v => collect(v, set));
  const tables = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'event_log'")).rows;
  for (const t of tables) collect((await db.query('SELECT * FROM "' + t.tablename + '"')).rows, set);
  collect(await require('./service').getAdminSettings(), set); // built-in default texts
  return set;
}
const forget = () => { known = null; };

const one = s => known.has(s) || PATTERNS.some(p => p.test(s));
// (a list shown as one line per entry is fine when every line is)
const fine = s => one(clean(s)) || clean(s).split('\n').every(line => one(line.trim()));
// Object keys are field and setting names (no spaces, no free text)
const keyOk = k => known.has(k) || /^([a-z][A-Za-z0-9]{0,30}|[A-Z][A-Z0-9_]{0,40}|\d+)$/.test(k);

function allFine(v) {
  if (typeof v === 'string') return fine(v);
  if (Array.isArray(v)) return v.every(allFine);
  if (v && typeof v === 'object') return Object.entries(v).every(([k, x]) => keyOk(k) && allFine(x));
  return true;
}

// A call sign with at most three letters after the digit, or one the demo already has
const CALLSIGN = /^[A-Z]{1,2}\d[A-Z]{1,3}$/i;
// A booking reference made from such a call sign: a visitor joins a room that was booked after the texts were collected
const BOOKING_REF = /^([A-Z]{1,2}\d[A-Z]{1,3}|N0CALL)-\d{1,6}$/;
function replacement(key, value) {
  if (/call.?sign/i.test(key)) return CALLSIGN.test(value.trim()) ? value.trim().toUpperCase() : 'N0CALL';
  if (/name/i.test(key)) return 'Demo Guest';
  if (/e?mail/i.test(key)) return 'guest@demo.invalid';
  if (key === 'note') return value.trim().length >= 2 ? 'Demo text' : ''; // a sales space may require this text
  return '';
}
function scrub(v, key) {
  if (key === 'roomRef' && typeof v === 'string' && BOOKING_REF.test(v)) return v;
  if (typeof v === 'string') return /call.?sign|name|mail/i.test(key) && !known.has(clean(v)) ? replacement(key, v) : (fine(v) ? v : replacement(key, v));
  if (Array.isArray(v)) return v.map(x => scrub(x, key));
  if (v && typeof v === 'object') {
    const out = {};
    Object.entries(v).forEach(([k, x]) => { if (keyOk(k)) out[k] = scrub(x, k); });
    return out;
  }
  return v;
}

// Returns { args } to run the call with, or { error } to refuse it.
async function check(method, args) {
  if (READ.test(method)) return { args };
  if (!known) known = await load();
  if (BOOKING.has(method)) return { args: args.map(a => scrub(a, '')) };
  return allFine(args) ? { args } : { error: REFUSED };
}

module.exports = { check, forget, REFUSED };
