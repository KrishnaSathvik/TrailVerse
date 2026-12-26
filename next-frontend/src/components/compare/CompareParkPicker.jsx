'use client';

import { useEffect, useMemo, useState } from 'react';
import { MapPin, Search, X } from '@components/icons';
import LoadingSpinner from '@/components/common/LoadingSpinner';

/** Default picker list. Search queries the lite all-parks index; the full record is fetched on add. */
const FEATURED_CODES = [
  'yell', 'yose', 'grca', 'zion', 'glac', 'acad', 'grte', 'grsm',
  'arch', 'brca', 'jotr', 'olym', 'ever', 'dena', 'seki', 'romo',
  'deva', 'cany', 'bibe', 'whsa', 'havo', 'drto', 'crla', 'mora',
  'stli', 'goga', 'inde', 'alca', 'gett', 'nama',
];

export default function CompareParkPicker({ allParks, isLoading, selectedCodes, onAdd, onClose }) {
  const [searchTerm, setSearchTerm] = useState('');
  const query = searchTerm.trim().toLowerCase();

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const parks = useMemo(() => {
    const open = (allParks || []).filter((park) => !selectedCodes.includes(park.parkCode));
    if (query) {
      return open
        .filter((park) => [park.fullName, park.states, park.designation, park.parkCode]
          .some((text) => text?.toLowerCase().includes(query)))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
    }
    const order = (park) => FEATURED_CODES.indexOf(park.parkCode?.toLowerCase());
    return open.filter((park) => order(park) >= 0).sort((a, b) => order(a) - order(b));
  }, [allParks, selectedCodes, query]);

  return (
    <div className="cmp-picker">
      <div className="cmp-picker__shade" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="compare-picker-title" className="cmp-picker__box">
        <div className="cmp-picker__top">
          <div className="flex items-center justify-between">
            <h3 id="compare-picker-title" className="tv-h3">Select a Park</h3>
            <button type="button" className="cmp-picker__close" onClick={onClose} aria-label="Close">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="relative">
            <Search className="cmp-picker__icon h-5 w-5" aria-hidden />
            <input
              type="text"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search all parks and sites..."
              aria-label="Search all parks and sites"
              autoFocus
            />
          </div>
        </div>

        <div className="cmp-picker__list">
          {isLoading ? (
            <LoadingSpinner size="md" text="Loading parks…" />
          ) : parks.length === 0 ? (
            <p className="cmp-picker__hint">No parks found</p>
          ) : (
            <>
              {!query && (
                <p className="cmp-picker__hint">
                  Popular parks and sites below. Search to browse all 470+ parks and sites.
                </p>
              )}
              <ul>
                {parks.map((park) => (
                  <li key={park.parkCode}>
                    <button type="button" onClick={() => onAdd(park)}>
                      {park.fullName}
                      <span>
                        <MapPin
                          className="mr-1.5 inline-block h-4 w-4 align-[-0.15em]"
                          style={{ color: 'var(--icon-nature)' }}
                          aria-hidden="true"
                        />
                        {[park.states, park.designation].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
