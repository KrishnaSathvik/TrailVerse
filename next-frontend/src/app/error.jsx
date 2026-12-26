"use client";

import { useEffect } from 'react';
import Headline from '@/components/common/Headline';

export default function Error({ error, reset }) {
  useEffect(() => {
    console.error('App error:', error);
  }, [error]);

  return (
    <div className="public-shell shell-read tv-section min-h-dvh" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <h2 className="tv-h1"><Headline text="Something went wrong" soft="went wrong" /></h2>
      <p className="tv-lead mt-6">
        An unexpected error occurred. Please try again or return to the home page.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-2">
        <button type="button" onClick={() => reset()} className="tv-btn tv-btn--go">Try again</button>
        <a href="/" className="tv-more">Go home</a>
      </div>
    </div>
  );
}
