'use strict';
const assert = require('assert');
const express = require('express');
const configure = require('../src/clientIp');

async function ipFor(env, headers) {
  const app = express();
  configure(app, env);
  app.get('/', (req, res) => res.send(req.ip));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  try { return await (await fetch(`http://127.0.0.1:${server.address().port}/`, { headers })).text(); }
  finally { server.close(); }
}

(async () => {
  const xff = { 'X-Forwarded-For': '203.0.113.9, 198.51.100.7' };
  const cf = { 'CF-Connecting-IP': '192.0.2.44', 'X-Forwarded-For': '172.18.0.3' };
  // one proxy: only the address the proxy added counts, not what the visitor sent
  assert.strictEqual(await ipFor({}, xff), '198.51.100.7');
  assert.strictEqual(await ipFor({ TRUST_PROXY: '0' }, xff), '127.0.0.1');
  assert.strictEqual(await ipFor({ CLIENT_IP_HEADER: 'CF-Connecting-IP' }, cf), '192.0.2.44');
  // header ignored unless configured, and ignored when it is not an address
  assert.strictEqual(await ipFor({}, cf), '172.18.0.3');
  assert.strictEqual(await ipFor({ CLIENT_IP_HEADER: 'CF-Connecting-IP' }, { 'CF-Connecting-IP': 'nonsense' }), '127.0.0.1');
  console.log('clientIp tests passed');
})().catch(e => { console.error(e); process.exit(1); });
