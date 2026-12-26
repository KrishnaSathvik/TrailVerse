'use client';

import React, { useState } from 'react';
import { Facebook, Instagram, Pinterest } from '@components/icons';

const KRISHNA = {
  name: 'Krishna',
  title: 'TrailVerse & Trailie founder',
  photo: '/authors/krishna.png',
  bio: 'I build TrailVerse and Trailie to help travelers plan smarter national park and outdoor trips. I\'m also an astrophotographer and park nerd, with 17+ U.S. national parks visited and counting.',
};

const AUTHOR_SOCIALS = [
  {
    id: 'facebook',
    label: 'Facebook (@travelswithkrishna)',
    href: 'https://www.facebook.com/travelswithkrishna/',
    Icon: Facebook,
  },
  {
    id: 'instagram',
    label: 'Instagram (@travelswithkrishna)',
    href: 'https://www.instagram.com/travelswithkrishna/',
    Icon: Instagram,
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    href: 'https://pin.it/2N6K1Iz',
    Icon: Pinterest,
  },
];

const AUTHOR_MATCHES = ['Krishna Sathvik', 'Krishna', 'TrailVerse Team', 'Admin'];

export function isKnownBlogAuthor(author) {
  return AUTHOR_MATCHES.includes(author);
}

export default function AuthorBioCard({ author }) {
  const [imgError, setImgError] = useState(false);

  if (!isKnownBlogAuthor(author)) {
    return null;
  }

  const { name, title, photo, bio } = KRISHNA;

  return (
    <div className="article-author">
      {imgError ? (
        <div className="article-author__photo grid place-items-center text-xl" aria-hidden="true">{name[0]}</div>
      ) : (
        <img src={photo} alt={name} className="article-author__photo" onError={() => setImgError(true)} />
      )}
      <div className="min-w-0">
        <p className="tv-h3">
          {name} <span className="tv-soft">{title}</span>
        </p>
        <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{bio}</p>
        <div className="mt-2 -ml-3 flex">
          {AUTHOR_SOCIALS.map(({ id, label, href, Icon }) => (
            <a
              key={id}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
              className="grid h-11 w-11 place-items-center rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
            >
              <Icon className="h-5 w-5" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
