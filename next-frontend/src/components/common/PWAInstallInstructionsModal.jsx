import React from 'react';
import { X } from '@components/icons';

const PWAInstallInstructionsModal = ({ isIOS, onClose }) => {
  const steps = isIOS
    ? [
        { text: 'Tap the', emphasis: 'Share', suffix: 'button at the bottom of your screen' },
        { text: 'Scroll down and tap', emphasis: '"Add to Home Screen"' },
        { text: 'Tap', emphasis: '"Add"', suffix: 'to confirm' },
      ]
    : [
        { text: 'Tap the', emphasis: 'Menu', suffix: 'button (three dots) in your browser' },
        { text: 'Look for', emphasis: '"Install App"', suffix: 'or "Add to Home Screen"' },
        { text: 'Tap', emphasis: '"Install"', suffix: 'to confirm' },
      ];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[28px] p-6 sm:p-7"
        style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Install TrailVerse"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/android-chrome-192x192.png"
              alt="TrailVerse"
              className="h-12 w-12 flex-shrink-0 rounded-2xl object-cover"
            />
            <div>
              <h3 className="tv-h3">Install TrailVerse</h3>
              <p className="text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
                Add the app to your home screen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 -mt-1 grid h-11 w-11 flex-shrink-0 place-items-center rounded-full hover:bg-[var(--surface)]"
            style={{ color: 'var(--text-tertiary)' }}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5">
          {steps.map((step, index) => (
            <div
              key={index}
              className="flex gap-4 border-t py-4 leading-relaxed"
              style={{ borderColor: 'var(--border)' }}
            >
              <span className="w-4 flex-shrink-0 font-medium" style={{ color: 'var(--link)' }}>{index + 1}</span>
              <p>
                {step.text}{' '}
                <strong className="font-medium">{step.emphasis}</strong>
                {step.suffix && ` ${step.suffix}`}
              </p>
            </div>
          ))}
        </div>

        <button type="button" onClick={onClose} className="tv-btn tv-btn--go mt-2 w-full">
          Got it
        </button>
      </div>
    </div>
  );
};

export default PWAInstallInstructionsModal;
