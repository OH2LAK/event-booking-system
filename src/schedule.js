'use strict';
// The event programme: what happens, when and where. Entries live in table schedule_items. An entry that needs a
// sign-up points at an extra (table addons): places and price come from the extra, so nothing is entered twice.
const { CONFIG } = require('./config');
const db = require('./db');
const i18n = require('./i18n');
const addons = require('./addons');

const MAX_ITEMS = 200;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const strip = s => String(s == null ? '' : s).replace(/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const line = (s, n) => strip(s).replace(/\s+/g, ' ').trim().slice(0, n);
const text = (s, n) => strip(s).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

const toItem = r => ({ id: r.id, day: r.day, starts: r.starts, ends: r.ends, title: r.title, location: r.location, speaker: r.speaker, body: r.body,
  addonId: r.addon_id, seats: r.seats, enabled: !!r.enabled, featured: !!r.featured });

async function load() {
  const r = await db.query('SELECT * FROM schedule_items ORDER BY day, starts, ends, location, id');
  CONFIG.SCHEDULE_ITEMS = r.rows.map(toItem); // also read by the translation editor
}
const items = () => CONFIG.SCHEDULE_ITEMS || [];
const visible = () => items().filter(i => i.enabled);
const hasProgramme = () => visible().length > 0;

function validate(list) {
  if (!Array.isArray(list)) return { error: 'Invalid list' };
  if (list.length > MAX_ITEMS) return { error: `At most ${MAX_ITEMS} programme entries` };
  const out = [];
  for (const x of list) {
    const title = line(x && x.title, 120);
    if (!title) return { error: 'Every programme entry needs a title' };
    const day = String((x && x.day) || '').trim(), starts = String((x && x.starts) || '').trim(), ends = String((x && x.ends) || '').trim();
    if (!DATE.test(day) || isNaN(Date.parse(day + 'T00:00:00Z'))) return { error: `${title}: choose a date` };
    if (!TIME.test(starts)) return { error: `${title}: start time must look like 14:00` };
    if (ends && !TIME.test(ends)) return { error: `${title}: end time must look like 15:00` };
    if (ends && ends <= starts) return { error: `${title}: the end must be after the start (split an entry that runs past midnight)` };
    const addonId = String((x && x.addonId) || '').trim().toLowerCase();
    if (addonId && !(CONFIG.ADDONS || []).some(a => a.id === addonId)) return { error: `${title}: the linked extra does not exist` };
    const seats = parseInt((x && x.seats) || 0, 10) || 0;
    if (seats < 0 || seats > 99999) return { error: `${title}: room size must be 0-99999` };
    out.push({ id: parseInt(x && x.id, 10) || 0, day, starts, ends, title, location: line(x && x.location, 80), speaker: line(x && x.speaker, 120),
      body: text(x && x.body, 600), addonId, seats: addonId ? 0 : seats, enabled: !(x && (x.enabled === false || x.enabled === 'false')),
      featured: !!(x && (x.featured === true || x.featured === 'true')) });
  }
  return { rows: out };
}

const COLUMNS = 'day, starts, ends, title, location, speaker, body, addon_id, seats, enabled, featured';
const values = r => [r.day, r.starts, r.ends, r.title, r.location, r.speaker, r.body, r.addonId, r.seats, r.enabled, r.featured];
const insert = (client, r) => client.query(`INSERT INTO schedule_items (${COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, values(r));
const update = (client, r) => client.query(`UPDATE schedule_items SET (${COLUMNS}) = ($2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) WHERE id=$1`, [r.id].concat(values(r)));

// Reloads and tells webhooks which entries were added, changed or removed (nothing is sent when nothing changed)
async function reload(before) {
  await load();
  const old = new Map(before.map(i => [i.id, JSON.stringify(i)])), now = new Set(items().map(i => i.id));
  const changes = {
    created: items().filter(i => !old.has(i.id)).map(i => i.id),
    updated: items().filter(i => old.has(i.id) && old.get(i.id) !== JSON.stringify(i)).map(i => i.id),
    deleted: before.filter(i => !now.has(i.id)).map(i => i.id),
  };
  if (changes.created.length || changes.updated.length || changes.deleted.length) await require('./webhooks').emit('programme.updated', '', changes);
}

// One entry: id 0 adds, otherwise only the fields in patch are changed
async function put(id, patch) {
  const before = items();
  const out = await db.withBookingLock(async client => {
    let old = {};
    if (id) {
      const q = await client.query('SELECT * FROM schedule_items WHERE id = $1', [id]);
      if (!q.rows.length) return { notFound: true };
      old = toItem(q.rows[0]);
    } else if ((await client.query('SELECT count(*)::int AS n FROM schedule_items')).rows[0].n >= MAX_ITEMS) return { error: `At most ${MAX_ITEMS} programme entries` };
    const { rows, error } = validate([Object.assign({}, old, patch, { id })]);
    if (error) return { error };
    if (id) { await update(client, rows[0]); return { id }; }
    return { id: (await insert(client, rows[0])).rows[0].id };
  });
  if (!out.id) return out;
  await reload(before);
  return { item: items().find(i => i.id === out.id) };
}

async function remove(id) {
  const before = items();
  const r = await db.withBookingLock(client => client.query('DELETE FROM schedule_items WHERE id = $1', [id]));
  if (!r.rowCount) return false;
  await reload(before);
  return true;
}

async function save(list) {
  const { rows, error } = validate(list);
  if (error) return { success: false, error };
  const before = items();
  await db.withBookingLock(async client => {
    await client.query('DELETE FROM schedule_items WHERE NOT (id = ANY($1::int[]))', [rows.map(r => r.id).filter(Boolean)]);
    for (const r of rows) {
      if (r.id && (await update(client, r)).rowCount) continue;
      await insert(client, r);
    }
  });
  await reload(before);
  return { success: true, items: items() };
}

const overview = () => ({ success: true, items: items(), maxItems: MAX_ITEMS,
  extras: (CONFIG.ADDONS || []).map(a => ({ id: a.id, name: a.name, capacity: a.capacity, location: a.location, enabled: a.enabled })) });

// The visible entries in the guest's language, with the places left for those linked to an extra.
async function publicItems(lang) {
  const used = await addons.usedMap(db);
  const c = (id, f, v) => i18n.content(lang, `sch.${id}.${f}`, v);
  return visible().map(i => {
    const a = i.addonId ? (CONFIG.ADDONS || []).find(x => x.id === i.addonId) : null;
    const offered = !!(a && addons.offered(a));
    const left = offered && a.capacity > 0 ? Math.max(0, a.capacity - (used[a.id] || 0)) : null;
    return Object.assign({}, i, {
      title: c(i.id, 'title', i.title), location: c(i.id, 'location', i.location), body: c(i.id, 'body', i.body),
      signUp: offered, left, canBook: offered && a.kind === 'extra' && !addons.isClosed(a) && left !== 0,
    });
  });
}

// ---- iCalendar (RFC 5545). Times are "floating": they mean local time at the venue. ----
const icsText = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(s) {
  const out = []; let cur = '', len = 0;
  for (const ch of s) {
    const n = Buffer.byteLength(ch);
    if (len + n > 74) { out.push(cur); cur = ' '; len = 1; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n');
}
function ics(list, { host, name }) {
  const local = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//event-booking-system//programme//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsText(name),
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const i of list) {
    lines.push('BEGIN:VEVENT', `UID:programme-${i.id}@${host}`, 'DTSTAMP:' + stamp, 'DTSTART:' + local(i.day, i.starts));
    if (i.ends) lines.push('DTEND:' + local(i.day, i.ends));
    lines.push('SUMMARY:' + icsText(i.title));
    if (i.location) lines.push('LOCATION:' + icsText(i.location));
    const desc = [i.speaker, i.body].filter(Boolean).join('\n\n');
    if (desc) lines.push('DESCRIPTION:' + icsText(desc));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

module.exports = { load, save, put, remove, items, validate, overview, publicItems, hasProgramme, ics };
