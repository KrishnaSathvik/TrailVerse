"use client";

import SwipeRow from '@/components/common/SwipeRow';
import '@/styles/look/compare.css';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Plus, X } from '@components/icons';
import CompareParkPicker from '@/components/compare/CompareParkPicker';
import CompareStart from '@/components/compare/CompareStart';
import CompareTable from '@/components/compare/CompareTable';
import CompareTrailie from '@/components/compare/CompareTrailie';
import { useAuth } from '@/context/AuthContext';
import { useVisitedParks } from '@/hooks/useVisitedParks';
import { useFavorites } from '@/hooks/useFavorites';
import { useAllParksLite } from '@/hooks/useParks';
import { useParkComparison } from '@/hooks/useEnhancedParks';
import { useCompareParkingLots } from '@/hooks/useCompareParkingLots';
import { useReturnPath } from '@/hooks/useReturnPath';
import npsApi from '@/services/npsApi';
import { buildCompareRows } from '@/lib/compareFacts';
import { COMPARE_MAX_PARKS, saveCompareSelection } from '@/lib/comparePersistence';
import { getCompareRoadTripCta, getCompareParkPlanButton } from '@/lib/planAiWelcomeCopy';
import { parkDetailHref } from '@/lib/returnNavigation';
import { logEvent } from '@/utils/analytics';
import { parkToSlug } from '@/utils/parkSlug';
import { COMPARE_LANDINGS } from '@/data/compareLandings';
import CompareUrlHydration from './CompareUrlHydration';

const COMPARE_PATH = '/compare';
const NO_PARKS = [];

/**
 * @param {string[]} [initialParkCodes] Parks named in the address, or by the ready-made pair
 * @param {string} [landingSlug] Set on ready-made pairs (/compare/zion-vs-bryce)
 */
export default function ComparePageClient({ initialParkCodes = NO_PARKS, landingSlug = null }) {
  const router = useRouter();
  const returnPath = useReturnPath();
  const { isAuthenticated, user } = useAuth();
  const { isParkVisited } = useVisitedParks();
  const { isParkFavorited } = useFavorites();
  const { data: allParksData, isLoading: isParkListLoading } = useAllParksLite(true);
  const [selectedParks, setSelectedParks] = useState([]);
  const [isRestoring, setIsRestoring] = useState(initialParkCodes.length > 0);
  const [showPicker, setShowPicker] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const urlHydratedRef = useRef(false);
  const changedByVisitorRef = useRef(false);

  const parkCodes = selectedParks.map((park) => park.parkCode);
  const canCompare = selectedParks.length >= 2;

  // The hook sorts the array it is given, so it gets its own copy
  const { data: comparisonData, isLoading: isComparisonLoading } = useParkComparison([...parkCodes], {
    enabled: canCompare,
  });
  const { parkingByCode, parkingFailedByCode } = useCompareParkingLots(parkCodes, canCompare);

  const handleUrlHydrate = useCallback((parks) => setSelectedParks(parks), []);
  const handleUrlSettled = useCallback(() => setIsRestoring(false), []);
  const closePicker = useCallback(() => setShowPicker(false), []);

  // Keep URL + sessionStorage in sync for shareable comparisons (after initial hydrate)
  useEffect(() => {
    if (!urlHydratedRef.current) return;

    saveCompareSelection(selectedParks);
    const codes = selectedParks.map((park) => park.parkCode);

    // A ready-made pair already has its own address, headline and intro. Leaving for
    // /compare?parks=… would replace them, so stay until the visitor picks other parks.
    if (
      landingSlug
      && !changedByVisitorRef.current
      && codes.every((code) => initialParkCodes.includes(code.toLowerCase()))
    ) return;

    const params = new URLSearchParams();
    if (codes.length > 0) params.set('parks', codes.join(','));

    const nextQuery = params.toString();
    const nextUrl = nextQuery ? `${COMPARE_PATH}?${nextQuery}` : COMPARE_PATH;
    const currentUrl = `${window.location.pathname}${window.location.search}`;

    if (nextUrl !== currentUrl) {
      router.replace(nextUrl, { scroll: false });
    }
  }, [selectedParks, router, landingSlug, initialParkCodes]);

  const changeParks = (update) => {
    changedByVisitorRef.current = true;
    setSelectedParks(update);
  };

  const handleAddPark = async (park) => {
    if (selectedParks.length >= COMPARE_MAX_PARKS) return;

    const fullPark = await npsApi.getParkByCode(park.parkCode).catch(() => null);
    const toAdd = fullPark || park;
    changeParks((prev) => (
      prev.length >= COMPARE_MAX_PARKS || prev.some((item) => item.parkCode === toAdd.parkCode)
        ? prev
        : [...prev, toAdd]
    ));
    logEvent('Compare', 'add_park', toAdd.fullName);
    setShowPicker(false);
  };

  const handleRemovePark = (parkCode) => {
    const park = selectedParks.find((item) => item.parkCode === parkCode);
    logEvent('Compare', 'remove_park', park?.fullName || parkCode);
    changeParks((prev) => prev.filter((item) => item.parkCode !== parkCode));
  };

  const copyComparisonLink = async () => {
    if (!canCompare) return;
    const codes = parkCodes.join(',');
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/compare?parks=${codes}`);
      setLinkCopied(true);
      logEvent('Compare', 'copy_link', codes);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  const parks = useMemo(
    () => selectedParks.map((park) => ({
      ...park,
      ...comparisonData?.parks?.find((item) => item.parkCode === park.parkCode),
    })),
    [selectedParks, comparisonData]
  );

  const rows = buildCompareRows(parks, {
    isLoading: isComparisonLoading,
    parkingByCode,
    parkingFailedByCode,
  });
  const inCommon = (comparisonData?.commonActivities?.commonToAll || [])
    .slice(0, 4)
    .map((item) => item.title);

  const linksFor = (park) => {
    const slug = parkToSlug(park.fullName);
    return {
      details: parkDetailHref(slug, returnPath),
      parking: parkDetailHref(slug, returnPath, { tab: 'parking' }),
      plan: `/plan-ai?from=compare&park=${park.parkCode}&name=${encodeURIComponent(park.fullName)}`,
      planLabel: getCompareParkPlanButton({
        isAuthenticated,
        parkName: park.fullName,
        isVisited: isParkVisited(park.parkCode),
        isSaved: isParkFavorited(park.parkCode),
      }),
    };
  };

  const roadTripCta = getCompareRoadTripCta({
    user,
    isAuthenticated,
    parks: selectedParks,
    visitedCodes: parkCodes.filter((code) => isParkVisited(code)),
    savedCodes: parkCodes.filter((code) => isParkFavorited(code)),
  });

  return (
    <div className="public-shell">
      <CompareUrlHydration
        initialParkCodes={initialParkCodes}
        hydratedRef={urlHydratedRef}
        onHydrate={handleUrlHydrate}
        onSettled={handleUrlSettled}
      />

      <h2 className="sr-only">Select Parks to Compare</h2>
      <div className="cmp-tools">
        <SwipeRow as="nav" className="cmp-pairs" aria-label="Popular comparisons">
          {COMPARE_LANDINGS.map((pair) => (
            <Link
              key={pair.slug}
              href={`${COMPARE_PATH}/${pair.slug}`}
              aria-current={pair.slug === landingSlug ? 'page' : undefined}
            >
              {pair.label}
            </Link>
          ))}
        </SwipeRow>
        {/* Before two parks are picked, the open spots below are the only way to add one */}
        {canCompare && (
          <div className="cmp-tools__actions tv-tiles">
            {selectedParks.length < COMPARE_MAX_PARKS && (
              <button type="button" className="tv-btn tv-btn--sm" onClick={() => setShowPicker(true)}>
                <Plus className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden />
                Add park
              </button>
            )}
            <button type="button" className="tv-btn tv-btn--sm" onClick={copyComparisonLink}>
              <Copy className="h-5 w-5" style={{ color: 'var(--icon-travel)' }} aria-hidden />
              {linkCopied ? 'Link copied' : 'Copy link'}
            </button>
            <button type="button" className="tv-btn tv-btn--sm" onClick={() => changeParks([])}>
              <X className="h-5 w-5" style={{ color: 'var(--icon-event)' }} aria-hidden />
              Clear all
            </button>
          </div>
        )}
      </div>

      {canCompare ? (
        <CompareTable
          parks={parks}
          rows={rows}
          inCommon={inCommon}
          linksFor={linksFor}
          onRemove={handleRemovePark}
        />
      ) : (
        <CompareStart
          parks={selectedParks}
          isLoading={isRestoring}
          onAdd={() => setShowPicker(true)}
          onRemove={handleRemovePark}
        />
      )}

      {roadTripCta && (
        <CompareTrailie
          cta={roadTripCta}
          href={`/plan-ai?suggest=${encodeURIComponent(selectedParks.map((park) => park.fullName).join(' and '))}`}
        />
      )}

      {showPicker && selectedParks.length < COMPARE_MAX_PARKS && (
        <CompareParkPicker
          allParks={allParksData?.data}
          isLoading={isParkListLoading}
          selectedCodes={parkCodes}
          onAdd={handleAddPark}
          onClose={closePicker}
        />
      )}
    </div>
  );
}
