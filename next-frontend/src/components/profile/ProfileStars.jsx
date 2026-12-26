import { Star } from '@components/icons';

export default function ProfileStars({ rating }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className="h-4 w-4"
          weight={star <= rating ? 'fill' : 'regular'}
          style={{ color: star <= rating ? 'var(--icon-travel)' : 'var(--border-hover)' }}
        />
      ))}
    </span>
  );
}
