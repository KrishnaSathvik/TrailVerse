'use strict';

/**
 * Trailie's own lookups for GPT-Live, as a small MCP server that only a running
 * call can use. They stay apart from the public MCP server, whose tools ChatGPT
 * and Claude have reviewed.
 *
 * Listing the tools is open, because OpenAI drops every lookup of a call when
 * one server's list fails. Using one needs the call's own token.
 */

const express = require('express');
const { validateVoiceToolSession } = require('../services/voiceSessionStore');
const { VOICE_WEATHER_TOOL, voiceWeather } = require('../services/voiceWeather');

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_LOOKUPS_PER_CALL = 40;

const router = express.Router();
const { name, description, parameters } = VOICE_WEATHER_TOOL;
const TOOLS = [{ name, description, inputSchema: parameters, annotations: { readOnlyHint: true, openWorldHint: true } }];

async function callTool(params, authorization) {
  const say = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
  if (params?.name !== name) return say('Unknown lookup.', true);
  const { ok, entry } = validateVoiceToolSession(String(authorization || '').replace(/^Bearer\s+/i, '').trim());
  if (!ok) return say('The weather check is not available in this call. Say the weather could not be checked.', true);
  entry.lookups = (entry.lookups || 0) + 1;
  if (entry.lookups > MAX_LOOKUPS_PER_CALL) return say('Too many weather checks in this call. Use the earlier results.', true);
  return say(await voiceWeather(params.arguments));
}

router.post('/', async (req, res) => {
  const { id, method, params } = req.body && !Array.isArray(req.body) ? req.body : {};
  // A message without an id is a notification: it gets no answer.
  if (id === undefined) return res.status(typeof method === 'string' ? 202 : 400).end();
  const answer = result => res.json({ jsonrpc: '2.0', id, result });
  try {
    if (method === 'initialize') {
      const wanted = params?.protocolVersion;
      return answer({
        protocolVersion: PROTOCOL_VERSIONS.includes(wanted) ? wanted : PROTOCOL_VERSIONS[1],
        capabilities: { tools: {} },
        serverInfo: { name: 'trailie-voice', version: '1.0.0' },
      });
    }
    if (method === 'ping') return answer({});
    if (method === 'tools/list') return answer({ tools: TOOLS });
    if (method === 'tools/call') return answer(await callTool(params, req.headers.authorization));
    return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  } catch (err) {
    console.error('[Voice] Lookup failed:', err.message);
    return res.json({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Lookup failed' } });
  }
});

// No streams and no sessions to end.
router.all('/', (req, res) => res.set('Allow', 'POST').status(405).end());

module.exports = router;
