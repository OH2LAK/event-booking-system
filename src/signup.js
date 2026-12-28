'use strict';
// Sign-up for programme items after registering. Guests have no account: a personal, expiring link sent to the
// address on the booking is the proof of identity. Opening the link changes nothing; only the Confirm button does.
// Covered here: the guest asking for a link, the organizer inviting registered guests, and the change itself.
const crypto = require('crypto');
const { CONFIG } = require('./config');
const db = require('./db');
const i18n = require('./i18n');
const currency = require('./currency');
const addons = require('./addons');
const emails = require('./emails');
const demo = require('./demo');
const webhooks = require('./webhooks');

const LINK_DAYS = { request: 2, invite: 14 };
const REQUEST_COOLDOWN_MIN = 5;
const INVITE_COOLDOWN_MS = 10 * 60 * 1000;
const NOTE = 'Programme sign-up';

const hash = t => crypto.createHash('sha256').update(t).digest('hex');
const round = n => Math.round(n * 100) / 100;
const baseUrl = () => String(process.env.PUBLIC_URL || CONFIG.FRIENDLY_URL || '').replace(/\/+$/, '');

// Extras that a shown programme entry links to: these are what a guest can sign up for here.
function linkedAddons() {
  const ids = new Set((CONFIG.SCHEDULE_ITEMS || []).filter(i => i.enabled && i.addonId).map(i => i.addonId));
  return (CONFIG.ADDONS || []).filter(a => ids.has(a.id) && a.kind === 'extra' && addons.offered(a));
}
const entriesFor = (id, lang) => (CONFIG.SCHEDULE_ITEMS || []).filter(i => i.enabled && i.addonId === id)
  .map(i => ({ day: i.day, starts: i.starts, ends: i.ends, location: i18n.content(lang, `sch.${i.id}.location`, i.location) }));
const nameOf = (a, lang) => i18n.content(lang, `addon.${a.id}.name`, a.name);

async function createLink(booking, kind) {
  const token = crypto.randomBytes(24).toString('base64url');
  const expires = new Date(Date.now() + LINK_DAYS[kind] * 86400000);
  await db.query('DELETE FROM signup_links WHERE expires_at < now()');
  await db.query('INSERT INTO signup_links (token_hash, booking_id, kind, expires_at) VALUES ($1,$2,$3,$4)', [hash(token), booking.id, kind, expires]);
  return { url: `${baseUrl()}/signup/${token}`, path: `/signup/${token}`, until: expires.toISOString().slice(0, 10) };
}

async function send(booking, lang, subject, body) {
  try { await emails.sendMail(booking.email, subject, body, { name: CONFIG.EMAIL_SENDER_NAME, replyTo: CONFIG.REPLY_TO_EMAIL, lang }); return true; }
  catch (e) { await db.logEvent('WARN', 'email_failed', booking.callsign, e.message); return false; }
}

// ---- the guest asks for a link ----
// The answer is the same whether or not the address is known, so nobody can find out who is coming.
// (The demo sends no email, so there the links are returned instead; its data is fictional.)
async function requestLinks(email) {
  email = String(email || '').trim().slice(0, 200);
  const answer = { success: true };
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return answer;
  const rows = (await db.query(`SELECT id, callsign, name, email, language FROM bookings
    WHERE lower(email) = lower($1) AND status <> 'CANCELLED' ORDER BY id LIMIT 10`, [email])).rows;
  const work = (async () => {
    const links = [];
    for (const b of rows) {
      const recent = await db.query(`SELECT 1 FROM signup_links WHERE booking_id = $1 AND kind = 'request' AND created_at > now() - $2 * interval '1 minute'`, [b.id, REQUEST_COOLDOWN_MIN]);
      if (recent.rows.length && !demo.enabled) continue;
      const link = await createLink(b, 'request');
      const lang = i18n.pickCode(b.language);
      const event = i18n.ev(lang, 'EVENT_NAME');
      await send(b, lang, i18n.t(lang, 'sup.mailLinkSubject', { event }), i18n.t(lang, 'sup.mailLink', { name: b.name, link: link.url, date: link.until }));
      links.push({ callsign: b.callsign, path: link.path });
    }
    return links;
  })();
  if (demo.enabled) return Object.assign(answer, { demoLinks: await work });
  work.catch(e => console.error('sign-up link failed', e.message)); // not awaited: the timing must not tell either
  return answer;
}

// ---- the organizer invites everyone who is registered and has not signed up yet ----
const invited = new Map();
async function invite(addonId, dryRun) {
  const a = linkedAddons().find(x => x.id === String(addonId || ''));
  if (!a) return { success: false, error: 'Link the extra to a shown programme entry and save the programme first' };
  const rows = (await db.query(`SELECT b.id, b.callsign, b.name, b.email, b.language FROM bookings b
    WHERE b.status <> 'CANCELLED' AND b.email <> '' AND NOT EXISTS (SELECT 1 FROM booking_addons ba WHERE ba.booking_id = b.id AND ba.addon_id = $1)
    ORDER BY b.id`, [a.id])).rows;
  const used = (await addons.usedMap(db))[a.id] || 0;
  const left = a.capacity > 0 ? Math.max(0, a.capacity - used) : null;
  if (dryRun) return { success: true, count: rows.length, left };
  if (addons.isClosed(a)) return { success: false, error: 'The last day for signing up has passed' };
  if (left === 0) return { success: false, error: 'It is fully booked' };
  if (demo.enabled || !process.env.SMTP_HOST) return { success: false, error: 'Email is switched off, so invitations cannot be sent' };
  if (Date.now() - (invited.get(a.id) || 0) < INVITE_COOLDOWN_MS) return { success: false, error: 'Invitations for this were just sent. Wait 10 minutes.' };
  invited.set(a.id, Date.now());
  (async () => {
    let ok = 0;
    for (const b of rows) {
      const link = await createLink(b, 'invite');
      const lang = i18n.pickCode(b.language);
      const event = i18n.ev(lang, 'EVENT_NAME'), item = nameOf(a, lang);
      if (await send(b, lang, `${event}: ${item}`, i18n.t(lang, 'sup.mailInvite', { name: b.name, event, item, link: link.url, date: link.until }))) ok++;
    }
    await db.logEvent('OK', 'signup_invite', '', `addon=${a.id} sent=${ok}/${rows.length}`);
  })().catch(e => console.error('invitations failed', e.message));
  return { success: true, count: rows.length };
}

// ---- the personal page ----
async function bookingFor(client, token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(token)) return null;
  const r = await client.query(`SELECT b.* FROM signup_links l JOIN bookings b ON b.id = l.booking_id
    WHERE l.token_hash = $1 AND l.expires_at > now() AND b.status <> 'CANCELLED'`, [hash(token)]);
  return r.rows[0] || null;
}

async function view(token, lang) {
  const b = await bookingFor(db, token);
  if (!b) return null;
  const mine = await addons.forBooking(db, b.id);
  const used = await addons.usedMap(db);
  const options = linkedAddons().map(a => {
    const own = mine.find(x => x.id === a.id);
    const qty = own ? own.qty : 0;
    const left = a.capacity > 0 ? Math.max(0, a.capacity - (used[a.id] || 0)) : null;
    return { id: a.id, name: nameOf(a, lang), description: i18n.content(lang, `addon.${a.id}.desc`, a.description),
      price: own ? own.unit_price : addons.unitPrice(a), qty, left, closed: addons.isClosed(a),
      max: left === null ? Math.max(a.max_qty, qty) : Math.max(qty, Math.min(a.max_qty, qty + left)), entries: entriesFor(a.id, lang) };
  });
  return { callsign: b.callsign, name: b.name, total: Number(b.total_price), options };
}

// wanted: { addonId: quantity }. Only linked programme extras can be changed here.
async function change(token, wanted, lang) {
  wanted = wanted && typeof wanted === 'object' ? wanted : {};
  const fail = (key, vars) => ({ success: false, error: i18n.t(lang, key, vars) });
  const result = await db.withBookingLock(async client => {
    const b = await bookingFor(client, token);
    if (!b) return fail('sup.invalid');
    const old = await addons.forBooking(client, b.id);
    const items = old.map(x => Object.assign({}, x));
    const used = await addons.usedMap(client);
    const defLang = i18n.defaultLang();
    let lines = String(b.price_breakdown || '').split(' | ').filter(Boolean);
    let total = Number(b.total_price), changed = false;
    const priceLine = (a, it) => i18n.t(defLang, 'price.addon', { name: i18n.content(defLang, `addon.${a.id}.name`, a.name), qty: it.qty, n: round(it.unit_price * it.qty) });
    for (const a of linkedAddons()) {
      if (!Object.prototype.hasOwnProperty.call(wanted, a.id)) continue;
      const i = items.findIndex(x => x.id === a.id);
      const cur = i >= 0 ? items[i].qty : 0;
      const qty = parseInt(wanted[a.id], 10);
      if (qty === cur) continue;
      const vars = { name: nameOf(a, lang), max: a.max_qty };
      if (!(qty >= 0 && qty <= Math.max(a.max_qty, cur))) return fail('err.addonQty', vars);
      if (addons.isClosed(a)) return fail('err.addonClosed', vars);
      if (qty > cur && a.capacity > 0 && (used[a.id] || 0) - cur + qty > a.capacity) return fail('err.addonFull', vars);
      const unit = i >= 0 ? items[i].unit_price : addons.unitPrice(a);
      total = round(total + (qty - cur) * unit);
      if (i >= 0) lines = lines.filter(l => l !== priceLine(a, items[i]));
      const next = { id: a.id, name: a.name, qty, unit_price: unit, note: '' };
      if (qty === 0) items.splice(i, 1);
      else { if (i >= 0) items[i] = next; else items.push(next); lines.push(priceLine(a, next)); }
      changed = true;
    }
    if (!changed) return { success: true, unchanged: true };

    // Money already received: a booking marked PAID covers its total; an earlier sign-up may have reopened it (paid_total).
    let status = b.payment_status, covered = status === 'PAID' ? Number(b.total_price) : Number(b.paid_total || 0);
    let comment = String(b.org_comment || '').split('\n').filter(l => !l.startsWith(NOTE)).join('\n');
    if (status === 'WAIVED') covered = 0;
    if (covered > 0) {
      if (total < covered) return fail('sup.paidLocked');
      status = total > covered ? 'UNPAID' : 'PAID';
      if (status === 'UNPAID') comment = [comment, `${NOTE} ${new Date().toISOString().slice(0, 10)}: ${currency.fmt(covered)} paid earlier, ${currency.fmt(round(total - covered))} still to pay.`].filter(Boolean).join('\n');
    }
    await addons.replaceForBooking(client, b.id, items);
    await client.query(`UPDATE bookings SET total_price=$2, price_breakdown=$3, payment_status=$4, paid_total=$5, org_comment=$6,
      paid_at = CASE WHEN $4 = 'PAID' THEN COALESCE(paid_at, now()) ELSE NULL END WHERE id=$1`,
    [b.id, total, lines.join(' | '), status, covered > 0 ? covered : null, comment]);
    return { success: true, booking: b, items, total, due: covered > 0 ? round(total - covered) : 0 };
  });
  if (!result.success || result.unchanged) return result;

  const { booking: b, items, total, due } = result;
  const mailLang = i18n.pickCode(b.language);
  const event = i18n.ev(mailLang, 'EVENT_NAME');
  const linked = linkedAddons();
  const list = items.filter(x => linked.some(a => a.id === x.id)).map(x => `- ${nameOf(linked.find(a => a.id === x.id), mailLang)} × ${x.qty}`).join('\n') || '-';
  const money = [i18n.t(mailLang, 'sup.total', { amount: currency.fmt(total) })];
  if (due > 0) money.push(i18n.t(mailLang, 'sup.due', { amount: currency.fmt(due) }), i18n.ev(mailLang, 'PAYMENT_INFO') || '');
  await send(b, mailLang, i18n.t(mailLang, 'sup.mailDoneSubject', { event }), i18n.t(mailLang, 'sup.mailDone', { name: b.name, list, total: money.filter(Boolean).join('\n') }));
  await db.logEvent('OK', 'programme_signup', b.callsign, `ref=${b.booking_ref} total=${currency.fmt(total)}`);
  await webhooks.emit('booking.updated', b.booking_ref, { changed: ['extras'] });
  return { success: true, total, due };
}

module.exports = { requestLinks, invite, view, change, linkedAddons };
