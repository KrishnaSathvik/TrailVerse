'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  exploreParkHref,
  landingCopy,
  resultRankCopy,
  trailieHref,
  travelWindowLabel,
} from '@/lib/whereNext';

export default function WhereNextResult({
  pick,
  stats,
  photo = null,
  onChangePick,
  onParkClick,
  onTrailieClick,
}) {
  const matched = Boolean(pick?.parkCode);
  const name = pick?.canonicalName || pick?.displayName || pick?.rawInput;
  const windowLabel = travelWindowLabel(pick?.travelWindow);
  const rankLine = resultRankCopy({
    volumeTier: stats?.volumeTier,
    destinationCount: stats?.destinationCount,
    weeklyRank: stats?.weeklyRank,
    matched,
  });
  const explore = matched ? exploreParkHref(pick.canonicalName || name) : null;
  const trailie = matched ? trailieHref(pick.parkCode, pick.canonicalName || name) : null;
  const leaders = stats?.leaders || [];
  const showLeaders = leaders.length > 0;
  const othersCopy = landingCopy(stats?.volumeTier);

  return (
    <div className="where-next-result">
      {photo ? (
        <div className="tv-pic mb-6" style={{ aspectRatio: '16 / 9' }}>
          <Image src={photo.url} alt={photo.alt} fill sizes="(max-width: 1000px) 100vw, 66vw" />
        </div>
      ) : null}
      <p className="info-small mb-1">Your next destination</p>
      <h2 className="tv-h2">{name}</h2>
      <p className="info-lead mt-2">{windowLabel || 'Travel dates open'}</p>
      {matched && explore && trailie && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href={explore} onClick={onParkClick} className="tv-btn tv-btn--go">Explore {name.replace(/ National Park.*$/i, '')}</Link>
          <Link href={trailie} onClick={onTrailieClick} className="tv-btn">Plan with Trailie</Link>
        </div>
      )}
      <button type="button" onClick={onChangePick} className="tv-more mt-3">Pick a different destination</button>
      <section className="wn-community" aria-label="Community destination picks">
        <h3 className="tv-h3">From the community</h3>
        <p className="info-small mt-1">{rankLine}</p>
        {showLeaders ? (
          <ol>
            {leaders.map(row => (
              <li key={row.parkCode}>
                <span>{row.rank}. {row.name}</span>
                {row.count != null && <span>{row.count}</span>}
              </li>
            ))}
          </ol>
        ) : <p className="info-small mt-1">{othersCopy}</p>}
      </section>
    </div>
  );
}
