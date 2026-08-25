import ProductCard from '../buyer/ProductCard';

function ProductSectionSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Loading products">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="tn-product-skeleton" aria-hidden="true">
          <div className="tn-product-skeleton__media" />
          <div className="space-y-2 p-4">
            <div className="tn-product-skeleton__line tn-product-skeleton__line--short" />
            <div className="tn-product-skeleton__line" />
            <div className="tn-product-skeleton__line tn-product-skeleton__line--price" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ProductSection({
  id,
  eyebrow,
  title,
  description,
  products = [],
  loading = false,
  error = '',
  href = '/products',
  tone = 'default',
}) {
  return (
    <section id={id} className={`tn-home-section tn-product-section tn-product-section--${tone}`} aria-labelledby={`${id}-title`}>
      <div className="tn-section-heading">
        <div>
          {eyebrow ? <p className="tn-section-eyebrow">{eyebrow}</p> : null}
          <h2 id={`${id}-title`} className="tn-section-title">{title}</h2>
          {description ? <p className="tn-section-description">{description}</p> : null}
        </div>
        <a className="tn-section-link" href={href}>
          View all
          <ArrowIcon />
        </a>
      </div>

      {loading ? <ProductSectionSkeleton /> : null}

      {!loading && error ? (
        <div className="tn-feed-message tn-feed-message--error" role="alert">
          <span>{error}</span>
          <a href="/products">Browse the catalog</a>
        </div>
      ) : null}

      {!loading && !error && products.length === 0 ? (
        <div className="tn-feed-message">
          <span>There are no listings in this collection yet.</span>
          <a href="/products">Explore all products</a>
        </div>
      ) : null}

      {!loading && !error && products.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {products.slice(0, 4).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : null}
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
