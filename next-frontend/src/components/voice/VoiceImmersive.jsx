'use client';

import { useEffect, useRef } from 'react';
import { Minimize } from '@components/icons';
import { useVoiceSession } from '@/context/VoiceSessionContext';
import useVoiceActivity from '@/hooks/useVoiceActivity';
import { getVoiceErrorText } from '@/lib/voiceStatusCopy';
import parkSlugs from '@/data/park-slugs.json';
import VoiceAuthGate from './VoiceAuthGate';
import VoiceConversation from './VoiceConversation';
import { VoiceControls, VoiceIdle, VoiceStopped, VoiceWho } from './VoiceParts';

const parkNameMap = {};
for (const p of parkSlugs) {
  parkNameMap[p.parkCode] = p.fullName;
}

/** The whole conversation in the same centered column as the written Trailie chat. */
export default function VoiceImmersive() {
  const session = useVoiceSession();
  const {
    status, transcript, error, authRequired, permissionDenied, userMuted, audioLevel,
    parkCode, pagePath, endCall, dock, retry, toggleMute,
  } = session;
  const activity = useVoiceActivity(session);

  const returnRef = useRef(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    returnRef.current?.focus?.();
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (authRequired) {
    return (
      <div className="trailie-voice-full" role="dialog" aria-modal="true" aria-label="Talk to Trailie">
        <VoiceAuthGate onDismiss={endCall} large />
      </div>
    );
  }

  const stopped = permissionDenied || status === 'error';
  const place = parkCode ? parkNameMap[parkCode] || parkCode.toUpperCase() : null;

  return (
    <div className="trailie-voice-full" role="dialog" aria-modal="true" aria-label="Talk to Trailie">
      <div className="trailie-voice-head">
        <VoiceWho activity={activity} place={place} />
        <button ref={returnRef} type="button" className="trailie-voice-back" onClick={dock} aria-label="Back to the page">
          <Minimize className="h-5 w-5" />
          <span>Back to the page</span>
        </button>
      </div>

      <VoiceConversation
        transcript={transcript}
        emptyHint={stopped ? null : <VoiceIdle parkCode={parkCode} pagePath={pagePath} large />}
      />

      {error ? <p className="trailie-voice-error" role="alert">{getVoiceErrorText(error, { stopped })}</p> : null}

      {stopped ? (
        <VoiceStopped retry={retry} endCall={endCall} />
      ) : (
        <VoiceControls
          activity={activity}
          audioLevel={audioLevel}
          userMuted={userMuted}
          toggleMute={toggleMute}
          endCall={endCall}
          large
        />
      )}
    </div>
  );
}
