import React from 'react';

/**
 * Card shell for blog widgets. Widgets sit inside .blog-prose, so they use
 * divs and inline link styles rather than p/h3/a defaults from the prose CSS.
 */
export const widgetLinkStyle = {
  color: 'var(--accent-green)',
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
  fontWeight: 500,
};

export function WidgetFrame({ id, label, title, variant = 'full', children }) {
  const compact = variant === 'compact';
  return (
    <section
      id={id}
      className="tv-blog-widget not-prose rounded-2xl"
      aria-label={title || label}
      style={{
        margin: compact ? '0 0 1.75rem' : '2rem 0',
        padding: compact ? '0.75rem 1rem' : '1.25rem',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--border)',
        scrollMarginTop: '100px',
        lineHeight: 1.6,
      }}
    >
      {!compact && (label || title) ? (
        <div className="mb-4">
          {label ? (
            <div
              className="text-xs font-semibold uppercase"
              style={{ color: 'var(--accent-green)', letterSpacing: '0.06em' }}
            >
              {label}
            </div>
          ) : null}
          {title ? (
            <div className="font-bold" style={{ color: 'var(--text-primary)', fontSize: '1.2rem', lineHeight: 1.35 }}>
              {title}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
