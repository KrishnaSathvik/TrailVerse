import { useQuery, keepPreviousData } from '@tanstack/react-query';
import npsApi from '../services/npsApi';
import { get, set } from 'idb-keyval';
import { countNationalParks, filterNationalParks } from '@/lib/nationalParks';

const ALL_PARKS_CACHE_VERSION = 'v5';
const ALL_PARKS_LITE_CACHE_VERSION = 'v2';
const getAllParksCacheKey = (includeActivities = false) =>
  `trailverse_all_parks_${ALL_PARKS_CACHE_VERSION}_${includeActivities ? 'with_activities' : 'basic'}`;
const getAllParksCacheTimeKey = (includeActivities = false) =>
  `trailverse_all_parks_time_${ALL_PARKS_CACHE_VERSION}_${includeActivities ? 'with_activities' : 'basic'}`;
const getAllParksLiteCacheKey = (includeImages = true) =>
  `trailverse_all_parks_lite_${ALL_PARKS_LITE_CACHE_VERSION}_${includeImages ? 'with_images' : 'basic'}`;
const getAllParksLiteCacheTimeKey = (includeImages = true) =>
  `trailverse_all_parks_lite_time_${ALL_PARKS_LITE_CACHE_VERSION}_${includeImages ? 'with_images' : 'basic'}`;
const PARKS_QUERY_VERSION = 'v5';

// Hook for paginated parks (default behavior - fetches one page at a time)
export const useParks = (page = 1, limit = 12, nationalParksOnly = true, initialData = undefined) => {
  return useQuery({
    queryKey: ['parks', PARKS_QUERY_VERSION, page, limit, nationalParksOnly],
    queryFn: async () => {
      // Check IndexedDB before hitting the network for paginated queries
      // to achieve near-instant loads without redundant API calls.
      try {
        const idbCacheTime = await get(getAllParksCacheTimeKey(false));
        if (idbCacheTime && (Date.now() - parseInt(idbCacheTime)) < 1000 * 60 * 60 * 24) {
          const allParks = await get(getAllParksCacheKey(false));
          if (allParks?.data) {
            // Filter and paginate from the full dataset
            let parks = allParks.data;
            if (nationalParksOnly) {
              parks = filterNationalParks(parks);
            }
            parks.sort((a, b) => a.fullName.localeCompare(b.fullName));
            const start = (page - 1) * limit;
            const paginatedParks = parks.slice(start, start + limit);
            return {
              data: paginatedParks,
              total: parks.length,
              ...(nationalParksOnly ? { nationalParkCount: countNationalParks(parks) } : {}),
              page,
              pages: Math.ceil(parks.length / limit),
              hasMore: start + limit < parks.length
            };
          }
        }
      } catch (e) { /* ignore idb errors */ }

      return npsApi.getAllParks(page, limit, false, nationalParksOnly);
    },
    staleTime: 1000 * 60 * 60 * 24, // 24 hours - parks data rarely changes
    gcTime: 1000 * 60 * 60 * 24, // 24 hours
    refetchOnWindowFocus: false, // Don't refetch when window gains focus
    refetchOnMount: false, // Don't refetch when component mounts if data is fresh
    retry: 2, // Retry failed requests only 2 times
    placeholderData: keepPreviousData, // Keep previous data while fetching new page (smooth UX)
    ...(initialData !== undefined && initialData !== null ? { initialData } : {}),
  });
};


// Hook to fetch ALL parks (for filtering/searching on client side)
export const useAllParks = (initialData = undefined, includeActivities = false, enabled = true) => {
  return useQuery({
    queryKey: ['parks', PARKS_QUERY_VERSION, 'all', includeActivities],
    queryFn: async () => {
      const cacheKey = getAllParksCacheKey(includeActivities);
      const cacheTimeKey = getAllParksCacheTimeKey(includeActivities);
      try {
        // Try IndexedDB first for instant loads
        const idbCacheTime = await get(cacheTimeKey);
        if (idbCacheTime && (Date.now() - parseInt(idbCacheTime)) < 1000 * 60 * 60 * 24) {
          const cached = await get(cacheKey);
          if (cached) return cached;
        }
      } catch (e) {
        // ignore idb errors
      }

      try {
        const response = await npsApi.getAllParks(1, 1000, true, false, includeActivities);
        try {
          // Cache to IndexedDB for instant loads on refresh (avoids 5MB localStorage limit)
          await set(cacheKey, response);
          await set(cacheTimeKey, Date.now().toString());
        } catch (e) { console.warn('IndexedDB full or disabled'); }
        return response;
      } catch (error) {
        throw error;
      }
    },
    enabled: Boolean(enabled),
    staleTime: 1000 * 60 * 60 * 24, // 24 hours - parks data rarely changes
    gcTime: 1000 * 60 * 60 * 24, // 24 hours
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 2,
    ...(initialData !== undefined && initialData !== null ? { initialData } : {}),
  });
};

/** Lite all-parks index for map (with images) or plan-ai (no images). */
export const useAllParksLite = (
  includeImages = true,
  enabled = true,
  initialData = undefined
) => {
  return useQuery({
    queryKey: ['parks', PARKS_QUERY_VERSION, 'all-lite', includeImages],
    queryFn: async () => {
      const cacheKey = getAllParksLiteCacheKey(includeImages);
      const cacheTimeKey = getAllParksLiteCacheTimeKey(includeImages);
      try {
        const idbCacheTime = await get(cacheTimeKey);
        if (idbCacheTime && (Date.now() - parseInt(idbCacheTime, 10)) < 1000 * 60 * 60 * 24) {
          const cached = await get(cacheKey);
          if (cached) return cached;
        }
      } catch (e) {
        // ignore idb errors
      }

      const response = await npsApi.getAllParksLite({ includeImages });
      try {
        await set(cacheKey, response);
        await set(cacheTimeKey, Date.now().toString());
      } catch (e) {
        console.warn('IndexedDB full or disabled');
      }
      return response;
    },
    enabled: Boolean(enabled),
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 2,
    ...(initialData !== undefined && initialData !== null ? { initialData } : {}),
  });
};

export const usePark = (parkCode) => {
  return useQuery({
    queryKey: ['park', parkCode],
    queryFn: () => npsApi.getParkByCode(parkCode),
    enabled: !!parkCode,
    staleTime: 1000 * 60 * 60 * 12, // 12 hours - park basic info rarely changes
    gcTime: 1000 * 60 * 60 * 24 * 3, // 3 days
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 2,
  });
};

export const useParkDetails = (parkCode) => {
  return useQuery({
    queryKey: ['parkDetails', parkCode],
    queryFn: () => npsApi.getParkDetails(parkCode),
    enabled: !!parkCode,
    staleTime: 1000 * 60 * 10, // 10 minutes — park details include dynamic NPS data
    gcTime: 1000 * 60 * 60, // 1 hour
    refetchOnWindowFocus: false,
    refetchOnMount: true, // Refetch on mount to pick up new data
    retry: 2,
  });
};
