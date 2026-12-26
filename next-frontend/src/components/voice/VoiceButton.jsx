'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Microphone, X } from '@components/icons';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import { useVoiceSession } from '@/context/VoiceSessionContext';
import VoiceDock from './VoiceDock';
import VoiceImmersive from './VoiceImmersive';

const VOICE_HINT_DISMISSED_KEY = 'trailie-voice-hint-dismissed';
const LEGACY_VOICE_HINT_SESSION_KEY = 'trailie-voice-hint';
const SCROLL_COMPACT_THRESHOLD = 48;
const SCROLL_DIRECTION_STEP = 6;

function isVoiceHintDismissed() {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(VOICE_HINT_DISMISSED_KEY) === '1') return true;
    if (sessionStorage.getItem(LEGACY_VOICE_HINT_SESSION_KEY) === '1') {
      localStorage.setItem(VOICE_HINT_DISMISSED_KEY, '1');
      sessionStorage.removeItem(LEGACY_VOICE_HINT_SESSION_KEY);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function persistVoiceHintDismissed() {
  try {
    localStorage.setItem(VOICE_HINT_DISMISSED_KEY, '1');
    sessionStorage.removeItem(LEGACY_VOICE_HINT_SESSION_KEY);
  } catch {
    // ignore
  }
}

export default function VoiceButton() {
  const pathname = usePathname();
  const {
    uiMode,
    hidden,
    parkCode,
    startSession,
  } = useVoiceSession();

  const [showHint, setShowHint] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // Phones and tablets: tucked away so it never sits on text people are reading.
  // Scrolling up or reaching the end of the page brings it back (CSS applies it below 1024px).
  const [away, setAway] = useState(true);
  const lastScrollRef = useRef(0);
  const hintTimerRef = useRef(null);

  const sessionOpen = uiMode !== 'closed';
  const suppressHint = hidden || pathname === '/' || sessionOpen;

  useEffect(() => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    if (suppressHint || isVoiceHintDismissed()) {
      setShowHint(false);
      return undefined;
    }
    hintTimerRef.current = setTimeout(() => {
      hintTimerRef.current = null;
      if (!isVoiceHintDismissed()) setShowHint(true);
    }, 4000);
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, [suppressHint]);

  useEffect(() => {
    setScrolled(window.scrollY > SCROLL_COMPACT_THRESHOLD);
    setAway(true);
    lastScrollRef.current = window.scrollY;
  }, [pathname]);

  useEffect(() => {
    if (hidden || sessionOpen) return undefined;
    let ticking = false;
    const syncScroll = () => {
      const y = window.scrollY;
      const isPastTop = y > SCROLL_COMPACT_THRESHOLD;
      const isAtEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 40;
      const delta = y - lastScrollRef.current;
      setScrolled(isPastTop);
      if (!isPastTop) setAway(true);
      else if (isAtEnd) setAway(false);
      else if (Math.abs(delta) >= SCROLL_DIRECTION_STEP) setAway(delta > 0);
      if (Math.abs(delta) >= SCROLL_DIRECTION_STEP) lastScrollRef.current = y;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        syncScroll();
        ticking = false;
      });
    };
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [hidden, sessionOpen]);

  if (hidden) return null;

  function dismissHint() {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    persistVoiceHintDismissed();
    setShowHint(false);
  }

  function openVoice() {
    dismissHint();
    startSession();
  }

  return (
    <>
      {showHint && uiMode === 'closed' && (
        <div className="trailie-voice-hint">
          <span>
            {parkCode
              ? 'Ask Trailie about weather, tips or trip ideas. No typing.'
              : 'Ask Trailie out loud while you browse.'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissHint();
            }}
            className="trailie-icon-btn trailie-icon-btn--plain"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {uiMode === 'closed' && (
        <div
          className={`trailie-voice-launcher-host${scrolled ? ' is-compact' : ''}${away ? ' is-away' : ''}`}
        >
          <button type="button" className="trailie-voice-launcher" aria-label="Talk to Trailie" onClick={openVoice}>
            <TrailieAvatar className="!h-11 !w-11" />
            <span className="trailie-voice-launcher__label">Talk to Trailie</span>
            <Microphone className="h-5 w-5" />
          </button>
        </div>
      )}

      {uiMode === 'docked' && <VoiceDock />}
      {uiMode === 'immersive' && <VoiceImmersive />}
    </>
  );
}
