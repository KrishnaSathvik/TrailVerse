"use client";
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowLeft, ArrowRight, Heart, MapPin, Info, Mountain, Camera, Tent, Utensils,
  Star, MapPinCheck, AlertTriangle, ExternalLink, Route, Monitor, Play, Car,
  BookOpen, Ticket, Landmark, Bus, Clock, DollarSign, Phone, Globe, Cloud, Navigation,
  Map as MapIcon
} from '@components/icons';
import { parkToSlug } from '@/utils/parkSlug';
import { stateListLabel } from '@/utils/stateNames';
import { reportHref } from '@/lib/reportLinks';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFavorites } from '@/hooks/useFavorites';
import { useVisitedParks } from '@/hooks/useVisitedParks';
import { logCtaClick, logParkEngagement, logParkTabView, logParkView, logUserAction } from '@/utils/analytics';
import { getParkSearchSession } from '@/lib/parkSearchSession';
import { processHtmlContent } from '@/utils/htmlUtils';
import Header from '@/components/common/Header';
import WeatherWidget from '@/components/park-details/WeatherWidget';
import ReviewSection from '@/components/park-details/ReviewSection';
import ParkExploreTabs from '@/components/park-details/ParkExploreTabs';
import ParkOverviewVisitInfo from '@/components/park-details/ParkOverviewVisitInfo';
import ParkOverviewWeather from '@/components/park-details/ParkOverviewWeather';
import ParkReviewPromptDialog from '@/components/park-details/ParkReviewPromptDialog';
import ParkAlertsTab from '@/components/park-details/ParkAlertsTab';
import ParkPermitsTab from '@/components/park-details/ParkPermitsTab';
import ParkTransitTab from '@/components/park-details/ParkTransitTab';
import { ParkBrochuresTab, ParkPhotosTab, ParkVideosTab } from '@/components/park-details/ParkMediaTabs';
import {
  ParkActivitiesTab,
  ParkCampingTab,
  ParkFacilitiesTab,
  ParkParkingTab,
  ParkPlacesTab,
  ParkToursTab,
  ParkVisitorCentersTab,
  ParkWebcamsTab,
} from '@/components/park-details/ParkListTabs';
import { TabHeading } from '@/components/park-details/ParkTabParts';
import ParkTabSpinner from '@/components/park-details/ParkTabSpinner';
import {
  hasSeenVisitedReviewPrompt,
  markVisitedReviewPromptSeen,
  reviewBelongsToUser,
} from '@/lib/reviewPromptStorage';
import ShareButtons from '@/components/common/ShareButtons';
import PhotoLightbox from '@/components/common/PhotoLightbox';
import PhotoCard from '@/components/common/PhotoCard';
import OptimizedImage from '@/components/common/OptimizedImage';
import Button from '@/components/common/Button';
import { getParkPlanVisitCta } from '@/lib/planAiWelcomeCopy';
import { LANDING_RETURN_PATH, recallReturnPath, rememberReturnPath, resolveReturnNavigation } from '@/lib/returnNavigation';
import ParkSearchParamsBridge from './ParkSearchParamsBridge';
import ParkAlertsSummary from './ParkAlertsSummary';
import { hasCrowdCalendar } from '@/lib/crowdCalendar';
import ParkPlanOverviewSection from '@/components/park-details/ParkPlanOverviewSection';
import ParkPlanningFaqSection from '@/components/park-details/ParkPlanningFaqSection';
import { shortParkName } from '@/lib/parkPlanningContent';
import blogService from '@/services/blogService';
import { useParkExploreTabBundle, prefetchParkExploreTabs } from '@/hooks/useParkTabData';
import { useParkAlerts, useParkPermits, useParkReviews } from '@/hooks/useParkAuxiliaryTabs';
import { isExploreDataTab } from '@/lib/parkTabEndpoints';
import {
  alignPlanningFaqWithTabs,
  planningFaqTabContextFromExplore,
} from '@/lib/planningFaqTabs';
import { parkHasGtfs } from '@/lib/gtfsParks';
import { getParkHoursQuickSummary } from '@/utils/parkHoursUtils';
import { getPrimaryEntranceFeeSummary } from '@/utils/parkVisitInfoUtils';

const NEARBY_SEARCHES = [
  { label: 'Lodging', description: 'Hotels, lodges, and stays near the park', query: 'lodging', icon: Tent, color: 'var(--icon-stop-lodging)' },
  { label: 'Food', description: 'Restaurants and quick stops nearby', query: 'restaurants', icon: Utensils, color: 'var(--icon-stop-dining)' },
  { label: 'Gas', description: 'Fuel stops before or after your visit', query: 'gas stations', icon: Car, color: 'var(--icon-stop-transport)' },
  { label: 'Attractions', description: 'Nearby points of interest and landmarks', query: 'attractions', icon: Camera, color: 'var(--icon-discovery)' },
];

/** Button gives its icon the text color; these keep a color of their own. */
const withColor = (Icon, color) => {
  const ColoredIcon = ({ style, ...props }) => (
    <Icon {...props} style={{ ...style, color }} aria-hidden="true" />
  );
  return ColoredIcon;
};
const VisitIcon = withColor(MapPin, 'var(--icon-nature)');
const VisitedIcon = withColor(MapPinCheck, 'var(--icon-nature)');
const FavoriteIcon = withColor(Heart, 'var(--error-red)');

/** Value in the key facts strip. Sentences get a smaller size than prices and numbers. */
function StripValue({ children }) {
  const long = String(children).length > 22;
  return (
    <span className={`park-strip__value ${long ? 'park-strip__value--long' : ''}`.trim()}>{children}</span>
  );
}

const ParkDetailInner = ({
  initialData,
  parkCode,
  initialTab = 'overview',
  relatedParks = [],
  seoLeadLine = null,
  stateHubSlug = null,
  planningSnapshot = null,
  planningFaqItems = [],
  dataAsOfLabel = null,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  // Query string is read through ParkSearchParamsBridge after hydration, not
  // useSearchParams() here: that hook bails the prerendered page out to
  // client-side rendering (empty "Loading park…" HTML). Until the bridge
  // reports, render the default (overview) view the server rendered.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [syncedQuery, setSyncedQuery] = useState(null);
  const handleQueryChange = useCallback((query) => setSyncedQuery(query), []);
  const urlSynced = syncedQuery !== null;
  const searchParams = useMemo(() => new URLSearchParams(syncedQuery || ''), [syncedQuery]);
  const requestedTab = urlSynced
    ? (searchParams.get('tab') || 'overview')
    : initialTab;
  // ?from= wins; otherwise the caller remembered on click (clean links).
  const [recalledFrom, setRecalledFrom] = useState(null);
  useEffect(() => {
    setRecalledFrom(recallReturnPath(pathname));
  }, [pathname]);
  const fromParam = searchParams.get('from') || recalledFrom;
  const { backHref, backLabel } = useMemo(
    () => resolveReturnNavigation(fromParam, {
      defaultHref: LANDING_RETURN_PATH,
      defaultLabel: 'TrailVerse',
    }),
    [fromParam]
  );
  const { isAuthenticated, user, showLoginPrompt } = useAuth();
  const { showToast } = useToast();
  const { addFavorite, removeFavorite, isParkFavorited, refreshFavorites } = useFavorites();
  const { isParkVisited, markAsVisited, removeVisited, markingAsVisited, removingVisited } = useVisitedParks();

  const { park } = initialData;
  const alertsFromSsr = initialData?.alerts;
  const permitsFromSsr = initialData?.permits;

  const npsParkCode = park?.parkCode || '';
  const showTransitTab = parkHasGtfs(npsParkCode);

  const allTabs = useMemo(() => [
    { id: 'overview', label: 'Overview', icon: Info, iconColor: 'var(--icon-discovery)' },
    { id: 'alerts', label: 'Alerts', icon: AlertTriangle, iconColor: 'var(--icon-warning)' },
    { id: 'places', label: 'What to See', icon: MapPinCheck, iconColor: 'var(--icon-discovery)' },
    { id: 'activities', label: 'Things to Do', icon: Mountain, iconColor: 'var(--icon-nature)' },
    { id: 'tours', label: 'Self-Guided Tours', icon: Route, iconColor: 'var(--icon-stop-hike)' },
    { id: 'visitorcenters', label: 'Visitor Centers', icon: Landmark, iconColor: 'var(--icon-stop-visitor)' },
    { id: 'camping', label: 'Where to Stay', icon: Tent, iconColor: 'var(--icon-stop-camp)' },
    { id: 'parking', label: 'Parking & Access', icon: Car, iconColor: 'var(--icon-stop-transport)' },
    { id: 'facilities', label: 'Amenities', icon: Utensils, iconColor: 'var(--icon-stop-dining)' },
    ...(showTransitTab ? [{ id: 'transit', label: 'Transit', icon: Bus, iconColor: 'var(--icon-stop-transport)' }] : []),
    { id: 'brochures', label: 'Brochures', icon: BookOpen, iconColor: 'var(--icon-travel)' },
    { id: 'permits', label: 'Permits', icon: Ticket, iconColor: 'var(--icon-event)' },
    { id: 'photos', label: 'Photos', icon: Camera, iconColor: 'var(--icon-discovery)' },
    { id: 'videos', label: 'Videos', icon: Play, iconColor: 'var(--icon-event)' },
    { id: 'webcams', label: 'Webcams', icon: Monitor, iconColor: 'var(--icon-water)' },
    { id: 'reviews', label: 'Reviews', icon: Star, iconColor: 'var(--icon-warning)' },
  ], [showTransitTab]);
  const [activeActivityTab, setActiveActivityTab] = useState('All');
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [savingPark, setSavingPark] = useState(false);
  const [parkGuides, setParkGuides] = useState({ guide: null, astro: null });
  const [activeFacilityTab, setActiveFacilityTab] = useState('All');
  // Long lists the visitor opened in full, keyed by section and filter.
  const [expandedLists, setExpandedLists] = useState(() => new Set());
  const toggleList = (key) => {
    setExpandedLists((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  const [currentWeather, setCurrentWeather] = useState(null);
  const [activePlacesTag, setActivePlacesTag] = useState('All');
  const [showReviewPromptDialog, setShowReviewPromptDialog] = useState(false);
  const [userHasReviewed, setUserHasReviewed] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const canonicalShareUrl = useMemo(
    () => `https://www.nationalparksexplorerusa.com/parks/${parkToSlug(park.fullName)}`,
    [park.fullName]
  );
  const [shareUrl, setShareUrl] = useState(canonicalShareUrl);

  useEffect(() => {
    setShareUrl(window.location.href);
  }, [canonicalShareUrl, pathname, searchParams]);

  const npsParkCodeForApi = (park?.parkCode || '').toLowerCase();
  const tabIdSet = useMemo(() => new Set(allTabs.map((tab) => tab.id)), [allTabs]);

  const activeTab = useMemo(() => {
    if (!requestedTab) return 'overview';
    if (tabIdSet.has(requestedTab)) return requestedTab;
    return 'overview';
  }, [requestedTab, tabIdSet]);

  const tabIdsToLoad = useMemo(() => {
    const ids = [];
    if (isExploreDataTab(activeTab)) ids.push(activeTab);
    if (
      requestedTab
      && requestedTab !== activeTab
      && isExploreDataTab(requestedTab)
    ) {
      ids.push(requestedTab);
    }
    return ids;
  }, [activeTab, requestedTab]);

  const {
    cache: exploreCache,
    loadingByTabId,
    fetchedByTabId,
    errorByTabId,
  } = useParkExploreTabBundle(npsParkCodeForApi, tabIdsToLoad, { enabled: Boolean(npsParkCodeForApi) });

  const alertsQuery = useParkAlerts(
    npsParkCodeForApi,
    Boolean(npsParkCodeForApi),
    Array.isArray(alertsFromSsr) ? alertsFromSsr : undefined
  );
  const permitsQuery = useParkPermits(
    npsParkCodeForApi,
    Boolean(npsParkCodeForApi),
    Array.isArray(permitsFromSsr) ? permitsFromSsr : undefined
  );
  const reviewsQuery = useParkReviews(npsParkCodeForApi, Boolean(npsParkCodeForApi));

  const alerts = alertsQuery.isSuccess
    ? (alertsQuery.data ?? [])
    : (Array.isArray(alertsFromSsr) ? alertsFromSsr : []);
  const permits = permitsQuery.isSuccess
    ? (permitsQuery.data ?? [])
    : (Array.isArray(permitsFromSsr) ? permitsFromSsr : []);

  const alertCount = alerts.length;
  const permitCount = permits.length;
  const permitsReady = permitsQuery.isSuccess || Array.isArray(permitsFromSsr);

  useEffect(() => {
    if (reviewsQuery.isSuccess) {
      setReviewCount(reviewsQuery.data?.count ?? 0);
    }
  }, [reviewsQuery.isSuccess, reviewsQuery.data]);

  useEffect(() => {
    if (!npsParkCodeForApi) return undefined;

    const runPrefetch = () => prefetchParkExploreTabs(queryClient, npsParkCodeForApi);

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(runPrefetch, { timeout: 2500 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timeoutId = window.setTimeout(runPrefetch, 1200);
    return () => window.clearTimeout(timeoutId);
  }, [npsParkCodeForApi, queryClient]);

  const faqTabContext = useMemo(
    () => planningFaqTabContextFromExplore({
      alertCount,
      permitCount,
      exploreCache,
      showTransitTab,
    }),
    [alertCount, permitCount, exploreCache, showTransitTab]
  );

  const visiblePlanningFaqItems = useMemo(() => {
    if (!permitsReady) return planningFaqItems;
    return alignPlanningFaqWithTabs(
      planningFaqItems,
      park,
      parkToSlug(park.fullName),
      faqTabContext,
      { permits },
    );
  }, [planningFaqItems, park, permits, permitsReady, faqTabContext]);

  const activities = exploreCache?.activities ?? null;
  const campgrounds = exploreCache?.campgrounds ?? null;
  const places = exploreCache?.places ?? null;
  const tours = exploreCache?.tours ?? null;
  const visitorCenters = exploreCache?.visitorcenters ?? null;
  const parkingLots = exploreCache?.parkinglots ?? null;
  const webcams = exploreCache?.webcams ?? null;
  const videos = exploreCache?.videos ?? null;
  const galleryPhotos = exploreCache?.gallery ?? null;
  const facilities = exploreCache?.facilities ?? null;
  const brochureData = exploreCache?.brochures ?? null;
  const transitData = exploreCache?.transit ?? null;

  const activitiesLoading = Boolean(loadingByTabId.activities);
  const campgroundsLoading = Boolean(loadingByTabId.camping);
  const placesLoading = Boolean(loadingByTabId.places);
  const toursLoading = Boolean(loadingByTabId.tours);
  const visitorCentersLoading = Boolean(loadingByTabId.visitorcenters);
  const parkingLoading = Boolean(loadingByTabId.parking);
  const webcamsLoading = Boolean(loadingByTabId.webcams);
  const videosLoading = Boolean(loadingByTabId.videos);
  const galleryLoading = Boolean(loadingByTabId.photos);
  const facilitiesLoading = Boolean(loadingByTabId.facilities);
  const brochuresLoading = Boolean(loadingByTabId.brochures);
  const transitLoading = Boolean(loadingByTabId.transit);

  const tabSettled = (tabId) => Boolean(fetchedByTabId[tabId] || errorByTabId[tabId]);
  const tabErrorMessage = (tabId) => (
    errorByTabId[tabId]
      ? 'Could not load this section right now. Please try again in a moment.'
      : undefined
  );
  const showTabSpinner = (tabId, explicitLoading = false) => {
    if (activeTab !== tabId) return false;
    if (explicitLoading) return true;
    return !tabSettled(tabId);
  };

  useEffect(() => {
    if (!reviewsQuery.isSuccess || !isAuthenticated || !user) {
      if (!reviewsQuery.isSuccess) setUserHasReviewed(false);
      return;
    }
    const list = reviewsQuery.data?.list || [];
    setUserHasReviewed(list.some((r) => reviewBelongsToUser(r, user)));
  }, [reviewsQuery.isSuccess, reviewsQuery.data, isAuthenticated, user]);

  // Merge park.images with gallery photos for the Photos tab and lightbox
  const allPhotos = React.useMemo(() => {
    const parkImages = park?.images || [];
    const gallery = (galleryPhotos || []).map(p => ({
      url: p.url || p.fileUrl,
      altText: p.altText || p.title,
      caption: p.caption || p.description,
      credit: p.credit
    })).filter(p => p.url);
    const existingUrls = new Set(parkImages.map(i => i.url));
    const merged = [...parkImages, ...gallery.filter(g => !existingUrls.has(g.url))];

    const scorePhoto = (img) => {
      const haystack = `${img?.altText || ''} ${img?.caption || ''}`.toLowerCase();
      const url = String(img?.url || '').toLowerCase();

      // Push non-photo artifacts down the gallery (still keep them).
      const downrankPatterns = [
        /\bmap\b/,
        /\btopo(?:graphic)?\b/,
        /\bgeolog(?:y|ic|ical)\b/,
        /\bchart\b/,
        /\bdiagram\b/,
        /\bcross[-\s]?section\b/,
        /\blegend\b/,
        /\bplate\b/,
        /\bquadrangle\b/,
        /\busgs\b/,
        /\bscan(?:ned)?\b/,
        /\barchiv(?:al|e)\b/,
        /\bhistoric(?:al)?\b/,
        /\bblack\s*(?:&|and)\s*white\b/,
        /\bphoto\s*\d+\b/,
      ];
      if (downrankPatterns.some((re) => re.test(haystack))) return -50;
      if (/\.(pdf|tif|tiff)(\?|$)/.test(url)) return -50;

      let score = 0;
      const wowBoost = [
        /\bsunrise\b/,
        /\bsunset\b/,
        /\bgolden hour\b/,
        /\bmountain\b/,
        /\bpeak\b/,
        /\bglacier\b/,
        /\blake\b/,
        /\briver\b/,
        /\bwaterfall\b/,
        /\bcanyon\b/,
        /\boverlook\b/,
        /\bview\b/,
        /\bwildlife\b/,
        /\bbison\b/,
        /\belk\b/,
        /\bbear\b/,
        /\bmoose\b/,
      ];
      for (const re of wowBoost) {
        if (re.test(haystack)) score += 6;
      }

      if ((img?.altText || '').trim().length >= 8) score += 2;
      if ((img?.caption || '').trim().length >= 12) score += 1;
      if (/\.(jpe?g|png|webp)(\?|$)/.test(url)) score += 1;

      return score;
    };

    // Stable sort: keep original order inside score buckets.
    return merged
      .map((img, idx) => ({ img, idx, score: scorePhoto(img) }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((x) => x.img);
  }, [park?.images, galleryPhotos]);

  // `park` is replaced when client data refreshes; count one view per park.
  const lastLoggedParkView = useRef(null);
  useEffect(() => {
    if (!park) return;
    const searchSession = getParkSearchSession();
    const code = (park.parkCode || parkCode || '').toLowerCase();
    if (lastLoggedParkView.current === code) return;
    lastLoggedParkView.current = code;
    const fromSearch =
      searchSession &&
      code &&
      (searchSession.clickedParkCode === code ||
        !searchSession.clickedParkCode);

    if (fromSearch) {
      logParkView(code, park.fullName, 'search', {
        searchTerm: searchSession.searchTerm,
        searchId: searchSession.searchId,
        searchSurface: searchSession.surface,
      });
    } else {
      logParkView(parkCode, park.fullName, 'direct');
    }
  }, [park, parkCode]);

  const lastTrackedTab = useRef(null);
  useEffect(() => {
    if (!park || !activeTab) return;
    const code = (park.parkCode || parkCode || '').toLowerCase();
    if (lastTrackedTab.current === activeTab) return;
    lastTrackedTab.current = activeTab;
    logParkTabView(code, activeTab);
  }, [park, parkCode, activeTab]);

  useEffect(() => {
    if (parkCode && park?.fullName) {
      blogService.getParkGuides(parkCode, park.fullName).then(setParkGuides);
    }
  }, [parkCode, park?.fullName]);

  const hoursQuickInfo = React.useMemo(() => getParkHoursQuickSummary(park), [park]);
  const entranceFeeQuickInfo = React.useMemo(
    () => getPrimaryEntranceFeeSummary(park?.entranceFees),
    [park?.entranceFees]
  );

  // The section buttons stick under the header on small screens, so scroll to
  // the block that holds them instead of to the buttons themselves.
  const scrollToExploreTabs = () => {
    requestAnimationFrame(() => {
      document.querySelector('[data-park-sections]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const isPastSectionTop = () => {
    const sections = document.querySelector('[data-park-sections]');
    return Boolean(sections) && sections.getBoundingClientRect().top < 0;
  };

  const scrollToForecast = () => {
    document.getElementById('park-forecast')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleTabChange = (tabId, options = {}) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (tabId === 'overview') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', tabId);
    }
    if (options.filter) {
      nextParams.set('filter', options.filter);
    } else if (!options.keepFilter) {
      nextParams.delete('filter');
    }
    if (options.write) {
      nextParams.set('write', '1');
    } else if (!options.keepWrite) {
      nextParams.delete('write');
    }
    const nextQuery = nextParams.toString();
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
    if (tabId !== 'overview' || isPastSectionTop()) {
      scrollToExploreTabs();
    }
    if (tabId !== 'activities') {
      setActiveActivityTab('All');
    }
    if (tabId !== 'facilities') {
      setActiveFacilityTab('All');
    }
  };

  const handleFaqTabNavigate = (tabId) => {
    handleTabChange(tabId === 'overview' ? 'overview' : tabId);
  };

  useEffect(() => {
    if (!requestedTab || requestedTab === 'overview') return;
    scrollToExploreTabs();
  }, [requestedTab]);

  const scrollToOverviewSection = (sectionId) => {
    handleTabChange('overview');
    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  const openReviewWriteFlow = () => {
    handleTabChange('reviews', { write: true });
    requestAnimationFrame(() => {
      document.querySelector('[data-tab-id="reviews"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const dismissReviewPromptDialog = () => {
    markVisitedReviewPromptSeen(npsParkCode);
    setShowReviewPromptDialog(false);
    logUserAction('review_prompt_dismissed', park?.fullName);
  };

  const handleReviewPromptLeaveTip = () => {
    markVisitedReviewPromptSeen(npsParkCode);
    setShowReviewPromptDialog(false);
    logUserAction('review_prompt_accepted', park?.fullName);
    openReviewWriteFlow();
  };

  useEffect(() => {
    if (searchParams.get('write') !== '1') return;
    if (activeTab !== 'reviews') {
      handleTabChange('reviews', { keepFilter: true, write: true });
    }
  }, [searchParams.get('write')]); // eslint-disable-line react-hooks/exhaustive-deps

  const isSaved = isParkFavorited(npsParkCode);
  const isVisited = isParkVisited(npsParkCode);

  const parkPlanCta = useMemo(
    () => getParkPlanVisitCta({
      user,
      isAuthenticated,
      parkName: park?.fullName,
      isVisited,
      isSaved,
    }),
    [user, isAuthenticated, park?.fullName, isVisited, isSaved]
  );

  const parkSlug = useMemo(() => parkToSlug(park?.fullName || ''), [park?.fullName]);

  const returnPath = useMemo(() => {
    const qs = searchParams.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }, [pathname, searchParams]);

  const faqItemsForDisplay = useMemo(() => {
    return visiblePlanningFaqItems.map((item) => {
      if (!item.href || /^https?:\/\//i.test(item.href)) return item;
      if (item.href.startsWith(`/parks/${parkSlug}`)) return item;
      return { ...item, returnFrom: returnPath };
    });
  }, [visiblePlanningFaqItems, parkSlug, returnPath]);

  const relatedParksViewAll = useMemo(() => {
    const qs = searchParams.toString();
    const returnPath = qs ? `${pathname}?${qs}` : pathname;
    const base = stateHubSlug
      ? `/parks/state/${stateHubSlug}`
      : `/explore?state=${encodeURIComponent(park.states?.split(',')[0]?.trim() || '')}`;
    return { href: base, returnPath };
  }, [pathname, searchParams, stateHubSlug, park.states]);

  const showCrowdCalendar = hasCrowdCalendar(park);

  const planAiHref = `/plan-ai?park=${encodeURIComponent(npsParkCode)}&name=${encodeURIComponent(park?.fullName || '')}`;

  const handlePlanWithTrailie = (event) => {
    logCtaClick({
      ctaId: 'park_overview_plan_trailie',
      label: parkPlanCta.button,
      surface: 'park_plan_overview',
      destination: planAiHref,
      parkCode: npsParkCode,
    });
    // The CTA is a real link (crawlable, opens in a new tab with modifier keys);
    // plain clicks keep client-side navigation.
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event?.preventDefault?.();
    router.push(planAiHref);
  };

  const compareHref = `/compare?park=${encodeURIComponent(park.parkCode)}`;

  const handleSavePark = async () => {
    if (!isAuthenticated) {
      showLoginPrompt('Log in to save parks to your favorites');
      return;
    }

    try {
      setSavingPark(true);
      if (isSaved) {
        await removeFavorite(npsParkCode);
        showToast('Removed from favorites', 'success');
        logParkEngagement({ action: 'favorite_remove', parkCode: npsParkCode, parkName: park.fullName });
      } else {
        if (!park?.fullName) {
          showToast('Park data not loaded yet', 'error');
          return;
        }
        await addFavorite({
          parkCode: npsParkCode,
          parkName: park.fullName,
          imageUrl: park.images?.[0]?.url || ''
        });
        showToast('Added to favorites', 'success');
        logParkEngagement({ action: 'favorite_add', parkCode: npsParkCode, parkName: park.fullName });
      }
    } catch (error) {
      if (error.response?.status === 400 && error.response?.data?.error === 'Park already in favorites') {
        showToast('Park is already in your favorites', 'info');
        await refreshFavorites();
      } else {
        showToast('Error updating favorites', 'error');
        console.error('Error saving park:', error);
      }
    } finally {
      setSavingPark(false);
    }
  };

  const handleMarkVisited = async () => {
    if (!isAuthenticated) {
      showLoginPrompt('Log in to track parks you have visited');
      return;
    }

    try {
      if (isVisited) {
        await removeVisited(npsParkCode);
        logParkEngagement({ action: 'visited_remove', parkCode: npsParkCode, parkName: park?.fullName });
      } else {
        await markAsVisited(
          npsParkCode,
          null,
          null,
          park?.fullName,
          park?.images?.[0]?.url || '',
          null
        );
        logParkEngagement({ action: 'visited_add', parkCode: npsParkCode, parkName: park?.fullName });
        if (
          !userHasReviewed &&
          !hasSeenVisitedReviewPrompt(npsParkCode)
        ) {
          setShowReviewPromptDialog(true);
          logUserAction('review_prompt_shown', park?.fullName);
        }
      }
    } catch (error) {
      console.error('Error toggling visited status:', error);
    }
  };

  const createNearbySearchLink = (query) => {
    const latitude = park?.latitude;
    const longitude = park?.longitude;
    const destination = `${query} near ${park?.fullName || 'this park'}`;
    const coords = latitude && longitude ? `&query=${encodeURIComponent(destination)}&center=${latitude},${longitude}` : `&query=${encodeURIComponent(destination)}`;
    return `https://www.google.com/maps/search/?api=1${coords}`;
  };

  const createParkGoogleMapsLink = () => {
    const parkAddress = park?.addresses?.[0];
    const parkLocation = [
      park?.fullName,
      parkAddress?.city,
      parkAddress?.stateCode
    ].filter(Boolean).join(', ');

    if (parkLocation) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parkLocation)}`;
    }

    if (park?.latitude && park?.longitude) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${park.latitude},${park.longitude}`)}`;
    }

    return null;
  };

  const createParkGoogleMapsDirectionsLink = () => {
    if (park?.latitude && park?.longitude) {
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${park.latitude},${park.longitude}`)}`;
    }

    const parkAddress = park?.addresses?.[0];
    const parkLocation = [
      park?.fullName,
      parkAddress?.city,
      parkAddress?.stateCode,
    ].filter(Boolean).join(', ');

    if (!parkLocation) return null;
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(parkLocation)}`;
  };

  const tabState = (tabId, loading, hasItems) => ({
    spinner: showTabSpinner(tabId, loading),
    ready: !loading && hasItems,
    empty: !loading && tabSettled(tabId) && !hasItems,
    message: tabErrorMessage(tabId),
  });
  const listState = (tabId, loading, items) => tabState(tabId, loading, items?.length > 0);

  const stateNames = stateListLabel(park.states);
  // Trails and rivers can cross a dozen states; that many don't fit a headline.
  const statesFitHeadline = (park.states?.split(',').length || 0) <= 3;
  const phoneNumber = park.contacts?.phoneNumbers?.[0]?.phoneNumber;
  const address = park.addresses?.[0];
  const hasCoordinates = Boolean(park.latitude && park.longitude);
  const shortName = park.fullName?.replace(' National Park', '');
  const mapsLink = createParkGoogleMapsLink();
  const directionsLink = createParkGoogleMapsDirectionsLink();

  const guideCards = [
    showCrowdCalendar && {
      key: 'calendar',
      href: reportHref('/reports/when-to-go.html', { park: park.parkCode?.toUpperCase() }),
      tag: 'Crowd Calendar',
      title: `When to Visit ${shortName}`,
      text: 'Month-by-month crowd levels, shoulder seasons, and permit info.',
      link: 'View Calendar',
      src: park.images?.[1]?.url || park.images?.[0]?.url,
    },
    parkGuides.guide && {
      key: 'guide',
      href: `/blog/${parkGuides.guide.slug}`,
      tag: 'Complete Guide',
      title: parkGuides.guide.title,
      text: parkGuides.guide.excerpt,
      link: 'Read Full Guide',
      media: <OptimizedImage src={parkGuides.guide.featuredImage || '/og-image-trailverse.jpg'} alt="" />,
    },
    parkGuides.astro && {
      key: 'astro',
      href: `/blog/${parkGuides.astro.slug}`,
      tag: 'Astrophotography',
      title: parkGuides.astro.title,
      text: parkGuides.astro.excerpt,
      link: 'Read Astro Guide',
      media: <OptimizedImage src={parkGuides.astro.featuredImage || '/og-image-trailverse.jpg'} alt="" />,
    },
  ].filter(Boolean);

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      {hydrated ? <ParkSearchParamsBridge onChange={handleQueryChange} /> : null}
      <Header />

      <div className="public-shell">
        <button type="button" onClick={() => router.push(backHref)} className="park-back">
          <ArrowLeft className="h-[18px] w-[18px]" />
          {backLabel}
        </button>

        <div className="park-title">
          <div className="min-w-0">
            <h1 className="tv-h1" title={park.fullName}>
              {park.fullName}
              {stateNames && statesFitHeadline && (
                <>
                  {' '}
                  <span className="tv-soft block">{stateNames}</span>
                </>
              )}
            </h1>
            {!statesFitHeadline && <p className="tv-lead mt-4">{stateNames}</p>}
          </div>

          <div className="park-actions">
            <Button
              onClick={handleMarkVisited}
              disabled={markingAsVisited || removingVisited}
              size="sm"
              icon={isVisited ? VisitedIcon : VisitIcon}
              style={isVisited ? { color: 'var(--link)' } : undefined}
              title={isVisited ? 'Remove from visited' : 'Mark as visited'}
            >
              {isVisited ? 'Visited' : 'Mark as Visited'}
            </Button>
            <Button
              onClick={handleSavePark}
              disabled={savingPark}
              size="sm"
              icon={FavoriteIcon}
              iconWeight={isSaved ? 'fill' : 'regular'}
              style={isSaved ? { color: 'var(--link)' } : undefined}
              title={isSaved ? 'Remove from favorites' : 'Add to favorites'}
            >
              {isSaved ? 'Favorited' : 'Favorite'}
            </Button>
            <div>
              <ShareButtons
                url={shareUrl}
                title={park.fullName}
                description={park.description}
                image={park.images?.[0]?.url}
                type="park"
                showPrint={false}
              />
            </div>
          </div>
        </div>

        <div className="tv-pic park-photo">
          <Image
            src={park.images?.[selectedImageIndex]?.url || '/background1.png'}
            alt={park.fullName}
            fill
            priority
            sizes="(min-width: 1312px) 1248px, 100vw"
          />
        </div>

        <div className="park-strip">
          <div>
            <h3>
              <Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
              Hours
            </h3>
            <StripValue>{hoursQuickInfo.summary}</StripValue>
            {hoursQuickInfo.hasFullDetails ? (
              <button
                type="button"
                onClick={() => scrollToOverviewSection('operating-hours')}
                className="park-strip__link"
              >
                View full hours
              </button>
            ) : null}
          </div>

          <div>
            <h3>
              <DollarSign className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
              Entrance Fee
            </h3>
            <StripValue>{entranceFeeQuickInfo.price}</StripValue>
            {entranceFeeQuickInfo.subtitle ? (
              <p className="park-strip__note">{entranceFeeQuickInfo.subtitle}</p>
            ) : null}
          </div>

          <div>
            <h3>
              <Phone className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
              Contact
            </h3>
            {phoneNumber ? (
              <a href={`tel:${phoneNumber}`} className="block">
                <StripValue>{phoneNumber}</StripValue>
              </a>
            ) : (
              <StripValue>No phone listed</StripValue>
            )}
            {park.url ? (
              <a href={park.url} target="_blank" rel="noopener noreferrer" className="park-strip__link">
                <Globe className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                Official Website
              </a>
            ) : null}
          </div>

          {currentWeather && (
            <div className="park-strip__now">
              <h3>
                <Cloud className="h-4 w-4" style={{ color: 'var(--icon-water)' }} aria-hidden="true" />
                Right now
              </h3>
              <StripValue>
                {[`${currentWeather.temp}°F`, currentWeather.condition].filter(Boolean).join(', ')}
              </StripValue>
              <button type="button" onClick={scrollToForecast} className="park-strip__link">
                See the forecast
              </button>
            </div>
          )}
        </div>

        <div className="park-cols">
          <div className="park-lead">
            <ParkPlanOverviewSection
              parkName={park.fullName}
              parkCode={npsParkCode}
              snapshot={planningSnapshot}
              planCta={parkPlanCta}
              planHref={planAiHref}
              onPlan={handlePlanWithTrailie}
              compareHref={compareHref}
            />
          </div>

          <div className="park-main" data-park-sections>
            <ParkExploreTabs
              tabs={allTabs}
              activeTab={activeTab}
              onTabChange={handleTabChange}
              alertCount={alertCount}
              permitCount={permitCount}
              reviewCount={reviewCount}
              showSwipeNote
            />

            {activeTab === 'overview' && (
              <div>
                <TabHeading>About {park.fullName}</TabHeading>
                {seoLeadLine && <p className="park-text">{seoLeadLine}</p>}
                {/* Empty in the park data for a few parks, Yellowstone among them */}
                {park.description?.trim() && (
                  <p
                    className="park-text"
                    dangerouslySetInnerHTML={{ __html: processHtmlContent(park.description) }}
                  />
                )}
                <ParkOverviewWeather weatherInfo={park.weatherInfo} />
                <ParkOverviewVisitInfo park={park} />
              </div>
            )}

            {activeTab === 'alerts' && (
              (alertsQuery.isPending || alertsQuery.isFetching) && !alerts.length ? (
                <ParkTabSpinner />
              ) : (
                <ParkAlertsTab alerts={alerts} />
              )
            )}

            {activeTab === 'places' && (
              <ParkPlacesTab
                state={listState('places', placesLoading, places)}
                places={places}
                park={park}
                activeFilter={activePlacesTag}
                onFilter={setActivePlacesTag}
                expandedLists={expandedLists}
                onToggleList={toggleList}
              />
            )}

            {activeTab === 'activities' && (
              <ParkActivitiesTab
                state={listState('activities', activitiesLoading, activities)}
                activities={activities}
                parkCode={parkCode}
                activeFilter={activeActivityTab}
                onFilter={setActiveActivityTab}
                expandedLists={expandedLists}
                onToggleList={toggleList}
              />
            )}

            {activeTab === 'tours' && (
              <ParkToursTab state={listState('tours', toursLoading, tours)} tours={tours} />
            )}

            {activeTab === 'visitorcenters' && (
              <ParkVisitorCentersTab
                state={listState('visitorcenters', visitorCentersLoading, visitorCenters)}
                visitorCenters={visitorCenters}
              />
            )}

            {activeTab === 'camping' && (
              <ParkCampingTab
                state={listState('camping', campgroundsLoading, campgrounds)}
                campgrounds={campgrounds}
              />
            )}

            {activeTab === 'parking' && (
              <ParkParkingTab
                state={listState('parking', parkingLoading, parkingLots)}
                parkingLots={parkingLots}
                park={park}
              />
            )}

            {activeTab === 'facilities' && (
              <ParkFacilitiesTab
                state={listState('facilities', facilitiesLoading, facilities)}
                facilities={facilities}
                activeFilter={activeFacilityTab}
                onFilter={setActiveFacilityTab}
                expandedLists={expandedLists}
                onToggleList={toggleList}
              />
            )}

            {activeTab === 'transit' && (
              <ParkTransitTab
                state={{
                  ...listState('transit', transitLoading, transitData?.feeds),
                  ready: !transitLoading && Boolean(transitData?.hasGtfs) && transitData.feeds?.length > 0,
                }}
                feeds={transitData?.feeds}
              />
            )}

            {activeTab === 'brochures' && (
              <ParkBrochuresTab
                state={listState('brochures', brochuresLoading, brochureData?.brochures)}
                brochures={brochureData?.brochures}
              />
            )}

            {activeTab === 'permits' && (
              <ParkPermitsTab permits={permits} loading={!permitsReady} />
            )}

            {activeTab === 'photos' && (
              <ParkPhotosTab
                state={{
                  ...tabState('photos', galleryLoading && allPhotos.length === 0, allPhotos.length > 0),
                  ready: allPhotos.length > 0,
                }}
                photos={allPhotos}
                parkName={park.fullName}
                loadingMore={galleryLoading}
                onOpen={(index) => {
                  setSelectedImageIndex(index);
                  setLightboxOpen(true);
                }}
              />
            )}

            {activeTab === 'videos' && (
              <ParkVideosTab state={listState('videos', videosLoading, videos)} videos={videos} />
            )}

            {activeTab === 'webcams' && (
              <ParkWebcamsTab state={listState('webcams', webcamsLoading, webcams)} webcams={webcams} />
            )}

            {activeTab === 'reviews' && (
              <ReviewSection
                parkCode={npsParkCode}
                parkName={park.fullName}
                prefetchedReviews={reviewsQuery.isSuccess ? reviewsQuery.data : null}
                onCountChange={setReviewCount}
                initialOpenForm={searchParams.get('write') === '1'}
                onFormOpened={() => handleTabChange('reviews', { keepFilter: true })}
                onReviewSubmitted={() => {
                  setUserHasReviewed(true);
                  markVisitedReviewPromptSeen(npsParkCode);
                }}
              />
            )}

            {visiblePlanningFaqItems.length > 0 && (
              <section className="park-block" aria-label="Park planning questions">
                <ParkPlanningFaqSection
                  faqItems={faqItemsForDisplay}
                  parkCode={npsParkCode}
                  parkName={park.fullName}
                  parkSlug={parkSlug}
                  faqTabContext={faqTabContext}
                  onTabNavigate={handleFaqTabNavigate}
                />
              </section>
            )}
          </div>

          <aside className="park-side">
            {hasCoordinates && (
              <div className="park-side__weather">
                <WeatherWidget
                  parkCode={park.parkCode}
                  latitude={park.latitude}
                  longitude={park.longitude}
                  parkName={park.fullName}
                  onCurrentWeather={setCurrentWeather}
                />
              </div>
            )}

            {/* Always there, so the page doesn't jump between sections. On desktop
                it would only repeat the open Alerts section, so it hides then. */}
            <div className={`park-side__alerts ${activeTab === 'alerts' ? 'park-side__alerts--open' : ''}`.trim()}>
              <ParkAlertsSummary
                parkName={park.fullName}
                alerts={alerts}
                asOfLabel={dataAsOfLabel}
                isLive={alertsQuery.isFetchedAfterMount}
                npsUrl={park.url}
                onViewAll={() => handleTabChange('alerts')}
              />
            </div>

            <div className="park-side__pair">
              <div className="park-box">
                <h3>Location</h3>
                <p className="park-small mt-1.5">
                  {address?.line1}<br />
                  {address?.city}, {address?.stateCode} {address?.postalCode}
                </p>
                <div className="park-links">
                  {hasCoordinates && (
                    <button
                      type="button"
                      onClick={() => router.push(`/map?park=${encodeURIComponent(park.parkCode)}`)}
                    >
                      <Navigation className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                      <span className="flex-1">View on Map</span>
                      <ArrowRight />
                    </button>
                  )}
                  {mapsLink && (
                    <a href={mapsLink} target="_blank" rel="noopener noreferrer">
                      <MapIcon className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                      <span className="flex-1">Open in Google Maps</span>
                      <ExternalLink />
                    </a>
                  )}
                  {directionsLink && (
                    <a href={directionsLink} target="_blank" rel="noopener noreferrer">
                      <Route className="h-5 w-5" style={{ color: 'var(--icon-stop-transport)' }} aria-hidden="true" />
                      <span className="flex-1">Get directions</span>
                      <ExternalLink />
                    </a>
                  )}
                </div>
              </div>

              <div className="park-box">
                <h3>Around This Park</h3>
                <p className="park-small mt-1.5">
                  Open nearby essentials in Google Maps without leaving your planning flow.
                </p>
                <p className="park-small mt-2">
                  Results are from Google Maps and may not be up to date — especially in remote areas. Always verify hours, availability, and road conditions before heading out.
                </p>
                <div className="park-links">
                  {NEARBY_SEARCHES.map((section) => (
                    <a
                      key={section.query}
                      href={createNearbySearchLink(section.query)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <section.icon className="h-5 w-5" style={{ color: section.color }} aria-hidden="true" />
                      <span className="flex-1">
                        {section.label}
                        <small>{section.description}</small>
                      </span>
                      <ExternalLink />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>

        <section className="tv-section">
          <h2 className="tv-h2 mb-6 lg:mb-9">
            Read before you go <span className="tv-soft block">{shortParkName(park.fullName)} guides</span>
          </h2>
          {guideCards.length > 0 && (
            <div className="tv-grid tv-grid--3">
              {guideCards.map((card) => (
                <a key={card.key} href={card.href} className="block">
                  <PhotoCard
                    src={card.src}
                    media={card.media}
                    tag={card.tag}
                    title={card.title}
                    text={card.text}
                    ratio="16 / 10"
                  />
                  <span className="tv-more">
                    {card.link}
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </a>
              ))}
            </div>
          )}
          <div className={guideCards.length > 0 ? 'park-more-row' : 'park-more-row mt-0'}>
            <div className="min-w-0">
              <h3 className="tv-h3">National park trip planning</h3>
              <p className="park-small mt-1">Tool comparisons, permits, how-tos, and ranked park lists.</p>
            </div>
            <Link
              href="/guides"
              onClick={() => {
                rememberReturnPath('/guides', returnPath);
                logCtaClick({
                  ctaId: 'park_sidebar_planning_guides',
                  label: 'Planning guides',
                  surface: 'park_sidebar_guides',
                  destination: '/guides',
                  parkCode: npsParkCode,
                });
              }}
              className="tv-more"
            >
              View Guides
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {relatedParks.length > 0 && (
          <section className="tv-section">
            <div className="tv-head">
              <h2 className="tv-h2">
                You Might Also Like{' '}
                {statesFitHeadline && stateNames && (
                  <span className="tv-soft block">More in {stateNames}</span>
                )}
              </h2>
              <Link
                href={relatedParksViewAll.href}
                onClick={() => rememberReturnPath(relatedParksViewAll.href, relatedParksViewAll.returnPath)}
                className="tv-more"
              >
                View All
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="tv-grid tv-grid--4 park-also">
              {relatedParks.map((related) => (
                <Link key={related.parkCode} href={`/parks/${parkToSlug(related.fullName)}`} className="block">
                  <PhotoCard
                    src={related.images?.[0]?.url}
                    alt={related.fullName}
                    title={related.fullName}
                    soft={stateListLabel(related.states)}
                    sizes="(max-width: 1000px) 50vw, 25vw"
                  />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <ParkReviewPromptDialog
        isOpen={showReviewPromptDialog}
        onClose={dismissReviewPromptDialog}
        parkName={park.fullName}
        onLeaveTip={handleReviewPromptLeaveTip}
      />

      {/* Photo Lightbox */}
      {lightboxOpen && allPhotos.length > 0 && (
        <PhotoLightbox
          images={allPhotos}
          initialIndex={selectedImageIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};

// No Suspense wrapper: nothing in the park tree suspends on the query string
// any more (see ParkSearchParamsBridge), and a boundary here only made the
// prerendered HTML stream the page into a hidden segment behind a spinner.
export default function ParkDetailClient(props) {
  return <ParkDetailInner {...props} />;
}
