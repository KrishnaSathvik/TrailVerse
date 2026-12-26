/**
 * Render-level guards for /trailie-demo.
 *
 * The page shows recorded conversations. Nothing here touches the network: the
 * fixture is static and the page makes zero provider calls by construction,
 * asserted explicitly below.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import TrailieInteractiveDemo, { SCENARIOS } from '../TrailieInteractiveDemo';
import DemoConversation from '../DemoConversation';
import TrailieDemoCta from '../TrailieDemoCta';
import DemoAnswerProse from '../DemoAnswerProse';
import { logDemoStarted } from '@/utils/analytics';
import { toDemoTrailieResponseModel } from '@/lib/trailieResponseModel';
import { normalizeTrailiePresentation } from '@/lib/normalizeTrailiePresentation';
import TrailieResponse from '@/components/trailie-response/TrailieResponse';

vi.mock('@/utils/analytics', async (importOriginal) => ({ ...(await importOriginal()), logDemoStarted: vi.fn() }));

const ITINERARY_PLAN = {
  parkName: 'Zion National Park',
  days: [
    { dayNumber: 1, label: 'Scenic drive', stops: [{ name: 'Riverside Walk', startTime: '08:30', duration: 90 }] },
    { dayNumber: 2, label: 'Easy walks', stops: [{ name: 'Pa’rus Trail', startTime: '09:00' }] },
  ],
};
const zion = (turn = {}) => ({
  id: 's',
  label: 'Itinerary',
  chatTitle: 'Zion weekend',
  turns: [{ question: 'Plan Zion', prose: 'Here you go.', plan: ITINERARY_PLAN, presentationKind: 'itinerary', liveData: { nps: true }, ...turn }],
});
const byId = (id) => SCENARIOS.find((item) => item.id === id);
const FOLLOWS = Node.DOCUMENT_POSITION_FOLLOWING;
const isAfter = (first, second) => Boolean(first.compareDocumentPosition(second) & FOLLOWS);

function withDialog(run) {
  HTMLDialogElement.prototype.showModal = vi.fn(function showModal() { this.setAttribute('open', ''); });
  const close = vi.fn(function close() { this.removeAttribute('open'); });
  HTMLDialogElement.prototype.close = close;
  try { run(close); } finally {
    delete HTMLDialogElement.prototype.showModal;
    delete HTMLDialogElement.prototype.close;
  }
}

describe('DemoConversation', () => {
  afterEach(cleanup);

  it.each(SCENARIOS.map((item) => [item.id, item]))('shows every question and answer of %s in order, then its trip, then one customization box', (_id, scenario) => {
    render(<DemoConversation scenario={scenario} />);
    const answers = screen.getAllByLabelText('Assistant message');
    const questions = scenario.turns.map((turn) => screen.getByText(turn.question));
    expect(answers).toHaveLength(3);
    questions.forEach((question, index) => {
      expect(isAfter(question, answers[index])).toBe(true);
      if (index) expect(isAfter(answers[index - 1], question)).toBe(true);
    });
    const trip = screen.getAllByRole('region', { name: 'The finished trip' });
    const yours = screen.getAllByRole('region', { name: 'Make this trip yours' });
    expect(trip).toHaveLength(1);
    expect(yours).toHaveLength(1);
    expect(isAfter(answers.at(-1), trip[0])).toBe(true);
    expect(isAfter(trip[0], yours[0])).toBe(true);
    expect(yours[0].closest('.demo-chat')).toBeNull();
    expect(screen.getAllByRole('button', { name: /plan my version/i })).toHaveLength(1);
    expect(screen.queryByText('Trip updated')).not.toBeInTheDocument();
  });

  it('lists the days of the final trip and marks the ones a follow-up changed', () => {
    const changedDays = (id) => {
      render(<DemoConversation scenario={byId(id)} />);
      const rows = within(screen.getByRole('region', { name: 'The finished trip' })).getAllByRole('listitem');
      const changed = rows.filter((row) => within(row).queryByText('Changed')).map((row) => rows.indexOf(row) + 1);
      cleanup();
      return [rows.length, changed];
    };
    expect(changedDays('st-john')).toEqual([3, [2]]);
    expect(changedDays('road-trip')).toEqual([5, [3]]);
    expect(changedDays('chicago')).toEqual([3, [1]]);
    expect(changedDays('wildlife')).toEqual([4, [1, 3, 4]]);
    expect(changedDays('choose-park')).toEqual([4, []]);
  });

  it('shows a long answer in part until asked, with the full text already in the page', () => {
    render(<DemoConversation scenario={byId('choose-park')} />);
    const answer = screen.getAllByLabelText('Assistant message')[0];
    const hiddenText = within(answer).getByText(/That’s the detail most likely to change my choice/);
    expect(hiddenText).not.toBeVisible();
    const more = within(answer).getByRole('button', { name: 'Read full answer' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    act(() => more.click());
    expect(hiddenText).toBeVisible();
    act(() => within(answer).getByRole('button', { name: 'Show less' }).click());
    expect(hiddenText).not.toBeVisible();
  });

  it('gives a short answer no fold', () => {
    render(<DemoConversation scenario={byId('road-trip')} />);
    const short = screen.getAllByLabelText('Assistant message')[2];
    expect(within(short).queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the notes saved with a new trip behind its full answer', () => {
    render(<DemoConversation scenario={byId('st-john')} />);
    const answers = screen.getAllByLabelText('Assistant message');
    expect(within(answers[0]).getByText('Before you go')).not.toBeVisible();
    act(() => within(answers[0]).getByRole('button', { name: 'Read full answer' }).click());
    expect(within(answers[0]).getByText('Before you go')).toBeVisible();
    expect(within(answers[1]).queryByText('Before you go')).not.toBeInTheDocument();
  });

  it('keeps stop details in the workspace, not the chat', () => {
    render(<DemoConversation scenario={zion()} />);
    const card = screen.getByRole('region', { name: 'The finished trip' });
    expect(within(card).getByText('Scenic drive')).toBeInTheDocument();
    expect(screen.queryByText('Riverside Walk')).not.toBeInTheDocument();
    expect(screen.queryByText('At a glance')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Fall' })).toBeEnabled();
    expect(within(screen.getByLabelText('Assistant message')).getByText('Here you go.')).toBeInTheDocument();
  });

  it('opens the captured trip in the public workspace and closes without navigation', () => withDialog((close) => {
    render(<DemoConversation scenario={zion()} />);
    act(() => screen.getByRole('button', { name: 'Open the full trip' }).click());
    const dialog = screen.getByRole('dialog', { name: 'Sample trip' });
    expect(within(dialog).getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).queryByLabelText('Trip at a glance')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close sample trip' }).closest('header')).not.toBeNull();
    act(() => within(dialog).getByRole('tab', { name: 'Day 1' }).click());
    expect(within(dialog).getByText('Riverside Walk')).toBeInTheDocument();
    expect(within(dialog).queryByText('Pa’rus Trail')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('tab', { name: 'Map' })).toBeInTheDocument();
    expect(dialog.querySelector('a[href*="/plan-ai/"]')).toBeNull();
    act(() => within(dialog).getByRole('button', { name: 'Close sample trip' }).click());
    expect(close).toHaveBeenCalled();
  }));

  it('invents no trip for a conversation without a captured plan', () => {
    render(<DemoConversation scenario={zion({ question: 'Which one?', prose: 'Sequoia.', plan: null })} />);
    expect(screen.getByText('Sequoia.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'The finished trip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Make this trip yours' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /plan your trip/i })).toBeInTheDocument();
  });

  it('exposes no engineering internals in the rendered output', () => {
    const { container } = render(<DemoConversation scenario={zion()} />);
    const text = container.textContent;
    for (const forbidden of ['claude', 'sonnet', 'responseId', 'revision', 'hash', 'token', 'provider', 'itinerary_ready']) {
      expect({ forbidden, found: text.toLowerCase().includes(forbidden.toLowerCase()) }).toEqual({
        forbidden,
        found: false,
      });
    }
  });

  it('says the answers are recorded and does not advertise live-data machinery', () => {
    render(<DemoConversation scenario={zion()} />);
    expect(within(screen.getByLabelText('Assistant message')).getByText('Trailie')).toBeInTheDocument();
    expect(screen.getByText('Sample conversation · Recorded answers')).toBeInTheDocument();
    expect(screen.queryByText('Example using live park data · Conditions change')).not.toBeInTheDocument();
    expect(screen.queryByText('Checked live info')).not.toBeInTheDocument();
    expect(screen.queryByText('Live park data')).not.toBeInTheDocument();
  });
});

describe('recorded multi-turn presentation', () => {
  it('keeps actual prose and saved plans through the demo adapter', () => {
    for (const scenario of SCENARIOS) {
      for (const turn of scenario.turns) {
        expect(turn.content).toBe(turn.prose);
        const view = normalizeTrailiePresentation(toDemoTrailieResponseModel({ turn }));
        if (turn.plan) {
          expect(view.kind).toBe('itinerary');
          expect(view.primaryArtifact.plan.days).toHaveLength(turn.plan.days.length);
        } else {
          expect(view.kind).toBe('plain_answer');
        }
      }
    }
  });

  it('renders all fifteen recorded turns through the shared response component', () => {
    const { rerender } = render(<div />);
    for (const scenario of SCENARIOS) {
      for (const turn of scenario.turns) {
        rerender(<TrailieResponse response={toDemoTrailieResponseModel({ turn })} hideActions />);
        expect(document.body.textContent.length).toBeGreaterThan(100);
        expect(screen.queryByText('Refine this')).not.toBeInTheDocument();
      }
    }
  });
});

describe('DemoAnswerProse', () => {
  afterEach(cleanup);

  it('makes wide comparison tables explicitly scrollable on narrow screens', () => {
    render(
      <DemoAnswerProse
        text={'| Criterion | Yosemite | Sequoia |\n| --- | --- | --- |\n| Easy hikes | Valley paths | Giant sequoias |'}
      />
    );

    const region = screen.getByRole('region', { name: 'Comparison table' });
    expect(region).toHaveClass('w-full', 'max-md:overflow-x-auto', 'md:overflow-visible');
    expect(within(region).getByRole('table')).toHaveClass('min-w-[34rem]', 'md:min-w-0');
    expect(screen.getByText('Swipe to compare →')).toHaveClass('md:hidden');
  });
});

describe('TrailieDemoCta', () => {
  afterEach(cleanup);

  it('sends the visitor to that same demo question in real Trailie', () => {
    render(<TrailieDemoCta askPrompt="Plan a realistic 2-day Zion trip" />);
    expect(screen.getByRole('link', { name: /plan your trip/i })).toHaveAttribute(
      'href',
      '/plan-ai?entry=new-trip&ask=Plan%20a%20realistic%202-day%20Zion%20trip'
    );
  });

  it('falls back to the bare planner with no scenario question', () => {
    render(<TrailieDemoCta />);
    expect(screen.getByRole('link', { name: /plan your trip/i })).toHaveAttribute('href', '/plan-ai');
  });
});

describe('TrailieInteractiveDemo', () => {
  let fetchSpy;

  beforeEach(() => {
    localStorage.clear();
    logDemoStarted.mockClear();
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('the demo must never make a network request');
    });
  });

  afterEach(() => {
    cleanup();
    fetchSpy.mockRestore();
  });

  it('renders a tab per existing scenario, in order', () => {
    render(<TrailieInteractiveDemo />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Choose a park',
      'Plan a road trip',
      'Wildlife & photography',
      'Change one day',
      'Explore a city',
    ]);
  });

  it('shows the first conversation right away with zero provider calls', () => {
    render(<TrailieInteractiveDemo />);
    for (const turn of SCENARIOS[0].turns) expect(screen.getByText(turn.question)).toBeInTheDocument();
    expect(screen.getAllByLabelText('Assistant message')).toHaveLength(3);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('replaces the conversation when switching topics and folds its answers again', () => {
    render(<TrailieInteractiveDemo />);
    act(() => screen.getAllByRole('button', { name: 'Read full answer' })[0].click());
    act(() => screen.getAllByRole('tab')[2].click());

    expect(screen.queryByText(SCENARIOS[0].turns[0].question)).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: SCENARIOS[2].label })).toBeInTheDocument();
    expect(screen.getByText(SCENARIOS[2].turns[0].question)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show less' })).not.toBeInTheDocument();
  });

  it('logs a demo start for the first topic and for each topic opened', () => {
    render(<TrailieInteractiveDemo />);
    expect(logDemoStarted.mock.calls).toEqual([['choose-park']]);
    act(() => screen.getAllByRole('tab')[3].click());
    act(() => screen.getAllByRole('tab')[3].click());
    expect(logDemoStarted.mock.calls).toEqual([['choose-park'], ['st-john']]);
  });

  it('opens on the topic the visitor last had open', () => {
    const first = render(<TrailieInteractiveDemo />);
    act(() => screen.getAllByRole('tab')[4].click());
    first.unmount();
    render(<TrailieInteractiveDemo />);
    expect(screen.getAllByRole('tab')[4]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(SCENARIOS[4].turns[0].question)).toBeInTheDocument();
  });

  it('ignores a cache saved by the old playback', () => {
    localStorage.setItem('trailie_demo_scenario_cache', JSON.stringify({ v: 'v2-playback-v14-x', scenarios: { wildlife: [{}] }, lastActiveIndex: 2 }));
    render(<TrailieInteractiveDemo />);
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the captured Shenandoah itinerary after discovery and comparison', () => withDialog(() => {
    render(<TrailieInteractiveDemo />);
    const card = screen.getByRole('region', { name: 'The finished trip' });
    expect(screen.queryByText(/not mapped/)).not.toBeInTheDocument();
    // Stop details belong in the workspace, not the chat confirmation.
    expect(within(card).queryByText(/Stony Man Trail/)).not.toBeInTheDocument();
    act(() => within(card).getByRole('button', { name: 'Open the full trip' }).click());
    const dialog = screen.getByRole('dialog', { name: 'Sample trip' });
    act(() => within(dialog).getByRole('tab', { name: 'Day 4' }).click());
    expect(within(dialog).getAllByText(/Stony Man Trail/).length).toBeGreaterThan(0);
  }));

  it('hands local preferences and the sample itinerary to a new trip without changing the fixture', () => {
    const before = JSON.stringify(SCENARIOS);
    render(<TrailieInteractiveDemo />);
    // No change yet → no version to plan.
    expect(screen.getByRole('button', { name: /plan my version/i })).toBeDisabled();
    for (const name of ['Fall', 'Couple', 'Scenic + relaxed']) {
      act(() => screen.getByRole('checkbox', { name }).click());
    }
    const url = new URL(screen.getByRole('link', { name: /plan my version/i }).getAttribute('href'), 'https://example.com');
    expect(url.pathname).toBe('/plan-ai');
    expect(url.searchParams.get('entry')).toBe('new-trip');
    expect(url.searchParams.get('ask')).toContain('Plan a fall 4-day Shenandoah National Park trip for two people, similar to this sample, with a scenic and relaxed pace.');
    expect(url.searchParams.get('ask')).toContain('Day 1:');
    expect(screen.getByText(/“Plan a fall 4-day Shenandoah National Park trip for two people/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /plan your trip/i })).not.toBeInTheDocument();
    expect(JSON.stringify(SCENARIOS)).toBe(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['mobile', 390],
    ['desktop', 1440],
  ])('renders without error at %s width', (_label, width) => {
    window.innerWidth = width;
    window.dispatchEvent(new Event('resize'));
    const { container } = render(<TrailieInteractiveDemo />);
    expect(container.querySelector('[role="tablist"]')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: SCENARIOS[0].chatTitle })).toBeInTheDocument();
  });
});
