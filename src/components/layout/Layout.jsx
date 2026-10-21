import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import { PageLoader } from '../ui/Spinner';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

const STORE_HUB_PORTAL_HOME = {
  manager: '/manager',
  seller: '/seller/dashboard',
  delivery: '/delivery',
};

function getStoreHubRedirect(storeHubContext) {
  if (!storeHubContext) return null;
  return STORE_HUB_PORTAL_HOME[storeHubContext.interface] ?? '/store-hub/status';
}

/**
 * Derive the authenticated user's canonical portal.
 *
 * Priority:
 *   1. storeHubContext (authoritative Store Hub relationship from backend)
 *   2. user.role (database role — seller / admin / buyer)
 *
 * This ensures a Store Hub identity cannot be misclassified as a buyer
 * even if the underlying users.role column still says 'buyer' (the
 * relationship exists in business_memberships / delivery_worker_memberships).
 */
function getAuthenticatedUserPortal(user, storeHubContext) {
  if (storeHubContext) {
    const iface = String(storeHubContext.interface ?? '').toLowerCase();
    if (iface === 'manager') return 'manager';
    if (iface === 'seller') return 'seller';
    if (iface === 'delivery') return 'delivery';
    return 'store_hub';
  }
  const role = String(user?.role ?? '').toLowerCase();
  if (role === 'seller') return 'seller';
  if (role === 'admin') return 'admin';
  return 'buyer';
}

function Shell({ children }) {
  const location = useLocation();
  const { theme } = useTheme();
  const isSellerGuide = location.pathname === '/seller/register-guide';
  const isBuyerRegistration = location.pathname === '/register';
  const isHomePage = location.pathname === '/';
  const isAuthEntry = ['/login', '/register', '/store-hub/login'].includes(location.pathname);
  const isStoreHubRoute = location.pathname.startsWith('/store-hub')
    || (location.pathname === '/login' && typeof window !== 'undefined'
      && ['delivery.trustnest.me', 'delivery.localhost'].includes(window.location.hostname.toLowerCase()));
  // Keep one visual contract for every page rendered in the public buyer
  // shell. Portal entry and Store Hub screens intentionally keep their own
  // product-specific themes, while marketplace pages inherit the homepage
  // palette through the shared `tn-buyer-theme` scope.
  const isBuyerThemeEnabled = !isAuthEntry && !isStoreHubRoute;

  return (
    <div className={`buyer-shell min-h-screen flex flex-col${isAuthEntry ? ' tn-auth-route' : ''}${isBuyerRegistration ? ' buyer-registration-shell' : ''}${isHomePage ? ' tn-home-route' : ''}${isBuyerThemeEnabled ? ' tn-buyer-theme' : ''}`} data-theme={isBuyerThemeEnabled ? theme : undefined}>
      {!isAuthEntry && <Navbar />}
      <main className={`flex-1${isAuthEntry ? ' tn-auth-route__main' : ' pt-6 pb-16'}${isBuyerRegistration ? ' buyer-registration-shell__main' : ''}`}>
        {isSellerGuide || isAuthEntry ? children : <div className="page-container">{children}</div>}
      </main>
      {!isAuthEntry && <Footer />}
    </div>
  );
}

/**
 * Public customer-facing Layout.
 *
 * Portal guard (authoritative — runs before any customer content renders):
 *   loading                         → PageLoader
 *   unauthenticated                 → customer/public content (normal)
 *   storeHubContext present         → redirect to Store Hub portal
 *   role === 'buyer'                → customer content (normal)
 *   role === 'admin'                → customer content (admins may browse marketplace)
 *   role === 'seller' (no storeHub) → redirect to /seller/dashboard
 */
export default function Layout() {
  const { loading, isAuthenticated, user, storeHubContext } = useAuth();

  if (loading) return <PageLoader />;

  if (isAuthenticated) {
    const storeHubRedirect = getStoreHubRedirect(storeHubContext);
    if (storeHubRedirect) {
      return <Navigate to={storeHubRedirect} replace />;
    }
    const portal = getAuthenticatedUserPortal(user, null);
    if (portal === 'seller') {
      return <Navigate to="/seller/dashboard" replace />;
    }
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export function ProtectedLayout() {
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
  const storeHubRedirect = getStoreHubRedirect(storeHubContext);
  if (storeHubRedirect) {
    return <Navigate to={storeHubRedirect} replace />;
  }
  const portal = getAuthenticatedUserPortal(user, null);
  if (portal === 'seller') {
    return <Navigate to="/seller/dashboard" replace />;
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
    return <Navigate to={getStoreHubRedirect(storeHubContext)} replace />;
  }
  if (!isBuyerUser(user)) {
    const portalHome = getPortalHome(user);
    // Unknown/Admin roles resolve to the public home route. Render that safe
    // destination instead of redirecting back to the same route indefinitely.
    if (portalHome !== location.pathname) {
      return <Navigate to={portalHome} replace />;
    }
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
