import Link from 'next/link';
import { ArrowRight } from '@components/icons';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';

/** Trailie's offer to plan the parks picked. Copy scales with one to four parks. */
export default function CompareTrailie({ cta, href }) {
  return (
    <div className="tv-panel cmp-trailie">
      <TrailieAvatar className="cmp-trailie__face" />
      <h2 className="tv-h2">{cta.title}</h2>
      <p>{cta.subtitle}</p>
      <Link href={href} className="tv-btn tv-btn--go">
        {cta.buttonCompact ? (
          <>
            <span className="sm:hidden">{cta.buttonCompact}</span>
            <span className="hidden sm:inline">{cta.button}</span>
          </>
        ) : (
          cta.button
        )}
        <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" aria-hidden /></span>
      </Link>
    </div>
  );
}
