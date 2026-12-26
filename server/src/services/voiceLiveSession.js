'use strict';

/**
 * A Talk to Trailie call on GPT-Live.
 *
 * The browser sends its WebRTC offer here and gets OpenAI's answer back, so the
 * whole session (prompts, model, lookups) is set on the server. The lookups are
 * TrailVerse's own MCP tools, the ones ChatGPT and Claude use, plus weather for
 * any U.S. place (routes/voiceLookups.js) and OpenAI's web search. OpenAI runs
 * them, so the browser never calls one and only sees that a lookup is under way.
 */

const LIVE_SESSIONS_URL = 'https://api.openai.com/v1/live/sessions';
const CREATE_TIMEOUT_MS = 12000;
const MAX_SDP_LENGTH = 64 * 1024;

// The informational MCP tools. plan_trip takes too long to wait for by voice,
// and get_booking_links returns links, which cannot be spoken.
const VOICE_MCP_TOOLS = Object.freeze([
  'get_park_details',
  'get_live_conditions',
  'find_things_to_do',
  'find_events',
  'search_parks',
  'compare_parks',
]);

// All a browser may send on the data channel. It cannot change the prompts,
// the lookups or the model of a running call.
const BROWSER_EVENTS = Object.freeze(['session.close']);

function isSdpOffer(value) {
  return typeof value === 'string' && value.length <= MAX_SDP_LENGTH && value.startsWith('v=0');
}

/** `lookupsToken` lets this call, and only this call, use the server's own lookups. */
function buildLiveSession({ config, instructions, backendInstructions, lookupsToken }) {
  return {
    model: config.model,
    instructions,
    audio: { output: { voice: config.voice } },
    // Listening starts with the visitor's first word, and a quiet call waits on standby.
    wake_policy: { type: 'speech' },
    idle_timeout_s: config.idleTimeoutSeconds,
    client: { data_channel: { allowed_client_events: [...BROWSER_EVENTS] } },
    delegation: {
      type: 'responses',
      responses: {
        model: config.backendModel,
        instructions: backendInstructions,
        reasoning: { effort: 'low' },
        text: { verbosity: 'low' },
        tools: [
          {
            type: 'mcp',
            server_label: 'trailverse',
            server_url: config.mcpUrl,
            allowed_tools: [...VOICE_MCP_TOOLS],
            require_approval: 'never',
          },
          {
            type: 'mcp',
            server_label: 'trailie_weather',
            server_url: config.lookupsUrl,
            authorization: lookupsToken,
            allowed_tools: ['get_weather'],
            require_approval: 'never',
          },
          {
            type: 'web_search',
            search_context_size: 'low',
            user_location: { type: 'approximate', country: 'US' },
          },
        ],
      },
    },
  };
}

/** Starts the call. Resolves to { id, sdp }, or throws so the caller can use the backup. */
async function createLiveSession({ sdp, session, apiKey, fetchImpl }) {
  if (!isSdpOffer(sdp)) throw new Error('Invalid WebRTC offer');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CREATE_TIMEOUT_MS);
  try {
    const response = await fetchImpl(LIVE_SESSIONS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, transport: { type: 'webrtc', sdp } }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = String(await response.text().catch(() => '')).slice(0, 500);
      throw new Error(`OpenAI live session failed (${response.status}): ${detail}`);
    }
    const data = await response.json();
    if (!data?.transport?.sdp) throw new Error('OpenAI live session returned no answer');
    return { id: data.session?.id || null, sdp: data.transport.sdp };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  BROWSER_EVENTS,
  VOICE_MCP_TOOLS,
  buildLiveSession,
  createLiveSession,
  isSdpOffer,
};
