'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/common/Button';
import { MessageCircle } from '@components/icons';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import tripService from '@/services/tripService';
import { ensureGuestSessionIdentity } from '@/lib/guestSessionIdentity';
import { logSharedTripContinued } from '@/utils/analytics';

/**
 * "Continue this trip" on a shared Trailie link.
 *
 * Signed in: the server makes a private copy of what the shared page shows and
 * the viewer lands in that chat. Guest: the same copy becomes a new chat on this
 * device's guest session (normal guest limits apply) and the chat offers
 * "Sign in to keep this trip". The owner's trip is never changed.
 */
export default function ContinueSharedTripButton({ shareId }) {
  const router = useRouter();
  const { isAuthenticated, loading } = useAuth();
  const { showToast } = useToast();
  const [pending, setPending] = useState(false);

  const handleContinue = async () => {
    if (pending || loading) return;
    setPending(true);
    try {
      if (isAuthenticated) {
        const { tripId, ownTrip } = await tripService.copySharedTrip(shareId);
        logSharedTripContinued({ viewer: 'signed_in', ownTrip });
        router.push(`/plan-ai/${encodeURIComponent(tripId)}?chat=true`);
        return;
      }
      const { anonymousId } = ensureGuestSessionIdentity();
      const { conversationId } = await tripService.continueSharedTripAsGuest(shareId, anonymousId);
      logSharedTripContinued({ viewer: 'guest' });
      sessionStorage.setItem('trailieActiveConversation', conversationId);
      router.push(`/plan-ai?entry=continue&conversation=${encodeURIComponent(conversationId)}`);
    } catch (error) {
      const status = error?.response?.status;
      const message = status === 429
        ? 'Sign in to keep more shared trips.'
        : status === 422
          ? 'This shared trip has nothing to continue yet.'
          : 'Couldn’t open this trip in Trailie. Please try again.';
      showToast(message, 'error');
      setPending(false);
    }
  };

  return (
    <Button
      variant="secondary"
      size="md"
      icon={MessageCircle}
      onClick={handleContinue}
      loading={pending}
      disabled={pending || loading}
      className="w-full sm:w-auto"
      style={{
        backgroundColor: 'transparent',
        color: 'var(--text-primary)',
        border: '1px solid var(--border)',
      }}
      data-testid="continue-shared-trip"
    >
      Continue this trip
    </Button>
  );
}
