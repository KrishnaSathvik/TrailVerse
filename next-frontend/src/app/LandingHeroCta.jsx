'use client';

import Link from 'next/link';
import IconGlyph from '@/components/common/IconGlyph';
import { logCtaClick } from '@/utils/analytics';
import { LANDING_HERO_DEMO_CTA, LANDING_HERO_PRIMARY_CTA } from '@/lib/landingHeroCopy';

function TrackedLink({ href, ctaId, label, className, style, surface = 'homepage_hero', children }) {
  return (
    <Link
      href={href}
      className={className}
      style={style}
      onClick={() => logCtaClick({
        ctaId,
        label,
        surface,
        destination: href,
      })}
    >
      {children}
    </Link>
  );
}

export default function LandingHeroCta() {
  return (
    <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
      <TrackedLink
        href="/plan-ai"
        ctaId="hero_plan_trailie"
        label={LANDING_HERO_PRIMARY_CTA}
        className="tv-btn tv-btn--go justify-between"
      >
        <span className="inline-flex items-center gap-2.5">
          <IconGlyph name="Sparkles" className="h-5 w-5" />
          {LANDING_HERO_PRIMARY_CTA}
        </span>
        <span className="tv-btn__arrow"><IconGlyph name="ArrowRight" className="h-5 w-5" /></span>
      </TrackedLink>
      <TrackedLink
        href="/trailie-demo"
        ctaId="hero_view_trailie_demo"
        label={LANDING_HERO_DEMO_CTA}
        className="tv-btn"
      >
        <IconGlyph name="Play" className="h-4 w-4" style={{ color: 'var(--icon-trailie)' }} />
        {LANDING_HERO_DEMO_CTA}
      </TrackedLink>
    </div>
  );
}
