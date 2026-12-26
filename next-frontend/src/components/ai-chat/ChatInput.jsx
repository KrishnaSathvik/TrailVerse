import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send } from '@components/icons';

const INPUT_MIN_HEIGHT = 54;
const INPUT_MAX_HEIGHT = 132;
const SEND_SIZE = 44;

const ChatInput = ({
  onSend,
  disabled = false,
  placeholder = 'Type your message...',
  initialValue = '',
  draft = null,
  onVisible = null,
}) => {
  const [message, setMessage] = useState(initialValue);
  const [isComposing, setIsComposing] = useState(false);
  const [inputHeight, setInputHeight] = useState(INPUT_MIN_HEIGHT);
  const [isMultiline, setIsMultiline] = useState(false);
  const inputRef = useRef(null);
  const singleLineHeightRef = useRef(INPUT_MIN_HEIGHT);
  const onVisibleRef = useRef(onVisible);
  useEffect(() => {
    onVisibleRef.current = onVisible;
  }, [onVisible]);

  // Analytics only: tell the parent once when the composer is at least half on
  // screen. Changes nothing about how the composer looks or behaves.
  useEffect(() => {
    const el = inputRef.current;
    if (!el || !onVisibleRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) return;
      observer.disconnect();
      try {
        onVisibleRef.current?.();
      } catch {
        // ignore
      }
    }, { threshold: [0.5] });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!draft) return;
    setMessage(previous => draft.preserveExisting && previous.trim() ? previous : draft.text);
    inputRef.current?.focus();
  }, [draft]);

  const measureInput = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;

    el.style.height = 'auto';
    const scrollHeight = Math.min(
      Math.max(el.scrollHeight, INPUT_MIN_HEIGHT),
      INPUT_MAX_HEIGHT
    );

    if (!message.trim()) {
      singleLineHeightRef.current = scrollHeight;
    }

    const baseline = singleLineHeightRef.current;
    const hasNewline = message.includes('\n');
    const multiline = hasNewline || scrollHeight > baseline + 2;
    const nextHeight = multiline ? scrollHeight : baseline;

    el.style.height = `${nextHeight}px`;
    setInputHeight(nextHeight);
    setIsMultiline(multiline);
  }, [message]);

  useEffect(() => {
    measureInput();
  }, [measureInput]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver(() => {
      if (!message.trim()) {
        measureInput();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [measureInput, message]);

  const submit = () => {
    const text = message.trim();
    if (!text || disabled) return;
    onSend?.(text);
    setMessage('');
    inputRef.current?.focus();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submit();
  };

  const handleKeyDown = (e) => {
    if (isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const canSend = Boolean(message.trim()) && !disabled;

  return (
    <form onSubmit={handleSubmit} className="trailie-composer relative w-full" aria-label="Chat composer">
      <label htmlFor="chat-input" className="sr-only">
        Message
      </label>
      <div
        className={`trailie-composer__surface ${isMultiline ? 'items-end' : 'items-center'}`}
      >
        <textarea
          id="chat-input"
          ref={inputRef}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          disabled={disabled}
          placeholder={placeholder}
          rows={1}
          className="box-border min-w-0 flex-1 resize-none border-0 bg-transparent px-3 py-3.5 text-base leading-normal outline-none shadow-none ring-0 transition-colors disabled:cursor-not-allowed disabled:opacity-100 scrollbar-thin focus:border-0 focus:outline-none focus:ring-0 sm:px-4"
          style={{
            color: 'var(--text-primary)',
            height: `${inputHeight}px`,
            minHeight: `${INPUT_MIN_HEIGHT}px`,
            maxHeight: `${INPUT_MAX_HEIGHT}px`,
            boxShadow: 'none',
          }}
        />

        <button
          type="submit"
          disabled={!canSend}
          className="trailie-send touch-manipulation disabled:cursor-not-allowed"
          data-ready={canSend || undefined}
          style={{ width: `${SEND_SIZE}px`, height: `${SEND_SIZE}px` }}
          aria-label="Send message"
        >
          <Send className="h-5 w-5 shrink-0" weight="bold" />
        </button>
      </div>

      {message.length > 1500 && (
        <div
          className="absolute -top-9 right-0 rounded-full px-3 py-1 text-sm"
          style={{
            color: message.length > 2000 ? 'var(--error-red)' : 'var(--text-tertiary)',
            backgroundColor: 'var(--bg-secondary)',
          }}
        >
          {message.length} / 2000 characters
        </div>
      )}
    </form>
  );
};

export default ChatInput;
