'use client';

import { useEffect, useState } from 'react';
import { Search, X } from '@components/icons';
import Spinner from '../common/Spinner';

/**
 * Phase 2 grounded Add place — query-only.
 * The browser never sends coordinates, provider IDs, or provenance.
 * Server resolves via named_place; ambiguity returns structured choices.
 *
 * Props:
 *   - days
 *   - onAddQuery: async ({ dayId, query, candidateId? }) =>
 *       { ok: true } | { ok: false, code, choices?, query? }
 *   - activeDayId
 *   - placeholder
 *   - disabled
 */
export default function AddPlaceInput({
  days,
  onAddQuery,
  activeDayId: externalDayId,
  placeholder = 'Add a place…',
  disabled = false,
}) {
  const [query, setQuery] = useState('');
  const [selectedDayId, setSelectedDayId] = useState(externalDayId || days?.[0]?.id || null);
  const [loading, setLoading] = useState(false);
  const [choices, setChoices] = useState(null);
  const [pendingQuery, setPendingQuery] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    if (externalDayId) setSelectedDayId(externalDayId);
  }, [externalDayId]);

  useEffect(() => {
    if (!selectedDayId && days?.[0]?.id) setSelectedDayId(days[0].id);
  }, [days, selectedDayId]);

  const resetAmbiguity = () => {
    setChoices(null);
    setPendingQuery('');
  };

  const submit = async ({ candidateId } = {}) => {
    const text = (candidateId ? pendingQuery : query).trim();
    if (!text || !selectedDayId || typeof onAddQuery !== 'function' || disabled) return;
    setLoading(true);
    setError(null);
    try {
      const result = await onAddQuery({
        dayId: selectedDayId,
        query: text,
        ...(candidateId ? { candidateId } : {}),
      });
      if (result?.ok) {
        setQuery('');
        resetAmbiguity();
        return;
      }
      if (result?.code === 'place_ambiguous' && Array.isArray(result.choices) && result.choices.length) {
        setPendingQuery(result.query || text);
        setChoices(result.choices);
        return;
      }
      setError(
        result?.code === 'place_unresolved'
          ? 'Could not find that place. Try a more specific name.'
          : result?.error || 'Could not add that place.',
      );
      resetAmbiguity();
    } catch {
      setError('Could not add that place.');
      resetAmbiguity();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="add-place">
        <Search className="h-5 w-5 shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
        <input
          type="search"
          value={query}
          disabled={disabled || loading || Boolean(choices)}
          onChange={(e) => {
            setQuery(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label="Place name"
        />
        {days?.length > 1 && (
          <select
            value={selectedDayId || ''}
            disabled={disabled || loading}
            onChange={(e) => setSelectedDayId(e.target.value)}
            aria-label="Day"
          >
            {days.map((day) => (
              <option key={day.id} value={day.id}>
                {day.label || `Day ${day.dayNumber}`}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={disabled || loading || !query.trim() || Boolean(choices)}
          onClick={() => submit()}
          className="tv-btn tv-btn--sm tv-btn--go disabled:opacity-50"
        >
          {loading && <Spinner size={14} />}
          Add
        </button>
      </div>

      {choices && (
        <div className="tv-panel !p-4" role="listbox" aria-label="Which place did you mean?">
          <div className="mb-2 flex items-start justify-between gap-2">
            <p className="py-2.5 text-base font-medium" style={{ color: 'var(--text-primary)' }}>
              Which one did you mean for “{pendingQuery}”?
            </p>
            <button type="button" onClick={resetAmbiguity} className="acct-dialog__close" aria-label="Cancel place choices">
              <X className="h-5 w-5" />
            </button>
          </div>
          <ul className="profile-rows">
            {choices.map((choice) => (
              <li key={choice.candidateId}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => submit({ candidateId: choice.candidateId })}
                  className="block min-h-11 w-full py-2.5 text-left text-base"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="font-medium">{choice.name}</span>
                  {choice.subtitle && (
                    <span className="mt-0.5 block text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
                      {choice.subtitle}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p className="acct-field__message" role="status">{error}</p>
      )}
    </div>
  );
}
