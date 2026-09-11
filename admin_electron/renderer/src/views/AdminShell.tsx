import React, { useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface AdminShellProps {
  user: AdminUser;
  onLogout: () => void;
  connectivityWarning?: boolean;
}

type ModuleId =
  | 'dashboard'
  | 'orders'
  | 'disputes'
  | 'users'
  | 'sellers'
  | 'products'
  | 'logistics'
  | 'payments'
  | 'buyer-support'
  | 'admin-team';

interface NavModule {
  id: ModuleId;
  label: string;
  icon: string;
  targetJob: string;
}

const NAV_MODULES: NavModule[] = [
  { id: 'dashboard',     label: 'Dashboard',      icon: '⊞',  targetJob: 'Job 2.5' },
  { id: 'orders',        label: 'Orders',          icon: '🗒',  targetJob: 'Job 2.5' },
  { id: 'disputes',      label: 'Disputes',        icon: '⚖',  targetJob: 'Job 2.5' },
  { id: 'users',         label: 'Users',           icon: '👥',  targetJob: 'Job 2.5' },
  { id: 'sellers',       label: 'Sellers',         icon: '🏪',  targetJob: 'Job 2.6' },
  { id: 'products',      label: 'Products',        icon: '📦',  targetJob: 'Job 2.6' },
  { id: 'logistics',     label: 'Logistics',       icon: '🚚',  targetJob: 'Job 2.6' },
  { id: 'payments',      label: 'Payments',        icon: '💳',  targetJob: 'Job 2.6' },
  { id: 'buyer-support', label: 'Buyer Support',   icon: '💬',  targetJob: 'Job 2.6' },
  { id: 'admin-team',    label: 'Admin Team',      icon: '🛡',  targetJob: 'Job 2.7' },
];

const MODULE_ICONS: Record<ModuleId, string> = {
  dashboard: '⊞',
  orders: '🗒',
  disputes: '⚖',
  users: '👥',
  sellers: '🏪',
  products: '📦',
  logistics: '🚚',
  payments: '💳',
  'buyer-support': '💬',
  'admin-team': '🛡',
};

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
  connectivityWarning,
}) => {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;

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
      // Still trigger logout since local session was cleared server-side regardless
      onLogout();
    }
  }, [api, isSigningOut, onLogout]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    // Placeholder: In Job 2.5+ modules will subscribe to refresh events
    await new Promise((r) => setTimeout(r, 600));
    setIsRefreshing(false);
  }, [isRefreshing]);

  const currentModule = NAV_MODULES.find((m) => m.id === activeModule);

  return (
    <div className="shell-layout">
      {/* ── Sidebar ─────────────────────────────────────────── */}
      <aside className="sidebar" role="navigation" aria-label="Admin navigation">
        <div className="sidebar-brand">
          <div className="sidebar-wordmark">TrustNest</div>
          <div className="sidebar-admin-badge">Model A · Unified Admin</div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Modules</div>
          {NAV_MODULES.map((mod) => (
            <button
              key={mod.id}
              id={`nav-${mod.id}`}
              type="button"
              className={`nav-item${activeModule === mod.id ? ' active' : ''}`}
              onClick={() => setActiveModule(mod.id)}
              aria-current={activeModule === mod.id ? 'page' : undefined}
            >
              <span className="nav-item-icon" aria-hidden="true">{mod.icon}</span>
              {mod.label}
              <span className="nav-item-badge">{mod.targetJob}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-user">
          <div className="sidebar-user-info">
            <div className="user-avatar" aria-hidden="true">
              {getInitials(user.name)}
            </div>
            <div className="user-info-text">
              <div className="user-name" title={user.name}>{user.name}</div>
              <div className="user-email" title={user.email}>{user.email}</div>
            </div>
          </div>
          <button
            id="sign-out-btn"
            type="button"
            className="btn-signout"
            onClick={handleSignOut}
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
            <span className="topbar-module-title">
              {MODULE_ICONS[activeModule]} {currentModule?.label ?? 'Dashboard'}
            </span>
          </div>
          <div className="topbar-right">
            <span className="model-a-badge" style={{ fontSize: '0.65rem' }}>ADMIN</span>
            <button
              id="refresh-all-btn"
              type="button"
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={handleRefreshAll}
              disabled={isRefreshing}
              aria-label="Refresh all data"
            >
              {isRefreshing ? '↻ Refreshing…' : '↻ Refresh All'}
            </button>
          </div>
        </header>

        {/* Connectivity Banner */}
        {connectivityWarning && (
          <div className="connectivity-banner" role="status">
            <span>⚠</span>
            <span>
              Backend connectivity issue detected. Module data may be unavailable until
              connectivity is restored.
            </span>
          </div>
        )}

        {/* Module Content */}
        <main className="shell-content" id="shell-module-content">
          <div className="module-placeholder">
            <div className="module-placeholder-icon" aria-hidden="true">
              {MODULE_ICONS[activeModule]}
            </div>
            <div className="module-placeholder-title">
              {currentModule?.label} Module
            </div>
            <div className="module-placeholder-desc">
              This module will be implemented in {currentModule?.targetJob}. The navigation
              shell, authentication, and session management are fully operational.
            </div>
            <div className="module-placeholder-job">
              Scheduled: {currentModule?.targetJob}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
