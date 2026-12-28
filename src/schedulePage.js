'use strict';
// Public programme page (/program): the entries grouped by day, in time order.
const { CONFIG } = require('./config');
const i18n = require('./i18n');
const theme = require('./theme');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function dayName(day, lang) {
  try { return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z')); }
  catch (e) { return day; }
}

function buildSchedulePage(lang, switcher, items) {
  const t = (k, v) => esc(i18n.t(lang, k, v));
  const qs = i18n.qsLang(lang) ? '?' + i18n.qsLang(lang) : '';
  const name = i18n.ev(lang, 'EVENT_NAME');
  // Calendar subscription: the same feed as the download, which calendar apps re-read so later changes show up
  const feed = String(CONFIG.FRIENDLY_URL || '').replace(/\/+$/, '') + '/program.ics' + qs;
  const webcal = feed.replace(/^https?:/i, 'webcal:');
  const calendar = `<p class="ics"><a href="${esc(webcal)}">🔔 ${t('sch.subscribe')}</a> &nbsp; <a href="/program.ics${qs}">📅 ${t('sch.ics')}</a></p>
<p class="ics feed">${t('sch.subHelp')}<br><code>${esc(feed)}</code></p>`;
  const entry = i => {
    let places = '';
    if (i.signUp) {
      if (i.left === 0) places = `<span class="pill full">${t('sch.full')}</span>`;
      else {
        if (i.left !== null) places = `<span class="pill">${t('sch.left', { n: i.left })}</span>`;
        if (i.canBook) places += ` <a class="book" href="/signup${qs}">${t('sch.book')}</a>`;
      }
    } else if (i.seats) places = `<span class="pill">${t('sch.seats', { n: i.seats })}</span>`;
    return `<li class="item"><div class="time">${esc(i.starts)}${i.ends ? `<small>${esc(i.ends)}</small>` : ''}</div>
      <div class="what"><h3>${esc(i.title)}</h3>
      ${i.location ? `<div class="where">📍 ${esc(i.location)}</div>` : ''}${i.speaker ? `<div class="who">🎤 ${esc(i.speaker)}</div>` : ''}
      ${i.body ? `<p>${esc(i.body).replace(/\n/g, '<br>')}</p>` : ''}${places ? `<div class="places">${places}</div>` : ''}</div></li>`;
  };
  const days = [...new Set(items.map(i => i.day))];
  const body = days.map(d => `<section><h2>${esc(dayName(d, lang))}</h2><ol>${items.filter(i => i.day === d).map(entry).join('')}</ol></section>`).join('');

  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t('sch.title')} — ${esc(name)}</title>
<style>${theme.programme()}</style></head><body><div class="wrap">
${switcher || ''}
<a class="back" href="/${qs}">${t('pub.back')}</a>
<header class="header"><div class="header-badge">${t('sch.title')}</div><h1 class="event-name">${esc(name)}</h1>
<div class="sub">${esc([i18n.ev(lang, 'DATES_TEXT'), i18n.ev(lang, 'LOCATION')].filter(Boolean).join(' · '))}</div></header>
${items.length ? `${calendar}${body}` : `<p class="empty">${t('sch.empty')}</p>`}
${items.some(i => i.signUp) ? `<p class="ics"><a href="/signup${qs}">${t('sup.manage')}</a></p>` : ''}
</div></body></html>`;
}

module.exports = { buildSchedulePage };
