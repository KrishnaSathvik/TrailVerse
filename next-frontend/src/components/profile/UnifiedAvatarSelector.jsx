import React, { useState, useEffect, useCallback } from 'react';
import {
  AVATAR_PICKER_COUNT,
  generateAvatarCollection,
  clearAvatarCache,
} from '../../utils/avatarGenerator';
import AvatarUpload from './AvatarUpload';
import Button from '../common/Button';
import { Check, RefreshCw } from '@components/icons';

/**
 * Unified Avatar Selector - generated avatars + image upload
 */
const UnifiedAvatarSelector = ({
  user,
  currentAvatar,
  onAvatarChange,
  onSave,
  onCancel,
  isSaving = false,
  showGenerated = true,
  showUpload = true,
  className = '',
}) => {
  const [activeTab, setActiveTab] = useState('generated');
  const [avatarOptions, setAvatarOptions] = useState([]);
  const [selectedAvatar, setSelectedAvatar] = useState(currentAvatar);
  const [isGenerating, setIsGenerating] = useState(false);

  const generateNewOptions = useCallback(() => {
    const seed = user?.email || user?.firstName || 'user';
    const options = generateAvatarCollection(seed, AVATAR_PICKER_COUNT);
    setAvatarOptions(options);
  }, [user?.email, user?.firstName]);

  useEffect(() => {
    if (showGenerated) {
      generateNewOptions();
    }
  }, [showGenerated, generateNewOptions]);

  useEffect(() => {
    setSelectedAvatar(currentAvatar);
  }, [currentAvatar]);

  const handleAvatarSelect = (avatarUrl) => {
    setSelectedAvatar(avatarUrl);
    onAvatarChange(avatarUrl);
  };

  const handleRefreshOptions = () => {
    setIsGenerating(true);
    clearAvatarCache();
    const seed = user?.email || user?.firstName || 'user';
    setAvatarOptions(generateAvatarCollection(seed, AVATAR_PICKER_COUNT));
    setIsGenerating(false);
  };

  return (
    <div className={`unified-avatar-selector ${className}`.trim()}>
      {(showGenerated && showUpload) && (
        <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Avatar source">
          {[['generated', 'Generate'], ['upload', 'Upload']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className="tv-chip"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {showGenerated && (!showUpload || activeTab === 'generated') && (
        <div role="tabpanel">
          <p className="mb-5 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
            {AVATAR_PICKER_COUNT} travel-themed looks — each with a different style and color palette.
            Tap refresh for a new batch.
          </p>
          <div className="avatar-grid">
            {avatarOptions.map((option, index) => {
              const isSelected = selectedAvatar === option.url;
              return (
                <button
                  key={option.url || index}
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleAvatarSelect(option.url)}
                  aria-pressed={isSelected}
                  aria-label={option.theme ? `${option.theme} avatar, option ${index + 1}` : `Avatar option ${index + 1}`}
                  title={option.theme || undefined}
                >
                  <img src={option.url} alt="" loading="lazy" decoding="async" />
                  {isSelected && <span aria-hidden="true"><Check className="h-4 w-4" /></span>}
                </button>
              );
            })}
          </div>
          <Button
            onClick={handleRefreshOptions}
            disabled={isGenerating || isSaving}
            loading={isGenerating}
            variant="secondary"
            size="md"
            icon={RefreshCw}
            className="mt-5"
          >
            Generate new set
          </Button>
        </div>
      )}

      {showUpload && (!showGenerated || activeTab === 'upload') && (
        <div role="tabpanel">
          <AvatarUpload onAvatarChange={onAvatarChange} maxSize={5 * 1024 * 1024} disabled={isSaving} />
        </div>
      )}

      <div className="acct-dialog__actions">
        <Button onClick={onCancel} disabled={isSaving} variant="secondary" size="lg">Cancel</Button>
        <Button onClick={onSave} disabled={isSaving} loading={isSaving} variant="success" size="lg">Save photo</Button>
      </div>
    </div>
  );
};

export default UnifiedAvatarSelector;
