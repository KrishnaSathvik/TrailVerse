const NodeCache = require('node-cache');
const { getNpsService } = require('../services/npsService');
const { normalizePlaceForMap } = require('../utils/mapPlaceUtils');
const gtfsCatalogService = require('../services/gtfsCatalogService');
const gtfsFeedService = require('../services/gtfsFeedService');
const { computeTransitOperating } = gtfsFeedService;
const npsTransitPageService = require('../services/npsTransitPageService');
const { executeParkSearch } = require('../services/parkSearchService');
const { getRelatedParks } = require('../utils/relatedParks');

const normalizeActivityName = (activityName = '') => {
  const name = activityName.toLowerCase();

  if (
    name.includes('hike') ||
    name.includes('walk') ||
    name.includes('trail') ||
    name.includes('front-country') ||
    name.includes('back-country') ||
    name.includes('backpack') ||
    name.includes('trek')
  ) {
    return 'Hiking';
  }

  if (name.includes('camp') || name.includes('backpack')) {
    return 'Camping';
  }

  if (name.includes('photo') || name.includes('scenic') || name.includes('view')) {
    return 'Photography';
  }

  if (name.includes('wildlife') || name.includes('bird') || name.includes('animal')) {
    return 'Wildlife Watching';
  }

  if (
    name.includes('kayak') ||
    name.includes('canoe') ||
    name.includes('boat') ||
    name.includes('swim')
  ) {
    return 'Boating';
  }

  if (name.includes('climb') || name.includes('canyoneer') || name.includes('adventure')) {
    return 'Climbing';
  }

  if (name.includes('star') || name.includes('astronomy') || name.includes('night')) {
    return 'Stargazing';
  }

  if (name.includes('fish')) {
    return 'Fishing';
  }

  if (name.includes('bike') || name.includes('cycle')) {
    return 'Biking';
  }

  return null;
};

const buildParkActivityIndex = async () => {
  const allActivities = await getNpsService().getAllActivities(5000);
  const activityIndex = new Map();

  allActivities.forEach((thingToDo) => {
    const relatedParks = Array.isArray(thingToDo?.relatedParks) ? thingToDo.relatedParks : [];
    if (!relatedParks.length || !Array.isArray(thingToDo.activities)) return;

    thingToDo.activities.forEach((activity) => {
      if (!activity?.name) return;
      const normalized = normalizeActivityName(activity.name);
      if (!normalized) return;

      relatedParks.forEach((park) => {
        const parkCode = park?.parkCode?.toLowerCase();
        if (!parkCode) return;

        if (!activityIndex.has(parkCode)) {
          activityIndex.set(parkCode, new Map());
        }

        activityIndex.get(parkCode).set(normalized, { name: normalized });
      });
    });
  });

  return activityIndex;
};

// @desc    Get all parks with pagination
// @route   GET /api/parks?page=1&limit=12
// @access  Public
exports.getAllParks = async (req, res, next) => {
  try {
    // Parse pagination parameters
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skipPagination = req.query.all === 'true'; // Allow fetching all parks with ?all=true
    const { filterParksByState } = require('../utils/parkListFilters');
    const { filterNationalParks, countNationalParks } = require('../utils/nationalParks');
    
    // Fetch all parks from NPS service (cached internally)
    const allParks = await getNpsService().getAllParks();
    
    // Apply national parks only filter if requested (see utils/nationalParks for the rule)
    const nationalParksOnly = req.query.nationalParksOnly === 'true';
    let filteredParks = filterParksByState(allParks, req.query.state);
    
    // `total` counts NPS records; `nationalParkCount` counts parks (Sequoia & Kings Canyon is one record, two parks)
    let nationalParkCount;
    if (nationalParksOnly) {
      filteredParks = filterNationalParks(filteredParks);
      nationalParkCount = countNationalParks(filteredParks);
    }

    const includeActivities = req.query.includeActivities === 'true';

    if (skipPagination && includeActivities) {
      const activityIndex = await buildParkActivityIndex();

      filteredParks = filteredParks.map((park) => ({
        ...park,
        activities: Array.from(activityIndex.get(park.parkCode?.toLowerCase())?.values() || [])
      }));
    }

    // Project only requested fields (e.g. ?fields=parkCode,fullName)
    const fieldsParam = req.query.fields;
    if (fieldsParam) {
      const allowed = fieldsParam.split(',').map(f => f.trim()).filter(Boolean);
      filteredParks = filteredParks.map(park => {
        const proj = {};
        for (const key of allowed) {
          if (park[key] !== undefined) proj[key] = park[key];
        }
        return proj;
      });
    }

    // If client wants all parks (for filtering/searching), return everything
    if (skipPagination) {
      res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
      return res.status(200).json({
        success: true,
        count: filteredParks.length,
        total: filteredParks.length,
        ...(nationalParksOnly ? { nationalParkCount } : {}),
        page: 1,
        pages: 1,
        data: filteredParks
      });
    }

    // Apply pagination to filtered results
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;
    const paginatedParks = filteredParks.slice(startIndex, endIndex);
    const totalPages = Math.ceil(filteredParks.length / limit);

    res.status(200).json({
      success: true,
      count: paginatedParks.length,
      total: filteredParks.length,
      ...(nationalParksOnly ? { nationalParkCount } : {}),
      page,
      pages: totalPages,
      hasMore: page < totalPages,
      data: paginatedParks
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get park by code
// @route   GET /api/parks/:parkCode
// @access  Public
exports.getParkByCode = async (req, res, next) => {
  try {
    const { parkCode } = req.params;
    const park = await getNpsService().getParkByCode(parkCode);
    
    if (!park) {
      return res.status(404).json({
        success: false,
        error: 'Park not found'
      });
    }

    res.status(200).json({
      success: true,
      data: park
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get park with essential details (park info + alerts + Recreation.gov permits)
// @route   GET /api/parks/:parkCode/details
// @access  Public
exports.getParkDetails = async (req, res, next) => {
  try {
    const { parkCode } = req.params;

    const ridbService = require('../services/ridbService');
    const [parkResult, alertsResult, permitsResult] = await Promise.allSettled([
      getNpsService().getParkByCode(parkCode),
      getNpsService().getParkAlerts(parkCode),
      ridbService.getPermitsForPark(parkCode),
    ]);

    const park = parkResult.status === 'fulfilled' ? parkResult.value : null;
    const alerts = alertsResult.status === 'fulfilled' ? alertsResult.value : [];
    const permits = permitsResult.status === 'fulfilled' ? permitsResult.value : [];

    if (!park) {
      return res.status(404).json({ success: false, error: 'Park not found' });
    }

    res.status(200).json({ success: true, data: { park, alerts, permits } });
  } catch (error) {
    next(error);
  }
};

// --- Individual tab endpoints (lazy-loaded by frontend on tab click) ---

// Helper to create a simple per-park endpoint handler
const makeTabHandler = (serviceFn, label) => async (req, res, next) => {
  try {
    const { parkCode } = req.params;
    const data = await serviceFn(parkCode);
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
};

// @desc    Places (What to See) with coordinates for the interactive map
// @route   GET /api/parks/map/places
// @access  Public
exports.getMapPlaces = async (req, res, next) => {
  try {
    const [byPark, allParks] = await Promise.all([
      getNpsService().getAllPlaces(),
      getNpsService().getAllParks(),
    ]);

    const parkNames = new Map(
      (allParks || []).map((park) => [park.parkCode, park.fullName])
    );

    const places = [];
    for (const [parkCode, list] of Object.entries(byPark || {})) {
      if (!Array.isArray(list)) continue;
      const parkName = parkNames.get(parkCode) || parkCode.toUpperCase();
      for (const place of list) {
        const normalized = normalizePlaceForMap(place, parkName);
        if (normalized) places.push(normalized);
      }
    }

    res.status(200).json({
      success: true,
      count: places.length,
      data: places,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Campgrounds with coordinates for the interactive map
// @route   GET /api/parks/map/campgrounds
// @access  Public
exports.getMapCampgrounds = async (req, res, next) => {
  try {
    const [byPark, allParks] = await Promise.all([
      getNpsService().getAllCampgrounds(),
      getNpsService().getAllParks(),
    ]);

    const parkNames = new Map(
      (allParks || []).map((park) => [park.parkCode, park.fullName])
    );

    const campgrounds = [];
    for (const [parkCode, list] of Object.entries(byPark || {})) {
      if (!Array.isArray(list)) continue;
      for (const cg of list) {
        const lat = Number.parseFloat(cg.latitude);
        const lng = Number.parseFloat(cg.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        campgrounds.push({
          id: cg.id || `${parkCode}-${cg.name}`,
          name: cg.name,
          parkCode,
          parkName: parkNames.get(parkCode) || parkCode.toUpperCase(),
          latitude: lat,
          longitude: lng,
          reservationUrl: cg.reservationUrl || null,
        });
      }
    }

    res.status(200).json({
      success: true,
      count: campgrounds.length,
      data: campgrounds,
    });
  } catch (error) {
    next(error);
  }
};

// The assistants (ChatGPT, Claude and voice) must hear that a check failed, not "no alerts".
exports.getParkAlerts = (req, res, next) => makeTabHandler(
  parkCode => (req.isTrustedMcp ? getNpsService().getParkAlerts(parkCode, { strict: true }) : getNpsService().getParkAlerts(parkCode)),
  'alerts',
)(req, res, next);
exports.getParkActivities = makeTabHandler((...args) => getNpsService().getParkActivities(...args), 'activities');
exports.getParkCampgrounds = makeTabHandler((...args) => getNpsService().getParkCampgrounds(...args), 'campgrounds');
exports.getParkVisitorCenters = makeTabHandler((...args) => getNpsService().getParkVisitorCenters(...args), 'visitorCenters');
exports.getParkPlaces = makeTabHandler((...args) => getNpsService().getParkPlaces(...args), 'places');
exports.getParkTours = makeTabHandler((...args) => getNpsService().getParkTours(...args), 'tours');
exports.getParkWebcams = makeTabHandler((...args) => getNpsService().getParkWebcams(...args), 'webcams');
exports.getParkVideos = makeTabHandler((...args) => getNpsService().getParkVideos(...args), 'videos');
exports.getParkGalleryPhotos = makeTabHandler((...args) => getNpsService().getParkGalleryPhotos(...args), 'galleryPhotos');
exports.getParkParkingLots = makeTabHandler((...args) => getNpsService().getParkParkingLots(...args), 'parkingLots');
exports.getParkFacilities = makeTabHandler((...args) => getNpsService().getParkAmenities(...args), 'facilities');

// Short-lived cache for expensive GTFS parse + NPS transit merge
const transitResponseCache = new NodeCache({
  stdTTL: 15 * 60,
  maxKeys: 80,
  checkperiod: 120,
});

// @desc    Get park transit systems (NPS GTFS catalog)
// @route   GET /api/parks/:parkCode/transit
// @access  Public
exports.getParkTransit = async (req, res, next) => {
  try {
    const parkCode = String(req.params.parkCode || '').toLowerCase();
    if (!parkCode) {
      return res.status(400).json({ success: false, error: 'parkCode is required' });
    }

    const cached = transitResponseCache.get(parkCode);
    if (cached) {
      return res.status(200).json(cached);
    }

    const { catalog, feeds } = await gtfsCatalogService.getFeedsForPark(parkCode);

    const parsedFeeds = await Promise.all(
      feeds.map(async (f) => {
        if (!f.gtfsUrl) return { gtfsUrl: null, parsed: null, parsedError: 'Missing gtfsUrl' };
        try {
          const parsed = await gtfsFeedService.getParsedFeed(f.gtfsUrl);
          return { gtfsUrl: f.gtfsUrl, parsed, parsedError: null };
        } catch (e) {
          return { gtfsUrl: f.gtfsUrl, parsed: null, parsedError: e?.message || 'Failed to parse GTFS feed' };
        }
      })
    );
    const parsedByUrl = new Map(parsedFeeds.map((p) => [p.gtfsUrl, p]));

    const feedPayloads = await Promise.all(
      feeds.map(async (f) => {
        const parsed = parsedByUrl.get(f.gtfsUrl)?.parsed || null;
        let operating = parsed
          ? computeTransitOperating({
            serviceToday: parsed.serviceToday,
            agencyTimeZone: parsed.agencyTimeZone,
            routes: parsed.summary?.routes || [],
            season: parsed.season,
            validThrough: f.validThrough,
            notes: f.notes,
          })
          : null;

        if (operating && npsTransitPageService.shouldPreferNpsOverGtfs(operating)) {
          const npsOperating = await npsTransitPageService.getTransitSummary({
            parkCode,
            systemUrl: f.systemUrl,
            preferNps: true,
            agencyTimeZone: parsed?.agencyTimeZone || null,
          });
          if (npsOperating) {
            const inactiveSeason = ['season_not_started', 'season_ended', 'schedule_unavailable'].includes(
              npsOperating.serviceStatus
            );
            operating = {
              ...operating,
              ...npsOperating,
              timeZone: operating.timeZone || npsOperating.timeZone,
              gtfsDataThroughLabel: operating.gtfsDataThroughLabel,
              catalogValidThrough: operating.catalogValidThrough,
              catalogExpired: operating.catalogExpired,
            };
            if (inactiveSeason) {
              operating.operatingDaysLabel = null;
              operating.frequencyLabel = null;
              operating.scheduleDateLabel = null;
              operating.scheduleDateYmd = null;
              operating.todayWindow = null;
              operating.seasonStartLabel = null;
              operating.seasonEndLabel = null;
            } else {
              operating.scheduleDateYmd = operating.scheduleDateYmd || npsOperating.scheduleDateYmd;
              operating.scheduleDateLabel = operating.scheduleDateLabel || npsOperating.scheduleDateLabel;
              operating.frequencyLabel = npsOperating.frequencyLabel || operating.frequencyLabel;
            }
            operating = npsTransitPageService.pruneRedundantOperatingFields(operating);
          }
        } else if (operating) {
          operating = npsTransitPageService.pruneRedundantOperatingFields(operating);
        }

        return {
          systemName: f.systemName,
          systemUrl: f.systemUrl,
          gtfsUrl: f.gtfsUrl,
          validThrough: f.validThrough,
          lastModified: f.lastModified,
          notes: f.notes,
          parsed: parsed ? { ...parsed, operating } : null,
          parsedError: parsedByUrl.get(f.gtfsUrl)?.parsedError || null,
        };
      })
    );

    const response = {
      parkCode,
      hasGtfs: feeds.length > 0,
      publicTransportationUrl: `https://www.nps.gov/${parkCode}/planyourvisit/publictransportation.htm`,
      feeds: feedPayloads,
      source: {
        npsDatasetJsonUrl: catalog.sourceUrl,
        fetchedAt: catalog.fetchedAt,
        cached: catalog.cached,
      },
    };

    const payload = { success: true, data: response };
    transitResponseCache.set(parkCode, payload);
    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// In-memory cache for brochure URLs (30 days, max 200 parks)
const brochureCache = new Map();
const BROCHURE_CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days
const BROCHURE_CACHE_MAX = 200;

// Periodically evict expired brochure cache entries (every 6 hours)
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of brochureCache) {
    if (now - val.timestamp >= BROCHURE_CACHE_TTL) {
      brochureCache.delete(key);
    }
  }
  // If still over limit, evict oldest entries
  if (brochureCache.size > BROCHURE_CACHE_MAX) {
    const sorted = [...brochureCache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp);
    const excess = brochureCache.size - BROCHURE_CACHE_MAX;
    for (let i = 0; i < excess; i++) {
      brochureCache.delete(sorted[i][0]);
    }
  }
}, 6 * 60 * 60 * 1000);

/** Count from brochure cache only — avoids NPS scrape on explore-index (tab loads full data lazily). */
exports.getBrochureCountForIndex = (parkCode) => {
  const code = String(parkCode || '').toLowerCase();
  const cached = brochureCache.get(code);
  if (cached && Date.now() - cached.timestamp < BROCHURE_CACHE_TTL) {
    return Array.isArray(cached.data) ? cached.data.length : 0;
  }
  return 0;
};

// @desc    Get park brochure/PDF links by scraping NPS brochure pages
// @route   GET /api/parks/:parkCode/brochures
// @access  Public
exports.getParkBrochures = async (req, res, next) => {
  try {
    const parkCode = req.params.parkCode.toLowerCase();

    // Check cache
    const cached = brochureCache.get(parkCode);
    if (cached && Date.now() - cached.timestamp < BROCHURE_CACHE_TTL) {
      return res.status(200).json({ success: true, data: cached.data, cached: true });
    }

    const { load } = require('../utils/htmlQuery');

    // Try multiple known URL patterns for brochure pages
    const pagePaths = [
      `/${parkCode}/planyourvisit/brochures.htm`,
      `/${parkCode}/planyourvisit/park-brochure.htm`,
      `/${parkCode}/planyourvisit/publications.htm`,
      `/${parkCode}/planyourvisit/maps.htm`
    ];

    // Keywords that indicate non-brochure PDFs we should skip
    const skipPatterns = /(press-release|news-release|compliance|foia|procurement|contract|solicitation|rfp|rfq|audit|financial|budget|meeting-minutes|agenda|resume|application-form|w-9|w9|1099|tax-form|reimbursement)/i;

    const brochures = [];
    const seenUrls = new Set();

    for (const pagePath of pagePaths) {
      try {
        const url = `https://www.nps.gov${pagePath}`;
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; TrailVerse/1.0; +https://www.nationalparksexplorerusa.com)',
            'Accept': 'text/html'
          },
          signal: AbortSignal.timeout(8000)
        });

        if (!response.ok) continue;

        const html = await response.text();
        const $ = load(html);

        // Find all PDF links on the page
        $('a[href*=".pdf"]').each((_, el) => {
          let href = $(el).attr('href');
          if (!href) return;

          // Make absolute URL — use URL resolver for relative paths
          try {
            const baseUrl = `https://www.nps.gov${pagePath}`;
            href = new URL(href, baseUrl).href;
          } catch {
            return;
          }

          // Only include PDFs hosted on nps.gov or home.nps.gov
          if (!/^https?:\/\/(www\.|home\.)?nps\.gov\//i.test(href)) return;

          // Normalize home.nps.gov to www.nps.gov
          href = href.replace(/^https?:\/\/home\.nps\.gov/i, 'https://www.nps.gov');

          // Must be a PDF
          if (!/\.pdf(\?|#|$)/i.test(href)) return;

          // Skip irrelevant documents
          if (skipPatterns.test(href)) return;

          // Skip duplicates
          if (seenUrls.has(href)) return;
          seenUrls.add(href);

          // Get link text as title, clean it up
          let title = $(el).text().trim().replace(/\s+/g, ' ');
          // Remove common noise like "(PDF)" or "[PDF]" suffixes
          title = title.replace(/\s*[\(\[]pdf[\)\]]\s*$/i, '').trim();

          if (!title || title.length < 3 || /^(download|click here|view|more|link|pdf|here)$/i.test(title)) {
            // Try aria-label, title attr, or img alt
            title = $(el).attr('aria-label') || $(el).attr('title') || $(el).find('img').attr('alt') || '';
            title = title.trim();
          }
          if (!title || title.length < 3) {
            // Extract title from filename
            const filename = href.split('/').pop().split('?')[0].replace(/\.pdf$/i, '').replace(/[-_]/g, ' ');
            title = filename.replace(/\b\w/g, c => c.toUpperCase()).trim();
          }

          brochures.push({
            title: title.substring(0, 200),
            url: href,
            source: pagePath
          });
        });
      } catch {
        // Page doesn't exist or timed out, try next pattern
        continue;
      }
    }

    // Always add a fallback link to the NPS Plan Your Visit page
    const result = {
      brochures,
      planYourVisitUrl: `https://www.nps.gov/${parkCode}/planyourvisit/index.htm`,
      scrapedAt: new Date().toISOString()
    };

    // Cache the result
    brochureCache.set(parkCode, { data: result, timestamp: Date.now() });

    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// @desc    Lightweight explore-tab availability (counts only — for tab bar visibility)
// @route   GET /api/parks/:parkCode/explore-index
// @access  Public
exports.getParkExploreIndex = async (req, res, next) => {
  try {
    const { parkCode } = req.params;
    const { buildExploreIndex } = require('../services/parkExploreIndexService');
    const data = await buildExploreIndex(parkCode);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// @desc    Get park planning snapshot + FAQ (live NPS, crowd, permits)
// @route   GET /api/parks/:parkCode/planning
// @access  Public
exports.getParkPlanning = async (req, res, next) => {
  try {
    const { parkCode } = req.params;
    const park = await getNpsService().getParkByCode(parkCode);

    if (!park) {
      return res.status(404).json({ success: false, error: 'Park not found' });
    }

    const { buildParkPlanningContent } = require('../services/parkPlanningService');
    const data = await buildParkPlanningContent(park);

    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// @desc    Get park permits/reservations from Recreation.gov RIDB API
// @route   GET /api/parks/:parkCode/permits
// @access  Public
exports.getParkPermits = async (req, res, next) => {
  try {
    const ridbService = require('../services/ridbService');
    const { parkCode } = req.params;
    const data = await ridbService.getPermitsForPark(parkCode);
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
};

// @desc    Related parks in the same state(s) for park detail "You Might Also Like"
// @route   GET /api/parks/:parkCode/related?limit=4
// @access  Public
exports.getRelatedParks = async (req, res, next) => {
  try {
    const { parkCode } = req.params;
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 12)
      : 4;

    const park = await getNpsService().getParkByCode(parkCode);
    if (!park) {
      return res.status(404).json({
        success: false,
        error: 'Park not found',
      });
    }

    if (!park.states) {
      return res.status(200).json({
        success: true,
        count: 0,
        data: [],
      });
    }

    const allParks = await getNpsService().getAllParks();
    const related = getRelatedParks(park, allParks, limit);

    res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.status(200).json({
      success: true,
      count: related.length,
      data: related,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Search parks
// @route   GET /api/parks/search
// @access  Public
exports.searchParks = async (req, res, next) => {
  try {
    const { q, state, activity, limit, pinned, fields: fieldsParam } = req.query;
    let { parks, count, searchId } = await executeParkSearch({
      q,
      state,
      activity,
      limit,
      pinned,
      req,
    });

    if (fieldsParam) {
      const allowed = String(fieldsParam).split(',').map((f) => f.trim()).filter(Boolean);
      parks = parks.map((park) => {
        const proj = {};
        for (const key of allowed) {
          if (park[key] !== undefined) proj[key] = park[key];
        }
        return proj;
      });
    }

    res.status(200).json({
      success: true,
      count,
      ...(searchId ? { searchId } : {}),
      data: parks,
    });
  } catch (error) {
    next(error);
  }
};
