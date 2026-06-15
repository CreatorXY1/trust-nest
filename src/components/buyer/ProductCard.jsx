import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import Button from '../ui/Button';
import TrustBadge from '../../components/ui/TrustBadge';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

export default function ProductCard({ product }) {
  const { addItem } = useCart();
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const { formatAmount } = useCurrency();
  const [added, setAdded] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Use explicit discount from seller only if set (> 0)
  const discount = product.discount > 0 ? product.discount : null;

  const handleAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Redirect to login if not authenticated
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/products/${product.id}` } });
      return;
    }
    if (!isBuyerUser(user)) {
      navigate(getPortalHome(user), { replace: true });
      return;
    }
    addItem(product, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  return (
    <Link to={`/products/${product.id}`} className="group block">
      <div className="product-card glass rounded-xl overflow-hidden h-full flex flex-col">
        {/* Image */}
        <div className="relative aspect-square overflow-hidden bg-gray-100">
          {!imgError && product.image ? (
            <img
              src={product.image}
              alt={product.name}
              className="product-img w-full h-full object-cover"
              onError={() => setImgError(true)}
              loading="lazy"
            />
          ) : (
            <PlaceholderImage name={product.name} />
          )}

          {/* Discount badge - only show if seller explicitly set discount > 0 */}
          {discount && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-red-500 text-white text-xs font-bold">
              -{discount}%
            </span>
          )}

          {/* Escrow badge */}
          <span className="absolute top-2 right-2 trust-badge text-[10px]">
            <ShieldMiniIcon />
            Escrow
          </span>

          {/* Quick-add overlay */}
          <div className="absolute inset-x-0 bottom-0 translate-y-full group-hover:translate-y-0 transition-transform duration-250 p-2">
            <button
              onClick={handleAdd}
              className={`
                w-full py-2 rounded-lg text-xs font-semibold transition-all duration-200
                ${added
                  ? 'bg-emerald-500 text-white'
                  : 'bg-orange-400 text-white hover:bg-orange-500'}
              `}
            >
              {added ? '✓ Added to Cart' : '+ Add to Cart'}
            </button>
          </div>
        </div>

        {/* Info */}
        <div className="p-3 flex flex-col gap-1 flex-1">
          {/* Seller and trust */}
          <div className="flex items-center gap-2">
            <p className="text-[11px] text-slate-dim truncate">{product.sellerName}</p>
            <div className="ml-auto">
              <TrustBadge isVerified={product.sellerVerified} score={product.sellerTrustScore} category={product.sellerTrustCategory} size="sm" />
            </div>
          </div>
          {product.condition === 'USED' && (
            <p className="text-[11px] text-orange-500 truncate">
              {product.conditionNote ? `Used - ${product.conditionNote}` : 'Used item'}
            </p>
          )}

          {/* Name */}
          <h3 className="text-sm font-semibold font-display text-navy-950 leading-snug line-clamp-2 flex-1">
            {product.name}
          </h3>

          {/* Rating */}
          {product.rating && (
            <div className="flex items-center gap-1">
              <Stars rating={product.rating} />
              <span className="text-[11px] text-slate-dim">({product.reviewCount ?? 0})</span>
            </div>
          )}

          {/* Price - show seller's original price in their currency */}
          <div className="flex items-baseline gap-2 mt-auto pt-1">
            <span className="text-base font-bold text-navy-950">
              {new Intl.NumberFormat('en', {
                style: 'currency',
                currency: product.sellerCurrency || 'USD',
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
              }).format(product.sellerPrice ?? product.price)}
            </span>
            {product.sellerOriginalPrice > 0 && product.sellerOriginalPrice > (product.sellerPrice ?? product.price) && (
              <span className="text-xs text-slate-dim line-through">
                {new Intl.NumberFormat('en', {
                  style: 'currency',
                  currency: product.sellerCurrency || 'USD',
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 2
                }).format(product.sellerOriginalPrice)}
              </span>
            )}
          </div>

          {/* Stock */}
          {product.stock <= 5 && product.stock > 0 && (
            <p className="text-[11px] text-orange-400 font-medium">Only {product.stock} left!</p>
          )}
          {product.stock === 0 && (
            <p className="text-[11px] text-red-400 font-medium">Out of Stock</p>
          )}
        </div>
      </div>
    </Link>
  );
}

function Stars({ rating }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} className={`w-3 h-3 ${n <= Math.round(rating) ? 'text-gold-400' : 'text-gray-200'}`}
          fill="currentColor" viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.96a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.96c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.287-3.96a1 1 0 00-.364-1.118L2.05 9.387c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.96z" />
        </svg>
      ))}
    </div>
  );
}

function PlaceholderImage({ name }) {
  const colors = ['#f5f5f5', '#e3e6e6', '#d5d9d9', '#c7d2dd'];
  const color = colors[(name?.charCodeAt(0) ?? 0) % colors.length];
  return (
    <div className="w-full h-full flex items-center justify-center" style={{ background: color }}>
      <span className="text-3xl font-display font-bold text-gray-400 opacity-60 uppercase">
        {name?.[0] ?? '?'}
      </span>
    </div>
  );
}

function ShieldMiniIcon() {
  return (
    <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" />
    </svg>
  );
}
