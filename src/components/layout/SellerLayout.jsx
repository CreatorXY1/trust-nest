import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { sellerOnboardingAPI } from '../../services/api';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import BrandLogo from './BrandLogo';
import NotificationBell from '../notifications/NotificationBell';
import { useNotifications } from '../../context/NotificationContext';
import '../../pages/seller/styles/material-dark.css';
import '../../pages/seller/styles/seller-portal-redesign.css';

/* ============================================================
   Styles — "Ledger" design system, injected once on mount.
   Kept in this file so the component is fully self-contained.
   ============================================================ */
const SELLER_SHELL_STYLES = `
/* Portal chrome tokens stay attached to the Seller shell. */
.md-shell {
  --sidebar-w: 248px;
  --sidebar-w-collapsed: 76px;
  --header-h: 64px;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --ease: cubic-bezier(0.4, 0, 0.2, 1);
  --font-display: var(--md-font-display);
  --font-body: var(--md-font-body);
  --font-mono: var(--md-font-mono);
}

.md-shell[data-theme='light'] {
  --ink:           var(--foreground);
  --ink-soft:      var(--muted-foreground);
  --ink-faint:     var(--muted-foreground);
  --paper:         var(--background);
  --surface:       var(--card);
  --surface-sunken:var(--surface-secondary);
  --sidebar-text:  var(--foreground);
  --sidebar-muted: var(--muted-foreground);
  --sidebar-hover: color-mix(in srgb, var(--primary) 7%, var(--sidebar));
  --sidebar-active:color-mix(in srgb, var(--primary) 11%, var(--sidebar));
  --brand:         var(--primary);
  --brand-dark:    #5B21B6;
  --brand-mid:     #6D28D9;
  --brand-light:   #A78BFA;
  --accent:        var(--primary);
  --accent-dark:   #6D28D9;
  --accent-soft:   color-mix(in srgb, var(--primary) 9%, transparent);
  --border-dark:   rgba(0,0,0,0.06);
  --shadow-sm:     0 1px 2px rgba(15,23,42,0.04);
  --shadow-md:     0 4px 12px rgba(15,23,42,0.06);
  --shadow-lg:     0 10px 26px rgba(15,23,42,0.08);
}

.md-shell[data-theme='dark'] {
  --ink:           var(--foreground);
  --ink-soft:      var(--muted-foreground);
  --ink-faint:     var(--muted-foreground);
  --paper:         var(--background);
  --surface:       var(--card);
  --surface-sunken:var(--surface-secondary);
  --sidebar-text:  var(--foreground);
  --sidebar-muted: var(--muted-foreground);
  --sidebar-hover: color-mix(in srgb, var(--primary) 10%, var(--sidebar));
  --sidebar-active:color-mix(in srgb, var(--primary) 18%, var(--sidebar));
  --brand:         var(--primary);
  --brand-dark:    #6D28D9;
  --brand-mid:     #7C3AED;
  --brand-light:   #A78BFA;
  --accent:        var(--primary);
  --accent-dark:   #7C3AED;
  --accent-soft:   color-mix(in srgb, var(--primary) 14%, transparent);
  --border-dark:   rgba(255, 255, 255, 0.05);
  --shadow-sm:     0 1px 2px rgba(0,0,0,0.18);
  --shadow-md:     0 4px 12px rgba(0,0,0,0.2);
  --shadow-lg:     0 10px 26px rgba(0,0,0,0.24);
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
  transition: background 0.2s var(--ease), color 0.2s var(--ease);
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
  transition: background 0.2s var(--ease), border-color 0.2s var(--ease);
}

.md-header__menu {
  width: 38px; height: 38px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: var(--radius-md); border: none;
  background: transparent; color: var(--ink-soft);
  font-size: 19px; cursor: pointer; flex-shrink: 0;
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-header__menu:hover { background: var(--surface-sunken); color: var(--ink); }

.md-header__brand { display: flex; align-items: center; gap: 10px; text-decoration: none; }
.md-header__brand-logo { height: 30px; width: auto; }
.md-header__brand-text { display: flex; flex-direction: column; line-height: 1.1; }
.md-header__brand-name { font-family: var(--font-display); font-weight: 700; font-size: 17px; color: var(--ink); letter-spacing: -0.01em; }
.md-shell .md-header__brand-name .gradient-green { background: none; color: var(--ink); -webkit-text-fill-color: currentColor; }
.md-header__brand-subtitle { font-size: 11px; font-weight: 600; color: var(--accent); text-transform: uppercase; letter-spacing: 0.08em; }
.tn-header__status, .seller-auth-card__eyebrow { color: var(--ink-soft); }
.md-resume-registration { border-color: var(--sv-btn-danger-border); background: var(--sv-btn-danger-bg); color: var(--sv-danger); }

.md-header__search { flex: 1 1 320px; min-width: 320px; max-width: 480px; }
.md-header__search-wrapper { position: relative; display: flex; align-items: center; }
.md-header__search-icon { position: absolute; left: 12px; font-size: 15px; color: var(--ink-faint); pointer-events: none; }
.md-header__search-input {
  width: 100%; height: 38px; padding: 0 72px 0 40px;
  background: var(--surface-sunken); border: 1px solid var(--border);
  border-radius: var(--radius-md); font-size: 13.5px; color: var(--ink);
  font-family: var(--font-body); outline: none;
  transition: border-color 0.15s var(--ease), box-shadow 0.15s var(--ease), background 0.15s var(--ease);
}
.md-header__search-input::placeholder { color: var(--ink-faint); }
.md-header__search-input:focus { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 3px rgba(99,102,241,0.15); }
.md-header__search-kbd {
  position: absolute; right: 10px;
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 6px; border: 1px solid var(--border); border-radius: 5px;
  font-size: 11px; font-weight: 600; color: var(--ink-faint);
  background: var(--surface); pointer-events: none; white-space: nowrap;
  font-family: var(--font-mono);
}

.md-header__actions { display: flex; align-items: center; gap: 14px; margin-left: auto; }
.md-header__icons { display: flex; align-items: center; gap: 4px; }
.md-header__icon-btn {
  position: relative; width: 38px; height: 38px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 50%; border: none; background: transparent;
  color: var(--ink-soft); font-size: 17px; cursor: pointer;
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-header__icon-btn:hover { background: var(--surface-sunken); color: var(--accent); }

.md-header__divider { width: 1px; height: 24px; background: var(--border); }
.md-header__user { display: flex; align-items: center; gap: 12px; }
.md-header__user-chip {
  display: flex; align-items: center; gap: 10px; border: none;
  background: transparent; padding: 6px 8px 6px 6px;
  border-radius: 999px; cursor: pointer;
  transition: background 0.15s var(--ease);
}
.md-header__user-chip:hover { background: var(--surface-sunken); }
.md-header__avatar-wrapper { position: relative; display: inline-flex; flex-shrink: 0; }
.md-header__avatar { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; background: var(--accent); }
.md-header__avatar--initials { display: inline-flex; align-items: center; justify-content: center; color: #fff; font-family: var(--font-display); font-weight: 600; font-size: 13px; }
.md-header__avatar-status { position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var(--success); border: 2px solid var(--surface); }
.md-header__user-name { display: block; font-size: 13px; font-weight: 600; color: var(--ink); text-align: left; }
.md-header__user-role { display: block; font-size: 11.5px; color: var(--ink-faint); text-align: left; }
.md-header__chevron { font-size: 14px; color: var(--ink-faint); }
.md-header__cta {
  display: inline-flex; align-items: center; gap: 6px;
  background: var(--accent); color: #fff; border: none;
  font-family: var(--font-body); font-weight: 600; font-size: 13.5px;
  padding: 9px 16px; border-radius: 999px; cursor: pointer;
  box-shadow: 0 2px 8px rgba(99,102,241,0.35);
  transition: background 0.15s var(--ease), transform 0.1s var(--ease);
}
.md-header__cta:hover { background: var(--accent-dark); transform: translateY(-1px); box-shadow: 0 4px 14px rgba(99,102,241,0.45); }
.md-header__cta:active { transform: translateY(0); }

.md-profile-menu { position: relative; }
.md-profile-dropdown {
  position: absolute; top: calc(100% + 10px); right: 0; width: 260px;
  background: var(--surface); border: 1px solid var(--border);
  border-radius: var(--radius-md); box-shadow: var(--shadow-lg);
  padding: 8px; z-index: 50; animation: dropdown-in 0.14s var(--ease);
}
@keyframes dropdown-in { from { opacity: 0; transform: translateY(-4px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.md-profile-dropdown__identity { display: flex; align-items: center; gap: 10px; padding: 10px 8px 12px; }
.md-profile-dropdown__identity p { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.md-profile-dropdown__identity span { font-size: 12px; color: var(--accent); }
.md-profile-dropdown__btn {
  width: 100%; display: flex; align-items: center; gap: 10px;
  padding: 9px 10px; border: none; background: transparent;
  border-radius: var(--radius-sm); font-size: 13.5px; font-weight: 500;
  color: var(--ink); cursor: pointer; text-align: left;
  transition: background 0.12s var(--ease);
}
.md-profile-dropdown__btn i { font-size: 16px; color: var(--ink-faint); width: 18px; }
.md-profile-dropdown__btn:hover { background: var(--surface-sunken); }
.md-profile-dropdown__danger { color: var(--danger); }
.md-profile-dropdown__danger i { color: var(--danger); }
.md-profile-dropdown__danger:hover { background: rgba(220,38,38,0.07); }
.md-profile-dropdown__separator { height: 1px; background: var(--border); margin: 6px 4px; }

.md-theme-toggle-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 9px 10px; border-radius: var(--radius-sm); cursor: pointer;
  font-size: 13.5px; font-weight: 500; color: var(--ink);
}
.md-theme-toggle-row:hover { background: var(--surface-sunken); }
.md-theme-toggle-row__left { display: flex; align-items: center; gap: 10px; }
.md-theme-toggle-row__left i { font-size: 16px; color: var(--ink-faint); width: 18px; }
.md-theme-switch { position: relative; display: inline-block; width: 36px; height: 20px; }
.md-theme-switch input { opacity: 0; width: 0; height: 0; }
.md-theme-switch__track { position: absolute; inset: 0; background: var(--border); border-radius: 999px; transition: background 0.15s var(--ease); cursor: pointer; }
.md-theme-switch__track::before { content: ''; position: absolute; width: 16px; height: 16px; left: 2px; top: 2px; background: #fff; border-radius: 50%; transition: transform 0.15s var(--ease); box-shadow: var(--shadow-sm); }
.md-theme-switch input:checked + .md-theme-switch__track { background: var(--accent); }
.md-theme-switch input:checked + .md-theme-switch__track::before { transform: translateX(16px); }

.md-body { flex: 1; display: flex; min-height: 0; }

.md-sidebar {
  width: var(--sidebar-w); flex-shrink: 0;
  background: var(--sidebar);
  padding: 20px 0;
  transition: width 0.18s var(--ease); overflow-x: hidden;
}
.md-shell.is-collapsed .md-sidebar:not(.md-sidebar--mobile) { width: var(--sidebar-w-collapsed); }
.md-sidebar__nav { display: flex; flex-direction: column; gap: 2px; }
.md-sidebar__section-title {
  font-family: var(--font-mono); font-size: 10px; font-weight: 600;
  letter-spacing: 0.14em; text-transform: uppercase;
  color: var(--sidebar-muted); padding: 4px 24px 10px; white-space: nowrap;
}
.md-sidebar__section-title--spaced { margin-top: 14px; }
.md-shell.is-collapsed .md-sidebar__section-title { opacity: 0; }

.md-sidebar__link {
  position: relative; display: flex; align-items: center; gap: 12px;
  margin: 1px 10px 1px 0; padding: 10px 20px 10px 24px;
  color: var(--sidebar-text); text-decoration: none;
  font-size: 13.5px; font-weight: 500;
  border-radius: 0 10px 10px 0; white-space: nowrap;
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}
.md-sidebar__link i { font-size: 17px; width: 20px; text-align: center; flex-shrink: 0; color: var(--sidebar-muted); }
.md-sidebar__link:hover { background: var(--sidebar-hover); color: var(--ink); }
.md-sidebar__link:hover i { color: var(--accent); }
.md-sidebar__link--active { background: var(--sidebar-active); color: var(--ink); font-weight: 600; }
.md-sidebar__link--active i { color: var(--accent); }
.md-sidebar__link--active::before {
  content: ''; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 3px; height: 56%; background: var(--accent); border-radius: 0 3px 3px 0;
}
.md-sidebar__badge {
  margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 999px; background: var(--danger, #EF4444); color: #fff;
  font-size: 11px; font-weight: 700; line-height: 1; flex-shrink: 0;
}
.md-shell.is-collapsed .md-sidebar__link span { display: none; }
.md-shell.is-collapsed .md-sidebar__link { justify-content: center; padding: 12px 0; margin-right: 14px; border-radius: var(--radius-md); }
.md-shell.is-collapsed .md-sidebar__link--active::before { display: none; }

.md-mobile-nav { position: fixed; inset: 0; z-index: 60; display: none; }
.md-mobile-nav__backdrop { position: absolute; inset: 0; background: rgba(0,0,0,0.45); border: none; backdrop-filter: blur(2px); }
.md-sidebar--mobile { position: relative; width: 260px; height: 100%; box-shadow: var(--shadow-lg); animation: drawer-in 0.18s var(--ease); }
@keyframes drawer-in { from { transform: translateX(-12px); opacity: 0.6; } to { transform: translateX(0); opacity: 1; } }

.md-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.md-content { flex: 1; padding: 28px 24px; max-width: 1400px; width: 100%; margin: 0 auto; }

.md-footer {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; padding: 14px 24px; border-top: 1px solid var(--border);
  font-size: 12.5px; color: var(--ink-faint); flex-wrap: wrap;
}
.md-footer__left { display: flex; align-items: center; gap: 18px; }
.md-footer__left a { color: var(--ink-faint); text-decoration: none; }
.md-footer__left a:hover { color: var(--accent); text-decoration: underline; }
.md-footer__status { display: flex; align-items: center; gap: 7px; }
.md-footer__status-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--success); box-shadow: 0 0 0 3px rgba(22,163,74,0.18); }

.md-shell button:focus-visible, .md-shell a:focus-visible, .md-shell input:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm);
}

.md-chart-grid-line { stroke: var(--border); stroke-width: 1; }

@media (max-width: 1024px) {
  .md-sidebar:not(.md-sidebar--mobile) { display: none; }
  .md-header__search { flex: 0 1 280px; min-width: 240px; max-width: 280px; }
  .md-header__search-kbd { display: none; }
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

@media (max-width: 480px) { .md-header__icons { display: none; } }
`;

const SellerThemeContext = createContext(null);

const SELLER_THEME_STORAGE_KEY = 'seller-theme';
const SELLER_THEME_OPTIONS = new Set(['light', 'dark', 'system']);

function readSellerThemePreference() {
  try {
    const saved = localStorage.getItem(SELLER_THEME_STORAGE_KEY);
    if (SELLER_THEME_OPTIONS.has(saved)) return saved;
  } catch { /* localStorage may be unavailable in privacy mode */ }
  return 'dark';
}

function readSystemTheme() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

export function SellerThemeProvider({ children }) {
  const [themePreference, setThemePreference] = useState(readSellerThemePreference);
  const [systemTheme, setSystemTheme] = useState(readSystemTheme);
  const theme = themePreference === 'system' ? systemTheme : themePreference;

  useEffect(() => {
    try { localStorage.setItem(SELLER_THEME_STORAGE_KEY, themePreference); } catch { /* Theme still applies for this session */ }
  }, [themePreference]);

  useEffect(() => {
    if (themePreference !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const updateSystemTheme = (event) => setSystemTheme(event.matches ? 'light' : 'dark');
    setSystemTheme(media.matches ? 'light' : 'dark');
    media.addEventListener?.('change', updateSystemTheme);
    if (!media.addEventListener) media.addListener?.(updateSystemTheme);
    return () => {
      media.removeEventListener?.('change', updateSystemTheme);
      if (!media.removeEventListener) media.removeListener?.(updateSystemTheme);
    };
  }, [themePreference]);

  const setTheme = useCallback((next) => {
    if (SELLER_THEME_OPTIONS.has(next)) setThemePreference(next);
  }, []);

  const toggle = useCallback(() => {
    setThemePreference(theme === 'dark' ? 'light' : 'dark');
  }, [theme]);

  return (
    <SellerThemeContext.Provider value={{ theme, themePreference, setTheme, toggle, isDark: theme === 'dark' }}>
      {children}
    </SellerThemeContext.Provider>
  );
}

function SellerShellStyles() {
  return <style dangerouslySetInnerHTML={{ __html: SELLER_SHELL_STYLES }} />;
}

/* ============================================================
   Theme Hook — persists across sessions
   ============================================================ */
export function useSellerTheme() {
  const context = useContext(SellerThemeContext);
  if (!context) throw new Error('useSellerTheme must be used within SellerThemeProvider');
  return context;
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
  const { storeHubContext } = useAuth();
  const { notifications, markRead } = useNotifications();
  const unreadOrderNotifications = notifications.filter((notification) =>
    notification.type === 'ORDER_CREATED' && !notification.isRead
  );
  const [resumeStep, setResumeStep] = useState(null); // null = fully approved / unknown
  const visibleSections = storeHubContext
    ? sellerNav.map((section) => ({ ...section, links: section.links.filter((link) => link.to !== '/seller/escrow') }))
    : sellerNav;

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
      .catch(() => { }); // non-critical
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
            className="md-resume-registration"
            style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%',
              padding: collapsed ? '10px' : '9px 12px', borderRadius: 10,
              fontSize: 13, fontWeight: 700, cursor: 'pointer',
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

      {visibleSections.map((section, idx) => (
        <div key={section.title}>
          <p className={`md-sidebar__section-title${idx > 0 ? ' md-sidebar__section-title--spaced' : ''}`}>
            {section.title}
          </p>
          {section.links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={() => {
                if (link.to === '/seller/orders') {
                  unreadOrderNotifications.forEach((notification) => { void markRead(notification.id); });
                }
                onNavigate?.();
              }}
              title={collapsed ? link.label : undefined}
              className={({ isActive }) =>
                `md-sidebar__link${isActive ? ' md-sidebar__link--active' : ''}`
              }
            >
              <i className={`ti ${link.icon}`} />
              <span>{link.label}</span>
              {link.to === '/seller/orders' && unreadOrderNotifications.length > 0 && (
                <span className="md-sidebar__badge" aria-label={`${unreadOrderNotifications.length} new orders`}>
                  {unreadOrderNotifications.length > 99 ? '99+' : unreadOrderNotifications.length}
                </span>
              )}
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
function ThemeSwitchRow({ isDark, preference, onToggle }) {
  const label = preference === 'system' ? `System · ${isDark ? 'Dark' : 'Light'}` : `${isDark ? 'Dark' : 'Light'} mode`;
  return (
    <div className="md-theme-toggle-row" onClick={onToggle} role="button" tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}>
      <span className="md-theme-toggle-row__left">
        <i className={`ti ${isDark ? 'ti-moon' : 'ti-sun'}`} />
        {label}
      </span>
      <label className="md-theme-switch" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={isDark}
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
  const { user, sellerContext, storeHubContext, logout } = useAuth();
  const { theme, themePreference, toggle: toggleTheme, isDark } = useSellerTheme();
  const { collapsed, toggle: toggleCollapsed } = useSidebarCollapse();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  function handleMenuClick() {
    if (window.matchMedia('(max-width: 1024px)').matches) {
      setMobileOpen((previous) => !previous);
      return;
    }
    toggleCollapsed();
  }

  const sellerName = user?.name ?? user?.email ?? 'Seller';
  const companyName = storeHubContext?.businessName
    ?? sellerContext?.business?.displayName
    ?? user?.store_name
    ?? user?.business_name
    ?? user?.company_name
    ?? 'HET Portal Seller';
  const roleLabel = storeHubContext?.relationshipType === 'SELLER'
    ? 'Seller'
    : user?.seller_type === 'business' ? 'Business Seller' : 'Seller';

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
    <div className={`md-shell${collapsed ? ' is-collapsed' : ''}`} data-theme={theme} data-seller-theme={theme} data-theme-preference={themePreference}>
      <SellerShellStyles />

      {/* ── Header ── */}
      <header className="md-header">
        <button
          type="button"
          className="md-header__menu"
          onClick={handleMenuClick}
          aria-label="Toggle seller navigation"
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
            <NotificationBell
              buttonClassName="md-header__icon-btn"
              iconClassName="ti ti-bell"
              onItemClick={(notification) => {
                if (notification.data?.path) {
                  navigate(notification.data.path);
                } else if (['ORDER_CREATED', 'DELIVERY_ACCEPTED', 'DELIVERY_DECLINED', 'DELIVERY_IN_PROGRESS', 'DELIVERY_COMPLETED', 'DELIVERY_FAILED'].includes(notification.type)) {
                  navigate('/seller/orders');
                } else if (notification.type === 'MESSAGE') {
                  navigate('/seller/messages');
                } else if (notification.type?.startsWith('DISPUTE')) {
                  navigate('/seller/disputes');
                } else if (['TRUST_SCORE_CHANGED', 'BADGE_EARNED', 'BADGE_LOST', 'RISK_WARNING'].includes(notification.type)) {
                  navigate('/seller/analytics');
                }
              }}
            />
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
                  <ThemeSwitchRow isDark={isDark} preference={themePreference} onToggle={toggleTheme} />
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
              <span>HET Portal Seller Portal</span>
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
    <SellerThemeProvider>
      <SellerShell><Outlet /></SellerShell>
    </SellerThemeProvider>
  );
}

export function SellerProtectedLayout() {
  const { loading, isAuthenticated, user, storeHubContext } = useAuth();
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

  if (storeHubContext) {
    if (storeHubContext.interface !== 'seller') {
      const homes = { manager: '/manager', delivery: '/delivery' };
      return <Navigate to={homes[storeHubContext.interface] ?? '/store-hub/status'} replace />;
    }
    if (storeHubContext.accessMode !== 'OPERATIONAL') return <Navigate to="/store-hub/status" replace />;
    if (location.pathname.startsWith('/seller/escrow')) return <Navigate to="/seller/dashboard" replace />;
    return <SellerThemeProvider><SellerShell><Outlet /></SellerShell></SellerThemeProvider>;
  }

  if (role === 'admin') {
    return (
      <SellerThemeProvider>
        <SellerShell><Outlet /></SellerShell>
      </SellerThemeProvider>
    );
  }

  if (role !== 'seller') return <Navigate to="/seller/login" replace />;
  if (sellerType !== 'business') return <Navigate to="/seller/login" replace />;
  return (
    <SellerThemeProvider>
      <SellerShell><Outlet /></SellerShell>
    </SellerThemeProvider>
  );
}
