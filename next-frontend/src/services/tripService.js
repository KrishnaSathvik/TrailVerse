import api from './api';

const tripService = {
  // Get user's trips (never cache — list must reflect new chats immediately)
  getUserTrips: async (userId) => {
    const response = await api.get(`/trips/user/${userId}`, { skipCache: true });
    return response.data;
  },

  // Get single trip
  getTrip: async (tripId, options = {}) => {
    const response = await api.get(`/trips/${tripId}`, options);
    return response.data;
  },

  // "Continue this trip" from a shared link — a new private copy for the
  // signed-in viewer. Resolves to { tripId, ownTrip }.
  copySharedTrip: async (shareId) => {
    const response = await api.post(`/trips/shared/${encodeURIComponent(shareId)}/copy`, {});
    return response.data?.data || response.data;
  },

  // "Continue this trip" for a guest — seeds a new conversation in the
  // guest's own session. Resolves to { conversationId }.
  continueSharedTripAsGuest: async (shareId, anonymousId) => {
    const response = await api.post(`/trips/shared/${encodeURIComponent(shareId)}/continue-as-guest`, { anonymousId });
    return response.data?.data || response.data;
  },

  // Create trip
  createTrip: async (tripData) => {
    const response = await api.post('/trips', tripData);
    return response.data;
  },

  // Update trip (conversation+plan response saves). Plan-only editor writes
  // must use applyManualMutation instead.
  updateTrip: async (tripId, tripData) => {
    const response = await api.put(`/trips/${tripId}`, tripData);
    return response.data;
  },

  // Typed owner structural edits (remove/move stop, add/remove day).
  applyManualMutation: async (tripId, body) => {
    const response = await api.post(`/trips/${tripId}/manual-mutations`, body);
    return response.data;
  },

  // Add message to trip
  addMessage: async (tripId, messageData) => {
    const response = await api.post(`/trips/${tripId}/messages`, messageData);
    return response.data;
  },

  // Stage 8.1 — narrow feedback command. Updates ONLY userFeedback on one
  // message; never rewrites conversation content or the plan.
  updateMessageFeedback: async (tripId, messageId, feedback) => {
    const response = await api.patch(`/trips/${tripId}/messages/${messageId}/feedback`, { feedback });
    return response.data;
  },

  // Delete trip
  deleteTrip: async (tripId) => {
    const response = await api.delete(`/trips/${tripId}`);
    return response.data;
  },

  // Stage 8.3 — narrow trip-management metadata command (title/status/shareScope).
  // Kept separate from response saves so a stale auto-save can never change these.
  updateTripMetadata: async (tripId, metadata) => {
    const response = await api.patch(`/trips/${tripId}/metadata`, metadata);
    return response.data;
  },

  // Archive trip (via the narrow metadata command)
  archiveTrip: async (tripId) => {
    const response = await api.patch(`/trips/${tripId}/metadata`, { status: 'archived' });
    return response.data;
  },

  // Restore/Unarchive trip (via the narrow metadata command)
  unarchiveTrip: async (tripId) => {
    const response = await api.patch(`/trips/${tripId}/metadata`, { status: 'active' });
    return response.data;
  },

  // Generate or fetch public share link
  // Shared chats show the whole conversation (questions + Trailie's answers).
  shareTrip: async (tripId, { scope = 'full_conversation' } = {}) => {
    const response = await api.post(`/trips/${tripId}/share`, { scope });
    return response.data;
  },
};

export default tripService;
