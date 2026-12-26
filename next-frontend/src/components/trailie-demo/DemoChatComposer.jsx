'use client';

import { Send } from '@components/icons';

/** Read-only composer that mirrors Plan AI ChatInput while the demo “types” a question. */
export default function DemoChatComposer({
  value = '',
  isTyping = false,
  placeholder = 'Where are you thinking of going?',
}) {
  const canSend = Boolean(value.trim());

  return (
    <div className="trailie-composer__surface demo-composer" aria-hidden="true">
      <p style={{ color: value ? 'var(--text-primary)' : 'var(--text-tertiary)' }}>
        {value || placeholder}
        {isTyping && value && <span className="demo-composer__caret" />}
      </p>
      <span className="trailie-send" data-ready={canSend || undefined}>
        <Send className="h-5 w-5 shrink-0" weight="bold" />
      </span>
    </div>
  );
}
