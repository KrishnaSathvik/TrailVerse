'use client';

import { ArrowRight, X } from '@components/icons';
import OptimizedImage from '@components/common/OptimizedImage';

/** Card for whatever pin is open: a sheet on phones (`compact`), a floating card on larger screens. */
export default function MapPreviewCard({
  image,
  title,
  subtitle,
  icon: Icon,
  iconColor,
  facts = [],
  text,
  tags = [],
  action,
  secondary,
  onClose,
  closeLabel,
  compact = false,
  className = '',
}) {
  const photo = image?.url && (
    <div className="tv-pic">
      <OptimizedImage src={image.url} alt={image.altText || title} className="h-full w-full object-cover" loading="eager" />
    </div>
  );
  const typeIcon = Icon && <Icon className="mr-1.5 inline h-4 w-4 align-[-0.15em]" style={{ color: iconColor }} aria-hidden="true" />;
  const close = (
    <button type="button" onClick={onClose} className="acct-dialog__close" aria-label={closeLabel}>
      <X className="h-5 w-5" />
    </button>
  );
  const shownFacts = facts.filter(Boolean);
  const actions = (
    <div className="map-card__actions">
      <button type="button" onClick={action.onClick} className="tv-btn tv-btn--go">
        {action.label}
        <ArrowRight className="h-5 w-5" aria-hidden="true" />
      </button>
      {secondary && (secondary.href
        ? <a href={secondary.href} target="_blank" rel="noopener noreferrer" className="tv-btn">{secondary.label}</a>
        : <button type="button" onClick={secondary.onClick} className="tv-btn">{secondary.label}</button>)}
    </div>
  );

  if (compact) {
    return (
      <div className={`map-card map-card--sheet ${className}`.trim()}>
        <div className="map-card__row">
          {photo}
          <div className="min-w-0 flex-1">
            <p className="map-card__name">{title}</p>
            <p className="map-card__sub">{typeIcon}{subtitle}</p>
            {shownFacts.length > 0 && <p className="map-card__facts">{shownFacts.map((fact, index) => <span key={index}>{fact}</span>)}</p>}
          </div>
          {close}
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div className={`map-card ${className}`.trim()} data-photo={photo ? true : undefined}>
      {close}
      {photo}
      <div className="map-card__body">
        <h2 className="tv-h3">{title}</h2>
        <p className="map-card__sub">{typeIcon}{subtitle}</p>
        {shownFacts.length > 0 && <p className="map-card__facts">{shownFacts.map((fact, index) => <span key={index}>{fact}</span>)}</p>}
        {text && <p className="map-card__text">{text}</p>}
        {tags.length > 0 && <p className="map-card__sub">{tags.join(', ')}</p>}
        {actions}
      </div>
    </div>
  );
}
