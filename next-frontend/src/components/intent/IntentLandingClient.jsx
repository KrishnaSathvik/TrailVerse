'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle, ChevronDown } from '@components/icons';
import Headline from '@/components/common/Headline';
import PageTop from '@/components/common/PageTop';
import ReturnNavLink from '@/components/common/ReturnNavLink';
import ShareButtons from '@/components/common/ShareButtons';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import { InfoSection } from '@/components/info/InfoLayout';
import IntentTopMatches from '@/components/intent/IntentTopMatches';
import { getIntentLandingByPath } from '@/data/intentLandings';
import { buildIntentPlanAiHref } from '@/lib/intentPlanAi';
import { getIntentPlanCta } from '@/lib/intentPlanCta';
import { parkToSlug } from '@/utils/parkSlug';
import { rememberReturnPath, sanitizeFromPath } from '@/lib/returnNavigation';
import { useRecalledReturnPath } from '@/hooks/useReturnNavigation';

/** "Best National Parks" in black, the topic itself in gray. */
function softEnding(title) {
  return title.match(/(?:for .+|to Visit .+|\(.+\)|National Parks)$/)?.[0];
}

export default function IntentLandingClient(props) {
  return (
    <Suspense fallback={<IntentLandingContent {...props} returnFrom={null} />}>
      <IntentLandingWithNavigation {...props} />
    </Suspense>
  );
}

function IntentLandingWithNavigation(props) {
  const searchParams = useSearchParams();
  const recalled = useRecalledReturnPath(usePathname());
  return (
    <IntentLandingContent
      {...props}
      returnFrom={sanitizeFromPath(searchParams.get('from')) || recalled}
    />
  );
}

/** Trailie panel beside the parks; stays in view while the list scrolls on desktop. */
function TopicPlanPanel({ landing }) {
  const planCta = getIntentPlanCta(landing);
  return (
    <section className="tv-panel topic-ask" aria-labelledby="trailie-planning-cta-heading">
      <TrailieAvatar className="!mt-0 mb-4 !h-[52px] !w-[52px] !ring-0" />
      <div>
        <h2 id="trailie-planning-cta-heading" className="tv-h3">{planCta.title}</h2>
        <p className="info-small mt-2">{planCta.body}</p>
        <Link href={buildIntentPlanAiHref(landing.path)} className="tv-btn tv-btn--go mt-5 max-w-full">
          {planCta.planLabel}
        </Link>
        <div className="mt-2 flex flex-wrap gap-x-6">
          <Link href="/compare" className="tv-more">{planCta.compareLabel}</Link>
          <Link href="/explore" className="tv-more">Explore parks</Link>
        </div>
      </div>
    </section>
  );
}

/** Editorial pick: "Yosemite, California" with the state in gray, then why it fits. */
function Standout({ item, returnFrom }) {
  const href = `/parks/${parkToSlug(item.fullName)}`;
  const comma = item.label.lastIndexOf(', ');
  return (
    <li className="info-row">
      <div className="flex items-start gap-3">
        <CheckCircle className="mt-1 h-5 w-5" style={{ color: 'var(--icon-nature)' }} weight="fill" aria-hidden="true" />
        <Link
          href={href}
          onClick={() => rememberReturnPath(href, returnFrom)}
          className="tv-h3 min-w-0 underline-offset-4 hover:underline"
        >
          <Headline text={item.label} soft={comma > 0 ? item.label.slice(comma + 1) : undefined} />
        </Link>
      </div>
      <p className="info-text">{item.description}</p>
    </li>
  );
}

function IntentLandingContent({ landing, canonicalUrl, children, returnFrom }) {
  const relatedLandings = (landing.relatedLinks ?? [])
    .map((link) => getIntentLandingByPath(link.href))
    .filter(Boolean);

  return (
    <article>
      <PageTop
        title={landing.title}
        soft={softEnding(landing.title)}
        eyebrow={landing.category}
        description={landing.metaDescription}
        back={(
          <ReturnNavLink
            defaultHref="/guides"
            defaultLabel="All planning guides"
            className="mb-3 flex min-h-11 w-fit items-center gap-2 text-[0.9375rem] font-medium hover:underline"
            style={{ color: 'var(--text-tertiary)' }}
          />
        )}
        actions={canonicalUrl ? (
          <ShareButtons
            url={canonicalUrl}
            title={landing.title}
            description={landing.metaDescription}
            type="article"
            showPrint={false}
          />
        ) : null}
      />

      <div className="public-shell tv-duo">
        <div className="topic-rail">
          {landing.quickAnswer ? (
            <div id="quick-answer" className="scroll-mt-28">
              <p className="info-small mb-1.5">Quick answer</p>
              <p className="text-[1.1875rem] leading-normal" style={{ color: 'var(--text-primary)' }}>
                {landing.quickAnswer}
              </p>
            </div>
          ) : null}
          {landing.intro ? <p className="info-text">{landing.intro}</p> : null}
          <TopicPlanPanel landing={landing} />
        </div>

        <div className="min-w-0">
          {landing.standouts?.length > 0 ? (
            <section id="standouts" className="info-chapter">
              <h2 className="info-h2">The standouts</h2>
              <ul className="info-rows">
                {landing.standouts.map((item) => (
                  <Standout key={item.parkCode} item={item} returnFrom={returnFrom} />
                ))}
              </ul>
            </section>
          ) : null}

          <section id="ranked-parks" className="info-chapter">
            <h2 className="info-h2">Top matches</h2>
            <p className="info-lead">
              Sorted by how well each park fits this trip type — scenic views, pace, season, terrain, and
              other traits from official NPS descriptions and activities. The summary under each name
              highlights what earned its spot so you can compare finalists quickly.
            </p>
            {children ?? (
              <IntentTopMatches landing={landing} initialParks={[]} fromPath={returnFrom} />
            )}
          </section>
        </div>
      </div>

      <div className="pb-8 pt-10 lg:pt-14">
        {landing.faq?.length > 0 && (
          <InfoSection id="faq" title="Frequently asked questions" soft="questions">
            {landing.faq.map((item) => (
              <details key={item.q} className="info-q">
                <summary>
                  {item.q}
                  <ChevronDown className="h-5 w-5" />
                </summary>
                <p className="info-q__answer info-text">{item.a}</p>
              </details>
            ))}
          </InfoSection>
        )}

        {relatedLandings.length > 0 && (
          <InfoSection id="related-searches" title="Related searches">
            <div className="info-rows">
              {relatedLandings.map((related) => (
                <Link key={related.path} href={related.path} className="info-row group">
                  <h3 className="tv-h3">{related.title}</h3>
                  <span>
                    <span className="info-text block">{related.hubExcerpt ?? related.metaDescription}</span>
                    <span className="tv-more group-hover:underline">
                      See ranked parks
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </InfoSection>
        )}
      </div>
    </article>
  );
}
