import { useId } from 'react';
import { X } from '@components/icons';

export default function ProfileDialog({ title, description, closeLabel, onClose, closeDisabled = false, actions, children }) {
  const titleId = useId();
  return (
    <div className="acct-overlay animate-fade-in" onClick={closeDisabled ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="acct-dialog animate-scale-in"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="acct-dialog__head">
          <div className="min-w-0">
            <h2 id={titleId} className="tv-h2">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" aria-label={closeLabel} onClick={onClose} disabled={closeDisabled} className="acct-dialog__close disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
        <div className="acct-dialog__actions">{actions}</div>
      </div>
    </div>
  );
}
