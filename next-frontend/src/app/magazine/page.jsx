import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import PageTop from '@/components/common/PageTop';
import Link from 'next/link';

export const metadata = {
  title: 'TrailVerse Magazine — Issue 01 | Spring 2026',
  description:
    'A readable tour of TrailVerse — Trailie and Voice, map with campgrounds and scenic places, full park pages, compare, planning guides, crowd calendar, ChatGPT app, Claude, and more across 470+ parks.',
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com/magazine',
  },
  openGraph: {
    title: 'TrailVerse Magazine — Issue 01',
    description:
      'Issue 01 — Trailie, Voice, map, browse by activity, planning guides, crowd calendar, ChatGPT and Claude, and the full park toolkit.',
    url: 'https://www.nationalparksexplorerusa.com/magazine',
    siteName: 'TrailVerse',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TrailVerse Magazine — Issue 01',
    description:
      'Interactive magazine — 21 spreads covering TrailVerse planning tools, map, AI, and integrations across 470+ national parks.',
  },
};

export default function MagazinePage() {
  return (
    <div className="min-h-dvh" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />
      <main className="info-main">
        <PageTop
          title="TrailVerse Magazine — Issue 01"
          description="Spring 2026 · 21 spreads — Trailie, Voice, map, browse by activity, planning guides, crowd calendar, ChatGPT, Claude, and the full park toolkit."
          actions={<Link href="/magazine.html" className="tv-btn">Read full screen</Link>}
        />

        <div className="public-shell">
          <noscript>
            <p className="info-small mb-4">
              <a href="/magazine.html">
                View TrailVerse Magazine (static HTML)
              </a>
            </p>
          </noscript>

          <iframe
            src="/magazine.html"
            title="TrailVerse Magazine — Issue 01"
            className="info-reader"
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
