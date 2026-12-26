import IconGlyph from '@/components/common/IconGlyph';
import { VOYAGEMICHIGAN_ABOUT_BODY, VOYAGEMICHIGAN_URL } from '@/data/pressMentions';

export default function FeaturedStoryCard({ headingId = 'featured-story-heading' }) {
  return (
    <div className="tv-panel flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
      <div>
        <h2 id={headingId} className="tv-h3">
          Featured in VoyageMichigan
        </h2>
        <p className="mt-2.5 text-[1.0625rem] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {VOYAGEMICHIGAN_ABOUT_BODY}
        </p>
      </div>
      <a href={VOYAGEMICHIGAN_URL} target="_blank" rel="noopener noreferrer" className="tv-more shrink-0">
        Read the interview
        <IconGlyph name="ArrowRight" className="h-4 w-4" />
      </a>
    </div>
  );
}
