'use client';

import React, { useLayoutEffect, useMemo, useState } from 'react';
import { hasBlogWidgetMarkers, splitBlogContent } from '@/lib/blogWidgets';
import { enhanceBlogTablesInHtml } from '@/utils/blogTables';
import ParkAlertsWidget from './ParkAlertsWidget';
import TrailTableWidget from './TrailTableWidget';
import ParkLodgingWidget from './ParkLodgingWidget';

const WIDGET_COMPONENTS = {
  alerts: ParkAlertsWidget,
  trails: TrailTableWidget,
  lodging: ParkLodgingWidget,
};

const ALERTS_ANCHOR = 'tv-park-alerts';

/**
 * Gives the first full alerts widget the in-page anchor, and tells a compact
 * alerts line whether a full list for the same park follows it.
 */
function withAlertLinks(segments) {
  let anchorTaken = false;
  return segments.map((segment, index) => {
    if (segment.type !== 'widget' || segment.name !== 'alerts') return segment;
    const { parkCode, compact } = segment.props;
    if (compact) {
      const fullBelow = segments.slice(index + 1).some((s) => (
        s.type === 'widget' && s.name === 'alerts' && !s.props.compact && s.props.parkCode === parkCode
      ));
      return { ...segment, props: { ...segment.props, linkToFull: fullBelow } };
    }
    if (anchorTaken) return { ...segment, props: { ...segment.props, anchorId: undefined } };
    anchorTaken = true;
    return { ...segment, props: { ...segment.props, anchorId: ALERTS_ANCHOR } };
  });
}

/**
 * Renders post HTML. A post with no {{tv:...}} markers renders exactly as it
 * always has (one div). A post with markers is split into HTML pieces and
 * whitelisted widgets; unknown or invalid markers render nothing.
 */
export default function BlogContentRenderer({ html = '', className = 'blog-prose w-full', style }) {
  const withMarkers = useMemo(() => hasBlogWidgetMarkers(html), [html]);
  const segments = useMemo(
    () => (withMarkers ? withAlertLinks(splitBlogContent(html)) : null),
    [html, withMarkers]
  );

  // Table wrapping needs the DOM, so it runs after the first render, as before.
  const [enhanced, setEnhanced] = useState(null);
  useLayoutEffect(() => {
    if (!withMarkers) {
      setEnhanced({ source: html, html: enhanceBlogTablesInHtml(html) });
      return;
    }
    setEnhanced({
      source: html,
      pieces: segments.map((segment) => (segment.type === 'html' ? enhanceBlogTablesInHtml(segment.html) : null)),
    });
  }, [html, withMarkers, segments]);
  const current = enhanced?.source === html ? enhanced : null;

  if (!withMarkers) {
    return (
      <div className={className} style={style} dangerouslySetInnerHTML={{ __html: current?.html || html }} />
    );
  }

  const firstHtmlIndex = segments.findIndex((segment) => segment.type === 'html');
  return (
    <div className={className} style={style}>
      {segments.map((segment, index) => {
        if (segment.type === 'html') {
          const continued = index > firstHtmlIndex;
          return (
            <div
              key={`html-${index}`}
              className={continued ? 'blog-prose-segment blog-prose-segment--cont' : 'blog-prose-segment'}
              dangerouslySetInnerHTML={{ __html: current?.pieces?.[index] ?? segment.html }}
            />
          );
        }
        const Widget = WIDGET_COMPONENTS[segment.name];
        return Widget ? <Widget key={segment.key} {...segment.props} /> : null;
      })}
    </div>
  );
}
