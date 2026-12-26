'use client';

import React, { useState, useEffect, useRef } from 'react';
import { stopTypeColor } from '@/lib/iconSemantics';
import { Search, X, MapPin, Mountain, Tent, Home, Utensils, Clock, ChevronLeft, Plus } from '@components/icons';
import Spinner from '../common/Spinner';
import { getApiBaseUrl } from '../../lib/apiBase';

const STOP_TYPES = [
  { id: 'park', label: 'Park', Icon: MapPin, color: stopTypeColor('park') },
  { id: 'trail', label: 'Trail', Icon: Mountain, color: stopTypeColor('trail') },
  { id: 'campground', label: 'Camp', Icon: Tent, color: stopTypeColor('campground') },
  { id: 'lodging', label: 'Lodging', Icon: Home, color: stopTypeColor('lodging') },
  { id: 'food', label: 'Food', Icon: Utensils, color: stopTypeColor('food') },
  { id: 'custom', label: 'Custom', Icon: MapPin, color: stopTypeColor('custom') },
];

// Types that require a park selection first, then show sub-resources
const SUB_RESOURCE_TYPES = {
  trail: { endpoint: 'places', nameField: 'title' },
  campground: { endpoint: 'campgrounds', nameField: 'name' },
  visitor_center: { endpoint: 'visitorcenters', nameField: 'name' },
};

const DURATION_OPTIONS = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hr' },
  { value: 90, label: '1.5 hr' },
  { value: 120, label: '2 hr' },
  { value: 180, label: '3 hr' },
  { value: 240, label: 'Half day (4 hr)' },
  { value: 480, label: 'Full day (8 hr)' },
];

export default function AddStopSearch({ onSelect, onClose }) {
  const [selectedType, setSelectedType] = useState('park');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [customName, setCustomName] = useState('');

  // Multi-source: after park selection for trail/camp types
  const [selectedPark, setSelectedPark] = useState(null);
  const [subResults, setSubResults] = useState([]);
  const [isLoadingSub, setIsLoadingSub] = useState(false);

  // Time picker
  const [startTime, setStartTime] = useState('');
  const [duration, setDuration] = useState('');

  const inputRef = useRef(null);
  const searchTimer = useRef(null);

  useEffect(() => {
    // Small delay to let modal animation finish before focusing
    const t = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, [selectedType]);

  // Park search debounce
  useEffect(() => {
    if (!query || query.length < 2) {
      setResults([]);
      return;
    }
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => searchParks(query), 300);
    return () => clearTimeout(searchTimer.current);
  }, [query]);

  const searchParks = async (q) => {
    setIsSearching(true);
    try {
      const apiUrl = getApiBaseUrl();
      const res = await fetch(`${apiUrl}/parks/search?q=${encodeURIComponent(q)}`);
      const json = await res.json();
      setResults((json.data || []).slice(0, 8));
    } catch {
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Fetch sub-resources after park is selected
  const fetchSubResources = async (parkCode) => {
    const config = SUB_RESOURCE_TYPES[selectedType];
    if (!config) return;

    setIsLoadingSub(true);
    try {
      const apiUrl = getApiBaseUrl();
      const res = await fetch(`${apiUrl}/parks/${parkCode}/${config.endpoint}`);
      const json = await res.json();
      setSubResults(json.data || []);
    } catch {
      setSubResults([]);
    } finally {
      setIsLoadingSub(false);
    }
  };

  const needsSubResource = selectedType in SUB_RESOURCE_TYPES;
  const isCustomEntry = selectedType === 'lodging' || selectedType === 'food' || selectedType === 'custom';

  const buildTimeFields = () => ({
    startTime: startTime || null,
    duration: duration ? Number(duration) : null,
  });

  const handleSelectPark = (park) => {
    if (needsSubResource) {
      setSelectedPark(park);
      setQuery('');
      setResults([]);
      fetchSubResources(park.parkCode);
    } else {
      onSelect({
        type: 'park',
        name: park.fullName,
        parkCode: park.parkCode,
        note: '',
        ...buildTimeFields(),
      });
    }
  };

  const handleSelectSubResource = (item) => {
    const config = SUB_RESOURCE_TYPES[selectedType];
    const name = item[config.nameField] || item.name || item.title || 'Unnamed';
    onSelect({
      type: selectedType,
      name,
      parkCode: selectedPark.parkCode,
      note: '',
      ...buildTimeFields(),
    });
  };

  const handleAddCustom = () => {
    if (!customName.trim()) return;
    onSelect({
      type: selectedType,
      name: customName.trim(),
      note: '',
      ...buildTimeFields(),
    });
  };

  const handleTypeChange = (typeId) => {
    setSelectedType(typeId);
    setQuery('');
    setResults([]);
    setCustomName('');
    setSelectedPark(null);
    setSubResults([]);
  };

  const handleBackFromSub = () => {
    setSelectedPark(null);
    setSubResults([]);
    setQuery('');
  };

  const activeType = STOP_TYPES.find(t => t.id === selectedType);

  return (
    <div
      className="trailie-modal animate-fade-in"
      onClick={onClose}
    >
      {/* Modal */}
      <div
        className="trailie-modal__card !max-w-lg overflow-hidden animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 pb-4 pt-5 sm:px-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.9375rem] text-[var(--text-tertiary)]">Add Stop</p>
              <h2 className="tv-h3 mt-1">
                {selectedPark ? `Choose from ${selectedPark.fullName}` : 'Add a stop to your day'}
              </h2>
              <p className="mt-1 text-sm leading-6" style={{ color: 'var(--text-secondary)' }}>
                {isCustomEntry
                  ? 'Enter a name for your stop'
                  : needsSubResource && !selectedPark
                    ? 'Search for a park first, then pick a specific spot'
                    : selectedPark
                      ? `Select a ${selectedType} or type a custom name`
                      : 'Search for a park or choose a stop type'}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="trailie-icon-btn"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Type selector */}
        <div className="px-5 py-3 sm:px-6 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {STOP_TYPES.map(({ id, label, Icon, color }) => {
              const isActive = selectedType === id;
              return (
                <button
                  key={id}
                  onClick={() => handleTypeChange(id)}
                  aria-pressed={isActive}
                  className="trailie-choice flex-col !gap-1.5 !px-2 !text-sm"
                >
                  <Icon className="h-4 w-4" style={isActive ? undefined : { color }} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content area */}
        <div
          className="max-h-[calc(80vh-300px)] overflow-y-auto px-5 py-4 sm:px-6"
          style={{ backgroundColor: 'var(--bg-primary)' }}
        >
          {isCustomEntry ? (
            /* Custom name input for lodging, food, custom */
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                {selectedType === 'food' ? 'Restaurant Name' :
                 selectedType === 'lodging' ? 'Lodging Name' :
                 'Stop Name'}
              </label>
              <div className="relative">
                {activeType && <activeType.Icon className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                  style={{ color: 'var(--text-tertiary)' }}
                />}
                <input
                  ref={inputRef}
                  value={customName}
                  onChange={e => setCustomName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAddCustom(); if (e.key === 'Escape') onClose(); }}
                  placeholder={
                    selectedType === 'food' ? 'e.g. Lodge Grill, Campfire Cafe' :
                    selectedType === 'lodging' ? 'e.g. El Tovar Hotel, Canyon Lodge' :
                    'e.g. Scenic Viewpoint, Gas Station'
                  }
                  className="trailie-field !pl-12 !pr-4"
                />
              </div>
            </div>
          ) : selectedPark ? (
            /* Sub-resource phase: show selected park + sub-results */
            <div>
              <button
                onClick={handleBackFromSub}
                className="flex items-center gap-2 mb-4 text-sm font-medium transition hover:opacity-80"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronLeft className="h-4 w-4" />
                Back to park search
              </button>

              {isLoadingSub ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner size={20} />
                </div>
              ) : subResults.length > 0 ? (
                <div className="space-y-2">
                  {subResults.map((item, i) => {
                    const config = SUB_RESOURCE_TYPES[selectedType];
                    const name = item[config.nameField] || item.name || item.title || 'Unnamed';
                    const TypeIcon = STOP_TYPES.find(t => t.id === selectedType)?.Icon || MapPin;
                    return (
                      <button
                        key={item.id || i}
                        onClick={() => handleSelectSubResource(item)}
                        className="flex min-h-[52px] w-full items-center gap-3 rounded-[16px] bg-[var(--bg-secondary)] px-4 py-3 text-left hover:bg-[var(--bg-tertiary)]"
                      >
                        <TypeIcon className="h-4 w-4 flex-shrink-0" style={{ color: stopTypeColor(selectedType) }} aria-hidden="true" />
                        <span className="flex-1 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                    No {selectedType === 'trail' ? 'trails/places' : selectedType + 's'} found for this park.
                  </p>
                </div>
              )}

              {/* Fallback: custom name */}
              <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                <label className="block text-sm font-medium mb-2"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Or type a custom name
                </label>
                <div className="flex items-center gap-2">
                  <input
                    value={customName}
                    onChange={e => setCustomName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleAddCustom(); }}
                    placeholder="Custom stop name..."
                    className="trailie-field flex-1"
                  />
                  <button
                    onClick={handleAddCustom}
                    disabled={!customName.trim()}
                    className="tv-btn tv-btn--go disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Park search input (for park/trail/camp/vc types) */
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                {needsSubResource ? 'Search a park first' : 'Search parks'}
              </label>
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                  style={{ color: 'var(--text-tertiary)' }}
                />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={needsSubResource ? 'Type a park name to find its trails, camps...' : 'Type a park name...'}
                  className="trailie-field !pl-12 !pr-10"
                  onKeyDown={e => e.key === 'Escape' && onClose()}
                />
                {isSearching && (
                  <span className="absolute right-4 top-1/2 -translate-y-1/2">
                    <Spinner size={16} />
                  </span>
                )}
              </div>

              {/* Park results */}
              {results.length > 0 && (
                <div className="mt-3 space-y-2">
                  {results.map(park => (
                    <button
                      key={park.parkCode}
                      onClick={() => handleSelectPark(park)}
                      className="flex min-h-[52px] w-full items-center gap-3 rounded-[16px] bg-[var(--bg-secondary)] px-4 py-3 text-left hover:bg-[var(--bg-tertiary)]"
                    >
                      <MapPin className="h-4 w-4 flex-shrink-0" style={{ color: 'var(--icon-stop-park)' }} aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {park.fullName}
                        </p>
                        {park.states && (
                          <p className="text-sm mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                            {park.states}
                          </p>
                        )}
                      </div>
                      {needsSubResource && (
                        <span className="text-sm font-medium flex-shrink-0" style={{ color: 'var(--link)' }}>
                          Select &rarr;
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* No results hint */}
              {query.length >= 2 && !isSearching && results.length === 0 && (
                <div className="mt-4 text-center py-4">
                  <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                    No parks found for &ldquo;{query}&rdquo;
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer — time picker + actions */}
        <div className="border-t px-5 py-4 sm:px-6" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-primary)' }}>
          {/* Time picker */}
          <div className="flex items-center gap-4 mb-4">
            <Clock className="h-4 w-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} />
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium" style={{ color: 'var(--text-tertiary)' }}>Start</label>
              <input
                type="time"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className="trailie-field !w-auto !min-h-11 !px-3"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium" style={{ color: 'var(--text-tertiary)' }}>Duration</label>
              <select
                value={duration}
                onChange={e => setDuration(e.target.value)}
                className="trailie-field !w-auto !min-h-11 !px-3 appearance-none cursor-pointer"
              >
                <option value="">--</option>
                {DURATION_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3">
            <button
              onClick={onClose}
              className="tv-btn tv-btn--sm"
            >
              Cancel
            </button>
            {isCustomEntry && (
              <button
                onClick={handleAddCustom}
                disabled={!customName.trim()}
                className="tv-btn tv-btn--sm tv-btn--go disabled:opacity-40"
              >
                <span className="flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  Add {activeType?.label || 'Stop'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export { STOP_TYPES };
