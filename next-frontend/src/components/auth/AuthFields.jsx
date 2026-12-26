'use client';

import { useId, useState } from 'react';
import { AlertCircle, Check, CheckCircle, Eye, EyeOff, Lock, Mail, User } from '@components/icons';

export function FieldMessage({ id, children, tone = 'error', className = '' }) {
  const Icon = tone === 'good' ? CheckCircle : AlertCircle;
  return (
    <p id={id} className={`acct-field__message ${className}`.trim()} data-tone={tone}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {children}
    </p>
  );
}

const FIELD_ICONS = {
  email: [Mail, 'var(--icon-discovery)'],
  password: [Lock, 'var(--icon-travel)'],
  name: [User, 'var(--icon-nature)'],
};

/** Label, field and its error. Password fields get a show/hide button; `icon` names the one shown inside the field. */
export function TextField({ label, id, error, type = 'text', revealLabel = 'password', icon, children, className = '', ...input }) {
  const ownId = useId();
  const fieldId = id || ownId;
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  const Eyes = visible ? EyeOff : Eye;
  const [FieldIcon, iconColor] = FIELD_ICONS[icon] || [];

  return (
    <div className={className}>
      <label htmlFor={fieldId} className="acct-field__label">{label}</label>
      <div className="relative">
        <input
          {...input}
          id={fieldId}
          type={isPassword && visible ? 'text' : type}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className={['acct-field', isPassword && 'acct-field--reveal', FieldIcon && 'acct-field--icon'].filter(Boolean).join(' ')}
        />
        {FieldIcon && <FieldIcon className="acct-field__icon h-4 w-4" style={{ color: iconColor }} aria-hidden="true" />}
        {isPassword && (
          <button
            type="button"
            aria-label={`${visible ? 'Hide' : 'Show'} ${revealLabel}`}
            onClick={() => setVisible(!visible)}
            className="acct-field__reveal"
          >
            <Eyes className="h-5 w-5" />
          </button>
        )}
      </div>
      {children}
      {error && <FieldMessage id={`${fieldId}-error`}>{error}</FieldMessage>}
    </div>
  );
}

export function PasswordStrength({ label, color, percent }) {
  return (
    <div className="acct-strength">
      <p>
        <span>Password strength:</span>
        <span style={{ color }}>{label}</span>
      </p>
      <div><div style={{ width: `${percent}%`, backgroundColor: color }} /></div>
    </div>
  );
}

export function CheckField({ checked, onChange, children }) {
  return (
    <label className="acct-check">
      <input type="checkbox" checked={checked} onChange={onChange} className="sr-only peer" />
      <span className="acct-check__box" data-checked={checked || undefined} aria-hidden="true">
        {checked && <Check className="h-4 w-4" />}
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
