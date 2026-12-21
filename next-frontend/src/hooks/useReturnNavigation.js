'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { BROWSE_HUB_PATH, BROWSE_HUB_TITLE } from '@/lib/browseHub';
import { recallReturnPath, resolveReturnNavigation } from '@/lib/returnNavigation';

/**
 * Caller path remembered on click for `pathname` (see rememberReturnPath).
 * Read after mount so server HTML and the first client render match.
 */
export function useRecalledReturnPath(pathname) {
  const [recalled, setRecalled] = useState(null);
  useEffect(() => {
    setRecalled(recallReturnPath(pathname));
  }, [pathname]);
  return recalled;
}

/**
 * Read ?from= (or the path remembered on click) and return
 * { backHref, backLabel } for page back links.
 */
export function useReturnNavigation({
  defaultHref = BROWSE_HUB_PATH,
  defaultLabel = BROWSE_HUB_TITLE,
} = {}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const recalled = useRecalledReturnPath(pathname);
  const fromParam = searchParams.get('from') || recalled;
  return useMemo(
    () =>
      resolveReturnNavigation(fromParam, {
        defaultHref,
        defaultLabel,
      }),
    [fromParam, defaultHref, defaultLabel]
  );
}
