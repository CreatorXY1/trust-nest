import { useState, useEffect, useCallback } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import BrandLogo from './BrandLogo';
import '../../pages/seller/styles/material-dark.css';

/* ============================================================
   Theme Hook — persists across sessions
   ============================================================ */
export function useSellerTheme() {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('seller-theme') || 'dark';
    }
    return 'dark';
  });

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('seller-theme', next);
      return next;
    });
  }, []);

  return { theme, toggle, isDark: theme === 'dark' };
}

/* ============================================================
   Navigation Config — no Profile/Settings entries
   ============================================================ */
const sellerNav = [
  {
    title: 'Main',
    links: [
      { to: '/seller/dashboard', label: 'Dashboard', icon: 'ti-layout-dashboard' },
      { to: '/seller/analytics', label: 'Analytics', icon: 'ti-chart-bar' },
    ],
  },
  {
    title: 'Store',
    links: [
      { to: '/seller/products', label: 'Products', icon: 'ti-package' },
      { to: '/seller/listings', label: 'Listings', icon: 'ti-list' },
      { to: '/seller/orders', label: 'Orders', icon: 'ti-shopping-cart' },
      { to: '/seller/inventory', label: 'Inventory', icon: 'ti-box-seam' },
    ],
  },
  {
    title: 'Customers',
    links: [
      { to: '/seller/messages', label: 'Messages', icon: 'ti-messages' },
      { to: '/seller/feedback', label: 'Feedback', icon: 'ti-message-report' },
    ],
  },
];

/* ============================================================
   Sidebar Nav
   ============================================================ */
function SellerNav({ onNavigate }) {
  return (
    <nav className="md-sidebar__nav" aria-label="Seller navigation">
      {sellerNav.map((section, idx) => (
        <div key={section.title}>
          <p className={`md-sidebar__section-title${idx > 0 ? ' md-sidebar__section-title--spaced' : ''}`}>
            {section.title}
          </p>
          {section.links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `md-sidebar__link${isActive ? ' md-sidebar__link--active' : ''}`
              }
            >
              <i className={`ti ${link.icon}`} />
              <span>{link.label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

/* ============================================================
   Seller Avatar
   ============================================================ */
function SellerAvatar({ user, sellerName }) {
  if (user?.avatar_url) {
    return (
      <img
        src={user.avatar_url}
        alt={sellerName}
        className="md-header__avatar"
        loading="lazy"
      />
    );
  }
  return (
    <span className="md-header__avatar md-header__avatar--initials">
      {initials(sellerName)}
    </span>
  );
}

/* ============================================================
   Theme Switch Row — used inside profile dropdown
   ============================================================ */
function ThemeSwitchRow({ isDark, onToggle }) {
  return (
    <div className="md-theme-toggle-row" onClick={onToggle} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onToggle()}>
      <span className="md-theme-toggle-row__left">
        <i className={`ti ${isDark ? 'ti-moon' : 'ti-sun'}`} />
        {isDark ? 'Dark Mode' : 'Light Mode'}
      </span>
      <label className="md-theme-switch" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={!isDark}
          onChange={onToggle}
          aria-label="Toggle light/dark theme"
        />
        <span className="md-theme-switch__track" />
      </label>
    </div>
  );
}

/* ============================================================
   Shell
   ============================================================ */
function SellerShell({ children }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { theme, toggle: toggleTheme, isDark } = useSellerTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const sellerName = user?.name ?? user?.email ?? 'Seller';
  const companyName = user?.store_name ?? user?.business_name ?? user?.company_name ?? 'TrustNest Seller';
  const roleLabel = user?.seller_type === 'business' ? 'Business Seller' : 'Seller';

  /* Close dropdown on outside click */
  useEffect(() => {
    if (!profileOpen) return;
    const handler = (e) => {
      if (!e.target.closest('.md-profile-menu')) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [profileOpen]);

  function handleSignOut() {
    logout();
    navigate('/login');
  }

  return (
    <div className="md-shell" data-theme={theme}>
      {/* ── Header ── */}
      <header className="md-header">
        <button
          type="button"
          className="md-header__menu"
          onClick={() => setMobileOpen((p) => !p)}
          aria-label="Open seller navigation"
          aria-expanded={mobileOpen}
        >
          <i className="ti ti-menu-2" />
        </button>

        <BrandLogo
          to="/seller/dashboard"
          className="md-header__brand"
          imageClassName="md-header__brand-logo"
          textWrapperClassName="md-header__brand-text"
          nameClassName="md-header__brand-name"
          subtitle="Seller Portal"
          subtitleClassName="md-header__brand-subtitle"
        />

        <div className="md-header__search">
          <div className="md-header__search-wrapper">
            <i className="ti ti-search md-header__search-icon" />
            <input
              type="text"
              className="md-header__search-input"
              placeholder="Search orders, products, listings..."
              aria-label="Search seller portal"
            />
          </div>
        </div>

        <div className="md-header__actions">
          <div className="md-header__icons">
            <button
              type="button"
              className="md-header__icon-btn md-header__icon-btn--notify"
              aria-label="Notifications"
            >
              <i className="ti ti-bell" />
            </button>
            <button
              type="button"
              className="md-header__icon-btn"
              onClick={() => navigate('/seller/messages')}
              aria-label="Messages"
            >
              <i className="ti ti-mail" />
            </button>
          </div>

          <div className="md-header__divider" />

          <div className="md-header__user">
            {/* Profile Dropdown */}
            <div className="md-profile-menu">
              <button
                type="button"
                className="md-header__user-chip"
                onClick={() => setProfileOpen((p) => !p)}
                aria-label="Open seller profile menu"
                aria-expanded={profileOpen}
              >
                <span className="md-header__avatar-wrapper">
                  <SellerAvatar user={user} sellerName={sellerName} />
                  <span className="md-header__avatar-status" />
                </span>
                <span>
                  <span className="md-header__user-name">{sellerName}</span>
                  <span className="md-header__user-role">{companyName}</span>
                </span>
                <i className="ti ti-chevron-down md-header__chevron" />
              </button>

              {profileOpen && (
                <div className="md-profile-dropdown">
                  {/* Identity block */}
                  <div className="md-profile-dropdown__identity">
                    <span className="md-header__avatar-wrapper">
                      <SellerAvatar user={user} sellerName={sellerName} />
                    </span>
                    <div>
                      <p>{sellerName}</p>
                      <span>{roleLabel}</span>
                    </div>
                  </div>

                  {/* Navigation items */}
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); navigate('/seller/profile'); }}
                    className="md-profile-dropdown__btn"
                  >
                    <i className="ti ti-user" /> My Profile
                  </button>

                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); navigate('/seller/appearance'); }}
                    className="md-profile-dropdown__btn"
                  >
                    <i className="ti ti-palette" /> Appearance
                  </button>

                  {/* Theme toggle row */}
                  <div className="md-profile-dropdown__separator" />
                  <ThemeSwitchRow isDark={isDark} onToggle={toggleTheme} />
                  <div className="md-profile-dropdown__separator" />

                  {/* Sign out */}
                  <button
                    type="button"
                    className="md-profile-dropdown__btn md-profile-dropdown__danger"
                    onClick={handleSignOut}
                  >
                    <i className="ti ti-logout" /> Sign out
                  </button>
                </div>
              )}
            </div>

            {/* New Product CTA */}
            <button
              type="button"
              className="md-header__cta"
              onClick={() => navigate('/seller/products')}
            >
              <i className="ti ti-plus" />
              <span>New Product</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Body ── */}
      <div className="md-body">
        {/* Desktop sidebar */}
        <aside className="md-sidebar">
          <SellerNav />
        </aside>

        {/* Mobile sidebar */}
        {mobileOpen && (
          <div className="md-mobile-nav">
            <button
              type="button"
              className="md-mobile-nav__backdrop"
              onClick={() => setMobileOpen(false)}
              aria-label="Close seller navigation"
            />
            <aside className="md-sidebar md-sidebar--mobile">
              <SellerNav onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        )}

        {/* Main */}
        <main className="md-main">
          <div className="md-content">{children}</div>
          <footer className="md-footer">
            <div className="md-footer__left">
              <span>TrustNest Seller Portal</span>
              <NavLink to="/seller/feedback">Feedback</NavLink>
              <NavLink to="/seller/appearance">Appearance</NavLink>
            </div>
            <div className="md-footer__status">
              <span className="md-footer__status-dot" />
              All Systems Operational
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

/* ============================================================
   Route Guards
   ============================================================ */
export function SellerLayout() {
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
    <SellerShell>
      <Outlet />
    </SellerShell>
  );
}

export function SellerProtectedLayout() {
  const { loading, isAuthenticated, user } = useAuth();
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

  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role === 'admin') {
    return (
      <SellerShell>
        <Outlet />
      </SellerShell>
    );
  }

  if (role !== 'seller') return <Navigate to="/seller/onboarding" replace />;
  if (sellerType !== 'business') return <Navigate to="/seller/onboarding" replace />;

  return (
    <SellerShell>
      <Outlet />
    </SellerShell>
  );
}