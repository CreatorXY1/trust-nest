import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { PageLoader } from '../ui/Spinner';
import BrandLogo from './BrandLogo';
import '../../pages/seller/styles/material-dark.css';

export function getDeliveryPortalPaths() {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname.toLowerCase();
  const isDedicatedHost = hostname === 'delivery.trustnest.me'
    || hostname === 'delivery.localhost';
  return isDedicatedHost
    ? { home: '/', login: '/login', marketplace: 'https://trustnest.me/' }
    : { home: '/delivery', login: '/delivery/login', marketplace: '/' };
}

export function DeliveryPortalShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const paths = getDeliveryPortalPaths();

  async function signOut() {
    await logout();
    navigate(paths.login, { replace: true });
  }

  return (
    <div className="md-shell delivery-portal-shell" data-theme={theme}>
      <header className="delivery-portal-header">
        <BrandLogo
          to={paths.home}
          className="md-header__brand delivery-portal-brand"
          imageClassName="md-header__brand-logo"
          textWrapperClassName="md-header__brand-text"
          nameClassName="md-header__brand-name"
          subtitle="Delivery Portal"
          subtitleClassName="md-header__brand-subtitle"
        />
        <div className="delivery-portal-header__actions">
          <button type="button" className="delivery-portal-theme" onClick={toggleTheme}>
            <i className={`ti ${theme === 'dark' ? 'ti-sun' : 'ti-moon'}`} aria-hidden="true" />
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          {user && <>
            <span className="delivery-portal-header__user" title={user.name || user.email}>
              {user.name || 'Delivery worker'}
            </span>
            <button type="button" className="delivery-portal-signout" onClick={signOut}>
              <i className="ti ti-logout" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </>}
        </div>
      </header>
      <div className="md-body delivery-portal-body">
        <main className="md-main">
          <div className="md-content delivery-portal-content">{children}</div>
          <footer className="md-footer delivery-portal-footer">
            <span>TrustNest Delivery</span>
            <span>Only tasks assigned to your account appear here.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function DeliveryAccessUnavailable() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const paths = getDeliveryPortalPaths();

  return (
    <section className="delivery-access-unavailable" aria-labelledby="delivery-access-title">
      <span className="delivery-access-unavailable__icon" aria-hidden="true"><i className="ti ti-lock" /></span>
      <h1 id="delivery-access-title">Delivery access unavailable</h1>
      <p>This account cannot open the worker portal. Use the business account associated with your delivery work, or ask the business Manager to check your access.</p>
      <button type="button" className="delivery-button delivery-button--primary" onClick={async () => {
        await logout();
        navigate(paths.login, { replace: true });
      }}>Switch account</button>
      <a href={paths.marketplace} className="delivery-access-unavailable__link">Return to TrustNest</a>
    </section>
  );
}

export function DeliveryPortalAuthLayout() {
  const { loading, isAuthenticated, storeHubContext } = useAuth();
  const paths = getDeliveryPortalPaths();

  if (loading) return <PageLoader />;
  if (isAuthenticated) {
    if (!storeHubContext || storeHubContext.interface !== 'delivery') {
      return <DeliveryPortalShell><DeliveryAccessUnavailable /></DeliveryPortalShell>;
    }
    return <Navigate to={paths.home} replace />;
  }

  return <DeliveryPortalShell><Outlet /></DeliveryPortalShell>;
}

export function DeliveryPortalProtectedLayout() {
  const { loading, isAuthenticated, storeHubContext } = useAuth();
  const location = useLocation();
  const paths = getDeliveryPortalPaths();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return <Navigate to={paths.login} replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (storeHubContext?.interface !== 'delivery' || storeHubContext?.accessMode !== 'OPERATIONAL') {
    return <DeliveryPortalShell><DeliveryAccessUnavailable /></DeliveryPortalShell>;
  }

  return <DeliveryPortalShell><Outlet /></DeliveryPortalShell>;
}
