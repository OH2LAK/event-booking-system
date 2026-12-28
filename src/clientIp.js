'use strict';
// Whose address is this request from? Login throttling, API key lockout and the logs all key on req.ip,
// so it must be the visitor's address and must not be something the visitor can choose.
//   TRUST_PROXY       number of reverse proxies in front of the app (default 1; 0 = the app is reached directly)
//   CLIENT_IP_HEADER  header set by the outermost proxy, e.g. CF-Connecting-IP behind Cloudflare. Set it only when
//                     every request really arrives through that proxy, otherwise visitors can send any value.
const net = require('net');

module.exports = function configure(app, env = process.env) {
  const hops = parseInt(env.TRUST_PROXY, 10);
  app.set('trust proxy', Number.isInteger(hops) && hops >= 0 ? hops : 1);
  const header = String(env.CLIENT_IP_HEADER || '').trim();
  if (!header) return;
  app.use((req, res, next) => {
    const v = String(req.get(header) || '').trim();
    if (net.isIP(v)) Object.defineProperty(req, 'ip', { value: v, configurable: true });
    next();
  });
};
