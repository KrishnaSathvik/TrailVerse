'use client';

import SwipeRow from '@/components/common/SwipeRow';
import React from 'react';
import Link from 'next/link';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import { AlertCircle, X } from '@components/icons';

export function AdminLoading({ label = 'Loading…' }) {
  return (
    <div className="py-24">
      <LoadingSpinner size="md" text={label} />
    </div>
  );
}

/** One figure in an `.admin-stats` strip. */
export function AdminKpi({ label, value, hint, icon: Icon, iconColor }) {
  return (
    <div className="min-w-0">
      <p className="admin-stat__value">{value}</p>
      <p className="admin-stat__label flex items-start gap-1.5">
        {Icon && <Icon className="mt-0.5 h-4 w-4" style={{ color: iconColor }} aria-hidden="true" />}
        {label}
      </p>
      {hint && <p className="admin-stat__hint">{hint}</p>}
    </div>
  );
}

export function AdminSection({ title, description, action, children, className = '' }) {
  return (
    <section className={className}>
      {(title || action) && (
        <div className="admin-section__head">
          <div>
            {title && <h2 className="tv-h3">{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function AdminTabs({ tabs, active, onChange }) {
  return (
    <SwipeRow className="tv-chips">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className="tv-chip"
          aria-pressed={active === tab.id}
        >
          {tab.label}
          {typeof tab.count === 'number' && <span className="tv-chip__count">{tab.count}</span>}
        </button>
      ))}
    </SwipeRow>
  );
}

export function AdminSearchInput({ value, onChange, placeholder }) {
  return (
    <input
      type="text"
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      aria-label={placeholder}
      className="admin-field"
    />
  );
}

export function AdminEmptyState({ title, description, action, icon: Icon, iconColor = 'var(--icon-discovery)' }) {
  return (
    <div className="admin-empty">
      {Icon && <Icon className="mb-3 h-6 w-6" style={{ color: iconColor }} aria-hidden="true" />}
      <h3 className="tv-h3">{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

/** Pill with the status in words; the dot color only repeats it. */
export function AdminBadge({ children, tone }) {
  return (
    <span className="admin-badge" data-tone={tone === 'neutral' ? undefined : tone}>
      {children}
    </span>
  );
}

export function AdminIconButton({ onClick, title, children, tone = 'neutral' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`admin-icon ${tone === 'danger' ? 'admin-danger' : ''}`}
    >
      {children}
    </button>
  );
}

export function AdminIconLink({ href, title, children, target }) {
  return (
    <Link href={href} target={target} title={title} aria-label={title} className="admin-icon">
      {children}
    </Link>
  );
}

export function AdminPager({ page, totalPages, onPrevious, onNext }) {
  if (totalPages <= 1) return null;
  return (
    <div className="admin-pager">
      <p className="admin-meta">Page {page} of {totalPages}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onPrevious} disabled={page <= 1} className="tv-btn tv-btn--sm">Previous</button>
        <button type="button" onClick={onNext} disabled={page >= totalPages} className="tv-btn tv-btn--sm">Next</button>
      </div>
    </div>
  );
}

export function AdminFieldError({ children }) {
  if (!children) return null;
  return (
    <p className="admin-error">
      <AlertCircle className="h-4 w-4 flex-shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** `onBackdrop` closes the dialog on a click outside it; leave it out to keep the dialog open. */
export function AdminDialog({ title, subtitle, onClose, onBackdrop, children }) {
  return (
    <div className="admin-dialog" onClick={onBackdrop}>
      <div
        className="admin-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="admin-dialog__head">
          <div className="min-w-0">
            <h3 className="tv-h3">{title}</h3>
            {subtitle && <p className="admin-meta break-all">{subtitle}</p>}
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="admin-icon -mr-2 -mt-2" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
