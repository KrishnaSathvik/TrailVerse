'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { logPageView, syncReplayForPage } from '@/utils/analytics';

/** Sends the PostHog/GA pageview on App Router navigations and starts or stops replay for the page. */
export default function AnalyticsPageTracker() {
  const pathname = usePathname();
  const lastTracked = useRef(null);

  useEffect(() => {
    if (!pathname || lastTracked.current === pathname) return;
    lastTracked.current = pathname;
    logPageView();
    syncReplayForPage(pathname);
  }, [pathname]);

  return null;
}
