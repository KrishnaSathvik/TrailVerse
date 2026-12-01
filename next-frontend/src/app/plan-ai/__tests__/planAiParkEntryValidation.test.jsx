import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import React, { useEffect } from 'react';

/**
 * Phase 2 — park entry is trusted only after the `park` code matches the
 * canonical park list. The URL `name` is never used as park identity: a valid
 * code shows the canonical name; an unknown code falls back to the general
 * /plan-ai entry (no park header, no park context sent to Trailie).
 * Same PlanAIContent harness as planAiChatMountStability.test.jsx.
 */

const mountLog = { count: 0, unmounts: 0, lastProps: null };

vi.mock('@components/plan-ai/TripPlannerChat', () => ({
  default: function TripPlannerChatStub(props) {
    mountLog.lastProps = props;
    useEffect(() => {
      mountLog.count += 1;
      return () => {
        mountLog.unmounts += 1;
      };
    }, []);
    return <div data-testid="chat-stub" />;
  },
}));

vi.mock('@components/plan-ai/PlanAIShell', () => ({
  default: ({ children }) => <div data-testid="shell">{children}</div>,
}));
vi.mock('@components/plan-ai/QuickFillModal', () => ({ default: () => null }));
vi.mock('@components/plan-ai/MyRecommendationsButton', () => ({ default: () => null }));
vi.mock('@components/icons', () => {
  const IconStub = () => null;
  return {
  NotePencil: IconStub,
  Mountain: IconStub,
  Camera: IconStub,
  Trees: IconStub,
  Tent: IconStub,
  Car: IconStub,
  Route: IconStub,
  Star: IconStub,
  Landmark: IconStub,
  };
});
vi.mock('@/hooks/useTrailieCompletionSound', () => {
  const sound = { playCompletion: () => {}, prime: () => {} };
  return { useAutoTrailieCompletionSound: () => sound };
});
vi.mock('next/navigation', () => {
  const router = { push: () => {}, replace: () => {}, prefetch: () => {} };
  return {
    useRouter: () => router,
    usePathname: () => '/plan-ai',
    useSearchParams: () => globalThis.__planAiTestSearchParams,
  };
});
vi.mock('@hooks/useParks', () => ({
  useAllParksLite: () => globalThis.__planAiTestParks,
}));
vi.mock('@hooks/useTrips', () => {
  const trips = { data: [], refetch: () => {} };
  return { useTrips: () => trips };
});
vi.mock('@/context/AuthContext', () => {
  const auth = { user: null, isAuthenticated: false, loading: false };
  return { useAuth: () => auth };
});
vi.mock('@/context/ToastContext', () => {
  const toast = { showToast: () => {} };
  return { useToast: () => toast };
});
vi.mock('@/services/tripService', () => ({
  default: { getTrip: vi.fn(), getUserTrips: vi.fn().mockResolvedValue({ data: [] }) },
}));
vi.mock('@/services/api', () => ({
  default: { get: vi.fn().mockResolvedValue({ data: {} }), post: vi.fn().mockResolvedValue({ data: {} }) },
}));
vi.mock('@/lib/intentLandingApi', () => ({
  fetchIntentLandingParksClient: vi.fn().mockResolvedValue([]),
}));

import PlanAIContent from '../PlanAIContent';

const LITE = [
  { parkCode: 'yell', fullName: 'Yellowstone National Park', designation: 'National Park', latitude: '44.6', longitude: '-110.5' },
  { parkCode: 'olym', fullName: 'Olympic National Park', designation: 'National Park', latitude: '47.8', longitude: '-123.6' },
];

function renderWith(query, parks = { data: { data: LITE }, isLoading: false }) {
  globalThis.__planAiTestSearchParams = new URLSearchParams(query);
  globalThis.__planAiTestParks = parks;
  render(<PlanAIContent tripId={null} />);
  return mountLog.lastProps;
}

describe('park entry validation (Phase 2)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mountLog.count = 0;
    mountLog.lastProps = null;
  });

  it('a valid code passes the canonical park and name, ignoring the URL name', () => {
    const props = renderWith('park=yell&name=Totally+Not+Yellowstone&entry=continue');
    expect(props.entryPark).toMatchObject({ parkCode: 'yell', fullName: 'Yellowstone National Park' });
    expect(props.parkName).toBe('Yellowstone National Park');
    expect(props.entryMode).toBe('park');
    expect(props.formData.parkCode).toBe('yell');
    expect(props.entryContext.requestedDestinations[0]).toMatchObject({ parkCode: 'yell', name: 'Yellowstone National Park' });
    expect(JSON.stringify(props.entryContext)).not.toContain('Totally Not');
  });

  it('an unknown code is treated as a general entry: no park header, no park context', () => {
    const props = renderWith('park=zzzz&name=Fake+Park');
    expect(props.entryPark).toBeNull();
    expect(props.parkName).toBe('');
    expect(props.entryMode).toBe('general');
    expect(props.entryContext.requestedDestinations).toEqual([]);
    expect(JSON.stringify(props.entryContext)).not.toContain('Fake Park');
  });

  it('a direct visit has no park', () => {
    const props = renderWith('');
    expect(props.entryPark).toBeNull();
    expect(props.entryMode).toBe('general');
  });

  it('a Reddit-style plain link carries no park even with a referrer', () => {
    Object.defineProperty(document, 'referrer', { value: 'https://www.reddit.com/r/OlympicNationalPark/', configurable: true });
    const props = renderWith('');
    expect(props.entryPark).toBeNull();
    expect(props.entryContext.requestedDestinations).toEqual([]);
  });

  it('while the park list is loading, the URL name never becomes context; the canonical name arrives after', () => {
    globalThis.__planAiTestSearchParams = new URLSearchParams('park=yell&name=Spoofed+Name');
    globalThis.__planAiTestParks = { data: undefined, isLoading: true };
    const { rerender } = render(<PlanAIContent tripId={null} />);
    let props = mountLog.lastProps;
    expect(props.entryParkPending).toBe(true);
    expect(props.entryPark).toBeNull();
    expect(props.parkName).toBe('');
    expect(props.entryMode).toBe('general');
    expect(JSON.stringify(props.entryContext)).not.toContain('Spoofed');

    globalThis.__planAiTestParks = { data: { data: LITE }, isLoading: false };
    rerender(<PlanAIContent tripId={null} />);
    props = mountLog.lastProps;
    expect(props.entryParkPending).toBe(false);
    expect(props.parkName).toBe('Yellowstone National Park');
    expect(props.entryMode).toBe('park');
    expect(props.entryPark.parkCode).toBe('yell');
    // The verified entry reaches the same mounted chat (no remount).
    expect(mountLog.count).toBe(1);
  });

  it('if the park list never loads, the link stays a general entry', () => {
    const props = renderWith('park=yell&name=Yellowstone+National+Park', { data: undefined, isLoading: false, error: new Error('down') });
    expect(props.entryPark).toBeNull();
    expect(props.parkName).toBe('');
    expect(props.entryMode).toBe('general');
  });
});
