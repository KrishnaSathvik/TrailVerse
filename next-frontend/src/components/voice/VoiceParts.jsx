'use client';

import { MicrophoneSlashIcon, PhoneDisconnectIcon } from '@phosphor-icons/react';
import { Microphone } from '@components/icons';
import { createAppIcon } from '@/components/icons/createAppIcon';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import { getSuggestedPrompts, getVoiceErrorText } from '@/lib/voiceStatusCopy';
import VoiceActivityMark from './VoiceActivityMark';

const MicrophoneSlash = createAppIcon(MicrophoneSlashIcon);
const PhoneDisconnect = createAppIcon(PhoneDisconnectIcon);

/** Trailie's picture and name, with what the call is doing right now under it. */
export function VoiceWho({ activity = null, place = null, lastMinute = false }) {
  const isLive = activity?.id === 'listening' || activity?.id === 'hearing';
  return (
    <div className="trailie-voice-who">
      <span aria-hidden="true"><TrailieAvatar className="!h-11 !w-11" /></span>
      <div className="min-w-0">
        <p className="trailie-voice-name">
          Trailie{place ? <span className="tv-soft"> {place}</span> : null}
        </p>
        {activity ? (
          <p className="trailie-voice-status" data-live={isLive || undefined} aria-live="polite" aria-atomic="true">
            {lastMinute ? '1 minute left. ' : ''}{activity.label}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** What to say first. These are examples to say out loud, not buttons. */
export function VoiceIdle({ parkCode, pagePath, large = false }) {
  return (
    <div className={`trailie-voice-idle${large ? ' trailie-voice-idle--large' : ''}`}>
      <p className={large ? 'tv-h2' : 'tv-h3'}>
        Ask about a park <span className="tv-soft">or your next trip.</span>
      </p>
      <p className="trailie-voice-idle__label">Try saying</p>
      <ul>
        {getSuggestedPrompts({ parkCode, pagePath }).slice(0, large ? 3 : 2).map((prompt) => (
          <li key={prompt}>“{prompt}”</li>
        ))}
      </ul>
    </div>
  );
}

/** One bar for the whole call: mute, the sound, end. */
export function VoiceControls({ activity, audioLevel, userMuted, toggleMute, endCall, large = false }) {
  const MuteIcon = userMuted ? MicrophoneSlash : Microphone;
  return (
    <div className="trailie-voice-bar">
      <button
        type="button"
        className="trailie-voice-mute"
        onClick={toggleMute}
        aria-pressed={userMuted}
        aria-label={userMuted ? 'Unmute microphone' : 'Mute microphone'}
      >
        <MuteIcon className="h-5 w-5" />
        {userMuted ? 'Unmute' : 'Mute'}
      </button>
      <span className="trailie-voice-bar__sound">
        <VoiceActivityMark visual={activity.visual} audioLevel={audioLevel} size={large ? 'lg' : 'md'} />
      </span>
      <button type="button" className="trailie-voice-end" onClick={endCall} aria-label="End call">
        <PhoneDisconnect className="h-5 w-5" weight="fill" />
        End
      </button>
    </div>
  );
}

/** Why the call stopped, or what went wrong in it. */
export function VoiceNotice({ error, stopped, timeLimit = null }) {
  if (!error) return null;
  return (
    <p className="trailie-voice-error" role="alert">
      {stopped && timeLimit?.over ? (
        timeLimit.guest ? (
          <>
            Free calls last {timeLimit.minutes} minutes. <a href="/signup">Create a free account</a> for 10 minutes a call.
          </>
        ) : (
          <>You reached the {timeLimit.minutes} minutes a call can last. You can start a new one.</>
        )
      ) : getVoiceErrorText(error, { stopped })}
    </p>
  );
}

/** The call stopped: start it again or close it. */
export function VoiceStopped({ retry, endCall }) {
  return (
    <div className="trailie-voice-actions">
      <button type="button" className="tv-btn tv-btn--go" onClick={retry}>Try again</button>
      <button type="button" className="tv-btn" onClick={endCall}>Close</button>
    </div>
  );
}
