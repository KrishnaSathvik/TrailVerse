'use strict';

const { validateOvernightLimit, validateGuidanceLinks, normalizeGuidanceLinkLabels } = require('../itineraryReliability');
const { transferRouteMode } = require('../transferRouteMode');
const { resolveParkIdentity } = require('../parkDestinationIdentity');
const { validateDayCompleteness } = require('../dayCompleteness');

test.each([
  [['Port Angeles', 'Port Angeles', 'Forks', 'Forks'], 1, []],
  [['Boston', 'Boston', 'Portland', 'Portland'], 1, []],
  [['Springdale', 'Bryce Canyon City', 'Springdale'], 1, ['hotel_change_limit_exceeded']],
  [['Seattle', 'Portland', 'Seattle'], 1, ['hotel_change_limit_exceeded']],
  [['Chicago', 'Chicago'], 0, []],
  [['Bar Harbor', ''], 0, ['overnight_bases_incomplete']],
])('counts actual overnight transitions %j', (bases, limit, expected) => {
  expect(validateOvernightLimit({ days: [...bases.map(overnightLocation => ({ overnightLocation })), {}] }, { maxHotelChanges: limit })).toEqual(expected);
});

test.each(['Colorado', 'Washington', 'New York'])('does not resolve state %s to a park short name', state => {
  const park = { fullName: `${state} National Monument`, designation: 'National Monument', parkCode: 'test', states: 'CO' };
  expect(resolveParkIdentity(state, [park])).toBeNull();
  expect(resolveParkIdentity(`${state} mountains`, [park])).toBeNull();
  expect(resolveParkIdentity(park.fullName, [park])?.park).toBe(park);
});

test.each(['walking', 'transit', 'shuttle', 'ferry'])('car ownership does not force %s legs to driving', requestedMode => {
  expect(transferRouteMode({ rentalCar: true }, { requestedMode }).mode).toBe(requestedMode);
  expect(transferRouteMode({ rentalCar: true }, { requestedMode, requiredMode: 'shuttle' }).mode).toBe('shuttle');
});

test.each([
  'https://www.nps.gov/zion/planyourvisit/zion-canyon-shuttle-system.htm',
  'https://www.recreation.gov/camping/campgrounds/232447',
  'https://www.nps.gov/acad/planyourvisit/vehicle_reservations.htm',
])('guidance requires the exact returned resource %s', url => {
  const sections = [{ placement: 'after_plan', heading: 'Things to Know', markdown: `Check [official information](${url}). Availability is not confirmed.` }];
  expect(validateGuidanceLinks(sections, [{ source: { url } }])).toEqual([]);
  expect(validateGuidanceLinks(sections, [{ claim: { normalizedValue: { reservationUrl: url } } }])).toEqual([]);
  expect(validateGuidanceLinks(sections, [])).toEqual(['guidance_link_unsupported']);
  expect(validateGuidanceLinks(sections, [], sections)).toEqual([]);
});

test.each(['javascript:alert', 'https://invented.example/reserve', 'https://user:password@example.com/'])('unsupported link %s is rejected', url => {
  expect(validateGuidanceLinks([{ markdown: `[Reserve](${url})` }], [])).toEqual(['guidance_link_unsupported']);
});

test('no generic guidance is required', () => {
  expect(validateGuidanceLinks([], [])).toEqual([]);
  expect(validateGuidanceLinks([{ markdown: 'The transfer time remains unconfirmed.' }], [])).toEqual([]);
});

test.each([
  '[Reserve][camp]\n\n[camp]: https://www.recreation.gov/camping/campgrounds/232447',
  '<https://www.recreation.gov/camping/campgrounds/232447>',
])('reference and automatic links require returned evidence', markdown => {
  expect(validateGuidanceLinks([{ markdown }], [])).toEqual(['guidance_link_unsupported']);
  expect(validateGuidanceLinks([{ markdown }], [{ source: { url: 'https://www.recreation.gov/camping/campgrounds/232447' } }])).toEqual([]);
});

test.each(['Airport', 'Ferry terminal'])('non-place transfer cannot overlap the %s commitment', label => {
  const day = { stops: [], dayStructure: { type: 'departure', summary: label, startPeriod: 'morning', endPeriod: 'morning', blocks: [
    { kind: 'transfer', periods: ['morning'], label: 'Transfer', note: 'Allow travel time', stopIds: [], startTime: '09:00', timingReason: 'Departure commitment', duration: 180 },
    { kind: 'departure', periods: ['morning'], label, note: 'Depart', stopIds: [], startTime: '11:00', timingReason: 'Traveler departure', duration: 0 },
  ] } };
  expect(validateDayCompleteness(day)).toContain('activity_time_overlap');
  day.dayStructure.blocks[0].startTime = '07:00';
  expect(validateDayCompleteness(day)).not.toContain('activity_time_overlap');
});

test('a park homepage is never labelled as an alerts page', () => {
  const home = 'https://www.nps.gov/zion/index.htm';
  const conditions = 'https://www.nps.gov/zion/planyourvisit/conditions.htm';
  const sections = [{ placement: 'after_plan', heading: 'Things to Know', markdown: `Review [Zion's official alerts](${home}) before setting out. See [shuttle info](https://www.nps.gov/zion/planyourvisit/zion-canyon-shuttle-system.htm).` }];
  const relabelled = normalizeGuidanceLinkLabels(sections, [{ source: { url: home } }]);
  expect(relabelled[0].markdown).toContain(`[the official NPS park page](${home})`);
  expect(relabelled[0].markdown).toContain('[shuttle info]');
  const pointed = normalizeGuidanceLinkLabels(sections, [{ source: { url: home } }, { source: { url: conditions } }]);
  expect(pointed[0].markdown).toContain(`[Zion's official alerts](${conditions})`);
  expect(validateGuidanceLinks(pointed, [{ source: { url: conditions } }, { source: { url: 'https://www.nps.gov/zion/planyourvisit/zion-canyon-shuttle-system.htm' } }])).toEqual([]);
  expect(normalizeGuidanceLinkLabels(sections, [], sections)[0]).toBe(sections[0]);
  expect(normalizeGuidanceLinkLabels([{ markdown: `[Plan your visit](${home})` }], [])[0].markdown).toBe(`[Plan your visit](${home})`);
});

describe('unsupported guidance links: sanitize only pointer-only links', () => {
  const { sanitizeUnsupportedGuidanceLinks } = require('../itineraryReliability');
  const UNREAD = 'https://www.nps.gov/glac/planyourvisit/trailstatusreports.htm';
  const READ = 'https://www.nps.gov/glac/planyourvisit/conditions.htm';
  const evidence = [{ source: { url: READ } }];
  const run = (markdown, prior = []) => sanitizeUnsupportedGuidanceLinks([{ heading: 'Before you go', markdown }], evidence, prior);

  test.each([
    [`Check the [trail status reports](${UNREAD}) before you go.`, 'Check the trail status reports before you go.'],
    [`See [Glacier trail status](${UNREAD}) for updates.`, 'See Glacier trail status for updates.'],
    [`Before hiking, review the [alerts and closures page](${UNREAD}).`, 'Before hiking, review the alerts and closures page.'],
    [`Learn more on the [official park site](${UNREAD})`, 'Learn more on the official park site'],
    [`- Check the [trail status reports](${UNREAD}) the morning of your hike.`, '- Check the trail status reports the morning of your hike.'],
    [`For the latest conditions, see the [Glacier trail status](${UNREAD}) page.`, 'For the latest conditions, see the Glacier trail status page.'],
  ])('pointer sentence keeps the guidance, drops the link: %s', (markdown, expected) => {
    const out = run(markdown);
    expect(out.sections[0].markdown).toBe(expected);
    expect(out.removed).toEqual([{ section: 0, host: 'www.nps.gov' }]);
    expect(validateGuidanceLinks(out.sections, evidence)).toEqual([]);
  });

  test.each([
    // The sentence asserts a current operational fact the unread page might be the source for.
    [`The Highline Trail is closed until July 4; check [trail status](${UNREAD}).`],
    [`Check [trail status](${UNREAD}): the Highline currently has snow.`],
    [`Check [timed entry](${UNREAD}) — vehicle reservations are required from May 23.`],
    [`Logan Pass opens at 7 am; see [status](${UNREAD}).`],
    [`Check [fees](${UNREAD}); the entrance fee is $35.`],
    [`According to the [NPS](${UNREAD}), the shuttle runs every 15 minutes; check it.`],
    [`I checked the [trail status page](${UNREAD}) and the trail is clear.`],
    // Booking actions depend on the link itself.
    [`Reserve a site on [Recreation.gov](https://www.recreation.gov/camping/campgrounds/999999).`],
    [`Check and book [the campground](https://www.recreation.gov/camping/campgrounds/999999).`],
    // Claims the blacklist approach would miss; the pointer template rejects them.
    [`The shuttle runs every 15 minutes; check [the schedule](${UNREAD}).`],
    [`Check [the schedule](${UNREAD}); the shuttle runs often.`],
    [`Check [trail status](${UNREAD}) — the Highline usually melts out late.`],
    [`Check [trail status](${UNREAD}) because the Highline is popular.`],
    [`Rangers recommend you check [trail status](${UNREAD}).`],
    // No pointer verb: the link is the content.
    [`Highline Trail: [current status](${UNREAD}).`],
    // A claim in the label itself.
    [`Check [Highline closed until July](${UNREAD}).`],
  ])('claim-bearing or non-pointer sentence keeps the link so the guard still rejects: %s', (markdown) => {
    const out = run(markdown);
    expect(out.removed).toEqual([]);
    expect(out.sections[0].markdown).toBe(markdown);
    expect(validateGuidanceLinks(out.sections, evidence)).toEqual(['guidance_link_unsupported']);
  });

  test('a label that is itself a URL is never shown as plain text', () => {
    const markdown = `Check [nps.gov/glac/trailstatus](${UNREAD}).`;
    expect(run(markdown).removed).toEqual([]);
  });

  test('non-http, credentialed, reference-style and autolinks are not sanitized', () => {
    for (const markdown of ['Check [the page](javascript:alert(1)).', 'Check [the page](https://u:p@example.com/x).',
      `Check [the page][1].\n\n[1]: ${UNREAD}`, `Check <${UNREAD}> before you go.`]) {
      const out = run(markdown);
      expect(out.removed).toEqual([]);
      expect(validateGuidanceLinks(out.sections, evidence)).toEqual(['guidance_link_unsupported']);
    }
  });

  test('supported links are untouched and no URL is ever added or substituted', () => {
    const markdown = `Check [conditions](${READ}) and [trail status](${UNREAD}).`;
    const out = run(markdown);
    expect(out.sections[0].markdown).toBe(`Check [conditions](${READ}) and trail status.`);
    const urls = out.sections[0].markdown.match(/https?:\/\/[^\s)]+/g);
    expect(urls).toEqual([READ]);
  });

  test('only the pointer sentence is sanitized; a claim-bearing sentence in the same section still rejects', () => {
    const markdown = `Check the [trail reports](${UNREAD}) before you go. Going-to-the-Sun Road is closed until June 20 ([status](${UNREAD})).`;
    const out = run(markdown);
    expect(out.removed).toHaveLength(1);
    expect(validateGuidanceLinks(out.sections, evidence)).toEqual(['guidance_link_unsupported']);
  });

  test('sections carried unchanged from the prior plan are left alone', () => {
    const section = { heading: 'Before you go', markdown: `Check the [trail status reports](${UNREAD}).` };
    const out = sanitizeUnsupportedGuidanceLinks([section], evidence, [section]);
    expect(out.removed).toEqual([]);
    expect(out.sections[0]).toBe(section);
  });
});
