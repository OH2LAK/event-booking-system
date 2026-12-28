'use strict';
// Content of the event front page: highlight cards, gallery pictures, partners and advertising slots, and the uploaded pictures behind them.
// The hero texts and picture are event settings (src/eventConfig.js, group "Front page"). Pictures live in table site_images.
const crypto = require('crypto');
const { CONFIG } = require('./config');
const db = require('./db');
const i18n = require('./i18n');
const modules = require('./modules');

const MAX_IMAGE = 1500 * 1024;     // bytes; the browser shrinks pictures before upload, this is the hard server limit
const MAX_LOGO_UPLOADS = 10;       // per advertising slot (stops a vendor filling the database)
const MAX_ITEMS = 24;
const MAX_PARTNERS = 80;
const TIERS = ['gold', 'silver', 'standard'];
const STATUSES = ['pending', 'approved', 'rejected'];

const strip = s => String(s == null ? '' : s).replace(/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const line = (s, n) => strip(s).replace(/\s+/g, ' ').trim().slice(0, n);
const text = (s, n) => strip(s).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const urlOf = s => { const v = line(s, 300); return /^https?:\/\/[^\s"'`]+$/i.test(v) ? v : ''; };

let cache = { highlights: [], gallery: [] };

const toItem = r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, when: r.when_text, imageId: r.image_id || 0, enabled: !!r.enabled });
async function load() {
  const r = await db.query('SELECT * FROM frontpage_items ORDER BY sort, id');
  cache = { highlights: r.rows.filter(x => x.kind === 'highlight').map(toItem), gallery: r.rows.filter(x => x.kind === 'gallery').map(toItem) };
  CONFIG.FP_ITEMS = cache.highlights.concat(cache.gallery); // for the translation editor
}

// ---- pictures ----
// Only real PNG, JPEG and WebP data is accepted (checked by content, never by the name or header the client sends). No SVG.
function sniff(b) {
  if (!Buffer.isBuffer(b) || b.length < 16) return '';
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return '';
}
async function storeImage(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return { error: 'No picture received' };
  if (buf.length > MAX_IMAGE) return { error: 'The picture is too large (maximum ' + Math.round(MAX_IMAGE / 1024) + ' KB)' };
  const mime = sniff(buf);
  if (!mime) return { error: 'Only PNG, JPEG and WebP pictures are accepted' };
  const r = await db.query('INSERT INTO site_images (mime, data, bytes) VALUES ($1,$2,$3) RETURNING id', [mime, buf, buf.length]);
  return { id: r.rows[0].id, mime, bytes: buf.length };
}
async function getImage(id) {
  id = parseInt(id, 10);
  if (!(id > 0)) return null;
  const r = await db.query("SELECT mime, data FROM site_images WHERE id = $1 AND mime LIKE 'image/%'", [id]);
  return r.rows[0] || null;
}
// Pictures that nothing refers to any more (replaced, removed, or their booking was erased)
async function gc() {
  // A picture that was just uploaded is not in use yet: give the organizer an hour to save it before it is swept away
  await db.query(`DELETE FROM site_images WHERE created_at < now() - interval '1 hour' AND id NOT IN (
    SELECT image_id FROM frontpage_items WHERE image_id IS NOT NULL
    UNION SELECT image_id FROM partners WHERE image_id IS NOT NULL
    UNION SELECT NULLIF(config->>'HERO_IMAGE','')::int FROM event_config WHERE NULLIF(config->>'HERO_IMAGE','') IS NOT NULL UNION SELECT NULLIF(config->>'SAFETY_FILE','')::int FROM event_config WHERE NULLIF(config->>'SAFETY_FILE','') IS NOT NULL)`);
}
const imageExists = async id => id > 0 && (await db.query("SELECT 1 FROM site_images WHERE id = $1 AND mime LIKE 'image/%'", [id])).rows.length > 0;

// ---- the safety plan document (PDF only, checked by content) ----
const MAX_PDF = 5 * 1024 * 1024;
async function storePdf(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return { error: 'No file received' };
  if (buf.length > MAX_PDF) return { error: 'The file is too large (maximum 5 MB)' };
  if (buf.slice(0, 5).toString('latin1') !== '%PDF-') return { error: 'Only PDF files are accepted' };
  const r = await db.query("INSERT INTO site_images (mime, data, bytes) VALUES ('application/pdf',$1,$2) RETURNING id", [buf, buf.length]);
  return { id: r.rows[0].id };
}
async function getPdf(id) {
  id = parseInt(id, 10);
  if (!(id > 0)) return null;
  const r = await db.query("SELECT data FROM site_images WHERE id = $1 AND mime = 'application/pdf'", [id]);
  return r.rows[0] ? r.rows[0].data : null;
}

// ---- highlights and gallery (organizer) ----
async function saveItems(kind, list) {
  if (kind !== 'highlight' && kind !== 'gallery') return { success: false, error: 'Invalid kind' };
  if (!Array.isArray(list)) list = [];
  if (list.length > MAX_ITEMS) return { success: false, error: 'At most ' + MAX_ITEMS + ' entries' };
  const rows = [];
  for (const x of list) {
    const imageId = parseInt(x && x.imageId, 10) || 0;
    if (imageId && !(await imageExists(imageId))) return { success: false, error: 'A picture is missing: upload it again' };
    const title = line(x && x.title, 120), body = text(x && x.body, 600), when = line(x && x.when, 60);
    if (kind === 'highlight' && !title) return { success: false, error: 'Every highlight needs a title' };
    if (kind === 'gallery' && !imageId) continue;
    rows.push({ id: parseInt(x && x.id, 10) || 0, title, body: kind === 'highlight' ? body : '', when: kind === 'highlight' ? when : '', imageId, enabled: !(x && (x.enabled === false || x.enabled === 'false')) });
  }
  await db.withBookingLock(async client => {
    const keep = rows.map(r => r.id).filter(Boolean);
    await client.query('DELETE FROM frontpage_items WHERE kind = $1 AND NOT (id = ANY($2::int[]))', [kind, keep]);
    let i = 0;
    for (const r of rows) {
      i++;
      if (r.id) {
        const u = await client.query('UPDATE frontpage_items SET sort=$2, title=$3, body=$4, when_text=$5, image_id=$6, enabled=$7 WHERE id=$1 AND kind=$8',
          [r.id, i, r.title, r.body, r.when, r.imageId || null, r.enabled, kind]);
        if (u.rowCount) continue;
      }
      await client.query('INSERT INTO frontpage_items (kind, sort, title, body, when_text, image_id, enabled) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [kind, i, r.title, r.body, r.when, r.imageId || null, r.enabled]);
    }
  });
  await load(); await gc();
  return { success: true, items: kind === 'highlight' ? cache.highlights : cache.gallery };
}

// ---- partners ----
const toPartner = r => ({
  id: r.id, tier: r.tier, name: r.name, url: r.url, blurb: r.blurb, imageId: r.image_id || 0, status: r.status, source: r.source,
  submitted: !!r.submitted, token: r.source === 'booking' ? r.token : '', bookingRef: r.booking_ref || '',
});
async function listPartners() {
  const r = await db.query(`SELECT p.*, b.booking_ref FROM partners p LEFT JOIN bookings b ON b.id = p.booking_id ORDER BY p.sort, p.id`);
  return r.rows.map(toPartner);
}
async function savePartner(p) {
  p = p || {};
  const tier = TIERS.includes(p.tier) ? p.tier : 'standard';
  const status = STATUSES.includes(p.status) ? p.status : 'approved';
  const name = line(p.name, 100), url = urlOf(p.url), blurb = text(p.blurb, 300);
  const imageId = parseInt(p.imageId, 10) || 0;
  if (p.url && !url) return { success: false, error: 'The link must start with http:// or https://' };
  if (status === 'approved' && !name) return { success: false, error: 'A partner needs a name before it can be shown' };
  if (imageId && !(await imageExists(imageId))) return { success: false, error: 'The logo is missing: upload it again' };
  const id = parseInt(p.id, 10) || 0;
  if (id) {
    const u = await db.query('UPDATE partners SET tier=$2, name=$3, url=$4, blurb=$5, image_id=$6, status=$7 WHERE id=$1', [id, tier, name, url, blurb, imageId || null, status]);
    if (!u.rowCount) return { success: false, error: 'Partner not found' };
  } else {
    if ((await db.query('SELECT count(*)::int AS n FROM partners')).rows[0].n >= MAX_PARTNERS) return { success: false, error: 'At most ' + MAX_PARTNERS + ' partners' };
    await db.query(`INSERT INTO partners (sort, tier, name, url, blurb, image_id, status, source, submitted)
      VALUES ((SELECT COALESCE(MAX(sort),0)+1 FROM partners), $1,$2,$3,$4,$5,$6,'organizer',true)`, [tier, name, url, blurb, imageId || null, status]);
  }
  await gc();
  return { success: true, partners: await listPartners() };
}
async function deletePartner(id) {
  await db.query('DELETE FROM partners WHERE id = $1', [parseInt(id, 10) || 0]);
  await gc();
  return { success: true, partners: await listPartners() };
}

// What the front page shows: approved partners (not those of cancelled bookings), by tier
async function publicPartners(lang) {
  const r = await db.query(`SELECT p.* FROM partners p LEFT JOIN bookings b ON b.id = p.booking_id
    WHERE p.status = 'approved' AND p.name <> '' AND (p.booking_id IS NULL OR b.status <> 'CANCELLED')
    ORDER BY CASE p.tier WHEN 'gold' THEN 0 WHEN 'silver' THEN 1 ELSE 2 END, p.sort, p.id`);
  return r.rows.map(x => ({ id: x.id, tier: x.tier, name: x.name, url: x.url, blurb: x.blurb, imageId: x.image_id || 0 }));
}
// Vendors who agreed to be listed (publish consent) with what they said they will sell
async function exhibitors() {
  const r = await db.query(`SELECT b.id, b.name, string_agg(DISTINCT ba.note, '; ') FILTER (WHERE ba.note <> '') AS note
    FROM bookings b JOIN booking_addons ba ON ba.booking_id = b.id JOIN addons a ON a.id = ba.addon_id
    WHERE b.status <> 'CANCELLED' AND b.publish_consent AND a.kind = 'vendor' AND a.space_type <> 'advert'
    GROUP BY b.id ORDER BY b.created_at LIMIT 200`);
  return r.rows.map(x => ({ name: String(x.name || '').split(/\s+/)[0], note: x.note || '' })).filter(x => x.name);
}

async function publicData(lang) {
  const c = (id, f, v) => i18n.content(lang, `fp.${id}.${f}`, v);
  return {
    highlights: cache.highlights.filter(h => h.enabled).map(h => Object.assign({}, h, { title: c(h.id, 'title', h.title), body: c(h.id, 'body', h.body), when: c(h.id, 'when', h.when) })),
    gallery: cache.gallery.filter(g => g.enabled && g.imageId).map(g => Object.assign({}, g, { title: c(g.id, 'title', g.title) })),
    partners: await publicPartners(lang),
    exhibitors: modules.on('VENDORS') && CONFIG.FP_SHOW_EXHIBITORS === 'yes' ? await exhibitors() : [],
  };
}

// ---- advertising slots (vendor spaces of type "advert") ----
const isAdvert = id => { const a = (CONFIG.ADDONS || []).find(x => x.id === id); return !!(a && a.space_type === 'advert'); };
const newToken = () => crypto.randomBytes(18).toString('base64url');
// Called inside the booking transaction after the booking's extras were stored: one pending partner entry per booking with an advertising slot.
async function syncAdSlot(client, bookingId, items) {
  const has = (items || []).some(it => isAdvert(it.id));
  const cur = await client.query('SELECT token FROM partners WHERE booking_id = $1', [bookingId]);
  if (!has) { if (cur.rows.length) await client.query('DELETE FROM partners WHERE booking_id = $1', [bookingId]); return ''; }
  if (cur.rows.length) return cur.rows[0].token;
  const token = newToken();
  await client.query(`INSERT INTO partners (sort, tier, source, booking_id, token, status)
    VALUES ((SELECT COALESCE(MAX(sort),0)+1 FROM partners), 'standard', 'booking', $1, $2, 'pending')`, [bookingId, token]);
  return token;
}
const portalUrl = token => String(process.env.PUBLIC_URL || CONFIG.FRIENDLY_URL || '').replace(/\/+$/, '') + '/partner/' + token;

async function byToken(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const r = await db.query('SELECT p.*, b.status AS booking_status FROM partners p JOIN bookings b ON b.id = p.booking_id WHERE p.token = $1', [token]);
  const p = r.rows[0];
  return p && p.booking_status !== 'CANCELLED' ? p : null;
}
// The vendor's own entry: they can change texts and logo; any change sends it back to "pending" for the organizer
async function submitPortal(token, input) {
  const p = await byToken(token);
  if (!p) return { success: false, error: 'This link is not valid any more' };
  const name = line(input && input.name, 100), url = urlOf(input && input.url), blurb = text(input && input.blurb, 300);
  if (!name) return { success: false, error: 'Please enter the name to show' };
  if (input && input.url && !url) return { success: false, error: 'The link must start with http:// or https://' };
  await db.query(`UPDATE partners SET name=$2, url=$3, blurb=$4, submitted=true, status = 'pending' WHERE id=$1`, [p.id, name, url, blurb]);
  return { success: true };
}
async function portalLogo(token, buf) {
  const p = await byToken(token);
  if (!p) return { success: false, error: 'This link is not valid any more' };
  if (p.uploads >= MAX_LOGO_UPLOADS) return { success: false, error: 'Too many uploads. Please contact the organizer.' };
  if (buf.length > 600 * 1024) return { success: false, error: 'The logo is too large (maximum 600 KB)' };
  const img = await storeImage(buf);
  if (img.error) return { success: false, error: img.error };
  await db.query(`UPDATE partners SET image_id=$2, uploads = uploads + 1, status='pending', submitted=true WHERE id=$1`, [p.id, img.id]);
  await gc();
  return { success: true, imageId: img.id };
}

async function overview() {
  return { success: true, highlights: cache.highlights, gallery: cache.gallery, partners: await listPartners(), maxItems: MAX_ITEMS };
}

module.exports = { load, storePdf, getPdf, storeImage, getImage, gc, saveItems, listPartners, savePartner, deletePartner, publicData, syncAdSlot, portalUrl, byToken, submitPortal, portalLogo, overview, sniff, MAX_IMAGE };
