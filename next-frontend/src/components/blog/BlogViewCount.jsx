'use client';

import { useEffect, useState } from 'react';

/**
 * View counts are rendered after mount so SSR HTML matches the first client paint
 * (avoids hydration mismatches when cached HTML or API data differ slightly).
 */
export default function BlogViewCount({ views, className = '' }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  if (!ready || typeof views !== 'number') {
    return null;
  }

  return <span className={className}>{views.toLocaleString()} views</span>;
}
