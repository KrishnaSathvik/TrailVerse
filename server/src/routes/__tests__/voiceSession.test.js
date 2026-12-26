'use strict';

/**
 * Starting a Talk to Trailie call: who gets which engine, what the backup does,
 * and that the free and hourly limits are the same for both.
 */

jest.mock('node-fetch', () => jest.fn());

const express = require('express');
const http = require('http');
const jwt = require('jsonwebtoken');
const fetchMock = require('node-fetch');
const User = require('../../models/User');
const { createRealtimeCall, limitCall } = require('../../services/voiceCallLimit');

const OFFER = 'v=0\r\nbrowser offer';
jest.mock('../../services/voiceCallLimit', () => ({ createRealtimeCall: jest.fn(), limitCall: jest.fn() }));

const LIVE_URL = 'https://api.openai.com/v1/live/sessions';
const KEY_URL = 'https://api.openai.com/v1/realtime/client_secrets';
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

let server;
let base;
let liveStatus;
const saved = { ...process.env };

function post(path, body, { token, ip } = {}) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const request = http.request(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'X-Forwarded-For': ip || '198.51.100.1',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }, response => {
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(text || '{}') }));
    });
    request.on('error', reject);
    request.end(payload);
  });
}

beforeAll(async () => {
  process.env.OPENAI_API_KEY = 'test-key-never-sent';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/ai', require('../ai'));
  server = http.createServer(app);
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/ai`;
});

beforeEach(() => {
  liveStatus = 201;
  delete process.env.VOICE_ENGINE;
  fetchMock.mockClear();
  limitCall.mockClear();
  createRealtimeCall.mockClear();
  createRealtimeCall.mockImplementation(async () => ({ id: 'rtc_1', sdp: 'v=0\r\nbackup answer' }));
  fetchMock.mockImplementation(async url => {
    if (url === LIVE_URL) {
      return liveStatus === 201
        ? reply(201, { session: { id: 'ls_1' }, transport: { type: 'webrtc', sdp: 'v=0\r\nanswer' } })
        : reply(liveStatus, { error: { message: 'unavailable' } });
    }
    if (url === KEY_URL) return reply(200, { value: 'ek_test', session: {} });
    throw new Error(`Unexpected call to ${url}`);
  });
});

afterAll(async () => {
  await new Promise(resolve => { server.close(resolve); });
  process.env = saved;
});

const calledUrls = () => fetchMock.mock.calls.map(call => call[0]);

function signInAs(role) {
  const spy = jest.spyOn(User, 'findById');
  spy.mockImplementation(() => ({ select: async () => ({ id: `${role}-1`, _id: `${role}-1`, role, email: 'person@example.test' }) }));
  return { token: jwt.sign({ id: `${role}-1` }, process.env.JWT_SECRET), restore: () => spy.mockRestore() };
}

test('a visitor gets the engine visitors have today', async () => {
  const res = await post('/voice-session', { sdp: OFFER }, { ip: '198.51.100.10' });
  expect(res.status).toBe(200);
  expect(res.body.engine).toBe('realtime');
  expect(res.body.sdp).toBe('v=0\r\nbackup answer');
  expect(res.body.toolToken).toBeTruthy();
  expect(res.body.value).toBeUndefined(); // no key to place more calls with
  expect(createRealtimeCall.mock.calls[0][0].sdp).toBe(OFFER);
  expect(createRealtimeCall.mock.calls[0][0].session.audio.input.transcription.model).toBe('gpt-transcribe');
  expect(calledUrls()).toEqual([]);
});

test('a signed-in visitor who is not an admin gets it too', async () => {
  const { token, restore } = signInAs('user');
  const res = await post('/voice-session', { sdp: OFFER }, { token });
  restore();
  expect(res.body.engine).toBe('realtime');
  expect(res.body.limit).toEqual({ seconds: 600, guest: false });
});

test('a guest call lasts 5 minutes, on either engine, and the server keeps the time', async () => {
  const backup = await post('/voice-session', { sdp: OFFER }, { ip: '198.51.100.15' });
  expect(backup.body.limit).toEqual({ seconds: 300, guest: true });
  expect(limitCall.mock.calls[0][0]).toMatchObject({ engine: 'realtime', id: 'rtc_1', limitSeconds: 300 });

  process.env.VOICE_ENGINE = 'live';
  const live = await post('/voice-session', { sdp: OFFER }, { ip: '198.51.100.15' });
  expect(live.body.limit).toEqual({ seconds: 300, guest: true });
  expect(limitCall.mock.calls[1][0]).toMatchObject({ engine: 'live', id: 'ls_1', limitSeconds: 300 });
});

test('a call that neither engine can start says so', async () => {
  createRealtimeCall.mockImplementation(async () => { throw new Error('down'); });
  const res = await post('/voice-session', { sdp: OFFER }, { ip: '198.51.100.16' });
  expect(res.status).toBe(502);
  expect(limitCall).not.toHaveBeenCalled();
});

test('an admin gets the new engine, and only the answer comes back', async () => {
  const { token, restore } = signInAs('admin');
  const res = await post('/voice-session', { sdp: OFFER, timeZone: 'America/Chicago' }, { token });
  restore();
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    engine: 'live',
    sdp: 'v=0\r\nanswer',
    voiceMeta: { model: 'gpt-live-1.2', voice: 'marin', bargeIn: true },
    limit: { seconds: 600, guest: false },
  });
  const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(sent.transport.sdp).toBe(OFFER);
  expect(sent.session.client.data_channel.allowed_client_events).toEqual(['session.close']);
});

test('the backup takes over when a live call cannot start', async () => {
  process.env.VOICE_ENGINE = 'live';
  liveStatus = 503;
  const res = await post('/voice-session', { sdp: OFFER }, { ip: '198.51.100.11' });
  expect(res.status).toBe(200);
  expect(res.body.engine).toBe('realtime');
  expect(calledUrls()).toEqual([LIVE_URL]);
  expect(createRealtimeCall).toHaveBeenCalledTimes(1);
});

test('guests keep three free calls a day on the new engine', async () => {
  process.env.VOICE_ENGINE = 'live';
  const ip = '198.51.100.12';
  for (let i = 0; i < 3; i += 1) {
    const ok = await post('/voice-session', { sdp: OFFER }, { ip });
    expect(ok.body.engine).toBe('live');
  }
  const refused = await post('/voice-session', { sdp: OFFER }, { ip });
  expect(refused.status).toBe(401);
  expect(refused.body.authRequired).toBe(true);
  expect(calledUrls()).toHaveLength(3);
});

test('a request with no call offer never reaches OpenAI or the limits', async () => {
  const res = await post('/voice-session', {}, { ip: '198.51.100.13' });
  expect(res.status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('the page visitors have today starts a call as before, with no limit it could not warn about', async () => {
  const res = await post('/realtime-session', {}, { ip: '198.51.100.14' });
  expect(res.status).toBe(200);
  expect(res.body.value).toBe('ek_test');
  expect(res.body.toolToken).toBeTruthy();
  expect(res.body.limit).toBeUndefined();
  expect(limitCall).not.toHaveBeenCalled();
  const { session } = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(session.audio.input.transcription.model).toBe('gpt-transcribe');
});
