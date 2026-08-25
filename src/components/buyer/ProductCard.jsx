import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';
import TrustBadge from '../ui/TrustBadge';

export default function ProductCard({ product }) {
  const { addItem } = useCart();
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const discount = product.discount > 0 ? product.discount : null;
  const isOutOfStock = product.stock === 0;

  function handleAdd(event) {
    event.preventDefault();
    event.stopPropagation();

    if (isOutOfStock) return;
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
    window.setTimeout(() => setAdded(false), 1800);
  }

  return (
    <article className="tn-product-card group">
      <Link to={`/products/${product.id}`} className="tn-product-card__media" aria-label={`View ${product.name}`}>
        {!imgError && product.image ? (
          <img
            src={product.image}
            alt={product.name}
            onError={() => setImgError(true)}
            loading="lazy"
          />
        ) : (
          <PlaceholderImage name={product.name} />
        )}

        {discount ? <span className="tn-product-card__discount">-{discount}%</span> : null}
        <span className="tn-protection-badge"><ShieldMiniIcon /> Protected</span>
      </Link>

      <div className="tn-product-card__body">
        <div className="tn-product-card__seller">
          <p className="tn-product-card__seller-name">{product.sellerName || 'TrustNest seller'}</p>
          <TrustBadge
            isVerified={product.sellerVerified}
            score={product.sellerTrustScore}
            category={product.sellerTrustCategory}
            size="sm"
          />
        </div>

        {product.condition === 'USED' ? (
          <p className="tn-product-card__condition">
            {product.conditionNote ? `Used · ${product.conditionNote}` : 'Used item'}
          </p>
        ) : null}

        <Link to={`/products/${product.id}`}>
          <h3 className="tn-product-card__title">{product.name}</h3>
        </Link>

        {product.rating ? (
          <div className="tn-product-card__rating" aria-label={`${Number(product.rating).toFixed(1)} out of 5 stars`}>
            <Stars rating={product.rating} />
            <span>{Number(product.rating).toFixed(1)} ({product.reviewCount ?? 0})</span>
          </div>
        ) : null}

        <div className="tn-product-card__price-row">
          <span className="tn-product-card__price">
            {new Intl.NumberFormat('en', {
              style: 'currency',
              currency: product.sellerCurrency || 'USD',
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            }).format(product.sellerPrice ?? product.price)}
          </span>
          {product.sellerOriginalPrice > 0 && product.sellerOriginalPrice > (product.sellerPrice ?? product.price) ? (
            <span className="tn-product-card__old-price">
              {new Intl.NumberFormat('en', {
                style: 'currency',
                currency: product.sellerCurrency || 'USD',
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              }).format(product.sellerOriginalPrice)}
            </span>
          ) : null}
        </div>

        {product.stock > 0 && product.stock <= 5 ? (
          <p className="tn-product-card__stock">Only {product.stock} left</p>
        ) : null}
        {isOutOfStock ? <p className="tn-product-card__stock tn-product-card__stock--empty">Out of stock</p> : null}

        <button
          type="button"
          onClick={handleAdd}
          disabled={isOutOfStock}
          className={`tn-product-card__add${added ? ' tn-product-card__add--added' : ''}`}
          aria-label={added ? `${product.name} added to cart` : `Add ${product.name} to cart`}
        >
          {added ? 'Added to cart' : isOutOfStock ? 'Unavailable' : 'Add to cart'}
        </button>
      </div>
    </article>
  );
}

function Stars({ rating }) {
  return (
    <span className="tn-product-card__rating-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((number) => (
        <svg key={number} viewBox="0 0 20 20" fill="currentColor">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.96a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.96c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.287-3.96a1 1 0 00-.364-1.118L2.05 9.387c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.96z" opacity={number <= Math.round(rating) ? 1 : 0.18} />
        </svg>
      ))}
    </span>
  );
}

function PlaceholderImage({ name }) {
  const colors = ['#f5f5f5', '#e3e6e6', '#d5d9d9', '#c7d2dd'];
  const color = colors[(name?.charCodeAt(0) ?? 0) % colors.length];
  return (
    <div className="tn-product-card__placeholder" style={{ background: color }} aria-hidden="true">
      {name?.[0] ?? '?'}
    </div>
  );
}

function ShieldMiniIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" />
    </svg>
  );
}
