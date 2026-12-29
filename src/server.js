'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('./db');
const auth = require('./auth');
const authRoutes = require('./authRoutes');
const adminUsers = require('./adminUsers');
const service = require('./service');
const pages = require('./pages');
const frontpage = require('./frontpage');
const frontpageRoutes = require('./frontpageRoutes');
const frontPage = require('./frontpagePage');
const schedule = require('./schedule');
const upnext = require('./upnext');
const schedulePage = require('./schedulePage');
const signup = require('./signup');
const signupPage = require('./signupPage');
const onsite = require('./onsite');
const reportRoutes = require('./reportRoutes');
const { getSettings } = require('./settings');
const eventConfig = require('./eventConfig');
const rooms = require('./rooms');
const structure = require('./structure');
const addons = require('./addons');
const gdpr = require('./gdpr');
const privacy = require('./privacy');
const i18n = require('./i18n');
const currency = require('./currency');
const demo = require('./demo');
const demoGuard = require('./demoGuard');
const moderation = require('./moderation');
const clientIp = require('./clientIp');
const api = require('./api');
const apiKeys = require('./apiKeys');
const webhooks = require('./webhooks');
const payments = require('./payments');
const payRoutes = require('./payRoutes');
const { CONFIG } = require('./config');

const app = express();
clientIp(app);
app.disable('x-powered-by');
// Payment providers' webhooks need the raw request body for the signature check, so they come before the JSON parser
app.use(payRoutes.webhooks);
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  next();
});
app.use(demo.middleware);
// Feedback page of the public demo: builds a prefilled GitHub issue or email in the browser, stores nothing
if (demo.enabled) app.get('/feedback', (req, res) => res.type('html').send(require('./feedbackPage').render(require('./i18n').pickLang(req))));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(frontpageRoutes.media);
// Everything below serves personal data or admin functions: never cache it in browsers or shared proxies
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
// Admin sign-in: looks up the session cookie, then the /api/auth routes (password, second factor, invitations)
app.use(auth.attach);
app.use(authRoutes.router);
app.use(frontpageRoutes.router);

const secureCookies = (process.env.PUBLIC_URL || '').startsWith('https://');

function notConfiguredPage() {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">'
    + '<title>Booking not available yet</title><style>body{font-family:system-ui,sans-serif;background:#f0f2f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}'
    + '.box{background:#fff;border:1px solid #d0d7de;border-radius:8px;padding:2rem;max-width:420px;text-align:center}</style><style>' + require('./theme').plain() + '</style></head>'
    + '<body><div class="box"><h1 style="font-size:1.2rem">Booking is not open yet</h1>'
    + '<p style="color:#57606a">This booking site has not been set up. Please check back later.</p></div></body></html>';
}

// ---- pages ----
// "/" is the event front page. Admin and setup stay on "/?admin=1" and "/?setup=1". The booking tool is at "/book";
// links made before the front page existed (/?join=, /?bypass=, /?public=1) are passed on to it unchanged.
app.get('/', async (req, res, next) => {
  try {
    const staff = req.query.admin === '1' || req.query.setup === '1';
    if (!staff && (req.query.join !== undefined || req.query.bypass !== undefined || req.query.public !== undefined)) {
      const i = req.originalUrl.indexOf('?');
      return res.redirect(302, '/book' + (i >= 0 ? req.originalUrl.slice(i) : ''));
    }
    const settings = await getSettings();
    const lang = i18n.pickLang(req);
    let html;
    if (!staff && !eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    if (staff) {
      res.set('X-Frame-Options', 'DENY');
      html = pages.buildAdminPage(settings, req.query.setup === '1' ? 'setup' : 'admin');
      html = html.replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR);
    } else {
      html = frontPage.buildFrontPage(lang, i18n.switcher(lang, req), settings, Object.assign(await frontpage.publicData(lang), { programme: schedule.hasProgramme(),
        upNext: upnext.pick(await schedule.publicItems(lang), CONFIG.UPNEXT_SHOW || 'auto', upnext.wallNow(CONFIG.EVENT_TIMEZONE)) }));
      if (lang === 'tlh') html = html.replace('</body>', '<script src="/piqad.js"></script></body>');
    }
    res.type('html').send(html);
  } catch (e) { next(e); }
});
app.get('/book', async (req, res, next) => {
  try {
    const settings = await getSettings();
    const lang = i18n.pickLang(req);
    if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    let html;
    if (req.query.public === '1') html = pages.buildPublicPage(lang, i18n.switcher(lang, req));
    else html = pages.buildBookingPage(String(req.query.join || ''), String(req.query.bypass || ''), settings, lang, i18n.switcher(lang, req));
    html = html.replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR);
    // Hidden easter egg: optional pIqaD script toggle for Klingon (needs public/fonts/piqad.woff2)
    if (lang === 'tlh') html = html.replace('</body>', '<script src="/piqad.js"></script></body>');
    res.type('html').send(html);
  } catch (e) { next(e); }
});
app.get('/privacy', (req, res) => {
  if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
  const lang = i18n.pickLang(req);
  res.type('html').send(privacy.noticePage(lang, i18n.switcher(lang, req)).replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR));
});
async function programmeFor(req) {
  const lang = i18n.pickLang(req);
  return { lang, items: await schedule.publicItems(lang) };
}
app.get('/program', async (req, res, next) => {
  try {
    if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    const { lang, items } = await programmeFor(req);
    let html = schedulePage.buildSchedulePage(lang, i18n.switcher(lang, req), items);
    html = html.replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR);
    if (lang === 'tlh') html = html.replace('</body>', '<script src="/piqad.js"></script></body>');
    res.type('html').send(html);
  } catch (e) { next(e); }
});
app.get('/program.ics', async (req, res, next) => {
  try {
    if (!eventConfig.isConfigured()) return res.status(404).type('text/plain').send('Not found');
    const { lang, items } = await programmeFor(req);
    res.set('Content-Disposition', 'attachment; filename="programme.ics"');
    res.type('text/calendar').send(schedule.ics(items, { host: String(req.hostname || 'event').replace(/[^A-Za-z0-9.-]/g, ''), name: i18n.ev(lang, 'EVENT_NAME') }));
  } catch (e) { next(e); }
});
// ---- organizer contacts and safety plan (see onsite.js) ----
const onsitePage = (part, build) => (req, res, next) => {
  try {
    if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    const lang = i18n.pickLang(req);
    const data = onsite.info(lang)[part];
    if (!data) return res.redirect(302, '/');
    signupHtml(res, lang, build(lang, i18n.switcher(lang, req), data));
  } catch (e) { next(e); }
};
app.get('/contact', onsitePage('contacts', onsite.contactPage));
app.get('/safety', onsitePage('safety', onsite.safetyPage));
app.get('/safety-plan.pdf', async (req, res, next) => {
  try {
    const pdf = eventConfig.isConfigured() ? await frontpage.getPdf(CONFIG.SAFETY_FILE) : null;
    if (!pdf) return res.status(404).type('text/plain').send('Not found');
    res.removeHeader('Content-Security-Policy'); // the demo policy (object-src 'none') can stop the browser's PDF viewer
    res.set({ 'Content-Type': 'application/pdf', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename="safety-plan.pdf"' });
    res.send(pdf);
  } catch (e) { next(e); }
});

// ---- programme sign-up after registering (see signup.js) ----
const signupHeaders = res => res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
const signupHtml = (res, lang, html) => {
  html = html.replace(/--accent:\s*#b45309/g, '--accent:' + CONFIG.ACCENT_COLOR);
  if (lang === 'tlh') html = html.replace('</body>', '<script src="/piqad.js"></script></body>');
  res.type('html').send(html);
};
const signupTries = new Map(); // link requests per address: 5 in 15 minutes
function tooManyRequests(ip) {
  const now = Date.now();
  const list = (signupTries.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  list.push(now);
  signupTries.set(ip, list);
  if (signupTries.size > 5000) signupTries.clear();
  return list.length > 5;
}
app.get('/signup', async (req, res, next) => {
  try {
    signupHeaders(res);
    if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    const lang = i18n.pickLang(req);
    signupHtml(res, lang, signupPage.requestPage(lang, i18n.switcher(lang, req), frontPage.registrationOpen(await getSettings())));
  } catch (e) { next(e); }
});
app.post('/signup/request', async (req, res, next) => {
  try {
    signupHeaders(res);
    if (!eventConfig.isConfigured()) return res.status(404).json({ success: false });
    if (tooManyRequests(req.ip)) return res.status(429).json({ success: false, error: 'Too many requests. Try again later.' });
    res.json(await signup.requestLinks((req.body || {}).email));
  } catch (e) { next(e); }
});
app.get('/signup/:token', async (req, res, next) => {
  try {
    signupHeaders(res);
    if (!eventConfig.isConfigured()) return res.type('html').send(notConfiguredPage());
    const lang = i18n.pickLang(req);
    const data = await signup.view(req.params.token, lang);
    if (!data) res.status(404);
    signupHtml(res, lang, data ? signupPage.choosePage(lang, i18n.switcher(lang, req), data) : signupPage.invalidPage(lang, i18n.switcher(lang, req)));
  } catch (e) { next(e); }
});
app.post('/signup/:token', async (req, res, next) => {
  try {
    signupHeaders(res);
    res.json(await signup.change(req.params.token, (req.body || {}).items, i18n.pickLang(req)));
  } catch (e) { next(e); }
});
app.get('/healthz', async (req, res) => {
  try { await db.query('SELECT 1'); res.json({ ok: true }); } catch (e) { res.status(503).json({ ok: false }); }
});

app.use(reportRoutes);
app.use(payRoutes.router);
// Public REST API for other systems (needs an API key; see docs/API.md)
app.use('/api/v1', api.router);

// ---- RPC: the pages call these methods through /api/rpc/<method> ----
const PUBLIC = {
  getAvailability: () => service.getAvailability(),
  getPublicGuestList: () => service.getPublicGuestList(),
  submitBooking: async data => {
    const full = await demo.bookingCapError();
    return full ? { success: false, error: full } : service.submitBooking(data);
  },
};
// Admin methods: a leading unused first argument is ignored; the session cookie is the credential.
// Methods whose texts end up on public pages
const PUBLISHED = new Set(['saveEventConfig', 'saveStructure', 'saveRoomCatalog', 'saveAddons', 'saveHighlights', 'saveGallery', 'saveSchedule', 'savePartner', 'saveTranslations']);
// Methods that need the setup role (they change how the event is configured or can destroy data).
// Everything else in ADMIN is available to both roles.
const SETUP_ONLY = new Set(['getFrontPage', 'saveHighlights', 'saveGallery', 'getSchedule', 'saveSchedule', 'inviteToProgramme', 'savePartner', 'deletePartner', 'getEventConfig', 'saveEventConfig', 'getCurrencies', 'saveCurrencyRates', 'fetchCurrencyRates',
  'saveRoomCatalog', 'saveStructure', 'getAddons', 'saveAddons', 'getTranslations', 'saveTranslations', 'getShutdownPreview', 'shutdownEvent', 'recalcAllPrices',
  'getPaymentOverview', 'acceptPaymentResponsibility', 'savePaymentMethods', 'connectPaymentProvider', 'setPaymentProviderEnabled', 'disconnectPaymentProvider',
  'getApiOverview', 'createApiKey', 'revokeApiKey', 'createWebhook', 'updateWebhook', 'deleteWebhook', 'testWebhook', 'getWebhookDeliveries']);
// Registration settings that the admin role may change; every other setting (prices, inventory) needs the setup role.
const ADMIN_SETTING_KEYS = new Set(['REGISTRATION_OPEN', 'REGISTRATION_CLOSES', 'ALLOW_SOLO_DOUBLE', 'ALLOW_SINGLE_BED_BOOKING', 'TENT_ENABLED',
  'ANNOUNCEMENT', 'CLOSED_MESSAGE', 'BYPASS_TOKEN', 'CAMPER_INFO', 'TENT_INFO', 'PRICE_DISCLAIMER']);
// Account management (setup role only). The first argument is the signed-in setup user.
const USERS = {
  listAdminUsers: () => authRoutes.users.list(),
  inviteAdminUser: (actor, input) => authRoutes.users.invite(actor, input),
  resendAdminInvite: (actor, id) => authRoutes.users.resend(actor, id),
  updateAdminUser: (actor, id, patch) => authRoutes.users.update(actor, id, patch),
  resetAdminTwoFactor: (actor, id) => authRoutes.users.resetTwoFactor(actor, id),
  deleteAdminUser: (actor, id) => authRoutes.users.remove(actor, id),
};
// Setup methods that record who did it: the first argument is the signed-in setup user
const AS_ACTOR = {
  acceptPaymentResponsibility: (actor, yes) => payments.accept(actor.email, yes),
};
const ADMIN = {
  getEventConfig: () => ({ success: true, configured: eventConfig.isConfigured(), fields: eventConfig.FIELDS, values: eventConfig.current(), profiles: eventConfig.PROFILES, countries: eventConfig.COUNTRIES, quickCurrencies: eventConfig.QUICK_CURRENCIES, languages: i18n.LANGS.map(l => ({ code: l.code, name: l.name })) }),
  saveEventConfig: values => eventConfig.save(values),
  getCurrencies: () => currency.adminView(),
  saveCurrencyRates: list => currency.saveRates(list),
  fetchCurrencyRates: () => currency.fetchEcb(),
  getRoomCatalog: () => ({ success: true, rooms: CONFIG.ROOMS }),
  saveRoomCatalog: list => rooms.save(list),
  getAddons: () => ({ success: true, addons: CONFIG.ADDONS, days: CONFIG.STRUCTURE.days, modules: require('./modules').flags() }),
  saveAddons: (list, kind) => addons.save(list, kind),
  getSchedule: () => schedule.overview(),
  saveSchedule: list => schedule.save(list),
  inviteToProgramme: (addonId, dryRun) => signup.invite(addonId, dryRun !== false),
  getFrontPage: () => frontpage.overview(),
  saveHighlights: list => frontpage.saveItems('highlight', list),
  saveGallery: list => frontpage.saveItems('gallery', list),
  savePartner: p => frontpage.savePartner(p),
  deletePartner: id => frontpage.deletePartner(id),
  getStructure: () => ({ success: true, structure: CONFIG.STRUCTURE }),
  saveStructure: input => structure.save(input),
  getPaymentOverview: () => payments.overview(),
  savePaymentMethods: input => payments.saveManual(input),
  connectPaymentProvider: (provider, input) => payments.connect(provider, input),
  setPaymentProviderEnabled: (provider, on) => payments.setEnabled(provider, on),
  disconnectPaymentProvider: provider => payments.disconnect(provider),
  getApiOverview: async () => Object.assign(await apiKeys.list(), { scopes: apiKeys.SCOPES, baseUrl: CONFIG.FRIENDLY_URL.replace(/\/+$/, '') + '/api/v1' }, { webhooks: await webhooks.list() }),
  createApiKey: (name, scopes, days) => apiKeys.create(name, scopes, days),
  revokeApiKey: id => apiKeys.revoke(id),
  createWebhook: input => webhooks.create(input),
  updateWebhook: (id, input) => webhooks.update(id, input),
  deleteWebhook: id => webhooks.remove(id),
  testWebhook: id => webhooks.test(id),
  getWebhookDeliveries: id => webhooks.deliveries(id),
  exportBooking: ref => gdpr.exportBooking(ref),
  eraseBooking: (ref, opts) => gdpr.eraseBooking(ref, opts),
  getTranslations: async lang => i18n.getTranslations(String(lang || '') || (i18n.enabledCodes().find(c => c !== i18n.defaultLang()) || i18n.defaultLang()), await getSettings()),
  saveTranslations: (lang, map) => i18n.saveTranslations(String(lang || ''), map),
  getShutdownPreview: () => gdpr.shutdownPreview(),
  shutdownEvent: opts => gdpr.shutdownErase(opts),
  getAdminPanelHtml: (_pw, mode) => {
    const setup = mode === 'setup';
    let html = setup
      ? '<div id="account-card"></div>' + pages.getSetupPanelHtml()
      : '<div id="account-card"></div>' + pages.getAdminPanelHtml();
    const rs = privacy.status();
    if (rs.state === 'overdue' || rs.state === 'due_soon') {
      const late = rs.state === 'overdue';
      html = '<div style="background:' + (late ? '#b91c1c' : '#b45309') + ';color:#fff;padding:0.75rem 1rem;font-weight:600;font-family:sans-serif">'
        + (late ? 'Data retention deadline passed on ' + rs.deleteBy + '.' : 'Data retention deadline in ' + rs.daysLeft + ' day(s): ' + rs.deleteBy + '.')
        + (setup
          ? ' Personal data must be erased by then: use "Data protection and event shutdown" below (or set a retention hold in Event setup if a matter is still open).'
          : ' Personal data must be erased by then: ask the event setup administrator to use "Data protection and event shutdown" in Setup.')
        + '</div>' + html;
    }
    if (demo.enabled) html = demo.bannerHtml() + html;
    const warn = auth.usingDefaults();
    if (!warn.length) return html;
    const banner = '<div style="background:#b91c1c;color:#fff;padding:0.75rem 1rem;font-weight:600;font-family:sans-serif">'
      + 'Security warning: default values are still in use for ' + warn.join(', ')
      + '. Change them in .env and restart the app before exposing it to the internet.</div>';
    return banner + html;
  },
  getAdminData: () => service.getAdminData(),
  updateBooking: (_pw, ref, fields, sendEmail) => service.updateBooking(ref, fields, sendEmail),
  changeAccommodation: (_pw, ref, params) => service.changeAccommodation(ref, params),
  changeRole: (_pw, ref, params) => service.changeRole(ref, params),
  recalcAllPrices: () => service.recalcAllPrices(),
  getAdminSettings: () => service.getAdminSettings(),
  saveAdminSettings: (_pw, settings) => service.saveAdminSettings(settings),
};

app.post('/api/rpc/:method', async (req, res) => {
  const method = req.params.method;
  let args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
  try {
    if (demo.enabled) { // no own words in the public demo, see demoGuard.js
      const g = await demoGuard.check(method, args);
      if (g.error) return res.json({ result: { success: false, error: g.error } });
      args = g.args;
    }
    // Texts the organizer publishes: refuse the unambiguous cases (hosted instances, MODERATION=1)
    if (moderation.enabled() && PUBLISHED.has(method) && auth.isAdmin(req) && moderation.blockedIn(args)) {
      return res.json({ result: { success: false, error: 'This text contains language that is not allowed on this service.' } });
    }
    if (Object.prototype.hasOwnProperty.call(PUBLIC, method)) return res.json({ result: await PUBLIC[method](...args) });
    if (Object.prototype.hasOwnProperty.call(USERS, method)) {
      if (!auth.isAdmin(req)) return res.status(401).json({ error: 'Not logged in' });
      if (!auth.isSetup(req)) return res.status(403).json({ error: 'An event setup account is required for this' });
      if (demo.enabled) return res.json({ result: { success: false, error: 'Account management is switched off in the demo.' } });
      return res.json({ result: await USERS[method](req.admin, ...args) });
    }
    if (Object.prototype.hasOwnProperty.call(AS_ACTOR, method)) {
      if (!auth.isSetup(req)) return res.status(403).json({ error: 'An event setup account is required for this' });
      return res.json({ result: await AS_ACTOR[method](req.admin, ...args) });
    }
    if (Object.prototype.hasOwnProperty.call(ADMIN, method)) {
      if (!auth.isAdmin(req)) return res.status(401).json({ error: 'Not logged in' });
      const setupOnly = SETUP_ONLY.has(method) || (method === 'getAdminPanelHtml' && args[1] === 'setup');
      if (setupOnly && !auth.isSetup(req)) return res.status(403).json({ error: 'An event setup account is required for this' });
      if (method === 'saveAdminSettings' && !auth.isSetup(req)) {
        const denied = Object.keys(args[1] || {}).filter(k => !ADMIN_SETTING_KEYS.has(k));
        if (denied.length) return res.json({ result: { success: false, error: 'An event setup account is required to change: ' + denied.join(', ') } });
      }
      return res.json({ result: await ADMIN[method](...args) });
    }
    return res.status(404).json({ error: 'Unknown method' });
  } catch (e) {
    console.error('RPC error', method, e);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.post('/api/admin/logout', async (req, res) => {
  try { await adminUsers.endSession(auth.tokenOf(req)); } catch (_) { /* ignore */ }
  res.set('Set-Cookie', auth.clearCookie(secureCookies)); res.json({ ok: true });
});

app.use((err, req, res, _next) => {
  if (req.path.startsWith('/api/v1')) {
    // Unreadable or oversized JSON bodies on the API get a JSON answer
    const status = err.status === 413 ? 413 : (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status === 500) console.error(err);
    const code = status === 413 ? 'too_large' : (status === 400 ? 'invalid_json' : 'server_error');
    return res.status(status).json({ error: { code, message: status === 413 ? 'The request is too large.' : (status === 400 ? 'The request body is not valid JSON.' : 'Server error') } });
  }
  if (err.status === 413 && (req.path === '/api/media' || req.path === '/api/document' || req.path.startsWith('/partner/'))) return res.status(413).json({ success: false, error: 'The picture is too large' });
  console.error(err); res.status(500).send('Server error');
});

async function initDb() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  for (let i = 0; i < 30; i++) {
    try { await db.query(sql); return; }
    catch (e) { if (i === 29) throw e; await new Promise(r => setTimeout(r, 2000)); }
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  await initDb();
  await i18n.load();
  await eventConfig.load();
  await currency.load();
  await rooms.load();
  await structure.load();
  await addons.load();
  await frontpage.load();
  await schedule.load();
  await payments.load();
  await demo.start();
  if (demo.enabled) await adminUsers.ensureDemoUsers();
  webhooks.start();
  if (!demo.enabled && await adminUsers.count() === 0) {
    console.log('\nFirst-time setup: open /?setup=1 and create the first account.\nSetup code: ' + (auth.bootstrapCodeIsGenerated() ? auth.bootstrapCode() + '   (generated; it changes at every restart. Set SETUP_PASSWORD in .env to use a fixed code)' : 'the value of SETUP_PASSWORD in .env') + '\n');
  }
  const warn = auth.usingDefaults();
  if (warn.length) {
    console.warn('\n!!! SECURITY WARNING !!!\nDefault values are still in use for: ' + warn.join(', ')
      + '\nChange them in .env and restart before exposing this app to the internet.\n');
  }
  const port = parseInt(process.env.PORT || '3000', 10);
  app.listen(port, () => console.log('Event booking system listening on :' + port));
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { app, initDb };
