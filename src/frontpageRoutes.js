'use strict';
// Routes of the front page: pictures (/media/<id>), picture upload for the organizer, and the private page where a vendor
// who booked an advertising slot fills in the advertisement (/partner/<token>).
const express = require('express');
const { CONFIG } = require('./config');
const auth = require('./auth');
const i18n = require('./i18n');
const eventConfig = require('./eventConfig');
const frontpage = require('./frontpage');
const demo = require('./demo');
const moderation = require('./moderation');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rawImage = express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '1600kb' });

// Public, cacheable: a picture id never changes its content (except in the demo, where a reset reuses the ids)
const media = express.Router();
media.get('/media/:id', async (req, res, next) => {
  try {
    const img = await frontpage.getImage(req.params.id);
    if (!img) return res.status(404).type('text/plain').send('Not found');
    res.set({
      'Content-Type': img.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': demo.enabled ? 'no-cache' : 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.send(img.data);
  } catch (e) { next(e); }
});

const router = express.Router();
// Organizer upload (event setup account). The browser has already shrunk the picture; the server checks size and content.
router.post('/api/media', rawImage, async (req, res) => {
  if (!auth.isAdmin(req) || !auth.isSetup(req)) return res.status(401).json({ success: false, error: 'An event setup account is required' });
  if (demo.enabled) return res.status(400).json({ success: false, error: 'Uploading pictures is switched off in the demo.' });
  const r = await frontpage.storeImage(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  if (r.error) return res.status(400).json({ success: false, error: r.error });
  res.json({ success: true, id: r.id });
});

// The safety plan PDF. Not in the public demo: its setup password is public, so anyone could publish a file there.
router.post('/api/document', express.raw({ type: 'application/pdf', limit: '5mb' }), async (req, res, next) => {
  try {
    if (!auth.isAdmin(req) || !auth.isSetup(req)) return res.status(401).json({ success: false, error: 'An event setup account is required' });
    if (demo.enabled) return res.status(400).json({ success: false, error: 'Uploading documents is switched off in the demo.' });
    const r = await frontpage.storePdf(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    if (r.error) return res.status(400).json({ success: false, error: r.error });
    res.json({ success: true, id: r.id });
  } catch (e) { next(e); }
});

function portalPage(p, lang, sw) {
  const t = k => esc(i18n.t(lang, k));
  const status = p.status === 'approved' ? t('fp.ad.approved') : t('fp.ad.pending');
  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${t('fp.ad.title')} — ${esc(i18n.ev(lang, 'EVENT_NAME'))}</title>
<style>
:root{--ink:#10303a;--muted:#4b6a73;--teal:#0fb5ae;--coral:#ff6b5b;--bg:#f2fbf9;--line:#cfe8e4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 ui-rounded,"SF Pro Rounded","Nunito",system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:620px;margin:0 auto;padding:1.5rem 1.2rem 3rem}h1{font-size:1.7rem;margin:.3rem 0 .2rem}
.card{background:#fff;border:2px solid var(--line);border-radius:18px;padding:1.2rem 1.3rem;margin-top:1.2rem}
label{display:block;font-weight:700;font-size:.9rem;margin:.9rem 0 .25rem}input[type=text],input[type=url],textarea{width:100%;padding:.65rem .8rem;border:2px solid var(--line);border-radius:12px;font:inherit}
input:focus,textarea:focus{outline:3px solid #0fb5ae55;border-color:var(--teal)}
button{margin-top:1.1rem;padding:.7rem 1.5rem;border:0;border-radius:999px;background:var(--coral);color:#fff;font:inherit;font-weight:800;cursor:pointer}
.hint{color:var(--muted);font-size:.85rem}.st{display:inline-block;background:#fff3c4;border-radius:999px;padding:.15rem .8rem;font-size:.85rem;font-weight:700}
.logo{max-width:240px;max-height:120px;display:block;margin:.5rem 0;border:2px dashed var(--line);border-radius:12px;padding:.4rem;background:#fff}
#msg{margin-left:.8rem;font-weight:700}
</style></head><body><div class="wrap">${sw || ''}
<div style="color:var(--muted);font-weight:700">${esc(i18n.ev(lang, 'EVENT_NAME'))}</div>
<h1>${t('fp.ad.title')}</h1><p>${t('fp.ad.intro')}</p><span class="st">${status}</span>
<div class="card">
<label for="name">${t('fp.ad.name')}</label><input type="text" id="name" maxlength="100" value="${esc(p.name)}">
<label for="url">${t('fp.ad.url')}</label><input type="url" id="url" maxlength="300" placeholder="https://" value="${esc(p.url)}">
<label for="blurb">${t('fp.ad.blurb')}</label><textarea id="blurb" rows="3" maxlength="300">${esc(p.blurb)}</textarea>
<label for="logo">${t('fp.ad.logo')}</label>
<img id="preview" class="logo" alt="" ${p.image_id ? `src="/media/${p.image_id}"` : 'hidden'}>
<input type="file" id="logo" accept="image/png,image/jpeg,image/webp"><div class="hint">${t('fp.ad.logoHelp')}</div>
<button id="save" type="button">${t('fp.ad.save')}</button><span id="msg" role="status"></span>
</div></div>
<script>(function(){
var token=${JSON.stringify(p.token)},saved=${JSON.stringify(i18n.t(lang, 'fp.ad.saved'))};
function $(i){return document.getElementById(i)}
function show(t,ok){$('msg').style.color=ok?'#0a8a84':'#c0392b';$('msg').textContent=t}
$('logo').addEventListener('change',function(){
  var f=this.files[0];if(!f)return;
  var img=new Image(),u=URL.createObjectURL(f);
  img.onload=function(){
    var m=Math.min(1,600/img.width,300/img.height),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(img.width*m));c.height=Math.max(1,Math.round(img.height*m));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);
    c.toBlob(function(b){
      fetch('/partner/'+token+'/logo',{method:'POST',headers:{'Content-Type':b.type},body:b}).then(function(r){return r.json()}).then(function(r){
        if(r.success){$('preview').src='/media/'+r.imageId;$('preview').hidden=false;show(saved,true)}else show(r.error||'Error',false)});
    },'image/png');
  };img.onerror=function(){show('?',false)};img.src=u;
});
$('save').addEventListener('click',function(){
  fetch('/partner/'+token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:$('name').value,url:$('url').value,blurb:$('blurb').value})})
   .then(function(r){return r.json()}).then(function(r){show(r.success?saved:(r.error||'Error'),!!r.success)});
});})();</script></body></html>`;
}

router.get('/partner/:token', async (req, res, next) => {
  try {
    res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    const p = eventConfig.isConfigured() ? await frontpage.byToken(req.params.token) : null;
    if (!p) return res.status(404).type('text/plain').send('This link is not valid.');
    const lang = i18n.pickLang(req);
    res.type('html').send(portalPage(p, lang, i18n.switcher(lang, req)));
  } catch (e) { next(e); }
});
router.post('/partner/:token', async (req, res, next) => {
  if (demo.enabled) return res.status(400).json({ success: false, error: 'Editing this page is switched off in the demo.' });
  if (moderation.enabled() && moderation.blockedIn(req.body)) return res.status(400).json({ success: false, error: 'This text contains language that is not allowed on this service.' });
  try { res.set('Cache-Control', 'no-store'); res.json(await frontpage.submitPortal(req.params.token, req.body || {})); } catch (e) { next(e); }
});
router.post('/partner/:token/logo', rawImage, async (req, res, next) => {
  if (demo.enabled) return res.status(400).json({ success: false, error: 'Editing this page is switched off in the demo.' });
  try {
    res.set('Cache-Control', 'no-store');
    const r = await frontpage.portalLogo(req.params.token, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    res.status(r.success ? 200 : 400).json(r);
  } catch (e) { next(e); }
});

module.exports = { media, router };
