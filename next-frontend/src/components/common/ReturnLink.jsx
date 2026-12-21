'use client';

import Link from 'next/link';
import { rememberReturnPath } from '@/lib/returnNavigation';

/**
 * Link with a clean href that remembers the caller page on click, so the
 * destination's back link works without a ?from= variant in the HTML.
 * Usable from server components (fromPath is a plain string).
 */
export default function ReturnLink({ href, fromPath, onClick, ...props }) {
  const handleClick = (event) => {
    if (fromPath) rememberReturnPath(href, fromPath);
    onClick?.(event);
  };
  return <Link href={href} onClick={handleClick} {...props} />;
}
