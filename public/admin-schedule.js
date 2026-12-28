// Setup card of the programme: what happens, when and where.
(function () {
  var items = [], extras = [];
  var BTN = 'padding:0.45rem 1rem;border:0;border-radius:4px;color:#fff;font-weight:600;cursor:pointer;';
  var INP = 'width:100%;box-sizing:border-box;padding:0.4rem;border:1.5px solid #d1d5db;border-radius:3px;';
  var LBL = 'display:block;font-size:0.75rem;color:var(--muted,#57606a);';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function $(id) { return document.getElementById(id); }
  function rows() { return Array.prototype.slice.call(document.querySelectorAll('#schedule-card .sch-row')); }
  function say(text, ok) { var el = $('sch-msg'); if (el) { el.style.color = ok ? 'var(--success,#3fb950)' : 'var(--danger,#f85149)'; el.textContent = text; } }

  function collect() {
    return rows().map(function (r) {
      var v = function (c) { return r.querySelector(c).value; };
      return { id: parseInt(r.getAttribute('data-id'), 10) || 0, day: v('.f-day'), starts: v('.f-starts'), ends: v('.f-ends'), title: v('.f-title'),
        location: v('.f-location'), speaker: v('.f-speaker'), body: v('.f-body'), addonId: v('.f-addon'), seats: v('.f-seats'), enabled: r.querySelector('.f-en').checked, featured: r.querySelector('.f-feat').checked };
    });
  }

  // Two entries in the same place at overlapping times. A warning only: the organizer decides.
  function clashes() {
    var list = collect().filter(function (x) { return x.enabled && x.day && x.starts && x.location.trim(); });
    var out = [];
    list.forEach(function (a, i) {
      list.slice(i + 1).forEach(function (b) {
        if (a.day === b.day && a.location.trim().toLowerCase() === b.location.trim().toLowerCase()
          && a.starts < (b.ends || b.starts) && b.starts < (a.ends || a.starts) || (a.day === b.day && a.starts === b.starts && a.location.trim().toLowerCase() === b.location.trim().toLowerCase())) {
          out.push(a.day + ' ' + b.starts + ' ' + a.location.trim() + ': "' + (a.title || '?') + '" and "' + (b.title || '?') + '"');
        }
      });
    });
    var el = $('sch-clash'); if (el) el.textContent = out.length ? '⚠ Same place at the same time: ' + out.join('; ') : '';
  }

  function field(label, cls, value, attrs) {
    return '<label style="' + LBL + '">' + label + '<input class="' + cls + '" value="' + esc(value) + '" style="' + INP + '" ' + (attrs || '') + '></label>';
  }
  function row(x, i) {
    var options = '<option value="">No sign-up (open to all)</option>' + extras.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === x.addonId ? ' selected' : '') + '>' + esc(a.name) + (a.capacity ? ' (' + a.capacity + ' places)' : ' (unlimited)') + (a.enabled ? '' : ', switched off') + '</option>';
    }).join('');
    return '<div class="sch-row" data-i="' + i + '" data-id="' + (x.id || '') + '" style="border:1px solid var(--border,#d0d7de);border-radius:6px;padding:0.6rem;margin:0.6rem 0">'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:0.4rem">'
      + field('Date', 'f-day', x.day, 'type="date"') + field('Starts', 'f-starts', x.starts, 'type="time"') + field('Ends', 'f-ends', x.ends, 'type="time"')
      + field('Place', 'f-location', x.location, 'maxlength="80" placeholder="e.g. Hall A"') + '</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:0.4rem;margin-top:0.4rem">'
      + field('What', 'f-title', x.title, 'maxlength="120" placeholder="e.g. HF propagation talk"') + field('Who (optional)', 'f-speaker', x.speaker, 'maxlength="120"') + '</div>'
      + '<label style="' + LBL + 'margin-top:0.4rem">Description (optional)<textarea class="f-body" rows="2" maxlength="600" style="' + INP + '">' + esc(x.body) + '</textarea></label>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:0.4rem;margin-top:0.4rem">'
      + '<label style="' + LBL + '">Sign-up through an extra<select class="f-addon" style="' + INP + '">' + options + '</select></label>'
      + field('Room size, for information', 'f-seats', x.seats || '', 'type="number" min="0" max="99999"' + (x.addonId ? ' disabled' : '')) + '</div>'
      + '<div style="display:flex;gap:0.6rem;align-items:center;font-size:0.85rem;margin-top:0.4rem"><label><input type="checkbox" class="f-en"' + (x.enabled === false ? '' : ' checked') + '> Shown</label>'
      + '<label><input type="checkbox" class="f-feat"' + (x.featured ? ' checked' : '') + '> ⭐ Highlight on front page</label>'
      + (x.id && x.addonId && x.enabled !== false ? '<button type="button" data-act="invite">Send invitation to registered guests</button>' : '')
      + '<button type="button" data-act="copy">Copy</button><button type="button" data-act="del" style="color:var(--danger,#f85149)">Delete</button></div></div>';
  }

  function render() {
    var root = $('schedule-card'); if (!root) return;
    root.innerHTML = '<p style="font-size:0.85rem;color:var(--muted,#57606a);margin:0.6rem 0">Talks, openings, trips, dinners. Guests see the shown entries at <a href="/program" target="_blank" rel="noopener" style="color:var(--accent2,#1d6fa5)">/program</a>, sorted by time. '
      + 'Entries marked ⭐ are picked for the front page box; while the event runs, the box shows what is on now and next. '
      + 'If places are limited, create it under Extras (that is where places and price are set) and link it here. Translate the texts in the Translations section.</p>'
      + '<div id="sch-rows">' + items.map(row).join('') + '</div>'
      + '<p id="sch-clash" style="color:#b45309;font-size:0.85rem"></p>'
      + '<button type="button" id="sch-add" style="' + BTN + 'background:var(--accent2,#1d6fa5)">+ Add entry</button> '
      + '<button type="button" id="sch-save" style="' + BTN + 'background:var(--accent,#b45309)">Save programme</button> <span id="sch-msg" style="font-size:0.85rem"></span>';
    clashes();
    $('sch-add').onclick = function () {
      items = collect(); var last = items[items.length - 1] || {};
      items.push({ id: 0, day: last.day || '', starts: last.ends || '', ends: '', title: '', location: last.location || '', speaker: '', body: '', addonId: '', seats: 0, enabled: true, featured: false });
      render();
    };
    $('sch-save').onclick = function () {
      say('Saving...', true);
      rpc.run.withSuccessHandler(function (r) {
        if (r && r.success) { items = r.items; render(); say('✓ Saved', true); } else say((r && r.error) || 'Save failed', false);
      }).withFailureHandler(function (e) { say(e.message, false); }).saveSchedule(collect());
    };
    root.onchange = function (e) {
      if (e.target.classList.contains('f-addon')) e.target.closest('.sch-row').querySelector('.f-seats').disabled = !!e.target.value;
      clashes();
    };
    root.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null; if (!b) return;
      var i = parseInt(b.closest('.sch-row').getAttribute('data-i'), 10);
      if (b.getAttribute('data-act') === 'invite') return invite(items[i].addonId);
      items = collect();
      if (b.getAttribute('data-act') === 'del') items.splice(i, 1);
      else items.splice(i + 1, 0, Object.assign({}, items[i], { id: 0 }));
      render();
    };
  }

  // Ask how many would get it, confirm, then send. Uses the saved programme.
  function invite(addonId) {
    var fail = function (e) { say(e.message, false); };
    rpc.run.withSuccessHandler(function (r) {
      if (!r || !r.success) return say((r && r.error) || 'Failed', false);
      if (!r.count) return say('Everyone registered has already signed up.', true);
      if (!window.confirm('Send an invitation email to ' + r.count + ' registration(s) that have not signed up?' + (r.left === null ? '' : ' Places left: ' + r.left + '.'))) return;
      rpc.run.withSuccessHandler(function (s) {
        say(s && s.success ? '✓ Sending ' + s.count + ' invitation(s)' : (s && s.error) || 'Failed', !!(s && s.success));
      }).withFailureHandler(fail).inviteToProgramme(addonId, false);
    }).withFailureHandler(fail).inviteToProgramme(addonId, true);
  }

  window.initSchedule = function () {
    if (!$('schedule-card')) return;
    rpc.run.withSuccessHandler(function (r) {
      if (!r || !r.success) return;
      items = r.items; extras = r.extras; render();
    }).withFailureHandler(function (e) { var h = $('schedule-card'); if (h) h.textContent = 'Could not load the programme: ' + e.message; }).getSchedule();
  };
})();
