'use strict';

/**
 * The time limit on a Talk to Trailie call, kept on the server.
 *
 * The page ends a call at its limit. This ends it with OpenAI a moment later,
 * so a page that was changed, frozen or left open can't keep a call running.
 * The timers live in this process: after a restart only the page's own limit is
 * left for calls already under way.
 */

const LIVE_SESSIONS_URL = 'https://api.openai.com/v1/live/sessions';
const LIVE_SOCKET_URL = 'wss://api.openai.com/v1/live/sessions';
const REALTIME_CALLS_URL = 'https://api.openai.com/v1/realtime/calls';
const CREATE_TIMEOUT_MS = 12000;
const REQUEST_TIMEOUT_MS = 10000;
const SETTLE_MS = 1500;
const WARN_BEFORE_SECONDS = 60;
const GRACE_SECONDS = 15; // connecting takes a moment, and the page goes first

/**
 * Places a call on OpenAI Realtime with the browser's WebRTC offer.
 * Resolves to { id, sdp }. The id is what lets the server end the call.
 */
async function createRealtimeCall({ sdp, session, apiKey, fetchImpl = globalThis.fetch }) {
  const form = new FormData();
  form.set('sdp', sdp);
  form.set('session', JSON.stringify(session));
  const response = await fetchImpl(REALTIME_CALLS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`OpenAI realtime call failed (${response.status}): ${text.slice(0, 500)}`);
  const id = String(response.headers.get('Location') || '').split('/').pop() || null;
  return { id, sdp: text };
}

/** Sends one event to a running GPT-Live call from the server. Resolves once it is taken, or the call is closed. */
function sendToLiveCall({ id, event, apiKey, WebSocketImpl = globalThis.WebSocket }) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocketImpl(`${LIVE_SOCKET_URL}/${encodeURIComponent(id)}/attach`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    let settled = false;
    let taken = null;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(taken);
      try { socket.close(); } catch { /* already closed */ }
      if (error) reject(error); else resolve();
    };
    const timer = setTimeout(() => finish(new Error('no answer in time')), REQUEST_TIMEOUT_MS);
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify(event));
      // Closing has its own reply. Anything else only answers when it is refused.
      if (event.type !== 'session.close') taken = setTimeout(finish, SETTLE_MS);
    });
    socket.addEventListener('message', ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (message.type === 'session.closed') finish();
      else if (message.type === 'error') finish(new Error(message.error?.message || 'refused'));
    });
    socket.addEventListener('error', () => finish(new Error('could not reach the call')));
    socket.addEventListener('close', () => finish(new Error('the call was already over')));
  });
}

async function hangUp({ url, apiKey, fetchImpl }) {
  const response = await fetchImpl(`${url}/hangup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  // 404: the visitor had already ended it, which is how nearly every call ends.
  if (!response.ok && response.status !== 404) throw new Error(`hang up refused (${response.status})`);
}

async function endCall({ engine, id, apiKey, fetchImpl = globalThis.fetch, WebSocketImpl }) {
  const path = encodeURIComponent(id);
  if (engine === 'realtime') return hangUp({ url: `${REALTIME_CALLS_URL}/${path}`, apiKey, fetchImpl });
  try {
    return await sendToLiveCall({ id, event: { type: 'session.close' }, apiKey, WebSocketImpl });
  } catch {
    return hangUp({ url: `${LIVE_SESSIONS_URL}/${path}`, apiKey, fetchImpl });
  }
}

/** Lets a GPT-Live visitor hear that the call is nearly over. The page shows it on either engine. */
const MINUTE_LEFT = {
  type: 'session.commentary.append',
  delegation_id: null,
  content: 'About one minute is left in this call. At the next natural pause, tell the traveler so in one short sentence, then carry on.',
};

/** Starts the clock on a call that was just placed. */
function limitCall({ engine, id, limitSeconds, ...io }) {
  if (!id) {
    console.error('[Voice] No call id from OpenAI, so only the page can end this call', { engine });
    return;
  }
  const after = (seconds, work) => {
    const timer = setTimeout(work, seconds * 1000);
    timer.unref?.(); // never keeps the server from shutting down
  };
  if (engine === 'live') {
    after(limitSeconds - WARN_BEFORE_SECONDS, () => {
      sendToLiveCall({ id, event: MINUTE_LEFT, ...io }).catch(() => {}); // usually already over
    });
  }
  after(limitSeconds + GRACE_SECONDS, () => {
    endCall({ engine, id, ...io }).catch((err) => {
      console.error('[Voice] Could not end a call at its limit:', { engine, reason: err.message });
    });
  });
}

module.exports = { GRACE_SECONDS, WARN_BEFORE_SECONDS, createRealtimeCall, endCall, limitCall, sendToLiveCall };
