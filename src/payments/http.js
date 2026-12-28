'use strict';
// Small JSON/form HTTP helper for the payment providers (Node's fetch, no SDKs).
async function call(url, { method = 'GET', headers = {}, json, form } = {}) {
  const opts = { method, headers: Object.assign({}, headers), signal: AbortSignal.timeout(15000), redirect: 'error' };
  if (json !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(json); }
  if (form !== undefined) { opts.headers['Content-Type'] = 'application/x-www-form-urlencoded'; opts.body = new URLSearchParams(form).toString(); }
  const r = await fetch(url, opts);
  let body = {};
  try { body = await r.json(); } catch (_) { /* empty answer */ }
  if (!r.ok) {
    const e = new Error((body.error && (body.error.message || body.error)) || body.error_description || (body.details && body.details[0] && body.details[0].description) || body.message || ('HTTP ' + r.status));
    e.status = r.status;
    throw e;
  }
  return body;
}
module.exports = { call };
