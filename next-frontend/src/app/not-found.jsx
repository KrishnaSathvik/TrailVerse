"use client";

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import { Compass, Home, Map, Mountain } from '@components/icons';

const HELP_LINKS = [
  { title: 'Popular Parks', description: 'Explore our most visited destinations', link: '/explore', Icon: Mountain, color: 'var(--icon-nature)' },
  { title: 'Trailie', description: 'Get personalized recommendations', link: '/plan-ai', Icon: Compass, color: 'var(--icon-discovery)' },
  { title: 'Park Map', description: 'Find parks near you', link: '/map', Icon: Map, color: 'var(--icon-travel)' },
];

const NotFound = () => {
  const { isAuthenticated } = useAuth();

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: '404 - Page Not Found',
    description: 'The page you are looking for could not be found.',
    url: 'https://www.nationalparksexplorerusa.com/404',
    mainEntity: {
      '@type': 'Thing',
      name: 'TrailVerse',
      description: 'Explore America\'s 470+ Parks & Sites'
    }
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <Header />

      <main className="public-shell">
        <section className="tv-section">
          <p className="tv-eyebrow">
            <Mountain className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
            Page Not Found
          </p>
          <h1 className="tv-h1">404</h1>
          <h2 className="tv-h1 tv-soft">Lost in the Wilderness?</h2>
          <p className="tv-lead mt-6">
            The trail you&apos;re looking for seems to have disappeared.
            Don&apos;t worry—every explorer gets lost sometimes. Let&apos;s get you back on track.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-2">
            <Link href="/" className="tv-btn tv-btn--go">
              <Home className="h-5 w-5" aria-hidden="true" />
              Go Home
            </Link>
            {isAuthenticated ? (
              <Link href="/explore" className="tv-more">
                <Compass className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                Explore Parks
              </Link>
            ) : (
              <Link href="/signup" className="tv-more">
                <Compass className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                Get Started
              </Link>
            )}
          </div>
        </section>

        <section className="tv-section tv-duo">
          <div className="mb-6">
            <h3 className="tv-h3">Need Help Finding Your Way?</h3>
            <p className="mt-2 max-w-[34rem]" style={{ color: 'var(--text-tertiary)' }}>
              Check out our most popular destinations or plan your next adventure with Trailie.
            </p>
          </div>
          <div>
            {HELP_LINKS.map(({ Icon, color, ...item }) => (
              <Link
                key={item.link}
                href={item.link}
                className="group grid gap-x-8 gap-y-1 border-t py-5 sm:grid-cols-2"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="h-5 w-5" style={{ color }} aria-hidden="true" />
                  <h4 className="text-lg font-medium group-hover:underline group-hover:underline-offset-4" style={{ color: 'var(--link)' }}>
                    {item.title}
                  </h4>
                </div>
                <p style={{ color: 'var(--text-tertiary)' }}>{item.description}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

export default NotFound;
