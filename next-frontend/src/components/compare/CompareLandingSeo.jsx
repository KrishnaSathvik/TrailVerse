import Link from 'next/link';
import PageTop from '@/components/common/PageTop';
import { COMPARE_LANDINGS } from '@/data/compareLandings';

/** Headline and intro of a ready-made pair, e.g. /compare/zion-vs-bryce */
export function CompareLandingTop({ landing }) {
  return (
    <PageTop
      title={landing.headline}
      soft={landing.headline.slice(landing.headline.indexOf('vs '))}
      description={landing.intro}
    />
  );
}

/** Under the comparison: what it covers and the other ready-made pairs. */
export function CompareLandingMore({ landing }) {
  return (
    <section className="public-shell cmp-more">
      <h2 className="tv-h3">More popular comparisons</h2>
      <div>
        <ul>
          {COMPARE_LANDINGS.filter((item) => item.slug !== landing.slug).map((item) => (
            <li key={item.slug}><Link href={`/compare/${item.slug}`}>{item.label}</Link></li>
          ))}
          <li><Link href="/compare" className="cmp-more__all">Compare any parks</Link></li>
        </ul>
        <p>
          Compare entrance fees, parking, crowd levels, weather, and top activities side by side — then plan the winner with Trailie.
        </p>
      </div>
    </section>
  );
}
