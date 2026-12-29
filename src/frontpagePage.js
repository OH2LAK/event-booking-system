'use strict';
// The event front page (/): name, dates and welcome text, highlights, pictures, exhibitors and partners.
// Booking itself lives at /book. Server-rendered, no framework; the only script keeps the language list on one line.
const { CONFIG } = require('./config');
const moderation = require('./moderation');
const i18n = require('./i18n');
const modules = require('./modules');
const onsite = require('./onsite');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const paras = s => String(s || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('');
const media = id => '/media/' + parseInt(id, 10);

function registrationOpen(settings) {
  if (!settings || !settings.REGISTRATION_OPEN) return false;
  const c = settings.REGISTRATION_CLOSES;
  return !(c && new Date() > new Date(c + 'T23:59:59'));
}

const CSS = `
:root{--ink:#10303a;--muted:#4b6a73;--teal:#0fb5ae;--sky:#3aa7ff;--sun:#ffc43d;--violet:#7c5cff;--coral:ACCENT;--bg:#f2fbf9;--card:#fff;--line:#d3ece8}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.6 ui-rounded,"SF Pro Rounded","Nunito","Quicksand",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}img{max-width:100%}
.wrap{max-width:1080px;margin:0 auto;padding:0 1.25rem}.narrow{max-width:720px}
.top{position:absolute;top:.7rem;right:.9rem;left:.9rem;z-index:3;display:flex;justify-content:flex-end}
.top .lang-switch{background:rgba(255,255,255,.92);border-radius:999px;padding:.15rem .9rem!important;max-width:100%;color:var(--ink)}
.hero{position:relative;color:#fff;text-align:center;padding:5.5rem 0 7rem;overflow:hidden;background:linear-gradient(135deg,var(--teal) 0%,var(--sky) 55%,var(--violet) 100%)}
.hero.img{background:linear-gradient(180deg,rgba(16,48,58,.30),rgba(16,48,58,.62)),var(--hero) center/cover no-repeat}
.hero:not(.img)::before{content:"";position:absolute;width:340px;height:340px;border-radius:50%;background:var(--sun);opacity:.95;top:-120px;right:-80px}
.hero:not(.img)::after{content:"";position:absolute;width:260px;height:260px;border-radius:50%;background:var(--coral);opacity:.85;bottom:-120px;left:-70px}
.hero .wrap{position:relative;z-index:2}
.eyebrow{display:inline-block;background:rgba(255,255,255,.22);border-radius:999px;padding:.25rem 1rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:.8rem}
.hero h1{font-size:clamp(2.4rem,8vw,5rem);line-height:1.04;margin:.8rem 0 .4rem;font-weight:900;text-shadow:0 3px 18px rgba(0,0,0,.18);overflow-wrap:anywhere}
.tag{font-size:clamp(1.15rem,3.2vw,1.7rem);font-weight:700;margin:.2rem auto 1.2rem;max-width:760px}
.facts{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;margin:1.2rem 0 1.8rem}
.facts span{background:rgba(255,255,255,.24);backdrop-filter:blur(3px);border-radius:999px;padding:.4rem 1.1rem;font-weight:800}
.cta{display:flex;flex-wrap:wrap;gap:.8rem;justify-content:center}
.btn{display:inline-block;text-decoration:none;background:var(--coral);color:#fff;font-weight:900;border-radius:999px;padding:.9rem 2rem;font-size:1.1rem;box-shadow:0 6px 0 rgba(0,0,0,.16);transition:transform .12s}
.btn:hover{transform:translateY(-2px)}.btn:focus-visible,a:focus-visible{outline:4px solid var(--sun);outline-offset:3px}
.btn.ghost{background:#fff;color:var(--ink)}.closed{display:inline-block;background:#fff;color:var(--ink);border-radius:999px;padding:.5rem 1.3rem;font-weight:800;margin-top:.8rem}
.wave{position:absolute;bottom:-1px;left:0;width:100%;height:70px;display:block;z-index:2}
.notice{background:var(--sun);color:#3b2d00;text-align:center;font-weight:800;padding:.7rem 1rem}
section.block{padding:3.2rem 0 1rem}
h2{font-size:clamp(1.6rem,4.4vw,2.4rem);line-height:1.15;margin:0 0 1.2rem;font-weight:900;text-align:center}
h2::after{content:"";display:block;width:70px;height:7px;border-radius:9px;margin:.55rem auto 0;background:linear-gradient(90deg,var(--teal),var(--sun),var(--coral))}
.info{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:1rem;margin-top:-1.2rem;position:relative;z-index:4}
.info div{background:var(--card);border-radius:20px;padding:1rem 1.3rem;box-shadow:0 8px 24px rgba(16,48,58,.09);border-top:7px solid var(--teal)}
.info div:nth-child(2){border-color:var(--coral)}.info div:nth-child(3){border-color:var(--sun)}.info div:nth-child(4){border-color:var(--violet)}
.info small{display:block;color:var(--muted);font-weight:800;text-transform:uppercase;letter-spacing:.07em;font-size:.75rem}.info b{font-size:1.1rem}
.prose{font-size:1.18rem}.prose p{margin:0 0 1rem}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:1.3rem}
.card{background:var(--card);border-radius:22px;overflow:hidden;box-shadow:0 8px 24px rgba(16,48,58,.09);display:flex;flex-direction:column}
.card .ph{aspect-ratio:16/10;background:linear-gradient(135deg,var(--sun),var(--coral));display:flex;align-items:center;justify-content:center;font-size:3rem}
.card .ph img{width:100%;height:100%;object-fit:cover;display:block}
.card .bd{padding:1rem 1.2rem 1.3rem}.card h3{margin:.1rem 0 .3rem;font-size:1.3rem;line-height:1.2}.card p{margin:0;color:var(--muted);font-size:1rem}
.when{display:inline-block;background:var(--sun);color:#3b2d00;border-radius:999px;font-weight:900;font-size:.8rem;padding:.12rem .75rem;margin-bottom:.4rem}
.gal{display:flex;flex-wrap:wrap;justify-content:center;gap:.8rem}.gal a{flex:1 1 200px;max-width:300px}
.gal a{display:block}.gal a{border-radius:18px;overflow:hidden;aspect-ratio:4/3;background:var(--line)}.gal img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .25s}.gal a:hover img{transform:scale(1.06)}
.lb{display:none;position:fixed;inset:0;background:rgba(10,30,36,.92);z-index:60;align-items:center;justify-content:center;padding:1rem}.lb:target{display:flex}
.lb img{max-width:100%;max-height:100%;border-radius:14px}.lb .x{position:absolute;inset:0}.lb .c{position:absolute;top:.8rem;right:1.2rem;color:#fff;font-size:2.4rem;font-weight:900;text-decoration:none;z-index:2}
.chips{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center}.chip{background:var(--card);border:2px solid var(--line);border-radius:999px;padding:.35rem 1rem;font-weight:700}.chip small{color:var(--muted);font-weight:600}
.lead{text-align:center;color:var(--muted);margin:-.6rem 0 1.2rem}
.partners{padding-bottom:3rem}.tier{display:flex;flex-wrap:wrap;gap:1rem;justify-content:center;align-items:stretch;margin-bottom:1.2rem}
.p{background:var(--card);border-radius:20px;box-shadow:0 6px 18px rgba(16,48,58,.08);padding:1rem 1.2rem;text-align:center;text-decoration:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4rem}
.p img{max-width:100%;object-fit:contain}.p b{font-size:1.05rem}.p span{color:var(--muted);font-size:.9rem}
.p.gold{flex:1 1 320px;max-width:480px;padding:1.6rem;border:4px solid var(--sun)}.p.gold img{max-height:130px}
.p.silver{flex:1 1 220px;max-width:300px;border:3px solid var(--line)}.p.silver img{max-height:80px}
.p.standard{flex:0 1 170px;padding:.7rem}.p.standard img{max-height:50px}
a.p:hover{transform:translateY(-3px)}
footer{background:var(--ink);color:#d9f2ee;padding:2rem 0;text-align:center;font-size:.95rem}footer a{color:#fff;font-weight:700}
@media (max-width:600px){.hero{padding:4.8rem 0 6rem}.btn{width:100%;text-align:center}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;

function buildFrontPage(lang, switcher, settings, data) {
  const t = k => esc(i18n.t(lang, k));
  const ev = k => i18n.ev(lang, k);
  const accent = /^#[0-9a-fA-F]{6}$/.test(CONFIG.ACCENT_COLOR || '') && CONFIG.ACCENT_COLOR.toLowerCase() !== '#b45309' ? CONFIG.ACCENT_COLOR : '#ff6b5b';
  const qs = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  const qsAnd = i18n.qsLang(lang) ? '&' + i18n.qsLang(lang) : '';
  const heroId = parseInt(CONFIG.HERO_IMAGE, 10) || 0;
  const name = ev('EVENT_NAME'), tagline = ev('TAGLINE'), welcome = ev('WELCOME_TEXT');
  const open = registrationOpen(settings);
  const announcement = settings && settings.ANNOUNCEMENT ? i18n.localizedSettings(lang, settings).ANNOUNCEMENT : '';
  const home = CONFIG.HOME_URL ? `<a href="${esc(CONFIG.HOME_URL)}">${esc(ev('HOME_LABEL') || CONFIG.HOME_URL)}</a>` : '';

  const info = [
    [t('fp.when'), ev('DATES_TEXT')], [t('fp.where'), ev('LOCATION')],
  ];
  if (modules.on('ROOMS') && (CONFIG.CHECKIN_TIME || CONFIG.CHECKOUT_TIME)) info.push([t('fp.checkInOut'), [ev('CHECKIN_TIME'), ev('CHECKOUT_TIME')].filter(Boolean).join(' · ')]);
  const infoHtml = info.filter(x => x[1]).map(x => `<div><small>${x[0]}</small><b>${esc(x[1])}</b></div>`).join('');

  const cards = (data.highlights || []).map(h => `<article class="card"><div class="ph">${h.imageId ? `<img src="${media(h.imageId)}" alt="" loading="lazy">` : '✨'}</div>
    <div class="bd">${h.when ? `<span class="when">${esc(h.when)}</span>` : ''}<h3>${esc(h.title)}</h3>${h.body ? `<p>${esc(h.body).replace(/\n/g, '<br>')}</p>` : ''}</div></article>`).join('');
  const gallery = (data.gallery || []).map(g => `<a href="#photo-${g.id}" aria-label="${esc(g.title || t('fp.gallery'))}"><img src="${media(g.imageId)}" alt="${esc(g.title)}" loading="lazy"></a>`).join('');
  const boxes = (data.gallery || []).map(g => `<div class="lb" id="photo-${g.id}"><a class="x" href="#gallery" aria-label="Close"></a><img src="${media(g.imageId)}" alt="${esc(g.title)}"><a class="c" href="#gallery" aria-label="Close">&times;</a></div>`).join('');
  const exhibitors = (data.exhibitors || []).map(x => `<span class="chip">${esc(x.name)}${x.note ? ` <small>· ${esc(x.note)}</small>` : ''}</span>`).join('');
  const partnerHtml = tier => (data.partners || []).filter(p => p.tier === tier).map(p => {
    const inner = (p.imageId ? `<img src="${media(p.imageId)}" alt="${esc(p.name)}" loading="lazy">` : `<b>${esc(p.name)}</b>`)
      + (p.imageId && tier !== 'standard' ? `<b>${esc(p.name)}</b>` : '') + (p.blurb && tier !== 'standard' ? `<span>${esc(p.blurb)}</span>` : '');
    return p.url ? `<a class="p ${tier}" href="${esc(p.url)}" target="_blank" rel="noopener sponsored" title="${esc(p.name)}">${inner}</a>` : `<div class="p ${tier}">${inner}</div>`;
  }).join('');
  const tiers = ['gold', 'silver', 'standard'].map(k => partnerHtml(k) ? `<div class="tier">${partnerHtml(k)}</div>` : '').join('');

  const help = Object.assign(onsite.info(lang), { next: data.upNext });
  const ogImage = heroId ? `<meta property="og:image" content="${esc(String(CONFIG.FRIENDLY_URL || '').replace(/\/+$/, '') + media(heroId))}">` : '';
  const contact = CONFIG.REPLY_TO_EMAIL ? `<a href="mailto:${esc(CONFIG.REPLY_TO_EMAIL)}">${esc(CONFIG.REPLY_TO_EMAIL)}</a>` : '';
  const foot = [esc(ev('ORGANIZER')), contact, `<a href="/privacy${qs}">${t('fp.privacy')}</a>`, home,
    moderation.reportUrl() ? `<a href="${esc(moderation.reportUrl())}">${t('fp.report')}</a>` : ''].filter(Boolean).join(' &nbsp;·&nbsp; ');

  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title><meta name="description" content="${esc(tagline || [ev('DATES_TEXT'), ev('LOCATION')].filter(Boolean).join(' · '))}">
<meta property="og:title" content="${esc(name)}"><meta property="og:description" content="${esc(tagline || ev('DATES_TEXT'))}"><meta property="og:type" content="website">${ogImage}
<style>${CSS.replace('ACCENT', accent)}${onsite.CSS}${heroId ? '' : ''}</style></head><body>
${announcement ? `<div class="notice">${esc(announcement)}</div>` : ''}
<header class="hero${heroId ? ' img' : ''}${help.radio || help.next ? ' has-side' : ''}"${heroId ? ` style="--hero:url('${media(heroId)}')"` : ''}>
  ${switcher ? `<div class="top">${switcher}</div>` : ''}
  ${onsite.radio(lang, help, 'side')}${onsite.upNext(lang, help, 'side')}
  <div class="wrap">
    <span class="eyebrow">${esc(ev('ORGANIZER'))}</span>
    <h1>${esc(name)}</h1>
    ${tagline ? `<p class="tag">${esc(tagline)}</p>` : ''}
    <div class="facts">${ev('DATES_TEXT') ? `<span>📅 ${esc(ev('DATES_TEXT'))}</span>` : ''}${ev('LOCATION') ? `<span>📍 ${esc(ev('LOCATION'))}</span>` : ''}</div>
    <div class="cta"><a class="btn" href="/book${qs}">${t('fp.cta')}</a><a class="btn ghost" href="/book?public=1${qsAnd}">${t('fp.whoComing')}</a>${data.programme ? `<a class="btn ghost" href="/program${qs}">${t('sch.title')}</a>` : ''}</div>
    ${open ? '' : `<div class="closed">${t('fp.regClosed')}</div>`}
  </div>
  <svg class="wave" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0,40 C240,80 480,0 720,30 C960,60 1200,70 1440,20 L1440,70 L0,70 Z" fill="#f2fbf9"/></svg>
</header>
<main>
${infoHtml ? `<div class="wrap"><div class="info">${infoHtml}</div></div>` : ''}
${onsite.block(lang, help)}
${welcome ? `<section class="block"><div class="wrap narrow prose">${paras(welcome)}</div></section>` : ''}
${cards ? `<section class="block" id="highlights"><div class="wrap"><h2>${t('fp.highlights')}</h2><div class="cards">${cards}</div></div></section>` : ''}
${gallery ? `<section class="block" id="gallery"><div class="wrap"><h2>${t('fp.gallery')}</h2><div class="gal">${gallery}</div></div></section>${boxes}` : ''}
${exhibitors ? `<section class="block" id="exhibitors"><div class="wrap"><h2>${t('fp.exhibitors')}</h2><p class="lead">${t('fp.exhibitorsLead')}</p><div class="chips">${exhibitors}</div></div></section>` : ''}
${tiers ? `<section class="block partners" id="partners"><div class="wrap"><h2>${t('fp.partners')}</h2>${tiers}</div></section>` : ''}
</main>
<footer><div class="wrap">${foot}</div></footer>
${i18n.FIT_SCRIPT}
</body></html>`;
}

module.exports = { buildFrontPage, registrationOpen };
