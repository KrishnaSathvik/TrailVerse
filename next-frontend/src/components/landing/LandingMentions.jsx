import IconGlyph from '@/components/common/IconGlyph';
import { LANDING_MENTIONS } from '@/data/pressMentions';
import { LANDING_SECTION } from '@/lib/landingLayout';

export default function LandingMentions() {
  return (
    <section className={LANDING_SECTION} aria-labelledby="landing-mentions-heading">
      <div className="tv-head">
        <h2 id="landing-mentions-heading" className="tv-h2">
          Who&apos;s talking{' '}<br />
          <span className="tv-soft">about TrailVerse.</span>
        </h2>
      </div>

      <ul className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        {LANDING_MENTIONS.map(({ name, detail, quote, text, url, linkLabel }) => (
          <li key={name} className="tv-panel flex h-full flex-col gap-5">
            <div>
              <h3 className="tv-h3">{name}</h3>
              <p className="mt-1 text-sm" style={{ color: 'var(--text-tertiary)' }}>{detail}</p>
            </div>
            {quote ? (
              <blockquote cite={url} className="flex-1 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                &ldquo;{quote}&rdquo;
              </blockquote>
            ) : (
              <p className="flex-1 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{text}</p>
            )}
            <a href={url} target="_blank" rel="noopener noreferrer" className="tv-more self-start">
              {linkLabel}
              <IconGlyph name="ArrowRight" className="h-4 w-4" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
