"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { X, AlertCircle, ArrowRight, Compass, Info, MapPin, SlidersHorizontal, Grid, List, ChevronDown } from '@components/icons';
import { exploreNationalParksFilterHint, exploreSeoSubtitle } from '@/lib/exploreSeoCopy';
import BrowsePager from '@/components/explore/BrowsePager';
import BrowseSearch from '@/components/explore/BrowseSearch';
import ExploreFilterFields, { StateChecks } from '@/components/explore/ExploreFilterFields';
import ParkCard from '@/components/explore/ParkCard';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import { useAuth } from '@/context/AuthContext';
import { getExploreMobilePlanCta } from '@/lib/planAiWelcomeCopy';
import { BROWSE_HUB_CTA_LABEL, BROWSE_HUB_PATH } from '@/lib/browseHub';
import { useParks, useAllParksLite } from '@/hooks/useParks';
import { useParkRatings } from '@/hooks/useParkRatings';
import { useDebounce } from '@/hooks/useDebounce';
import { useSearchPrefetch } from '@/hooks/useSmartPrefetch';
import { captureFilter, logSearch, logSearchResultClick } from '@/utils/analytics';
import npsApi from '@/services/npsApi';
import { saveParkSearchSession } from '@/lib/parkSearchSession';
import { useReturnPath } from '@/hooks/useReturnPath';
import STATE_NAMES from '@/utils/stateNames';
import { countNationalParks, filterNationalParks } from '@/lib/nationalParks';

// Four rows of three on desktop, six rows of two on tablet
const parksPerPage = 12;

/** Rendered inside the page's Suspense boundary, whose fallback is the crawlable park list. */
export default function ExplorePage({ initialPaginatedData, initialAllParksData, initialTotalSitesCount, browseLinks }) {
  const pathname = usePathname();
  const router = useRouter();
  const returnPath = useReturnPath();
  const { isAuthenticated, user } = useAuth();
  const searchParams = useSearchParams();
  const { data: parkRatings, isLoading: ratingsLoading, error: ratingsError } = useParkRatings();
  const { handleSearch } = useSearchPrefetch();

  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState('name');
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showStateFilter, setShowStateFilter] = useState(false);

  const hasMounted = useRef(false);
  const lastAppliedUrlSearch = useRef(null);
  const prevFiltersRef = useRef({
    search: '',
    npOnly: true,
    statesLen: 0,
  });

  const [currentPage, setCurrentPage] = useState(() => {
    const pageParam = searchParams.get('page');
    const page = pageParam ? parseInt(pageParam, 10) : 1;
    return page > 0 ? page : 1;
  });


  const [filters, setFilters] = useState({
    nationalParksOnly: true,
    states: []
  });

  const hasActiveFilters = Boolean(searchTerm.trim()) || filters.states.length > 0;
  const needsAllParks =
    !filters.nationalParksOnly || hasActiveFilters || sortBy === 'state';

  const { data: paginatedData, isPending: paginatedPending, error: paginatedError } = useParks(
    currentPage,
    parksPerPage,
    filters.nationalParksOnly,
    currentPage === 1 && filters.nationalParksOnly ? initialPaginatedData : undefined
  );
  const { data: allParksData, isPending: allParksPending, error: allParksError } = useAllParksLite(
    true,
    needsAllParks,
    initialAllParksData
  );

  useEffect(() => {
    hasMounted.current = true;
  }, []);

  useEffect(() => {
    const filterParam = searchParams.get('filter');
    if (filterParam === 'national-parks') {
      setFilters(prev => ({ ...prev, nationalParksOnly: true }));
    }
  }, [searchParams]);

  useEffect(() => {
    const urlSearch = searchParams.get('search');
    if (urlSearch === lastAppliedUrlSearch.current) return;

    lastAppliedUrlSearch.current = urlSearch;

    if (typeof urlSearch === 'string') {
      setSearchTerm(urlSearch);
    }
  }, [searchParams]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showSortDropdown && !event.target.closest('.sort-dropdown-container')) {
        setShowSortDropdown(false);
      }
      if (showStateFilter && !event.target.closest('.state-filter-container')) {
        setShowStateFilter(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showSortDropdown, showStateFilter]);

  const normalizedSearchTerm = searchTerm.trim();
  const debouncedSearchTerm = useDebounce(normalizedSearchTerm, 300);
  const [catalogSearchParks, setCatalogSearchParks] = useState(null);
  const [catalogSearchId, setCatalogSearchId] = useState(null);
  const [catalogSearchLoading, setCatalogSearchLoading] = useState(false);

  const hasPaginatedParks = Array.isArray(paginatedData?.data) && paginatedData.data.length > 0;
  const showParksLoading = normalizedSearchTerm
    ? catalogSearchLoading
    : needsAllParks
      ? allParksPending && !Array.isArray(allParksData?.data)
      : paginatedPending && !hasPaginatedParks;
  const error = needsAllParks ? allParksError : paginatedError;
  const allParks = needsAllParks ? allParksData?.data : paginatedData?.data;
  const totalParks = needsAllParks ? allParksData?.total : paginatedData?.total;
  const totalPages = needsAllParks ? null : paginatedData?.pages;

  const hasFullParksData = Array.isArray(allParksData?.data) && allParksData.data.length > 0;

  useEffect(() => {
    if (!debouncedSearchTerm || debouncedSearchTerm.length < 2) {
      setCatalogSearchParks(null);
      setCatalogSearchId(null);
      setCatalogSearchLoading(false);
      return;
    }

    let cancelled = false;
    setCatalogSearchLoading(true);
    setCatalogSearchParks(null);
    handleSearch(debouncedSearchTerm);

    const stateFilter =
      filters.states.length === 1 ? filters.states[0] : null;

    npsApi
      .searchParks(debouncedSearchTerm, stateFilter, 120)
      .then(({ parks, count, searchId }) => {
        if (cancelled) return;
        setCatalogSearchParks(parks);
        setCatalogSearchId(searchId);
        saveParkSearchSession({
          searchTerm: debouncedSearchTerm,
          searchId,
          resultCount: count,
          surface: 'explore',
        });
        logSearch(debouncedSearchTerm, count, 'parks', { searchId });
      })
      .catch(() => {
        if (!cancelled) setCatalogSearchParks([]);
      })
      .finally(() => {
        if (!cancelled) setCatalogSearchLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearchTerm, handleSearch, filters.states]);

  const uniqueStates = useMemo(() => {
    const states = new Set();
    if (hasFullParksData) {
      allParksData.data.forEach(park => {
        if (park && park.states) {
          park.states.split(',').forEach(state => states.add(state.trim()));
        }
      });
    } else {
      // The full park list only loads once a filter needs it; picking a state loads it.
      Object.keys(STATE_NAMES).forEach(state => states.add(state));
    }
    return Array.from(states).sort((a, b) =>
      (STATE_NAMES[a] || a).localeCompare(STATE_NAMES[b] || b)
    );
  }, [allParksData, hasFullParksData]);

  const filteredParks = useMemo(() => {
    let result;
    const isSearching = Boolean(normalizedSearchTerm);

    if (isSearching) {
      if (catalogSearchParks === null) return [];
      result = [...catalogSearchParks];
    } else {
      if (!allParks || !Array.isArray(allParks)) return [];
      result = [...allParks];
    }

    if (filters.states.length > 0) {
      const stateFiltered = result.filter(park => {
        const parkStates = park.states ? park.states.split(',').map(s => s.trim()) : [];
        return filters.states.some(state => parkStates.includes(state));
      });

      if (filters.nationalParksOnly && !isSearching) {
        const nationalOnly = filterNationalParks(stateFiltered);
        // Fall back to all sites in selected states if no national parks exist there
        result = nationalOnly.length > 0 ? nationalOnly : stateFiltered;
      } else {
        result = stateFiltered;
      }
    } else if (filters.nationalParksOnly && !isSearching) {
      result = filterNationalParks(result);
    }

    return result;
  }, [allParks, normalizedSearchTerm, filters, catalogSearchParks]);

  const calculatedTotalPages = needsAllParks ? Math.ceil(filteredParks.length / parksPerPage) : (totalPages || 1);
  const startIndex = (currentPage - 1) * parksPerPage;
  const endIndex = startIndex + parksPerPage;

  const currentParks = useMemo(() => {
    let parks;
    if (needsAllParks) {
      let sortedParks = [...filteredParks];
      if (normalizedSearchTerm) {
        parks = sortedParks.slice(startIndex, endIndex);
        return parks;
      }
      if (sortBy === 'name') {
        sortedParks.sort((a, b) => a.fullName.localeCompare(b.fullName));
      } else if (sortBy === 'state') {
        sortedParks.sort((a, b) => a.states.localeCompare(b.states));
      }
      parks = sortedParks.slice(startIndex, endIndex);
    } else {
      parks = [...(allParks || [])];
      if (sortBy === 'name') {
        parks.sort((a, b) => a.fullName.localeCompare(b.fullName));
      }
    }
    return parks;
  }, [needsAllParks, filteredParks, startIndex, endIndex, allParks, sortBy, normalizedSearchTerm]);

  // Reset page when filters change
  useEffect(() => {
    const prev = prevFiltersRef.current;
    const changed =
      prev.search !== normalizedSearchTerm ||
      prev.npOnly !== filters.nationalParksOnly ||
      prev.statesLen !== filters.states.length;

    if (hasMounted.current && changed) {
      setCurrentPage(1);
      const newSearchParams = new URLSearchParams(searchParams.toString());
      newSearchParams.set('page', '1');
      router.replace(`${pathname}?${newSearchParams.toString()}`, { scroll: false });
    }

    prevFiltersRef.current = {
      search: normalizedSearchTerm,
      npOnly: filters.nationalParksOnly,
      statesLen: filters.states.length,
    };
  }, [normalizedSearchTerm, filters.nationalParksOnly, filters.states.length, pathname, router, searchParams]);

  // Handle page reset when switching between server/client pagination
  useEffect(() => {
    if (needsAllParks && currentPage > 1) {
      const maxPages = Math.ceil(filteredParks.length / parksPerPage);
      if (currentPage > maxPages) {
        setCurrentPage(1);
        const newSearchParams = new URLSearchParams(searchParams.toString());
        newSearchParams.set('page', '1');
        router.replace(`${pathname}?${newSearchParams.toString()}`, { scroll: false });
      }
    }
  }, [needsAllParks, filteredParks.length, currentPage]);

  const goToPage = useCallback((page) => {
    setCurrentPage(page);
    const newSearchParams = new URLSearchParams(searchParams.toString());
    newSearchParams.set('page', page.toString());
    router.replace(`${pathname}?${newSearchParams.toString()}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [searchParams, router, pathname]);

  const toggleStateFilter = useCallback((state) => {
    setFilters(prev => ({
      ...prev,
      states: prev.states.includes(state)
        ? prev.states.filter(s => s !== state)
        : [...prev.states, state]
    }));
  }, []);

  const clearAllFilters = useCallback(() => {
    setFilters({ nationalParksOnly: true, states: [] });
    setSearchTerm('');
  }, []);

  const activeFiltersCount = filters.states.length;

  const nationalParksCount = useMemo(() => {
    const parksToCount = allParksData?.data || [];
    if (!Array.isArray(parksToCount)) return 0;
    // Counts parks, not NPS records: Sequoia & Kings Canyon is one record but two parks.
    return countNationalParks(parksToCount);
  }, [allParksData]);

  const displayedNationalParksCount = nationalParksCount || (filters.nationalParksOnly ? (paginatedData?.nationalParkCount ?? paginatedData?.total ?? 0) : 0);
  // Full catalog size (all NPS parks and sites). With National Parks on, totalParks is only the
  // national parks total, so it must not stand in for the catalog.
  const displayedParksAndSitesCount =
    allParksData?.data?.length ||
    initialTotalSitesCount ||
    (filters.nationalParksOnly ? 0 : totalParks) ||
    0;
  const statesLabelCount = hasFullParksData ? uniqueStates.length : null;

  const resultsTotal = needsAllParks ? filteredParks.length : (totalParks || filteredParks.length);
  const resultsRangeStart = resultsTotal > 0
    ? (needsAllParks ? startIndex + 1 : (currentPage - 1) * parksPerPage + 1)
    : 0;
  // The list counts cards, not parks: Sequoia & Kings Canyon is one card but two national parks,
  // so "of 63 listings" sits under a National Parks button that reads 64.
  const resultsNoun = resultsTotal === 1 ? 'listing' : 'listings';
  const resultsRangeEnd = needsAllParks
    ? Math.min(endIndex, filteredParks.length)
    : Math.min(currentPage * parksPerPage, resultsTotal);

  const filterHint = exploreNationalParksFilterHint(displayedParksAndSitesCount);

  const mobilePlanCta = useMemo(
    () => getExploreMobilePlanCta({
      user,
      isAuthenticated,
      searchTerm,
      stateCodes: filters.states,
    }),
    [user, isAuthenticated, searchTerm, filters.states]
  );

  useEffect(() => {
    const subtitle = document.querySelector('#explore-page-hero p');
    if (!subtitle) return;
    subtitle.textContent = exploreSeoSubtitle({
      nationalParksOnly: filters.nationalParksOnly,
      nationalParksCount: displayedNationalParksCount,
      totalSitesCount: displayedParksAndSitesCount,
    });
  }, [filters.nationalParksOnly, displayedNationalParksCount, displayedParksAndSitesCount]);

  const chooseSort = (value) => {
    setSortBy(value);
    setShowSortDropdown(false);
    captureFilter(`sort_${value}`);
  };

  return (
    <>
      <div className="public-shell">
        {/* Page title and intro are server-rendered in ExploreSeoShell */}
        <BrowseSearch
          label="Search parks"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search parks by name, state, or description..."
        />

        <div className="browse-layout">
          <aside className="browse-rail browse-rail--desktop tv-rail tv-rail--sticky" aria-label="Filters">
            <ExploreFilterFields
              filters={filters}
              nationalParksCount={displayedNationalParksCount}
              onNationalParksOnlyChange={(checked) => {
                setFilters((prev) => ({ ...prev, nationalParksOnly: checked }));
                captureFilter('national_parks_only');
              }}
              states={uniqueStates}
              statesCount={statesLabelCount}
              onToggleState={toggleStateFilter}
            />
          </aside>

          <div className="min-w-0">
            <div className="browse-toolbar">
              <div className="browse-seg browse-seg--wide" role="group" aria-label="View mode">
                {[
                  { key: 'grid', label: 'Grid view', text: 'Grid', Icon: Grid },
                  { key: 'list', label: 'List view', text: 'List', Icon: List },
                ].map(({ key, label, text, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setViewMode(key)}
                    aria-pressed={viewMode === key}
                    aria-label={label}
                  >
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={viewMode === key ? undefined : { color: 'var(--icon-discovery)' }}
                      aria-hidden="true"
                    />
                    {text}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setFilters((prev) => ({ ...prev, nationalParksOnly: !prev.nationalParksOnly }));
                  captureFilter('national_parks_only');
                }}
                className="tv-chip browse-only-tablet"
                aria-pressed={filters.nationalParksOnly}
              >
                National Parks <span className="tabular-nums">{displayedNationalParksCount}</span>
              </button>

              <div className="browse-only-tablet state-filter-container relative">
                <button
                  type="button"
                  onClick={() => setShowStateFilter((open) => !open)}
                  className="tv-chip"
                  aria-expanded={showStateFilter}
                >
                  States{activeFiltersCount > 0 && ` (${activeFiltersCount})`}
                  <ChevronDown className={`h-4 w-4 ${showStateFilter ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {showStateFilter && (
                  <div className="browse-menu browse-menu--states">
                    <StateChecks states={uniqueStates} selected={filters.states} onToggle={toggleStateFilter} />
                  </div>
                )}
              </div>

              <button type="button" onClick={() => setShowFilters(true)} className="tv-chip browse-only-phone">
                <SlidersHorizontal className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                Filters{activeFiltersCount > 0 && ` (${activeFiltersCount})`}
              </button>

              <div className="sort-dropdown-container relative">
                <button
                  type="button"
                  onClick={() => setShowSortDropdown(!showSortDropdown)}
                  className="tv-chip"
                  aria-expanded={showSortDropdown}
                >
                  {sortBy === 'name' ? 'Sort by Name' : 'Sort by State'}
                  <ChevronDown className={`h-4 w-4 ${showSortDropdown ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {showSortDropdown && (
                  <div className="browse-menu">
                    <button type="button" aria-pressed={sortBy === 'name'} onClick={() => chooseSort('name')}>
                      Sort by Name
                    </button>
                    <button type="button" aria-pressed={sortBy === 'state'} onClick={() => chooseSort('state')}>
                      Sort by State
                    </button>
                  </div>
                )}
              </div>

              {/* With no results, the message below has its own Clear Filters button */}
              {activeFiltersCount > 0 && filteredParks.length > 0 && (
                <button type="button" onClick={clearAllFilters} className="tv-more px-2 text-[0.9375rem]">
                  Clear {activeFiltersCount} filter{activeFiltersCount !== 1 ? 's' : ''}
                </button>
              )}
            </div>

            <div className="browse-status">
              <p className="browse-status__count flex items-center gap-2 tabular-nums">
                <MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                <span>
                  {resultsRangeStart}–{resultsRangeEnd} of {resultsTotal} {resultsNoun}
                  {calculatedTotalPages > 1 ? ` · Page ${currentPage} of ${calculatedTotalPages}` : ''}
                </span>
              </p>
              <p className="browse-note hidden items-start gap-2 min-[761px]:flex">
                <Info className="mt-0.5 h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                {filterHint}
              </p>
              <Link href={BROWSE_HUB_PATH} className="tv-more browse-only-tablet text-[0.9375rem]">
                {BROWSE_HUB_CTA_LABEL}
              </Link>
            </div>

            {showParksLoading && (
              <div className="flex items-center justify-center py-24">
                <LoadingSpinner size="lg" text="Loading parks…" />
              </div>
            )}

            {error && (
              <div className="py-12">
                <AlertCircle className="mb-3 h-7 w-7" style={{ color: 'var(--error)' }} aria-hidden="true" />
                <p className="tv-h3">Failed to load parks</p>
                <p className="tv-lead mt-2">Please try again later</p>
              </div>
            )}

            {!showParksLoading && !error && filteredParks.length === 0 && (
              <div className="py-12">
                <Compass className="mb-3 h-7 w-7" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                <p className="tv-h3">No parks found</p>
                <p className="tv-lead mb-6 mt-2">Try adjusting your search or filters</p>
                <button type="button" onClick={clearAllFilters} className="tv-btn">
                  Clear Filters
                </button>
              </div>
            )}

            {!showParksLoading && !error && filteredParks.length > 0 && (
              <>
                <div className={viewMode === 'grid' ? 'browse-cards' : undefined}>
                  {currentParks.map((park, index) => (
                    <ParkCard key={park.parkCode} park={park} viewMode={viewMode} rating={parkRatings?.[park.parkCode]} index={index} fromPath={returnPath} />
                  ))}
                </div>
                <BrowsePager
                  page={currentPage}
                  totalPages={calculatedTotalPages}
                  onPageChange={goToPage}
                  summary={`Showing ${resultsRangeStart}-${resultsRangeEnd} of ${resultsTotal} ${resultsNoun}`}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Plan CTA below desktop width (desktop users see it in the header nav) */}
      <section className="public-shell mt-14 min-[1000px]:hidden">
        <div className="tv-panel">
          <div className="mb-3 flex items-center gap-4">
            <TrailieAvatar className="!h-12 !w-12 !ring-0" />
            <h2 className="tv-h3">{mobilePlanCta.title}</h2>
          </div>
          <p className="mb-6 leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            {mobilePlanCta.body}
          </p>
          <Link href="/plan-ai" className="tv-btn tv-btn--go w-full sm:w-auto">
            {mobilePlanCta.button}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {showFilters && (
        <div className="browse-drawer browse-only-phone" role="dialog" aria-label="Filters">
          <div className="browse-drawer__shade" onClick={() => setShowFilters(false)} />
          <div className="browse-drawer__panel">
            <div className="flex items-center justify-between">
              <h3 className="tv-h3">Filters</h3>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setShowFilters(false)}
                className="grid h-11 w-11 place-items-center rounded-full"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="browse-drawer__body">
              <ExploreFilterFields
                filters={filters}
                nationalParksCount={displayedNationalParksCount}
                onNationalParksOnlyChange={(checked) => setFilters({ ...filters, nationalParksOnly: checked })}
                states={uniqueStates}
                statesCount={statesLabelCount}
                onToggleState={toggleStateFilter}
                hint={filterHint}
                browseLinks={browseLinks}
              />
            </div>
            <div className="flex gap-2 pt-3">
              <button type="button" onClick={clearAllFilters} className="tv-btn flex-1">Clear All</button>
              <button type="button" onClick={() => setShowFilters(false)} className="tv-btn tv-btn--go flex-1">
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
