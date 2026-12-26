'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight, Calendar, Car, Clock, DollarSign, Info, Landmark, MapPin, Mountain, Star, Sun, Users, X,
} from '@components/icons';
import OptimizedImage from '@/components/common/OptimizedImage';
import { compareParkName, truncateText } from '@/lib/compareFacts';
import { stateListLabel } from '@/utils/stateNames';

const ABOUT_PREVIEW_CHARS = 180;

const ROW_ICONS = {
  fee: [DollarSign, 'var(--icon-event)'],
  bestMonths: [Calendar, 'var(--icon-event)'],
  crowds: [Users, 'var(--icon-discovery)'],
  weather: [Sun, 'var(--icon-warning)'],
  activities: [Mountain, 'var(--icon-nature)'],
  facilities: [Landmark, 'var(--icon-stop-visitor)'],
  parking: [Car, 'var(--icon-stop-transport)'],
  hours: [Clock, 'var(--icon-travel)'],
  city: [MapPin, 'var(--icon-nature)'],
  rating: [Star, 'var(--icon-warning)'],
  about: [Info, 'var(--icon-discovery)'],
};

function RowIcon({ rowKey }) {
  const [Icon, color] = ROW_ICONS[rowKey] || [];
  return Icon ? <Icon className="cmp-label__icon h-4 w-4" style={{ color }} aria-hidden="true" /> : null;
}

export function ComparePhoto({ park, onRemove }) {
  return (
    <div className="tv-pic cmp-photo">
      <OptimizedImage src={park.images?.[0]?.url} alt={park.fullName} loading="eager" />
      <button type="button" className="cmp-remove" onClick={() => onRemove(park.parkCode)} aria-label={`Remove ${park.fullName}`}>
        <X className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

function AboutText({ text }) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = text.length > ABOUT_PREVIEW_CHARS;
  return (
    <>
      {expanded ? text : truncateText(text, ABOUT_PREVIEW_CHARS)}
      {canExpand && (
        <button type="button" className="tv-more cmp-link" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </>
  );
}

function CellValue({ rowKey, cell }) {
  if (cell.status !== 'ok') return <span className="cmp-quiet">{cell.value}</span>;
  if (rowKey === 'about') return <AboutText text={cell.value} />;
  const isFigure = rowKey === 'fee' || rowKey === 'weather';
  return (
    <>
      {isFigure ? <b className="cmp-figure">{cell.value}</b> : cell.value}
      {cell.note && <span className="cmp-note">{cell.note}</span>}
    </>
  );
}

/**
 * The parks side by side: names that stay on screen, photos, then one row per fact.
 * On phones with three or four parks the rows scroll sideways and the names follow.
 *
 * @param {object[]} parks
 * @param {{ key: string, label: string, hint?: string, cells: object[], same: boolean }[]} rows
 * @param {string[]} inCommon Activities every one of these parks lists
 * @param {(park: object) => { details: string, parking: string, plan: string, planLabel: string }} linksFor
 */
export default function CompareTable({ parks, rows, inCommon, linksFor, onRemove }) {
  const id = useId();
  const namesRef = useRef(null);
  const columnId = (park) => `${id}-${park.parkCode}`;

  return (
    <div
      role="table"
      aria-label="Park Comparison Summary"
      className={`cmp ${parks.length > 2 ? 'cmp--wide' : ''} ${parks.length > 3 ? 'cmp--four' : ''}`}
      style={{ '--n': parks.length }}
    >
      <div role="rowgroup" ref={namesRef} className="cmp-names">
        <div role="row" className="cmp-row">
          <div role="columnheader" className="cmp-label"><span className="sr-only">Comparison</span></div>
          {parks.map((park) => (
            <div role="columnheader" id={columnId(park)} key={park.parkCode}>
              <h2 className="tv-h3">
                {compareParkName(park.fullName)} <span className="tv-soft">{stateListLabel(park.states)}</span>
              </h2>
            </div>
          ))}
        </div>
      </div>

      <div
        role="rowgroup"
        className="cmp-scroll"
        onScroll={(event) => {
          if (namesRef.current) namesRef.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        <div role="row" className="cmp-row cmp-photos">
          <div role="rowheader" className="cmp-label cmp-key">
            <p><b>What’s different stands out.</b> What’s the same is gray.</p>
            {inCommon.length > 0 && <p>In common: {inCommon.join(', ')}.</p>}
          </div>
          {parks.map((park) => (
            <div role="cell" key={park.parkCode}><ComparePhoto park={park} onRemove={onRemove} /></div>
          ))}
        </div>

        {rows.map((row) => (
          <div role="row" key={row.key} className={`cmp-row cmp-fact ${row.same ? 'cmp-fact--same' : ''}`} data-row={row.key}>
            <div role="rowheader" className="cmp-label">
              <RowIcon rowKey={row.key} />
              {row.label}
              {row.hint && <small>{row.hint}</small>}
            </div>
            {row.cells.map((cell, index) => (
              <div role="cell" key={parks[index].parkCode}>
                <CellValue rowKey={row.key} cell={cell} />
                {row.key === 'parking' && (
                  <Link href={linksFor(parks[index]).parking} className="tv-more cmp-link">Parking details</Link>
                )}
              </div>
            ))}
          </div>
        ))}

        <div role="row" className="cmp-row cmp-fact">
          <div role="rowheader" className="cmp-label">Next step</div>
          {parks.map((park) => {
            const links = linksFor(park);
            return (
              <div role="cell" key={park.parkCode} className="cmp-actions">
                <Link href={links.plan} className="tv-btn tv-btn--go" aria-label={links.planLabel}>
                  {/* Narrow columns already carry the park's name on top */}
                  <span className="cmp-plan--long">{links.planLabel}</span>
                  <span className="cmp-plan--short">Plan trip</span>
                  <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" aria-hidden /></span>
                </Link>
                <Link href={links.details} className="tv-btn">View details</Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
