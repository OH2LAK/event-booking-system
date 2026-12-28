'use strict';
// Which programme entries the front page shows in its small "coming up" box.
// Before the event: the entries the organizer highlighted. While it runs: what is on now and what follows.
// Times are wall-clock times at the venue, so "now" is taken in the event's time zone.

const MAX = 4;

// "YYYY-MM-DD HH:MM" now in the time zone (empty or unknown = the server's)
function wallNow(timeZone, date = new Date()) {
  const o = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  let f;
  try { f = new Intl.DateTimeFormat('en-CA', Object.assign(timeZone ? { timeZone } : {}, o)); }
  catch (e) { f = new Intl.DateTimeFormat('en-CA', o); }
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// Without an end time an entry counts as going on for one hour
function endOf(i) {
  if (i.ends) return `${i.day} ${i.ends}`;
  const h = parseInt(i.starts, 10) + 1;
  return `${i.day} ${String(h).padStart(2, '0')}${i.starts.slice(2)}`;
}

// items: visible entries in day/time order. mode: auto (only when something is highlighted) | yes | no.
// Returns null when there is nothing to show, otherwise { live, items: [{ ..., now }] }.
function pick(items, mode, now) {
  if (mode === 'no' || !items.length) return null;
  if (mode !== 'yes' && !items.some(i => i.featured)) return null;
  const left = items.filter(i => endOf(i) > now);
  if (!left.length) return null;
  const live = items.some(i => `${i.day} ${i.starts}` <= now);
  let list;
  if (live) {
    list = left.slice(0, MAX);
    const later = left.slice(MAX).find(i => i.featured);
    if (later && !list.some(i => i.featured)) list[MAX - 1] = later;
  } else {
    const chosen = left.filter(i => i.featured);
    list = chosen.length ? chosen.slice(0, MAX) : left.slice(0, 3);
  }
  return { live, items: list.map(i => Object.assign({}, i, { now: `${i.day} ${i.starts}` <= now })) };
}

module.exports = { pick, wallNow, MAX };
