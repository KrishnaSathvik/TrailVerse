import TestimonialBadge from './TestimonialBadge.jsx';

function StarRating({ rating }) {
  const value = Math.min(5, Math.max(0, Number(rating) || 0));
  const stars = '★★★★★'.slice(0, value) + '☆☆☆☆☆'.slice(0, 5 - value);
  return (
    <div className="text-lg leading-none" style={{ color: 'var(--icon-travel)' }} aria-label={`${value} out of 5 stars`}>
      {stars}
    </div>
  );
}

function TestimonialStaticCard({ testimonial }) {
  return (
    <article className="tv-panel flex h-full flex-col gap-5 break-words">
      <StarRating rating={testimonial.rating} />
      <blockquote className="flex-1 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        &quot;{testimonial.content}&quot;
      </blockquote>
      <footer className="info-small">
        <cite className="not-italic">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{testimonial.name}</span>
          {testimonial.role && testimonial.role !== 'Park Explorer' ? (
            <span className="block">{testimonial.role}</span>
          ) : null}
        </cite>
        {testimonial.parkName ? <p>{testimonial.parkName}</p> : null}
        {/^https?:\/\//i.test(testimonial.sourceUrl || '') && (
          <a href={testimonial.sourceUrl} target="_blank" rel="noopener noreferrer" className="flex w-fit min-h-11 items-center">
            {testimonial.sourceLabel || 'View source'}
          </a>
        )}
        <TestimonialBadge testimonial={testimonial} />
      </footer>
    </article>
  );
}

/**
 * Crawler-visible testimonial grid (server-rendered).
 */
export default function TestimonialsServerList({ testimonials = [], error = false }) {
  if (!testimonials.length) {
    return (
      <section className="public-shell" aria-labelledby="testimonials-empty">
        <p id="testimonials-empty" className="info-lead">
          {error ? 'Traveler stories are temporarily unavailable. Please try again later.' : 'No approved traveler stories have been published yet. Check back for stories from the community.'}
        </p>
      </section>
    );
  }

  return (
    <section className="public-shell" aria-labelledby="testimonials-list-heading">
      <h2 id="testimonials-list-heading" className="sr-only">
        Published traveler reviews
      </h2>
      <ul className="tv-grid tv-grid--3 !gap-4 lg:!gap-6">
        {testimonials.map((testimonial) => (
          <li key={testimonial._id}>
            <TestimonialStaticCard testimonial={testimonial} />
          </li>
        ))}
      </ul>
    </section>
  );
}
