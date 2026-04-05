import { forwardRef } from 'react';

const Input = forwardRef(function Input(
  { label, error, helper, prefix, suffix, className = '', wrapClass = '', ...props },
  ref
) {
  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label className="text-sm font-medium text-slate-muted">
          {label}
          {props.required && <span className="text-red-400 ml-1">*</span>}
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
          className={`
            form-input
            ${prefix  ? 'pl-9'  : ''}
            ${suffix  ? 'pr-10' : ''}
            ${error   ? 'error' : ''}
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
      {error  && <p className="text-xs text-red-400">{error}</p>}
      {!error && helper && <p className="text-xs text-slate-dim">{helper}</p>}
    </div>
  );
});

export default Input;

// ── Textarea variant ──────────────────────────────────────
export function Textarea({ label, error, className = '', wrapClass = '', ...props }) {
  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label className="text-sm font-medium text-slate-muted">
          {label}
          {props.required && <span className="text-red-400 ml-1">*</span>}
        </label>
      )}
      <textarea
        className={`form-input resize-none ${error ? 'error' : ''} ${className}`}
        rows={4}
        {...props}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

// ── Select variant ────────────────────────────────────────
export function Select({ label, error, className = '', wrapClass = '', children, ...props }) {
  return (
    <div className={`flex flex-col gap-1.5 ${wrapClass}`}>
      {label && (
        <label className="text-sm font-medium text-slate-muted">
          {label}
        </label>
      )}
      <select
        className={`form-input cursor-pointer ${error ? 'error' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}