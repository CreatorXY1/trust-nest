import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import { PageLoader } from '../ui/Spinner';
import { useAuth } from '../../context/AuthContext';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

/**
 * Derive the authenticated user's canonical portal from user.role.
 * Seller status is determined by role alone — sellerContext is NOT used here
 * because it may be null during bootstrap even for valid seller sessions,
 * which would incorrectly allow a seller to render the customer portal.
 */
function getAuthenticatedUserPortal(user) {
  const role = String(user?.role ?? '').toLowerCase();
  if (role === 'seller') return 'seller';
  if (role === 'admin') return 'admin';
  return 'buyer';
}

function Shell({ children }) {
  const location = useLocation();
  const isSellerGuide = location.pathname === '/seller/register-guide';

  return (
    <div className="buyer-shell min-h-screen flex flex-col bg-white">
      <Navbar />
      <main className="flex-1 pt-6 pb-16">
        {/* For the seller guide, bypass page-container so section backgrounds
            (hero, CTA) can fill the available viewport width — the same way
            the navbar's header background already spans full width while its
            content sits in a page-container inside. The guide's own CSS
            provides equivalent horizontal padding. */}
        {isSellerGuide ? (
          children
        ) : (
          <div className="page-container">{children}</div>
        )}
      </main>
      <Footer />
    </div>
  );
}

/**
 * Public customer-facing Layout.
 *
 * Portal guard (authoritative — runs before any customer content renders):
 *   loading              → PageLoader
 *   unauthenticated      → customer/public content (normal)
 *   role === 'buyer'     → customer content (normal)
 *   role === 'admin'     → customer content (admins may browse marketplace)
 *   role === 'seller'    → redirect to /seller/dashboard
 *
 * The guard reads user.role directly, NOT sellerContext, so that a
 * temporarily missing sellerContext during bootstrap cannot silently allow
 * a seller to render the customer shell.
 */
export default function Layout() {
  const { loading, isAuthenticated, user } = useAuth();

  // During bootstrap, block rendering entirely so a seller session cannot
  // produce even a single render cycle of customer content.
  if (loading) return <PageLoader />;

  if (isAuthenticated) {
    const portal = getAuthenticatedUserPortal(user);
    if (portal === 'seller') {
      // Seller detected on a customer route — redirect to the seller portal.
      // We do not pass { state: { from } } here intentionally: a seller
      // navigating to the customer site should always land at the seller
      // dashboard, never be bounced back to the customer URL after login.
      return <Navigate to="/seller/dashboard" replace />;
    }
    // Buyer and Admin roles fall through to customer content.
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export function ProtectedLayout() {
  const { loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export function BuyerProtectedLayout() {
  const { loading, isAuthenticated, user, storeHubContext } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  if (storeHubContext) {
    const homes = { manager: '/manager', seller: '/seller/dashboard', delivery: '/delivery' };
    return <Navigate to={homes[storeHubContext.interface] ?? '/store-hub/status'} replace />;
  }
  if (!isBuyerUser(user)) {
    return <Navigate to={getPortalHome(user)} replace />;
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
