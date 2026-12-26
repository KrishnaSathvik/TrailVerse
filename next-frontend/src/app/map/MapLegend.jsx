'use client';

function FilterChip({ active, onClick, ariaLabel, color, label, count }) {
  return (
    <button type="button" onClick={onClick} className="map-filter" aria-pressed={active} aria-label={ariaLabel}>
      <span aria-hidden="true" style={{ backgroundColor: color }} />
      {label}
      {typeof count === 'number' && count > 0 && <small>({count})</small>}
    </button>
  );
}

export default function MapLegend({
  showNationalParks = true,
  onToggleNationalParks,
  showOtherSites = true,
  onToggleOtherSites,
  showPlaces,
  onTogglePlaces,
  placeCount,
  showCampgrounds,
  onToggleCampgrounds,
  campgroundCount,
  className = '',
}) {
  return (
    <div
      className={`map-filters ${className}`.trim()}
      role="group"
      aria-label="Map filters"
    >
      <FilterChip
        active={showNationalParks}
        onClick={onToggleNationalParks}
        ariaLabel={showNationalParks ? 'Hide national parks on map' : 'Show national parks on map'}
        color="var(--map-pin-park)"
        label="National Parks"
      />
      <FilterChip
        active={showOtherSites}
        onClick={onToggleOtherSites}
        ariaLabel={showOtherSites ? 'Hide other NPS sites on map' : 'Show other NPS sites on map'}
        color="var(--map-pin-site)"
        label="Other NPS Sites"
      />
      <FilterChip
        active={showPlaces}
        onClick={onTogglePlaces}
        ariaLabel={showPlaces ? 'Hide What to See on map' : 'Show What to See on map'}
        color="var(--map-pin-place)"
        label="What to See"
        count={placeCount}
      />
      <FilterChip
        active={showCampgrounds}
        onClick={onToggleCampgrounds}
        ariaLabel={showCampgrounds ? 'Hide campgrounds on map' : 'Show campgrounds on map'}
        color="var(--map-pin-camp)"
        label="Campgrounds"
        count={campgroundCount}
      />
    </div>
  );
}
