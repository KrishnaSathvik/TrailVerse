'use strict';

/**
 * Safe deployment identity for health endpoints.
 *
 * Render sets RENDER_GIT_COMMIT / RENDER_GIT_BRANCH in the runtime
 * environment of Git-backed services. APP_BUILD_COMMIT / APP_BUILD_BRANCH /
 * APP_BUILD_TIME let any other host supply the same facts. Values that do not
 * look like a commit, branch or timestamp are reported as "unknown" rather
 * than echoed, so this can never leak an arbitrary environment value.
 */

const PROCESS_STARTED_AT = new Date().toISOString();
const COMMIT = /^[0-9a-f]{7,40}$/i;
const BRANCH = /^[A-Za-z0-9._/-]{1,100}$/;

function pick(re, ...values) {
  for (const value of values) if (typeof value === 'string' && re.test(value)) return value;
  return 'unknown';
}

function deploymentInfo({ service = 'trailverse-api', env = process.env } = {}) {
  const builtAt = typeof env.APP_BUILD_TIME === 'string' && !Number.isNaN(Date.parse(env.APP_BUILD_TIME))
    ? new Date(env.APP_BUILD_TIME).toISOString() : 'unknown';
  return {
    service,
    commit: pick(COMMIT, env.RENDER_GIT_COMMIT, env.APP_BUILD_COMMIT),
    branch: pick(BRANCH, env.RENDER_GIT_BRANCH, env.APP_BUILD_BRANCH),
    builtAt,
    processStartedAt: PROCESS_STARTED_AT,
  };
}

module.exports = { deploymentInfo };
