const express = require('express');
const request = require('supertest');
const rateLimit = require('express-rate-limit');
const { applyTrustProxy, trustProxySetting } = require('../src/config/trustProxy');

function appFor(env) {
  const app = applyTrustProxy(express(), env);
  app.get('/ip', (req, res) => res.json({ ip: req.ip }));
  return app;
}

test('production trusts exactly the Cloudflare and Render hops', async () => {
  const app = appFor({ NODE_ENV: 'production' });
  // visitor, Cloudflare edge; the socket is the load balancer
  const plain = await request(app).get('/ip').set('X-Forwarded-For', '203.0.113.7, 104.16.0.1');
  expect(plain.body.ip).toBe('203.0.113.7');
});

test('a spoofed X-Forwarded-For entry cannot replace the visitor address', async () => {
  const app = appFor({ NODE_ENV: 'production' });
  const spoofed = await request(app).get('/ip').set('X-Forwarded-For', '198.51.100.99, 203.0.113.7, 104.16.0.1');
  expect(spoofed.body.ip).toBe('203.0.113.7');
});

test('outside production no proxy is trusted', async () => {
  expect(trustProxySetting({ NODE_ENV: 'test' })).toBe(false);
  expect(trustProxySetting({ NODE_ENV: 'development' })).toBe(false);
  const app = appFor({ NODE_ENV: 'development' });
  const res = await request(app).get('/ip').set('X-Forwarded-For', '203.0.113.7, 104.16.0.1');
  expect(res.body.ip).not.toBe('203.0.113.7');
});

test('the rate limiter keys separate visitors separately and raises no proxy warning', async () => {
  const warnings = [];
  const app = applyTrustProxy(express(), { NODE_ENV: 'production' });
  app.use(rateLimit({ windowMs: 60000, max: 1, standardHeaders: true, legacyHeaders: false,
    validate: { default: true }, handler: (req, res) => res.status(429).end() }));
  app.get('/', (req, res) => res.end('ok'));
  const original = console.error;
  console.error = (...args) => { warnings.push(args.join(' ')); };
  try {
    const visitor = '203.0.113.7, 104.16.0.1';
    expect((await request(app).get('/').set('X-Forwarded-For', visitor)).status).toBe(200);
    expect((await request(app).get('/').set('X-Forwarded-For', visitor)).status).toBe(429);
    expect((await request(app).get('/').set('X-Forwarded-For', '203.0.113.8, 104.16.0.1')).status).toBe(200);
  } finally {
    console.error = original;
  }
  expect(warnings.join('\n')).not.toMatch(/ERR_ERL_(UNEXPECTED_X_FORWARDED_FOR|PERMISSIVE_TRUST_PROXY)/);
});
