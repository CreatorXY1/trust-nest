import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, PackageCheck, ShoppingCart, Star, Store, Tag } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';
import TrustBadge from '../ui/TrustBadge';

export default function ProductCard({ product }) {
  const { addItem } = useCart();
  const { isAuthenticated, user, storeHubContext } = useAuth();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [sellerImageError, setSellerImageError] = useState(false);

  const image = Array.isArray(product.images) ? product.images[0] : product.image;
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
    if (!isBuyerUser(user, storeHubContext)) {
      navigate(getPortalHome(user, storeHubContext), { replace: true });
      return;
    }

    addItem(product, 1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  }

  return (
    <article className="tn-product-card group">
      <Link to={`/products/${product.id}`} className="tn-product-card__media" aria-label={`View ${product.name}`}>
        {!imgError && image ? (
          <img
            src={image}
            alt={product.name}
            onError={() => setImgError(true)}
            loading="lazy"
          />
        ) : (
          <PlaceholderImage name={product.name} />
        )}

        {discount ? <span className="tn-product-card__discount"><Tag size={12} aria-hidden="true" />-{discount}%</span> : null}
      </Link>

      <div className="tn-product-card__body">
        <div className="tn-product-card__seller">
          <div className="tn-product-card__seller-identity">
            {product.businessProfileImageUrl && !sellerImageError ? (
              <img className="tn-product-card__seller-avatar" src={product.businessProfileImageUrl} alt="" onError={() => setSellerImageError(true)} />
            ) : <span className="tn-product-card__seller-avatar tn-product-card__seller-avatar--fallback" aria-hidden="true"><Store size={13} /></span>}
            <p className="tn-product-card__seller-name">{product.businessName || 'Verified business'}</p>
          </div>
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
              currency: product.sellerCurrency || 'PHP',
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            }).format(product.sellerPrice ?? product.price)}
          </span>
          {product.sellerOriginalPrice > 0 && product.sellerOriginalPrice > (product.sellerPrice ?? product.price) ? (
            <span className="tn-product-card__old-price">
              {new Intl.NumberFormat('en', {
                style: 'currency',
                currency: product.sellerCurrency || 'PHP',
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              }).format(product.sellerOriginalPrice)}
            </span>
          ) : null}
        </div>

        {product.stock > 0 && product.stock <= 5 ? (
          <p className="tn-product-card__stock"><PackageCheck size={14} aria-hidden="true" />Only {product.stock} left</p>
        ) : null}
        {isOutOfStock ? <p className="tn-product-card__stock tn-product-card__stock--empty"><PackageCheck size={14} aria-hidden="true" />Out of stock</p> : null}

        <button
          type="button"
          onClick={handleAdd}
          disabled={isOutOfStock}
          className={`tn-product-card__add${added ? ' tn-product-card__add--added' : ''}`}
          aria-label={added ? `${product.name} added to cart` : `Add ${product.name} to cart`}
        >
          {added ? <><BadgeCheck size={15} aria-hidden="true" />Added to cart</> : isOutOfStock ? <><PackageCheck size={15} aria-hidden="true" />Unavailable</> : <><ShoppingCart size={15} aria-hidden="true" />Add to cart</>}
        </button>
      </div>
    </article>
  );
}

function Stars({ rating }) {
  return (
    <span className="tn-product-card__rating-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((number) => (
        <Star key={number} size={14} fill="currentColor" opacity={number <= Math.round(rating) ? 1 : 0.18} />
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
