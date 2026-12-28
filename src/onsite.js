'use strict';
// What a visitor needs on site: talk-in frequency (the hand-held radio on the front page), organizer contacts and the
// safety plan. All of it is set in Event setup (group fields, see eventConfig.js) and is public.
const { CONFIG } = require('./config');
const i18n = require('./i18n');
const theme = require('./theme');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const lines = s => esc(s).replace(/\n/g, '<br>');
const safeUrl = u => (/^https?:\/\/[^\s"'`<>]+$/i.test(u || '') ? u : '');

function info(lang) {
  const ev = k => i18n.ev(lang, k) || '';
  const radioOn = CONFIG.TALKIN_SHOW === 'yes';
  const talkin = radioOn ? ev('TALKIN_TEXT') : '', staff = radioOn ? ev('STAFF_FREQ') : '';
  const phone = CONFIG.CONTACT_PHONE || '', extra = ev('CONTACT_INFO');
  const email = CONFIG.CONTACT_EMAIL || CONFIG.REPLY_TO_EMAIL || '';
  const file = parseInt(CONFIG.SAFETY_FILE, 10) || 0, url = safeUrl(CONFIG.SAFETY_URL), text = ev('SAFETY_TEXT');
  return {
    radio: talkin || staff ? { talkin, staff } : null,
    contacts: phone || extra || email ? { phone, email, extra } : null,
    safety: file || url || text ? { file, url, text } : null,
  };
}

// ---- front page block ----
const CSS = `
.onsite{display:flex;flex-wrap:wrap;gap:2rem;align-items:center;justify-content:center;padding-top:2.4rem}
.radio{position:relative;width:min(330px,100%);margin-top:64px;background:linear-gradient(160deg,#24505c,#10303a);border-radius:30px 30px 38px 38px;padding:1rem 1rem 1.3rem;box-shadow:0 14px 30px rgba(16,48,58,.28),inset 0 2px 0 rgba(255,255,255,.14)}
.radio .ant{position:absolute;left:34px;bottom:100%;width:16px;height:64px;border-radius:9px 9px 3px 3px;background:linear-gradient(90deg,#0b2229,#31616f,#0b2229)}
.radio .ant::before{content:"";position:absolute;left:-5px;bottom:0;width:26px;height:14px;border-radius:5px 5px 0 0;background:#0b2229}
.radio .knob{position:absolute;bottom:100%;width:34px;height:22px;border-radius:7px 7px 2px 2px;background:repeating-linear-gradient(90deg,#0b2229 0 4px,#31616f 4px 7px)}
.radio .k1{right:44px}.radio .k2{right:92px;height:15px;background:var(--coral)}
.radio .ptt{position:absolute;left:-9px;top:70px;width:11px;height:74px;border-radius:8px 0 0 8px;background:var(--coral)}
.radio .led{position:absolute;right:18px;top:13px;width:11px;height:11px;border-radius:50%;background:#5dff8b;box-shadow:0 0 9px #5dff8b}
.radio .spk{width:58%;height:46px;margin:.1rem auto .8rem;background:repeating-linear-gradient(180deg,#0b2229 0 5px,transparent 5px 11px);border-radius:10px}
.lcd{background:linear-gradient(180deg,#d9f7c4,#bfe9a8);color:#12300f;border:5px solid #0b2229;border-radius:14px;padding:.7rem .85rem;font:700 .95rem/1.4 ui-monospace,"SF Mono",Menlo,Consolas,monospace;overflow-wrap:anywhere}
.lcd small{display:block;text-transform:uppercase;letter-spacing:.08em;font-size:.68rem;opacity:.75;margin-bottom:.2rem}
.lcd .freq{display:inline-block;font-size:1.75rem;line-height:1.2;letter-spacing:-.01em}
.lcd .sec{border-top:2px dashed rgba(18,48,15,.35);margin-top:.55rem;padding-top:.5rem}
.keys{display:grid;grid-template-columns:repeat(3,1fr);gap:.45rem;width:72%;margin:1rem auto 0}
.keys i{height:15px;border-radius:6px;background:#3c6c79;box-shadow:0 3px 0 #0b2229}
.help{display:flex;flex-direction:column;gap:1rem;width:min(330px,100%)}
.help a{display:flex;gap:.9rem;align-items:center;background:var(--card);border-radius:20px;border-left:9px solid var(--teal);padding:1rem 1.2rem;text-decoration:none;font-weight:900;font-size:1.15rem;box-shadow:0 8px 24px rgba(16,48,58,.11)}
.help a:nth-child(2){border-color:var(--coral)}.help a span{font-size:1.8rem}.help a:hover{transform:translateY(-2px)}
`;

// The first thing that looks like a frequency is shown large
const bigFreq = s => lines(s).replace(/\d{1,5}[.,]\d{2,6}(?:\s?[MGk]Hz)?/i, m => `<span class="freq">${m}</span>`);

function block(lang, data) {
  const t = k => esc(i18n.t(lang, k));
  const q = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  const r = data.radio;
  const radio = r ? `<div class="radio"><i class="ant"></i><i class="knob k1"></i><i class="knob k2"></i><i class="ptt"></i><i class="led"></i><div class="spk"></div>
    <div class="lcd">${r.talkin ? `<div><small>📡 ${t('fp.talkin')}</small>${bigFreq(r.talkin)}</div>` : ''}${r.staff ? `<div${r.talkin ? ' class="sec"' : ''}><small>${t('fp.staffFreq')}</small>${lines(r.staff)}</div>` : ''}</div>
    <div class="keys"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>` : '';
  const s = data.safety;
  // Only a document or only a link: go straight to it
  const direct = s && !s.text && !(s.file && s.url) ? (s.file ? '/safety-plan.pdf' : s.url) : '';
  const help = (data.contacts ? `<a href="/contact${q}"><span aria-hidden="true">☎️</span>${t('fp.contacts')}</a>` : '')
    + (s ? `<a href="${esc(direct || '/safety' + q)}"${direct ? ' target="_blank" rel="noopener"' : ''}><span aria-hidden="true">⛑️</span>${t('fp.safety')}</a>` : '');
  return radio || help ? `<div class="wrap onsite" id="onsite">${radio}${help ? `<div class="help">${help}</div>` : ''}</div>` : '';
}

// ---- /contact and /safety ----
function page(lang, switcher, title, body) {
  const q = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${esc(i18n.ev(lang, 'EVENT_NAME'))}</title><style>${theme.signup()}
.card p{overflow-wrap:anywhere}.card .big{font-size:1.3rem;font-weight:900}</style></head><body><div class="wrap">
${switcher || ''}
<a class="back" href="/${q}">← ${esc(i18n.ev(lang, 'EVENT_NAME'))}</a>
<header class="header"><div class="header-badge">${esc(title)}</div><h1 class="event-name">${esc(i18n.ev(lang, 'EVENT_NAME'))}</h1></header>
${body}
</div></body></html>`;
}

function contactPage(lang, switcher, c) {
  const t = k => esc(i18n.t(lang, k));
  return page(lang, switcher, i18n.t(lang, 'fp.contacts'), `<div class="card">
<h2>${esc(i18n.ev(lang, 'ORGANIZER'))}</h2>
${c.phone ? `<p>${t('fp.phone')}<br><a class="big" href="tel:${esc(c.phone.replace(/[^+0-9]/g, ''))}">${esc(c.phone)}</a></p>` : ''}
${c.email ? `<p>${t('fp.email')}<br><a class="big" href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>` : ''}
${c.extra ? `<p>${lines(c.extra)}</p>` : ''}</div>`);
}

function safetyPage(lang, switcher, s) {
  const t = k => esc(i18n.t(lang, k));
  return page(lang, switcher, i18n.t(lang, 'fp.safety'), `<div class="card">
${s.text ? `<p>${lines(s.text)}</p>` : ''}
${s.file ? `<p><a class="btn" href="/safety-plan.pdf" target="_blank" rel="noopener">${t('fp.safetyPdf')}</a></p>` : ''}
${s.url ? `<p><a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">${t('fp.safetyLink')}</a></p>` : ''}</div>`);
}

module.exports = { info, block, CSS, contactPage, safetyPage };
