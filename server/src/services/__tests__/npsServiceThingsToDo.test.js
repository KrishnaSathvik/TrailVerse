'use strict';

/**
 * getParkThingsToDoComplete: per-park, paged NPS read for the MCP
 * find_things_to_do tool, so a park is not left with the few records the
 * capped bulk list happened to hold. No network: the NPS client is stubbed.
 */

const { NPSService } = require('../npsService');

function service(pages) {
  const svc = new NPSService({ apiKey: 'test-nps-key-not-used-for-network' });
  const calls = [];
  svc.api = {
    get: jest.fn(async (endpoint, { params }) => {
      calls.push({ endpoint, ...params });
      const index = Math.floor((params.start || 0) / params.limit);
      return { data: pages[index] || { data: [], total: 0 } };
    }),
  };
  svc._isRateLimited = () => false;
  svc.getParkActivities = jest.fn(async () => [{ id: 'bulk-1' }]);
  return { svc, calls };
}

const records = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({ id: `t${offset + i}` }));

describe('getParkThingsToDoComplete', () => {
  test('reads every page for the park, not the capped bulk list', async () => {
    const { svc, calls } = service([{ data: records(50), total: 63 }, { data: records(13, 50), total: 63 }]);
    const data = await svc.getParkThingsToDoComplete('ROMO');
    expect(data).toHaveLength(63);
    expect(calls.every(c => c.endpoint === '/thingstodo' && c.parkCode === 'romo')).toBe(true);
    expect(svc.getParkActivities).not.toHaveBeenCalled();
  });

  test('a second call is served from cache', async () => {
    const { svc, calls } = service([{ data: records(5), total: 5 }]);
    await svc.getParkThingsToDoComplete('zion');
    await svc.getParkThingsToDoComplete('zion');
    expect(calls).toHaveLength(1);
  });

  test('falls back to the cached list when NPS fails or is rate limited', async () => {
    const { svc } = service([]);
    svc.api.get.mockRejectedValueOnce(new Error('timeout'));
    expect(await svc.getParkThingsToDoComplete('zion')).toEqual([{ id: 'bulk-1' }]);
    const limited = service([{ data: records(5), total: 5 }]);
    limited.svc._isRateLimited = () => true;
    expect(await limited.svc.getParkThingsToDoComplete('zion')).toEqual([{ id: 'bulk-1' }]);
    expect(limited.calls).toHaveLength(0);
  });
});
