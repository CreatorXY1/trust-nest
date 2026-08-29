import { forwardRef, useId } from 'react';

const Input = forwardRef(function Input(
  { label, error, helper, helperClassName = '', prefix, suffix, className = '', wrapClass = '', id, ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? `input-${generatedId}`;

  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-slate-muted">
          {label}
          {props.required && <span aria-hidden="true" className="text-red-400 ml-1">*</span>}
        </label>
      )}
      <div className="relative flex items-center">
        {prefix && (
          <span className="absolute left-3 text-slate-dim pointer-events-none text-sm">
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`
            form-input
            ${prefix ? 'pl-9' : ''}
            ${suffix ? 'pr-10' : ''}
            ${error ? 'error' : ''}
            ${className}
          `}
          {...props}
        />
        {suffix && (
          <span className="absolute right-3 text-slate-dim pointer-events-none text-sm">
            {suffix}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {!error && helper && <p className={`text-xs text-slate-dim ${helperClassName}`}>{helper}</p>}
    </div>
  );
});

export default Input;

// ── Textarea variant ──────────────────────────────────────
export function Textarea({ label, error, className = '', wrapClass = '', id, ...props }) {
  const generatedId = useId();
  const textareaId = id ?? `textarea-${generatedId}`;

  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label htmlFor={textareaId} className="text-sm font-medium text-slate-muted">
          {label}
          {props.required && <span aria-hidden="true" className="text-red-400 ml-1">*</span>}
        </label>
      )}
      <textarea
        id={textareaId}
        className={`form-input resize-none ${error ? 'error' : ''} ${className}`}
        rows={4}
        {...props}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

// ── Select variant ────────────────────────────────────────
export function Select({ label, error, className = '', wrapClass = '', children, id, ...props }) {
  const generatedId = useId();
  const selectId = id ?? `select-${generatedId}`;

  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-slate-muted">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`form-input cursor-pointer ${error ? 'error' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
