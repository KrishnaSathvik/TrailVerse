import React from 'react';
import { ArrowRight } from '@components/icons';

const SuggestedPrompts = ({
  prompts,
  onSelect,
  title = 'Suggested prompts',
  subtitle = null,
  mobileMax = null,
  hideTitle = false,
}) => {
  const defaultPrompts = [
    'Make this trip less strenuous',
    'Add more photography spots',
    'What should I pack?',
    'Show me Day 2 details',
  ];

  const promptsToShow = prompts || defaultPrompts;

  if (promptsToShow.length === 0) return null;

  return (
    <div>
      {title && !hideTitle && (
        <p className="mb-3 text-[0.9375rem] text-[var(--text-tertiary)]">
          {title}
        </p>
      )}
      {subtitle && (
        <p className="-mt-2 mb-3 text-sm text-[var(--text-tertiary)]">
          {subtitle}
        </p>
      )}

      <div className="trailie-starters">
        {promptsToShow.map((prompt, index) => {
          const text = typeof prompt === 'object' ? prompt.text : prompt;
          const label = typeof prompt === 'object' ? (prompt.label || prompt.text) : prompt;
          const hideOnMobile = mobileMax != null && index >= mobileMax;

          return (
            <button
              key={index}
              onClick={() => onSelect(text)}
              aria-label={`Use prompt: ${label}`}
              title={text !== label ? text : undefined}
              className={`trailie-starter-prompt ${hideOnMobile ? 'max-sm:hidden' : ''}`}
            >
              <span className="min-w-0 break-words">{label}</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default SuggestedPrompts;
