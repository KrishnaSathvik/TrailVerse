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

test('a date equal to the resolver\'s provisional reading is admitted without the verifier model', async () => {
  const verify = createMemoryAuthorityVerifier({ model: rejectAll });
  const result = await verify({ message, updates: [inferred], dateReadings: readingsFor(message) });
  expect(rejectAll).not.toHaveBeenCalled();
  expect(result).toMatchObject({ status: 'verified', acceptedFacts: 2, rejectedFacts: 0 });
  expect(memoryAdmission(result.receipt, message, inferred)).toBe('explicit');
  expect(memoryYearSource(result.receipt, message, inferred)).toBe('inferred');
});

test('a different year, a past reading or a quote without the dates still goes to the model', async () => {
  const verify = createMemoryAuthorityVerifier({ model: rejectAll });
  for (const update of [
    { ...inferred, value: { startDate: '2026-08-24' } },
    { ...inferred, sourceQuote: 'with my wife' },
  ]) {
    const result = await verify({ message, updates: [update], dateReadings: readingsFor(message) });
    expect(memoryAdmission(result.receipt, message, update)).toBe('unsupported');
  }
  expect(rejectAll).toHaveBeenCalledTimes(2);
});

test('historical and ambiguous wording never yields an admitted year', async () => {
  const verify = createMemoryAuthorityVerifier({ model: rejectAll });
  for (const text of ['We went to Glacier August 24-31.', 'We visited Glacier August 24-31 and want to go again.']) {
    const update = { ...inferred, sourceQuote: 'Glacier August 24-31' };
    const result = await verify({ message: text, updates: [update], dateReadings: readingsFor(text) });
    expect(memoryAdmission(result.receipt, text, update)).toBe('unsupported');
  }
});

test('mixed updates: the inferred date is admitted, other facts are still judged by the model', async () => {
  const model = jest.fn(async ({ input }) => {
    const { facts } = JSON.parse(input[0].content);
    expect(facts.map(f => f.field)).toEqual(['travelers.count']);
    return output([{ id: 0, supported: true, relationship: 'explicit', reason: 'Two adults.' }]);
  });
  const updates = [inferred, { field: 'travelers', value: { count: 2 }, sourceQuote: 'with my wife' }];
  const result = await createMemoryAuthorityVerifier({ model })({ message, updates, dateReadings: readingsFor(message) });
  expect(model).toHaveBeenCalledTimes(1);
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
  expect(MEMORY_VERIFIER_INSTRUCTIONS).not.toMatch(/do not default an unstated year/);
});
