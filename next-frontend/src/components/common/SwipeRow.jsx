'use client';

import { useRef } from 'react';
import { useSwipeHint } from '@/hooks/useSwipeHint';

/** A row of choices that swipes on small screens and fades at the edge while more are hidden. */
export default function SwipeRow({ as: Tag = 'div', ref, children, ...props }) {
  const ownRef = useRef(null);
  const rowRef = ref ?? ownRef;
  useSwipeHint(rowRef);
  return <Tag ref={rowRef} {...props}>{children}</Tag>;
}
