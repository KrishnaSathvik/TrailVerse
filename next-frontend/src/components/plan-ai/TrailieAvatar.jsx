'use client';

import React from 'react';

const TRAILIE_AVATAR_SRC = '/brand/trailie-avatar-256.webp';

/**
 * Trailie assistant avatar: full circular picture, no extra badge or ring.
 */
export default function TrailieAvatar({ className = '' }) {
  return (
    <img
      src={TRAILIE_AVATAR_SRC}
      alt="Trailie"
      width={40}
      height={40}
      decoding="async"
      className={`flex-shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover ${className}`}
    />
  );
}
