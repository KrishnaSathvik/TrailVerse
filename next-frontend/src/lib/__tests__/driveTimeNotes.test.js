import { describe, expect, it } from 'vitest';
import { driveTimeNotes, hasUnknownRoadAccess, SEASONAL_ROAD_LABEL, verifiedTransferLabel } from '../tripPresentation';
import { buildTripMapModel } from '../itineraryMapStops';
import { buildTripPdfModel } from '../pdf/tripPdfModel';

const source = { evidenceId: 'route', provider: 'google_maps', url: null };
const stops = [
  { id: 's0', name: 'West Thumb Geyser Basin', location: { status: 'resolved', lat: 44.4185508, lon: -110.5729846 } },
  { id: 's1', name: 'Old Faithful', location: { status: 'resolved', lat: 44.4604788, lon: -110.8281376 } },
  { id: 's2', name: 'Grand Prismatic Spring', location: { status: 'resolved', lat: 44.525, lon: -110.8382 } },
];
// What the server writes for an undated Yellowstone day routed in December.
const seasonal = { sourceStopId: 's0', targetStopId: 's1', relationship: 'transfer', modeIntent: null, travelMode: null, status: 'unverified',
  durationSeconds: null, distanceMeters: null, source: null, routeTiming: { basis: 'current_roads', seasonalRoadAccess: true } };
const measured = timing => ({ sourceStopId: 's1', targetStopId: 's2', relationship: 'transfer', modeIntent: 'drive', travelMode: 'driving', status: 'verified',
  durationSeconds: 900, distanceMeters: 13000, source, ...(timing ? { routeTiming: timing } : {}) });
const plan = edges => ({ parkName: 'Yellowstone National Park', days: [{ id: 'd1', dayNumber: 1, label: 'Day 1', stops, travelEdges: edges }] });

describe('drive times for undated and month-only trips', () => {
  it('a seasonal-road leg shows no minutes, only that it depends on dates', () => {
    expect(verifiedTransferLabel(seasonal)).toBe(SEASONAL_ROAD_LABEL);
    expect(verifiedTransferLabel(seasonal)).not.toMatch(/\d/);
    expect(hasUnknownRoadAccess(plan([seasonal]).days[0])).toBe(false);
    // Official access rules still decide first.
    expect(verifiedTransferLabel({ ...seasonal, operationalAccess: { status: 'restricted', sources: ['https://www.nps.gov/yell'] } }))
      .toBe('Access restricted · confirm transportation');
  });

  it('undated: says which drive depends on seasonal roads and that times are on today\'s roads', () => {
    const notes = driveTimeNotes(plan([seasonal, measured({ basis: 'current_roads' })]));
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/West Thumb Geyser Basin to Old Faithful depends on seasonal road openings/);
    expect(notes[1]).toMatch(/measured on today's roads because this trip has no dates/);
    expect(verifiedTransferLabel(measured({ basis: 'current_roads' }))).toBe('15 min by road');
  });

  it('travel month: says the estimate is for that month', () => {
    expect(driveTimeNotes(plan([measured({ basis: 'travel_month', month: 'July 2027' })])))
      .toEqual(['Drive times are estimated for July 2027, not exact dates.']);
  });

  it('dated and older trips: no note, nothing changes', () => {
    expect(driveTimeNotes(plan([measured(null)]))).toEqual([]);
    expect(driveTimeNotes(null)).toEqual([]);
  });

  it('the map and PDF carry the seasonal label without a time', () => {
    const map = buildTripMapModel(plan([seasonal, measured({ basis: 'current_roads' })]));
    expect(JSON.stringify(map)).not.toMatch(/9272|154 min|2 hr 34/);
    const pdf = buildTripPdfModel({ plan: plan([seasonal, measured({ basis: 'current_roads' })]) });
    expect(pdf.days[0].stops[1].transfer).toBe(SEASONAL_ROAD_LABEL);
    expect(pdf.beforeYouGo.some(line => /seasonal road openings/.test(line))).toBe(true);
  });
});

describe('dated trips with a seasonal detour', () => {
  const datedSeasonal = { ...seasonal, routeTiming: { basis: 'travel_dates', seasonalRoadAccess: true } };
  const winterDetour = { ...measured({ basis: 'travel_dates', seasonalClosureApplies: true }), sourceStopId: 's0', targetStopId: 's1', durationSeconds: 9272 };

  it('summer dates: no time, and the note says it depends on road openings for those dates', () => {
    expect(verifiedTransferLabel(datedSeasonal)).toBe(SEASONAL_ROAD_LABEL);
    const notes = driveTimeNotes(plan([datedSeasonal, measured(null)]));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/West Thumb Geyser Basin to Old Faithful depends on seasonal road openings for your dates/);
    expect(notes[0]).not.toMatch(/once your dates are set/);
  });

  it('winter dates: the real detour keeps its time and the note says why it is long', () => {
    expect(verifiedTransferLabel(winterDetour)).toBe('2 hr 35 min by road');
    const notes = driveTimeNotes(plan([winterDetour, measured(null)]));
    expect(notes).toEqual([expect.stringMatching(/West Thumb Geyser Basin to Old Faithful takes the long way around seasonal road closures/)]);
  });
});
