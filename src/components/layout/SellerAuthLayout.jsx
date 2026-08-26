import { Link, Outlet } from 'react-router-dom';
import BrandLogo from './BrandLogo';

export default function SellerAuthLayout() {
  return (
    <main className="seller-auth-shell px-4 py-5 md:px-8">
      <div className="seller-auth-shell__frame">
        <header className="seller-auth-shell__header">
          <BrandLogo
            to="/"
            subtitle="Seller Portal"
            className="seller-auth-shell__brand"
            imageClassName="h-10 w-10 rounded-xl"
            nameClassName="seller-auth-shell__brand-name"
            textWrapperClassName="leading-tight"
            subtitleClassName="seller-auth-shell__brand-subtitle"
          />
          <Link to="/" className="seller-auth-shell__marketplace-link">
            <span>Return to TrustNest Marketplace</span>
            <span aria-hidden="true">→</span>
          </Link>
        </header>

        <div className="seller-auth-shell__content">
          <aside className="seller-auth-shell__intro" aria-label="Seller Portal overview">
            <p className="seller-auth-shell__eyebrow">TrustNest for business sellers</p>
            <h1>A clearer workspace for your local shop.</h1>
            <p className="seller-auth-shell__intro-copy">
              Manage your business presence, products, orders, and customer relationships from one dedicated Seller Portal.
            </p>
            <ul className="seller-auth-shell__signals">
              <li><i className="ti ti-check" aria-hidden="true" /> Company-email access for authorized seller accounts.</li>
              <li><i className="ti ti-check" aria-hidden="true" /> Business membership and workspace context stay protected.</li>
              <li><i className="ti ti-check" aria-hidden="true" /> Verification is completed before a business becomes eligible to sell.</li>
            </ul>
          </aside>
          <div className="seller-auth-shell__outlet">
            <Outlet />
          </div>
        </div>

        <footer className="seller-auth-shell__footer">
          <span>Seller workspace · TrustNest marketplace</span>
          <span>Company accounts only</span>
        </footer>
      </div>
    </main>
  );
}
