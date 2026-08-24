import { useState, useEffect, useCallback } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import BrandLogo from './BrandLogo';

/* ============================================================
   Theme Hook — persists across sessions
   ============================================================ */
export function useSellerTheme() {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('seller-theme') || 'light';
    }
    return 'light';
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
    title: 'Menu',
    links: [
      { to: '/seller/dashboard', label: 'Dashboard', icon: 'ti-layout-dashboard' },
      { to: '/seller/products', label: 'Products', icon: 'ti-package' },
      { to: '/seller/orders', label: 'Orders', icon: 'ti-shopping-cart' },
      { to: '/seller/escrow', label: 'Escrow', icon: 'ti-shield-lock' },
      { to: '/seller/customers', label: 'Customers', icon: 'ti-users' },
      { to: '/seller/messages', label: 'Messages', icon: 'ti-messages' },
      { to: '/seller/analytics', label: 'Analytics', icon: 'ti-chart-bar' },
      { to: '/seller/settings', label: 'Settings', icon: 'ti-settings' },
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
    return <img src={user.avatar_url} alt={sellerName} className="md-header__avatar" loading="lazy" />;
  }
  return <span className="md-header__avatar md-header__avatar--initials">{initials(sellerName)}</span>;
}

/* ============================================================
   Theme Switch Row — used inside profile dropdown
   ============================================================ */
function ThemeSwitchRow({ isDark, onToggle }) {
  return (
    <div
      className="md-theme-toggle-row"
      onClick={onToggle}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onToggle()}
    >
      <span className="md-theme-toggle-row__left">
        <i className={`ti ${isDark ? 'ti-moon' : 'ti-sun'}`} />
        {isDark ? 'Dark Mode' : 'Light Mode'}
      </span>
      <label className="md-theme-switch" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={isDark} onChange={onToggle} aria-label="Toggle light/dark theme" />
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

  /* Lock body scroll while mobile drawer is open */
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  function handleSignOut() {
    logout();
    navigate('/login');
  }

  return (
    <div className="md-shell" data-theme={theme}>
      <style>{`
        .md-shell {
          /* ---- design tokens (brand palette, light) ---- */
          --md-primary: #2563EB;
          --md-primary-dark: #1D4ED8;
          --md-primary-tint: #EFF6FF;
          --md-accent: #F97316;
          --md-accent-dark: #EA6A0C;
          --md-accent-tint: #FFF7ED;
          --md-bg: #F8FAFC;
          --md-surface: #FFFFFF;
          --md-border: #E7EBF0;
          --md-text: #111827;
          --md-text-muted: #6B7280;
          --md-success: #16A34A;
          --md-success-tint: #F0FDF4;
          --md-danger: #DC2626;
          --md-danger-tint: #FEF2F2;
          --md-shadow-sm: 0 1px 2px rgba(17,24,39,0.05);
          --md-shadow-md: 0 8px 24px rgba(17,24,39,0.07);
          --md-font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif;
          --md-font-body: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;

          --md-sidebar-w: 248px;
          --md-header-h: 68px;
        }
        .md-shell[data-theme='dark'] {
          --md-primary-tint: rgba(37,99,235,0.16);
          --md-accent-tint: rgba(249,115,22,0.16);
          --md-bg: #0F1420;
          --md-surface: #161C2C;
          --md-border: #232B3E;
          --md-text: #F3F4F6;
          --md-text-muted: #9AA4B7;
          --md-success-tint: rgba(22,163,74,0.16);
          --md-danger-tint: rgba(220,38,38,0.16);
          --md-shadow-sm: 0 1px 2px rgba(0,0,0,0.25);
          --md-shadow-md: 0 8px 24px rgba(0,0,0,0.35);
        }

        .md-shell {
          min-height: 100vh;
          background: var(--md-bg);
          color: var(--md-text);
          font-family: var(--md-font-body);
          display: flex;
          flex-direction: column;
        }
        .md-shell *, .md-shell *::before, .md-shell *::after { box-sizing: border-box; }
        .md-shell h1, .md-shell h2, .md-shell h3, .md-shell h4 { font-family: var(--md-font-display); margin: 0; }
        .md-shell :focus-visible { outline: 2px solid var(--md-primary); outline-offset: 2px; }
        .md-shell a { color: inherit; }

        /* ── Header ── */
        .md-header {
          position: sticky; top: 0; z-index: 40;
          height: var(--md-header-h);
          display: flex; align-items: center; gap: 1rem;
          padding: 0 1.25rem;
          background: var(--md-surface);
          border-bottom: 1px solid var(--md-border);
          box-shadow: var(--md-shadow-sm);
        }
        .md-header__menu {
          display: none;
          width: 38px; height: 38px; align-items: center; justify-content: center;
          border-radius: 10px; border: 1px solid var(--md-border); background: var(--md-bg);
          color: var(--md-text); font-size: 1.1rem; cursor: pointer; flex-shrink: 0;
        }
        .md-header__brand { display: flex; align-items: center; gap: 0.6rem; text-decoration: none; flex-shrink: 0; }
        .md-header__brand-logo { height: 32px; width: auto; }
        .md-header__brand-text { display: flex; flex-direction: column; line-height: 1.15; }
        .md-header__brand-name { font-weight: 800; font-size: 1.02rem; color: var(--md-text); }
        .md-header__brand-subtitle { font-size: 0.72rem; color: var(--md-text-muted); font-weight: 600; }

        .md-header__search { flex: 1; max-width: 460px; margin: 0 auto 0 1.5rem; }
        .md-header__search-wrapper { position: relative; display: flex; align-items: center; }
        .md-header__search-icon {
          position: absolute; left: 0.85rem; color: var(--md-text-muted); font-size: 1rem; pointer-events: none;
        }
        .md-header__search-input {
          width: 100%; padding: 0.55rem 0.9rem 0.55rem 2.4rem; border-radius: 10px;
          border: 1px solid var(--md-border); background: var(--md-bg); color: var(--md-text);
          font-size: 0.88rem; font-family: inherit; transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .md-header__search-input::placeholder { color: var(--md-text-muted); }
        .md-header__search-input:focus { outline: none; border-color: var(--md-primary); box-shadow: 0 0 0 3px var(--md-primary-tint); }

        .md-header__actions { display: flex; align-items: center; gap: 0.85rem; margin-left: auto; }
        .md-header__icons { display: flex; align-items: center; gap: 0.4rem; }
        .md-header__icon-btn {
          position: relative; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;
          border-radius: 10px; border: 1px solid transparent; background: transparent; color: var(--md-text-muted);
          font-size: 1.05rem; cursor: pointer; transition: background 0.15s ease, color 0.15s ease;
        }
        .md-header__icon-btn:hover { background: var(--md-bg); color: var(--md-text); }
        .md-header__icon-btn--notify::after {
          content: ''; position: absolute; top: 8px; right: 9px; width: 7px; height: 7px;
          border-radius: 50%; background: var(--md-accent); border: 2px solid var(--md-surface);
        }
        .md-header__divider { width: 1px; height: 26px; background: var(--md-border); }

        .md-header__user { display: flex; align-items: center; gap: 0.75rem; }
        .md-profile-menu { position: relative; }
        .md-header__user-chip {
          display: flex; align-items: center; gap: 0.6rem; border: 1px solid transparent; background: transparent;
          padding: 0.3rem 0.5rem 0.3rem 0.3rem; border-radius: 999px; cursor: pointer; font-family: inherit;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .md-header__user-chip:hover { background: var(--md-bg); border-color: var(--md-border); }
        .md-header__avatar-wrapper { position: relative; display: inline-flex; flex-shrink: 0; }
        .md-header__avatar {
          width: 34px; height: 34px; border-radius: 50%; object-fit: cover; display: flex;
          align-items: center; justify-content: center; font-size: 0.8rem; font-weight: 700; color: #fff;
        }
        .md-header__avatar--initials { background: linear-gradient(135deg, var(--md-primary), var(--md-accent)); }
        .md-header__avatar-status {
          position: absolute; bottom: -1px; right: -1px; width: 9px; height: 9px; border-radius: 50%;
          background: var(--md-success); border: 2px solid var(--md-surface);
        }
        .md-header__user-name { display: block; font-size: 0.85rem; font-weight: 700; text-align: left; color: var(--md-text); }
        .md-header__user-role { display: block; font-size: 0.72rem; color: var(--md-text-muted); text-align: left; }
        .md-header__chevron { font-size: 0.9rem; color: var(--md-text-muted); }

        .md-profile-dropdown {
          position: absolute; top: calc(100% + 0.6rem); right: 0; width: 240px; z-index: 50;
          background: var(--md-surface); border: 1px solid var(--md-border); border-radius: 14px;
          box-shadow: var(--md-shadow-md); padding: 0.5rem; animation: md-pop-in 0.14s ease;
        }
        @keyframes md-pop-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
        .md-profile-dropdown__identity { display: flex; align-items: center; gap: 0.65rem; padding: 0.5rem 0.6rem 0.75rem; }
        .md-profile-dropdown__identity p { margin: 0; font-size: 0.88rem; font-weight: 700; }
        .md-profile-dropdown__identity span { font-size: 0.75rem; color: var(--md-text-muted); }
        .md-profile-dropdown__separator { height: 1px; background: var(--md-border); margin: 0.35rem 0; }
        .md-profile-dropdown__btn {
          width: 100%; display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0.6rem;
          border: none; background: transparent; border-radius: 9px; color: var(--md-text);
          font-size: 0.86rem; font-weight: 600; font-family: inherit; cursor: pointer; text-align: left;
          transition: background 0.15s ease;
        }
        .md-profile-dropdown__btn:hover { background: var(--md-bg); }
        .md-profile-dropdown__btn i { color: var(--md-text-muted); font-size: 1rem; width: 18px; }
        .md-profile-dropdown__danger { color: var(--md-danger); }
        .md-profile-dropdown__danger i { color: var(--md-danger); }
        .md-profile-dropdown__danger:hover { background: var(--md-danger-tint); }

        .md-theme-toggle-row {
          display: flex; align-items: center; justify-content: space-between; padding: 0.55rem 0.6rem;
          border-radius: 9px; cursor: pointer; font-size: 0.86rem; font-weight: 600; transition: background 0.15s ease;
        }
        .md-theme-toggle-row:hover { background: var(--md-bg); }
        .md-theme-toggle-row__left { display: flex; align-items: center; gap: 0.55rem; color: var(--md-text); }
        .md-theme-toggle-row__left i { color: var(--md-text-muted); font-size: 1rem; }
        .md-theme-switch { position: relative; display: inline-block; width: 36px; height: 21px; flex-shrink: 0; }
        .md-theme-switch input { opacity: 0; width: 0; height: 0; }
        .md-theme-switch__track {
          position: absolute; inset: 0; background: var(--md-border); border-radius: 999px; transition: background 0.15s ease; cursor: pointer;
        }
        .md-theme-switch__track::before {
          content: ''; position: absolute; width: 15px; height: 15px; left: 3px; top: 3px; border-radius: 50%;
          background: #fff; transition: transform 0.15s ease; box-shadow: 0 1px 2px rgba(0,0,0,0.2);
        }
        .md-theme-switch input:checked + .md-theme-switch__track { background: var(--md-primary); }
        .md-theme-switch input:checked + .md-theme-switch__track::before { transform: translateX(15px); }

        .md-header__cta {
          display: inline-flex; align-items: center; gap: 0.4rem; border: none; cursor: pointer;
          background: var(--md-accent); color: #fff; padding: 0.55rem 0.95rem; border-radius: 10px;
          font-size: 0.85rem; font-weight: 700; font-family: inherit;
          box-shadow: 0 6px 16px rgba(249,115,22,0.28); transition: background 0.15s ease, transform 0.15s ease;
          white-space: nowrap;
        }
        .md-header__cta:hover { background: var(--md-accent-dark); transform: translateY(-1px); }

        /* ── Body / Sidebar ── */
        .md-body { display: flex; flex: 1; min-height: 0; }
        .md-sidebar {
          width: var(--md-sidebar-w); flex-shrink: 0;
          background: var(--md-surface); border-right: 1px solid var(--md-border);
          padding: 1.25rem 0.9rem; position: sticky; top: var(--md-header-h);
          height: calc(100vh - var(--md-header-h)); overflow-y: auto;
        }
        .md-sidebar__section-title {
          font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
          color: var(--md-text-muted); margin: 0 0.6rem 0.6rem;
        }
        .md-sidebar__section-title--spaced { margin-top: 1.5rem; }
        .md-sidebar__link {
          display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.7rem; margin-bottom: 0.2rem;
          border-radius: 10px; text-decoration: none; color: var(--md-text-muted); font-size: 0.88rem; font-weight: 600;
          border-left: 3px solid transparent; transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .md-sidebar__link i { font-size: 1.05rem; width: 20px; text-align: center; }
        .md-sidebar__link:hover { background: var(--md-bg); color: var(--md-text); }
        .md-sidebar__link--active { background: var(--md-primary-tint); color: var(--md-primary); border-left-color: var(--md-primary); font-weight: 700; }
        .md-sidebar--mobile { position: fixed; top: 0; left: 0; height: 100vh; z-index: 70; box-shadow: var(--md-shadow-md); animation: md-slide-in 0.18s ease; }
        @keyframes md-slide-in { from { transform: translateX(-100%); } to { transform: translateX(0); } }

        .md-mobile-nav { position: fixed; inset: 0; z-index: 60; display: none; }
        .md-mobile-nav__backdrop { position: absolute; inset: 0; background: rgba(15,20,32,0.45); border: none; cursor: pointer; }

        /* ── Main ── */
        .md-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .md-content { flex: 1; padding: 1.5rem; }
        .md-footer {
          display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.6rem;
          padding: 1rem 1.5rem; border-top: 1px solid var(--md-border); background: var(--md-surface);
          font-size: 0.8rem; color: var(--md-text-muted);
        }
        .md-footer__left { display: flex; align-items: center; gap: 1.1rem; flex-wrap: wrap; }
        .md-footer__left a { text-decoration: none; color: var(--md-text-muted); font-weight: 600; }
        .md-footer__left a:hover { color: var(--md-primary); }
        .md-footer__status { display: flex; align-items: center; gap: 0.45rem; font-weight: 600; }
        .md-footer__status-dot {
          width: 8px; height: 8px; border-radius: 50%; background: var(--md-success);
          box-shadow: 0 0 0 3px var(--md-success-tint); animation: md-pulse 2s ease-in-out infinite;
        }
        @keyframes md-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }

        /* ── Responsive ── */
        @media (max-width: 1024px) {
          .md-header__search { display: none; }
        }
        @media (max-width: 900px) {
          .md-header__menu { display: flex; }
          .md-sidebar:not(.md-sidebar--mobile) { display: none; }
          .md-header__user-name, .md-header__user-role { display: none; }
          .md-header__chevron { display: none; }
          .md-header__cta span { display: none; }
          .md-header__cta { padding: 0.55rem; }
          .md-mobile-nav { display: block; }
        }
        @media (max-width: 560px) {
          .md-header { padding: 0 0.85rem; gap: 0.6rem; }
          .md-header__brand-subtitle { display: none; }
          .md-content { padding: 1rem; }
          .md-footer { padding: 0.85rem 1rem; flex-direction: column; align-items: flex-start; }
        }
        @media (prefers-reduced-motion: reduce) {
          .md-sidebar--mobile, .md-profile-dropdown, .md-footer__status-dot { animation: none; }
        }
      `}</style>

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
            <button type="button" className="md-header__icon-btn md-header__icon-btn--notify" aria-label="Notifications">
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
                  <div className="md-profile-dropdown__identity">
                    <span className="md-header__avatar-wrapper">
                      <SellerAvatar user={user} sellerName={sellerName} />
                    </span>
                    <div>
                      <p>{sellerName}</p>
                      <span>{roleLabel}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); navigate('/seller/settings?tab=profile'); }}
                    className="md-profile-dropdown__btn"
                  >
                    <i className="ti ti-user" /> My Profile
                  </button>

                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); navigate('/seller/settings?tab=appearance'); }}
                    className="md-profile-dropdown__btn"
                  >
                    <i className="ti ti-palette" /> Appearance
                  </button>

                  <div className="md-profile-dropdown__separator" />
                  <ThemeSwitchRow isDark={isDark} onToggle={toggleTheme} />
                  <div className="md-profile-dropdown__separator" />

                  <button type="button" className="md-profile-dropdown__btn md-profile-dropdown__danger" onClick={handleSignOut}>
                    <i className="ti ti-logout" /> Sign out
                  </button>
                </div>
              )}
            </div>

            <button type="button" className="md-header__cta" onClick={() => navigate('/seller/products')}>
              <i className="ti ti-plus" />
              <span>New Product</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Body ── */}
      <div className="md-body">
        <aside className="md-sidebar">
          <SellerNav />
        </aside>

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

        <main className="md-main">
          <div className="md-content">{children}</div>
          <footer className="md-footer">
            <div className="md-footer__left">
              <span>TrustNest Seller Portal</span>
              <NavLink to="/seller/feedback">Feedback</NavLink>
              <NavLink to="/seller/settings?tab=appearance">Appearance</NavLink>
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
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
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
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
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