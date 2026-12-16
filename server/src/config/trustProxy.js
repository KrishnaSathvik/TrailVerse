'use strict';

// In production the API sits behind exactly two proxies on Render: Cloudflare's
// edge, which appends the visitor's address to X-Forwarded-For, and Render's
// load balancer, which connects to the app from a private address and appends
// Cloudflare's. Measured on 2026-12-16: every sampled request carried two
// public X-Forwarded-For entries (visitor first, matching CF-Connecting-IP)
// over a private socket address.
//
// Trusting exactly these two hops makes req.ip the visitor's address, which is
// what the rate limiters key on. Express walks the chain from the right, so a
// visitor who sends their own X-Forwarded-For only adds entries further left;
// they are never trusted. Elsewhere (local development, tests) no proxy is
// trusted and req.ip stays the socket address.
const PRODUCTION_PROXY_HOPS = 2;

function trustProxySetting(env = process.env) {
  return env.NODE_ENV === 'production' ? PRODUCTION_PROXY_HOPS : false;
}

function applyTrustProxy(app, env = process.env) {
  app.set('trust proxy', trustProxySetting(env));
  return app;
}

module.exports = { PRODUCTION_PROXY_HOPS, trustProxySetting, applyTrustProxy };
