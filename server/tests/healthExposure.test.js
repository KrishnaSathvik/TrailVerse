const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const health = require('../src/routes/health');

let app;
beforeAll(() => {
  app = express();
  app.use('/health', health);
});

async function tokenFor(role) {
  const user = await User.create({ name: `Health ${role}`, email: `health-${role}@example.com`, password: 'password123', role });
  return jwt.sign({ id: user._id }, process.env.JWT_SECRET);
}

function expectNoInternals(body) {
  const text = JSON.stringify(body);
  expect(text).not.toContain(String(mongoose.connection.host));
  expect(text).not.toMatch(/"(host|port|indexDetails|collections|server|storageSize|dataSize)"/);
}

describe('public health responses hide database internals', () => {
  test('/health reports database state without host, port or name', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.checks.database).toEqual(expect.objectContaining({ status: 'healthy', state: 'connected' }));
    expect(res.body.checks.database).not.toHaveProperty('name');
    expectNoInternals(res.body);
  });

  test('/health?detailed=true ignores the flag for anonymous and non-admin callers', async () => {
    const anon = await request(app).get('/health?detailed=true');
    expectNoInternals(anon.body);
    const user = await request(app).get('/health?detailed=true').set('Authorization', `Bearer ${await tokenFor('user')}`);
    expectNoInternals(user.body);
  });

  test('/health/database returns only connection state to anonymous and non-admin callers', async () => {
    const anon = await request(app).get('/health/database');
    expect(anon.status).toBe(200);
    expect(anon.body).toEqual({ status: 'healthy', timestamp: expect.any(String), connection: { state: 'connected' } });
    const user = await request(app).get('/health/database').set('Authorization', `Bearer ${await tokenFor('user')}`);
    expect(user.body).toEqual({ status: 'healthy', timestamp: expect.any(String), connection: { state: 'connected' } });
  });

  test('an invalid token is treated as anonymous', async () => {
    const res = await request(app).get('/health/database').set('Authorization', 'Bearer not-a-token');
    expect(Object.keys(res.body).sort()).toEqual(['connection', 'status', 'timestamp']);
  });
});

describe('admins keep the detailed view', () => {
  test('/health/database returns server and collection details for an admin', async () => {
    const token = await tokenFor('admin');
    const res = await request(app).get('/health/database').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.connection).toEqual(expect.objectContaining({ host: mongoose.connection.host, state: 'connected' }));
    expect(res.body.collections.users).toEqual(expect.objectContaining({ count: 1 }));
  });

  test('/health?detailed=true includes collection stats for an admin', async () => {
    const token = await tokenFor('admin');
    const res = await request(app).get('/health?detailed=true').set('Authorization', `Bearer ${token}`);
    expect(res.body.checks.database.collections.users).toEqual(expect.objectContaining({ count: 1 }));
  });
});
