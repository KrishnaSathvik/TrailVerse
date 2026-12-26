'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, Info, X } from '@components/icons';
import { MY_RECOMMENDATIONS_INFO } from '@/lib/planAiWelcomeCopy';

function usePopoverPosition(open, anchorRef) {
  const [position, setPosition] = useState(null);

  const updatePosition = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 16);
    const left = Math.min(
      Math.max(8, rect.right - width),
      window.innerWidth - width - 8
    );
    setPosition({
      top: rect.bottom + 8,
      left,
      width,
    });
  }, [anchorRef]);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return undefined;
    }
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  return position;
}

export default function MyRecommendationsButton({ onClick }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef(null);
  const infoId = useId();
  const position = usePopoverPosition(infoOpen, rootRef);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!infoOpen) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current?.contains(event.target)) return;
      const popover = document.getElementById(infoId);
      if (popover?.contains(event.target)) return;
      setInfoOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [infoOpen, infoId]);

  const popover =
    infoOpen && position && mounted
      ? createPortal(
          <div
            id={infoId}
            role="dialog"
            aria-labelledby={`${infoId}-title`}
            className="fixed z-[200] rounded-[20px] p-4"
            style={{
              top: position.top,
              left: position.left,
              width: position.width,
              backgroundColor: 'var(--raise)',
              boxShadow: 'var(--shadow-xl)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <p
                id={`${infoId}-title`}
                className="text-base font-medium leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                {MY_RECOMMENDATIONS_INFO.title}
              </p>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="trailie-icon-btn trailie-icon-btn--plain -mr-2 -mt-2"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {MY_RECOMMENDATIONS_INFO.body}
            </p>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div ref={rootRef} className="relative inline-flex shrink-0">
        <div
          className="inline-flex h-[var(--public-control-height,44px)] items-stretch overflow-hidden rounded-full bg-[var(--button-filled-bg)]"
        >
          <button
            type="button"
            onClick={onClick}
            className="inline-flex h-full items-center justify-center gap-1.5 whitespace-nowrap pl-4 pr-2 text-[0.9375rem] font-medium leading-none transition hover:bg-[var(--button-filled-hover)] sm:gap-2"
            style={{ color: 'var(--text-primary)', minHeight: 0 }}
          >
            <Star className="h-3.5 w-3.5 sm:h-4 sm:w-4" weight="fill" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
            <span className="hidden sm:inline">My Recommendations</span>
            <span className="sm:hidden">For Me</span>
          </button>
          <button
            type="button"
            onClick={() => setInfoOpen((open) => !open)}
            aria-label="What are My Recommendations?"
            aria-expanded={infoOpen}
            aria-controls={infoId}
            className="inline-flex h-full w-11 shrink-0 items-center justify-center transition hover:bg-[var(--button-filled-hover)]"
            style={{
              minHeight: 0,
              minWidth: 0,
              color: 'var(--text-secondary)',
            }}
          >
            <Info className="h-3.5 w-3.5 sm:h-4 sm:w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
          </button>
        </div>
      </div>
      {popover}
    </>
  );
}
