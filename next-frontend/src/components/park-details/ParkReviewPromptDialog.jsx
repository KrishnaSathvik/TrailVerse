import React, { useEffect } from 'react';
import { Star, X } from '@components/icons';

export default function ParkReviewPromptDialog({
  isOpen,
  onClose,
  parkName,
  onLeaveTip,
}) {
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const shortName = parkName?.replace(/\s+National Park$/i, '') || parkName || 'this park';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="park-review-prompt-title"
    >
      <div
        className="relative w-full max-w-md rounded-3xl p-7 sm:p-8"
        style={{ backgroundColor: 'var(--bg-primary)' }}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full hover:bg-[var(--surface-hover)]"
          style={{ color: 'var(--text-secondary)' }}
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <Star className="mb-3 h-6 w-6" weight="fill" style={{ color: 'var(--icon-warning)' }} aria-hidden="true" />
        <h2 id="park-review-prompt-title" className="park-sub pr-12">
          How was {shortName}?
        </h2>
        <p className="park-text">
          Leave a 30-second tip for the next visitor — parking, crowds, trails, or one thing you wish you&apos;d known.
        </p>

        <div className="mt-7 flex flex-col gap-1">
          <button type="button" onClick={onLeaveTip} className="tv-btn tv-btn--go w-full">
            Leave a quick tip
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-[0.9375rem] font-medium hover:underline"
            style={{ color: 'var(--text-tertiary)' }}
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
