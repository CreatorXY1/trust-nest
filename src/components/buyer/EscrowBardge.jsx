export default function EscrowBadge({ size = 'sm', className = '' }) {
  if (size === 'sm') {
    return (
      <span className={`trust-badge tn-order-trust-badge tn-order-trust-badge--escrow text-[11px] ${className}`}>
        <ShieldIcon className="w-3 h-3" />
        Escrow Protected
      </span>
    );
  }

  return (
    <div className={`tn-escrow-panel
      flex items-start gap-3 p-4 rounded-xl
      bg-emerald-50 border border-emerald-200
      ${className}
    `}>
      <div className="tn-escrow-icon w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0 mt-0.5">
        <ShieldIcon className="w-5 h-5 text-emerald-500" />
      </div>
      <div>
        <p className="tn-escrow-title text-sm font-semibold text-emerald-600 mb-0.5">Escrow Protected Transaction</p>
        <p className="text-xs text-slate-muted leading-relaxed">
          Your payment is held securely until you confirm receipt and verify the product condition. Funds are only released to the seller after your approval.
        </p>
      </div>
    </div>
  );
}

// ── Inline Trust Row ──────────────────────────────────────
export function TrustRow({ className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <span className="trust-badge tn-order-trust-badge tn-order-trust-badge--escrow">
        <ShieldIcon className="w-3 h-3" /> Escrow Protected
      </span>
      <span className="trust-badge tn-order-trust-badge tn-order-trust-badge--verified">
        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
        </svg>
        Verified Seller
      </span>
      <span className="trust-badge tn-order-trust-badge tn-order-trust-badge--evidence">
        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
          <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
          <path fillRule="evenodd" d="M4 5a2 2 0 012-2 1 1 0 000 2H6a2 2 0 00-2 2v6a2 2 0 002 2h2a1 1 0 100-2H6V7h1a1 1 0 100-2H6a2 2 0 00-2-2zm8 0a2 2 0 00-2-2 1 1 0 010 2h2a2 2 0 012 2v6a2 2 0 01-2 2h-2a1 1 0 110-2h2V7h-1a1 1 0 110-2H14a2 2 0 00-2-2z" clipRule="evenodd" />
        </svg>
        Evidence Required
      </span>
    </div>
  );
}

function ShieldIcon({ className }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1zm-1 13l-3-3 1.41-1.41L11 11.17l4.59-4.58L17 8l-6 6z" />
    </svg>
  );
}
