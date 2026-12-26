'use client';

import React from 'react';
import { Check } from '@components/icons';
import Button from '@components/common/Button';
import { getSignupPrompt } from '@/lib/planAiSignupPrompts';

/**
 * Full signup pitch card — message limit, early gate, in-chat conversion.
 */
export default function SignupPromptPanel({
  reason,
  parkName,
  onSignup,
  onLogin,
  timeUntilReset = null,
  headingLevel = 'h2',
  className = '',
}) {
  const prompt = getSignupPrompt(reason, { parkName });
  const Heading = headingLevel;

  return (
    <div
      className={`tv-panel ${className}`}
    >
      <div className="pb-4">
        <Heading className="tv-h3 mb-2">{prompt.title}</Heading>
        <p className="text-base mb-4" style={{ color: 'var(--text-secondary)' }}>
          {prompt.subtitle}
        </p>
        <ul className="space-y-1.5 mb-4">
          {prompt.benefits.map((prop) => (
            <li key={prop} className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
              <Check className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
              {prop}
            </li>
          ))}
        </ul>
      </div>

      <div className="h-px" style={{ backgroundColor: 'var(--border)' }} />

      <div className="space-y-2 pt-5">
        <Button onClick={onSignup} variant="success" size="md" className="w-full">
          {prompt.primaryCta}
        </Button>
        <Button onClick={onLogin} variant="secondary" size="md" className="w-full">
          {prompt.secondaryCta}
        </Button>

        {timeUntilReset && (
          <div className="pt-2 text-center">
              <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-tertiary)' }}>
                Or wait for free reset:
              </p>
              <p className="text-xl font-medium" style={{ color: 'var(--text-primary)' }}>
                {timeUntilReset}
              </p>
          </div>
        )}
      </div>
    </div>
  );
}
