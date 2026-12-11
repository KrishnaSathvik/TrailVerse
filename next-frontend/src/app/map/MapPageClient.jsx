'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';

import LoadingSpinner from '@/components/common/LoadingSpinner';

const MapContent = dynamic(() => import('./MapContent'), { ssr: false });
const MobileMapContent = dynamic(() => import('./MobileMapContent'), { ssr: false });

const MOBILE_BREAKPOINT = 768;

/**
 * Start downloading the map code (MapLibre + layout) as soon as this module runs
 * in the browser, instead of after React has mounted the page. The dynamic()
 * components above reuse the same module promise, so nothing loads twice.
 */
export function preloadMapChunk(width) {
  const load = width < MOBILE_BREAKPOINT
    ? () => import('./MobileMapContent')
    : () => import('./MapContent');
  return load().catch(() => {
    // dynamic() retries on render; a failed early start must not throw.
  });
}

if (typeof window !== 'undefined') {
  preloadMapChunk(window.innerWidth);
}

export default function MapPageClient() {
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    setMounted(true);

    const handleResize = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg-primary)' }}>
        <LoadingSpinner size="lg" text="Loading map…" />
      </div>
    );
  }

  return isMobile ? <MobileMapContent /> : <MapContent />;
}
