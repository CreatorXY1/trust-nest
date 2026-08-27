import { useState, useEffect, useCallback } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { sellerOnboardingAPI } from '../../services/api';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import BrandLogo from './BrandLogo';
import NotificationBell from '../notifications/NotificationBell';

/* ============================================================
   Styles — "Ledger" design system, injected once on mount.
   Kept in this file so the component is fully self-contained.
   ============================================================ */
const SELLER_SHELL_STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap');

:root {
  --ink: #16231F;
  --ink-soft: #55665F;
  --ink-faint: #8A978F;

  --paper: #F3F6F4;
  --surface: #FFFFFF;
  --surface-sunken: #EBEFEC;

  --brand: #145C4B;
  --brand-dark: #0C201B;
  --brand-mid: #123B31;
  --brand-light: #1C8068;

  --accent: #E3A008;
  --accent-dark: #B9800A;
  --accent-soft: #FBEBC4;

  --border: #DCE3DF;
  --border-dark: rgba(255,255,255,0.09);

  --danger: #C1443B;
  --success: #2F9E64;

  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;

  --shadow-sm: 0 1px 2px rgba(12,32,27,0.06);
  --shadow-md: 0 8px 24px -8px rgba(12,32,27,0.18);
  --shadow-lg: 0 16px 40px -12px rgba(12,32,27,0.28);

  --sidebar-w: 248px;
  --sidebar-w-collapsed: 76px;
  --header-h: 64px;

  --font-display: 'Space Grotesk', 'Inter', sans-serif;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'IBM Plex Mono', 'SFMono-Regular', monospace;

  --ease: cubic-bezier(0.4, 0, 0.2, 1);
}

@media (prefers-reduced-motion: reduce) {
  .md-shell * { animation-duration: 0.001ms !important; transition-duration: 0.001ms !important; }
}

.md-shell, .md-shell * { box-sizing: border-box; }

.md-shell {
  min-height: 100vh;
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-body);
  display: flex;
  flex-direction: column;
}

.md-shell[data-theme='light'] { --paper: #F3F6F4; --ink: #16231F; }
.md-shell[data-theme='dark'] {
  --paper: #0E1614;
  --ink: #EAF1EE;
  --ink-soft: #9FB0A9;
  --surface: #16211D;
  --surface-sunken: #1C2925;
  --border: rgba(255,255,255,0.08);
}

.md-header {
  height: var(--header-h);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 20px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 40;
}

.md-header__menu, .md-header__collapse {
  display: none;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-soft);
  font-size: 18px;
  cursor: pointer;
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-header__menu:hover, .md-header__collapse:hover { background: var(--surface-sunken); color: var(--ink); }
.md-header__menu { display: inline-flex; }

@media (min-width: 1025px) { .md-header__collapse { display: inline-flex; } }

.md-header__brand { display: flex; align-items: center; gap: 10px; text-decoration: none; }
.md-header__brand-logo { height: 30px; width: auto; }
.md-header__brand-text { display: flex; flex-direction: column; line-height: 1.1; }
.md-header__brand-name { font-family: var(--font-display); font-weight: 700; font-size: 17px; color: var(--ink); letter-spacing: -0.01em; }
.md-header__brand-subtitle { font-size: 11px; font-weight: 500; color: var(--brand); text-transform: uppercase; letter-spacing: 0.08em; }


.md-header__actions { display: flex; align-items: center; gap: 14px; margin-left: auto; }
.md-header__icons { display: flex; align-items: center; gap: 4px; }
.md-header__icon-btn {
  position: relative; width: 38px; height: 38px; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 50%; border: none; background: transparent; color: var(--ink-soft); font-size: 17px; cursor: pointer;
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-header__icon-btn:hover { background: var(--surface-sunken); color: var(--brand); }

.md-header__divider { width: 1px; height: 24px; background: var(--border); }
.md-header__user { display: flex; align-items: center; gap: 12px; }

.md-header__user-chip {
  display: flex; align-items: center; gap: 10px; border: none; background: transparent;
  padding: 6px 8px 6px 6px; border-radius: 999px; cursor: pointer; transition: background 0.15s var(--ease);
}
.md-header__user-chip:hover { background: var(--surface-sunken); }

.md-header__avatar-wrapper { position: relative; display: inline-flex; flex-shrink: 0; }
.md-header__avatar { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; background: var(--brand); }
.md-header__avatar--initials { display: inline-flex; align-items: center; justify-content: center; color: #fff; font-family: var(--font-display); font-weight: 600; font-size: 13px; }
.md-header__avatar-status { position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var(--success); border: 2px solid var(--surface); }

.md-header__user-name { display: block; font-size: 13px; font-weight: 600; color: var(--ink); text-align: left; }
.md-header__user-role { display: block; font-size: 11.5px; color: var(--ink-faint); text-align: left; }
.md-header__chevron { font-size: 14px; color: var(--ink-faint); }

.md-header__cta {
  display: inline-flex; align-items: center; gap: 6px; background: var(--accent); color: #241a02; border: none;
  font-family: var(--font-body); font-weight: 600; font-size: 13.5px; padding: 9px 16px; border-radius: 999px;
  cursor: pointer; box-shadow: var(--shadow-sm); transition: background 0.15s var(--ease), transform 0.1s var(--ease);
}
.md-header__cta:hover { background: var(--accent-dark); transform: translateY(-1px); }
.md-header__cta:active { transform: translateY(0); }

.md-profile-menu { position: relative; }
.md-profile-dropdown {
  position: absolute; top: calc(100% + 10px); right: 0; width: 260px; background: var(--surface);
  border: 1px solid var(--border); border-radius: var(--radius-md); box-shadow: var(--shadow-lg);
  padding: 8px; z-index: 50; animation: dropdown-in 0.14s var(--ease);
}
@keyframes dropdown-in { from { opacity: 0; transform: translateY(-4px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.md-profile-dropdown__identity { display: flex; align-items: center; gap: 10px; padding: 10px 8px 12px; }
.md-profile-dropdown__identity p { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.md-profile-dropdown__identity span { font-size: 12px; color: var(--brand); }

.md-profile-dropdown__btn {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: none; background: transparent;
  border-radius: var(--radius-sm); font-size: 13.5px; font-weight: 500; color: var(--ink); cursor: pointer;
  text-align: left; transition: background 0.12s var(--ease);
}
.md-profile-dropdown__btn i { font-size: 16px; color: var(--ink-faint); width: 18px; }
.md-profile-dropdown__btn:hover { background: var(--surface-sunken); }
.md-profile-dropdown__danger { color: var(--danger); }
.md-profile-dropdown__danger i { color: var(--danger); }
.md-profile-dropdown__danger:hover { background: rgba(193,68,59,0.08); }
.md-profile-dropdown__separator { height: 1px; background: var(--border); margin: 6px 4px; }

.md-theme-toggle-row {
  display: flex; align-items: center; justify-content: space-between; padding: 9px 10px; border-radius: var(--radius-sm);
  cursor: pointer; font-size: 13.5px; font-weight: 500; color: var(--ink);
}
.md-theme-toggle-row:hover { background: var(--surface-sunken); }
.md-theme-toggle-row__left { display: flex; align-items: center; gap: 10px; }
.md-theme-toggle-row__left i { font-size: 16px; color: var(--ink-faint); width: 18px; }

.md-theme-switch { position: relative; display: inline-block; width: 36px; height: 20px; }
.md-theme-switch input { opacity: 0; width: 0; height: 0; }
.md-theme-switch__track { position: absolute; inset: 0; background: var(--border); border-radius: 999px; transition: background 0.15s var(--ease); cursor: pointer; }
.md-theme-switch__track::before { content: ''; position: absolute; width: 16px; height: 16px; left: 2px; top: 2px; background: #fff; border-radius: 50%; transition: transform 0.15s var(--ease); box-shadow: var(--shadow-sm); }
.md-theme-switch input:checked + .md-theme-switch__track { background: var(--brand); }
.md-theme-switch input:checked + .md-theme-switch__track::before { transform: translateX(16px); }

.md-body { flex: 1; display: flex; min-height: 0; }

.md-sidebar {
  width: var(--sidebar-w); flex-shrink: 0; background: var(--brand-dark); padding: 20px 0;
  transition: width 0.18s var(--ease); overflow-x: hidden;
}
.md-shell.is-collapsed .md-sidebar:not(.md-sidebar--mobile) { width: var(--sidebar-w-collapsed); }

.md-sidebar__nav { display: flex; flex-direction: column; gap: 2px; }
.md-sidebar__section-title {
  font-family: var(--font-mono); font-size: 10.5px; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase;
  color: rgba(255,255,255,0.35); padding: 4px 24px 10px; white-space: nowrap;
}
.md-sidebar__section-title--spaced { margin-top: 14px; }
.md-shell.is-collapsed .md-sidebar__section-title { opacity: 0; }

.md-sidebar__link {
  position: relative; display: flex; align-items: center; gap: 13px; margin: 1px 10px 1px 0;
  padding: 10px 20px 10px 24px; color: rgba(255,255,255,0.62); text-decoration: none; font-size: 13.5px;
  font-weight: 500; border-radius: 0 999px 999px 0; white-space: nowrap;
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}
.md-sidebar__link i { font-size: 17px; width: 20px; text-align: center; flex-shrink: 0; }
.md-sidebar__link:hover { background: var(--brand-mid); color: #fff; }

.md-sidebar__link--active { background: var(--paper); color: var(--brand-dark); font-weight: 600; }
.md-sidebar__link--active i { color: var(--brand); }
.md-sidebar__link--active::before {
  content: ''; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 4px; height: 60%; background: var(--accent); border-radius: 0 3px 3px 0;
}

.md-shell.is-collapsed .md-sidebar__link span { display: none; }
.md-shell.is-collapsed .md-sidebar__link { justify-content: center; padding: 12px 0; margin-right: 14px; border-radius: var(--radius-md); }
.md-shell.is-collapsed .md-sidebar__link--active::before { display: none; }

.md-mobile-nav { position: fixed; inset: 0; z-index: 60; display: none; }
.md-mobile-nav__backdrop { position: absolute; inset: 0; background: rgba(12,32,27,0.5); border: none; backdrop-filter: blur(1px); }
.md-sidebar--mobile { position: relative; width: 260px; height: 100%; box-shadow: var(--shadow-lg); animation: drawer-in 0.18s var(--ease); }
@keyframes drawer-in { from { transform: translateX(-12px); opacity: 0.6; } to { transform: translateX(0); opacity: 1; } }

.md-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.md-content { flex: 1; padding: 24px; max-width: 1400px; width: 100%; margin: 0 auto; }

.md-footer {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 24px;
  border-top: 1px solid var(--border); font-size: 12.5px; color: var(--ink-faint); flex-wrap: wrap;
}
.md-footer__left { display: flex; align-items: center; gap: 18px; }
.md-footer__left a { color: var(--ink-faint); text-decoration: none; }
.md-footer__left a:hover { color: var(--brand); text-decoration: underline; }
.md-footer__status { display: flex; align-items: center; gap: 7px; }
.md-footer__status-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--success); box-shadow: 0 0 0 3px rgba(47,158,100,0.18); }

.md-shell button:focus-visible, .md-shell a:focus-visible, .md-shell input:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm);
}

@media (max-width: 1024px) {
  .md-sidebar:not(.md-sidebar--mobile) { display: none; }
  .md-header__collapse { display: none; }
  .md-header__search { max-width: 320px; }
}

@media (max-width: 780px) {
  .md-header { padding: 0 14px; gap: 10px; }
  .md-header__brand-text { display: none; }
  .md-header__search { display: none; }
  .md-header__user-name, .md-header__user-role { display: none; }
  .md-header__user-chip { padding: 6px; }
  .md-header__cta span { display: none; }
  .md-header__cta { padding: 0; width: 38px; height: 38px; justify-content: center; border-radius: 50%; }
  .md-content { padding: 16px; }
  .md-footer { padding: 12px 16px; justify-content: center; text-align: center; }
  .md-mobile-nav { display: block; }
}

@media (max-width: 480px) {
  .md-header__icons { display: none; }
}
`;

function SellerShellStyles() {
  return <style dangerouslySetInnerHTML={{ __html: SELLER_SHELL_STYLES }} />;
}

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
   Sidebar collapse (desktop) — persists across sessions
   ============================================================ */
function useSidebarCollapse() {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('seller-sidebar-collapsed') === 'true';
    }
    return false;
  });

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('seller-sidebar-collapsed', String(next));
      return next;
    });
  }, []);

  return { collapsed, toggle };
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
function SellerNav({ onNavigate, collapsed }) {
  const navigate = useNavigate();
  const [resumeStep, setResumeStep] = useState(null); // null = fully approved / unknown

  useEffect(() => {
    let mounted = true;
    sellerOnboardingAPI.get()
      .then((result) => {
        if (!mounted) return;
        const ob = result?.onboarding ?? {};
        const canSell = ob.canSell ?? ob.seller_can_sell ?? false;
        const overallStatus = String(ob.overallStatus ?? ob.status ?? '').toUpperCase();
        if (canSell || overallStatus === 'SELLER_ACTIVATED') { setResumeStep(null); return; }
        // Find the first step that needs attention
        const stepStatuses = [
          { step: 2, status: ob.businessStatus },
          { step: 3, status: ob.ownershipStatus },
          { step: 4, status: ob.complianceStatus },
          { step: 5, status: ob.payoutStatus },
        ];
        const needsAction = stepStatuses.find(
          (s) => !['VERIFIED', 'COMPLETE', 'SUBMITTED', 'UNDER_REVIEW'].includes(String(s.status ?? 'NOT_STARTED').toUpperCase())
        );
        setResumeStep(needsAction?.step ?? 2);
      })
      .catch(() => {}); // non-critical
    return () => { mounted = false; };
  }, []);

  return (
    <nav className="md-sidebar__nav" aria-label="Seller navigation">
      {/* Resume registration — only shown for sellers who are not yet activated */}
      {resumeStep !== null && (
        <div style={{ padding: '0 10px 8px' }}>
          <button
            type="button"
            onClick={() => { navigate(`/seller/onboarding?step=${resumeStep}`); onNavigate?.(); }}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%',
              padding: collapsed ? '10px' : '9px 12px', borderRadius: 10,
              border: '1px solid rgba(245,158,11,.35)', background: 'rgba(245,158,11,.08)',
              color: '#F0B429', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              justifyContent: collapsed ? 'center' : 'flex-start',
              transition: 'background .15s, border-color .15s',
            }}
            title={collapsed ? 'Resume Registration' : undefined}
          >
            <i className="ti ti-alert-circle" style={{ fontSize: 16, flexShrink: 0 }} />
            {!collapsed && <span>Resume Registration</span>}
          </button>
        </div>
      )}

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
              title={collapsed ? link.label : undefined}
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
  const { user, sellerContext, logout } = useAuth();
  const { theme, toggle: toggleTheme, isDark } = useSellerTheme();
  const { collapsed, toggle: toggleCollapsed } = useSidebarCollapse();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const sellerName = user?.name ?? user?.email ?? 'Seller';
  const companyName = sellerContext?.business?.displayName
    ?? user?.store_name
    ?? user?.business_name
    ?? user?.company_name
    ?? 'TrustNest Seller';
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
    navigate('/seller/login');
  }

  return (
    <div className={`md-shell${collapsed ? ' is-collapsed' : ''}`} data-theme={theme}>
      <SellerShellStyles />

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

        <button
          type="button"
          className="md-header__collapse"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
        >
          <i className={`ti ${collapsed ? 'ti-layout-sidebar-right-expand' : 'ti-layout-sidebar-left-expand'}`} />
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
            <span className="md-header__search-kbd" aria-hidden="true">
              {/* SVG Command icon */}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
                <path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
              </svg>
              K
            </span>
          </div>
        </div>

        <div className="md-header__actions">
          <div className="md-header__icons">
            <NotificationBell buttonClassName="md-header__icon-btn" iconClassName="ti ti-bell" />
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
          <SellerNav collapsed={collapsed} />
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
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/seller/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  if (String(user?.role ?? '').toLowerCase() !== 'seller'
    || String(user?.seller_type ?? '').toLowerCase() !== 'business') {
    return <Navigate to="/seller/login" replace />;
  }

  return (
    <SellerShell>
      <Outlet />
    </SellerShell>
  );
}

export function SellerProtectedLayout() {
  const { loading, isAuthenticated, user, sellerContext } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/seller/login"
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

  if (role !== 'seller') return <Navigate to="/seller/login" replace />;
  if (sellerType !== 'business') return <Navigate to="/seller/login" replace />;
  if (sellerContext?.requiresBusinessSelection) return <Navigate to="/seller/login?select=1" replace />;

  return (
    <SellerShell>
      <Outlet />
    </SellerShell>
  );
}
