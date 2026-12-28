'use strict';
// Pages of the programme sign-up: /signup (ask for a link) and /signup/<token> (choose and confirm).
const { CONFIG } = require('./config');
const i18n = require('./i18n');
const currency = require('./currency');
const theme = require('./theme');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const tr = lang => (k, v) => esc(i18n.t(lang, k, v));

function shell(lang, switcher, body, script) {
  const t = tr(lang);
  const qs = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${t('sup.title')} — ${esc(i18n.ev(lang, 'EVENT_NAME'))}</title><style>${theme.signup()}</style></head><body><div class="wrap">
${switcher || ''}
<a class="back" href="/program${qs}">← ${t('sch.title')}</a>
<header class="header"><div class="header-badge">${t('sup.title')}</div><h1 class="event-name">${esc(i18n.ev(lang, 'EVENT_NAME'))}</h1></header>
${body}
</div>${script ? `<script>${script}</script>` : ''}</body></html>`;
}

function requestPage(lang, switcher, registrationOpen) {
  const t = tr(lang);
  const qs = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  return shell(lang, switcher, `
<form class="card" id="f"><h2>${t('sup.already')}</h2>
<p class="reminder">✉️ ${t('sup.sameEmail')}</p>
<label for="email">${t('sup.email')}</label><input type="email" id="email" required maxlength="200" autocomplete="email">
<button type="submit">${t('sup.send')}</button>
<p id="msg" role="status"></p><ul id="demo"></ul></form>
${registrationOpen ? `<div class="card"><h2>${t('sup.notYet')}</h2><p class="reminder">${t('sup.sameEmailLater')}</p><a class="btn" href="/book${qs}">${t('sup.register')}</a></div>` : ''}`,
  `var sent=${i18n.safeJson(i18n.t(lang, 'sup.sent'))};
document.getElementById('f').addEventListener('submit',function(e){e.preventDefault();var m=document.getElementById('msg'),b=this.querySelector('button');b.disabled=true;
fetch('/signup/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value})})
.then(function(r){return r.json()}).then(function(r){b.disabled=false;m.textContent=r.success?sent:(r.error||'Error');
var u=document.getElementById('demo');u.textContent='';(r.demoLinks||[]).forEach(function(l){var li=document.createElement('li'),a=document.createElement('a');a.href=l.path;a.textContent='Demo link (no email is sent): '+l.callsign;li.appendChild(a);u.appendChild(li)})})
.catch(function(){b.disabled=false;m.textContent='Error'})});`);
}

function invalidPage(lang, switcher) {
  const t = tr(lang);
  const qs = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  return shell(lang, switcher, `<div class="card"><p>${t('sup.invalid')}</p><a class="btn" href="/signup${qs}">${t('sup.send')}</a></div>`);
}

function choosePage(lang, switcher, data) {
  const t = tr(lang);
  const day = d => { try { return new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')); } catch (e) { return d; } };
  const option = o => {
    const nums = []; for (let n = 0; n <= o.max; n++) nums.push(`<option${n === o.qty ? ' selected' : ''}>${n}</option>`);
    const full = o.left === 0 && o.qty === 0;
    return `<div class="card option"><h2>${esc(o.name)}</h2>
      ${o.entries.map(e => `<div class="where">🕒 ${esc(day(e.day))} ${esc(e.starts)}${e.ends ? '–' + esc(e.ends) : ''}${e.location ? ' · 📍 ' + esc(e.location) : ''}</div>`).join('')}
      ${o.description ? `<p>${esc(o.description)}</p>` : ''}
      <div class="row">${o.price > 0 ? `<b>${esc(currency.fmt(o.price))}</b>` : ''}${o.left !== null ? `<span class="pill${o.left === 0 ? ' full' : ''}">${o.left === 0 ? t('sch.full') : t('sch.left', { n: o.left })}</span>` : ''}
      <select data-id="${esc(o.id)}" aria-label="${esc(o.name)}"${o.closed || full ? ' disabled' : ''}>${nums.join('')}</select></div></div>`;
  };
  return shell(lang, switcher, `
<p class="who">${esc(data.name)} · ${esc(data.callsign)}</p>
${data.options.length ? `<p>${t('sup.intro')}</p>${data.options.map(option).join('')}
<p class="total">${t('sup.total', { amount: currency.fmt(data.total) })}</p>
<button type="button" id="go">${t('sup.confirm')}</button><p id="msg" role="status"></p>` : `<div class="card"><p>${t('sup.none')}</p></div>`}`,
  data.options.length ? `var done=${i18n.safeJson(i18n.t(lang, 'sup.done'))};
document.getElementById('go').addEventListener('click',function(){var b=this,m=document.getElementById('msg'),items={};b.disabled=true;
[].forEach.call(document.querySelectorAll('select[data-id]'),function(s){if(!s.disabled)items[s.getAttribute('data-id')]=parseInt(s.value,10)});
fetch(location.pathname+location.search,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:items})})
.then(function(r){return r.json()}).then(function(r){if(!r.success){b.disabled=false;m.textContent=r.error||'Error';return}
m.textContent=done;setTimeout(function(){location.reload()},2500)}).catch(function(){b.disabled=false;m.textContent='Error'})});` : '');
}

module.exports = { requestPage, invalidPage, choosePage };
