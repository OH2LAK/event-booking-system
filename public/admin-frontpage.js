// Setup cards of the front page: highlights, gallery, and partners and advertising slots.
(function () {
  var data = { highlights: [], gallery: [], partners: [] };
  var BTN = 'padding:0.45rem 1rem;border:0;border-radius:4px;color:#fff;font-weight:600;cursor:pointer;';
  var INP = 'width:100%;box-sizing:border-box;padding:0.4rem;border:1.5px solid #d1d5db;border-radius:3px;';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function $(id) { return document.getElementById(id); }
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function thumb(id, size) { return id ? '<img src="/media/' + id + '" alt="" style="width:' + size + ';height:' + (size === '100%' ? 'auto' : size) + ';object-fit:cover;border-radius:6px;display:block">' : '<div style="width:' + size + ';height:3.5rem;border:2px dashed #d1d5db;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:0.75rem">no picture</div>'; }
  function say(el, text, ok) { el.style.color = ok ? 'var(--success,#3fb950)' : 'var(--danger,#f85149)'; el.textContent = text; }
  var CARD = 'background:var(--surface,#fff);border:1.5px solid var(--border,#d0d7de);border-radius:6px;padding:0.75rem 1rem;margin:1rem 0';

  // file picker that uploads and tells which row it belongs to
  function pick(opts, done) {
    var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp'; f.multiple = !!opts.multiple;
    f.onchange = function () {
      var files = Array.prototype.slice.call(f.files || []);
      files.forEach(function (file) { window.EbsMedia.upload(file, opts, function (err, id) { done(err, id); }); });
    };
    f.click();
  }

  // ---- highlights ----
  function highlightsHtml() {
    var rows = data.highlights.map(function (h, i) {
      return '<div class="fp-row" data-i="' + i + '" data-id="' + (h.id || '') + '" data-img="' + (h.imageId || 0) + '" style="display:grid;grid-template-columns:6rem 1fr;gap:0.6rem;border:1px solid var(--border,#d0d7de);border-radius:6px;padding:0.6rem;margin:0.6rem 0">'
        + '<div>' + thumb(h.imageId, '6rem') + '<button type="button" data-act="img" style="' + BTN + 'background:var(--accent2,#1d6fa5);margin-top:0.4rem;font-size:0.75rem;padding:0.3rem 0.6rem">Picture…</button>'
        + (h.imageId ? ' <button type="button" data-act="noimg" style="background:none;border:0;color:var(--danger,#f85149);cursor:pointer;font-size:0.75rem">remove</button>' : '') + '</div>'
        + '<div style="display:grid;grid-template-columns:1fr 10rem;gap:0.4rem">'
        + '<input class="f-title" maxlength="120" placeholder="Title, e.g. The Magician" value="' + esc(h.title) + '" style="' + INP + '">'
        + '<input class="f-when" maxlength="60" placeholder="When, e.g. Sat 14:00" value="' + esc(h.when) + '" style="' + INP + '">'
        + '<textarea class="f-body" rows="2" maxlength="600" placeholder="A few words about it" style="' + INP + 'grid-column:1/3">' + esc(h.body) + '</textarea>'
        + '<div style="grid-column:1/3;display:flex;gap:0.6rem;align-items:center;font-size:0.85rem"><label><input type="checkbox" class="f-en"' + (h.enabled === false ? '' : ' checked') + '> Shown</label>'
        + '<button type="button" data-act="up">↑</button><button type="button" data-act="down">↓</button><button type="button" data-act="del" style="color:var(--danger,#f85149)">Delete</button></div></div></div>';
    }).join('');
    return '<details class="fp-card" style="' + CARD + '"><summary style="cursor:pointer;font-weight:700;font-size:1rem">✨ Highlights</summary>'
      + '<p style="font-size:0.85rem;color:var(--muted,#57606a);margin:0.6rem 0">Cards on the front page: the magician, the bearded lady, the flea market, a talk. Each has a picture, a title, an optional time and a short text. Translate them in the Translations section.</p>'
      + '<div id="fp-hl-rows">' + rows + '</div>'
      + '<button type="button" id="fp-hl-add" style="' + BTN + 'background:var(--accent2,#1d6fa5)">+ Add highlight</button> '
      + '<button type="button" id="fp-hl-save" style="' + BTN + 'background:var(--accent,#b45309)">Save highlights</button> <span id="fp-hl-msg" style="font-size:0.85rem"></span></details>';
  }
  function readRows(root, sel, map) { return all(root, sel).map(map); }
  function collectHighlights() {
    var root = $('fp-highlights');
    return readRows(root, '.fp-row', function (r) {
      return { id: parseInt(r.getAttribute('data-id'), 10) || 0, imageId: parseInt(r.getAttribute('data-img'), 10) || 0, title: r.querySelector('.f-title').value, when: r.querySelector('.f-when').value, body: r.querySelector('.f-body').value, enabled: r.querySelector('.f-en').checked };
    });
  }
  function wireHighlights() {
    var root = $('fp-highlights');
    $('fp-hl-add').onclick = function () { data.highlights = collectHighlights(); data.highlights.push({ id: 0, title: '', body: '', when: '', imageId: 0, enabled: true }); renderHighlights(true); };
    $('fp-hl-save').onclick = function () {
      var msg = $('fp-hl-msg'); say(msg, 'Saving...', true);
      rpc.run.withSuccessHandler(function (r) {
        if (r && r.success) { data.highlights = r.items; renderHighlights(true); say($('fp-hl-msg'), '✓ Saved', true); } else say(msg, (r && r.error) || 'Save failed', false);
      }).withFailureHandler(function (e) { say(msg, e.message, false); }).saveHighlights(collectHighlights());
    };
    root.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null; if (!b) return;
      var row = b.closest('.fp-row'), i = parseInt(row.getAttribute('data-i'), 10), act = b.getAttribute('data-act');
      data.highlights = collectHighlights();
      if (act === 'del') data.highlights.splice(i, 1);
      else if (act === 'up' && i > 0) data.highlights.splice(i - 1, 0, data.highlights.splice(i, 1)[0]);
      else if (act === 'down' && i < data.highlights.length - 1) data.highlights.splice(i + 1, 0, data.highlights.splice(i, 1)[0]);
      else if (act === 'noimg') data.highlights[i].imageId = 0;
      else if (act === 'img') return pick({ maxW: 1200, maxH: 800 }, function (err, id) { if (err) return say($('fp-hl-msg'), err, false); data.highlights[i].imageId = id; renderHighlights(true); });
      renderHighlights(true);
    };
  }
  function renderHighlights(keepOpen) {
    var root = $('fp-highlights'); if (!root) return;
    var wasOpen = keepOpen || (root.firstElementChild && root.firstElementChild.open);
    root.innerHTML = highlightsHtml();
    if (wasOpen && root.firstElementChild) { root.firstElementChild.open = true; root.firstElementChild.setAttribute('data-auto', '1'); }
    wireHighlights();
  }

  // ---- gallery ----
  function galleryHtml() {
    var items = data.gallery.map(function (g, i) {
      return '<div class="fp-g" data-i="' + i + '" data-id="' + (g.id || '') + '" data-img="' + g.imageId + '" style="width:9.5rem">' + thumb(g.imageId, '100%')
        + '<input class="g-cap" maxlength="120" placeholder="Caption (optional)" value="' + esc(g.title) + '" style="' + INP + 'margin-top:0.3rem;font-size:0.8rem">'
        + '<div style="font-size:0.85rem"><button type="button" data-act="up">←</button><button type="button" data-act="down">→</button><button type="button" data-act="del" style="color:var(--danger,#f85149)">Delete</button></div></div>';
    }).join('');
    return '<details class="fp-card" style="' + CARD + '"><summary style="cursor:pointer;font-weight:700;font-size:1rem">🖼️ Gallery</summary>'
      + '<p style="font-size:0.85rem;color:var(--muted,#57606a);margin:0.6rem 0">Pictures shown in a grid on the front page; a click opens the picture large. Use pictures you have the right to publish, and be careful with pictures of recognisable people.</p>'
      + '<div id="fp-g-items" style="display:flex;flex-wrap:wrap;gap:0.7rem;margin:0.6rem 0">' + items + '</div>'
      + '<button type="button" id="fp-g-add" style="' + BTN + 'background:var(--accent2,#1d6fa5)">+ Add pictures</button> '
      + '<button type="button" id="fp-g-save" style="' + BTN + 'background:var(--accent,#b45309)">Save gallery</button> <span id="fp-g-msg" style="font-size:0.85rem"></span></details>';
  }
  function collectGallery() {
    return readRows($('fp-gallery'), '.fp-g', function (r) { return { id: parseInt(r.getAttribute('data-id'), 10) || 0, imageId: parseInt(r.getAttribute('data-img'), 10) || 0, title: r.querySelector('.g-cap').value }; });
  }
  function renderGallery(keepOpen) {
    var root = $('fp-gallery'); if (!root) return;
    var wasOpen = keepOpen || (root.firstElementChild && root.firstElementChild.open);
    root.innerHTML = galleryHtml();
    if (wasOpen && root.firstElementChild) { root.firstElementChild.open = true; root.firstElementChild.setAttribute('data-auto', '1'); }
    $('fp-g-add').onclick = function () {
      var base = collectGallery();
      pick({ maxW: 1600, maxH: 1200, multiple: true }, function (err, id) {
        if (err) return say($('fp-g-msg'), err, false);
        base = collectGallery(); base.push({ id: 0, imageId: id, title: '' }); data.gallery = base; renderGallery(true);
      });
    };
    $('fp-g-save').onclick = function () {
      var msg = $('fp-g-msg'); say(msg, 'Saving...', true);
      rpc.run.withSuccessHandler(function (r) {
        if (r && r.success) { data.gallery = r.items; renderGallery(true); say($('fp-g-msg'), '✓ Saved', true); } else say(msg, (r && r.error) || 'Save failed', false);
      }).withFailureHandler(function (e) { say(msg, e.message, false); }).saveGallery(collectGallery());
    };
    $('fp-g-items').onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null; if (!b) return;
      var row = b.closest('.fp-g'), i = parseInt(row.getAttribute('data-i'), 10), act = b.getAttribute('data-act');
      data.gallery = collectGallery();
      if (act === 'del') data.gallery.splice(i, 1);
      else if (act === 'up' && i > 0) data.gallery.splice(i - 1, 0, data.gallery.splice(i, 1)[0]);
      else if (act === 'down' && i < data.gallery.length - 1) data.gallery.splice(i + 1, 0, data.gallery.splice(i, 1)[0]);
      renderGallery(true);
    };
  }

  // ---- partners and advertising slots ----
  var TIERS = [['gold', 'Gold (large)'], ['silver', 'Silver (medium)'], ['standard', 'Standard (small logo)']];
  var STATUS = [['approved', 'Shown'], ['pending', 'Waiting for approval'], ['rejected', 'Hidden']];
  function opt(list, v) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  function partnersHtml() {
    var rows = data.partners.map(function (p, i) {
      var link = p.source === 'booking' ? location.origin + '/partner/' + p.token : '';
      return '<div class="fp-p" data-i="' + i + '" data-id="' + p.id + '" data-img="' + (p.imageId || 0) + '" style="display:grid;grid-template-columns:7rem 1fr;gap:0.6rem;border:1px solid ' + (p.status === 'pending' ? '#d4a72c' : 'var(--border,#d0d7de)') + ';border-radius:6px;padding:0.6rem;margin:0.6rem 0">'
        + '<div>' + thumb(p.imageId, '7rem') + '<button type="button" data-act="img" style="' + BTN + 'background:var(--accent2,#1d6fa5);margin-top:0.4rem;font-size:0.75rem;padding:0.3rem 0.6rem">Logo…</button></div>'
        + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.4rem">'
        + '<input class="p-name" maxlength="100" placeholder="Name" value="' + esc(p.name) + '" style="' + INP + '">'
        + '<input class="p-url" maxlength="300" placeholder="https://…" value="' + esc(p.url) + '" style="' + INP + '">'
        + '<input class="p-blurb" maxlength="300" placeholder="Short text (optional)" value="' + esc(p.blurb) + '" style="' + INP + 'grid-column:1/3">'
        + '<select class="p-tier" style="' + INP + '">' + opt(TIERS, p.tier) + '</select><select class="p-status" style="' + INP + '">' + opt(STATUS, p.status) + '</select>'
        + '<div style="grid-column:1/3;font-size:0.8rem;color:var(--muted,#57606a)">'
        + (p.source === 'booking' ? '🎟️ Advertising slot of booking <strong>' + esc(p.bookingRef) + '</strong>' + (p.submitted ? '' : ' — the vendor has not filled it in yet') + '<br>Vendor page: <code style="word-break:break-all">' + esc(link) + '</code><br>' : '')
        + '<button type="button" data-act="save" style="' + BTN + 'background:var(--accent,#b45309)">Save</button> '
        + '<button type="button" data-act="del" style="background:none;border:0;color:var(--danger,#f85149);cursor:pointer">Delete</button> <span class="p-msg"></span></div></div></div>';
    }).join('');
    var pending = data.partners.filter(function (p) { return p.status === 'pending' && p.submitted; }).length;
    return '<details class="fp-card" style="' + CARD + '"><summary style="cursor:pointer;font-weight:700;font-size:1rem">🤝 Partners and advertisements' + (pending ? ' <span style="color:#d4a72c">— ' + pending + ' waiting for approval</span>' : '') + '</summary>'
      + '<p style="font-size:0.85rem;color:var(--muted,#57606a);margin:0.6rem 0">Logos at the bottom of the front page, large ones first. Add sponsors yourself, or sell <em>Advertising slot</em> as a vendor space (Extras and vendors → Vendor spaces, type <em>Advertising slot</em>): the vendor gets a private page to fill in name, link and logo, and you approve it here before it is shown.</p>'
      + '<div id="fp-p-rows">' + rows + '</div><button type="button" id="fp-p-add" style="' + BTN + 'background:var(--accent2,#1d6fa5)">+ Add partner</button></details>';
  }
  function pRow(i) { return $('fp-partners').querySelector('.fp-p[data-i="' + i + '"]'); }
  function pValues(r) {
    return { id: parseInt(r.getAttribute('data-id'), 10) || 0, imageId: parseInt(r.getAttribute('data-img'), 10) || 0, name: r.querySelector('.p-name').value, url: r.querySelector('.p-url').value, blurb: r.querySelector('.p-blurb').value, tier: r.querySelector('.p-tier').value, status: r.querySelector('.p-status').value };
  }
  function renderPartners(keepOpen) {
    var root = $('fp-partners'); if (!root) return;
    var wasOpen = keepOpen || (root.firstElementChild && root.firstElementChild.open);
    root.innerHTML = partnersHtml();
    if (wasOpen && root.firstElementChild) { root.firstElementChild.open = true; root.firstElementChild.setAttribute('data-auto', '1'); }
    $('fp-p-add').onclick = function () {
      data.partners = all(root, '.fp-p').map(function (r, i) { return Object.assign({}, data.partners[i], pValues(r)); });
      data.partners.push({ id: 0, tier: 'standard', name: '', url: '', blurb: '', imageId: 0, status: 'approved', source: 'organizer', submitted: true, token: '', bookingRef: '' });
      renderPartners(true);
    };
    $('fp-p-rows').onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null; if (!b) return;
      var row = b.closest('.fp-p'), i = parseInt(row.getAttribute('data-i'), 10), act = b.getAttribute('data-act'), msg = row.querySelector('.p-msg');
      if (act === 'img') return pick({ maxW: 600, maxH: 300, png: true }, function (err, id) { if (err) return say(msg, err, false); row.setAttribute('data-img', id); data.partners[i] = Object.assign({}, data.partners[i], pValues(row)); renderPartners(true); });
      if (act === 'del') {
        if (!data.partners[i].id) { data.partners.splice(i, 1); return renderPartners(true); }
        return rpc.run.withSuccessHandler(function (r) { if (r && r.success) { data.partners = r.partners; renderPartners(true); } }).deletePartner(data.partners[i].id);
      }
      if (act === 'save') {
        say(msg, 'Saving...', true);
        rpc.run.withSuccessHandler(function (r) {
          if (r && r.success) { data.partners = r.partners; renderPartners(true); } else say(msg, (r && r.error) || 'Save failed', false);
        }).withFailureHandler(function (er) { say(msg, er.message, false); }).savePartner(pValues(row));
      }
    };
  }

  window.initFrontPage = function () {
    if (!$('fp-highlights') && !$('fp-gallery') && !$('fp-partners')) return;
    rpc.run.withSuccessHandler(function (r) {
      if (!r || !r.success) return;
      data = { highlights: r.highlights, gallery: r.gallery, partners: r.partners };
      renderHighlights(); renderGallery(); renderPartners();
    }).withFailureHandler(function (e) { var h = $('fp-highlights'); if (h) h.textContent = 'Could not load the front page: ' + e.message; }).getFrontPage();
  };
})();
