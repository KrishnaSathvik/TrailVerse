import React from 'react';

/** Shown when a park tab loaded successfully but NPS returned no items. */
export default function ParkTabEmptyState({
  message = 'No park information is available for this section yet.',
}) {
  return <p className="park-text">{message}</p>;
}
