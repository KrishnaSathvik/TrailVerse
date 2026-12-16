'use strict';

// Parallel adapter: retain native Responses function-call/output items between
// rounds. The legacy adapter flattens inputs into role/content messages.
const FINAL_MODEL_ROUTE = Object.freeze({ provider: 'openai', model: 'gpt-6.1-sol', reasoningEffort: 'low' });
const { createResponsesRequest } = require('./responsesAdapter');
const { buildOpenAIRequest, normalizeResponse, normalizeOpenAIError } = require('./providers/openaiResponsesAdapter');
const { priceProviderCall } = require('./trailieTurnLedger');
const { performance } = require('perf_hooks');
const { createAnswerCollector } = require('../utils/trailieAnswerStream');

// Only bounded identifiers leave the SDK boundary; never retain raw errors,
// response bodies, arbitrary headers, prompts, or credentials in call telemetry.
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,200}$/.test(value) ? value : null;

// Explicit prompt caching for the static Trailie instructions (about 5.7k
// tokens). Without a breakpoint, gpt-6.1-sol reported every input token as a
// cache WRITE ($2.50/M) and no turn ever read one ($0.10/M). The static text
// becomes a cached developer message; everything that changes per turn (date,
// saved context, round guidance) follows it unchanged in a second developer
// message, so the model sees the same words in the same order.
// TRAILIE_PROMPT_CACHE=off restores the previous request shape.
function withPromptCache(body, instructions, cachedPrefix, env = process.env) {
  if (String(env.TRAILIE_PROMPT_CACHE || '').toLowerCase() === 'off') return body;
  if (typeof cachedPrefix !== 'string' || !cachedPrefix || typeof instructions !== 'string'
    || !instructions.startsWith(cachedPrefix)) return body;
  const rest = instructions.slice(cachedPrefix.length).replace(/^\n/, '');
  const { instructions: _dropped, ...withoutInstructions } = body;
  const head = [{ role: 'developer', content: [{ type: 'input_text', text: cachedPrefix,
    prompt_cache_breakpoint: { mode: 'explicit' } }] }];
  if (rest) head.push({ role: 'developer', content: [{ type: 'input_text', text: rest }] });
  return { ...withoutInstructions, input: [...head, ...body.input],
    prompt_cache_options: { mode: 'explicit', ttl: '30m' } };
}

function createSimpleModel({ client, route = FINAL_MODEL_ROUTE } = {}) {
  if (!client?.responses?.create) throw new TypeError('An explicitly supplied Responses client is required');
  if (route.model !== FINAL_MODEL_ROUTE.model || route.reasoningEffort !== 'low' || route.provider !== 'openai') throw new TypeError('Unsupported simple runtime route');
  return async ({ input, instructions, tools, signal, toolChoice = 'auto', onPreviewDay = null, onTextDelta = null, cachedPrefix = null }) => {
    if (onTextDelta && (tools.length || toolChoice !== 'none' || onPreviewDay)) throw new TypeError('Answer streaming requires a tool-free handoff');
    const request = createResponsesRequest({ provider: route.provider, model: route.model,
      instructions, input: [{ role: 'user', content: 'Native conversation supplied below.' }],
      tools, reasoning: { effort: route.reasoningEffort }, maxOutputTokens: 10000 });
    const body = withPromptCache({ ...buildOpenAIRequest(request), input, parallel_tool_calls: false, tool_choice: toolChoice },
      instructions, cachedPrefix);
    const started = performance.now();
    const attempt = { requestStartedAt: new Date().toISOString(), requestFinishedAt: null, failedAt: null,
      configuredTimeoutMs: Number.isFinite(client.timeout) ? client.timeout : null,
      model: route.model, reasoningEffort: route.reasoningEffort, status: 'started',
      requestBodyBytes: Buffer.byteLength(JSON.stringify(body)),
      errorClass: null, errorCode: null, upstreamRequestId: null,
      responseHeadersReceived: null, responseHeadersReceivedAt: null, timeToResponseHeadersMs: null,
      timeToFirstUsableResponseMs: null };
    let headersObserved = false;
    try {
      const streaming = typeof onPreviewDay === 'function' || typeof onTextDelta === 'function';
      const apiPending = client.responses.create(streaming ? { ...body, stream: true } : body, { signal, maxRetries: 0 });
      const pending = streaming ? (async () => {
        if (onTextDelta) {
          const collector = createAnswerCollector({ onText: onTextDelta, signal });
          for await (const event of await apiPending) collector.push(event);
          return collector.finish();
        }
        const { createCollector } = require('../utils/trailiePreviewStream');
        const collector = createCollector({ onDay: (day, index) => {
          if (!signal?.aborted) onPreviewDay(day, index);
        } });
        const stream = await apiPending;
        for await (const event of stream) collector.push(event, performance.now() - started);
        if (signal?.aborted) throw Object.assign(new Error('Preview cancelled'), { name: 'AbortError' });
        const completed = collector.finish();
        attempt.previewTiming = { firstArgumentDeltaMs: collector.metrics.firstArgumentDeltaMs,
          firstCompleteDayMs: collector.metrics.dayTimes[0]?.ms ?? null, completedMs: collector.metrics.completedMs };
        return completed;
      })() : apiPending;
      // asResponse observes the same SDK request; it does not dispatch another
      // call or consume the body. Plain promises remain supported for fixtures.
      const headers = typeof apiPending.asResponse === 'function' ? apiPending.asResponse().then(response => {
        headersObserved = true;
        attempt.responseHeadersReceived = true;
        attempt.responseHeadersReceivedAt = new Date().toISOString();
        attempt.timeToResponseHeadersMs = performance.now() - started;
        attempt.upstreamRequestId = identifier(response.headers?.get?.('x-request-id'));
      }, () => {}) : Promise.resolve();
      const raw = await pending;
      await headers;
      const result = normalizeResponse(request, raw, performance.now() - started);
      attempt.status = 'success';
      attempt.requestFinishedAt = new Date().toISOString();
      attempt.latencyMs = performance.now() - started;
      // Measures the complete parsed text/tool result, not a provisional day
      // or first token. Stream preview timings are recorded separately.
      if (result.outputText?.trim() || result.toolCalls?.length) attempt.timeToFirstUsableResponseMs = attempt.latencyMs;
      attempt.upstreamRequestId ||= identifier(raw._request_id);
      return { ...result, outputItems: raw.output || [],
        modelAttempt: attempt,
        ...priceProviderCall({ provider: route.provider, model: route.model, usage: result.usage }) };
    } catch (error) {
      const normalized = normalizeOpenAIError(error, signal);
      attempt.status = 'failure';
      attempt.failedAt = new Date().toISOString();
      attempt.latencyMs = performance.now() - started;
      attempt.errorClass = identifier(error?.constructor?.name === 'Object' ? error?.name : error?.constructor?.name);
      attempt.errorCode = normalized.code;
      attempt.upstreamRequestId ||= identifier(error?.request_id) || identifier(error?.headers?.get?.('x-request-id'));
      if (!headersObserved) {
        // HTTP errors expose headers only after SDK error-body parsing. Their
        // arrival time is unknown; don't mislabel failure time as header time.
        if (error?.headers) attempt.responseHeadersReceived = true;
        else if (['APIConnectionTimeoutError', 'APIConnectionError'].includes(attempt.errorClass)) attempt.responseHeadersReceived = false;
      }
      normalized.modelAttempt = attempt;
      throw normalized;
    }
  };
}

module.exports = { withPromptCache, createSimpleModel, FINAL_MODEL_ROUTE };
