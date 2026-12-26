'use client';

import { ExternalLink } from '@components/icons';
import OptimizedImage from '@/components/common/OptimizedImage';
import DiscoverMediaCard from './DiscoverMediaCard';
import ExpandableDescription from './ExpandableDescription';

function contentSections(guide) {
  return (guide.sections || []).filter((section) => section.paragraphs?.length > 0);
}

export default function DiscoverNpsGuideSection({ guide }) {
  if (!guide) return null;

  const sections = contentSections(guide);
  const bodyText = (guide?.body || guide?.summary || '').trim();
  const hasSections = sections.length > 0;
  const hasBody = bodyText.length >= 40;
  const related = guide.youMightAlsoLike || [];
  const hasRelated = related.length > 0;
  const video = guide.video || null;
  const videoSrc = video?.sources?.find((s) => s?.url)?.url || null;
  const videoPoster = video?.poster || guide.image || null;
  const hasMainContent = guide.url && (hasSections || hasBody);

  if (!hasMainContent && !hasRelated) return null;

  return (
    <>
      {hasMainContent && (
        <section className="tv-section tv-duo">
          <div>
            {videoSrc ? (
              <video controls preload="metadata" poster={videoPoster || undefined} className="mb-4 h-auto w-full rounded-[20px]">
                <source src={videoSrc} type="video/mp4" />
              </video>
            ) : (
              guide.image && (
                <div className="tv-pic mb-4 aspect-[3/2]">
                  <OptimizedImage src={guide.image} alt={guide.imageAlt || guide.title} className="h-full w-full" />
                </div>
              )
            )}
            <p className="browse-note mb-4">From NPS.gov</p>
          </div>
          <div className="min-w-0">
            {hasSections ? (
              <div className="space-y-8">
                {sections.map((section) => (
                  <div key={section.heading || section.paragraphs[0]?.slice(0, 40)}>
                    {section.heading && <h2 className="tv-h3 mb-2">{section.heading}</h2>}
                    {section.paragraphs.map((paragraph) => (
                      <p
                        key={paragraph.slice(0, 48)}
                        className="mb-3 text-[1.0625rem] leading-relaxed last:mb-0"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <ExpandableDescription
                text={bodyText}
                collapsedChars={1200}
                className="text-[1.0625rem] leading-relaxed whitespace-pre-line"
              />
            )}
            <a href={guide.url} target="_blank" rel="noopener noreferrer" className="tv-more mt-3">
              View on NPS.gov
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {hasRelated && (
        <section className="tv-section">
          <div className="mb-6 min-[1000px]:mb-9">
            <h2 className="tv-h2">You might also like</h2>
            <p className="tv-lead mt-3">Related stories and places from NPS.gov, same as the official app.</p>
          </div>
          <div className="browse-related">
            {related.map((item) => (
              <DiscoverMediaCard
                key={item.url}
                href={item.url}
                external
                image={item.image}
                imageAlt={item.imageAlt}
                title={item.title}
                meta={item.type && <span className="capitalize">{item.type}</span>}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
