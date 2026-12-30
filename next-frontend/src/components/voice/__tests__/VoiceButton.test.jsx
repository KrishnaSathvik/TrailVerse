import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import VoiceButton from '../VoiceButton';

vi.mock('next/navigation', () => ({ usePathname: () => '/explore' }));
vi.mock('@/context/VoiceSessionContext', () => ({
  useVoiceSession: () => ({ uiMode: 'closed', hidden: false, parkCode: null, startSession: vi.fn() }),
}));
vi.mock('@/components/plan-ai/TrailieAvatar', () => ({ default: () => null }));
vi.mock('../VoiceDock', () => ({ default: () => null }));
vi.mock('../VoiceImmersive', () => ({ default: () => null }));

const isAway = () => screen.getByRole('button', { name: 'Talk to Trailie' }).parentElement.classList.contains('is-away');
const scrollTo = (y) => act(() => {
  window.scrollY = y;
  window.dispatchEvent(new Event('scroll'));
});

describe('Talk to Trailie button on phones', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (run) => { run(); return 0; });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true });
    window.scrollY = 0;
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete document.documentElement.scrollHeight; });

  it('is there when a page opens, away while reading down, back on scrolling up, at the top and at the end', () => {
    render(<VoiceButton />);
    expect(isAway()).toBe(false);
    scrollTo(600);
    expect(isAway()).toBe(true);
    scrollTo(500);
    expect(isAway()).toBe(false);
    scrollTo(900);
    expect(isAway()).toBe(true);
    scrollTo(0);
    expect(isAway()).toBe(false);
    scrollTo(5000 - window.innerHeight);
    expect(isAway()).toBe(false);
  });
});
