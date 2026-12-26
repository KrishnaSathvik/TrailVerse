'use client';

import React, { useEffect, useCallback } from 'react';
import Image from 'next/image';
import { Camera, Globe, Mail, MapPin, X } from '@components/icons';
import Button from '../common/Button';
import UnifiedAvatarSelector from './UnifiedAvatarSelector';

function isImageAvatar(avatar) {
  if (!avatar || typeof avatar !== 'string') return false;
  return (
    avatar.startsWith('http') ||
    avatar.startsWith('/') ||
    avatar.startsWith('data:')
  );
}

function AvatarDisplay({ profileData }) {
  const key = `${profileData.avatar}-${profileData.avatarVersion}`;

  if (profileData.avatar && !isImageAvatar(profileData.avatar)) {
    return <span key={key} className="profile-avatar__emoji">{profileData.avatar}</span>;
  }

  return (
    <Image
      key={key}
      src={`${profileData.avatar}${profileData.avatar?.includes('?') ? '&' : '?'}v=${profileData.avatarVersion}`}
      alt={`${profileData.firstName} ${profileData.lastName}`}
      width={128}
      height={128}
      unoptimized
    />
  );
}

const ProfileHero = ({
  profileData,
  isChangingAvatar,
  isSavingAvatar = false,
  onChangeAvatarStart,
  onCancelAvatarChange,
  onSaveAvatar,
  onAvatarChange,
  user,
}) => {
  const handleEscape = useCallback(
    (event) => {
      if (event.key === 'Escape' && isChangingAvatar && !isSavingAvatar) {
        onCancelAvatarChange();
      }
    },
    [isChangingAvatar, isSavingAvatar, onCancelAvatarChange]
  );

  useEffect(() => {
    if (!isChangingAvatar) return undefined;
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isChangingAvatar, handleEscape]);

  useEffect(() => {
    if (!isChangingAvatar) return undefined;
    const mq = window.matchMedia('(max-width: 1023px)');
    const lockScroll = () => {
      if (mq.matches) {
        document.body.style.overflow = 'hidden';
      }
    };
    lockScroll();
    const onChange = () => lockScroll();
    mq.addEventListener('change', onChange);
    return () => {
      document.body.style.overflow = '';
      mq.removeEventListener('change', onChange);
    };
  }, [isChangingAvatar]);

  const { website } = profileData;

  return (
    <header className="profile-top">
      <div className="profile-top__row">
        <button
          type="button"
          onClick={onChangeAvatarStart}
          disabled={isChangingAvatar || isSavingAvatar}
          aria-label="Change profile photo"
          aria-expanded={isChangingAvatar}
          className="profile-avatar"
          data-editing={isChangingAvatar || undefined}
        >
          <AvatarDisplay profileData={profileData} />
        </button>

        <div className="min-w-0">
          <h1 className="tv-h1">
            {profileData.firstName || profileData.lastName
              ? `${profileData.firstName} ${profileData.lastName}`.trim()
              : 'Complete Your Profile'}
          </h1>
          <p className="tv-lead">
            Manage your account details, saved parks, reviews, and planning history in one place.
          </p>
          <div className="profile-contact">
            <span><Mail className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />{profileData.email}</span>
            {profileData.location && <span><MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{profileData.location}</span>}
            {website && (
              <a href={website.startsWith('http') ? website : `https://${website}`} target="_blank" rel="noopener noreferrer">
                <Globe className="h-4 w-4" style={{ color: 'var(--icon-water)' }} aria-hidden="true" />{website.replace(/^https?:\/\//, '')}
              </a>
            )}
          </div>
          {profileData.bio && <p className="profile-bio">{profileData.bio}</p>}
        </div>

        {!isChangingAvatar && (
          <Button onClick={onChangeAvatarStart} variant="secondary" size="sm" icon={Camera}>
            Change photo
          </Button>
        )}
      </div>

      {/* Below 1024px this is a sheet over the page, above it a panel under the name */}
      {isChangingAvatar && (
        <div className="avatar-editor" role="presentation" onClick={isSavingAvatar ? undefined : onCancelAvatarChange}>
          <div role="dialog" aria-modal="true" aria-labelledby="avatar-editor-title" onClick={(e) => e.stopPropagation()}>
            <div className="acct-dialog__head">
              <div className="min-w-0">
                <h2 id="avatar-editor-title" className="tv-h2">Change profile photo</h2>
                <p>Pick a generated avatar or upload an image, then save to update your profile.</p>
              </div>
              <button type="button" aria-label="Close" disabled={isSavingAvatar} onClick={onCancelAvatarChange} className="acct-dialog__close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <UnifiedAvatarSelector
              user={user}
              currentAvatar={profileData.avatar}
              onAvatarChange={onAvatarChange}
              onSave={onSaveAvatar}
              onCancel={onCancelAvatarChange}
              isSaving={isSavingAvatar}
            />
          </div>
        </div>
      )}
    </header>
  );
};

export default ProfileHero;
