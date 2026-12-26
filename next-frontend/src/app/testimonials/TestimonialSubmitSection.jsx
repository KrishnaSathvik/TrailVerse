'use client';

import { useState } from 'react';
import { useToast } from '@/context/ToastContext';
import TestimonialForm from '@/components/testimonials/TestimonialForm';
import { logEvent } from '@/utils/analytics';

export default function TestimonialSubmitSection() {
  const { showToast } = useToast();
  const [formKey, setFormKey] = useState(0);

  const handleSubmitSuccess = () => {
    logEvent('Testimonial', 'submit_success', 'public_page');
    setFormKey((k) => k + 1);
    showToast(
      'Thank you! Your review will be checked before it appears on this page.',
      'success'
    );
  };

  return (
    <section id="submit-testimonial" className="public-shell tv-duo info-part mt-6">
      <div>
        <h2 className="info-h2">
          Have a TrailVerse story <span className="tv-soft">to share?</span>
        </h2>
        <p className="info-lead">
          Name, star rating, and a short write-up — that&apos;s all we need.
        </p>
      </div>
      <div className="min-w-0">
        <details className="info-share">
          <summary className="tv-btn">Share your story</summary>
          <div className="mt-6">
            <TestimonialForm key={formKey} onSuccess={handleSubmitSuccess} resetOnSuccess />
          </div>
        </details>
        <p className="info-small mt-5">
          Have an account? You can also manage reviews from your{' '}
          <a href="/profile">profile</a>.
        </p>
      </div>
    </section>
  );
}
