jest.mock('../../services/voiceWeather', () => ({ VOICE_WEATHER_TOOL: { name: 'get_weather', description: 'Weather', parameters: { type: 'object', properties: {} } }, voiceWeather: jest.fn() }));
const express = require('express');
const http = require('http');
const { voiceWeather } = require('../../services/voiceWeather');
const { createVoiceToolSession } = require('../../services/voiceSessionStore');

let server;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/lookups', require('../voiceLookups'));
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});
afterAll(() => new Promise(resolve => server.close(resolve)));
beforeEach(() => jest.clearAllMocks());

function send(body, { token, method = 'POST' } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) };
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/lookups', method, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
const call = (token, name = 'get_weather') => send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: { place: 'Moab, Utah' } } }, { token });

test('lists one weather lookup without a token, so a lost token never costs a call its other lookups', async () => {
  const start = await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  expect(start.body.result.protocolVersion).toBe('2025-06-18');
  expect((await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
  const list = await send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  expect(list.body.result.tools.map(tool => tool.name)).toEqual(['get_weather']);
});

test('answers a running call, and nobody else', async () => {
  voiceWeather.mockResolvedValue('Weather for Moab.');
  expect((await call()).body.result.isError).toBe(true);
  expect((await call('made-up')).body.result.content[0].text).toMatch(/could not be checked/);
  expect(voiceWeather).not.toHaveBeenCalled();
  const { token } = createVoiceToolSession({ ttlMs: 60000 });
  expect((await call(token)).body.result).toEqual({ content: [{ type: 'text', text: 'Weather for Moab.' }], isError: false });
  expect(voiceWeather).toHaveBeenCalledWith({ place: 'Moab, Utah' });
  expect((await call(token, 'other')).body.result.isError).toBe(true);
});

test('stops a call that asks without end', async () => {
  voiceWeather.mockResolvedValue('Weather.');
  const { token } = createVoiceToolSession({ ttlMs: 60000 });
  for (let i = 0; i < 40; i += 1) await call(token);
  expect((await call(token)).body.result.content[0].text).toMatch(/Too many/);
  expect(voiceWeather).toHaveBeenCalledTimes(40);
});

test('has no stream, no unknown methods, and hides the cause of a failure', async () => {
  expect((await send(null, { method: 'GET' })).status).toBe(405);
  expect((await send({ jsonrpc: '2.0', id: 4, method: 'resources/list' })).body.error.code).toBe(-32601);
  expect((await send([])).status).toBe(400);
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  voiceWeather.mockRejectedValue(new Error('private detail'));
  const { token } = createVoiceToolSession({ ttlMs: 60000 });
  expect(JSON.stringify((await call(token)).body)).not.toContain('private detail');
  log.mockRestore();
});
