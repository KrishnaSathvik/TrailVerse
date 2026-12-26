'use client';

import { formatTravelMinutes, groundedPlaceType } from '@/lib/tripPresentation';
import { stopTypeColor } from '@/lib/iconSemantics';
import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Mountain, Tent, Info, Home, Utensils, Car, MoreVertical, Plus, ArrowLeft, ExternalLink, Trash2 } from '@components/icons';

// ── Type metadata ────────────────────────────────────────────────
const TYPE_ICONS = {
  park: MapPin,
  landmark: MapPin,
  trail: Mountain,
  campground: Tent,
  visitor_center: Info,
  lodging: Home,
  restaurant: Utensils,
  food: Utensils,
  transport: Car,
  shuttle: Car,
};

// ── Helpers ──────────────────────────────────────────────────────

function formatTime12(timeStr) {
  if (!timeStr) return '';
  if (!/^\d{1,2}:\d{2}$/.test(timeStr)) return timeStr;
  const [h, m] = timeStr.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function formatDuration(minutes) {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}hr`;
  return `${h}h${m}m`;
}

function groupStopsByPeriod(stops) {
  // Sort by order first, so cards always appear in the intended sequence
  const sorted = [...stops].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const morning = [];
  const afternoon = [];
  const evening = [];

  sorted.forEach(stop => {
    if (!stop.startTime && !stop.timeWindow) {
      afternoon.push(stop);  // unbucketed → middle
      return;
    }
    if (stop.timeWindow) {
      if (/morning|first light|sunrise/i.test(stop.timeWindow)) morning.push(stop);
      else if (/evening|golden hour|sunset/i.test(stop.timeWindow)) evening.push(stop);
      else afternoon.push(stop);
      return;
    }
    const hour = parseInt(stop.startTime.split(':')[0], 10);
    if (hour < 12) morning.push(stop);
    else if (hour < 17) afternoon.push(stop);
    else evening.push(stop);
  });

  return [
    { label: 'Morning', stops: morning },
    { label: 'Afternoon', stops: afternoon },
    { label: 'Evening', stops: evening },
  ].filter(g => g.stops.length > 0);
}

// ── Compact Stop Card ────────────────────────────────────────────

function CompactStopCard({ stop, dayId, allDays, selectedStopId, onStopClick, onRemoveStop, onMoveStop }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const Icon = TYPE_ICONS[stop.type] || MapPin;
  const typeLabel = groundedPlaceType(stop) || '';
  const isSelected = stop.id === selectedStopId;

  // Close menu on click outside
  useEffect(() => {
    if (!menuOpen) return;
    const handle = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen]);

  const stats = [
    stop.distanceMiles > 0 ? `${stop.distanceMiles}mi` : null,
    stop.elevationGainFeet > 0 ? `↑${stop.elevationGainFeet.toLocaleString()}ft` : null,
    stop.duration ? formatDuration(stop.duration) : null,
  ].filter(Boolean).join(' · ');

  return (
    <div
      data-stop-id={stop.id}
      onClick={() => onStopClick?.(stop.id)}
      className={`cursor-pointer rounded-[20px] bg-[var(--bg-secondary)] py-3 pl-5 pr-3 ${isSelected ? 'ring-2 ring-[var(--link)]' : ''}`}
    >
      {/* Row 1: time, type, difficulty, drive and the menu */}
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-tertiary)]">
          {(stop.startTime || stop.timeWindow) && (
            <span className="tabular-nums text-[var(--text-primary)]">{stop.timeWindow || formatTime12(stop.startTime)}</span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Icon className="h-4 w-4" style={{ color: stopTypeColor(stop.type) }} aria-hidden="true" />
            {typeLabel}
          </span>
          {stop.difficulty && <span>{stop.difficulty}</span>}
          {stop.drivingTimeFromPreviousMin > 0 && <span>{formatTravelMinutes(stop.drivingTimeFromPreviousMin)} drive</span>}
        </div>

        {/* Spacer + menu */}
        <div className="ml-auto relative" ref={menuRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setMenuOpen(v => !v); }}
            className="trailie-icon-btn trailie-icon-btn--plain"
            aria-label="Stop options"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div
              className="header-menu absolute right-0 top-11 z-50"
            >
              {allDays.filter(d => d.id !== dayId).map((d, i) => (
                <button
                  key={d.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMoveStop(stop.id, d.id);
                    setMenuOpen(false);
                  }}
                  className="header-menu__item"
                >
                  Move to Day {allDays.findIndex(dd => dd.id === d.id) + 1}
                </button>
              ))}
              <div className="my-1.5 border-t border-[var(--border)]" />
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveStop(dayId, stop.id);
                  setMenuOpen(false);
                }}
                className="header-menu__item !text-[var(--error-red)]"
              >
                Remove stop
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Name + Google Maps link */}
      <div className="flex items-start gap-1.5">
        <p className="text-[1.0625rem] font-medium leading-snug flex-1 min-w-0" style={{ color: 'var(--text-primary)' }}>
          {stop.name}
        </p>
        {typeof stop.latitude === 'number' && typeof stop.longitude === 'number' && (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.name)}&query_place_id=&center=${stop.latitude},${stop.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="trailie-icon-btn trailie-icon-btn--plain -my-2.5"
            title="Open in Google Maps"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>

      {/* Row 3: Stats */}
      {stats && (
        <p className="text-sm mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
          {stats}
        </p>
      )}

      {/* Row 4: Why / note */}
      {(stop.why || stop.note) && (
        <p className="mt-1 line-clamp-3 pr-3 text-[0.9375rem] leading-normal" style={{ color: 'var(--text-secondary)' }}>
          {stop.why || stop.note}
        </p>
      )}

      {/* Permit badge */}
      {stop.permitRequired && (
        <span className="mt-1 block text-sm font-medium" style={{ color: 'var(--error-red)' }}>
          Permit required
        </span>
      )}
    </div>
  );
}

// ── Day Card List ────────────────────────────────────────────────

export default function DayCardList({
  day,
  dayIndex,
  allDays,
  selectedStopId,
  onStopClick,
  onRemoveStop,
  onUpdateStop,
  onMoveStop,
  onRequestAddStop,
  onRemoveDay,
  addDay,
  tripId,
  router,
  embedded = false,
}) {
  const listRef = useRef(null);

  // Scroll selected stop into view
  useEffect(() => {
    if (!selectedStopId || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-stop-id="${selectedStopId}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [selectedStopId]);

  if (!day) return null;

  const groups = groupStopsByPeriod(day.stops || []);
  const hasStops = (day.stops?.length || 0) > 0;

  // Extract subtitle from "Day N — Subtitle"
  const subtitle = day.label?.includes('—')
    ? day.label.replace(/^Day\s*\d+\s*[—–-]\s*/, '')
    : day.label?.includes('–')
      ? day.label.replace(/^Day\s*\d+\s*[—–-]\s*/, '')
      : day.label && !/^Day\s*\d+$/i.test(day.label.trim())
        ? day.label
        : null;

  return (
    <section
      ref={listRef}
      className={embedded ? 'border-b last:border-b-0' : 'flex h-full flex-col overflow-y-auto'}
      style={embedded ? { borderColor: 'var(--border)' } : undefined}
    >
      {/* Day header */}
      <div className="flex-shrink-0 border-t border-[var(--border)] pb-3 pt-6">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="min-w-0">
              <h2 className="tv-h3">
                Day {dayIndex + 1}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {subtitle}
                </p>
              )}
              <p className="mt-1 text-sm" style={{ color: 'var(--text-tertiary)' }}>
                {(day.stops?.length || 0)} {(day.stops?.length || 0) === 1 ? 'stop' : 'stops'}
              </p>
            </div>
          </div>
          {allDays.length > 1 && onRemoveDay && (
            <button
              onClick={() => onRemoveDay(day.id)}
              className="trailie-icon-btn trailie-icon-btn--plain"
              title={`Delete Day ${dayIndex + 1}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Empty state */}
      {!hasStops && (
        <div className={`flex flex-col items-start gap-3 pb-4 ${embedded ? '' : 'flex-1'}`}>
          <div>
            <p className="flex items-center gap-2 text-base font-medium" style={{ color: 'var(--text-primary)' }}>
              <MapPin className="h-5 w-5" style={{ color: 'var(--icon-stop-park)' }} aria-hidden="true" />No stops yet
            </p>
            <p className="mt-1 text-base" style={{ color: 'var(--text-secondary)' }}>
              Add a place by name below, or ask Trailie in chat.
            </p>
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              onClick={() => router.push(`/plan-ai/${tripId}`)}
              className="tv-btn tv-btn--sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Chat
            </button>
            {typeof onRequestAddStop === 'function' && (
              <button
                onClick={() => onRequestAddStop(day.id)}
                className="tv-btn tv-btn--sm tv-btn--go"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Stop
              </button>
            )}
          </div>
        </div>
      )}

      {/* Time-of-day grouped stops */}
      {hasStops && (
        <div className="pb-4">
          {groups.map((group) => (
            <div key={group.label} className="mt-3 first:mt-1">
              <p
                className="mb-2 text-[0.9375rem] text-[var(--text-tertiary)]"
              >
                {group.label}
              </p>
              <div className="space-y-2.5">
                {group.stops.map((stop) => (
                  <CompactStopCard
                    key={stop.id}
                    stop={stop}
                    dayId={day.id}
                    allDays={allDays}
                    selectedStopId={selectedStopId}
                    onStopClick={onStopClick}
                    onRemoveStop={onRemoveStop}
                    onMoveStop={onMoveStop}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
