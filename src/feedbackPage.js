'use strict';
// Feedback page of the public demo (/feedback). The visitor picks a kind of feedback, fills in a few fields and gets a
// prefilled GitHub issue (or an email). Nothing is sent to or stored by the demo itself: no token, no spam to clean up.
// The field ids match the issue forms in .github/ISSUE_TEMPLATE/.
const i18n = require('./i18n');

const REPO = 'https://github.com/OH2LAK/event-booking-system';
const KINDS = [
  { id: 'translation', label: 'Wrong or missing translation', title: 'Translation', fields: [
    { id: 'language', label: 'Language', type: 'language' },
    { id: 'page', label: 'Where did you see it?', hint: 'Page or view, for example /book', type: 'page' },
    { id: 'current', label: 'Text as it is now', type: 'area', required: true },
    { id: 'suggested', label: 'How it should read', type: 'area', required: true },
  ] },
  { id: 'feature', label: 'Feature request or idea', title: 'Idea', fields: [
    { id: 'need', label: 'What would you like to be able to do?', type: 'area', required: true },
    { id: 'context', label: 'What kind of event is it for?', hint: 'Optional', type: 'area' },
  ] },
  { id: 'bug', label: 'Something does not work', title: 'Bug', fields: [
    { id: 'page', label: 'Where did it happen?', hint: 'Page or view, for example /book', type: 'page' },
    { id: 'happened', label: 'What did you do, and what happened?', type: 'area', required: true },
    { id: 'expected', label: 'What did you expect to happen?', type: 'area' },
    { id: 'device', label: 'Browser and device', hint: 'Optional', type: 'line' },
  ] },
  { id: 'other', label: 'Something else', title: 'Feedback', fields: [
    { id: 'message', label: 'Your message', type: 'area', required: true },
  ] },
];

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const email = () => { const e = process.env.FEEDBACK_EMAIL || ''; return /^[^@\s<>"'?&]+@[^@\s<>"'?&]+$/.test(e) ? e : ''; };

function field(kind, f, lang) {
  const id = `${kind}-${f.id}`, req = f.required ? ' required' : '';
  const label = `<label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}`;
  if (f.type === 'area') return `${label}<textarea id="${id}" data-field="${f.id}" rows="4" maxlength="1500"${req}></textarea>`;
  if (f.type === 'language') {
    const options = i18n.LANGS.map(l => `<option${l.code === lang ? ' selected' : ''} value="${esc(l.name)} (${esc(l.code)})">${esc(l.name)} (${esc(l.code)})</option>`).join('');
    return `${label}<select id="${id}" data-field="${f.id}">${options}<option value="a language that is not available yet">Not on the list</option></select>`;
  }
  return `${label}<input type="text" id="${id}" data-field="${f.id}" maxlength="200"${f.type === 'page' ? ' data-page="1"' : ''}${req}>`;
}

function render(lang) {
  const radios = KINDS.map((k, i) => `<label class="kind"><input type="radio" name="kind" value="${k.id}"${i ? '' : ' checked'}> ${esc(k.label)}</label>`).join('');
  const forms = KINDS.map((k, i) => `<form id="f-${k.id}" data-title="${k.title}" novalidate${i ? ' hidden' : ''}>${k.fields.map(f => field(k.id, f, lang)).join('')}</form>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Feedback</title>
<style>
:root{--ink:#10303a;--muted:#4b6a73;--teal:#0fb5ae;--coral:#ff6b5b;--bg:#f2fbf9;--line:#cfe8e4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 ui-rounded,"SF Pro Rounded","Nunito",system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:620px;margin:0 auto;padding:1.5rem 1.2rem 3rem}h1{font-size:1.7rem;margin:.3rem 0}a{color:#0a8a84}
.card{background:#fff;border:2px solid var(--line);border-radius:18px;padding:1.1rem 1.3rem;margin-top:1.1rem}
.kind{display:block;padding:.25rem 0;cursor:pointer}
form label{display:block;font-weight:700;font-size:.92rem;margin:.8rem 0 .2rem}.hint{display:block;color:var(--muted);font-size:.83rem}
input[type=text],textarea,select{width:100%;padding:.55rem .75rem;border:2px solid var(--line);border-radius:12px;font:inherit;background:#fff;color:inherit}
input:focus,textarea:focus,select:focus{outline:3px solid #0fb5ae55;border-color:var(--teal)}
button{margin:1rem .5rem 0 0;padding:.65rem 1.4rem;border:2px solid var(--coral);border-radius:999px;background:var(--coral);color:#fff;font:inherit;font-weight:800;cursor:pointer}
button.alt{background:#fff;color:var(--ink);border-color:var(--line)}
.note{color:var(--muted);font-size:.88rem}#msg{font-weight:700;color:#c0392b;min-height:1.5em;margin:.6rem 0 0}
</style></head><body><div class="wrap">
<a href="/">← Back to the demo</a>
<h1>Feedback</h1>
<p>Found a wrong translation, a bug, or miss a feature? Tell us. English is preferred, but any language is welcome.</p>
<div class="card">${radios}</div>
<div class="card">${forms}
<button type="button" id="github">Continue on GitHub</button>${email() ? '<button type="button" id="mail" class="alt">Send by email instead</button>' : ''}
<p id="msg" role="alert"></p>
<p class="note">GitHub opens with your text filled in; you review it there and submit it with your own account. <b>GitHub issues are public</b>, so leave out names, email addresses and other personal data.${email() ? ' No GitHub account? Use email.' : ''} This demo stores nothing you write here.</p>
</div></div>
<script>(function(){
var repo=${JSON.stringify(REPO)},mailTo=${JSON.stringify(email())};
var from='',seen='';try{var u=new URL(document.referrer);if(u.origin===location.origin&&u.pathname!=='/feedback'){from=u.pathname+u.search;seen=u.searchParams.get('lang')||''}}catch(e){}
// the language of the page the visitor came from wins over the browser's
if(seen)[].forEach.call(document.querySelectorAll('select[data-field=language] option'),function(o){if(o.value.slice(-seen.length-2)==='('+seen+')')o.selected=true});
[].forEach.call(document.querySelectorAll('[data-page]'),function(i){i.value=from});
// the button in the corner says which kind: /feedback?kind=bug
var wanted=new URLSearchParams(location.search).get('kind');
[].forEach.call(document.querySelectorAll('input[name=kind]'),function(r){if(r.value===wanted)r.checked=true});
[].forEach.call(document.forms,function(f){f.hidden=f.id!=='f-'+document.querySelector('input[name=kind]:checked').value});
function form(){return document.getElementById('f-'+document.querySelector('input[name=kind]:checked').value)}
[].forEach.call(document.querySelectorAll('input[name=kind]'),function(r){r.addEventListener('change',function(){
  [].forEach.call(document.forms,function(f){f.hidden=f!==form()});document.getElementById('msg').textContent=''})});
function collect(){
  var f=form(),out={kind:f.id.slice(2),fields:[]},missing=null;
  [].forEach.call(f.querySelectorAll('[data-field]'),function(i){
    var v=i.value.trim();if(!v&&i.required&&!missing)missing=i;
    if(v)out.fields.push({id:i.getAttribute('data-field'),label:f.querySelector('label[for="'+i.id+'"]').textContent.replace(/ \\*$/,''),value:v})});
  document.getElementById('msg').textContent=missing?'Please fill in the fields marked with *.':'';
  if(missing){missing.focus();return null}
  var main=out.fields.filter(function(x){return x.id!=='page'&&x.id!=='language'})[0];
  out.title=f.getAttribute('data-title')+': '+main.value.replace(/\\s+/g,' ').slice(0,60);
  return out;
}
document.getElementById('github').addEventListener('click',function(){
  var d=collect();if(!d)return;
  var q='template='+d.kind+'.yml&title='+encodeURIComponent(d.title);
  d.fields.forEach(function(x){q+='&'+x.id+'='+encodeURIComponent(x.value)});
  var url=repo+'/issues/new?'+q;
  if(url.length>8000){document.getElementById('msg').textContent='That is too long for a link. Please shorten the text.';return}
  window.open(url,'_blank','noopener');
});
var m=document.getElementById('mail');
if(m)m.addEventListener('click',function(){
  var d=collect();if(!d)return;
  var body=d.fields.map(function(x){return x.label+'\\n'+x.value}).join('\\n\\n');
  location.href='mailto:'+mailTo+'?subject='+encodeURIComponent(d.title)+'&body='+encodeURIComponent(body);
});
})();</script></body></html>`;
}
module.exports = { render, KINDS };
