import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SharedTripPageClient from '../SharedTripPageClient';
import { SHARED_TRAVELER_AVATAR } from '@/utils/sharedTripConversation';

vi.mock('@/components/common/Header', () => ({ default: () => null }));
vi.mock('@/components/common/Footer', () => ({ default: () => null }));
vi.mock('@/components/common/ReturnNavLink', () => ({ default: () => null }));
vi.mock('@/components/common/ShareButtons', () => ({ default: () => null }));
vi.mock('@/components/ai-chat/SharedConversation', () => ({ default: () => <div data-testid="conversation" /> }));
vi.mock('@/components/plan-ai/TrailiePlanCtaCard', () => ({
  default: ({ buttonLabel, extraAction }) => (
    <div data-testid="plan-cta">
      <span>{buttonLabel}</span>
      {extraAction}
    </div>
  ),
}));
vi.mock('@/components/shared-trip/ContinueSharedTripButton', () => ({
  default: ({ shareId }) => <button type="button" data-testid="continue-shared-trip">Continue this trip {shareId}</button>,
}));
vi.mock('@/components/shared-trip/SharedTripDayCard', () => ({
  default: ({ day }) => <div data-testid="day-card">{day.title}</div>,
}));

afterEach(cleanup);

const baseTrip = {
  title: 'New Trip Plan',
  createdAt: '2026-11-18T12:00:00.000Z',
  // Old payloads may still carry an owner; the page must ignore it.
  sharedBy: { firstName: 'Sam', name: 'Sam Owner', avatar: 'https://example.com/sam.png' },
  conversation: [],
};

describe('SharedTripPageClient', () => {
  it('renders the day-by-day itinerary when the plan has days', () => {
    render(
      <SharedTripPageClient
        shareId="abc"
        trip={{ ...baseTrip, plan: { days: [{ id: 'd1', title: 'Arrive', stops: [] }] } }}
      />
    );
    expect(screen.getByText('Day-by-day itinerary')).toBeInTheDocument();
    expect(screen.getByTestId('day-card')).toHaveTextContent('Arrive');
    expect(screen.queryByTestId('shared-trip-empty')).not.toBeInTheDocument();
  });

  it('shows an explicit empty state instead of a blank page when nothing is shared', () => {
    render(<SharedTripPageClient shareId="abc" trip={{ ...baseTrip, plan: null }} />);
    expect(screen.getByTestId('shared-trip-empty')).toBeInTheDocument();
    expect(screen.getByText('No itinerary in this plan yet')).toBeInTheDocument();
  });

  it('does not leave a dangling separator in the meta line when there are no trip details', () => {
    render(<SharedTripPageClient shareId="abc" trip={{ ...baseTrip, plan: null }} />);
    const meta = screen.getByText(/^Shared November/);
    expect(meta.textContent.trim().endsWith('·')).toBe(false);
  });

  it('never shows who shared the plan', () => {
    const { container } = render(
      <SharedTripPageClient
        shareId="abc"
        trip={{ ...baseTrip, plan: { days: [{ id: 'd1', title: 'Arrive', stops: [] }] } }}
      />
    );
    expect(container.textContent).not.toMatch(/Sam|Shared by/);
    const srcs = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(srcs).not.toContain('https://example.com/sam.png');
    expect(srcs).toContain(SHARED_TRAVELER_AVATAR);
  });

  it('the empty state does not name the owner either', () => {
    render(<SharedTripPageClient shareId="abc" trip={{ ...baseTrip, plan: null }} />);
    expect(screen.getByTestId('shared-trip-empty').textContent).not.toMatch(/Sam/);
  });

  it('offers Continue this trip beside the plan-your-own button when there is something to continue', () => {
    render(
      <SharedTripPageClient
        shareId="abc"
        trip={{ ...baseTrip, plan: { days: [{ id: 'd1', title: 'Arrive', stops: [] }] } }}
      />
    );
    const cta = screen.getByTestId('plan-cta');
    expect(cta).toHaveTextContent('Plan with Trailie');
    expect(screen.getByTestId('continue-shared-trip')).toHaveTextContent('Continue this trip abc');
  });

  it('hides Continue this trip when the share has nothing to continue', () => {
    render(<SharedTripPageClient shareId="abc" trip={{ ...baseTrip, plan: null }} />);
    expect(screen.queryByTestId('continue-shared-trip')).not.toBeInTheDocument();
  });
});
