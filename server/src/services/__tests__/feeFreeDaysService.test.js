const { getFeeFreeInfo, formatFeeFreeBlock } = require('../feeFreeDaysService');

describe('getFeeFreeInfo', () => {
  const octItinerary =
    'Plan a 3-day Arches and Canyonlands road trip from Salt Lake City in October for two moderate hikers.';

  test('month-only message does not claim trip overlap', () => {
    expect(getFeeFreeInfo(octItinerary)).toBeNull();
  });

  test('formData Oct 10-12 does not overlap Theodore Roosevelt fee-free day (Oct 27)', () => {
    expect(
      getFeeFreeInfo(octItinerary, { startDate: '2026-10-10', endDate: '2026-10-12' })
    ).toBeNull();
  });

  test('explicit October 27 in message overlaps Theodore Roosevelt day', () => {
    const result = getFeeFreeInfo('Visiting parks on October 27, 2026');
    expect(result?.hasOverlap).toBe(true);
    expect(result?.days.some((d) => /Theodore Roosevelt/i.test(d.label))).toBe(true);
  });

  describe('answers that depend on the year (controlled clock)', () => {
    afterEach(() => jest.useRealTimers());

    test('formData spanning July 4 weekend overlaps Independence Day fee-free days in 2026', () => {
      jest.useFakeTimers({ now: new Date('2026-06-01T12:00:00') });
      const result = getFeeFreeInfo('Yellowstone trip', {
        startDate: '2026-07-03',
        endDate: '2026-07-05',
      });
      expect(result?.hasOverlap).toBe(true);
      expect(result?.days.some((d) => d.label.includes('Independence'))).toBe(true);
    });

    test('fee keyword queries return the fee-free days still ahead', () => {
      jest.useFakeTimers({ now: new Date('2026-06-01T12:00:00') });
      const result = getFeeFreeInfo('Are there any fee-free entrance days this year?');
      expect(result?.hasOverlap).toBe(true);
      expect(result?.days.length).toBeGreaterThan(0);
      expect(result.days.every((d) => d.date >= '2026-06-01')).toBe(true);
    });

    test('in 2027, July 4 is not free and the example names a day that is', () => {
      jest.useFakeTimers({ now: new Date('2027-01-05T12:00:00') });
      expect(getFeeFreeInfo('Yellowstone trip', { startDate: '2027-07-03', endDate: '2027-07-05' })).toBeNull();
      const block = formatFeeFreeBlock(getFeeFreeInfo('Which days are fee-free this year?'));
      expect(block).toContain('February 15, 2027');
      expect(block).not.toMatch(/July|Memorial|Constitution/);
    });

    test('after the last fee-free day of the year, the calendar is returned without claiming one is upcoming', () => {
      jest.useFakeTimers({ now: new Date('2026-12-31T20:00:00') });
      const result = getFeeFreeInfo('Are there any fee-free entrance days this year?');
      expect(result?.hasOverlap).toBe(false);
      expect(result?.days.length).toBeGreaterThan(0);
    });
  });
});
