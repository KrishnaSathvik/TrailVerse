'use strict';
// RIDB returns at most 50 facilities a page; Yosemite's campgrounds sat past
// the first page, so both RIDB readers read on to RIDB's own total.
const page = (start, count, total) => ({ data: {
  RECDATA: Array.from({ length: count }, (_, i) => ({ FacilityID: String(start + i), FacilityName: `F${start + i}`, FacilityTypeDescription: 'Facility' })),
  METADATA: { RESULTS: { TOTAL_COUNT: total } } } });

describe('RIDB facility pages', () => {
  const saved = process.env.RIDB_API_KEY;
  beforeEach(() => { jest.resetModules(); process.env.RIDB_API_KEY = 'offline-test'; });
  afterAll(() => { if (saved === undefined) delete process.env.RIDB_API_KEY; else process.env.RIDB_API_KEY = saved; });

  test('the evidence provider reads every page up to the total', async () => {
    const get = jest.fn(async (url, { params }) => url.endsWith('/recareas')
      ? { data: { RECDATA: [{ RecAreaID: 2991, RecAreaName: 'Yosemite National Park' }] } }
      : page(params.offset, params.offset < 100 ? 50 : 12, 112));
    jest.doMock('axios', () => ({ get }));
    const { createRidbEvidenceProvider } = require('../providers/ridbEvidenceProvider');
    const provider = createRidbEvidenceProvider();
    const req = provider.buildRequest({ topic: 'campgrounds', entity: { entityId: 'nps:park:yose', displayName: 'Yosemite National Park' } });
    const fetched = await provider.fetch(req);
    expect(fetched.raw.facilities).toHaveLength(112);
    expect(get.mock.calls.filter(([url]) => url.includes('/facilities')).map(([, o]) => o.params.offset)).toEqual([0, 50, 100]);
  });

  test('one short page is one request', async () => {
    const get = jest.fn(async (url, { params }) => url.endsWith('/recareas')
      ? { data: { RECDATA: [{ RecAreaID: 1, RecAreaName: 'Arches National Park' }] } } : page(params.offset, 7, 7));
    jest.doMock('axios', () => ({ get }));
    const { createRidbEvidenceProvider } = require('../providers/ridbEvidenceProvider');
    const provider = createRidbEvidenceProvider();
    const fetched = await provider.fetch(provider.buildRequest({ topic: 'permits_reservations', entity: { entityId: 'nps:park:arch', displayName: 'Arches National Park' } }));
    expect(fetched.raw.facilities).toHaveLength(7);
    expect(get.mock.calls.filter(([url]) => url.includes('/facilities'))).toHaveLength(1);
  });

  test('paging stops after six pages', async () => {
    const get = jest.fn(async (url, { params }) => url.endsWith('/recareas')
      ? { data: { RECDATA: [{ RecAreaID: 9, RecAreaName: 'Big Park' }] } } : page(params.offset, 50, 1000));
    jest.doMock('axios', () => ({ get }));
    const { createRidbEvidenceProvider } = require('../providers/ridbEvidenceProvider');
    const provider = createRidbEvidenceProvider();
    const fetched = await provider.fetch(provider.buildRequest({ topic: 'campgrounds', entity: { entityId: 'nps:park:big', displayName: 'Big Park' } }));
    expect(fetched.raw.facilities).toHaveLength(300);
  });
});
