import React, { useEffect } from 'react';
import { X, CheckCircle, AlertCircle, Info } from '@components/icons';

const TYPES = {
  success: { icon: CheckCircle, color: 'var(--icon-success)' },
  error: { icon: AlertCircle, color: 'var(--error)' },
  warning: { icon: AlertCircle, color: 'var(--warning)' },
  info: { icon: Info, color: 'var(--icon-discovery)' },
};

/** One solid message card; the caller places it on screen. Set duration to 0 to keep it open. */
const Toast = ({ message, type = 'info', onClose, duration = 3000 }) => {
  useEffect(() => {
    if (duration) {
      const timer = setTimeout(onClose, duration);
      return () => clearTimeout(timer);
    }
  }, [duration, onClose]);

  const { icon: Icon, color } = TYPES[type] || TYPES.info;

  return (
    <div
      className="animate-slide-in pointer-events-auto flex w-full min-w-[280px] max-w-md items-center gap-3 rounded-[20px] py-2 pl-5 pr-2 shadow-xl motion-reduce:animate-none!"
      style={{ backgroundColor: 'var(--raise)', color: 'var(--text-primary)' }}
    >
      <Icon className="h-5 w-5 flex-shrink-0" style={{ color }} />
      <p className="flex-1 text-[0.9375rem] font-medium leading-snug">{message}</p>
      <button
        type="button"
        onClick={onClose}
        className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full hover:bg-[var(--surface)]"
        style={{ color: 'var(--text-tertiary)' }}
        aria-label="Close"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
};

export default Toast;
