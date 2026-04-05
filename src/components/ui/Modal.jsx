import { useEffect } from 'react';

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  className = '',
  backdropClassName = '',
}) {
  const sizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-6xl' };

  useEffect(() => {
    if (isOpen) document.body.style.overflow = 'hidden';
    else        document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose?.(); };
    if (isOpen) window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-navy-950/80 backdrop-blur-sm ${backdropClassName}`}
        onClick={onClose}
      />
      {/* Panel */}
      <div
        className={`
          relative w-full glass rounded-2xl overflow-hidden
          shadow-[0_8px_48px_rgba(0,0,0,0.6)]
          animate-bounce-in
          ${sizes[size] ?? sizes.md}
          ${className}
        `}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-navy-400/30">
            <h3 className="text-lg font-semibold font-display">{title}</h3>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-muted hover:text-slate-text hover:bg-navy-400 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}
        {/* Body */}
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

// ── Confirm Dialog ────────────────────────────────────────
export function ConfirmDialog({ isOpen, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = false }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <p className="text-slate-muted mb-6">{message}</p>
      <div className="flex gap-3 justify-end">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-muted hover:text-slate-text hover:bg-navy-400 transition-colors">
          Cancel
        </button>
        <button
          onClick={() => { onConfirm?.(); onClose?.(); }}
          className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
            danger
              ? 'bg-red-500 hover:bg-red-600 text-white'
              : 'bg-gold-400 hover:bg-gold-300 text-navy-900'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
