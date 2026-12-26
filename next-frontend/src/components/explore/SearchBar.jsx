import React from 'react';
import { Search, X } from '@components/icons';

/** Search field that floats over the map; ParkSearch shows the matches under it. */
export default function SearchBar({ value, onChange, onClear, placeholder = 'Search parks...', compact = false }) {
  return (
    <div
      className="relative rounded-full focus-within:outline-2 focus-within:outline-offset-2"
      style={{ backgroundColor: 'var(--raise)', boxShadow: 'var(--shadow-xl)', outlineColor: 'var(--link)' }}
    >
      <Search
        className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2"
        style={{ color: 'var(--text-tertiary)' }}
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`w-full min-w-0 rounded-full border-0 bg-transparent pl-13 pr-14 text-base outline-none focus:ring-0 ${compact ? 'min-h-12' : 'min-h-14'}`}
        style={{ color: 'var(--text-primary)' }}
      />
      {value && (
        <button
          type="button"
          onClick={onClear}
          className="absolute right-1.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full"
          style={{ color: 'var(--text-tertiary)' }}
          aria-label="Clear search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
