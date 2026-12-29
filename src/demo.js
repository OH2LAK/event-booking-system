'use strict';
// Public demo mode (DEMO_MODE=1): a sandbox that visitors may try and break.
//  - a banner on every page says it is a demo (and shows the demo passwords, which are public by design)
//  - the database is wiped and re-seeded with the fictional demo event nightly, after a period without activity,
//    and at the latest DEMO_MAX_DIRTY_HOURS after the first change
//  - guards against abuse: booking cap, per-IP request limit, no search-engine indexing, CSP that blocks third-party content
// Email is never sent (leave SMTP_HOST empty). Settings, all optional:
//   DEMO_RESET_HOUR=3 DEMO_IDLE_MINUTES=30 DEMO_MAX_DIRTY_HOURS=6 DEMO_MAX_BOOKINGS=200 DEMO_RATE_PER_MINUTE=120
const db = require('./db');
const eventConfig = require('./eventConfig');
const rooms = require('./rooms');
const structure = require('./structure');
const currency = require('./currency');
const i18n = require('./i18n');

const enabled = process.env.DEMO_MODE === '1';
const num = (k, d) => { const v = parseFloat(process.env[k] || ''); return Number.isFinite(v) && v > 0 ? v : d; };
const opt = {
  hour: Math.min(23, Math.floor(num('DEMO_RESET_HOUR', 3))),
  idleMs: num('DEMO_IDLE_MINUTES', 30) * 60000,
  maxDirtyMs: num('DEMO_MAX_DIRTY_HOURS', 6) * 3600000,
  maxBookings: Math.floor(num('DEMO_MAX_BOOKINGS', 200)),
  perMinute: Math.floor(num('DEMO_RATE_PER_MINUTE', 120)),
  tickMs: num('DEMO_TICK_SECONDS', 30) * 1000,
};

let lastActivity = Date.now();
let dirtySince = 0;
let resetting = false;
let lastNightly = '';
let timer = null;

const WRITE = /^(save|submit|update|change|erase|shutdown|recalc|fetch)/i;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function bannerHtml() {
  const admin = process.env.ADMIN_PASSWORD || '', setup = process.env.SETUP_PASSWORD || admin;
  const login = (href, label, user, pass) => '<a href="' + href + '" style="color:#92400e;font-weight:700">' + label + '</a> <code>' + user + '</code> / <code>' + esc(pass) + '</code>';
  return '<div id="demo-banner" style="position:sticky;top:0;z-index:40;background:#fde68a;color:#1f2937;border-bottom:2px solid #d97706;'
    + 'padding:0.4rem 0.8rem;font:13px/1.5 system-ui,sans-serif;text-align:center">'
    + '<div><strong>Public demo.</strong> Try anything: it is wiped automatically, nothing you type is published and no email is sent.</div>'
    + '<div>' + login('/?admin=1', 'Booking admin', 'admin@demo.invalid', admin) + ' &nbsp;|&nbsp; ' + login('/?setup=1', 'Event setup', 'setup@demo.invalid', setup)
    + ' &nbsp;|&nbsp; <a href="https://github.com/OH2LAK/event-booking-system" style="color:#92400e">Source code</a></div></div>';
}

// The way to report a problem: a button that stays in the corner of every page, in the visitor's language. It opens a
// short menu of what can be reported. Each choice opens the feedback page in a new tab, so the page with the problem stays
// in front of the visitor. Not on paper.
const FEEDBACK_CHOICES = [['translation', '\uD83C\uDF10'], ['bug', '\uD83D\uDC1E'], ['feature', '\uD83D\uDCA1'], ['other', '\uD83D\uDCAC']];
function feedbackButtonHtml(lang) {
  const t = k => esc(i18n.t(lang, k));
  const items = FEEDBACK_CHOICES.map(([kind, icon]) => '<a href="/feedback?kind=' + kind + '" target="_blank" rel="noopener" onclick="this.closest(\'details\').open=false">'
    + '<span aria-hidden="true">' + icon + '</span>' + t('demo.fb.' + kind) + '</a>').join('');
  return '<style>#demo-feedback{position:fixed;right:1rem;bottom:1rem;z-index:50;display:flex;flex-direction:column-reverse;align-items:flex-end;gap:.5rem;'
    + 'max-width:calc(100vw - 2rem);font:700 15px/1.3 system-ui,sans-serif}'
    + '#demo-feedback summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:.5rem;background:#c2410c;color:#fff;border:2px solid #fff;'
    + 'border-radius:999px;padding:.7rem 1.1rem;box-shadow:0 4px 14px rgba(0,0,0,.35)}#demo-feedback summary::-webkit-details-marker{display:none}'
    + '#demo-feedback summary:hover,#demo-feedback summary:focus-visible{background:#9a3412;outline:3px solid #fdba74}'
    + '#demo-feedback div{background:#fff;border:2px solid #fdba74;border-radius:16px;padding:.35rem;box-shadow:0 6px 20px rgba(0,0,0,.3);margin-bottom:.5rem}'
    + '#demo-feedback div a{display:flex;gap:.6rem;align-items:center;padding:.6rem .8rem;border-radius:10px;color:#1f2937;text-decoration:none;font-weight:600}'
    + '#demo-feedback div a:hover,#demo-feedback div a:focus-visible{background:#ffedd5}'
    + '@media(max-width:600px){body{padding-bottom:4.5rem}}@media print{#demo-feedback{display:none}}</style>'
    + '<details id="demo-feedback"><summary><span aria-hidden="true">\uD83D\uDC1E</span>' + t('demo.feedback') + '</summary><div>' + items + '</div></details>';
}

const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
  + "font-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'";

const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();

function middleware(req, res, next) {
  if (!enabled) return next();
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Content-Security-Policy', CSP);
  if (req.path === '/healthz') return next();
  if (resetting) {
    res.set('Retry-After', '5');
    return res.status(503).type('html').send('<p style="font:16px system-ui;padding:2rem">The demo is resetting. Please reload in a few seconds.</p>');
  }
  lastActivity = Date.now();
  if (req.method === 'POST') {
    // The demo is reachable only through cloudflared, so this header is set by Cloudflare and cannot be spoofed
    const ip = req.ip;
    const n = (hits.get(ip) || 0) + 1;
    hits.set(ip, n);
    if (n > opt.perMinute) return res.status(429).json({ error: 'Too many requests, slow down a little' });
    const m = /^\/api\/rpc\/([A-Za-z]+)$/.exec(req.path);
    if ((m && WRITE.test(m[1])) || req.path.startsWith('/report')) markDirty();
  }
  const send = res.send.bind(res);
  res.send = body => {
    if (typeof body === 'string' && /text\/html/i.test(String(res.get('Content-Type') || '')) && /<body[^>]*>/i.test(body)) {
      body = body.replace(/<body[^>]*>/i, m => m + bannerHtml() + (req.path === '/feedback' ? '' : feedbackButtonHtml(i18n.pickLang(req))));
    }
    return send(body);
  };
  next();
}

function markDirty() { if (!dirtySince) dirtySince = Date.now(); }

// Called before a booking is accepted. Returns an error text when the demo is full.
async function bookingCapError() {
  if (!enabled) return '';
  const n = (await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n;
  return n >= opt.maxBookings ? 'The demo is full for now. It resets automatically, please try again later.' : '';
}

// Empty every table, reload the in-memory caches and create the fictional demo event again.
async function reset() {
  if (resetting) return;
  resetting = true;
  try {
    const tables = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows.map(r => '"' + r.tablename + '"');
    await db.withBookingLock(client => client.query('TRUNCATE TABLE ' + tables.join(', ') + ' RESTART IDENTITY CASCADE'));
    await i18n.load(); await eventConfig.load(); await currency.load(); await rooms.load(); await structure.load(); await require('./addons').load(); await require('./frontpage').load(); await require('./payments').load();
    await require('./demoData').seed();
    await require('./adminUsers').ensureDemoUsers();
    require('./demoGuard').forget();
    dirtySince = 0;
    console.log('[demo] reset done ' + new Date().toISOString());
  } catch (e) {
    console.error('[demo] reset failed', e);
  } finally {
    resetting = false;
    lastActivity = Date.now();
  }
}

async function tick() {
  if (resetting) return;
  const now = new Date();
  const today = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
  if (now.getHours() === opt.hour && lastNightly !== today) { lastNightly = today; return reset(); }
  if (!dirtySince) return;
  if (Date.now() - lastActivity > opt.idleMs || Date.now() - dirtySince > opt.maxDirtyMs) return reset();
}

// Start the scheduler; seeds the demo on the first start when the database is empty.
async function start() {
  if (!enabled) return;
  if (!eventConfig.isConfigured()) await reset();
  timer = setInterval(() => { tick().catch(e => console.error('[demo] tick failed', e)); }, opt.tickMs);
  timer.unref();
  console.log('[demo] demo mode on: nightly reset at ' + opt.hour + ':00, idle reset after ' + opt.idleMs / 60000 + ' min');
}

module.exports = { enabled, middleware, bannerHtml, bookingCapError, markDirty, reset, start };
