'use client';

import { Compass, Minus, Plus } from '@components/icons';

export default function MapCanvasControls({ onZoomIn, onZoomOut, onResetView }) {
  return (
    <div className="map-controls">
      {[
        ['Zoom in', onZoomIn, Plus],
        ['Zoom out', onZoomOut, Minus],
        ['Reset map view', onResetView, Compass, 'var(--icon-discovery)'],
      ].map(([label, onClick, Icon, color]) => (
        <button key={label} type="button" aria-label={label} onClick={onClick}>
          <Icon className="h-5 w-5" style={{ color }} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
