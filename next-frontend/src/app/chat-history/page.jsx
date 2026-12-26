'use client';

import Link from 'next/link';
import Footer from '@/components/common/Footer';
import Header from '@/components/common/Header';
import PageTop from '@/components/common/PageTop';
import MyTrips from '@/components/my-trips/MyTrips';
import { useAuth } from '@/context/AuthContext';

export default function MyTripsPage() {
  const { user, loading, isAuthenticated } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Header />
      <main className="public-shell shell-read flex-1 pb-16">
        {loading ? <p role="status" className="profile-wait">Loading your trips…</p> : !isAuthenticated || !user ? (
          <PageTop
            shell={false}
            read
            title="My Trips"
            description="Sign in to see your trips and conversations with Trailie."
            actions={<Link href="/login?redirect=%2Fchat-history" className="tv-btn tv-btn--go">Sign in</Link>}
          />
        ) : <MyTrips key={user._id || user.id} />}
      </main>
      <Footer />
    </div>
  );
}
