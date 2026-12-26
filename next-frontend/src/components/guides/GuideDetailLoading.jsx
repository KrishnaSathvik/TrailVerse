import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import LoadingSpinner from '@/components/common/LoadingSpinner';

export default function GuideDetailLoading() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />
      <main className="public-shell py-12">
        <div className="animate-pulse" aria-hidden="true">
          <div className="article-bone h-14 max-w-3xl" />
          <div className="article-bone mt-4 h-14 max-w-xl" />
        </div>
        <div className="py-20">
          <LoadingSpinner size="lg" text="Loading guide…" />
        </div>
      </main>
      <Footer />
    </div>
  );
}
