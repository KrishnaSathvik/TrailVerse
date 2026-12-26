import SwipeRow from '@/components/common/SwipeRow';
import React, { useState } from 'react';
import Image from 'next/image';
import { ArrowRight, ExternalLink } from '@components/icons';
import ParkTabSpinner from './ParkTabSpinner';
import ParkTabEmptyState from './ParkTabEmptyState';

/** Heading of a park section, with an optional count in gray. */
export function TabHeading({ children, count = 0 }) {
  return (
    <h2 className="tv-h2 park-h2">
      {children}
      {count > 0 && <span className="tv-soft"> ({count})</span>}
    </h2>
  );
}

/** Heading, then a spinner, the list or the "nothing here" line, depending on `state`. */
export function TabSection({ title, count, state, intro, children }) {
  return (
    <div>
      <TabHeading count={count}>{title}</TabHeading>
      {intro}
      {state.spinner && <ParkTabSpinner />}
      {state.ready && children}
      {state.empty && <ParkTabEmptyState message={state.message} />}
    </div>
  );
}

/** Photo that takes itself out of the page when the file can't be loaded. */
export function ParkPhoto({ src, alt, credit, sizes = '(max-width: 640px) 100vw, 270px', onFail }) {
  return (
    <div className="min-w-0">
      <div className="tv-pic">
        <Image src={src} alt={alt} fill sizes={sizes} onError={onFail} />
      </div>
      {credit && <p className="park-credit">{credit}</p>}
    </div>
  );
}

/** One entry in a list: photo left and words right from tablet up, stacked on phones. */
export function ParkItem({ image, title, facts = [], action, links = [], children }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = Boolean(image?.url) && !photoFailed;
  const shownFacts = facts.filter(Boolean);
  const shownLinks = links.filter((link) => link?.href);

  return (
    <div className={`park-item ${showPhoto ? 'park-item--photo' : ''}`.trim()}>
      {showPhoto && (
        <ParkPhoto src={image.url} alt={image.alt} credit={image.credit} onFail={() => setPhotoFailed(true)} />
      )}
      <div className="min-w-0">
        <h3 className="tv-h3">{title}</h3>
        {shownFacts.length > 0 && <Facts items={shownFacts} />}
        {children}
        {(action || shownLinks.length > 0) && (
          <div className="park-item__actions">
            {action && (
              <a href={action.href} target="_blank" rel="noopener noreferrer" className="tv-btn tv-btn--sm">
                {action.label}
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
            {shownLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="tv-more"
              >
                {link.icon && (
                  <link.icon className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                )}
                {link.label}
                <ArrowRight className="h-4 w-4" />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** A fact with its colored icon, for `Facts`. Null when there is no text. */
export const iconFact = (icon, color, text) => (text ? { icon, color, text } : null);

function IconText({ icon: Icon, color, children }) {
  return (
    <>
      <Icon className="h-4 w-4" style={{ color: `var(${color})` }} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </>
  );
}

/** Short facts on one line that wraps. Plain strings, elements or `iconFact`s. */
export function Facts({ items }) {
  return (
    <div className="park-facts">
      {items.map((item, index) => (
        item.icon ? (
          <span key={index} className="park-icontext">
            <IconText icon={item.icon} color={item.color}>{item.text}</IconText>
          </span>
        ) : (
          <span key={index}>{item}</span>
        )
      ))}
    </div>
  );
}

/** Smaller line under an entry, with its colored icon in front. */
export function IconNote({ icon, color, children }) {
  return (
    <p className="park-item__note park-icontext">
      <IconText icon={icon} color={color}>{children}</IconText>
    </p>
  );
}

/** Row of choices that narrows a list. */
export function FilterChips({ options, active, onSelect }) {
  return (
    <SwipeRow className="tv-chips park-filters">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="tv-chip"
          aria-pressed={active === option.id}
          onClick={() => onSelect(option.id)}
        >
          <span title={option.name}>{option.name}</span>
          <span className="park-tab__count">{option.count}</span>
        </button>
      ))}
    </SwipeRow>
  );
}

/** "Showing 10 of 42." with the button that opens the rest. */
export function ListToggle({ total, limit, expanded, onToggle, noun = '' }) {
  if (total <= limit) return null;
  const suffix = noun ? ` ${noun}` : '';
  return (
    <div className="park-listbar">
      <p className="park-small">
        {expanded ? `Showing all ${total}${suffix}.` : `Showing ${limit} of ${total}${suffix}.`}
      </p>
      <button type="button" onClick={onToggle} className="tv-more">
        {expanded ? 'Show fewer' : `Show all${suffix} (${total})`}
      </button>
    </div>
  );
}
