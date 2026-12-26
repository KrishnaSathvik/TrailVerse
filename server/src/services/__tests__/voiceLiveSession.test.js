const {
  BROWSER_EVENTS, VOICE_MCP_TOOLS, buildLiveSession, createLiveSession, isSdpOffer,
} = require('../voiceLiveSession');

const config = {
  model: 'gpt-live-1.2', backendModel: 'gpt-6-luna', voice: 'marin',
  mcpUrl: 'https://mcp.nationalparksexplorerusa.com/mcp', idleTimeoutSeconds: 30,
  lookupsUrl: 'https://example.test/api/voice-lookups',
};
const session = () => buildLiveSession({ config, instructions: 'voice', backendInstructions: 'lookups', lookupsToken: 'call-token' });
const reply = (status, body) => ({
  ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body),
});

describe('buildLiveSession', () => {
  test('uses the live model, its own prompts and the ChatGPT and Claude lookups plus web search', () => {
    const built = session();
    expect(built.model).toBe('gpt-live-1.2');
    expect(built.instructions).toBe('voice');
    expect(built.audio.output.voice).toBe('marin');
    const { responses } = built.delegation;
    expect(built.delegation.type).toBe('responses');
    expect(responses.model).toBe('gpt-6-luna');
    expect(responses.instructions).toBe('lookups');
    const [mcp, weather, web] = responses.tools;
    expect(mcp.server_url).toBe(config.mcpUrl);
    expect(mcp.allowed_tools).toEqual([...VOICE_MCP_TOOLS]);
    expect(mcp.require_approval).toBe('never');
    expect(weather).toMatchObject({
      type: 'mcp', server_url: config.lookupsUrl, authorization: 'call-token', allowed_tools: ['get_weather'], require_approval: 'never',
    });
    expect(web.type).toBe('web_search');
  });

  test('leaves the slow planner and the link-only lookup out of a spoken call', () => {
    expect(VOICE_MCP_TOOLS).not.toContain('plan_trip');
    expect(VOICE_MCP_TOOLS).not.toContain('get_booking_links');
    expect(VOICE_MCP_TOOLS).toContain('get_live_conditions');
  });

  test('waits for the first word, rests when quiet, and is never stored', () => {
    const built = session();
    expect(built.wake_policy).toEqual({ type: 'speech' });
    expect(built.idle_timeout_s).toBe(30);
    expect(built.store).toBeUndefined();
  });

  test('a browser can end its call and nothing else', () => {
    expect(session().client.data_channel.allowed_client_events).toEqual(['session.close']);
    expect(BROWSER_EVENTS).not.toContain('session.update');
  });
});

describe('createLiveSession', () => {
  const sdp = 'v=0\r\noffer';

  test('sends the offer and returns the answer', async () => {
    const fetchImpl = jest.fn(async () => reply(201, { session: { id: 'ls_1' }, transport: { type: 'webrtc', sdp: 'v=0\r\nanswer' } }));
    const result = await createLiveSession({ sdp, session: session(), apiKey: 'test-key', fetchImpl });
    expect(result).toEqual({ id: 'ls_1', sdp: 'v=0\r\nanswer' });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/live/sessions');
    expect(JSON.parse(options.body).transport).toEqual({ type: 'webrtc', sdp });
  });

  test('throws when OpenAI refuses, so the caller can use the backup', async () => {
    const fetchImpl = jest.fn(async () => reply(400, { error: { message: 'bad field' } }));
    await expect(createLiveSession({ sdp, session: session(), apiKey: 'k', fetchImpl })).rejects.toThrow('400');
  });

  test('throws when the answer is missing', async () => {
    const fetchImpl = jest.fn(async () => reply(201, { session: { id: 'ls_1' } }));
    await expect(createLiveSession({ sdp, session: session(), apiKey: 'k', fetchImpl })).rejects.toThrow('no answer');
  });

  test('refuses anything that is not a call offer before reaching OpenAI', async () => {
    const fetchImpl = jest.fn();
    await expect(createLiveSession({ sdp: '<html>', session: session(), apiKey: 'k', fetchImpl })).rejects.toThrow('offer');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(isSdpOffer('v=0' + 'x'.repeat(70000))).toBe(false);
    expect(isSdpOffer(undefined)).toBe(false);
  });
});
