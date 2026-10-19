import React, { useState, useCallback, useEffect } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { DashboardView } from './DashboardView';
import { DisputesView } from './DisputesView';
import { UsersView } from './UsersView';
import { AdminTeamView } from './AdminTeamView';
import { CollaborationView } from './CollaborationView';
import { StoreHubRegistrationsView } from './StoreHubRegistrationsView';
import { ProductsView } from './ProductsView';
import { BuyerSupportView } from './BuyerSupportView';
import { PaymentsView } from './PaymentsView';
import { StoreHubManagerRecoveryView } from './StoreHubManagerRecoveryView';
import { DeliveryCompletionGateView } from './DeliveryCompletionGateView';
import { SystemSettingsView } from './SystemSettingsView';
import { observeResizableAdminTables } from './ResizableAdminTables';
import adminLogoMark from '../assets/trustnest-admin-mark.png';

interface AdminShellProps {
  user: AdminUser;
  onLogout: () => void;
  onAssignmentRequired?: (user: AdminUser) => void;
  connectivityWarning?: boolean;
}

type ModuleId =
  | 'dashboard'
  | 'disputes'
  | 'delivery-gates'
  | 'users'
  | 'store-hub'
  | 'store-hub-recovery'
  | 'products'
  | 'payments'
  | 'buyer-support'
  | 'admin-team'
  | 'delivery-gates'
  | 'cases'
  | 'system-settings';

type AdminTheme = 'light' | 'dark';

const ADMIN_THEME_STORAGE_KEY = 'trustnest.admin.theme';

function getSavedTheme(): AdminTheme {
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

interface NavModule {
  id: ModuleId;
  label: string;
  icon: string;
  team: string;
  active: boolean;
  targetJob: string;
  moduleKey?: string;
}

const NAV_TEAMS: { label: string; modules: NavModule[] }[] = [
  {
    label: 'Trust, Safety & Resolution',
    modules: [
      { id: 'disputes',      label: 'Disputes',      icon: 'ti ti-scale',   team: '1', active: true, targetJob: 'Job 2.5' },
      { id: 'buyer-support', label: 'Buyer Support', icon: 'ti ti-message-circle',  team: '1', active: true, targetJob: 'Job 2.9' },
      { id: 'store-hub-recovery', label: 'Manager Recovery', icon: 'ti ti-key', team: '1', active: true, targetJob: 'Job 2.9' },
    ],
  },
  {
    label: 'Marketplace & Catalog',
    modules: [
      { id: 'products',      label: 'Products',      icon: 'ti ti-package',  team: '2', active: true, targetJob: 'Job 2.9' },
    ],
  },
  {
    label: 'Finance & Escrow Settlement',
    modules: [
      { id: 'payments',      label: 'Payments',      icon: 'ti ti-credit-card',  team: '3', active: true, targetJob: 'Job 2.9' },
    ],
  },
  {
    label: 'Store Hub & Account Operations',
    modules: [
      { id: 'store-hub',     label: 'Store Hub Management', icon: 'ti ti-building-store', team: '4', active: true, targetJob: 'Job 2.9' },
      { id: 'users',         label: 'Buyer & Manager Accounts', icon: 'ti ti-users', team: '4', active: true, targetJob: 'Job 2.5' },
    ],
  },
  {
    label: 'Platform Governance',
    modules: [
      { id: 'admin-team',    label: 'Admin Team',    icon: 'ti ti-shield-lock',  team: '5', active: true, targetJob: 'Job 2.7' },
      { id: 'delivery-gates', label: 'Delivery Runtime Gate', icon: 'ti ti-lock', team: '5', active: true, targetJob: 'Governed', moduleKey: 'platform_governance' },
    ],
  },
  {
    label: 'Cross-Team Collaboration',
    modules: [
      { id: 'cases', label: 'Case Dockets & RFIs', icon: 'ti ti-folder', team: 'all', active: true, targetJob: 'Job 2.8' },
    ],
  },
  {
    label: 'Admin Preferences',
    modules: [
      { id: 'system-settings', label: 'System Settings', icon: 'ti ti-settings', team: 'all', active: true, targetJob: 'Preferences' },
    ],
  },
];

const ALL_MODULES = NAV_TEAMS.flatMap((t) => t.modules);
const CASE_COLLABORATION_TEAMS = new Set([
  'TRUST_SAFETY_AND_RESOLUTION',
  'MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS',
  'FINANCE_AND_ESCROW',
]);

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const AdminShell: React.FC<AdminShellProps> = ({
  user,
  onLogout,
  onAssignmentRequired,
  connectivityWarning,
}) => {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [theme, setTheme] = useState<AdminTheme>(getSavedTheme);
  const [selectedDisputeId, setSelectedDisputeId] = useState<string | null>(null);
  useEffect(() => { if (activeModule !== 'disputes') setSelectedDisputeId(null); }, [activeModule]);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, theme);
    } catch {
      // Theme remains available for the active session when storage is disabled.
    }
  }, [theme]);

  React.useEffect(() => {
    if (!mobileNavOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileNavOpen]);

  useEffect(() => {
    const content = document.getElementById('shell-module-content');
    if (!content) return;
    return observeResizableAdminTables(content);
  }, []);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;
  const userModules = user.assignmentContext?.modules ?? null;
  const userPermissions = user.assignmentContext?.effectivePermissions ?? [];

  // Filter NAV_TEAMS: only keep teams that have at least one assigned module
  const visibleTeams = NAV_TEAMS.map((team) => {
    const filteredModules = team.modules.filter((m) => {
      const moduleKey = m.moduleKey ?? m.id.replace(/-/g, '_');
      if (m.id === 'cases' && !CASE_COLLABORATION_TEAMS.has(user.assignmentContext?.team ?? '')) return false;
      if (m.id === 'delivery-gates') {
        const context = user.assignmentContext;
        return context?.team === 'PLATFORM_GOVERNANCE'
          && context.functionalRole === 'PLATFORM_ADMINISTRATOR'
          && context.assignmentStatus === 'ACTIVE'
          && userModules?.includes(moduleKey) === true
          && userPermissions.includes('delivery.runtime_gate.change');
      }
      if (m.id === 'system-settings') return true;
      return !userModules || userModules.includes(moduleKey);
    });
    return { ...team, modules: filteredModules };
  }).filter((team) => !userModules || team.modules.length > 0);

  const isModuleAllowed = (modId: ModuleId): boolean => {
    if (modId === 'cases' && !CASE_COLLABORATION_TEAMS.has(user.assignmentContext?.team ?? '')) return false;
    if (modId === 'delivery-gates') {
      const context = user.assignmentContext;
      return context?.team === 'PLATFORM_GOVERNANCE'
        && context.functionalRole === 'PLATFORM_ADMINISTRATOR'
        && context.assignmentStatus === 'ACTIVE'
        && context.modules.includes('platform_governance')
        && context.effectivePermissions.includes('delivery.runtime_gate.change');
    }
    if (modId === 'system-settings') {
      return true;
    }
    if (modId === 'dashboard') return true;
    if (!userModules) return true;
    const module = ALL_MODULES.find((item) => item.id === modId);
    return userModules.includes(module?.moduleKey ?? modId.replace(/-/g, '_'));
  };

  const handleSignOut = useCallback(async () => {
    if (!api || isSigningOut) return;
    setIsSigningOut(true);
    setLogoutError(null);
    try {
      await api.logout();
      onLogout();
    } catch (err) {
      const appErr = err instanceof AppError ? err : null;
      setLogoutError(appErr?.message || 'Sign out encountered an issue, but your local session has been cleared.');
      onLogout();
    }
  }, [api, isSigningOut, onLogout]);

  /** Called by child views when a 401 AUTH_ERROR is received — evicts session */
  const handleAuthError = useCallback(() => {
    onLogout();
  }, [onLogout]);

  /** Called by child views when a 403 FORBIDDEN is received — preserves session */
  const handleForbidden = useCallback(
    (msg?: string) => {
      const lower = (msg || '').toLowerCase();
      if (
        (lower.includes('assignment_required') ||
          lower.includes('assignment_revoked') ||
          lower.includes('assignment_suspended') ||
          lower.includes('no active administrative assignment') ||
          lower.includes('assignment is suspended') ||
          lower.includes('assignment has been revoked') ||
          lower.includes('account requires assignment')) &&
        onAssignmentRequired
      ) {
        onAssignmentRequired(user);
        return;
      }
      setForbiddenError(msg || 'Access denied for this operation.');
    },
    [onAssignmentRequired, user]
  );

  const currentMod = ALL_MODULES.find((m) => m.id === activeModule);
  const icon = currentMod?.icon ?? 'ti ti-layout-dashboard';
  const title = activeModule === 'dashboard' ? 'Dashboard' : currentMod?.label ?? 'Dashboard';

  const isBentoModule = ['dashboard', 'admin-team', 'delivery-gates'].includes(activeModule);

  return (
    <div className="shell-layout" data-admin-theme={theme}>
      {mobileNavOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      {/* ── Sidebar ─────────────────────────────────────────── */}
      <aside id="admin-sidebar" className={`sidebar${mobileNavOpen ? ' sidebar--mobile-open' : ''}${isBentoModule ? ' bento-sidebar' : ''}`} role="navigation" aria-label="Admin navigation">
        <div className="sidebar-brand">
          <div className="sidebar-brand-lockup">
            <img className="sidebar-brand-mark" src={adminLogoMark} alt="" aria-hidden="true" />
            <div className="sidebar-wordmark">TrustNest</div>
          </div>
          <div className="sidebar-admin-badge">
            {user.assignmentContext?.team
              ? `${user.assignmentContext.team.replace(/_/g, ' ')}`
              : 'Model A · Unified Admin'}
          </div>
          <button className="sidebar-close" type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}>×</button>
        </div>

        <nav className="sidebar-nav">
          {/* Dashboard — standalone top item */}
          <button
            key="dashboard"
            id="nav-dashboard"
            type="button"
            className={`nav-item${activeModule === 'dashboard' ? ' active' : ''}`}
            onClick={() => { setActiveModule('dashboard'); setForbiddenError(null); setMobileNavOpen(false); }}
            aria-current={activeModule === 'dashboard' ? 'page' : undefined}
          >
            <span className="nav-item-icon" aria-hidden="true"><i className="ti ti-layout-dashboard" /></span>
            <span className="nav-item-label">Dashboard</span>
            <span className="nav-item-badge nav-item-badge--active">Job 2.5</span>
          </button>

          {/* Assigned Teams */}
          {visibleTeams.map((team) => (
            <div key={team.label} className="nav-team-group">
              <div className="nav-team-label">{team.label}</div>
              {team.modules.map((mod) => (
                <button
                  key={mod.id}
                  id={`nav-${mod.id}`}
                  type="button"
                  className={`nav-item${activeModule === mod.id ? ' active' : ''}${!mod.active ? ' nav-item--deferred' : ''}`}
                  onClick={() => { setActiveModule(mod.id); setForbiddenError(null); setMobileNavOpen(false); }}
                  aria-current={activeModule === mod.id ? 'page' : undefined}
                  aria-disabled={!mod.active}
                  title={mod.active ? mod.label : `${mod.label} — Available in ${mod.targetJob}`}
                >
                  <span className="nav-item-icon" aria-hidden="true"><i className={mod.icon} /></span>
                  <span className="nav-item-label">{mod.label}</span>
                  <span className={`nav-item-badge${mod.active ? ' nav-item-badge--active' : ''}`}>
                    {mod.id === 'delivery-gates' ? 'Governed' : mod.targetJob}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-user">
          <div className="sidebar-user-info">
            <button
              type="button"
              className="user-avatar-toggle"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-pressed={theme === 'dark'}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
            >
              <span className="user-avatar" aria-hidden="true">{getInitials(user.name)}</span>
              <span className="user-avatar-theme-indicator" aria-hidden="true">{theme === 'dark' ? '☾' : '☼'}</span>
            </button>
            <div className="user-info-text">
              <div className="user-name" title={user.name}>{user.name}</div>
              <div className="user-email" title={user.email}>{user.email}</div>
            </div>
          </div>
          <button
            id="sign-out-btn"
            type="button"
            className="btn-signout"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            aria-busy={isSigningOut}
          >
            {isSigningOut ? 'Signing out…' : '⬡ Sign Out'}
          </button>
          {logoutError && (
            <div className="alert alert-warning" style={{ fontSize: '0.73rem' }}>
              {logoutError}
            </div>
          )}
        </div>
      </aside>

      {/* ── Shell Main ──────────────────────────────────────── */}
      <div className="shell-main">
        {/* Topbar */}
        <header className="shell-topbar">
          <div className="topbar-left">
            <button type="button" className="sidebar-toggle" aria-label="Open navigation" aria-controls="admin-sidebar" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}>☰</button>
            <span className="topbar-module-title">
              <i className={icon} aria-hidden="true" /> {title}
            </span>
          </div>
          <div className="topbar-right">
            <span className="model-a-badge" style={{ fontSize: '0.65rem' }}>
              {user.assignmentContext?.functionalRole || 'ADMIN'}
            </span>
          </div>
        </header>

        {/* Connectivity Banner */}
        {connectivityWarning && (
          <div className="connectivity-banner" role="status">
            <span>⚠</span>
            <span>Backend connectivity issue detected. Module data may be unavailable.</span>
          </div>
        )}

        {/* Forbidden Banner (403 — session preserved) */}
        {forbiddenError && (
          <div className="connectivity-banner connectivity-banner--forbidden" role="alert">
            <span>🚫</span>
            <span>{forbiddenError}</span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => setForbiddenError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Module Content */}
        <main className="shell-content" id="shell-module-content">
          {!isModuleAllowed(activeModule) ? (
            <div className="module-placeholder" role="alert">
              <div className="module-placeholder-icon" aria-hidden="true">🚫</div>
              <div className="module-placeholder-title">Unauthorized Module Access</div>
              <div className="module-placeholder-desc">
                Your administrative assignment does not grant access to the {currentMod?.label || activeModule} module.
                If you require access, please contact your Team Leader or Platform Administrator.
              </div>
            </div>
          ) : (
            <>
              {activeModule === 'dashboard' && api && (
                <DashboardView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} onOpenDispute={(disputeId) => { setSelectedDisputeId(disputeId); if (isModuleAllowed('disputes')) setActiveModule('disputes'); }} onNavigate={(target) => { const module = ALL_MODULES.find((entry) => entry.id === target); if (module && isModuleAllowed(module.id)) setActiveModule(module.id); }} availableModules={ALL_MODULES.filter((module) => module.active && isModuleAllowed(module.id)).map((module) => module.id)} />
              )}
              {activeModule === 'disputes' && api && (
                <DisputesView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} initialDisputeId={selectedDisputeId} />
              )}
              {activeModule === 'users' && api && (
                <UsersView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} canManageAccounts={user.assignmentContext?.effectivePermissions.includes('users.manage_accounts') ?? false} />
              )}
              {activeModule === 'admin-team' && api && (
                <AdminTeamView api={api} user={user} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'delivery-gates' && api && (
                <DeliveryCompletionGateView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'cases' && api && (
                <CollaborationView api={api} user={user} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'store-hub' && api && (
                <StoreHubRegistrationsView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'store-hub-recovery' && api && (
                <StoreHubManagerRecoveryView api={api} user={user} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'products' && api && (
                <ProductsView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'buyer-support' && api && (
                <BuyerSupportView
                  api={api}
                  onAuthError={handleAuthError}
                  onForbidden={handleForbidden}
                  onNavigate={(target) => { const module = ALL_MODULES.find((entry) => entry.id === target); if (module && isModuleAllowed(module.id)) setActiveModule(module.id); }}
                  availableModules={ALL_MODULES.filter((module) => module.active && isModuleAllowed(module.id)).map((module) => module.id).filter((id): id is 'disputes' | 'cases' | 'users' => ['disputes', 'cases', 'users'].includes(id))}
                />
              )}
              {activeModule === 'payments' && api && (
                <PaymentsView api={api} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {activeModule === 'system-settings' && api && (
                <SystemSettingsView api={api} user={user} theme={theme} onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} onAuthError={handleAuthError} onForbidden={handleForbidden} />
              )}
              {currentMod && !currentMod.active && (
                <div className="module-placeholder">
                  <div className="module-placeholder-icon" aria-hidden="true">{currentMod.icon}</div>
                  <div className="module-placeholder-title">{currentMod.label}</div>
                  <div className="module-placeholder-desc">
                    This module is scheduled for {currentMod.targetJob}. Navigation, authentication,
                    and session management are fully operational.
                  </div>
                  <div className="module-placeholder-job">Scheduled: {currentMod.targetJob}</div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
