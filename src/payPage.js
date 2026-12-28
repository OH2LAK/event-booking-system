'use strict';
// The guest's payment page: what is owed, to whom, and the ways the organizer has set up.
const { CONFIG } = require('./config');
const i18n = require('./i18n');
const currency = require('./currency');
const theme = require('./theme');
const manual = require('./payments/manual');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function shell(lang, sw, title, body) {
  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} — ${esc(i18n.ev(lang, 'EVENT_NAME'))}</title>
<style>
:root{--accent:#b45309;--ink:#1f2933;--muted:#57606a;--line:#d0d7de}
*{box-sizing:border-box}body{margin:0;background:#f4f6f8;color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:560px;margin:0 auto;padding:1.5rem 1rem 3rem}h1{font-size:1.5rem;margin:.3rem 0}h2{font-size:1.05rem;margin:0 0 .5rem}
.card{background:#fff;border:1.5px solid var(--line);border-radius:10px;padding:1rem 1.2rem;margin-top:1rem}
.sum{font-size:2rem;font-weight:800;color:var(--accent)}.muted{color:var(--muted);font-size:.85rem}
.ok{border-color:#1a7f37;background:#ecfdf3}.warn{border-color:#b45309;background:#fffbeb}
button.go,a.go{display:block;width:100%;text-align:center;padding:.8rem;border:0;border-radius:8px;background:var(--accent);color:#fff;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
dl{display:grid;grid-template-columns:auto 1fr;gap:.25rem .9rem;margin:.3rem 0}dt{color:var(--muted)}dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.qr{max-width:220px;background:#fff}.qr svg{width:100%;height:auto}
</style><style>${theme.plain()}</style></head><body><div class="wrap">${sw}${body}</div></body></html>`;
}

function invalid(lang, sw) {
  const t = k => esc(i18n.t(lang, k));
  return shell(lang, sw, i18n.t(lang, 'pay.title'), `<h1>${t('pay.title')}</h1><div class="card warn">${t('pay.invalid')}</div>`);
}

function row(label, value) { return `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`; }

function manualCards(lang, d, amountText) {
  const t = (k, v) => i18n.t(lang, k, v);
  const m = d.manual;
  const b = d.subj.booking;
  const message = `${CONFIG.EVENT_SHORT} ${b.booking_ref}`;
  const cards = [];
  if (m.iban) {
    const reference = manual.rfReference(b.seq);
    const qr = d.currency === 'EUR' && d.due <= 999999999 ? manual.epcQr({ holder: m.holder || '', iban: m.iban, bic: m.bic, amount: d.due, reference }) : '';
    cards.push(`<h2>${esc(t('pay.bank'))}</h2><dl>${row(t('pay.receiver'), m.holder || '')}${row('IBAN', m.iban.replace(/(.{4})/g, '$1 ').trim())}${m.bic ? row('BIC', m.bic) : ''}${row(t('pay.amount'), amountText)}${row(t('pay.reference'), reference.replace(/(.{4})/g, '$1 ').trim())}</dl>`
      + (qr ? `<div class="qr">${qr}</div><div class="muted">${esc(t('pay.qrHint'))}</div>` : ''));
  }
  const simple = [['mobilepay', 'MobilePay'], ['swish', 'Swish']];
  simple.forEach(([k, name]) => {
    if (m[k]) cards.push(`<h2>${name}</h2><dl>${row(t('pay.number'), m[k])}${row(t('pay.amount'), amountText)}${row(t('pay.message'), message)}</dl>`);
  });
  manual.FIELDS.filter(f => f.url && m[f.key]).forEach(f => {
    const name = { paypalme: 'PayPal.me', venmo: 'Venmo', revolut: 'Revolut' }[f.key];
    cards.push(`<h2>${name}</h2><dl>${row(t('pay.amount'), amountText)}${row(t('pay.message'), message)}</dl><a class="go" rel="noopener noreferrer" target="_blank" href="${esc(f.url(m[f.key]))}">${esc(t('pay.openApp', { name }))}</a>`);
  });
  return cards;
}

function page(lang, sw, d) {
  const t = (k, v) => i18n.t(lang, k, v);
  const b = d.subj.booking;
  const amount = d.subj.test ? '' : currency.fmt(d.due);
  let body = `<h1>${esc(t('pay.title'))}</h1><div class="muted">${esc(i18n.ev(lang, 'EVENT_NAME'))}</div>`;
  if (d.notice === 'ok') body += `<div class="card ok"><strong>${esc(t('pay.thanks'))}</strong></div>`;
  if (d.notice === 'pending') body += `<div class="card warn">${esc(t('pay.pending'))}</div>`;

  if (d.subj.test) {
    body += `<div class="card warn"><strong>Test payment (organizer only).</strong> No real money moves and no booking is changed. Use the test cards or the sandbox buyer account of your provider.</div>`;
  } else {
    body += `<div class="card"><dl>${row(t('pay.booking'), b.booking_ref)}${row(t('pay.name'), b.name)}</dl>`
      + (d.due > 0 ? `<div class="muted">${esc(t('pay.due'))}</div><div class="sum">${esc(amount)}</div><div class="muted">${esc(t('pay.toOrganizer', { name: i18n.ev(lang, 'ORGANIZER') }))}</div>`
        : `<strong>${esc(t('pay.nothing'))}</strong>`) + '</div>';
    if (d.due <= 0) return shell(lang, sw, t('pay.title'), body);
  }

  if (d.online.stripe) body += `<div class="card"><form method="post" action="/pay/${esc(d.token)}/stripe"><button class="go" type="submit">${esc(t('pay.online'))}</button></form><div class="muted">${esc(t('pay.via', { name: 'Stripe' }))}</div></div>`;
  d.online.hosted.forEach(h => {
    body += `<div class="card"><form method="post" action="/pay/${esc(d.token)}/${esc(h.id)}"><button class="go" type="submit">${esc(t('pay.online'))}</button></form><div class="muted">${esc(t('pay.via', { name: h.name }))}</div></div>`;
  });
  if (d.online.paypal) {
    const src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(d.paypalClientId) + '&currency=' + encodeURIComponent(d.currency) + '&enable-funding=venmo&components=buttons';
    body += `<div class="card"><div id="pp"></div><div id="pp-msg" class="muted"></div><div class="muted">${esc(t('pay.via', { name: 'PayPal' }))}</div></div>
<script src="${esc(src)}"></script>
<script>
(function(){
  var base=${JSON.stringify('/pay/' + d.token + '/paypal')}, msg=document.getElementById('pp-msg'), fail=${JSON.stringify(t('pay.failed')).replace(/</g, '\\u003c')};
  if(!window.paypal){ msg.textContent=fail; return; }
  function post(u){ return fetch(u,{method:'POST'}).then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error); return j; }); }); }
  paypal.Buttons({
    createOrder:function(){ return post(base).then(function(j){ return j.id; }); },
    onApprove:function(data){ return post(base+'/'+encodeURIComponent(data.orderID)).then(function(j){ if(j.paid) location.href=location.pathname+'?paid=1'; else msg.textContent=fail; }); },
    onError:function(){ msg.textContent=fail; }
  }).render('#pp');
})();
</script>`;
  }
  if (!d.subj.test) {
    const cards = manualCards(lang, d, amount);
    if (cards.length) body += cards.map(c => `<div class="card">${c}</div>`).join('') + `<div class="muted" style="margin-top:.6rem">${esc(t('pay.manualNote'))}</div>`;
    const info = i18n.ev(lang, 'PAYMENT_INFO');
    if (info) body += `<div class="card" style="white-space:pre-line">${esc(info)}</div>`;
  } else if (!d.online.stripe && !d.online.paypal && !d.online.hosted.length) body += '<div class="card">No account with test keys is connected.</div>';
  return shell(lang, sw, t('pay.title'), body);
}

module.exports = { page, invalid };
