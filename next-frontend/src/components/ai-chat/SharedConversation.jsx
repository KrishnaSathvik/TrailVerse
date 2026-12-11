'use client';

import { useMemo } from 'react';
import MessageBubble from './MessageBubble';
import TrailieResponse from '@/components/trailie-response/TrailieResponse';
import { SHARED_TRAVELER_AVATAR } from '@/utils/sharedTripConversation';
import { filterParkChatImages } from '@/utils/parkChatImages';
import {
  attachCanonicalPlanToConversation,
  toRestoredTrailieResponseModel,
} from '@/lib/trailieResponseModel';

// Shared plans are anonymous: traveler messages get a plain traveler avatar,
// never the owner's.
export default function SharedConversation({ conversation, canonicalPlan = null }) {
  const restoredConversation = useMemo(
    () => attachCanonicalPlanToConversation(conversation || [], canonicalPlan),
    [conversation, canonicalPlan],
  );

  if (restoredConversation.length === 0) return null;
  const openFollowupInTrailie = (prompt) => {
    window.location.assign(`/plan-ai?entry=new-trip&ask=${encodeURIComponent(prompt)}`);
  };

  return (
    <div className="space-y-1 sm:space-y-2">
      {restoredConversation.map((msg, i) => (
        msg.role === 'assistant' ? (
          <TrailieResponse
            key={msg.id || msg._id || i}
            response={toRestoredTrailieResponseModel({
              message: {
                ...msg,
                parkImages: filterParkChatImages(msg.parkImages || []),
              },
              // Shared messages arrive without their presentation metadata; the
              // reply that owns the trip's plan renders as the itinerary.
              presentationKind: msg.hasItinerary && !msg.presentation ? 'itinerary' : null,
            })}
            hideActions
            onFollowup={openFollowupInTrailie}
          />
        ) : (
          <MessageBubble
            key={msg.id || msg._id || i}
            message={msg.content}
            isUser
            timestamp={msg.timestamp}
            hideActions
            hideAvatar={false}
            inlineAvatarLayout
            compact
            userAvatar={SHARED_TRAVELER_AVATAR}
          />
        )
      ))}
    </div>
  );
}
