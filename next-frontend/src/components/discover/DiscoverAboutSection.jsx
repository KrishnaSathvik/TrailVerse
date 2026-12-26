'use client';

import { ExternalLink, MapPin } from '@components/icons';
import DiscoverMediaCard from './DiscoverMediaCard';
import ExpandableDescription from './ExpandableDescription';

function filterSnippets(snippets = []) {
  return snippets.filter((snippet) => {
    const text = (snippet.description || snippet.excerpt || '').trim();
    return text.length >= 20;
  });
}

export default function DiscoverAboutSection({ about }) {
  if (!about) return null;

  const snippets = filterSnippets(about.snippets);
  const hasSummary = Boolean(about.summary?.trim());
  const hasSnippets = snippets.length > 0;

  if (!hasSummary && !hasSnippets) return null;

  return (
    <section className="tv-section">
      <div className="max-w-[47rem]">
        <h2 className="tv-h2 mb-4">{about.title}</h2>
        {hasSummary && (
          <ExpandableDescription
            text={about.summary}
            collapsedLines={5}
            className="text-[1.0625rem] leading-relaxed whitespace-pre-line"
          />
        )}
      </div>

      {hasSnippets && (
        <div className="tv-grid tv-grid--3 mt-8 min-[1000px]:mt-10">
          {snippets.map((snippet) => (
            <DiscoverMediaCard
              key={`${snippet.title}-${snippet.parkCode}`}
              image={snippet.image}
              imageAlt={snippet.imageAlt}
              title={snippet.title}
              meta={snippet.parkName && (
                <span className="flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                  {snippet.parkName}
                </span>
              )}
            >
              <div className="mt-2">
                <ExpandableDescription
                  text={snippet.description || snippet.excerpt}
                  collapsedLines={4}
                  className="text-[0.9375rem] leading-relaxed whitespace-pre-line"
                />
              </div>
              {snippet.url && (
                <a href={snippet.url} target="_blank" rel="noopener noreferrer" className="tv-more text-[0.9375rem]">
                  View on NPS.gov
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </DiscoverMediaCard>
          ))}
        </div>
      )}
    </section>
  );
}
