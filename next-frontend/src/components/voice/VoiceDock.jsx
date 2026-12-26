'use client';

import { useEffect, useRef } from 'react';
import { Maximize } from '@components/icons';
import { useVoiceSession } from '@/context/VoiceSessionContext';
import useVoiceActivity from '@/hooks/useVoiceActivity';
import { getVoiceErrorText } from '@/lib/voiceStatusCopy';
import VoiceAuthGate from './VoiceAuthGate';
import { VoiceControls, VoiceIdle, VoiceStopped, VoiceWho } from './VoiceParts';

/** The call beside the page: a card on tablets and desktop, a sheet at the bottom on phones. */
export default function VoiceDock() {
  const session = useVoiceSession();
  const {
    status, transcript, isToolCalling, responsePending, error, authRequired, permissionDenied,
    userMuted, audioLevel, parkCode, pagePath, endCall, retry, expand, toggleMute,
  } = session;
  const activity = useVoiceActivity(session);

  const panelRef = useRef(null);
  const replyRef = useRef(null);
  const stickRef = useRef(true);

  useEffect(() => {
    panelRef.current?.querySelector('button')?.focus?.();
  }, []);

  const lastAssistant = [...transcript].reverse().find((m) => m.role === 'assistant');
  const latestReply = lastAssistant?.text || '';

  useEffect(() => {
    const el = replyRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [latestReply, lastAssistant?.streaming]);

  if (authRequired) {
    return (
      <div ref={panelRef} className="trailie-voice-dock" role="region" aria-label="Talk to Trailie">
        <VoiceAuthGate onDismiss={endCall} />
      </div>
    );
  }

  const stopped = permissionDenied || status === 'error';
  const waiting = responsePending || isToolCalling;

  return (
    <div ref={panelRef} className="trailie-voice-dock" role="region" aria-label="Talk to Trailie">
      <div className="trailie-voice-head">
        <VoiceWho activity={activity} />
        <button type="button" className="trailie-icon-btn" onClick={expand} aria-label="Open full screen" title="Full screen">
          <Maximize className="h-5 w-5" />
        </button>
      </div>

      {latestReply ? (
        <div
          ref={replyRef}
          className="trailie-voice-reply"
          data-waiting={waiting || undefined}
          onScroll={() => {
            const el = replyRef.current;
            if (!el) return;
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
        >
          <p>
            {latestReply}
            {lastAssistant?.streaming ? <span className="trailie-voice-caret" /> : null}
          </p>
        </div>
      ) : stopped ? null : (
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
