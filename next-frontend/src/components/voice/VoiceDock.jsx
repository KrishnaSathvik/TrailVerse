'use client';

import { useEffect, useRef } from 'react';
import { Maximize } from '@components/icons';
import { useVoiceSession } from '@/context/VoiceSessionContext';
import useStickToBottom from '@/hooks/useStickToBottom';
import useVoiceActivity from '@/hooks/useVoiceActivity';
import { getVoiceErrorText } from '@/lib/voiceStatusCopy';
import VoiceAuthGate from './VoiceAuthGate';
import { VoiceControls, VoiceIdle, VoiceStopped, VoiceWho } from './VoiceParts';
import VoiceWords from './VoiceWords';

/** The call beside the page: a card on tablets and desktop, a sheet at the bottom on phones. */
export default function VoiceDock() {
  const session = useVoiceSession();
  const {
    status, transcript, error, authRequired, permissionDenied,
    userMuted, audioLevel, parkCode, pagePath, endCall, retry, expand, toggleMute,
  } = session;
  const activity = useVoiceActivity(session);

  const panelRef = useRef(null);

  useEffect(() => {
    panelRef.current?.querySelector('button')?.focus?.();
  }, []);

  // The latest question stays on top; what Trailie has said to it scrolls under it.
  const asked = transcript.findLastIndex((m) => m.role === 'user');
  const question = transcript[asked];
  const said = transcript.slice(asked + 1);
  const { ref: replyRef, onScroll } = useStickToBottom(transcript);

  if (authRequired) {
    return (
      <div ref={panelRef} className="trailie-voice-dock" role="region" aria-label="Talk to Trailie">
        <VoiceAuthGate onDismiss={endCall} />
      </div>
    );
  }

  const stopped = permissionDenied || status === 'error';

  return (
    <div ref={panelRef} className="trailie-voice-dock" role="region" aria-label="Talk to Trailie">
      <div className="trailie-voice-head">
        <VoiceWho activity={activity} />
        <button type="button" className="trailie-icon-btn" onClick={expand} aria-label="Open full screen" title="Full screen">
          <Maximize className="h-5 w-5" />
        </button>
      </div>

      {question ? (
        <p className="trailie-voice-ask">
          <span className="sr-only">You: </span>
          <span>{question.text}</span>
        </p>
      ) : null}

      {said.length ? (
        <div ref={replyRef} className="trailie-voice-reply" onScroll={onScroll}>
          {said.map((msg, i) => (
            <div key={msg.id || i} className="trailie-voice-said">
              <VoiceWords text={msg.text} sources={msg.sources} />
            </div>
          ))}
        </div>
      ) : question || stopped ? null : (
        <VoiceIdle parkCode={parkCode} pagePath={pagePath} />
      )}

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
        />
      )}
    </div>
  );
}
