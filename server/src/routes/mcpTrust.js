'use strict';

/**
 * Service-to-service key verification without disclosure.
 *
 * GET /api/mcp/trust answers only whether THIS request carried a key that
 * matched MCP_BYPASS_KEY (the constant-time check in middleware/mcpBypass).
 * It never returns the key, its length, a hash or whether the backend has a
 * key configured, so calling it without the key teaches an outsider nothing.
 * The MCP server calls it with its own key to report verified match/mismatch.
 */

const express = require('express');
const router = express.Router();

router.get('/trust', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ trusted: req.isTrustedMcp === true, source: req.requestSource || 'web' });
});

module.exports = router;
