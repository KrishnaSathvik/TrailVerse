"use client";

import { useState, useEffect } from "react";
import { Home, RefreshCw, WifiOff } from "@components/icons";
import Headline from "@/components/common/Headline";

const STILL_WORKS = [
  { title: "Visited Pages", description: "Browse parks you already viewed" },
  { title: "Cached Data", description: "Park info and images from recent visits" },
];

export default function OfflinePage() {
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const goOnline = () => {
      setIsOnline(true);
      setTimeout(() => window.location.reload(), 1000);
    };
    const goOffline = () => setIsOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return (
    <main className="public-shell min-h-dvh" style={{ backgroundColor: "var(--bg-primary)" }}>
      <section className="tv-section">
        <p className="tv-eyebrow">
          <WifiOff className="h-4 w-4" style={{ color: "var(--icon-warning)" }} aria-hidden="true" />
          No Connection
        </p>
        <h1 className="tv-h1"><Headline text="You're Offline" soft="Offline" /></h1>
        <p className="tv-lead mt-6">
          It looks like you&apos;ve wandered off the trail.
          Check your internet connection and try again — the parks will be here when you&apos;re back.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-2">
          <button type="button" onClick={() => window.location.reload()} className="tv-btn tv-btn--go">
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
            Try Again
          </button>
          <a href="/" className="tv-more">
            <Home className="h-5 w-5" aria-hidden="true" />
            Go Home
          </a>
        </div>
        <p className="mt-6 flex items-center gap-2.5 text-[0.9375rem]" style={{ color: "var(--text-tertiary)" }} role="status">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: isOnline ? "var(--icon-success)" : "var(--error)" }}
            aria-hidden="true"
          />
          {isOnline ? "Back online — reloading…" : "Currently offline"}
        </p>
      </section>

      <section className="tv-section tv-duo">
        <div className="mb-6">
          <h3 className="tv-h3">What You Can Still Do</h3>
          <p className="mt-2 max-w-[34rem]" style={{ color: "var(--text-tertiary)" }}>
            Pages you&apos;ve already visited are cached and may still be available.
            Try navigating to a previously viewed park page.
          </p>
        </div>
        <div>
          {STILL_WORKS.map((item) => (
            <div key={item.title} className="grid gap-x-8 gap-y-1 border-t py-5 sm:grid-cols-2" style={{ borderColor: "var(--border)" }}>
              <h4 className="text-lg font-medium" style={{ color: "var(--text-primary)" }}>{item.title}</h4>
              <p style={{ color: "var(--text-tertiary)" }}>{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
