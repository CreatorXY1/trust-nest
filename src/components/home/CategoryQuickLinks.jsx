import { createElement } from 'react';
import { Link } from 'react-router-dom';

// ─────────────────────────────────────────────────────────────────────────
// Default category taxonomy for a home-essentials marketplace. There was no
// existing category list/endpoint in the app at time of writing, so these
// are reasonable defaults matching the homepage's own copy ("Appliances,
// furniture, and tools"). Each links to /products?category=<slug>.
//
// TODO(catalog): If ProductListPage / the products API doesn't yet read a
// `category` query param, this link will just land on the unfiltered
// product list (safe, no breakage) rather than actually filtering — wire up
// real filtering support server-side or in ProductListPage when available.
// ─────────────────────────────────────────────────────────────────────────

const CATEGORIES = [
  { slug: 'appliances', label: 'Appliances', Icon: ApplianceIcon },
  { slug: 'furniture', label: 'Furniture', Icon: FurnitureIcon },
  { slug: 'tools-hardware', label: 'Tools & Hardware', Icon: ToolsIcon },
  { slug: 'kitchen-dining', label: 'Kitchen & Dining', Icon: KitchenIcon },
  { slug: 'home-garden', label: 'Home & Garden', Icon: GardenIcon },
  { slug: 'electronics', label: 'Electronics', Icon: ElectronicsIcon },
];

export default function CategoryQuickLinks() {
  return (
    <section aria-label="Shop by category">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-display font-semibold text-navy-950">Shop by Category</h2>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
        {CATEGORIES.map(({ slug, label, Icon: CategoryIcon }) => (
          <Link
            key={slug}
            to={`/products?category=${slug}`}
            className="group flex flex-shrink-0 flex-col items-center gap-2 rounded-2xl border border-gray-200 bg-white px-5 py-4 text-center shadow-card transition-all hover:-translate-y-0.5 hover:border-gold-400/50 hover:shadow-lg"
            style={{ minWidth: '104px' }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-100 text-gold-600 transition-colors group-hover:bg-gold-400 group-hover:text-white">
              {createElement(CategoryIcon, { className: 'h-5 w-5' })}
            </span>
            <span className="text-xs font-medium text-navy-950">{label}</span>
          </Link>
        ))}
      </div>
    </section>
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
