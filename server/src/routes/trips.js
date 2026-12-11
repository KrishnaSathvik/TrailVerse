const express = require('express');
const router = express.Router();
const {
  getUserTrips,
  getTrip,
  createTrip,
  updateTrip,
  deleteTrip,
  addMessage,
  updateMessageFeedback,
  updateTripMetadata
} = require('../controllers/tripController');
const { applyManualTripMutation } = require('../controllers/manualTripMutationController');
const { protect } = require('../middleware/auth');
const { createProseRecoveryRouter } = require('./proseRecovery');
const TripPlan = require('../models/TripPlan');
const AnonymousSession = require('../models/AnonymousSession');
const { buildSharedTripPayload, normalizeShareScope } = require('../utils/sharedTripPayload');
const {
  MAX_SHARED_COPIES_PER_GUEST_SESSION,
  buildSharedTripCopyForUser,
  buildSharedTripGuestSeed,
  countSharedCopies,
} = require('../utils/sharedTripContinuation');
const { isValidGuestSessionId, resolveAnonymousRequestIdentity } = require('../utils/anonymousIdGenerator');

/**
 * Stage 14.7F7 §1 — NO-STORE for the public share route.
 *
 * A share link is fetched at revision 1 (itinerary only, `notesStatus:
 * not_available`) and again after revision 2 lands. The application previously
 * set no `Cache-Control` at all, so an intermediary that caches a 200
 * heuristically could keep serving the note-less revision-1 body indefinitely.
 * The ETag does change per revision, which protects a REVALIDATING cache — but
 * not a heuristic one.
 *
 * Applied as middleware BEFORE the handler so the header is present on the
 * success path and on bounded errors (404 / thrown) alike. Deliberately narrow:
 * ETags are not disabled globally, and no other route's caching changes.
 */
router.use('/shared/:shareId', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// View shared trip (public, no auth) — must be before router.use(protect)
router.get('/shared/:shareId', async (req, res) => {
  const trip = await TripPlan.findOne({ shareId: req.params.shareId });
  if (!trip) {
    return res.status(404).json({ success: false, error: 'Shared trip not found' });
  }

  // Shares are anonymous: the owner's account is never read here, so no name,
  // avatar or email can reach the payload. The payload honors the
  // owner-selected scope; private formData is only included for
  // full-conversation shares (see buildSharedTripPayload).
  res.json({
    success: true,
    data: buildSharedTripPayload(trip, { scope: trip.shareScope }),
  });
});

// "Continue this trip" — signed-in viewer. Creates a NEW private TripPlan for
// the viewer from exactly what the public share shows. The owner's trip is
// only read; nothing the viewer does later reaches the shared link.
router.post('/shared/:shareId/copy', protect, async (req, res) => {
  try {
    const trip = await TripPlan.findOne({ shareId: req.params.shareId });
    if (!trip) {
      return res.status(404).json({ success: false, error: 'Shared trip not found' });
    }

    const viewerId = String(req.user._id || req.user.id);
    // The owner already has this chat — open it instead of duplicating it.
    if (trip.userId && String(trip.userId) === viewerId) {
      return res.json({ success: true, data: { tripId: String(trip._id), ownTrip: true } });
    }

    const doc = buildSharedTripCopyForUser(trip, { userId: viewerId });
    if (!doc) {
      return res.status(422).json({ success: false, error: 'This shared trip has nothing to continue yet' });
    }
    const copy = await TripPlan.create(doc);
    res.status(201).json({ success: true, data: { tripId: String(copy._id), ownTrip: false } });
  } catch (error) {
    console.error('Error copying shared trip:', error.message);
    res.status(500).json({ success: false, error: 'Failed to continue this trip' });
  }
});

// "Continue this trip" — guest viewer. Seeds a NEW named conversation in the
// guest's own session with the same public copy. Guest quota is the turn
// ledger, so seeding neither spends nor resets free messages.
router.post('/shared/:shareId/continue-as-guest', async (req, res) => {
  try {
    const { anonymousId } = req.body || {};
    if (!isValidGuestSessionId(anonymousId)) {
      return res.status(400).json({ success: false, error: 'A valid guest session ID is required' });
    }
    const trip = await TripPlan.findOne({ shareId: req.params.shareId });
    if (!trip) {
      return res.status(404).json({ success: false, error: 'Shared trip not found' });
    }

    const conversationId = require('crypto').randomUUID();
    const messages = buildSharedTripGuestSeed(trip, { conversationId });
    if (!messages.length) {
      return res.status(422).json({ success: false, error: 'This shared trip has nothing to continue yet' });
    }

    const identity = resolveAnonymousRequestIdentity(req, anonymousId);
    const session = await AnonymousSession.findOrCreateSession(anonymousId, {
      ipAddress: identity.ipAddress || 'unknown',
      userAgent: identity.userAgent || 'unknown',
      browserFingerprint: identity.browserFingerprint,
    });
    if (countSharedCopies(session) >= MAX_SHARED_COPIES_PER_GUEST_SESSION) {
      return res.status(429).json({
        success: false,
        error: 'Sign in to keep more shared trips',
      });
    }

    await AnonymousSession.updateOne(
      { _id: session._id },
      { $push: { messages: { $each: messages } }, $set: { lastActivity: new Date() } }
    );
    res.status(201).json({ success: true, data: { conversationId } });
  } catch (error) {
    console.error('Error continuing shared trip as guest:', error.message);
    res.status(500).json({ success: false, error: 'Failed to continue this trip' });
  }
});

// All routes below are protected
router.use(protect);

router.get('/user/:userId', getUserTrips);
router.get('/:tripId', getTrip);
router.post('/', createTrip);
router.put('/:tripId', updateTrip);
router.post('/:tripId/manual-mutations', applyManualTripMutation);
router.delete('/:tripId', deleteTrip);
router.post('/:tripId/messages', addMessage);
router.patch('/:tripId/messages/:messageId/feedback', updateMessageFeedback);
router.patch('/:tripId/metadata', updateTripMetadata);

// Generate share link
// Stage 14.4 — explicit prose recovery. Mounted HERE so it inherits the same
// `protect` guard and lives beside the ownership checks it depends on. The
// handler still writes no trip content: it reads the owned trip, fences spend
// with its own lease, and streams the successor for the CLIENT to persist.
// Flag-gated (TRAILIE_PROSE_RECOVERY), default off ⇒ 404.
router.use('/', createProseRecoveryRouter());

router.post('/:tripId/share', async (req, res) => {
  const trip = await TripPlan.findById(req.params.tripId);
  if (!trip || trip.userId.toString() !== req.user.id) {
    return res.status(404).json({ success: false, error: 'Trip not found' });
  }

  // Generate a unique share ID if not already set
  if (!trip.shareId) {
    trip.shareId = require('crypto').randomUUID().slice(0, 12);
  }

  // The owner may choose how much to expose; without a choice a share shows
  // the full conversation (normalizeShareScope's default).
  if (req.body?.scope !== undefined) {
    trip.shareScope = normalizeShareScope(req.body.scope);
  } else if (!trip.shareScope) {
    trip.shareScope = normalizeShareScope(undefined);
  }
  await trip.save();

  res.json({ success: true, shareId: trip.shareId, shareScope: trip.shareScope });
});

module.exports = router;
