// "Online payments" card for the setup page: a guided setup of the organizer's own payment accounts.
(function () {
  var host, s = null, note = null;
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var inp = 'width:100%;margin:0;font:inherit;padding:0.4rem;border:1.5px solid #d1d5db;border-radius:3px;box-sizing:border-box';
  var btn = 'padding:0.35rem 0.8rem;border:0;border-radius:4px;background:var(--accent,#b45309);color:#fff;font-weight:600;cursor:pointer';
  var btn2 = 'padding:0.3rem 0.7rem;border:1px solid #d1d5db;border-radius:4px;background:#fff;color:#111;cursor:pointer;font-size:0.82rem';
  var box = 'border:1px solid var(--border,#d0d7de);border-radius:6px;padding:0.7rem 0.9rem;margin:0.6rem 0';
  var ext = function (url, text) { return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + text + '</a>'; };

  function run(method, args, ok) {
    var h = rpc.run.withSuccessHandler(ok).withFailureHandler(function (e) { note = { t: 'Error: ' + e.message, bad: true }; render(); });
    h[method].apply(h, args);
  }
  function act(method, args, done) {
    run(method, args, function (r) {
      if (!r || !r.success) note = { t: (r && r.error) || 'Failed', bad: true };
      else note = { t: r.warning || done || 'Saved.', bad: !!r.warning };
      reload();
    });
  }
  function reload() { run('getPaymentOverview', [], function (d) { if (d && d.success) { var was = host.querySelector('details'); var open = was && was.open;
      var shown = [].map.call(host.querySelectorAll('details[data-p][open]'), function (x) { return x.getAttribute('data-p'); });
      s = d; render(); if (open) host.querySelector('details').open = true;
      shown.forEach(function (k) { var x = host.querySelector('details[data-p="' + k + '"]'); if (x) x.open = true; }); } }); }

  function mark(ok) { return ok ? '<span style="color:var(--success,#1a7f37)">✔</span>' : '<span style="color:var(--muted,#57606a)">○</span>'; }
  function step(n, title, done, body) { return '<div style="' + box + '"><strong>' + mark(done) + ' Step ' + n + ': ' + title + '</strong><div style="font-size:0.85rem;margin-top:0.4rem">' + body + '</div></div>'; }

  var GUIDE = {
    stripe: {
      name: 'Stripe', intro: 'Cards, Apple Pay, Google Pay, MobilePay, Swish, iDEAL, Bancontact, BLIK and more. Which ones are offered depends on your country and currency and is chosen in your Stripe Dashboard.',
      how: '<ol style="margin:0.3rem 0;padding-left:1.2rem"><li>Create your own account at ' + ext('https://dashboard.stripe.com/register', 'dashboard.stripe.com/register') + ' (fees and terms are between you and Stripe: ' + ext('https://stripe.com/pricing', 'pricing') + ').</li>'
        + '<li>Start with <strong>test mode</strong> (sandbox). Open ' + ext('https://dashboard.stripe.com/test/apikeys', 'Developers → API keys') + '.</li>'
        + '<li>Recommended: <strong>Create restricted key</strong> with <em>Write</em> for <strong>Checkout Sessions</strong> and <strong>Webhook Endpoints</strong>. The secret key also works but can do much more.</li>'
        + '<li>Paste the key below. The webhook is created for you.</li>'
        + '<li>Turn on the payment methods you want in ' + ext('https://dashboard.stripe.com/settings/payment_methods', 'Settings → Payment methods') + '.</li></ol>',
      test: 'Pay with card number <code>4242 4242 4242 4242</code>, any future date and any CVC.',
    },
    paypal: {
      name: 'PayPal (with Venmo in the US)', intro: 'PayPal balance and cards. Venmo is shown automatically when the organizer is in the US, the currency is USD and the payer is in the US.',
      how: '<ol style="margin:0.3rem 0;padding-left:1.2rem"><li>You need your own PayPal <strong>business</strong> account (' + ext('https://www.paypal.com/business', 'paypal.com/business') + ').</li>'
        + '<li>Sign in at ' + ext('https://developer.paypal.com/dashboard/applications', 'developer.paypal.com → Apps & Credentials') + ', choose <strong>Sandbox</strong> and <strong>Create App</strong>.</li>'
        + '<li>Copy the <strong>Client ID</strong> and <strong>Secret</strong> below with mode "Sandbox (test)". The webhook is created for you.</li>'
        + '<li>For real payments repeat with the <strong>Live</strong> tab and mode "Live".</li></ol>',
      test: 'Sign in on the PayPal window with a sandbox <em>personal</em> account from developer.paypal.com → Testing Tools → Sandbox Accounts.',
    },
  };

  function provider(key) {
    var p = s[key], g = GUIDE[key], live = p.mode === 'live';
    var state = !p.configured ? 'not connected' : (p.enabled && live ? 'offered to guests' : (live ? 'connected (live), not offered yet' : 'connected with test keys'));
    var h = '<details data-p="' + key + '" style="' + box + '"' + (p.configured && !(p.enabled && live) ? ' open' : '') + '><summary style="cursor:pointer;font-weight:700">' + mark(p.enabled && live) + ' ' + g.name + ' — ' + state + '</summary>'
      + '<p style="font-size:0.85rem;margin:0.5rem 0">' + g.intro + '</p>';
    if (key === 'paypal' && !p.currencyOk) h += '<p style="color:var(--danger,#cf222e);font-size:0.85rem">PayPal does not support ' + esc(s.currency) + ', the currency of this event.</p>';
    h += step('A', 'Get your own account and keys', p.configured, g.how);
    var form = key === 'stripe'
      ? (p.configured ? '<div>Connected key: <code>' + esc(p.keyHint) + '</code> (' + (live ? 'live' : 'test') + ')</div>' : '')
        + '<input data-f="secretKey" type="password" autocomplete="off" placeholder="rk_test_… or sk_test_…" style="' + inp + ';margin-top:0.3rem">'
        + '<details style="margin-top:0.3rem"><summary style="cursor:pointer">I create the webhook myself</summary><p>URL: <code>' + esc(p.webhookUrl) + '</code>. Events: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, charge.refunded.</p><input data-f="webhookSecret" type="password" autocomplete="off" placeholder="whsec_…" style="' + inp + '"></details>'
      : (p.configured ? '<div>Connected app: <code>' + esc(p.clientId.slice(0, 12)) + '…</code> (' + (live ? 'live' : 'sandbox') + ')</div>' : '')
        + '<input data-f="clientId" autocomplete="off" placeholder="Client ID" style="' + inp + ';margin-top:0.3rem"><input data-f="secret" type="password" autocomplete="off" placeholder="Secret" style="' + inp + ';margin-top:0.3rem">'
        + '<select data-f="mode" style="' + inp + ';margin-top:0.3rem"><option value="test">Sandbox (test)</option><option value="live">Live (real money)</option></select>';
    form += '<div style="margin-top:0.5rem"><button type="button" data-connect="' + key + '" style="' + btn + '">Check and connect</button>'
      + (p.configured ? ' <button type="button" data-disconnect="' + key + '" style="' + btn2 + '">Remove keys</button>' : '') + '</div>'
      + (p.configured ? '<div style="margin-top:0.3rem">Webhook: ' + (p.webhook ? 'registered' : '<strong>missing</strong> (needs an https address)') + '</div>' : '');
    h += step('B', 'Connect', p.configured, form);
    h += step('C', 'Make a test payment', !!p.lastTest, (p.configured && !live ? '<a href="' + esc(s.testUrl) + '" target="_blank" rel="noopener" style="' + btn + ';display:inline-block;text-decoration:none">Open the test payment page</a> <button type="button" data-refresh style="' + btn2 + '">Check result</button><p>' + g.test + '</p>' : 'Possible while test keys are connected.')
      + '<p>' + (p.lastTest ? 'Last successful test: ' + esc(String(p.lastTest).replace('T', ' ').slice(0, 16)) + ' UTC.' : 'No successful test payment yet.') + '</p>');
    h += step('D', 'Offer it to guests', p.enabled && live, live
      ? '<label><input type="checkbox" data-enable="' + key + '"' + (p.enabled ? ' checked' : '') + '> Offer ' + g.name + ' on the payment page</label><p>Tip: make one small real payment yourself and refund it in the ' + g.name + ' dashboard.</p>'
      : 'Connect your live keys in step B first. Test keys are never shown to guests.');
    return h + '</details>';
  }

  // SumUp, Square, Vipps MobilePay, Mercado Pago, Razorpay: described by the server
  function hosted(p) {
    var live = p.mode === 'live';
    var state = !p.configured ? 'not connected' : (p.enabled && live ? 'offered to guests' : (live ? 'connected (live), not offered yet' : 'connected with test keys'));
    var h = '<details data-p="' + p.id + '" style="' + box + '"' + (p.configured && !(p.enabled && live) ? ' open' : '') + '><summary style="cursor:pointer;font-weight:700">' + mark(p.enabled && live) + ' ' + esc(p.name) + ' — ' + state + '</summary>'
      + '<p style="font-size:0.85rem;margin:0.5rem 0">' + esc(p.intro) + (p.currencies ? ' Currencies: ' + p.currencies.join(', ') + '.' : '') + '</p>';
    if (!p.currencyOk) h += '<p style="color:var(--danger,#cf222e);font-size:0.85rem">' + esc(p.name) + ' cannot be used: this event is priced in ' + esc(s.currency) + '.</p>';
    // the steps are fixed text from the server's own code
    h += step('A', 'Get your own account and keys', p.configured, '<ol style="margin:0.3rem 0;padding-left:1.2rem"><li>' + p.steps.join('</li><li>') + '</li></ol>');
    var form = p.configured ? '<div>Connected: <code>' + esc(p.keyHint) + '</code> (' + (live ? 'live' : 'test') + ')</div>' : '';
    p.fields.forEach(function (f) { form += '<input data-f="' + f.key + '"' + (f.secret ? ' type="password"' : '') + ' autocomplete="off" aria-label="' + esc(f.label) + '" placeholder="' + esc(f.label + (f.placeholder ? ' (' + f.placeholder + ')' : '')) + '" style="' + inp + ';margin-top:0.3rem">'; });
    if (p.chooseMode) form += '<select data-f="mode" style="' + inp + ';margin-top:0.3rem"><option value="test">Sandbox (test)</option><option value="live"' + (live ? ' selected' : '') + '>Live (real money)</option></select>';
    if (p.manualWebhook) form += '<p>Webhook to add in the ' + esc(p.name) + ' Dashboard: <code>' + esc(p.webhookUrl) + '</code>, events ' + esc(p.manualWebhook) + '.</p>';
    form += '<div style="margin-top:0.5rem"><button type="button" data-connect="' + p.id + '" style="' + btn + '"' + (p.currencyOk ? '' : ' disabled') + '>Check and connect</button>'
      + (p.configured ? ' <button type="button" data-disconnect="' + p.id + '" style="' + btn2 + '">Remove keys</button>' : '') + '</div>';
    h += step('B', 'Connect', p.configured, form);
    h += step('C', 'Make a test payment', !!p.lastTest, (p.configured && !live ? '<a href="' + esc(s.testUrl) + '" target="_blank" rel="noopener" style="' + btn + ';display:inline-block;text-decoration:none">Open the test payment page</a> <button type="button" data-refresh style="' + btn2 + '">Check result</button><p>' + p.testHelp + '</p>' : 'Possible while test keys are connected.')
      + '<p>' + (p.lastTest ? 'Last successful test: ' + esc(String(p.lastTest).replace('T', ' ').slice(0, 16)) + ' UTC.' : 'No successful test payment yet.') + '</p>');
    h += step('D', 'Offer it to guests', p.enabled && live, live
      ? '<label><input type="checkbox" data-enable="' + p.id + '"' + (p.enabled ? ' checked' : '') + '> Offer ' + esc(p.name) + ' on the payment page</label><p>Tip: make one small real payment yourself and refund it at ' + esc(p.name) + '.</p>'
      : 'Connect your live keys in step B first. Test keys are never shown to guests.');
    return h + '</details>';
  }

  function render() {
    var m = s.manual;
    var html = '<details style="background:var(--surface,#fff);border:1.5px solid var(--border,#d0d7de);border-radius:6px;padding:0.75rem 1rem;margin:1rem 0">'
      + '<summary style="cursor:pointer;font-weight:700;font-size:1rem">💳 Online payments (your own accounts)</summary>'
      + '<p style="margin:0.75rem 0;color:var(--muted,#57606a);font-size:0.85rem">Guests get a personal payment link in the confirmation email. The money goes directly from the guest to you; prices are in ' + esc(s.currency) + '.</p>';
    if (note) html += '<div role="status" style="margin:0.5rem 0;font-size:0.9rem;color:' + (note.bad ? 'var(--danger,#cf222e)' : 'var(--success,#1a7f37)') + '">' + esc(note.t) + '</div>';
    if (s.demo) { host.innerHTML = html + '<p>Payment settings are switched off in the public demo.</p></details>'; return; }
    html += step(1, 'Responsibility', !!s.accepted, esc(s.responsibility) + (s.accepted
      ? '<p>Accepted by ' + esc(s.accepted.by) + ' on ' + esc(s.accepted.at.slice(0, 10)) + '.</p>'
      : '<p><label><input type="checkbox" id="pay-accept"> I am allowed to accept this for the organizer, and I accept.</label></p><button type="button" id="pay-accept-go" style="' + btn + '">Continue</button>'));
    if (!s.accepted) { host.innerHTML = html + '</details>'; wire(); return; }
    if (!s.https) html += '<p style="color:var(--danger,#cf222e);font-size:0.85rem">The site address (' + esc(s.publicUrl) + ') is not https. Real payments need https: set PUBLIC_URL.</p>';

    var fields = '<p>No integration and no fee from a payment service for these: the guest pays from their own app, you mark the booking paid in the booking list. Leave unused ones empty.</p>';
    s.manualFields.forEach(function (f) {
      fields += '<label style="display:block;margin-top:0.4rem;font-weight:600">' + esc(f.label) + '<input data-m="' + f.key + '" value="' + esc(m[f.key] || '') + '" style="' + inp + ';font-weight:400"></label>' + (f.hint ? '<div style="font-size:0.78rem;color:var(--muted,#57606a)">' + esc(f.hint) + '</div>' : '');
    });
    fields += '<button type="button" id="pay-manual" style="' + btn + ';margin-top:0.6rem">Save</button>';
    html += step(2, 'Payment by hand (optional)', Object.keys(m).length > 0, fields);
    html += step(3, 'Automatic online payment (optional)', (s.stripe.enabled || s.paypal.enabled || s.hosted.some(function (p) { return p.enabled; })), 'Paid bookings are marked paid automatically. Connect only the services you use.' + provider('stripe') + provider('paypal') + s.hosted.map(hosted).join(''));

    html += '<h3 style="margin:0.8rem 0 0.3rem;font-size:0.95rem">Latest online payments</h3>';
    if (!s.recent.length) html += '<div style="font-size:0.85rem;color:var(--muted,#57606a)">None yet.</div>';
    else {
      html += '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:0.82rem"><tr style="text-align:left"><th>Time (UTC)</th><th>Booking</th><th>Service</th><th>Amount</th></tr>';
      s.recent.forEach(function (r) { html += '<tr><td>' + esc(String(r.at).replace('T', ' ').slice(0, 16)) + '</td><td>' + esc(r.test ? 'test' : r.ref || 'erased') + '</td><td>' + esc(r.provider) + '</td><td>' + r.amount.toFixed(2) + ' ' + esc(r.currency) + (r.refunded ? ' (refunded ' + r.refunded.toFixed(2) + ')' : '') + '</td></tr>'; });
      html += '</table></div>';
    }
    html += '<p style="font-size:0.8rem;color:var(--muted,#57606a)">Refunds and disputes are handled in your own account at the payment service.</p></details>';
    host.innerHTML = html;
    wire();
  }

  function wire() {
    var q = function (sel) { return host.querySelectorAll(sel); };
    var a = host.querySelector('#pay-accept-go');
    if (a) a.onclick = function () { act('acceptPaymentResponsibility', [host.querySelector('#pay-accept').checked]); };
    var mb = host.querySelector('#pay-manual');
    if (mb) mb.onclick = function () { var o = {}; q('[data-m]').forEach(function (i) { o[i.getAttribute('data-m')] = i.value; }); act('savePaymentMethods', [o]); };
    q('[data-connect]').forEach(function (b) { b.onclick = function () {
      var o = {}; b.closest('[data-p]').querySelectorAll('[data-f]').forEach(function (i) { o[i.getAttribute('data-f')] = i.value; });
      b.disabled = true;
      act('connectPaymentProvider', [b.getAttribute('data-connect'), o], 'Connected. Continue with step C or D.');
    }; });
    q('[data-disconnect]').forEach(function (b) { b.onclick = function () { if (confirm('Remove these keys?')) act('disconnectPaymentProvider', [b.getAttribute('data-disconnect')], 'Keys removed. You can also delete the webhook in the provider dashboard.'); }; });
    q('[data-enable]').forEach(function (c) { c.onchange = function () { act('setPaymentProviderEnabled', [c.getAttribute('data-enable'), c.checked]); }; });
    q('[data-refresh]').forEach(function (b) { b.onclick = function () { note = null; reload(); }; });
  }

  window.initPayments = function () {
    host = document.getElementById('payments-card'); note = null;
    if (!host) return;
    run('getPaymentOverview', [], function (d) { if (d && d.success) { s = d; render(); } });
  };
})();
