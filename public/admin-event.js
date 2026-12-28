// Event setup fields: identity, country and currency, dates, languages, contact, privacy and branding, stored in the database.
// The page layout (a tree of sections) comes from the server: every <div class="ev-groups" data-groups="A|B"> is filled here with the
// field groups it names, and the countries/currency buttons below keep the native currency, default language and extra currencies in step.
(function () {
  var host;
  var state = { data: null, savedCurrency: '', confirmed: '', country: '' };
  var INPUT = 'width:100%;box-sizing:border-box;padding:0.4rem;border:1.5px solid #d1d5db;border-radius:3px';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function fld(key) { return document.getElementById('ev-' + key); }
  function val(key) { var e = fld(key); return e ? e.value : ''; }
  function setVal(key, v) { var e = fld(key); if (e) e.value = v; }
  function list(s) { return String(s || '').toUpperCase().split(/[\s,;]+/).filter(Boolean); }
  function countryOf(code) { return ((state.data && state.data.countries) || []).filter(function (c) { return c.code === code; })[0] || null; }

  function imgPreview(v) {
    return v ? '<img src="/media/' + esc(v) + '" alt="" style="max-width:100%;max-height:9rem;border-radius:6px;display:block">' : '<span style="font-size:0.8rem;color:var(--muted,#57606a)">No picture: the page uses colourful shapes instead.</span>';
  }

  function fieldHtml(f, v, data) {
    var id = 'ev-' + f.key;
    var input;
    if (f.type === 'textarea') input = '<textarea id="' + id + '" rows="3" maxlength="' + f.max + '" style="' + INPUT + '">' + esc(v) + '</textarea>';
    else if (f.type === 'select') input = '<select id="' + id + '" style="' + INPUT + '">' + f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    else if (f.type === 'country') {
      input = '<select id="' + id + '" style="' + INPUT + '"><option value="">Choose the country…</option>'
        + (data.countries || []).map(function (c) { return '<option value="' + esc(c.code) + '"' + (c.code === v ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>';
    } else if (f.type === 'image') {
      input = '<input type="hidden" id="' + id + '" value="' + esc(v) + '"><div id="ev-img-' + f.key + '" style="margin-bottom:0.4rem">' + imgPreview(v) + '</div>'
        + '<button type="button" class="ev-img-pick" data-key="' + f.key + '" style="padding:0.35rem 0.9rem;border:0;border-radius:4px;background:var(--accent2,#1d6fa5);color:#fff;font-weight:600;cursor:pointer">Choose picture…</button> '
        + '<button type="button" class="ev-img-clear" data-key="' + f.key + '" style="background:none;border:0;color:var(--danger,#f85149);cursor:pointer">Remove</button> <span class="ev-img-msg" style="font-size:0.8rem"></span>';
    } else if (f.type === 'pdf') {
      input = '<input type="hidden" id="' + id + '" value="' + esc(v) + '"><div style="margin-bottom:0.4rem;font-size:0.8rem" id="ev-pdf-' + f.key + '">'
        + (v ? '<a href="/safety-plan.pdf" target="_blank" rel="noopener">Open the current PDF</a>' : 'No file') + '</div>'
        + '<button type="button" class="ev-pdf-pick" data-key="' + f.key + '" style="padding:0.35rem 0.9rem;border:0;border-radius:4px;background:var(--accent2,#1d6fa5);color:#fff;font-weight:600;cursor:pointer">Choose PDF…</button> '
        + '<button type="button" class="ev-pdf-clear" data-key="' + f.key + '" style="background:none;border:0;color:var(--danger,#f85149);cursor:pointer">Remove</button> <span class="ev-pdf-msg" style="font-size:0.8rem"></span>';
    } else if (f.type === 'color') input = '<input type="color" id="' + id + '" value="' + esc(v) + '" style="height:2.2rem;width:4rem;padding:0;border:1.5px solid #d1d5db;border-radius:3px">';
    else input = '<input type="' + ({ email: 'email', date: 'date', number: 'number' }[f.type] || 'text') + '"' + (f.type === 'number' ? ' min="0" max="365"' : '') + ' id="' + id + '" maxlength="' + f.max + '" value="' + esc(v) + '" style="' + INPUT + '">';
    if (f.type === 'currency') input += '<div class="chips" id="ev-quick-CURRENCY">' + (data.quickCurrencies || []).map(function (c) { return '<button type="button" class="chip" data-code="' + c + '">' + c + '</button>'; }).join('') + '</div>';
    if (f.type === 'currencies') input += '<div class="chips" id="ev-quick-CURRENCIES">' + (data.quickCurrencies || []).map(function (c) { return '<button type="button" class="chip" data-code="' + c + '">' + c + '</button>'; }).join('') + '</div>';
    return '<div><label for="' + id + '" style="display:block;font-size:0.8rem;font-weight:600;margin-bottom:0.2rem">' + esc(f.label) + '</label>' + input
      + (f.help ? '<div style="font-size:0.72rem;color:var(--muted,#57606a);margin-top:0.15rem">' + esc(f.help) + '</div>' : '') + '</div>';
  }

  function render(data) {
    state.data = data;
    state.savedCurrency = String(data.values.CURRENCY || 'EUR').toUpperCase();
    state.confirmed = '';
    state.country = data.values.COUNTRY || '';
    var groups = {};
    data.fields.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f); });
    if (host) {
      host.innerHTML = data.configured ? '' : '<div style="background:var(--surface,#fff);border:1.5px solid var(--danger,#f85149);border-radius:6px;padding:0.75rem 1rem;margin:1rem 0">'
        + '<strong style="color:var(--danger,#f85149)">Required before the booking page opens</strong>'
        + '<p style="margin:0.5rem 0 0;color:var(--muted,#57606a);font-size:0.9rem">Welcome! Start with the country, then fill in the details of your event and press <strong>Save</strong>. '
        + 'Until then visitors see a "booking is not open yet" page. You can change everything later; rooms, prices and the other sections are in the tree on the left.</p></div>';
    }
    all('.ev-groups').forEach(function (box) {
      var names = String(box.getAttribute('data-groups') || '').split('|');
      var html = '';
      names.forEach(function (g) {
        if (!groups[g]) return;
        html += '<fieldset style="border:1px solid var(--border,#d0d7de);border-radius:6px;margin:0 0 1rem;padding:0.6rem 0.9rem"><legend style="font-weight:600;padding:0 0.4rem">' + esc(g) + '</legend>'
          + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:0.7rem 1rem">'
          + groups[g].map(function (f) { return fieldHtml(f, data.values[f.key], data); }).join('') + '</div>'
          + (g === 'Country and currency' ? '<div class="ev-warn" id="ev-cur-warn" hidden></div>' : '') + '</fieldset>';
      });
      // one Save button per section: after the last group box of the section
      var boxes = box.closest('.sp') ? box.closest('.sp').querySelectorAll('.ev-groups') : [box];
      if (boxes[boxes.length - 1] === box) {
        html += '<div style="margin-bottom:1.5rem"><button type="button" class="ev-save" style="padding:0.5rem 1.2rem;border:0;border-radius:4px;background:var(--accent,#b45309);color:#fff;font-weight:600;cursor:pointer">Save</button>'
          + ' <span class="ev-msg" style="margin-left:0.75rem;font-size:0.85rem"></span></div>';
      }
      box.innerHTML = html;
    });
    all('.ev-save').forEach(function (b) { b.addEventListener('click', function () { save(data.fields, b); }); });
    wireProfiles(data.profiles || {});
    wireImages();
    wirePdfs();
    wireCurrency();
    if (window.setupTreeRefresh) window.setupTreeRefresh({ configured: data.configured });
  }

  // ---- picture fields: the id of the uploaded picture is kept in a hidden input and saved with the other fields ----
  function wireImages() {
    function show(key) { var box = document.getElementById('ev-img-' + key); if (box) box.innerHTML = imgPreview(val(key)); }
    all('.ev-img-pick').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-key'), msg = b.parentNode.querySelector('.ev-img-msg');
        var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp';
        f.onchange = function () {
          msg.style.color = 'var(--muted,#57606a)'; msg.textContent = 'Uploading...';
          window.EbsMedia.upload(f.files[0], { maxW: 1920, maxH: 1080 }, function (err, id) {
            if (err) { msg.style.color = 'var(--danger,#f85149)'; msg.textContent = err; return; }
            setVal(key, String(id)); show(key); msg.style.color = 'var(--success,#3fb950)'; msg.textContent = 'Uploaded. Press Save to keep it.';
          });
        };
        f.click();
      });
    });
    all('.ev-img-clear').forEach(function (b) { b.addEventListener('click', function () { var key = b.getAttribute('data-key'); setVal(key, ''); show(key); }); });
  }

  // ---- PDF fields: uploaded as they are, the id is saved with the other fields ----
  function wirePdfs() {
    function show(key, text) { document.getElementById('ev-pdf-' + key).textContent = text; }
    all('.ev-pdf-pick').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-key'), msg = b.parentNode.querySelector('.ev-pdf-msg');
        var f = document.createElement('input'); f.type = 'file'; f.accept = 'application/pdf';
        f.onchange = function () {
          var file = f.files[0];
          function fail(t) { msg.style.color = 'var(--danger,#f85149)'; msg.textContent = t; }
          if (!file) return;
          if (file.size > 5 * 1024 * 1024) return fail('The file is too large (maximum 5 MB)');
          msg.style.color = 'var(--muted,#57606a)'; msg.textContent = 'Uploading...';
          fetch('/api/document', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file, credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (r) {
              if (!r.success) return fail(r.error || 'Upload failed');
              setVal(key, String(r.id)); show(key, file.name); msg.style.color = 'var(--success,#3fb950)'; msg.textContent = 'Uploaded. Press Save to keep it.';
            })
            .catch(function () { fail('Upload failed'); });
        };
        f.click();
      });
    });
    all('.ev-pdf-clear').forEach(function (b) { b.addEventListener('click', function () { var key = b.getAttribute('data-key'); setVal(key, ''); show(key, 'No file'); }); });
  }

  // ---- country and currency ----
  function marks() {
    var nat = val('CURRENCY').toUpperCase(), ex = list(val('CURRENCIES'));
    all('#ev-quick-CURRENCY .chip').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-code') === nat); });
    all('#ev-quick-CURRENCIES .chip').forEach(function (b) {
      var c = b.getAttribute('data-code');
      b.classList.toggle('on', ex.indexOf(c) >= 0);
      b.disabled = c === nat;
    });
  }
  function needsConfirm(to) { return state.data.configured && to !== state.savedCurrency && to !== state.confirmed; }
  function hideWarn() { var w = document.getElementById('ev-cur-warn'); if (w) { w.hidden = true; w.innerHTML = ''; } }
  function warn(text, onYes, onNo) {
    var w = document.getElementById('ev-cur-warn');
    if (!w) { onYes(); return; }
    w.hidden = false;
    w.innerHTML = '<strong>Change the currency?</strong> ' + esc(text) + '<br><button type="button" class="yes">Change anyway</button><button type="button" class="no">Keep ' + esc(state.savedCurrency) + '</button>';
    w.querySelector('.yes').addEventListener('click', function () { hideWarn(); onYes(); });
    w.querySelector('.no').addEventListener('click', function () { hideWarn(); onNo(); });
  }
  var WARNING = function (to) {
    return 'This event is already set up. Changing the currency from ' + state.savedCurrency + ' to ' + to + ' does not convert any prices: the numbers stay exactly as they are and only the currency changes. '
      + 'Check the room, meal, extras and vendor space prices afterwards.';
  };
  function dropFromExtras(code) { setVal('CURRENCIES', list(val('CURRENCIES')).filter(function (c) { return c !== code; }).join(',')); }

  function setCurrency(code, revert) {
    code = String(code || '').toUpperCase();
    if (code === val('CURRENCY').toUpperCase()) { marks(); return; }
    function apply() { setVal('CURRENCY', code); state.confirmed = code; dropFromExtras(code); marks(); }
    if (needsConfirm(code)) warn(WARNING(code), apply, revert || function () { marks(); });
    else apply();
  }

  function applyCountry(code) {
    var sel = fld('COUNTRY'), prev = state.country, c = countryOf(code);
    if (!c || !c.currency) { state.country = code; return; } // nothing to suggest
    if (state.data.configured && c.currency === val('CURRENCY').toUpperCase()) { state.country = code; return; } // same currency: only the country changes
    function apply() {
      setVal('CURRENCY', c.currency); state.confirmed = c.currency;
      setVal('CURRENCIES', (c.extras || []).filter(function (x) { return x !== c.currency; }).join(','));
      if (c.lang) {
        var langs = String(val('LANGUAGES')).toLowerCase().split(/[\s,;]+/).filter(Boolean);
        if (!langs.length) langs = ['en'];
        if (langs.indexOf(c.lang) < 0) langs.push(c.lang);
        setVal('LANGUAGES', langs.join(','));
        setVal('DEFAULT_LANGUAGE', c.lang);
      }
      state.country = code; marks();
    }
    function undo() { sel.value = prev; }
    if (needsConfirm(c.currency)) warn(WARNING(c.currency) + ' The default language and the extra currencies are changed to match ' + c.name + ' too.', apply, undo);
    else apply();
  }

  function wireCurrency() {
    var sel = fld('COUNTRY');
    if (sel) sel.addEventListener('change', function () { applyCountry(sel.value); });
    var cur = fld('CURRENCY');
    if (cur) cur.addEventListener('change', function () {
      var code = cur.value.trim().toUpperCase();
      var back = state.confirmed || state.savedCurrency;
      if (!/^[A-Z]{3}$/.test(code)) { cur.value = back; marks(); return; }
      cur.value = back; // setCurrency decides whether the new code is applied now or after a confirmation
      setCurrency(code, function () { cur.value = back; marks(); });
    });
    all('#ev-quick-CURRENCY .chip').forEach(function (b) { b.addEventListener('click', function () { setCurrency(b.getAttribute('data-code')); }); });
    all('#ev-quick-CURRENCIES .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = b.getAttribute('data-code'), ex = list(val('CURRENCIES')), i = ex.indexOf(c);
        if (i >= 0) ex.splice(i, 1); else if (ex.length < 8) ex.push(c);
        setVal('CURRENCIES', ex.join(',')); marks();
      });
    });
    var extras = fld('CURRENCIES');
    if (extras) extras.addEventListener('input', marks);
    marks();
  }

  // A profile only presets the module switches; changing a switch by hand moves the profile to the matching preset or "Custom".
  var MODS = ['ROOMS', 'CAMPING', 'DAYVISITOR', 'VENDORS'];
  function wireProfiles(profiles) {
    var prof = fld('EVENT_PROFILE');
    if (!prof) return;
    function modSel(n) { return fld('MOD_' + n); }
    prof.addEventListener('change', function () {
      var p = profiles[prof.value];
      if (p && p.modules) { MODS.forEach(function (n) { modSel(n).value = p.modules[n]; }); if (window.setupTreeRefresh) window.setupTreeRefresh(); }
    });
    MODS.forEach(function (n) {
      modSel(n).addEventListener('change', function () {
        var match = 'custom';
        Object.keys(profiles).forEach(function (k) {
          var m = profiles[k].modules;
          if (m && MODS.every(function (x) { return modSel(x).value === m[x]; })) match = k;
        });
        prof.value = match;
      });
    });
  }

  function save(fields, btn) {
    var msg = btn.parentNode.querySelector('.ev-msg');
    var values = {};
    fields.forEach(function (f) { var e = fld(f.key); if (e) values[f.key] = e.value; });
    msg.style.color = 'var(--muted,#57606a)'; msg.textContent = 'Saving...';
    rpc.run
      .withSuccessHandler(function (r) {
        if (r && r.success) {
          var cur = String(values.CURRENCY || 'EUR').toUpperCase();
          var changed = cur !== state.savedCurrency;
          state.savedCurrency = cur; state.confirmed = ''; state.data.configured = true; state.country = values.COUNTRY || '';
          if (host) host.innerHTML = '';
          if (window.setupTreeRefresh) window.setupTreeRefresh({ configured: true });
          msg.style.color = 'var(--success,#3fb950)';
          msg.textContent = changed ? '✓ Saved. Reload this page so every price shows the new currency.' : '✓ Saved. Reload the booking page to see the changes.';
        } else { msg.style.color = 'var(--danger,#f85149)'; msg.textContent = (r && r.error) || 'Save failed'; }
      })
      .withFailureHandler(function (e) { msg.style.color = 'var(--danger,#f85149)'; msg.textContent = 'Error: ' + e.message; })
      .saveEventConfig(values);
  }

  window.initEventSetup = function () {
    host = document.getElementById('event-setup');
    if (!host) return;
    rpc.run
      .withSuccessHandler(function (d) { if (d && d.success) render(d); })
      .withFailureHandler(function (e) { host.textContent = 'Could not load event setup: ' + e.message; })
      .getEventConfig();
  };
})();
