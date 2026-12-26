import Link from 'next/link';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import LandingDailyFeedClient from './LandingDailyFeedClient';
import LandingPopularBlogsSection from '@/components/landing/LandingPopularBlogsSection';
import LandingPressMentions from '@/components/landing/LandingPressMentions';
import { withNewParkSpotlight } from '@/lib/landingSpotlight';
import LandingTestimonialsClient from '@/components/testimonials/LandingTestimonialsClient';
import IconGlyph from '@/components/common/IconGlyph';
import { getApiBaseUrl } from '@/lib/apiBase';
import { getBlogPostsServer } from '@/lib/blogApi';
import Headline from '@/components/common/Headline';
import PhotoRing from '@/components/landing/PhotoRing';
import LandingHeroCta from './LandingHeroCta';
import LandingFeaturedParks from './LandingFeaturedParks';
import { getLandingDailyFeedServer, getLandingTestimonialsServer } from '@/lib/landingApi';
import { LANDING_SECTION } from '@/lib/landingLayout';
import {
  LANDING_HERO_HEADLINE,
  LANDING_HERO_HEADLINE_SOFT,
  LANDING_HERO_META_DESCRIPTION,
  LANDING_HERO_SUBTITLE,
  LANDING_PAGE_TITLE,
} from '@/lib/landingHeroCopy';
import { ogImageMeta } from '@/lib/ogImages';

const landingOg = ogImageMeta('landing');

export const metadata = {
  title: LANDING_PAGE_TITLE,
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com',
  },
  description: LANDING_HERO_META_DESCRIPTION,
  openGraph: {
    title: LANDING_PAGE_TITLE,
    description: LANDING_HERO_META_DESCRIPTION,
    url: 'https://www.nationalparksexplorerusa.com',
    siteName: 'TrailVerse',
    type: 'website',
    images: landingOg.openGraphImages,
  },
  twitter: {
    card: 'summary_large_image',
    title: LANDING_PAGE_TITLE,
    description: LANDING_HERO_META_DESCRIPTION,
    images: landingOg.twitterImages,
  },
};

async function getAllParks() {
  try {
    const response = await fetch(`${getApiBaseUrl()}/parks?all=true&nationalParksOnly=true&fields=parkCode,fullName,states,images`, {
      next: { revalidate: 86400 }
    });

    if (!response.ok) return [];

    const payload = await response.json();
    return payload?.data || [];
  } catch {
    return [];
  }
}

const featuredParkCodes = ['yell', 'yose', 'grca', 'zion', 'glac', 'acad'];

export default async function LandingPage() {
  const [allParks, popularBlogsData, landingTestimonials, landingDailyFeed] = await Promise.all([
    getAllParks(),
    getBlogPostsServer({ limit: 2, page: 1, sortBy: 'views' }),
    getLandingTestimonialsServer(3),
    getLandingDailyFeedServer(),
  ]);
  const popularBlogs = popularBlogsData?.data || [];
  const featuredParks = withNewParkSpotlight(
    featuredParkCodes
      .map((code) => allParks.find((park) => park.parkCode === code))
      .filter(Boolean),
    allParks
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main>
        <section aria-labelledby="landing-hero-title" className="public-shell">
          <PhotoRing />
          <div className="landing-hero__foot">
            <h1 id="landing-hero-title" className="tv-h1">
              <Headline text={LANDING_HERO_HEADLINE} soft={LANDING_HERO_HEADLINE_SOFT} />
            </h1>
            <div>
              <p className="tv-lead">{LANDING_HERO_SUBTITLE}</p>
              <LandingHeroCta />
            </div>
          </div>
        </section>

        <section className={LANDING_SECTION}>
          <div className="tv-head">
            <h2 className="tv-h2">
              Start exploring{' '}<br />
              <span className="tv-soft">iconic destinations.</span>
            </h2>
            <Link href="/explore" className="tv-more">
              View all 470+ parks and sites
              <IconGlyph name="ArrowRight" className="h-4 w-4" />
            </Link>
          </div>

          <LandingFeaturedParks parks={featuredParks} />
        </section>

        <LandingDailyFeedClient initialDailyFeed={landingDailyFeed} />

        <LandingPopularBlogsSection posts={popularBlogs} />

        <LandingPressMentions />

        <LandingTestimonialsClient limit={3} initialTestimonials={landingTestimonials} />
      </main>

      <Footer />
    </div>
  );
}
