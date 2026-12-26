import { Heart } from '@components/icons';

export default function EventSaveButton({ isSaved, onToggle }) {
  const label = isSaved ? 'Remove from saved events' : 'Save event';
  return (
    <button type="button" className="event-save" onClick={onToggle} title={label} aria-label={label} aria-pressed={isSaved}>
      <Heart className="h-5 w-5" weight={isSaved ? 'fill' : 'regular'} style={isSaved ? { color: 'var(--error-red)' } : undefined} aria-hidden="true" />
    </button>
  );
}
