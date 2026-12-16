import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { assess, collect } from './collect-security-audits.mjs';
import { evaluateException, scopeHash, findingsHash, sha256 } from './development-exception.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const policyPath = '.github/security/development-exception.json';
const proposal = JSON.parse(readFileSync(join(repository, policyPath)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/development-audit-2026-12-16.json', import.meta.url)));
// The retained audit reports describe the dependency graph that the record was
// approved against, so the evaluator is exercised with the exact manifests and
// lockfiles that the record binds (retained alongside the reports), not with
// whatever the live workspaces contain today. evaluateException() still
// verifies every byte against the record's SHA-256 bindings.
const boundFiles = JSON.parse(gunzipSync(readFileSync(new URL(
  './fixtures/development-exception-bound-files-2026-12-16.json.gz', import.meta.url))).toString('utf8')).files;
const NOW = Date.parse('2026-12-16T20:00:00Z');
const ADVISORY = 'GHSA-c6wh-w8c3-cv3g';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'trailverse-exception-test-'));
  for (const file of Object.keys(proposal.files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), boundFiles[file]);
  }
  mkdirSync(dirname(join(root, policyPath)), { recursive: true });
  const policy = structuredClone(proposal);
  // Synthetic test approval exists only in this temporary fixture, never source.
  policy.status = 'approved';
  policy.approval = { approvedBy: 'KrishnaSathvik', approvedAt: '2026-12-16T19:00:00Z',
    scopeSha256: policy.scopeSha256, decisionReference: 'TEST ONLY — not real approval' };
  const reports = new Map();
  const records = [];
  for (const scope of ['.', 'next-frontend', 'server']) {
    for (const production of [false, true]) {
      const report = structuredClone(fixture.scopes[scope][production ? 'production' : 'full']);
      reports.set(`${scope}:${production}`, report);
      const exitCode = report.metadata.vulnerabilities.total ? 1 : 0;
      records.push({ scope, production, exitCode, signal: null, executionError: null,
        rawFailure: assess({ status: exitCode, stdout: JSON.stringify(report) }, production) });
    }
  }
  const save = () => writeFileSync(join(root, policyPath), JSON.stringify(policy));
  // Re-derive the approval binding after a test deliberately edits the scope, so
  // that only the evaluator check under test can be what rejects the record.
  const rebind = () => {
    policy.scopeSha256 = scopeHash(policy); policy.approval.scopeSha256 = policy.scopeSha256; save();
  };
  save();
  return { root, policy, reports, records, save, rebind,
    dispose: () => rmSync(root, { recursive: true, force: true }) };
}

function caseTest(name, fn) {
  test(name, () => { const context = setup(); try { fn(context); } finally { context.dispose(); } });
}
const evaluate = c => evaluateException({ ...c, now: NOW });
function denied(c) { assert.notEqual(evaluate(c).status, 'accepted'); }
function rejectedWith(c, pattern) {
  const outcome = evaluate(c);
  assert.equal(outcome.status, 'rejected');
  assert.match(outcome.reason, pattern);
  assert.deepEqual(outcome.waived, []);
}
// Present a full-tree report as the raw collector would have recorded it.
function setFullReport(c, scope, report) {
  c.reports.set(`${scope}:false`, report);
  const record = c.records.find(r => r.scope === scope && !r.production);
  record.exitCode = report.metadata.vulnerabilities.total ? 1 : 0;
  record.rawFailure = assess({ status: record.exitCode, stdout: JSON.stringify(report) }, false);
}
const serverFull = c => c.reports.get('server:false');

test('checked-in policy has a recognized lifecycle state and matches scope digest', () => {
  assert.ok(['proposed', 'approved', 'revoked'].includes(proposal.status));
  if (proposal.status === 'proposed') assert.equal(proposal.approval, null);
  assert.equal(scopeHash(proposal), proposal.scopeSha256);
});
test('checked-in policy is the narrow server-only Jest/glob exception', () => {
  assert.equal(proposal.id, 'trailverse-dev-jest-glob-2026-12-16');
  assert.equal(proposal.expiresAt, '2027-03-16T00:00:00Z');
  assert.deepEqual(Object.keys(proposal.scopes), ['server']);
  assert.deepEqual(proposal.scopes.server.advisoryPaths, [
    { advisory: ADVISORY, package: 'glob', version: '7.2.3', location: 'node_modules/glob' }]);
  assert.ok(Object.hasOwn(proposal.files, 'docs/releases/remaining-ci-dependency-paths-2026-12-16.json'));
});
test('retained fixture matches the recorded findings fingerprint and has no other findings', () => {
  assert.equal(findingsHash(fixture.scopes.server.full), proposal.scopes.server.findingsSha256);
  assert.equal(fixture.scopes.server.full.metadata.vulnerabilities.total, 18);
  for (const [scope, trees] of Object.entries(fixture.scopes)) {
    for (const [tree, report] of Object.entries(trees)) {
      if (scope === 'server' && tree === 'full') continue;
      assert.equal(report.metadata.vulnerabilities.total, 0, `${scope} ${tree}`);
    }
  }
});
caseTest('recorded 18 findings and cyclic Jest propagation pass only with synthetic approval', c => {
  const outcome = evaluate(c);
  assert.equal(outcome.status, 'accepted', outcome.reason);
  assert.deepEqual(outcome.waived, ['server']);
});
for (const state of ['proposed', 'revoked', 'unknown']) {
  caseTest(`${state} approval cannot waive findings`, c => { c.policy.status = state; c.save(); denied(c); });
}
for (const field of ['approvedBy', 'approvedAt', 'decisionReference', 'scopeSha256']) {
  caseTest(`missing approval ${field} blocks`, c => { delete c.policy.approval[field]; c.save(); denied(c); });
}
caseTest('absent approval, blank reference, other approver or other owner blocks', c => {
  const saved = structuredClone(c.policy);
  for (const mutate of [
    p => { p.approval = null; },
    p => { p.approval.decisionReference = '   '; },
    p => { p.approval.approvedBy = 'someone-else'; },
    p => { p.owner = 'someone-else'; p.approval.approvedBy = 'someone-else'; },
  ]) {
    Object.assign(c.policy, structuredClone(saved)); mutate(c.policy); c.save(); denied(c);
  }
});
caseTest('future or invalid approval timestamp blocks', c => {
  for (const date of ['2026-12-17T00:00:00Z', '2026-02-30T00:00:00Z', 'not a date', '2026-12-16T15:32:01.000Z']) {
    c.policy.approval.approvedAt = date; c.save(); denied(c);
  }
});
caseTest('expiry blocks exactly at midnight and after, but not one millisecond before', c => {
  const expiry = Date.parse(c.policy.expiresAt);
  assert.equal(expiry, Date.parse('2027-03-16T00:00:00Z'));
  assert.equal(evaluateException({ ...c, now: expiry - 1 }).status, 'accepted');
  assert.equal(evaluateException({ ...c, now: expiry }).status, 'rejected');
  assert.equal(evaluateException({ ...c, now: expiry + 1 }).status, 'rejected');
});
caseTest('changing expiry cannot renew approval', c => {
  c.policy.expiresAt = '2027-06-16T00:00:00Z'; c.rebind();
  rejectedWith(c, /expired or expiry changed/);
});
caseTest('the expired 2026-10-16 exception id is no longer recognized', c => {
  c.policy.id = 'trailverse-dev-tools-2026-10-16'; c.save();
  rejectedWith(c, /Unsupported exception/);
});
caseTest('exception cannot be widened to next-frontend or the root workspace', c => {
  c.policy.scopes['next-frontend'] = structuredClone(c.policy.scopes.server); c.rebind();
  rejectedWith(c, /Unexpected exception workspace/);
  delete c.policy.scopes['next-frontend'];
  c.policy.scopes['.'] = structuredClone(c.policy.scopes.server); c.rebind();
  rejectedWith(c, /Unexpected exception workspace/);
});
for (const file of Object.keys(proposal.files)) {
  caseTest(`dependency or graph drift blocks: ${file}`, c => {
    writeFileSync(join(c.root, file), readFileSync(join(c.root, file), 'utf8') + '\n');
    rejectedWith(c, /Dependency or graph drift/);
  });
}
caseTest('missing bound evidence file or an unbound extra file blocks', c => {
  const evidence = 'docs/releases/remaining-ci-dependency-paths-2026-12-16.json';
  delete c.policy.files[evidence]; c.rebind();
  rejectedWith(c, /Incomplete dependency binding/);
  c.policy.files[evidence] = proposal.files[evidence];
  c.policy.files['server/extra.json'] = '0'.repeat(64); c.rebind();
  rejectedWith(c, /Incomplete dependency binding/);
});
caseTest('mixed approved and unapproved advisory on same package blocks', c => {
  const finding = serverFull(c).vulnerabilities.glob;
  finding.via.push({ ...finding.via[0], url: 'https://github.com/advisories/GHSA-new0-new0-new0' });
  denied(c);
});
caseTest('unapproved advisory blocks even when the findings fingerprint is rebound', c => {
  serverFull(c).vulnerabilities.glob.via[0].url = 'https://github.com/advisories/GHSA-new0-new0-new0';
  c.policy.scopes.server.findingsSha256 = findingsHash(serverFull(c)); c.rebind();
  rejectedWith(c, /Unapproved advisory/);
});
caseTest('changed severity, source, range, path, or propagation blocks', c => {
  const original = structuredClone(serverFull(c));
  for (const mutate of [
    r => { r.vulnerabilities.glob.severity = 'critical'; },
    r => { r.vulnerabilities.glob.via[0].range = '<99'; },
    r => { r.vulnerabilities.glob.via[0].source++; },
    r => { r.vulnerabilities.glob.nodes.push('node_modules/new/node_modules/glob'); },
    r => { r.vulnerabilities['test-exclude'].via.push('unknown-package'); },
    r => { delete r.vulnerabilities['test-exclude']; },
  ]) {
    const report = structuredClone(original); mutate(report); c.reports.set('server:false', report); denied(c);
  }
});
caseTest('development-only lockfile path is required even when every binding is rebound', c => {
  const lockPath = join(c.root, 'server/package-lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  delete lock.packages['node_modules/glob'].dev;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
  c.policy.files['server/package-lock.json'] = sha256(readFileSync(lockPath)); c.rebind();
  rejectedWith(c, /Non-development path: server\/node_modules\/glob/);
});
caseTest('approved advisory/path set must match exactly', c => {
  c.policy.scopes.server.advisoryPaths.push({ advisory: ADVISORY, package: 'glob', version: '10.5.0',
    location: 'node_modules/jest-config/node_modules/glob' });
  c.rebind();
  rejectedWith(c, /Advisory\/path scope differs: server/);
  c.policy.scopes.server.advisoryPaths = []; c.rebind();
  rejectedWith(c, /Advisory\/path scope differs: server/);
});
caseTest('new low vulnerability in the root full tree blocks even without moderate exit', c => {
  const report = c.reports.get('.:false');
  report.vulnerabilities.new = { severity: 'low' };
  report.metadata.vulnerabilities.low = report.metadata.vulnerabilities.total = 1;
  rejectedWith(c, /non-waivable workspace finding: \. \(full\)/);
});
caseTest('the approved advisory in the next-frontend full tree is not waived', c => {
  setFullReport(c, 'next-frontend', structuredClone(serverFull(c)));
  rejectedWith(c, /non-waivable workspace finding: next-frontend \(full\)/);
});
caseTest('the approved advisory in the root full tree is not waived', c => {
  setFullReport(c, '.', structuredClone(serverFull(c)));
  rejectedWith(c, /non-waivable workspace finding: \. \(full\)/);
});
for (const scope of ['.', 'next-frontend', 'server']) {
  caseTest(`any production finding blocks, including the approved advisory: ${scope}`, c => {
    c.reports.set(`${scope}:true`, structuredClone(serverFull(c)));
    rejectedWith(c, /non-waivable workspace finding/);
  });
}
caseTest('missing or duplicate scope blocks', c => {
  c.records.pop(); denied(c);
  c.records.push(c.records[0]); denied(c);
});
caseTest('failed scan, timeout, malformed report and unexpected exits cannot be waived', c => {
  const record = c.records.find(r => r.scope === 'server' && !r.production);
  const saved = { ...record };
  for (const change of [ { exitCode: 0 }, { exitCode: 2 }, { exitCode: null },
    { executionError: 'network unavailable' }, { signal: 'SIGKILL' }, { rawFailure: 'invalid audit JSON' },
    { rawFailure: 'unsupported or inconsistent audit report' } ]) {
    Object.assign(record, saved, change); denied(c);
  }
});
caseTest('malformed, missing and scope-rebound policy cannot activate', c => {
  writeFileSync(join(c.root, policyPath), '{'); denied(c);
  rmSync(join(c.root, policyPath)); denied(c);
  c.policy.scopeSha256 = '0'.repeat(64); c.save(); denied(c);
});
caseTest('advisory-free cycle is rejected even with a rebound test fingerprint', c => {
  const report = serverFull(c);
  report.vulnerabilities.glob.via = ['test-exclude'];
  report.vulnerabilities.glob.effects = ['test-exclude'];
  c.policy.scopes.server.findingsSha256 = findingsHash(report); c.rebind();
  denied(c);
});
caseTest('upgrade recommendation changes do not change the vulnerability scope', c => {
  serverFull(c).vulnerabilities.glob.fixAvailable = false;
  assert.equal(evaluate(c).status, 'accepted');
});
caseTest('npm\'s nondeterministic effects for the cyclic Jest graph do not change the scope', c => {
  // Observed between repeated npm 10 runs on the unchanged lockfile: some
  // reverse edges to @jest/core are omitted from `effects`.
  const report = serverFull(c);
  report.vulnerabilities['@jest/reporters'].effects = [];
  report.vulnerabilities['jest-runner'].effects = ['jest-config'];
  report.vulnerabilities['jest-config'].effects.reverse();
  const outcome = evaluate(c);
  assert.equal(outcome.status, 'accepted', outcome.reason);
});
caseTest('an effects entry that is not a recorded dependent blocks', c => {
  serverFull(c).vulnerabilities.glob.effects.push('express');
  rejectedWith(c, /Unrecorded effect: server\/glob -> express/);
  serverFull(c).vulnerabilities.glob.effects.pop();
  serverFull(c).vulnerabilities.glob.effects.push('jest');
  rejectedWith(c, /Unrecorded effect: server\/glob -> jest/);
});
caseTest('collector retains raw failure/output while approved policy changes only final disposition', c => {
  const output = join(c.root, 'output');
  let calls = 0;
  const run = (_cmd, args, options) => {
    calls++;
    const scope = options.cwd === c.root ? '.' : options.cwd.slice(c.root.length + 1);
    const report = c.reports.get(`${scope}:${args.includes('--omit=dev')}`);
    return { status: report.metadata.vulnerabilities.total ? 1 : 0, stdout: JSON.stringify(report), stderr: '' };
  };
  assert.equal(collect({ root: c.root, output, run, now: NOW }), true);
  assert.equal(calls, 6);
  const summary = JSON.parse(readFileSync(join(output, 'summary.json')));
  const server = summary.records.find(r => r.scope === 'server' && !r.production);
  assert.equal(server.exitCode, 1);
  assert.equal(server.rawFailure, 'moderate-or-higher findings');
  assert.equal(server.failure, null);
  assert.equal(server.exceptionId, 'trailverse-dev-jest-glob-2026-12-16');
  assert.equal(summary.exception.status, 'accepted');
  assert.deepEqual(summary.exception.waived, ['server']);
  assert.equal(JSON.parse(readFileSync(join(output, 'server-full.json'))).metadata.vulnerabilities.total, 18);
  calls = 0;
  assert.equal(collect({ root: c.root, output, run, now: Date.parse(proposal.expiresAt) }), false);
  assert.equal(calls, 6);
  c.policy.status = 'proposed'; c.policy.approval = null; c.save(); calls = 0;
  assert.equal(collect({ root: c.root, output, run, now: NOW }), false);
  assert.equal(calls, 6);
});
caseTest('collector rejects malformed scan after approval and still retains every scope', c => {
  const output = join(c.root, 'output');
  let calls = 0;
  const run = (_cmd, args, options) => {
    calls++;
    if (calls === 3) return { status: 1, stdout: '{broken', stderr: 'registry failed' };
    const scope = options.cwd === c.root ? '.' : options.cwd.slice(c.root.length + 1);
    const report = c.reports.get(`${scope}:${args.includes('--omit=dev')}`);
    return { status: report.metadata.vulnerabilities.total ? 1 : 0, stdout: JSON.stringify(report), stderr: '' };
  };
  assert.equal(collect({ root: c.root, output, run, now: NOW }), false);
  assert.equal(calls, 6);
  const summary = JSON.parse(readFileSync(join(output, 'summary.json')));
  assert.equal(summary.exception.status, 'rejected');
  assert.equal(readFileSync(join(output, 'next-frontend-full.json'), 'utf8'), '{broken');
  assert.equal(summary.records.find(r => r.scope === 'server' && !r.production).failure,
    'moderate-or-higher findings');
});

caseTest('actual approved record validates against retained reports at its approval time', c => {
  if (proposal.status !== 'approved') return;
  // Evaluate the checked-in record itself, unmodified, against the files it bound.
  writeFileSync(join(c.root, policyPath), readFileSync(join(repository, policyPath)));
  const result = evaluateException({ root: c.root, records: c.records, reports: c.reports,
    now: Date.parse(proposal.approval.approvedAt) + 1 });
  assert.equal(result.status, 'accepted', result.reason);
  assert.equal(evaluateException({ root: c.root, records: c.records, reports: c.reports,
    now: Date.parse(proposal.approval.approvedAt) - 1000 }).status, 'rejected');
});
