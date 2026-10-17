import React, { useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  autoComplete: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  placeholder?: string;
}

export function PasswordField({ id, label, value, onChange, autoComplete, error, hint, disabled, placeholder }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div className="admin-auth-field">
      <Label htmlFor={id}>{label}<span className="admin-auth-required" aria-hidden="true">*</span></Label>
      <div className="admin-auth-password">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="admin-auth-password__toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? (
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c5.3 0 8.8 5.2 9.5 6.5a1 1 0 0 1 0 1c-.4.8-1.4 2.1-2.7 3.3M6.2 6.2C3.9 7.7 2.8 9.9 2.5 11.5a1 1 0 0 0 0 1c.7 1.3 4.2 6.5 9.5 6.5a9 9 0 0 0 2.2-.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" strokeWidth="1.7"/></svg>
          )}
        </Button>
      </div>
      {error && <p id={errorId} className="admin-auth-field__error">{error}</p>}
      {!error && hint && <p id={hintId} className="admin-auth-field__hint">{hint}</p>}
    </div>
  );
}
