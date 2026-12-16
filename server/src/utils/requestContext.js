'use strict';

/**
 * Per-request correlation id and verified request source.
 *
 * - The correlation id is accepted from the caller ONLY for trusted MCP
 *   traffic (req.isTrustedMcp, set by middleware/mcpBypass after a
 *   constant-time key check) and only when it matches a strict format.
 *   Everyone else gets a fresh server-minted id, so browser clients cannot
 *   inject identifiers into the logs.
 * - The source is derived from verified ingress, never from a header the
 *   caller names: 'mcp' when the MCP key verified, otherwise 'web'.
 *
 * The id is echoed in the X-Correlation-Id response header and kept in an
 * AsyncLocalStorage so logs deep in the planner can include it without
 * threading a parameter through every call.
 */

const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');

const CORRELATION_HEADER = 'x-trailverse-correlation-id';
const CORRELATION_ID = /^[A-Za-z0-9._:-]{8,128}$/;
const storage = new AsyncLocalStorage();

function validCorrelationId(value) {
  return typeof value === 'string' && CORRELATION_ID.test(value) ? value : null;
}

function classifyRequestSource(req) {
  return req?.isTrustedMcp === true ? 'mcp' : 'web';
}

function requestContext(req, res, next) {
  const source = classifyRequestSource(req);
  const supplied = source === 'mcp' ? validCorrelationId(req.headers?.[CORRELATION_HEADER]) : null;
  const correlationId = supplied || `api-${randomUUID()}`;
  req.correlationId = correlationId;
  req.requestSource = source;
  try { res.setHeader('X-Correlation-Id', correlationId); } catch { /* headers already sent */ }
  storage.run({ correlationId, source }, next);
}

function getRequestContext() {
  return storage.getStore() || {};
}

module.exports = {
  requestContext,
  getRequestContext,
  classifyRequestSource,
  validCorrelationId,
  CORRELATION_HEADER,
};
