'use client';

import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import useStickToBottom from '@/hooks/useStickToBottom';
import VoiceWords from './VoiceWords';

/**
 * The conversation so far, set like the written Trailie chat: your question on the
 * right, the answer under Trailie's name. Follows the newest message unless the
 * visitor has scrolled up to read.
 */
export default function VoiceConversation({ transcript = [], emptyHint = null }) {
  const { ref, onScroll } = useStickToBottom(transcript);

  if (!transcript.length) {
    return <div className="trailie-voice-convo trailie-voice-convo--empty">{emptyHint}</div>;
  }

  return (
    <div
      ref={ref}
      className="trailie-voice-convo"
      onScroll={onScroll}
      role="log"
      aria-live="polite"
      aria-relevant="additions"
    >
      <div className="trailie-voice-convo__column">
        {transcript.map((msg, i) => {
          const key = msg.id || `${msg.role}-${i}`;
          if (msg.role === 'user') {
            return (
              <p key={key} className="trailie-voice-ask">
                <span className="sr-only">You: </span>
                <span>{msg.text}</span>
              </p>
            );
          }
          return (
            <div key={key} className="trailie-voice-answer">
              <div className="trailie-voice-answer__who">
                <span aria-hidden="true"><TrailieAvatar className="!h-8 !w-8" /></span>
                <p>Trailie{msg.incomplete ? <span className="tv-soft"> interrupted</span> : null}</p>
              </div>
              <VoiceWords text={msg.text} sources={msg.sources} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
