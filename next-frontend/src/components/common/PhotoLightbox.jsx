"use client";
import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Download } from '@components/icons';

const PhotoLightbox = ({ images, initialIndex = 0, onClose }) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [touchStart, setTouchStart] = useState(null);

  const image = images[currentIndex];

  const goNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % images.length);
  }, [images.length]);

  const goPrev = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    document.addEventListener('keydown', handleKeyDown);
    // Prevent body scroll when lightbox is open
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [onClose, goNext, goPrev]);

  // Touch swipe support
  const handleTouchStart = (e) => {
    setTouchStart(e.touches[0].clientX);
  };

  const handleTouchEnd = (e) => {
    if (touchStart === null) return;
    const touchEnd = e.changedTouches[0].clientX;
    const diff = touchStart - touchEnd;
    if (Math.abs(diff) > 50) {
      if (diff > 0) goNext();
      else goPrev();
    }
    setTouchStart(null);
  };

  const handleDownload = async () => {
    try {
      const response = await fetch(image.url);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${image.altText || image.title || 'park-photo'}-${currentIndex + 1}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      // Fallback: open image in new tab
      window.open(image.url, '_blank');
    }
  };

  const label = image.caption || image.altText;

  return createPortal(
    <div
      className="park-viewer fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="flex items-center justify-between gap-2 p-4">
        <span className="text-[0.9375rem] tabular-nums opacity-80">
          {currentIndex + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleDownload} title="Download" aria-label="Download">
            <Download className="h-5 w-5" />
          </button>
          <button type="button" onClick={onClose} title="Close" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 items-center justify-center px-3 sm:px-20"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={image.url}
          alt={image.altText || image.title || 'Park photo'}
          className="max-h-full max-w-full select-none rounded-lg object-contain"
          draggable={false}
        />
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              className="!absolute left-3 top-1/2 -translate-y-1/2"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="!absolute right-3 top-1/2 -translate-y-1/2"
              aria-label="Next photo"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      <div className="max-h-[30vh] overflow-y-auto px-5 pb-6 pt-4 text-center">
        {label && <p className="text-[0.9375rem] leading-normal opacity-90">{label}</p>}
        {label && image.credit && (
          <p className="mt-1 text-sm opacity-70">Credit: {image.credit}</p>
        )}
      </div>
    </div>,
    document.body
  );
};

export default PhotoLightbox;
