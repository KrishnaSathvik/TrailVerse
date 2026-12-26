import IconGlyph from '@/components/common/IconGlyph';
import { VOYAGEMICHIGAN_ABOUT_BODY, VOYAGEMICHIGAN_URL } from '@/data/pressMentions';
import { LANDING_SECTION } from '@/lib/landingLayout';

export default function LandingPressMentions() {
  return (
    <section className={LANDING_SECTION} aria-labelledby="featured-story-heading">
      <div className="tv-panel flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div>
          <h2 id="featured-story-heading" className="tv-h3">Featured in VoyageMichigan</h2>
          <p className="mt-2.5 max-w-[44rem] text-[1.0625rem] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {VOYAGEMICHIGAN_ABOUT_BODY}
          </p>
        </div>
        <a href={VOYAGEMICHIGAN_URL} target="_blank" rel="noopener noreferrer" className="tv-more shrink-0">
          Read the interview
          <IconGlyph name="ArrowRight" className="h-4 w-4" />
        </a>
      </div>
    </section>
  );
}
