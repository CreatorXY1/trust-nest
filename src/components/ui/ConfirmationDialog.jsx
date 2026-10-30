import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import '../../styles/confirmation-dialog.css';

/**
 * Details list sub-component for structured metadata display.
 */
export function ConfirmationDialogDetails({ items = [], className = '' }) {
  if (!items.length) return null;
  return (
    <div className={`tn-confirm-dialog-details ${className}`.trim()}>
      {items.map((item, idx) => (
        <div key={item.label || idx} className="tn-confirm-dialog-detail-row">
          <span className="tn-confirm-dialog-detail-label">{item.label}</span>
          <span className="tn-confirm-dialog-detail-value">{item.value}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Checklist sub-component for pre-submission verification steps.
 */
export function ConfirmationDialogChecklist({ items = [], title = 'Pre-submission checklist', className = '' }) {
  if (!items.length) return null;
  return (
    <div className={`tn-confirm-dialog-checklist ${className}`.trim()}>
      {title && <span className="tn-confirm-dialog-checklist-title">{title}</span>}
      {items.map((item, idx) => (
        <div key={idx} className="tn-confirm-dialog-checklist-item">
          <span className="tn-confirm-dialog-checklist-bullet" aria-hidden="true">
            <Check size={11} strokeWidth={3} />
          </span>
          <span>{item}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Action buttons footer sub-component.
 */
export function ConfirmationDialogActions({ children, className = '' }) {
  return (
    <div className={`tn-confirm-dialog-actions ${className}`.trim()}>
      {children}
    </div>
  );
}

/**
 * Content container sub-component.
 */
export function ConfirmationDialogContent({ children, className = '' }) {
  return (
    <div className={className}>
      {children}
    </div>
  );
}

/**
 * Accessible, themed, action-specific confirmation dialog component.
 */
export default function ConfirmationDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  variant = 'primary', // 'primary' | 'warning' | 'destructive' | 'success'
  icon = null,
  details = [],
  explanation = '',
  checklist = [],
  reason = '',
  onReasonChange = null,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Provide a reason (required)',
  reasonRequired = false,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loading: externalLoading = false,
  error: externalError = '',
  children = null,
  className = '',
}) {
  const [internalLoading, setInternalLoading] = useState(false);
  const [internalError, setInternalError] = useState('');
  const [reasonFieldError, setReasonFieldError] = useState('');

  const isBusy = externalLoading || internalLoading;
  const currentError = externalError || internalError;

  const titleId = useId();
  const descId = useId();
  const panelRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const submittingRef = useRef(false);

  // Sync / clear error when dialog opens or closes
  useEffect(() => {
    if (isOpen) {
      setInternalError('');
      setReasonFieldError('');
      submittingRef.current = false;
    }
  }, [isOpen]);

  // Lock body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Keyboard navigation & Focus management
  useEffect(() => {
    if (!isOpen) return undefined;

    const previouslyFocused = document.activeElement;
    const panel = panelRef.current;
    const focusableSelector = [
      'button:not([disabled])',
      'input:not([disabled])',
      'textarea:not([disabled])',
      'select:not([disabled])',
      'a[href]',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');

    // Initial focus on cancel button or first focusable
    const timer = setTimeout(() => {
      if (cancelBtnRef.current && !cancelBtnRef.current.disabled) {
        cancelBtnRef.current.focus();
      } else {
        const firstFocusable = panel?.querySelector(focusableSelector);
        firstFocusable?.focus();
      }
    }, 30);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!isBusy) {
          event.preventDefault();
          onClose?.();
        }
        return;
      }

      if (event.key !== 'Tab') return;

      const focusables = panel ? [...panel.querySelectorAll(focusableSelector)] : [];
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && !isBusy) {
      onClose?.();
    }
  };

  const handleCancel = () => {
    if (!isBusy) {
      onClose?.();
    }
  };

  const handleConfirmSubmit = async (e) => {
    e?.preventDefault();
    if (isBusy || submittingRef.current) return;

    // Reason validation if required
    if (reasonRequired && !String(reason ?? '').trim()) {
      setReasonFieldError('A valid reason is required to proceed.');
      return;
    }
    setReasonFieldError('');

    try {
      submittingRef.current = true;
      setInternalLoading(true);
      setInternalError('');

      const result = await onConfirm?.();

      // If handler returned an object like { ok: false, error }
      if (result && typeof result === 'object' && result.ok === false) {
        setInternalError(result.error || 'The operation failed. Please try again.');
        return;
      }

      // Successful execution: close modal
      onClose?.();
    } catch (err) {
      setInternalError(err?.message || 'An unexpected error occurred. Please try again.');
    } finally {
      submittingRef.current = false;
      setInternalLoading(false);
    }
  };

  const variantClass = `tn-confirm-dialog-panel--${variant}`;

  return (
    <div
      className="tn-confirm-dialog-backdrop"
      onClick={handleBackdropClick}
      data-testid="confirmation-modal-backdrop"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`tn-confirm-dialog-panel ${variantClass} ${className}`.trim()}
        onClick={(e) => e.stopPropagation()}
        data-testid="confirmation-modal-panel"
      >
        {/* Header */}
        <div className="tn-confirm-dialog-header">
          {icon && (
            <div className="tn-confirm-dialog-icon" aria-hidden="true">
              {icon}
            </div>
          )}
          <div className="tn-confirm-dialog-title-group">
            {title && (
              <h2 id={titleId} className="tn-confirm-dialog-title">
                {title}
              </h2>
            )}
            {description && (
              <p id={descId} className="tn-confirm-dialog-description">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="tn-confirm-dialog-close-btn"
            onClick={handleCancel}
            disabled={isBusy}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content body */}
        <ConfirmationDialogContent>
          {/* Structured Details */}
          {details?.length > 0 && <ConfirmationDialogDetails items={details} />}

          {/* Explanation */}
          {explanation && (
            <p className="tn-confirm-dialog-explanation">{explanation}</p>
          )}

          {/* Pre-submission Checklist */}
          {checklist?.length > 0 && <ConfirmationDialogChecklist items={checklist} />}

          {/* Optional / Required Reason Field */}
          {onReasonChange && (
            <div className="tn-confirm-dialog-reason-wrapper">
              <label htmlFor="confirm-dialog-reason-input" className="tn-confirm-dialog-reason-label">
                {reasonLabel}{reasonRequired ? ' *' : ''}
              </label>
              <textarea
                id="confirm-dialog-reason-input"
                className="tn-confirm-dialog-reason-textarea"
                value={reason}
                onChange={(e) => {
                  onReasonChange(e.target.value);
                  if (reasonFieldError) setReasonFieldError('');
                }}
                placeholder={reasonPlaceholder}
                maxLength={1024}
                disabled={isBusy}
                rows={3}
              />
              {reasonFieldError && (
                <p className="tn-confirm-dialog-reason-error" role="alert">
                  {reasonFieldError}
                </p>
              )}
            </div>
          )}

          {/* Inline Error Notice */}
          {currentError && (
            <div className="tn-confirm-dialog-error" role="alert">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{currentError}</span>
            </div>
          )}

          {children}
        </ConfirmationDialogContent>

        {/* Actions Footer */}
        <ConfirmationDialogActions>
          <button
            ref={cancelBtnRef}
            type="button"
            className="tn-confirm-dialog-btn-secondary"
            onClick={handleCancel}
            disabled={isBusy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="tn-confirm-dialog-btn-primary"
            onClick={handleConfirmSubmit}
            disabled={isBusy}
            data-testid="confirmation-modal-confirm-btn"
          >
            {isBusy ? (
              <>
                <span className="tn-confirm-dialog-spinner" aria-hidden="true" />
                <span>Processing…</span>
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </ConfirmationDialogActions>
      </div>
    </div>
  );
}

