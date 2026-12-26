/** Three quiet dots while Trailie connects, thinks or looks something up. */
export default function VoiceThinkingDots({ className = '', size = 'md' }) {
  return (
    <span
      className={`trailie-voice-think-dots ${className}`.trim()}
      aria-hidden="true"
      style={{ '--dot-size': size === 'lg' ? '8px' : '6px' }}
    >
      <i /><i /><i />
    </span>
  );
}
