'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, X } from '@components/icons';
import DotSpinner from '@/components/common/DotSpinner';
import PublicPageHero from '@/components/common/PublicPageHero';
import { useDebounce } from '@/hooks/useDebounce';
import npsApi from '@/services/npsApi';
import {
  fetchWhereNextMe,
  fetchWhereNextStats,
  patchWhereNextWindow,
  submitWhereNextPick,
} from '@/services/whereNextService';
import {
  TRAVEL_WINDOWS,
  getWhereNextSessionId,
  landingCopy,
  resolveWhereNextSource,
  returningStep,
} from '@/lib/whereNext';
import { logWhereNext } from '@/utils/analytics';
import WhereNextResult from '@/components/where-next/WhereNextResult';

function pickLabel(pick) {
  return (pick?.canonicalName || pick?.displayName || pick?.rawInput || '').trim();
}

export default function WhereNextClient({ children }) {
  const searchParams = useSearchParams();
  const inputRef = useRef(null);
  const [step, setStep] = useState('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [pick, setPick] = useState(null);
  const [stats, setStats] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState(null);

  const trimmed = query.trim();
  const debouncedQuery = useDebounce(trimmed, 300);
  const getSource = useCallback(
    () => resolveWhereNextSource(
      searchParams,
      typeof document !== 'undefined' ? document.referrer : ''
    ),
    [searchParams]
  );
  const selectedName = pickLabel(pick);
  const queryIsSelectedPick = Boolean(
    selectedName && trimmed.toLowerCase() === selectedName.toLowerCase()
  );
  const showSuggestions = Boolean(trimmed) && !queryIsSelectedPick;

  useEffect(() => {
    const source = getSource();
    logWhereNext('where_next_view', { source });
    const sessionId = getWhereNextSessionId();
    Promise.all([
      fetchWhereNextMe(sessionId).catch(() => null),
      fetchWhereNextStats().catch(() => null),
    ]).then(([me, publicStats]) => {
      if (me?.pick) {
        setPick(me.pick);
        setStats(me.stats);
        setQuery(pickLabel(me.pick));
        setStep(returningStep(me.pick));
        return;
      }
      if (publicStats?.stats) setStats(publicStats.stats);
    });
  }, [getSource]);

  useEffect(() => {
    if (!showSuggestions || debouncedQuery.length < 2) {
      setResults([]);
      setSearchLoading(false);
      return undefined;
    }

    let cancelled = false;
    setSearchLoading(true);
    logWhereNext('where_next_search_query', {
      source: getSource(),
      queryLength: debouncedQuery.length,
    });
    npsApi
      .searchParks(debouncedQuery, null, 8)
      .then(({ parks }) => {
        if (!cancelled) setResults(parks || []);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearchLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, getSource, showSuggestions]);

  // Photo for the result page. The pick itself has none, so it comes from the park record.
  const pickedParkCode = pick?.parkCode || null;
  useEffect(() => {
    setPhoto(null);
    if (step !== 'result' || !pickedParkCode) return undefined;
    let cancelled = false;
    npsApi
      .getParkByCode(pickedParkCode)
      .then((park) => {
        const image = park?.images?.[0];
        if (!cancelled && image?.url) setPhoto({ url: image.url, alt: image.altText || '' });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [step, pickedParkCode]);

  const persistPick = useCallback(async ({ rawInput, parkCode }) => {
    setSaving(true);
    setError('');
    const source = getSource();
    try {
      const sessionId = getWhereNextSessionId();
      const data = await submitWhereNextPick({
        sessionId,
        rawInput,
        parkCode,
        source,
      });
      setPick(data.pick);
      setStats(data.stats);
      logWhereNext('where_next_destination_selected', {
        source,
        matched: Boolean(data.pick?.parkCode),
        parkCode: data.pick?.parkCode || null,
      });
      if (data.changed) {
        logWhereNext('where_next_destination_changed', {
          source,
          parkCode: data.pick?.parkCode || null,
        });
      }
      logWhereNext(
        data.pick?.parkCode ? 'where_next_destination_matched' : 'where_next_destination_unmatched',
        { source, parkCode: data.pick?.parkCode || null, matched: Boolean(data.pick?.parkCode) }
      );
      setQuery(pickLabel(data.pick) || rawInput);
      setResults([]);
      setStep('when');
    } catch (err) {
      setError(err.message || 'Unable to save destination');
    } finally {
      setSaving(false);
    }
  }, [getSource]);

  const saveWindow = async (travelWindow) => {
    setSaving(true);
    setError('');
    try {
      const sessionId = getWhereNextSessionId();
      const data = await patchWhereNextWindow({ sessionId, travelWindow });
      setPick(data.pick);
      setStats(data.stats);
      if (travelWindow) {
        logWhereNext('where_next_when_selected', {
          source: getSource(),
          travelWindow,
          parkCode: data.pick?.parkCode || null,
        });
      }
      setStep('result');
    } catch (err) {
      setError(err.message || 'Unable to save');
    } finally {
      setSaving(false);
    }
  };

  const displayName = selectedName;

  return (
    <main className="info-main">
      <PublicPageHero read eyebrow="Trip Finder" icon="Compass" iconColor="var(--icon-discovery)" title="Where Next?" soft="Next?" description="A place you’ve been dreaming of. A trip you haven’t planned yet. Start here." />
      <div className="public-shell"><div className="tv-read wn">
        <section className="min-w-0" aria-label="Choose your next destination">
          {step === 'search' && (
            <>
              <h2 id="destination-heading" className="tv-h2">
                Where would you love <span className="tv-soft">to go?</span>
              </h2>
              <p className="info-lead mt-3">Pick one destination. Add a season if you have one in mind.</p>
              <div className="relative min-w-0">
                <label className="wn-search">
                  <Search size={24} className="shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onFocus={() => logWhereNext('where_next_search_started', { source: getSource() })}
                    placeholder="Search any destination..."
                    className="min-w-0"
                    autoComplete="off"
                    enterKeyHint="search"
                    aria-label="Search any destination"
                  />
                  {trimmed ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setResults([]);
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                    >
                      <X size={20} />
                    </button>
                  ) : null}
                </label>

                {showSuggestions ? (
                  <div className="wn-list">
                    {searchLoading ? (
                      <div className="flex justify-center py-6">
                        <DotSpinner />
                      </div>
                    ) : null}
                    {results.map((park) => (
                      <button
                        key={park.parkCode}
                        type="button"
                        disabled={saving}
                        onClick={() => persistPick({
                          rawInput: park.fullName,
                          parkCode: park.parkCode,
                        })}
                      >
                        {park.fullName}
                        <span>{[park.states, park.designation].filter(Boolean).join(' · ')}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => persistPick({ rawInput: trimmed })}
                    >
                      Choose “{trimmed}”
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          )}

          {step === 'when' && displayName ? (
            <>
              <div className="mb-8 flex items-end justify-between gap-6 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
                <div className="min-w-0">
                  <p className="info-small mb-1">Your destination</p>
                  <h2 id="destination-heading" className="tv-h2">{displayName}</h2>
                </div>
                <button type="button" className="tv-btn tv-btn--sm shrink-0" disabled={saving} onClick={() => { setQuery(''); setResults([]); setStep('search'); }}>Change</button>
              </div>
              <fieldset disabled={saving} className="min-w-0">
                <legend className="tv-h3">When would you like to go?</legend>
                <p className="info-lead mt-1">A rough season is enough. You can also leave this open.</p>
                <div className="wn-seasons">
                  {TRAVEL_WINDOWS.map((window) => (
                    <button key={window.id} type="button" onClick={() => saveWindow(window.id)}>
                      {window.label}
                      <span aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => saveWindow(null)} className="tv-more mt-4">Skip for now</button>
              </fieldset>
            </>
          ) : null}

          {step === 'result' && pick ? (
            <WhereNextResult
              pick={pick}
              stats={stats}
              photo={photo}
              onChangePick={() => {
                setQuery('');
                setResults([]);
                setStep('search');
                inputRef.current?.focus();
              }}
              onParkClick={() => logWhereNext('where_next_park_click', { source: getSource(), parkCode: pick.parkCode })}
              onTrailieClick={() => logWhereNext('where_next_trailie_click', { source: getSource(), parkCode: pick.parkCode })}
            />
          ) : null}

          {step === 'search' && (
            <div className="wn-community">
              <h3 className="tv-h3">From the community</h3>
              <p className="info-small mt-1">{landingCopy(stats?.volumeTier)}</p>
            </div>
          )}
          {error && <p role="alert" className="mt-4 text-base" style={{ color: 'var(--error)' }}>{error}</p>}
        </section>
        {children}
      </div></div>
    </main>
  );
}
