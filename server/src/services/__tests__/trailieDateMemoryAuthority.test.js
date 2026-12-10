'use strict';

// Provisional years come only from the shared resolver, never from the planner or the verifier model.
const { createMemoryAuthorityVerifier, memoryAdmission, memoryYearSource, MEMORY_VERIFIER_INSTRUCTIONS } = require('../trailieMemoryAuthority');
const { validateSimpleMutation, PROPOSE_TOOL } = require('../trailieSimpleGuard');
const { resolveTravelDates } = require('../../utils/travelDateResolution');

const NOW = new Date('2026-12-10T20:30:00Z');
const readingsFor = message => resolveTravelDates({ texts: [message], now: NOW, timeZone: 'America/Chicago' }).readings;
const output = verdicts => ({ completionStatus: 'completed', toolCalls: [], outputText: JSON.stringify({ verdicts }) });
const rejectAll = jest.fn(async ({ input }) => output(JSON.parse(input[0].content).facts.map(f => ({ id: f.id, supported: false, relationship: 'unsupported', reason: 'No year stated.' }))));

beforeEach(() => rejectAll.mockClear());

const message = 'Heading to Glacier August 24-31 with my wife.';
const inferred = { field: 'dates', value: { startDate: '2027-08-24', endDate: '2027-08-31' }, sourceQuote: 'Glacier August 24-31' };

// A verifier stub that judges from the message text, the way a careful reader would.
const judge = verdictFor => jest.fn(async ({ input }) => {
  const payload = JSON.parse(input[0].content);
  return output(payload.facts.map(f => {
    const ok = verdictFor(f, payload.message);
    return { id: f.id, supported: ok, relationship: ok ? 'explicit' : 'unsupported', reason: ok ? 'Stated.' : 'Not stated.' };
  }));
});
const statesDays = judge((f, text) => !/cannot|not going|cancel/i.test(text) && /^--\d{2}-\d{2}$/.test(String(f.value)));

test('a provisional date is still judged in context, but the verifier never sees or supplies the year', async () => {
  const result = await createMemoryAuthorityVerifier({ model: statesDays })({ message, updates: [inferred], dateReadings: readingsFor(message) });
  const sent = JSON.parse(statesDays.mock.calls[0][0].input[0].content).facts;
  expect(sent.map(f => f.value)).toEqual(['--08-24', '--08-31']);
  expect(JSON.stringify(sent)).not.toMatch(/2027/);
  expect(result).toMatchObject({ status: 'verified', acceptedFacts: 2, rejectedFacts: 0 });
  expect(memoryAdmission(result.receipt, message, inferred)).toBe('explicit');
  expect(memoryYearSource(result.receipt, message, inferred)).toBe('inferred');
});

test('negated or cancelled dates are rejected even when the resolver read them', async () => {
  for (const text of ['We cannot travel to Glacier August 24-31.', 'Glacier August 24-31 sounded good. Cancel those dates; we are not going.']) {
    const verify = createMemoryAuthorityVerifier({ model: statesDays });
    const result = await verify({ message: text, updates: [inferred], dateReadings: readingsFor(text) });
    expect(memoryAdmission(result.receipt, text, inferred)).toBe('unsupported');
    expect(memoryYearSource(result.receipt, text, inferred)).toBe('explicit');
  }
});

test('a month window is not exact dates: its bounds keep their year and go to the verifier as-is', async () => {
  const text = 'We are going to Glacier in August.';
  const update = { field: 'dates', value: { startDate: '2027-08-01', endDate: '2027-08-31' }, sourceQuote: 'Glacier in August' };
  const result = await createMemoryAuthorityVerifier({ model: rejectAll })({ message: text, updates: [update], dateReadings: readingsFor(text) });
  expect(JSON.parse(rejectAll.mock.calls[0][0].input[0].content).facts.map(f => f.value)).toEqual(['2027-08-01', '2027-08-31']);
  expect(memoryAdmission(result.receipt, text, update)).toBe('unsupported');
});

test('a different year, a past reading or a quote without the dates goes to the verifier with its year', async () => {
  const verify = createMemoryAuthorityVerifier({ model: rejectAll });
  for (const update of [
    { ...inferred, value: { startDate: '2026-08-24' } },
    { ...inferred, sourceQuote: 'with my wife' },
  ]) {
    const result = await verify({ message, updates: [update], dateReadings: readingsFor(message) });
    expect(memoryAdmission(result.receipt, message, update)).toBe('unsupported');
  }
  expect(rejectAll.mock.calls.flatMap(c => JSON.parse(c[0].input[0].content).facts.map(f => f.value))).toEqual(['2026-08-24', '2027-08-24', '2027-08-31']);
});

test('historical and ambiguous wording never yields a backend year', async () => {
  for (const text of ['We went to Glacier August 24-31.', 'We visited Glacier August 24-31 and want to go again.']) {
    const update = { ...inferred, sourceQuote: 'Glacier August 24-31' };
    const model = judge(() => true);
    const result = await createMemoryAuthorityVerifier({ model })({ message: text, updates: [update], dateReadings: readingsFor(text) });
    expect(JSON.parse(model.mock.calls[0][0].input[0].content).facts[0].value).toBe('2027-08-24');
    expect(memoryYearSource(result.receipt, text, update)).toBe('explicit');
  }
});

test('mixed updates: dates and other facts are judged together, the year stays backend-only', async () => {
  const model = judge(() => true);
  const updates = [inferred, { field: 'travelers', value: { count: 2 }, sourceQuote: 'with my wife' }];
  const result = await createMemoryAuthorityVerifier({ model })({ message, updates, dateReadings: readingsFor(message) });
  expect(JSON.parse(model.mock.calls[0][0].input[0].content).facts.map(f => [f.field, f.value]))
    .toEqual([['dates.startDate', '--08-24'], ['dates.endDate', '--08-31'], ['travelers.count', 2]]);
  expect(updates.map(u => memoryAdmission(result.receipt, message, u))).toEqual(['explicit', 'explicit']);
  expect(memoryYearSource(result.receipt, message, updates[1])).toBe('explicit');
});

test('saved dates record whether the year was provisional or the traveler\'s own', async () => {
  const verify = createMemoryAuthorityVerifier({ model: async ({ input }) => output(JSON.parse(input[0].content).facts
    .map(f => ({ id: f.id, supported: true, relationship: 'explicit', reason: 'Stated.' }))) });
  const provisional = await verify({ message, updates: [inferred], dateReadings: readingsFor(message) });
  const saved = validateSimpleMutation({ message, memoryAuthority: provisional.receipt, now: NOW,
    proposal: { response: 'Noted your August 2027 dates.', memory_updates: [inferred] } });
  expect(saved.ok).toBe(true);
  expect(saved.planningState.dates).toMatchObject({ startDate: '2027-08-24', endDate: '2027-08-31' });
  expect(saved.planningState.temporalProvenance).toMatchObject({ source: 'inferred_provisional', yearSource: 'inferred' });

  const explicitMessage = 'Heading to Glacier August 24-31, 2027.';
  const explicit = { ...inferred, sourceQuote: 'Glacier August 24-31, 2027' };
  const stated = await verify({ message: explicitMessage, updates: [explicit], dateReadings: readingsFor(explicitMessage) });
  const savedExplicit = validateSimpleMutation({ message: explicitMessage, memoryAuthority: stated.receipt, now: NOW,
    proposal: { response: 'Noted.', memory_updates: [explicit] } });
  expect(savedExplicit.planningState.temporalProvenance).toMatchObject({ source: 'explicit', yearSource: 'explicit' });
});

test('one year policy across the tool and the verifier', () => {
  expect(PROPOSE_TOOL.description).not.toMatch(/Do not infer an unstated year/);
  expect(PROPOSE_TOOL.description).toMatch(/use only the year travelDates marks inferred/);
  expect(MEMORY_VERIFIER_INSTRUCTIONS).toMatch(/never supply an unstated year yourself/);
  expect(MEMORY_VERIFIER_INSTRUCTIONS).toMatch(/--MM-DD omits the year on purpose/);
  expect(MEMORY_VERIFIER_INSTRUCTIONS).not.toMatch(/do not default an unstated year/);
});
