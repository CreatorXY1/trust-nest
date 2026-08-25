import { createElement } from 'react';
import { Link } from 'react-router-dom';
import { PRODUCT_CATEGORY_OPTIONS } from '../../constants/productCategories';

const CATEGORY_ICONS = {
  Furniture: FurnitureIcon,
  'Bedding & Sleep': FurnitureIcon,
  'Kitchen & Dining': KitchenIcon,
  'Home Decor': GardenIcon,
  'Fire Safety': ApplianceIcon,
  Surveillance: ElectronicsIcon,
  Communication: ElectronicsIcon,
  'Large Appliances': ApplianceIcon,
  Entertainment: ElectronicsIcon,
  'Electrical Tools': ToolsIcon,
};

export default function CategoryQuickLinks({ products = [] }) {
  const imageByCategory = products.reduce((result, product) => {
    if (product?.category && product?.image && !result[product.category]) {
      result[product.category] = product.image;
    }
    return result;
  }, {});

  return (
    <section id="categories" className="tn-home-section tn-category-section" aria-labelledby="categories-title">
      <div className="tn-section-heading">
        <div>
          <p className="tn-section-eyebrow">Start with a space</p>
          <h2 id="categories-title" className="tn-section-title">Shop by category</h2>
          <p className="tn-section-description">Find useful pieces for the rooms, routines, and projects that matter to you.</p>
        </div>
        <a className="tn-section-link" href="/products">Browse all <ArrowIcon /></a>
      </div>

      <div className="tn-category-grid">
        {PRODUCT_CATEGORY_OPTIONS.map((category) => {
          const CategoryIcon = CATEGORY_ICONS[category] ?? ElectronicsIcon;
          const image = imageByCategory[category];

          return (
            <Link
              key={category}
              to={`/products?category=${encodeURIComponent(category)}`}
              aria-label={category}
              className="tn-category-card group"
            >
              <span className="tn-category-card__media">
                {image ? (
                  <img src={image} alt="" loading="lazy" />
                ) : (
                  <span className="tn-category-card__icon">
                    {createElement(CategoryIcon, { className: 'h-5 w-5' })}
                  </span>
                )}
              </span>
              <span className="tn-category-card__footer">
                <span className="tn-category-card__name">{category}</span>
                <span className="tn-category-card__arrow" aria-hidden="true">↗</span>
              </span>
            </Link>
          );
        })}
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

// ── Inline SVG icons (stroke-based, matches Navbar.jsx icon style) ────────

function ApplianceIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <rect x="5" y="2" width="14" height="20" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 9h14M9 5.5h.01M9 13h.01M9 16.5h.01" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FurnitureIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path
        d="M5 12V8a2 2 0 012-2h10a2 2 0 012 2v4M4 12h16v5a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H7v1a1 1 0 01-1 1H5a1 1 0 01-1-1v-5z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ToolsIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path
        d="M14.7 6.3a3 3 0 10-4.24 4.24L4 17v3h3l6.46-6.46a3 3 0 004.24-4.24l-2.1 2.1-2-2 2.1-2.1z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KitchenIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path d="M6 2v8a2 2 0 002 2 2 2 0 002-2V2M8 12v10M17 2c-1.5 1.5-2 3-2 5.5S15.5 12 17 12s2-1.5 2-4.5S18.5 3.5 17 2zM17 12v10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GardenIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path
        d="M12 21c0-5 0-9 0-9m0 0c0-3.5-2-6-6-6 0 4 2 6 6 6zm0 0c0-3.5 2-6 6-6 0 4-2 6-6 6z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ElectronicsIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <rect x="4" y="4" width="16" height="12" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 20h6M12 16v4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
