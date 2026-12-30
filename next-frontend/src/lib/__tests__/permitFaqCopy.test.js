import { describe, expect, it } from 'vitest';
import parkCrowdFacts from '@/data/parkCrowdFacts.json';
import parkReservationFacts from '@/data/parkReservationFacts.json';
import { buildPermitFaqAnswer } from '../permitFaqCopy';

describe('permitFaqCopy', () => {
  it('prefers live timed-entry permits over crowd "none required"', () => {
    const answer = buildPermitFaqAnswer({
      shortName: 'Carlsbad Caverns',
      parkCode: 'cave',
      permits: [
        { name: 'Carlsbad Caverns Timed Entry Reservation', type: 'Timed Entry', category: 'timed_entry' },
      ],
      hasPermitsTab: true,
    });
    expect(answer).toMatch(/Going into the cavern needs a timed ticket/);
    expect(answer).toMatch(/Permits tab/i);
    expect(answer).not.toMatch(/No park-wide entry reservation is required/);
  });

  it('says the calendar note when live RIDB is empty', () => {
    const answer = buildPermitFaqAnswer({
      shortName: 'Yosemite',
      parkCode: 'yose',
      permits: [],
      hasPermitsTab: false,
    });
    expect(answer).toMatch(/^You could drive in without a reservation in 2026\./);
    expect(answer).not.toMatch(/Permits tab/);
  });

  it('filters stale park-wide timed entry when authoritative says none', () => {
    const answer = buildPermitFaqAnswer({
      shortName: 'Arches',
      parkCode: 'arch',
      permits: [
        { name: 'Arches National Park Timed Entry', type: 'Timed Entry', category: 'timed_entry' },
        { name: 'Fiery Furnace Permit', type: 'Permit', category: 'permit' },
      ],
      hasPermitsTab: true,
    });
    expect(answer).toMatch(/^You could drive in without a reservation in 2026\./);
    expect(answer).toMatch(/Fiery Furnace Permit/i);
    expect(answer).not.toMatch(/Arches National Park Timed Entry/);
  });

  it('gives every park the crowd calendar’s own reservation note, with or without live permits', () => {
    for (const [code, { reservations }] of Object.entries(parkCrowdFacts)) {
      const ask = (permits) => buildPermitFaqAnswer({ shortName: 'Test', parkCode: code, permits });
      expect(ask([]), code).toBe(reservations);
      expect(ask([{}]), code).toBe(reservations);
      expect(ask([{ name: 'Wilderness Permit', type: 'Permit' }]), code)
        .toBe(`${reservations} The Permits tab has booking links for Wilderness Permit.`);
    }
  });

  it.each([
    ['zion', 'Angels Landing'],
    ['yose', 'Half Dome Permits'],
    ['shen', 'Old Rag Mountain Tickets'],
    ['deva', "Scotty's Castle - Death Valley National Park"],
    ['jotr', 'Keys Ranch Tour'],
  ])('lists what the park’s own note names: %s', (parkCode, name) => {
    const permits = parkReservationFacts[parkCode].liveItems;
    expect(buildPermitFaqAnswer({ shortName: 'Test', parkCode, permits }))
      .toBe(`${parkCrowdFacts[parkCode].reservations} The Permits tab has booking links for ${name}.`);
  });

  it('leaves out commercial use permits, not other permits with "commercially" in the name', () => {
    const ask = (...names) => buildPermitFaqAnswer({ shortName: 'Yellowstone', parkCode: 'yell', permits: names.map((name) => ({ name })) });
    expect(ask('Yellowstone Commercial Use Permits')).toBe(parkCrowdFacts.yell.reservations);
    expect(ask('Commercial Use Authorization Portal', 'Non-Commercially Guided Snowmobile Access Program'))
      .toMatch(/links for Non-Commercially Guided Snowmobile Access Program\.$/);
  });

  it('leaves out a dated event that is over', () => {
    const ask = (name) => buildPermitFaqAnswer({ shortName: 'Delaware Water Gap', parkCode: 'dewa', permits: [{ name }] });
    expect(ask('River Sojourn 06/27/2026')).toBe('Nothing to book is listed for Delaware Water Gap right now.');
    expect(ask('River Sojourn 06/27/2099')).toMatch(/such as River Sojourn/);
  });
});
