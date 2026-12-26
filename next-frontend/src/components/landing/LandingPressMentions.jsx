import IconGlyph from '@/components/common/IconGlyph';
import { VOYAGEMICHIGAN_ABOUT_BODY, VOYAGEMICHIGAN_URL } from '@/data/pressMentions';
import { LANDING_SECTION } from '@/lib/landingLayout';

export default function LandingPressMentions() {
  return (
    <section className={LANDING_SECTION} aria-labelledby="featured-story-heading">
      <div className="tv-panel grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
        <h2 id="featured-story-heading" className="tv-h3">Featured in VoyageMichigan</h2>
        <div>
          <p className="max-w-[44rem] text-[1.0625rem] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {VOYAGEMICHIGAN_ABOUT_BODY}
          </p>
          <a href={VOYAGEMICHIGAN_URL} target="_blank" rel="noopener noreferrer" className="tv-more mt-3">
            Read the interview
            <IconGlyph name="ArrowRight" className="h-4 w-4" />
          </a>
        </div>
      </div>
    </section>
  );
}
