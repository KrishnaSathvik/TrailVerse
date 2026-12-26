import { Suspense } from 'react';
import NewsletterSignupSlot from './NewsletterSignupSlot';

export default function NewsletterLanding() {
  return (
    <section id="newsletter" className="tv-panel scroll-mt-24" aria-labelledby="newsletter-heading">
      <h2 id="newsletter-heading" className="tv-h3">More ideas for your next trip</h2>
      <p className="info-small mb-5 mt-2">Join the Where Next? list for timely destinations, useful travel updates, and practical trip ideas.</p>
      <Suspense fallback={null}><NewsletterSignupSlot /></Suspense>
      <p className="info-small mt-5 border-t pt-4" style={{ borderColor: 'var(--border)' }}>Your destination pick and email signup are separate. Picking a place never subscribes you.</p>
    </section>
  );
}
