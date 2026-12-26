/** Remembers which demo topic the visitor last had open. */

export const TRAILIE_DEMO_CACHE_KEY = 'trailie_demo_scenario_cache';

export function readTrailieDemoLastActiveIndex(demoVersion, scenarioCount) {
  if (typeof window === 'undefined' || !scenarioCount) return 0;
  try {
    const saved = JSON.parse(localStorage.getItem(TRAILIE_DEMO_CACHE_KEY));
    if (saved?.v !== demoVersion || !Number.isInteger(saved.lastActiveIndex)) return 0;
    return Math.min(Math.max(0, saved.lastActiveIndex), scenarioCount - 1);
  } catch {
    return 0;
  }
}

export function persistTrailieDemoActiveIndex(demoVersion, lastActiveIndex) {
  try {
    localStorage.setItem(TRAILIE_DEMO_CACHE_KEY, JSON.stringify({ v: demoVersion, lastActiveIndex }));
  } catch {
    /* private mode or full storage: the demo just opens on its first topic */
  }
}
