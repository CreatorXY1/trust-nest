import { Link } from 'react-router-dom';
import TrustBadge from '../ui/TrustBadge';

// ─────────────────────────────────────────────────────────────────────────
// SellerSpotlight
//
// Humanizes the "verified local stores" claim with one real seller pulled
// from products already loaded on the homepage — not invented copy. If none
// of the loaded products carry real seller-trust data, this renders nothing
// rather than spotlight a seller we can't actually back up (same rule
// TrustBadge.jsx already applies to itself).
// ─────────────────────────────────────────────────────────────────────────

export default function SellerSpotlight({ product }) {
  if (!product) return null;

  const hasTrustSignal =
    product.sellerVerified || product.sellerTrustScore != null || product.sellerTrustCategory;
  if (!hasTrustSignal) return null;

  return (
    <section aria-label="Seller spotlight" className="glass rounded-2xl p-5 md:p-6">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gold-600">
        Seller Spotlight
      </p>
      <div className="flex flex-col gap-5 md:flex-row md:items-center">
        <Link to={`/products/${product.id}`} className="flex-shrink-0">
          <div className="h-28 w-28 overflow-hidden rounded-xl bg-gray-100 md:h-32 md:w-32">
            {product.image ? (
              <img
                src={product.image}
                alt={product.name}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : null}
          </div>
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-lg font-display font-semibold text-navy-950">
              {product.businessName || 'Verified business'}
            </h3>
            <TrustBadge
              isVerified={product.sellerVerified}
              score={product.sellerTrustScore}
              category={product.sellerTrustCategory}
              size="sm"
            />
          </div>

          <p className="mt-1 text-sm text-slate-muted">
            One of the local stores behind Home Essential & Tools Portal&apos;s escrow-protected marketplace.
          </p>

          {product.rating ? (
            <p className="mt-2 text-xs text-slate-dim">
              Rated {Number(product.rating).toFixed(1)}★ ({product.reviewCount ?? 0} reviews) for{' '}
              {product.name}
            </p>
          ) : null}

          <Link
            to={`/products/${product.id}`}
            className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-gold-500 transition-colors hover:text-gold-600"
          >
            View product →
          </Link>
        </div>
      </div>
    </section>
  );
}
