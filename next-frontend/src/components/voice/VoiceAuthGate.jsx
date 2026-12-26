'use client';

import { X } from '@components/icons';
import { VoiceWho } from './VoiceParts';

/**
 * Guest limit reached. The call is already closed, so there is no mute or end.
 */
export default function VoiceAuthGate({ onDismiss, large = false }) {
  return (
    <>
      <div className="trailie-voice-head">
        <VoiceWho />
        <button type="button" className="trailie-icon-btn" onClick={onDismiss} aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className={`trailie-voice-gate${large ? ' trailie-voice-gate--large' : ''}`}>
        <div aria-live="polite">
          <p className={large ? 'tv-h2' : 'tv-h3'}>
            Keep talking <span className="tv-soft">with a free account.</span>
          </p>
          <p className="trailie-voice-gate__copy">You’ve used your free voice chats for now.</p>
        </div>
        <div className="trailie-voice-actions">
          <a href="/signup" className="tv-btn tv-btn--go">Create account</a>
          <a href="/login" className="tv-btn">Log in</a>
        </div>
      </div>
    </>
  );
}
