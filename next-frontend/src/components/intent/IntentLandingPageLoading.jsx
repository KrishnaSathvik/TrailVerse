import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import LoadingSpinner from '@/components/common/LoadingSpinner';

/** Route-level loading for the park topic pages during client navigation. */
export default function IntentLandingPageLoading() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />
      <main className="public-shell">
        <div className="tv-top tv-read animate-pulse" aria-hidden="true">
          <div className="topic-loading h-28 max-w-2xl" />
          <div className="topic-loading h-20" />
        </div>
        <div className="flex items-center justify-center py-24">
          <LoadingSpinner size="lg" text="Loading park picks…" />
        </div>
      </main>
      <Footer />
    </div>
  );
}
