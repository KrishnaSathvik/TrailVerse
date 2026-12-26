const {
  GRACE_SECONDS, WARN_BEFORE_SECONDS, createRealtimeCall, endCall, limitCall, sendToLiveCall,
} = require('../voiceCallLimit');

/** A socket that records what it was sent and answers as told. */
function sockets(answer = () => {}) {
  const opened = [];
  return {
    opened,
    WebSocketImpl: class {
      constructor(url, options) {
        this.url = url;
        this.options = options;
        this.on = {};
        this.sent = [];
        opened.push(this);
        Promise.resolve().then(() => this.emit('open'));
      }

      addEventListener(type, handler) { this.on[type] = handler; }

      emit(type, event = {}) { this.on[type]?.(event); }

      send(text) {
        this.sent.push(JSON.parse(text));
        answer(this);
      }

      close() { this.closed = true; }
    },
  };
}
const closes = socket => socket.emit('message', { data: '{"type":"session.closed"}' });
const refuses = socket => socket.emit('message', { data: '{"type":"error","error":{"message":"no"}}' });
const reply = status => jest.fn(async () => ({ ok: status < 300, status }));

describe('createRealtimeCall', () => {
  test('sends the offer with the session and keeps the call id', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: true, status: 201, text: async () => 'v=0 answer', headers: new Headers({ Location: '/v1/realtime/calls/rtc_9' }),
    }));
    const call = await createRealtimeCall({ sdp: 'v=0 offer', session: { model: 'm' }, apiKey: 'k', fetchImpl });
    expect(call).toEqual({ id: 'rtc_9', sdp: 'v=0 answer' });
    const [url, { body, headers }] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/realtime/calls');
    expect(headers.Authorization).toBe('Bearer k');
    expect(body.get('sdp')).toBe('v=0 offer');
    expect(JSON.parse(body.get('session'))).toEqual({ model: 'm' });
  });

  test('throws when OpenAI refuses', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 400, text: async () => 'bad', headers: new Headers() }));
    await expect(createRealtimeCall({ sdp: 'v=0', session: {}, apiKey: 'k', fetchImpl })).rejects.toThrow('400');
  });
});

describe('endCall', () => {
  test('hangs up a Realtime call, and one that is already over is fine', async () => {
    for (const status of [200, 404]) {
      const fetchImpl = reply(status);
      await endCall({ engine: 'realtime', id: 'rtc_1', apiKey: 'k', fetchImpl });
      expect(fetchImpl.mock.calls[0][0]).toBe('https://api.openai.com/v1/realtime/calls/rtc_1/hangup');
    }
    await expect(endCall({ engine: 'realtime', id: 'rtc_1', apiKey: 'k', fetchImpl: reply(500) })).rejects.toThrow('500');
  });

  test('closes a GPT-Live call from the server', async () => {
    const { opened, WebSocketImpl } = sockets(closes);
    const fetchImpl = reply(200);
    await endCall({ engine: 'live', id: 'ls_1', apiKey: 'k', fetchImpl, WebSocketImpl });
    expect(opened[0].url).toBe('wss://api.openai.com/v1/live/sessions/ls_1/attach');
    expect(opened[0].options.headers.Authorization).toBe('Bearer k');
    expect(opened[0].sent).toEqual([{ type: 'session.close' }]);
    expect(opened[0].closed).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('hangs up a GPT-Live call when closing it does not work', async () => {
    const { WebSocketImpl } = sockets(refuses);
    const fetchImpl = reply(200);
    await endCall({ engine: 'live', id: 'ls_1', apiKey: 'k', fetchImpl, WebSocketImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.openai.com/v1/live/sessions/ls_1/hangup');
  });
});

describe('sendToLiveCall', () => {
  test('gives up on a call that never answers', async () => {
    jest.useFakeTimers();
    const { opened, WebSocketImpl } = sockets();
    const sending = expect(sendToLiveCall({ id: 'ls_1', event: { type: 'session.close' }, apiKey: 'k', WebSocketImpl })).rejects.toThrow('in time');
    await jest.advanceTimersByTimeAsync(11000);
    await sending;
    expect(opened[0].closed).toBe(true);
    jest.useRealTimers();
  });
});

describe('limitCall', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('mentions the last minute on GPT-Live, then ends the call just after the page would', async () => {
    const { opened, WebSocketImpl } = sockets(socket => { if (socket.sent[0].type === 'session.close') closes(socket); });
    limitCall({ engine: 'live', id: 'ls_1', limitSeconds: 300, apiKey: 'k', fetchImpl: reply(200), WebSocketImpl });
    await jest.advanceTimersByTimeAsync((300 - WARN_BEFORE_SECONDS) * 1000 - 1);
    expect(opened).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(5000);
    expect(opened).toHaveLength(1);
    expect(opened[0].sent[0]).toMatchObject({ type: 'session.commentary.append', delegation_id: null });
    expect(opened[0].closed).toBe(true);
    await jest.advanceTimersByTimeAsync(WARN_BEFORE_SECONDS * 1000 - 5000);
    expect(opened).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(GRACE_SECONDS * 1000 + 1);
    expect(opened).toHaveLength(2);
    expect(opened[1].sent[0]).toEqual({ type: 'session.close' });
  });

  test('ends a backup call too', async () => {
    const fetchImpl = reply(200);
    limitCall({ engine: 'realtime', id: 'rtc_1', limitSeconds: 600, apiKey: 'k', fetchImpl });
    await jest.advanceTimersByTimeAsync(600 * 1000);
    expect(fetchImpl).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(GRACE_SECONDS * 1000 + 1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
