const express = require('express');
const router = express.Router();
const { cacheMiddleware } = require('../middleware/cache');
const {
  getAllParks,
  getParkByCode,
  getParkDetails,
  searchParks,
  getParkAlerts,
  getParkActivities,
  getMapPlaces,
  getMapCampgrounds,
  getParkCampgrounds,
  getParkVisitorCenters,
  getParkPlaces,
  getParkTours,
  getParkWebcams,
  getParkVideos,
  getParkGalleryPhotos,
  getParkParkingLots,
  getParkBrochures,
  getParkPermits,
  getParkPlanning,
  getParkExploreIndex,
  getParkFacilities,
  getParkTransit,
  getRelatedParks,
} = require('../controllers/parkController');
const { getParkBookingLinks, getParkLiveConditions, getParkThingsToDo } = require('../controllers/parkTravelController');

// Parks list changes slowly — cache full-catalog responses 24h in memory per query string.
router.get('/', cacheMiddleware(86400), getAllParks);
router.get('/search', searchParks);
router.get('/map/places', getMapPlaces);
router.get('/map/campgrounds', getMapCampgrounds);
router.get('/:parkCode/details', cacheMiddleware(300, { cacheControl: 'public, max-age=60, s-maxage=300' }), getParkDetails);
router.get('/:parkCode/alerts', getParkAlerts);
router.get('/:parkCode/activities', getParkActivities);
router.get('/:parkCode/campgrounds', getParkCampgrounds);
router.get('/:parkCode/visitorcenters', getParkVisitorCenters);
router.get('/:parkCode/places', getParkPlaces);
router.get('/:parkCode/tours', getParkTours);
router.get('/:parkCode/webcams', getParkWebcams);
router.get('/:parkCode/videos', getParkVideos);
router.get('/:parkCode/gallery', getParkGalleryPhotos);
router.get('/:parkCode/parkinglots', getParkParkingLots);
router.get('/:parkCode/transit', getParkTransit);
router.get('/:parkCode/brochures', getParkBrochures);
router.get('/:parkCode/permits', getParkPermits);
router.get('/:parkCode/planning', getParkPlanning);
router.get('/:parkCode/related', getRelatedParks);
router.get('/:parkCode/booking-links', getParkBookingLinks);
router.get('/:parkCode/live-conditions', getParkLiveConditions);
router.get('/:parkCode/things-to-do', getParkThingsToDo);
router.get('/:parkCode/explore-index', getParkExploreIndex);
router.get('/:parkCode/facilities', getParkFacilities);
router.get('/:parkCode', getParkByCode);

module.exports = router;
