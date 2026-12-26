'use client';

import { useEffect, useRef } from 'react';

const NEAR_PX = 48;

/** Keeps the newest words in view until the reader scrolls up, and again once they are back at the end. */
export default function useStickToBottom(content) {
  const ref = useRef(null);
  const stick = useRef(true);
  const lastTop = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [content]);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX) stick.current = true;
    else if (el.scrollTop < lastTop.current) stick.current = false;
    lastTop.current = el.scrollTop;
  }

  return { ref, onScroll };
}
