import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DeliveryThemeProvider, useDeliveryTheme } from '../../context/DeliveryThemeContext';
import { PageLoader } from '../ui/Spinner';
import BrandLogo from './BrandLogo';
import { LayoutDashboard, ListTodo, LogOut, Moon, Settings, Sun } from 'lucide-react';
import NotificationBell from '../notifications/NotificationBell';
import '../../pages/delivery/delivery-portal.css';

export function getDeliveryPortalPaths() {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname.toLowerCase();
  const isDedicatedHost = hostname === 'delivery.trustnest.me'
    || hostname === 'delivery.localhost';
  return isDedicatedHost
    ? { home: '/delivery', login: '/login', marketplace: 'https://trustnest.me/' }
    : { home: '/delivery', login: '/delivery/login', marketplace: '/' };
}

export function DeliveryPortalShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useDeliveryTheme();
  const navigate = useNavigate();
  const paths = getDeliveryPortalPaths();

  async function signOut() {
    await logout();
    navigate(paths.login, { replace: true });
  }

  const navigation = [
    { label: 'Dashboard', view: 'dashboard', to: paths.home, Icon: LayoutDashboard },
    { label: 'My Tasks', view: 'tasks', to: `${paths.home}?view=tasks`, Icon: ListTodo },
    { label: 'Settings', view: 'settings', to: `${paths.home}?view=settings`, Icon: Settings },
  ];
  const requestedView = new URLSearchParams(location.search).get('view');
  const view = ['dashboard', 'tasks', 'settings'].includes(requestedView) ? requestedView : 'dashboard';

  return (
    <div className="delivery-portal-shell" data-theme={theme}>
      <aside className="delivery-sidebar" aria-label="Delivery portal navigation">
        <Link to={paths.home} className="delivery-brand" aria-label="Home Essential & Tools Portal Delivery Portal home">
          <span className="delivery-brand__mark">T</span>
          <span><strong>Home Essential & Tools Portal</strong><small>DELIVERY PORTAL</small></span>
        </Link>
        <nav className="delivery-sidebar__nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <Link key={item.view} to={item.to} className={view === item.view ? 'is-active' : ''}
              aria-current={view === item.view ? 'page' : undefined}>
              <item.Icon size={18} aria-hidden="true" /><span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="delivery-sidebar__promo">
          <strong>Delivering greater trust</strong>
          <span>Safe. On time. For our community.</span>
          <img src="/images/delivery-01.svg" alt="Delivery worker bringing a package by motorbike" />
        </div>
      </aside>
      <div className="delivery-app-main">
        <header className="delivery-portal-header">
          <BrandLogo to={paths.home} className="md-header__brand delivery-portal-brand"
            imageClassName="md-header__brand-logo" textWrapperClassName="md-header__brand-text"
            nameClassName="md-header__brand-name" subtitle="Delivery Portal"
            subtitleClassName="md-header__brand-subtitle" />
          <div className="delivery-portal-header__actions">
            <button type="button" className="delivery-icon-button delivery-portal-theme"
              onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
              {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            <NotificationBell
              buttonClassName="delivery-icon-button delivery-portal-notification"
              onItemClick={(notification) => {
                if (['DELIVERY_ASSIGNED', 'DELIVERY_CANCELLED', 'DELIVERY_UPDATE'].includes(notification.type)
                  || notification.data?.path?.includes('/delivery')) {
                  navigate(`${paths.home}?view=tasks`);
                }
              }}
            />
            {user && <span className="delivery-portal-header__user" title={user.name || user.email}>
              <span className="delivery-avatar" aria-hidden="true">{String(user.name || 'D').trim().charAt(0).toUpperCase()}</span>
              <span className="delivery-user-copy"><strong>{user.name || 'Delivery worker'}</strong><small>Delivery Partner</small></span>
            </span>}
            <button type="button" className="delivery-icon-button delivery-portal-signout"
              onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={18} aria-hidden="true" /></button>
          </div>
        </header>
        <div className="delivery-portal-content">{children}</div>
        <footer className="delivery-portal-footer">
          <span>Home Essential & Tools Portal Delivery</span>
          <span>Only tasks assigned to your account appear here.</span>
          <a href="https://storyset.com/illustration/delivery/amico" target="_blank" rel="noreferrer">Illustration by Storyset</a>
        </footer>
      </div>
      <nav className="delivery-mobile-nav" aria-label="Mobile navigation">
        {navigation.map((item) => (
          <Link key={item.view} to={item.to} className={view === item.view ? 'is-active' : ''}
            aria-current={view === item.view ? 'page' : undefined}>
            <item.Icon size={19} aria-hidden="true" /><span>{item.label}</span>
          </Link>
        ))}
      </nav>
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
      <a href={paths.marketplace} className="delivery-access-unavailable__link">Return to Home Essential & Tools Portal</a>
    </section>
  );
}

export function DeliveryPortalAuthLayout() {
  const { loading, isAuthenticated, storeHubContext } = useAuth();
  const paths = getDeliveryPortalPaths();

  if (loading) return <PageLoader />;
  if (isAuthenticated) {
    if (!storeHubContext || storeHubContext.interface !== 'delivery') {
      return <DeliveryThemeProvider><DeliveryPortalShell><DeliveryAccessUnavailable /></DeliveryPortalShell></DeliveryThemeProvider>;
    }
    return <Navigate to={paths.home} replace />;
  }

  return <DeliveryThemeProvider><DeliveryPortalShell><Outlet /></DeliveryPortalShell></DeliveryThemeProvider>;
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
    return <DeliveryThemeProvider><DeliveryPortalShell><DeliveryAccessUnavailable /></DeliveryPortalShell></DeliveryThemeProvider>;
  }

  return <DeliveryThemeProvider><DeliveryPortalShell><Outlet /></DeliveryPortalShell></DeliveryThemeProvider>;
}
