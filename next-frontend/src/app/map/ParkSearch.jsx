'use client';

import { useEffect, useRef, useState } from 'react';
import SearchBar from '@/components/explore/SearchBar';
import { MapPin } from '@components/icons';

export default function ParkSearch({
  query,
  suggestions,
  onQueryChange,
  onSelectPark,
  onClear,
  compact = false,
  className = '',
}) {
  const containerRef = useRef(null);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsFocused(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const shouldShowSuggestions = isFocused && query.trim().length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div onFocus={() => setIsFocused(true)}>
        <SearchBar
          compact={compact}
          value={query}
          onChange={onQueryChange}
          onClear={onClear}
          placeholder="Search national parks..."
        />
      </div>

      {shouldShowSuggestions && (
        <div className="map-matches">
          {suggestions.length > 0 ? (
            suggestions.map((park) => (
              <button
                key={park.parkCode}
                type="button"
                onClick={() => {
                  onSelectPark(park);
                  setIsFocused(false);
                }}
              >
                <MapPin className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                <span>{park.fullName}</span>
                <small>{park.states} · {park.designation}</small>
              </button>
            ))
          ) : (
            <p>No parks matched your search.</p>
          )}
        </div>
      )}
    </div>
  );
}
