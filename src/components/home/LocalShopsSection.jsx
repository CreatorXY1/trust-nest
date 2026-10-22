import { ArrowRight, MapPin, Star, Store } from 'lucide-react';
import { Link } from 'react-router-dom';
import TrustBadge from '../ui/TrustBadge';

function sellerName(product) {
  return typeof product?.businessName === 'string' ? product.businessName.trim() : '';
}

function sellerKey(name) {
  return name.replace(/\s+/g, ' ').toLocaleLowerCase();
}

function sellerLocation(product) {
  return typeof product?.businessCity === 'string' && product.businessCity.trim()
    ? product.businessCity.trim()
    : 'Local seller';
}

export default function LocalShopsSection({ products = [] }) {
  const shops = [];
  const seen = new Set();
  for (const product of products) {
    const name = sellerName(product);
    const key = sellerKey(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    shops.push({ name, product });
  }
  if (!shops.length) return null;

  return (
    <section className="tn-home-section tn-local-shops" aria-labelledby="local-shops-title">
      <div className="tn-section-heading">
        <div>
          <p className="tn-section-eyebrow">Verified local sellers</p>
          <h2 id="local-shops-title" className="tn-section-title">Local shops. A trusted connection.</h2>
        </div>
        <Link className="tn-section-link" to="/products">Browse all shops <ArrowRight aria-hidden="true" /></Link>
      </div>
      <div className="tn-local-shops__grid">
        {shops.map(({ name, product }) => (
          <article className="tn-local-shop" key={name}>
            <div className="tn-local-shop__seller">
              <Link className="tn-local-shop__avatar" to={`/products/${product.id}`} aria-label={`View ${name} listings`}>
                {product?.businessProfileImageUrl
                  ? <img src={product.businessProfileImageUrl} alt={`${name} profile`} loading="lazy" />
                  : <Store aria-hidden="true" />}
              </Link>
              <div><h3>{name}</h3><span className="tn-local-shop__verified">{product.sellerVerified ? <><TrustBadge isVerified score={product.sellerTrustScore} category={product.sellerTrustCategory} size="sm" /> Verified seller</> : 'Local seller'}</span></div>
            </div>
            <div className="tn-local-shop__meta">
              <span><MapPin aria-hidden="true" /> {sellerLocation(product)}</span>
              {product.rating > 0 ? <span><Star aria-hidden="true" /> {Number(product.rating).toFixed(1)} rating</span> : null}
            </div>
            <p className="tn-local-shop__shipping">{product.category || 'Home essentials'} available from this local shop</p>
            <Link className="tn-local-shop__link" to={`/products/${product.id}`}>View listing <ArrowRight aria-hidden="true" /></Link>
          </article>
        ))}
      </div>
    </section>
  );
}
