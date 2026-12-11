import { useQuery, useQueryClient } from '@tanstack/react-query';
import npsApi from '../services/npsApi';
import { createPersistentQueryFn } from '@/lib/persistentQueryCache';

const MAP_CAMPGROUNDS_VERSION = 'v2';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** Saved on the device so repeat visits to /map don't download every campground again. */
export const MAP_CAMPGROUNDS_IDB_KEY = 'trailverse_map_campgrounds';
export const MAP_CAMPGROUNDS_IDB_VERSION = 'v1';

export function useMapCampgrounds(enabled = true) {
  const queryClient = useQueryClient();
  const queryKey = ['map-campgrounds', MAP_CAMPGROUNDS_VERSION];
  return useQuery({
    queryKey,
    queryFn: createPersistentQueryFn({
      key: MAP_CAMPGROUNDS_IDB_KEY,
      version: MAP_CAMPGROUNDS_IDB_VERSION,
      maxAgeMs: SEVEN_DAYS_MS,
      fetcher: () => npsApi.getMapCampgrounds(),
      onRefreshed: (fresh) => queryClient.setQueryData(queryKey, fresh),
    }),
    enabled,
    staleTime: SEVEN_DAYS_MS,
    gcTime: SEVEN_DAYS_MS,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 2,
  });
}
