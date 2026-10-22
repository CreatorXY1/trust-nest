import { Link, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import BrandLogo from './BrandLogo';

/**
 * Shell + authoritative portal guard for seller authentication routes
 * (/seller/login, /seller/register, /seller/forgot-password, etc.).
 *
 * This layout is the SINGLE decision point for the seller auth boundary.
 * Child pages (e.g. SellerLoginPage) must NOT independently re-implement
 * the same auth redirect logic, because that would create two competing
 * authorities for the same boundary.
 *
 * Guard states (evaluated in order):
 *   loading                     → PageLoader  (never flash seller auth UI to an active session)
 *   authenticated seller/admin  → /seller/dashboard
 *   authenticated buyer         → /?portal_conflict=seller_login  (UI notification only)
 *   unauthenticated             → render seller auth shell
 *
 * IMPORTANT: the `portal_conflict` query parameter is a UI SIGNAL only.
 * The authorization decision is made here, in this guard.  The customer
 * homepage reads the param to know whether to show a dialog, but it must
 * NEVER use that param as an authorization mechanism.
 */
export default function SellerAuthLayout() {
  const { loading, isAuthenticated, user } = useAuth();

  // Block all rendering during auth bootstrap so no seller auth page
  // content is ever shown to an already-authenticated session.
  if (loading) return <PageLoader />;

  if (isAuthenticated) {
    const role = String(user?.role ?? '').toLowerCase();

    if (role === 'seller' || role === 'admin') {
      // Seller/admin detected on a seller auth route → send to seller portal.
      return <Navigate to="/seller/dashboard" replace />;
    }

    // Buyer (or any other non-seller role) detected on a seller auth route.
    // Redirect to the customer homepage with a UI notification param so
    // HomePage can display the logout-required dialog.
    // The query param is NOT the authorization check; this redirect IS.
    return <Navigate to="/?portal_conflict=seller_login" replace />;
  }

  // Unauthenticated → render the seller authentication shell normally.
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
            <span>Return to Home Essential & Tools Portal Marketplace</span>
            <span aria-hidden="true">→</span>
          </Link>
        </header>

        <div className="seller-auth-shell__content">
          <aside className="seller-auth-shell__intro" aria-label="Seller Portal overview">
            <p className="seller-auth-shell__eyebrow">Home Essential & Tools Portal for business sellers</p>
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
          <span>Seller workspace · Home Essential & Tools Portal marketplace</span>
          <span>Company accounts only</span>
        </footer>
      </div>
    </main>
  );
}
