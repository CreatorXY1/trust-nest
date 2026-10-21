import ProductCard from '../buyer/ProductCard';
import RailControls from './RailControls';
import { useHorizontalRail } from './useHorizontalRail';

function ProductSectionSkeleton({ carousel = false }) {
  return (
    <div className={carousel ? 'tn-horizontal-rail tn-product-rail' : 'grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4'} aria-label="Loading products">
      {Array.from({ length: carousel ? 4 : 3 }).map((_, index) => (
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
  carousel = false,
  maxProducts = 6,
}) {
  const railId = `${id}-rail`;
  const {
    railRef,
    canScrollPrevious,
    canScrollNext,
    scrollPrevious,
    scrollNext,
  } = useHorizontalRail(carousel && !loading && !error && products.length > 0);

  return (
    <section id={id} className={`tn-home-section tn-product-section tn-product-section--${tone}`} aria-labelledby={`${id}-title`}>
      <div className="tn-section-heading">
        <div>
          {eyebrow ? <p className="tn-section-eyebrow">{eyebrow}</p> : null}
          <h2 id={`${id}-title`} className="tn-section-title">{title}</h2>
          {description ? <p className="tn-section-description">{description}</p> : null}
        </div>
        {carousel ? (
          <RailControls
            railId={railId}
            label={title.toLowerCase()}
            canScrollPrevious={canScrollPrevious}
            canScrollNext={canScrollNext}
            onPrevious={scrollPrevious}
            onNext={scrollNext}
          />
        ) : (
          <a className="tn-section-link" href={href}>
            View all
            <ArrowIcon />
          </a>
        )}
      </div>

      {loading ? <ProductSectionSkeleton carousel={carousel} /> : null}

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
        <div
          id={carousel ? railId : undefined}
          ref={carousel ? railRef : undefined}
          className={carousel ? 'tn-horizontal-rail tn-product-rail' : 'grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4'}
          role={carousel ? 'region' : undefined}
          aria-label={carousel ? `${title} carousel` : undefined}
          tabIndex={carousel ? 0 : undefined}
        >
          {products.slice(0, carousel ? 8 : maxProducts).map((product) => (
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
