import { Link } from 'react-router-dom';
import TrustBadge from '../ui/TrustBadge';

function getSellerName(product) {
  return typeof product?.businessName === 'string' ? product.businessName.trim() : '';
}

export default function LocalShopsSection({ products = [] }) {
  const shops = [];
  const seen = new Set();

  for (const product of products) {
    const name = getSellerName(product);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    shops.push({ name, product, image: product.image ?? product.images?.[0] });
    if (shops.length === 4) break;
  }

  if (shops.length === 0) return null;

  return (
    <section className="tn-home-section tn-local-shops" aria-labelledby="local-shops-title">
      <div className="tn-section-heading">
        <div>
          <p className="tn-section-eyebrow">A trusted connection</p>
          <h2 id="local-shops-title" className="tn-section-title">Local shops.</h2>
          <p className="tn-section-description">Meet the businesses behind products in the TrustNest catalog.</p>
        </div>
        <Link className="tn-section-link" to="/products">Explore the catalog <ArrowIcon /></Link>
      </div>

      <div className="tn-local-shops__grid">
        {shops.map(({ name, product, image }) => (
          <article className="tn-local-shop" key={name}>
            <Link className="tn-local-shop__image" to={`/products/${product.id}`} aria-label={`View a product from ${name}`}>
              {image ? <img src={image} alt="" loading="lazy" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
            </Link>
            <div className="tn-local-shop__body">
              <div className="tn-local-shop__seller">
                <h3>{name}</h3>
                <TrustBadge
                  isVerified={product.sellerVerified}
                  score={product.sellerTrustScore}
                  category={product.sellerTrustCategory}
                  size="sm"
                />
              </div>
              <p>{product.category || 'Home & living'}</p>
              <Link to={`/products/${product.id}`}>View a listing <ArrowIcon /></Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
