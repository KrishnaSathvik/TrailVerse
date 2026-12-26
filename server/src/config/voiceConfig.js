/**
 * Trailie Voice configuration.
 * Model/voice defaults are env-overridable; Marin is the only product voice.
 *
 * Two engines share the same limits, screens and lookups' rules:
 *   live     — GPT-Live (services/voiceLiveSession.js)
 *   realtime — the OpenAI Realtime path, kept as the backup
 *
 * VOICE_ENGINE picks who gets which:
 *   preview (default) — admins get live, every visitor gets realtime
 *   live              — everyone gets live; realtime takes over if a live call can't start
 *   realtime          — everyone gets realtime (the quick way back)
 */

const VOICE_ENGINES = new Set(['preview', 'live', 'realtime']);
const ALLOWED_LIVE_MODELS = new Set(['gpt-live-1.2', 'gpt-live-1.1']);
const ALLOWED_LIVE_BACKEND_MODELS = new Set(['gpt-6-luna', 'gpt-6.2-sol']);
const DEFAULT_MCP_URL = 'https://mcp.nationalparksexplorerusa.com/mcp';
const DEFAULT_SERVER_URL = 'https://trailverse.onrender.com';

const ALLOWED_REALTIME_MODELS = new Set([
  'gpt-realtime-2.1',
  'gpt-realtime-2.1-mini',
  'gpt-realtime-2',
  'gpt-realtime-1.5',
  // Legacy alias kept for emergency rollback only (deprecated by OpenAI).
  'gpt-realtime',
]);

const ALLOWED_VOICES = new Set(['marin']);

const ALLOWED_REASONING_EFFORT = new Set(['none', 'low', 'medium', 'high', 'xhigh']);

function pick(envName, allowed, fallback) {
  const raw = String(process.env[envName] || fallback).trim().toLowerCase();
  if (allowed.has(raw)) return raw;
  console.warn(`[Voice] Unsupported ${envName}="${raw}", falling back to ${fallback}`);
  return fallback;
}

const resolveVoiceEngineMode = () => pick('VOICE_ENGINE', VOICE_ENGINES, 'preview');

/** The engine for one caller. A caller may ask for the backup, never for live. */
function engineFor({ isAdmin = false, backup = false } = {}) {
  const mode = resolveVoiceEngineMode();
  if (backup || mode === 'realtime') return 'realtime';
  if (mode === 'live') return 'live';
  return isAdmin ? 'live' : 'realtime';
}

/** How long one call may last. Accounts get longer than guests. */
const callLimitSeconds = ({ signedIn = false } = {}) => (signedIn ? 10 : 5) * 60;

function getLiveVoiceConfig() {
  return {
    model: pick('VOICE_LIVE_MODEL', ALLOWED_LIVE_MODELS, 'gpt-live-1.2'),
    backendModel: pick('VOICE_LIVE_BACKEND_MODEL', ALLOWED_LIVE_BACKEND_MODELS, 'gpt-6-luna'),
    voice: resolveVoiceName(),
    mcpUrl: String(process.env.VOICE_MCP_URL || DEFAULT_MCP_URL).trim(),
    // This server's own lookups for a running call (routes/voiceLookups.js). Render sets the address.
    lookupsUrl: `${String(process.env.RENDER_EXTERNAL_URL || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '')}/api/voice-lookups`,
    // Quiet for this long: the call waits at OpenAI's lower standby rate until the next word.
    idleTimeoutSeconds: 30,
  };
}

function resolveVoiceRealtimeModel() {
  const raw = String(process.env.VOICE_REALTIME_MODEL || 'gpt-realtime-2.1').trim();
  if (ALLOWED_REALTIME_MODELS.has(raw)) return raw;
  console.warn(`[Voice] Unsupported VOICE_REALTIME_MODEL="${raw}", falling back to gpt-realtime-2.1`);
  return 'gpt-realtime-2.1';
}

function resolveVoiceName() {
  const raw = String(process.env.VOICE_NAME || 'marin').trim().toLowerCase();
  if (ALLOWED_VOICES.has(raw)) return raw;
  console.warn(`[Voice] Unsupported VOICE_NAME="${raw}", falling back to marin`);
  return 'marin';
}

/** Local/dev flag: enable Realtime barge-in (mic stays hot while Trailie speaks). */
function resolveVoiceBargeIn() {
  return String(process.env.VOICE_BARGE_IN || '').trim().toLowerCase() === 'true';
}

function resolveVoiceReasoningEffort() {
  const raw = String(process.env.VOICE_REASONING_EFFORT || 'low').trim().toLowerCase();
  if (ALLOWED_REASONING_EFFORT.has(raw)) return raw;
  return 'low';
}

/** Idle connected session timeout (ms) before server-side tool tokens expire. */
function resolveVoiceSessionTtlMs() {
  const n = Number(process.env.VOICE_SESSION_TTL_MS);
  if (Number.isFinite(n) && n >= 60_000 && n <= 24 * 60 * 60 * 1000) return n;
  return 2 * 60 * 60 * 1000; // 2h
}

function getVoiceConfig() {
  return {
    model: resolveVoiceRealtimeModel(),
    voice: resolveVoiceName(),
    bargeIn: resolveVoiceBargeIn(),
    reasoningEffort: resolveVoiceReasoningEffort(),
    sessionTtlMs: resolveVoiceSessionTtlMs(),
  };
}

module.exports = {
  callLimitSeconds,
  engineFor,
  getLiveVoiceConfig,
  resolveVoiceEngineMode,
  ALLOWED_REALTIME_MODELS,
  ALLOWED_VOICES,
  getVoiceConfig,
  resolveVoiceRealtimeModel,
  resolveVoiceName,
  resolveVoiceBargeIn,
  resolveVoiceReasoningEffort,
  resolveVoiceSessionTtlMs,
};
