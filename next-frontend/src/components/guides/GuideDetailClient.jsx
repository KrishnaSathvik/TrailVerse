'use client';

import Link from 'next/link';
import ArticleContents from '@/components/blog/ArticleContents';
import Headline from '@/components/common/Headline';
import ShareButtons from '@/components/common/ShareButtons';
import TrailiePlanningCta from '@/components/plan-ai/TrailiePlanningCta';
import GuideCard from '@/components/guides/GuideCard';
import { getGuideBySlug } from '@/data/guides';
import { getGuidePlanCta } from '@/lib/guidePlanCta';
import { ArrowLeft, ChevronDown } from '@components/icons';
import '@/styles/blog-prose.css';

function toSectionId(section) {
  if (section.id) return section.id;
  return section.heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function GuideTable({ table }) {
  if (!table) return null;
  const stacks = table.headers.length > 2;

  return (
    <div className="blog-table-wrap">
      <table className={stacks ? 'blog-table-stack' : 'blog-table-scroll'}>
        <thead>
          <tr>
            {table.headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} data-label={stacks ? table.headers[cellIndex] : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GuideSection({ section }) {
  return (
    <>
      <h2 id={toSectionId(section)}>
        <Headline text={section.heading} />
      </h2>
      {section.paragraphs?.map((paragraph) => (
        <p key={paragraph.slice(0, 48)}>{paragraph}</p>
      ))}
      {section.bullets?.length > 0 && (
        <ul>
          {section.bullets.map((item) => (
            <li key={item.slice(0, 48)}>{item}</li>
          ))}
        </ul>
      )}
      <GuideTable table={section.table} />
    </>
  );
}

export default function GuideDetailClient({ guide, canonicalUrl }) {
  const relatedGuides = (guide.relatedSlugs || [])
    .map((slug) => getGuideBySlug(slug))
    .filter(Boolean);
  const planCta = getGuidePlanCta(guide);
  const hasFaq = guide.faq?.length > 0;
  const contents = [
    ...guide.sections.map((section) => ({ id: toSectionId(section), label: section.heading })),
    ...(hasFaq ? [{ id: 'faq', label: 'Frequently asked questions' }] : []),
  ];

  return (
    <article className="public-shell">
      <header className="article-top">
        <Link href="/guides" className="article-back">
          <ArrowLeft className="h-4 w-4" />
          All planning guides
        </Link>

        <h1 className="tv-h1 tv-h1--text">
          <Headline text={guide.title} />
        </h1>

        <div className="tv-duo article-top__row">
          {guide.metaDescription ? <p className="article-deck">{guide.metaDescription}</p> : null}

          <div className="article-by">
            <ul>
              {guide.category ? <li className="font-medium" style={{ color: 'var(--text-primary)' }}>{guide.category}</li> : null}
              <li>Planning guide · TrailVerse</li>
            </ul>
            {canonicalUrl ? (
              <div className="shrink-0">
                <ShareButtons
                  url={canonicalUrl}
                  title={guide.title}
                  description={guide.metaDescription}
                  type="article"
                  showPrint={false}
                />
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="tv-duo border-t border-[var(--border)] pt-8 lg:pt-12">
        <ArticleContents items={contents} />

        <div className="article-main min-w-0">
          <div id="quick-answer" className="guide-answer">
            <p style={{ color: 'var(--text-tertiary)' }}>Quick answer</p>
            <p>{guide.quickAnswer}</p>
          </div>

          <TrailiePlanningCta
            title={planCta.title}
            body={planCta.body}
            planLabel={planCta.planLabel}
            compareLabel={planCta.compareLabel}
            compareHref={planCta.compareHref}
          />

          <div className="blog-prose guide-prose">
            {guide.sections.map((section) => (
              <GuideSection key={section.heading} section={section} />
            ))}

            {hasFaq && (
              <>
                <h2 id="faq">Frequently asked questions</h2>
                <div className="guide-faq">
                  {guide.faq.map((item) => (
                    <details key={item.q}>
                      <summary>
                        {item.q}
                        <ChevronDown className="h-5 w-5" aria-hidden="true" />
                      </summary>
                      <p>{item.a}</p>
                    </details>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {relatedGuides.length > 0 && (
        <section className="tv-section">
          <div className="tv-head">
            <h2 className="tv-h2">Related <span className="tv-soft">guides</span></h2>
          </div>
          <div className={`tv-grid ${relatedGuides.length === 4 ? 'tv-grid--4' : 'tv-grid--3'}`}>
            {relatedGuides.map((related) => (
              <GuideCard key={related.slug} guide={related} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
