'use client';

import { useEffect, useRef } from 'react';

/** Park photos (NPS) with their width/height ratio. Files live in public/landing-ring. */
const PHOTOS = [
  ['zion', 1.32], ['yose', 0.8], ['grca', 1.25], ['olym2', 0.82], ['deva', 1.4],
  ['acad', 1], ['whsa', 1.3], ['hale', 0.85], ['arch', 1.35], ['glac', 1.4],
  ['chis', 1.3], ['grte', 1], ['brca', 1.35], ['crla', 1.2],
];
const START_ANGLE = 0.35;
const RADIANS_PER_MS = 0.00006;

function placePhotos(ring, tiles, angle) {
  const width = ring.clientWidth;
  const height = ring.clientHeight;
  const isPhone = width < 760;
  const radiusX = width * (isPhone ? 0.37 : 0.355);
  const radiusY = height * 0.27;
  const base = isPhone ? width * 0.205 : Math.min(width * 0.118, height * 0.36);

  tiles.forEach((tile, index) => {
    const ratio = PHOTOS[index][1];
    const turn = angle + (index / tiles.length) * Math.PI * 2;
    const spread = turn + 0.17 * Math.sin(2 * turn);
    const depth = (Math.sin(spread) + 1) / 2;
    const tileHeight = base / Math.sqrt(ratio);
    const x = Math.cos(spread) * radiusX;
    const y = Math.sin(spread) * radiusY + Math.cos(spread) * radiusY * 0.22;
    tile.style.width = `${tileHeight * ratio}px`;
    tile.style.height = `${tileHeight}px`;
    tile.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(0.6 + depth * 0.62).toFixed(3)})`;
    tile.style.zIndex = Math.round(depth * 100);
  });
}

/**
 * Slow ring of park photos behind the landing headline. Decorative: photos load
 * after the page, motion stops off screen and with reduced motion.
 */
export default function PhotoRing() {
  const ringRef = useRef(null);

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring) return undefined;
    const tiles = [...ring.children];
    let angle = START_ANGLE;
    let frame = 0;
    let last = 0;
    placePhotos(ring, tiles, angle);
    ring.dataset.ready = 'true';

    const step = (time) => {
      if (last) {
        angle += Math.min(time - last, 50) * RADIANS_PER_MS;
        placePhotos(ring, tiles, angle);
      }
      last = time;
      frame = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    };

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const resize = new ResizeObserver(() => placePhotos(ring, tiles, angle));
    resize.observe(ring);
    const visible = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !reduced) {
        if (!frame) frame = requestAnimationFrame(step);
      } else {
        stop();
      }
    });
    visible.observe(ring);

    return () => {
      stop();
      resize.disconnect();
      visible.disconnect();
    };
  }, []);

  return (
    <div ref={ringRef} className="photo-ring" role="img" aria-label="Photos of national parks arranged in a ring">
      {PHOTOS.map(([name]) => (
        <div key={name}>
          <img src={`/landing-ring/${name}.webp`} alt="" decoding="async" fetchPriority="low" />
        </div>
      ))}
    </div>
  );
}
