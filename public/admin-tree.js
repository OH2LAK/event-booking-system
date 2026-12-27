// Navigation of the "Event setup" page: a tree of sections on the left (a drop-down on phones), one section shown at a time.
// The sections themselves are built on the server (src/setupTree.js, pages.js); the cards inside them are filled by the other admin-*.js scripts.
(function () {
  var DEFAULT = 'basics';
  var configured = true;

  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function modOn(name) { var e = document.getElementById('ev-MOD_' + name); return !e || e.value !== 'no'; }

  function show(id, remember) {
    var pane = document.getElementById('pane-' + id);
    if (!pane) { id = DEFAULT; pane = document.getElementById('pane-' + id); }
    if (!pane) return;
    all('.sp').forEach(function (p) { p.hidden = p !== pane; });
    all('.st-leaf').forEach(function (a) {
      var on = a.getAttribute('data-leaf') === id;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var sel = document.getElementById('st-select');
    if (sel) sel.value = id;
    if (remember !== false && window.history && history.replaceState && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    var top = document.getElementById('setup-layout');
    if (top && top.scrollIntoView && remember !== false) top.scrollIntoView({ block: 'start' });
  }

  // Marks: a section about a module that is switched off is greyed out and says so; "What and where" shows whether the setup was ever saved.
  function refresh() {
    all('.st-leaf').forEach(function (a) {
      var m = a.getAttribute('data-module');
      var off = !!m && !modOn(m);
      a.classList.toggle('off', off);
      if (a.getAttribute('data-leaf') === 'basics') {
        a.classList.toggle('todo', !configured);
        a.classList.toggle('ok', configured);
        a.title = configured ? 'Saved' : 'Not saved yet: fill in and save this first';
      }
      if (m) a.title = off ? 'This module is switched off' : '';
    });
    all('.sp[data-module]').forEach(function (p) {
      var off = !modOn(p.getAttribute('data-module'));
      p.querySelector('.sp-off').hidden = !off;
      p.querySelector('.sp-off-note').hidden = !off;
    });
  }

  // Cards are collapsible <details>; inside a section they start open
  function autoOpen() {
    all('.card-host > details').forEach(function (d) {
      if (!d.getAttribute('data-auto')) { d.setAttribute('data-auto', '1'); d.open = true; }
    });
  }

  window.setupTreeRefresh = function (info) {
    if (info && info.configured !== undefined) configured = !!info.configured;
    refresh();
  };

  window.initSetupTree = function () {
    var tree = document.getElementById('setup-tree');
    if (!tree) return;
    tree.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('.st-leaf') : null;
      if (!a) return;
      e.preventDefault();
      show(a.getAttribute('data-leaf'));
    });
    var sel = document.getElementById('st-select');
    if (sel) sel.addEventListener('change', function () { show(sel.value); });
    window.addEventListener('hashchange', function () { show(location.hash.replace(/^#/, ''), false); });
    var content = document.getElementById('setup-content');
    content.addEventListener('change', refresh);
    if (window.MutationObserver) new MutationObserver(autoOpen).observe(content, { childList: true, subtree: true });
    show(location.hash.replace(/^#/, '') || DEFAULT, false);
    refresh();
  };
})();
