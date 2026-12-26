'use strict';
const { createSimpleTravelTools } = require('../trailieTravelData');
const { createFeeFreeDatesEvidenceProvider } = require('../providers/feeFreeDatesEvidenceProvider');

/** The real calendar provider behind the smallest broker that can call it. */
function tools(now) {
  const provider = createFeeFreeDatesEvidenceProvider({ now: () => now });
  const broker = { async dispatchEphemeral({ requirement }) {
    if (!requirement.preferredProviders.includes(provider.id) || !provider.supports(requirement)) {
      return { status: 'unsupported', reasonCode: 'provider_not_configured', normalizedCandidates: [] };
    }
    const request = provider.buildRequest(requirement);
    const { raw, metadata } = await provider.fetch(request);
    return { status: 'fulfilled', normalizedCandidates: provider.normalize(raw, request, metadata) };
  } };
  return createSimpleTravelTools({ broker, now: () => now,
    destinationResolver: async () => ({ entityId: 'place:query:national-parks', displayName: 'National parks' }) });
}

async function freeDays(message, { now = '2026-12-26T22:00:00Z', ...args } = {}) {
  const result = await tools(new Date(now)).execute('read_travel',
    { destination: 'National parks', question: message, topics: ['fees'], ...args }, { requestId: message, userMessage: message });
  return result.evidence.filter((row) => row.topic === 'fee_free_dates').flatMap((row) => row.claim.normalizedValue.days.map((day) => day.date));
}

const DAYS_2027 = ['2027-02-15', '2027-06-14', '2027-08-25', '2027-10-27', '2027-11-11'];

describe('fee-free days in a chat answer', () => {
  it('names the 2027 days when asked about 2027, with no trip dates', async () => {
    expect(await freeDays('Which days are free to enter national parks in 2027?')).toEqual(DAYS_2027);
  });

  it('gives next year once every free day of this year is past', async () => {
    expect(await freeDays('When are the fee-free days?')).toEqual(DAYS_2027);
  });

  it('gives this year while free days are still ahead', async () => {
    const days = await freeDays('When are the fee-free days?', { now: '2026-10-01T12:00:00Z' });
    expect(days).toContain('2026-10-27');
    expect(days.every((day) => day.startsWith('2026'))).toBe(true);
  });

  it('uses the year of the trip', async () => {
    expect(await freeDays('Is any day free entry on our trip?', { now: '2026-10-01T12:00:00Z', dates: { startDate: '2027-06-12', endDate: '2027-06-16' } })).toEqual(DAYS_2027);
  });

  it('gives no days for a year that is not published, or a question about something else', async () => {
    expect(await freeDays('Which days are free to enter in 2028?')).toEqual([]);
    expect(await freeDays('What are some free things to do near Zion?')).toEqual([]);
  });
});
