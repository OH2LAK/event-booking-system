'use strict';
// Report & check-in tool (hotel list, check-in desk, summary, printable slips, CSV).
// English is the base language. The views can be shown in any language enabled for the event (?lang=xx), and the
// confirmation slip is printed in English plus the chosen language, or else the language the guest booked in.
// Reads the same PostgreSQL database and shares the admin session cookie with the booking admin panel.
const { CONFIG, VERSION } = require('./config');
const cur = require('./currency');
const i18n = require('./i18n');

const esc_ = s => String(s === null || s === undefined ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// English is always offered, then the languages enabled for the event
const languages = () => Array.from(new Set(['en'].concat(i18n.enabledCodes())));
const pickLang = x => { const l = String(x || '').toLowerCase(); return languages().includes(l) ? l : 'en'; };

let RC = null;
// Event texts (room descriptions, day labels, meals ...) in one language
function texts_(lang) {
  const st = i18n.localizedStructure(lang);
  return {
    lang,
    location: i18n.ev(lang, 'LOCATION'), dates: i18n.ev(lang, 'DATES_TEXT'), eventName: i18n.ev(lang, 'EVENT_NAME'),
    checkin: i18n.ev(lang, 'CHECKIN_TIME'), checkout: i18n.ev(lang, 'CHECKOUT_TIME'), organizer: i18n.ev(lang, 'ORGANIZER'),
    days: st.days, extras: st.extraNights, meals: (st.package && st.package.includes) || [],
    rooms: i18n.localizedRooms(lang).reduce((o, r) => { o[r.id] = String(r.note_en || r.id).replace(/ \(stairs only\)/, ''); return o; }, {}),
  };
}
// Rebuild the view configuration from the current settings (call right before rendering).
function setRC(settings, lang) {
  const L = pickLang(lang);
  RC = {
    lang: L, X: texts_(L),
    ROOMS: CONFIG.ROOMS.map(r => ({ id: r.id, persons: r.persons, price: settings.ROOM_PRICES[r.id] })),
    FULL_BOARD_PRICE: settings.FULL_BOARD_PRICE,
    MEETING_FEE_WEEKEND: settings.MEETING_FEE_WEEKEND,
    MEETING_FEE_DAY: settings.MEETING_FEE_DAY,
    CAMPER_PRICE: settings.CAMPER_VAN_PRICE_PER_NIGHT * CONFIG.CAMPING_NIGHTS,
    TENT_PRICE: settings.TENT_PRICE_WEEKEND,
    CORE_NIGHTS: CONFIG.STRUCTURE.coreNights,
    PER_NIGHT: CONFIG.STRUCTURE.accommodation === 'per_night',
    DAYS: CONFIG.STRUCTURE.days,
    EXTRAS: CONFIG.STRUCTURE.extraNights,
    PACKAGE: CONFIG.STRUCTURE.package.enabled,
  };
}

// Interface text in the language of the view, HTML-escaped
const T = (key, vars) => esc_(i18n.t(RC.lang, 'rep.' + key, vars));
const js_ = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/"/g, '&quot;');

function fmtNow_(pattern) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.TZ_NAME || 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(p => [p.type, p.value]));
  return pattern.replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
    .replace('HH', parts.hour).replace('mm', parts.minute);
}

var BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#1f2937;background:#f9fafb}
.page{max-width:1200px;margin:0 auto;padding:1.5rem}
h1{font-size:1.3rem;margin-bottom:0.2rem}
h2{font-size:1rem;font-weight:700;margin:1.25rem 0 0.5rem;padding-bottom:0.3rem;border-bottom:2px solid #e5e7eb;color:#374151}
.meta{font-size:0.78rem;color:#6b7280;margin-bottom:1rem}
.toolbar{display:flex;gap:0.5rem;margin-bottom:1.25rem;flex-wrap:wrap;align-items:center}
.ts{font-size:0.75rem;color:#9ca3af;margin-left:auto}
.btn{padding:0.35rem 0.85rem;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.8rem;text-decoration:none;color:#374151;white-space:nowrap;display:inline-block}
.btn:hover{background:#f3f4f6}
.btn-active{background:#1d4ed8;color:#fff;border-color:#1d4ed8}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;margin-bottom:1rem}
th{background:#f3f4f6;font-weight:600;text-align:left;padding:0.4rem 0.6rem;border-bottom:1px solid #e5e7eb;white-space:nowrap;font-size:0.78rem}
td{padding:0.32rem 0.6rem;border-bottom:1px solid #f3f4f6;vertical-align:middle;font-size:0.8rem}
tr:last-child td{border-bottom:none}
.num{text-align:right;font-family:monospace}
.bold{font-weight:700}
.joiner td{background:#fafafa;color:#6b7280}
.joiner td:first-child{padding-left:1.5rem}
.attention td{background:#fffbeb!important}
.cards{display:flex;flex-wrap:wrap;gap:0.75rem;margin-bottom:1rem}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:6px;padding:0.7rem 1rem;min-width:120px}
.card .lbl{font-size:0.7rem;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em}
.card .val{font-size:1.35rem;font-weight:700}
.card .sub{font-size:0.72rem;color:#9ca3af}
.badge{display:inline-block;font-size:0.68rem;font-weight:700;padding:1px 5px;border-radius:3px;vertical-align:middle;margin-left:3px}
.badge-staff{background:#ede9fe;color:#6d28d9}
.badge-attn{background:#fef3c7;color:#92400e}
.infobox{background:#eff6ff;border:1px solid #bfdbfe;border-radius:4px;padding:0.5rem 0.75rem;margin-bottom:0.75rem;font-size:0.8rem;color:#1e40af}
@media print{
  body{background:#fff;font-size:11px}
  .no-print{display:none!important}
  .print-only{display:block!important}
  .page{padding:0;max-width:100%}
  table{font-size:10px}
  .print-break{page-break-after:always}
}`;

function calcPrices_(r) {
  var acc = 0, meals = 0, fee = 0;
  var rc = RC.ROOMS.find(function(x) { return x.id === r.roomId; });
  if (r.type === 'room' || r.type === 'singlebed') {
    if (r.isPrimary && rc) acc = rc.price / rc.persons * (RC.PER_NIGHT && r.nights.length ? r.nights.length / RC.CORE_NIGHTS : 1);
    if (r.isPrimary && rc && r.extraNights.length) acc += r.extraNights.length * (rc.price / RC.CORE_NIGHTS / rc.persons);
    fee = RC.MEETING_FEE_WEEKEND;
  } else if (r.type === 'camper') {
    if (r.isPrimary) acc = RC.CAMPER_PRICE;
    fee = RC.MEETING_FEE_WEEKEND;
  } else if (r.type === 'tent') {
    acc = RC.TENT_PRICE; fee = RC.MEETING_FEE_WEEKEND;
  } else if (r.type === 'dayvisitor') {
    fee = (r.visitorDays.length > 1 && r.visitorDays.length === RC.DAYS.length) ? RC.MEETING_FEE_WEEKEND : RC.MEETING_FEE_DAY * r.visitorDays.length;
  }
  if (r.fullBoard) meals = RC.FULL_BOARD_PRICE;
  // Optional extras are not part of the hotel bill, only of the guest's total
  var extras = (r.extras || []).reduce(function(s, a) { return s + a.qty * (a.unitPrice || 0); }, 0);
  return { accommodation: acc, meals: meals, hotelTotal: acc + meals, meetingFee: fee, extras: extras, total: acc + meals + fee + extras };
}

const url_ = q => '/report?lang=' + RC.lang + q;

function nav_(active, extra) {
  const tab = (v, lbl) => '<a href="' + url_('&view=' + v) + '" target="_top" class="btn' + (v === active ? ' btn-active' : '') + '">' + lbl + '</a>';
  const langs = languages();
  const picker = langs.length < 2 ? '' : '<select class="btn" aria-label="' + T('language') + '" onchange="location.href=\'/report?view=' + active + (extra || '') + '&lang=\'+this.value">'
    + langs.map(c => '<option value="' + c + '"' + (c === RC.lang ? ' selected' : '') + '>' + esc_((i18n.LANGS.find(x => x.code === c) || { name: c }).name) + '</option>').join('') + '</select>';
  return '<div class="toolbar">'
    + tab('hotel', '🏨 ' + T('hotelList')) + tab('checkin', '✅ ' + T('checkin')) + tab('summary', '📊 ' + T('summary'))
    + '<a href="' + url_('&fmt=csv') + '" class="btn" target="_top" title="' + T('csvTitle') + '">⬇ CSV</a>'
    + '<button class="btn" onclick="printPdf()" title="' + T('printTitle') + '">🖨 PDF</button>'
    + picker
    + '<span class="ts">' + fmtNow_('yyyy-MM-dd HH:mm') + '</span>'
    + '<button class="btn" onclick="fetch(\'/api/admin/logout\',{method:\'POST\'}).then(function(){window.top.location=\'/report\'})" title="Log out" style="color:#9ca3af">🔒</button>'
    + '</div>';
}

function wrap_(title, body, active, extra) {
  return '<!DOCTYPE html><html lang="' + RC.lang + '"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + esc_(CONFIG.EVENT_SHORT) + ' — ' + title + '</title>'
    + '<style>' + BASE_CSS + '</style>'
    + '<script>console.log("%c ' + esc_(CONFIG.EVENT_SHORT) + ' Report & Check-in %c v' + VERSION + ' ","background:#0f766e;color:#fff;font-weight:bold","background:#e5e7eb;color:#374151");</script>'
    + '</head><body><div class="page">'
    + '<h1>' + esc_(RC.X.eventName) + '</h1>'
    + '<div class="meta">' + esc_(RC.X.location) + ' · ' + esc_(RC.X.dates) + '</div>'
    + nav_(active, extra) + body + '</div>'
    + '<script>function printPdf(){'
    + 'var tip=document.createElement("div");'
    + 'tip.style="position:fixed;bottom:1rem;right:1rem;background:#1d4ed8;color:#fff;padding:0.75rem 1rem;border-radius:6px;font-size:0.85rem;z-index:9999;max-width:260px";'
    + 'tip.textContent=' + JSON.stringify(i18n.t(RC.lang, 'rep.printTip')).replace(/</g, '\\u003c') + ';'
    + 'document.body.appendChild(tip);'
    + 'setTimeout(function(){window.print();document.body.removeChild(tip);},600);'
    + '}</script>'
    + '</body></html>';
}

const dayLabels_ = (keys, X) => (X || RC.X).days.filter(d => keys.indexOf(d.key) >= 0).map(d => esc_(d.short));
function nightsText_(r, X) {
  if (!RC.PER_NIGHT || !r.nights.length) return '';
  return r.nights.map(k => { const d = (X || RC.X).days.find(x => x.key === k); return esc_(d ? d.short : k); }).join(' + ');
}
const extraLabels_ = (keys, X) => (X || RC.X).extras.filter(x => keys.indexOf(x.key) >= 0).map(x => esc_(x.label));
const mealLabel_ = r => r.fullBoard ? (RC.X.meals.map(l => '✓ ' + esc_(l)).join('<br>') || '✓') : '—';
const diet_ = r => r.dietary ? '<span style="color:#b45309">⚠ ' + r.dietary + '</span>' : '—';
const cs_ = c => '<strong style="font-family:monospace">' + c + '</strong>';
const th_ = (...keys) => '<thead><tr>' + keys.map(k => '<th>' + T(k) + '</th>').join('') + '</tr></thead>';
const person_ = r => '<td>' + r.name + '</td><td>' + r.country + '</td>';
const tail_ = r => '<td>' + mealLabel_(r) + '</td><td>' + diet_(r) + '</td>';

// The other people in the same room or camper van
function mates_(rows, r) {
  if (r.type !== 'room' && r.type !== 'camper') return [];
  if (r.isPrimary) return rows.filter(x => x.roomRef === r.bookingRef && x.bookingRef !== r.bookingRef);
  const pri = rows.find(x => x.bookingRef === r.roomRef);
  if (!pri) return [];
  return [pri].concat(rows.filter(x => x.roomRef === r.roomRef && x.bookingRef !== r.bookingRef && x.bookingRef !== pri.bookingRef));
}

function hotelView_(rows) {
  let body = '<h2>🏨 ' + T('hotelList') + '</h2><div class="infobox">' + T('hotelInfo') + '</div>';

  function roomTable(primaries) {
    let tRows = '';
    RC.ROOMS.forEach(rc => {
      const group = primaries.filter(p => p.roomId === rc.id).sort((a, b) => (parseInt(a.roomNumber) || 999) - (parseInt(b.roomNumber) || 999) || a.callsign.localeCompare(b.callsign));
      if (!group.length) return;
      tRows += '<tr style="background:#e0e7ff"><td colspan="6" style="font-weight:700;font-size:0.8rem;color:#3730a3;padding:0.35rem 0.6rem">'
        + '🏠 ' + esc_(RC.X.rooms[rc.id]) + ' (' + T('perRoom', { price: cur.fmt(rc.price), n: rc.persons }) + ')</td></tr>';
      group.forEach(p => {
        const joiners = rows.filter(r => r.roomRef === p.bookingRef && !r.isPrimary && r.type === 'room');
        [p].concat(joiners).forEach((r, i) => {
          const badges = (r.isOrganizer ? '<span class="badge badge-staff">👷</span>' : '') + (r.status === 'NEEDS_ATTENTION' ? '<span class="badge badge-attn">⚠</span>' : '');
          tRows += '<tr class="' + (i > 0 ? 'joiner' : '') + (r.status === 'NEEDS_ATTENTION' ? ' attention' : '') + '">'
            + '<td>' + (i > 0 ? '↳ ' : '') + cs_(r.callsign) + badges + '</td>' + person_(r)
            + '<td class="num" style="font-weight:700">' + (i === 0 ? (p.roomNumber || '<em style="color:#9ca3af">—</em>') : '') + '</td>'
            + tail_(r) + '</tr>';
        });
      });
    });
    return '<table>' + th_('callsign', 'name', 'country', 'roomNo', 'meals', 'dietary') + '<tbody>' + tRows + '</tbody></table>';
  }

  // Guests with the same extra nights are listed together
  const groups = {}; const order = [];
  rows.filter(r => r.type === 'room' && r.isPrimary).forEach(r => {
    const sig = r.extraNights.join('+') + (RC.PER_NIGHT && r.nights.length ? '|' + r.nights.join('+') : '');
    if (!groups[sig]) { groups[sig] = []; order.push(sig); }
    groups[sig].push(r);
  });
  order.sort((a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0));
  order.forEach(sig => {
    const list = groups[sig], parts = sig.split('|');
    const ex = parts[0] ? parts[0].split('+') : [], nt = parts[1] ? parts[1].split('+') : [];
    let title = ex.length ? '🌙 ' + T('extraNight') + ': ' + extraLabels_(ex).join(' + ') : '🏨 ' + (!sig && order.length > 1 ? T('guestsNoExtra') : T('staying'));
    if (nt.length) title += ' · ' + T('nights') + ': ' + dayLabels_(nt).join(' + ');
    body += '<h2>' + title + ' (' + T('roomsN', { n: list.length }) + ')</h2>' + roomTable(list);
  });

  const campers = rows.filter(r => r.type === 'camper' && r.isPrimary);
  if (campers.length) {
    body += '<h2>🚐 ' + T('camperSpots') + ' (' + campers.length + ')</h2><table>' + th_('callsign', 'name', 'country', 'bookingRef', 'meals', 'dietary') + '<tbody>';
    campers.forEach(p => {
      [p].concat(rows.filter(r => r.roomRef === p.bookingRef && !r.isPrimary && r.type === 'camper')).forEach((r, i) => {
        body += '<tr class="' + (i > 0 ? 'joiner' : '') + '"><td>' + (i > 0 ? '↳ ' : '🚐 ') + cs_(r.callsign) + '</td>' + person_(r)
          + '<td style="font-family:monospace;font-size:0.75rem">' + (i === 0 ? p.bookingRef : '') + '</td>' + tail_(r) + '</tr>';
      });
    });
    body += '</tbody></table>';
  }

  const tents = rows.filter(r => r.type === 'tent');
  if (tents.length) {
    body += '<h2>⛺ ' + T('tentGuests') + ' (' + tents.length + ')</h2><table>' + th_('callsign', 'name', 'country', 'meals', 'dietary') + '<tbody>'
      + tents.map(r => '<tr><td>' + cs_(r.callsign) + '</td>' + person_(r) + tail_(r) + '</tr>').join('') + '</tbody></table>';
  }

  // Vendors: spaces with the vendor's own description, and the names that get an entry ticket (the vendor's information is authoritative)
  const vds = rows.filter(r => r.type === 'vendor' || (r.tickets && r.tickets.length));
  if (vds.length) {
    body += '<h2>🛒 ' + T('vendors') + ' (' + vds.length + ')</h2><table>' + th_('callsign', 'contactPerson', 'spaces', 'ticketNames') + '<tbody>';
    vds.forEach(r => {
      const sp = (r.extras || []).map(a => esc_(a.name) + ' × ' + a.qty + (a.note ? ' (' + esc_(a.note) + ')' : '')).join('<br>');
      body += '<tr><td>' + cs_(r.callsign) + '</td><td>' + r.name + (r.company ? '<br><strong>' + esc_(r.company) + '</strong>' : '') + '</td><td>' + sp + '</td><td>' + (r.tickets || []).map(esc_).join(', ') + '</td></tr>';
    });
    body += '</tbody></table>';
  }

  const dvs = rows.filter(r => r.type === 'dayvisitor');
  if (dvs.length) {
    body += '<h2>🎫 ' + T('dayVisitors') + ' (' + dvs.length + ')</h2><table>' + th_('callsign', 'name', 'country', 'days', 'meals', 'dietary') + '<tbody>'
      + dvs.map(r => '<tr><td>' + cs_(r.callsign) + '</td>' + person_(r) + '<td>' + dayLabels_(r.visitorDays).join(' + ') + '</td>' + tail_(r) + '</tr>').join('') + '</tbody></table>';
  }

  body += '<h2>🍽 ' + T('mealCounts') + '</h2><table style="max-width:380px">' + th_('meal', 'qty') + '<tbody>'
    + '<tr><td>' + T('packages') + '</td><td class="num bold">' + rows.filter(r => r.fullBoard).length + '</td></tr>'
    + RC.X.extras.map(x => '<tr><td>' + T('extraNight') + ': ' + esc_(x.label) + '</td><td class="num">' + rows.filter(r => r.extraNights.indexOf(x.key) >= 0).length + '</td></tr>').join('')
    + '</tbody></table>';

  const totals = {};
  rows.forEach(r => (r.extras || []).forEach(a => { totals[a.name] = (totals[a.name] || 0) + a.qty; }));
  if (Object.keys(totals).length) {
    body += '<h2>' + T('extras') + '</h2><table style="max-width:380px">' + th_('extra', 'qty') + '<tbody>'
      + Object.keys(totals).map(n => '<tr><td>' + esc_(n) + '</td><td class="num bold">' + totals[n] + '</td></tr>').join('') + '</tbody></table>';
  }

  const dietary = rows.filter(r => r.dietary);
  if (dietary.length) {
    body += '<h2>⚠ ' + T('dietary') + '</h2><table style="max-width:600px">' + th_('callsign', 'name', 'dietary') + '<tbody>'
      + dietary.map(r => '<tr><td>' + cs_(r.callsign) + '</td><td>' + r.name + '</td><td style="color:#b45309">' + r.dietary + '</td></tr>').join('') + '</tbody></table>';
  }
  return wrap_(T('hotelList'), body, 'hotel');
}

const roomOrType_ = r => (r.type === 'room' || r.type === 'singlebed') ? r.roomId + (r.roomNumber ? ' / ' + r.roomNumber : '')
  : T({ camper: 'camper', tent: 'tent', dayvisitor: 'dayVisitor', vendor: 'vendor' }[r.type] || 'room');

function checkinView_(rows, preRef) {
  let slipHtml = '';
  if (preRef) {
    const target = rows.find(r => r.bookingRef === preRef);
    slipHtml = target ? confirmationSlip_(rows, target) : '<div style="color:red;padding:0.5rem">' + T('notFound') + ': ' + esc_(preRef) + '</div>';
  }
  const sorted = rows.slice().sort((a, b) => a.callsign.localeCompare(b.callsign));
  const listRows = sorted.map(r => {
    const icon = r.checkedIn ? '✅' : (r.type === 'room' ? (r.isPrimary ? '🏠' : '↳') : r.type === 'camper' ? '🚐' : r.type === 'tent' ? '⛺' : '🎫');
    const attn = r.status === 'NEEDS_ATTENTION' ? ' <span class="badge badge-attn">⚠</span>' : '';
    return '<tr onclick="showRef(' + js_(r.bookingRef) + ')" style="cursor:pointer"><td>' + icon + ' ' + cs_(r.callsign) + attn + '</td>' + person_(r)
      + '<td>' + roomOrType_(r) + '</td><td>' + (r.fullBoard ? '✓' : '') + '</td></tr>';
  }).join('');

  const body = '<h2>✅ ' + T('desk') + '</h2>'
    + '<div class="infobox no-print">' + T('searchHint') + '</div>'
    + '<div class="no-print" style="display:flex;gap:0.5rem;margin-bottom:0.75rem">'
    + '<input id="srch" type="text" placeholder="' + T('searchPh') + '" oninput="doFilter()" autofocus '
    + 'style="flex:1;padding:0.45rem 0.7rem;border:1px solid #d1d5db;border-radius:4px;font-size:0.9rem">'
    + '<button class="btn" onclick="clearAll()">✕</button></div>'
    + '<div id="list-wrap" class="no-print"><table>' + th_('callsign', 'name', 'country', 'room', 'meals') + '<tbody id="glist">' + listRows + '</tbody></table></div>'
    + '<div id="slip-wrap">' + slipHtml + '</div>'
    // Printable full list (only visible when printing)
    + '<div class="print-only" style="display:none"><h2>' + T('regList') + ' — ' + esc_(RC.X.eventName) + '</h2>'
    + '<table><thead><tr><th>#</th>' + ['callsign', 'name', 'country', 'room', 'extraNight', 'meals'].map(k => '<th>' + T(k) + '</th>').join('') + '<th>✓</th></tr></thead><tbody>'
    + sorted.map((r, i) => '<tr><td style="color:#9ca3af;font-size:0.75rem">' + (i + 1) + '</td><td>' + cs_(r.callsign) + '</td>' + person_(r)
        + '<td>' + roomOrType_(r) + '</td><td>' + [nightsText_(r)].concat(extraLabels_(r.extraNights)).filter(Boolean).join(', ') + '</td>'
        + '<td>' + (r.fullBoard ? '✓' : '—') + '</td><td style="width:2rem;border:1px solid #d1d5db">&nbsp;</td></tr>').join('')
    + '</tbody></table></div>'
    + '<script>'
    + 'function doFilter(){var q=document.getElementById("srch").value.toLowerCase();'
    + 'Array.from(document.getElementById("glist").rows).forEach(function(r){r.style.display=r.textContent.toLowerCase().includes(q)?"":"none";});}'
    + 'function clearAll(){document.getElementById("srch").value="";doFilter();'
    + 'document.getElementById("slip-wrap").innerHTML="";document.getElementById("list-wrap").style.display="";}'
    + 'function showRef(ref){window.top.location="' + url_('&view=checkin&ref=') + '"+encodeURIComponent(ref);}'
    + (preRef ? 'document.getElementById("list-wrap").style.display="none";' : '')
    + '</script>';
  return wrap_(T('checkin'), body, 'checkin', preRef ? '&ref=' + encodeURIComponent(preRef) : '');
}

// Where the guest stays, in the language of X
function accText_(r, X) {
  const t = (k, v) => esc_(i18n.t(X.lang, 'rep.' + k, v));
  if (r.type === 'room' || r.type === 'singlebed') {
    let a = r.type === 'singlebed' && !r.roomId ? t('singleBed') : esc_(X.rooms[r.roomId] || r.roomId);
    a += ' — ' + (r.roomNumber ? t('roomN', { n: r.roomNumber }) : t('roomTbd'));
    if (nightsText_(r, X)) a += ' — ' + t('nights') + ': ' + nightsText_(r, X);
    if (r.extraNights.length) a += ' + ' + t('extraNight') + ': ' + extraLabels_(r.extraNights, X).join(', ');
    return a;
  }
  if (r.type === 'camper') return t('camperSpot', { n: RC.CORE_NIGHTS }) + (r.isPrimary ? '' : ' — ' + t('joining', { ref: r.roomRef }));
  if (r.type === 'tent') return t('tentPitch', { n: RC.CORE_NIGHTS });
  if (r.type === 'dayvisitor') return t('dayVisitor') + ' (' + dayLabels_(r.visitorDays, X).join(' + ') + ')';
  return t('vendorOnly');
}
const mealsText_ = (r, X) => esc_(r.fullBoard ? i18n.t(X.lang, 'rep.mealPackage') + (X.meals.length ? ': ' + X.meals.join(', ') : '') : i18n.t(X.lang, 'rep.noMeals'));

function confirmationSlip_(rows, r) {
  const p = calcPrices_(r), mates = mates_(rows, r);
  const row = (label, value, style) => '<tr><td style="font-weight:700;padding:0.35rem 0.6rem;width:44%;font-size:0.82rem;' + (style || '') + '">' + label + '</td><td style="padding:0.35rem 0.6rem;font-size:0.82rem;' + (style || '') + '">' + value + '</td></tr>';
  const pay = (label, v, bg, bold) => '<tr' + (bg ? ' style="background:' + bg + '"' : '') + '><td style="font-size:0.8rem;' + (bold ? 'font-weight:700' : '') + '">' + label + '</td><td class="num' + (bold ? ' bold' : '') + '">' + cur.fmt(v) + '</td></tr>';
  const badge = '<span style="background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:4px;padding:0.3rem 0.75rem;font-size:0.82rem;font-weight:700">✓ ' + T('checkedIn') + '</span>';
  const printUrl = url_('&view=print&ref=' + encodeURIComponent(r.bookingRef));
  const msg = k => JSON.stringify(i18n.t(RC.lang, 'rep.' + k)).replace(/</g, '\\u003c');

  return '<div class="print-break" style="background:#fff;border:2px solid #1d4ed8;border-radius:8px;padding:1.25rem;margin-bottom:1rem;max-width:680px">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:1rem"><div>'
    +   '<div style="font-size:1.2rem;font-weight:800;font-family:monospace">' + r.callsign + '</div>'
    +   '<div style="font-size:1rem;color:#374151">' + r.name + '</div>'
    +   '<div style="font-size:0.78rem;color:#6b7280">' + r.country + (r.phone ? ' · ' + r.phone : '') + '</div>'
    + '</div><div style="text-align:right">'
    +   '<div style="font-size:0.68rem;color:#6b7280;text-transform:uppercase">' + T('bookingRef') + '</div>'
    +   '<div style="font-size:1rem;font-weight:700;font-family:monospace;color:#1d4ed8">' + r.bookingRef + '</div>'
    +   '<div style="font-size:0.68rem;color:#6b7280;margin-top:0.2rem">' + esc_(RC.X.eventName) + '</div>'
    + '</div></div>'
    + (r.status === 'NEEDS_ATTENTION' ? '<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:4px;padding:0.5rem 0.75rem;margin-bottom:0.75rem;font-size:0.82rem;color:#92400e">⚠ ' + T('attention') + '</div>' : '')
    + '<table style="margin-bottom:0.75rem;border:1px solid #e5e7eb">'
    + row(T('accommodation'), accText_(r, RC.X))
    + row(T('meals'), mealsText_(r, RC.X))
    + (r.extrasText ? row(T('extras'), r.extrasText) : '')
    + (r.dietary ? row('⚠ ' + T('dietary'), r.dietary, 'color:#b45309') : '')
    + (mates.length ? '<tr><td colspan="2" style="padding-top:0.4rem;font-weight:700;font-size:0.8rem">' + T('roommates') + '</td></tr>'
        + mates.map(x => '<tr><td style="padding-left:1rem;color:#374151;font-family:monospace">' + x.callsign + '</td><td>' + x.name + (x.fullBoard ? ' · ' + T('mealPackage') : '') + '</td></tr>').join('') : '')
    + '</table>'
    + '<table style="border:1px solid #e5e7eb;max-width:420px;margin-bottom:0.75rem"><thead><tr style="background:#f3f4f6"><th colspan="2" style="font-size:0.82rem">' + T('payment') + '</th></tr></thead><tbody>'
    + (p.accommodation > 0 ? pay(T('accommodation'), p.accommodation) : '')
    + (p.meals > 0 ? pay(T('mealPackage'), p.meals) : '')
    + (p.hotelTotal > 0 ? pay('→ ' + T('payHotel'), p.hotelTotal, '#eff6ff', true) : '')
    + pay('→ ' + T('meetingFee'), p.meetingFee, '#f0fdf4', true)
    + pay(T('total'), p.total, '', true)
    + '</tbody></table>'
    + '<div style="font-size:0.7rem;color:#9ca3af">' + esc_(RC.X.checkin) + ' · ' + esc_(RC.X.checkout) + '</div></div>'
    // Staff-only information (not printed)
    + ((r.freeText || r.orgComment) ? '<div class="no-print" style="background:#fefce8;border:1px solid #fde047;border-radius:6px;padding:0.75rem 1rem;margin-bottom:0.75rem;font-size:0.82rem">'
        + '<div style="font-weight:700;font-size:0.75rem;text-transform:uppercase;color:#854d0e;margin-bottom:0.4rem">📋 ' + T('staffBox') + '</div>'
        + (r.freeText ? '<div style="margin-bottom:0.35rem"><strong>' + T('guestNote') + ':</strong> ' + r.freeText + '</div>' : '')
        + (r.orgComment ? '<div><strong>' + T('orgComment') + ':</strong> ' + r.orgComment + '</div>' : '')
        + '</div>' : '')
    + '<div class="no-print" id="checkin-status" style="margin-bottom:0.75rem">'
    + (r.checkedIn ? badge : '<span style="background:#f3f4f6;color:#6b7280;border:1px solid #d1d5db;border-radius:4px;padding:0.3rem 0.75rem;font-size:0.82rem">' + T('notCheckedIn') + '</span>')
    + '</div>'
    + '<div class="no-print" style="margin-bottom:1.5rem;display:flex;gap:0.5rem;flex-wrap:wrap">'
    + (r.checkedIn ? '' : '<button id="btn-checkin" class="btn" onclick="doCheckinAndPrint(' + js_(r.bookingRef) + ')" style="background:#16a34a;color:#fff;border-color:#16a34a">✅ ' + T('checkinPrint') + '</button>')
    + '<a href="' + printUrl + '" target="_blank" class="btn" style="background:#1d4ed8;color:#fff;border-color:#1d4ed8">🖨 ' + T('printConf') + '</a>'
    + '<a href="' + url_('&view=checkin') + '" class="btn" target="_top">← ' + T('backToList') + '</a>'
    + '</div>'
    + '<script>function doCheckinAndPrint(ref){'
    + 'var btn=document.getElementById("btn-checkin"),label=btn.textContent;btn.disabled=true;btn.textContent=' + msg('checkingIn') + ';'
    + 'function fail(m){alert(' + msg('error') + '+": "+m);btn.disabled=false;btn.textContent=label;}'
    + 'fetch("/report/checkin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"checkin",ref:ref})})'
    + '.then(function(r){return r.json();}).then(function(d){if(!d.ok)return fail(d.error||"?");'
    + 'document.getElementById("checkin-status").innerHTML=' + JSON.stringify(badge).replace(/</g, '\\u003c') + ';btn.remove();'
    + 'window.open(' + JSON.stringify(printUrl) + ',"_blank");}).catch(function(e){fail(e.message);});}</script>';
}

function summaryView_(rows) {
  const count = f => rows.filter(f).length;
  const fb = count(r => r.fullBoard);
  const card = (label, val, sub) => '<div class="card"><div class="lbl">' + label + '</div><div class="val">' + val + '</div>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>';
  let roomRows = '';
  RC.ROOMS.forEach(rc => {
    const guests = count(r => r.type === 'room' && r.roomId === rc.id);
    if (!guests) return;
    roomRows += '<tr><td>' + esc_(rc.id) + '</td><td>' + esc_(RC.X.rooms[rc.id]) + '</td><td class="num">' + count(r => r.type === 'room' && r.roomId === rc.id && r.isPrimary)
      + '</td><td class="num">' + guests + '</td><td class="num">' + cur.fmt(rc.price) + '</td></tr>';
  });
  const body = '<h2>📊 ' + T('summary') + '</h2><div class="cards">'
    + card(T('hotelGuests'), count(r => r.type === 'room'))
    + card(T('camperSpots'), count(r => r.type === 'camper' && r.isPrimary), T('guestsN', { n: count(r => r.type === 'camper') }))
    + card(T('tentSpots'), count(r => r.type === 'tent' && r.isPrimary), T('guestsN', { n: count(r => r.type === 'tent') }))
    + card(T('dayVisitors'), count(r => r.type === 'dayvisitor'))
    + card(T('packages'), fb)
    + RC.X.extras.map(x => card(T('extraNight') + ': ' + esc_(x.label), count(r => r.extraNights.indexOf(x.key) >= 0))).join('')
    + card(T('totalGuests'), rows.length)
    + card(T('revenue'), cur.fmt(rows.reduce((s, r) => s + r.totalPrice, 0)))
    + '</div>'
    + '<h2>' + T('byRoomType') + '</h2><table style="max-width:600px">' + th_('id', 'type', 'rooms', 'guests', 'pricePerRoom') + '<tbody>' + roomRows + '</tbody></table>'
    + '<h2>' + T('mealCounts') + '</h2><table style="max-width:350px">' + th_('meal', 'qty') + '<tbody>'
    + '<tr><td>' + T('packages') + '</td><td class="num bold">' + fb + '</td></tr>'
    + RC.X.meals.map(l => '<tr><td style="padding-left:1.5rem;color:#6b7280">' + esc_(l) + '</td><td class="num">' + fb + '</td></tr>').join('')
    + '</tbody></table>';
  return wrap_(T('summary'), body, 'summary');
}

function buildCsv_(rows) {
  var hdrs = ['Callsign','Name','Email','Country','Type','RoomId','RoomNo','RoomRef',
    'IsPrimary','Nights','ExtraNights','VisitorDays','FullBoard','Dietary','ShirtSize',
    'Accommodation+Meals_'+cur.native(),'MeetingFee_'+cur.native(),'Total_'+cur.native(),'Status','BookingRef','Extras','Payment','EntryTickets','Company'];
  var lines = [hdrs.join(';')];
  rows.forEach(function(r) {
    var p = calcPrices_(r);
    lines.push([r.callsign,r.name,r.email,r.country,r.type,r.roomId,r.roomNumber,r.roomRef,
      r.isPrimary?'YES':'NO', r.nights.join('+'), r.extraNights.join('+'), r.visitorDays.join('+'), r.fullBoard?'YES':'NO',
      r.dietary,r.shirtSize,
      p.hotelTotal.toFixed(0), p.meetingFee.toFixed(0), p.total.toFixed(0),
      r.status, r.bookingRef, r.extrasText, r.paymentStatus, (r.tickets || []).join(' + '), r.company,
    ].map(function(v){
      v=(v||'').toString();
      if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // neutralize spreadsheet formulas
      v=v.replace(/"/g,'""');
      return v.includes(';')||v.includes('"')||v.includes('\n')?'"'+v+'"':v;
    }).join(';'));
  });
  return { filename: CONFIG.SLUG + '-' + fmtNow_('yyyyMMdd-HHmm') + '.csv', content: '\uFEFF' + lines.join('\r\n') };
}

// Printable confirmation: English, followed by one more language (the chosen one, or else the guest's own)
function printView_(rows, ref) {
  const r = rows.find(x => x.bookingRef === ref);
  if (!r) return '<p>' + T('notFound') + ': ' + esc_(ref) + '</p>';
  const second = RC.lang !== 'en' ? RC.lang : (r.language !== 'en' && i18n.enabledCodes().includes(r.language) ? r.language : null);
  const A = texts_('en'), B = second ? texts_(second) : null;
  const en = (k, v) => esc_(i18n.t('en', 'rep.' + k, v));
  const alt = (k, v) => esc_(i18n.t(second, 'rep.' + k, v));
  const both = (k, v) => en(k, v) + (B && alt(k, v) !== en(k, v) ? ' / ' + alt(k, v) : '');
  const lines = fn => fn(A) + (B && fn(B) !== fn(A) ? '<br><span class="alt">' + fn(B) + '</span>' : '');
  const p = calcPrices_(r), mates = mates_(rows, r);
  const pay = (k, v, cls, arrow) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + (arrow ? '→ ' : '') + both(k) + '</td><td style="text-align:right;font-family:monospace">' + cur.fmt(v) + '</td></tr>';

  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">'
    + '<title>' + esc_(CONFIG.EVENT_SHORT) + ' — ' + r.callsign + '</title>'
    + '<style>'
    + '*{box-sizing:border-box;margin:0;padding:0}'
    + 'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:12px;color:#1f2937;background:#fff;padding:1.5cm}'
    + '.header{display:flex;align-items:center;gap:16px;margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #1d4ed8}'
    + '.logos{display:flex;gap:12px;align-items:center}'
    + '.event-title{flex:1}'
    + '.event-title h1{font-size:16px;font-weight:800;color:#1d4ed8}'
    + '.event-title p{font-size:11px;color:#6b7280;margin-top:2px}'
    + '.ref-box{text-align:right}'
    + '.ref-box .label{font-size:9px;text-transform:uppercase;color:#6b7280;letter-spacing:0.05em}'
    + '.ref-box .ref{font-size:18px;font-weight:800;font-family:monospace;color:#1d4ed8}'
    + '.guest{margin-bottom:16px}'
    + '.guest .name{font-size:16px;font-weight:700}'
    + '.guest .meta{font-size:11px;color:#6b7280;margin-top:2px}'
    + 'table{width:100%;border-collapse:collapse;margin-bottom:14px;border:1px solid #e5e7eb}'
    + 'th{background:#eff6ff;font-weight:700;text-align:left;padding:6px 8px;font-size:11px;border-bottom:1px solid #bfdbfe}'
    + 'td{padding:5px 8px;border-bottom:1px solid #f3f4f6;font-size:11px;vertical-align:top}'
    + 'tr:last-child td{border-bottom:none}'
    + '.alt{color:#6b7280;font-size:10px}'
    + '.pay-hotel{background:#eff6ff;font-weight:700}'
    + '.pay-camp{background:#f0fdf4;font-weight:700}'
    + '.total{font-weight:700}'
    + '.footer{margin-top:16px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:10px;color:#9ca3af}'
    + '.attn{background:#fef3c7;border:1px solid #fcd34d;border-radius:4px;padding:6px 10px;margin-bottom:12px;font-size:11px;color:#92400e}'
    + '@media print{body{padding:1cm} .no-print{display:none}}'
    + '</style></head><body>'
    + '<div class="no-print" style="margin-bottom:16px;display:flex;gap:8px">'
    + '<button onclick="window.print()" style="padding:6px 14px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px">🖨 ' + both('print') + '</button>'
    + '<button onclick="window.close()" style="padding:6px 14px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:4px;cursor:pointer;font-size:12px">✕ ' + both('close') + '</button>'
    + '</div>'
    + '<div class="header"><div class="logos">'
    + (CONFIG.LOGO1_URL ? '<img src="' + esc_(CONFIG.LOGO1_URL) + '" style="height:50px;width:auto">' : '')
    + (CONFIG.LOGO2_URL ? '<img src="' + esc_(CONFIG.LOGO2_URL) + '" style="height:40px;width:auto">' : '')
    + '</div><div class="event-title">'
    + '<h1>' + esc_(A.eventName) + '</h1>'
    + '<p>' + lines(X => esc_(X.location) + ' · ' + esc_(X.dates)) + '</p>'
    + '<p>' + both('confirmation') + '</p>'
    + '</div><div class="ref-box">'
    + '<div class="label">' + both('bookingRef') + '</div>'
    + '<div class="ref">' + r.bookingRef + '</div>'
    + (r.roomNumber ? '<div style="margin-top:10px;display:inline-block;border:3px solid #1d4ed8;border-radius:50%;width:72px;height:72px;text-align:center;line-height:1;padding-top:10px">'
      + '<div style="font-size:9px;text-transform:uppercase;color:#1d4ed8;letter-spacing:0.05em;font-weight:700">' + en('room') + (B && alt('room') !== en('room') ? '<br>' + alt('room') : '') + '</div>'
      + '<div style="font-size:22px;font-weight:900;font-family:monospace;color:#1d4ed8">' + r.roomNumber + '</div></div>' : '')
    + '</div></div>'
    + '<div class="guest"><div class="name">' + r.callsign + ' — ' + r.name + '</div><div class="meta">' + r.country + '</div></div>'
    + (r.status === 'NEEDS_ATTENTION' ? '<div class="attn">⚠ ' + both('attention') + '</div>' : '')
    + '<table><tr><th colspan="2">' + both('accommodation') + ' · ' + both('meals') + '</th></tr>'
    + '<tr><td style="width:40%;font-weight:700">' + both('accommodation') + '</td><td>' + lines(X => accText_(r, X)) + '</td></tr>'
    + '<tr><td style="font-weight:700">' + both('meals') + '</td><td>' + lines(X => mealsText_(r, X)) + '</td></tr>'
    + (r.dietary ? '<tr><td style="font-weight:700;color:#b45309">⚠ ' + both('dietary') + '</td><td style="color:#b45309">' + r.dietary + '</td></tr>' : '')
    + (mates.length ? '<tr><td colspan="2" style="padding:6px 8px;font-weight:700;font-size:11px;background:#f3f4f6">' + both('roommates') + '</td></tr>'
        + mates.map(x => '<tr><td style="padding:4px 8px 4px 20px;font-family:monospace">' + x.callsign + ' — ' + x.name + '</td><td style="padding:4px 8px">' + (x.fullBoard ? '✓ ' + both('mealPackage') : '—') + '</td></tr>').join('') : '')
    + '</table>'
    + '<table style="max-width:380px"><tr><th colspan="2">' + both('payment') + '</th></tr>'
    + (p.accommodation > 0 ? pay('accommodation', p.accommodation) : '')
    + (p.meals > 0 ? pay('mealPackage', p.meals) : '')
    + (p.hotelTotal > 0 ? pay('payHotel', p.hotelTotal, 'pay-hotel', true) : '')
    + pay('meetingFee', p.meetingFee, 'pay-camp', true)
    + pay('total', p.total, 'total')
    + '</table>'
    + '<div class="footer">' + lines(X => esc_(X.checkin) + ' · ' + esc_(X.checkout)) + '<br><br>'
    + esc_(A.organizer) + (CONFIG.REPLY_TO_EMAIL ? ' · ' + esc_(CONFIG.REPLY_TO_EMAIL) : '') + '</div>'
    + '<script>window.onload=function(){window.print();};</script>'
    + '</body></html>';
}

// Guest-supplied text is HTML-escaped before it reaches the views.
function escapeRows(rows) {
  return rows.map(r => {
    const o = {};
    Object.keys(r).forEach(k => { o[k] = typeof r[k] === 'string' ? esc_(r[k]) : r[k]; });
    return o;
  });
}

module.exports = { setRC, pickLang, escapeRows, hotelView_, checkinView_, summaryView_, printView_, buildCsv_ };
