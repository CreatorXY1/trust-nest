import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser, PingBackendResult, SystemInfo } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { Button } from '../components/ui/button';

interface SystemSettingsViewProps {
  api: AdminApi;
  user: AdminUser;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

export const SystemSettingsView: React.FC<SystemSettingsViewProps> = ({ api, user, theme, onToggleTheme, onAuthError, onForbidden }) => {
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [connection, setConnection] = useState<PingBackendResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setChecking(true);
    setError(null);
    const results = await Promise.allSettled([api.getSystemInfo(), api.pingBackend()]);
    if (results[0].status === 'fulfilled') setSystemInfo(results[0].value);
    else setError(results[0].reason instanceof Error ? results[0].reason.message : 'Runtime information is unavailable.');
    if (results[1].status === 'fulfilled') setConnection(results[1].value);
    else {
      const err = results[1].reason;
      if (err instanceof AppError && err.code === 'AUTH_ERROR') onAuthError();
      else if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) onForbidden(err.message);
      setConnection(null);
    }
    setLoading(false);
    setChecking(false);
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { void load(); }, [load]);

  const context = user.assignmentContext;
  const moduleNames = context?.modules?.map((module) => module.replace(/_/g, ' ')) ?? [];
  const runtimeFields = systemInfo ? [
    ['Application', systemInfo.appVersion],
    ['Electron', systemInfo.electronVersion],
    ['Node.js', systemInfo.nodeVersion],
    ['Operating system', `${systemInfo.platform} · ${systemInfo.arch}`],
  ] : [];

  return (
    <div className="view-container admin-workspace">
      <div className="view-header">
        <div>
          <p className="workspace-eyebrow">ADMIN PREFERENCES & SYSTEM STATUS</p>
          <h1 className="view-title">System Settings</h1>
          <p className="view-subtitle">Personal appearance preference and read-only information for this Admin client.</p>
        </div>
        <Button variant="outline" onClick={() => void load()} disabled={loading || checking}>
          {loading || checking ? 'Checking…' : 'Refresh diagnostics'}
        </Button>
      </div>

      {error && <div className="alert alert-warning" role="status">{error}</div>}

      <section className="workspace-settings-grid" aria-label="System information">
        <article className="data-section workspace-panel workspace-settings-appearance">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">PERSONAL PREFERENCE</p><h2 className="section-title">Appearance</h2></div>
            <span className="workspace-readonly">Saved on this device</span>
          </div>
          <p className="workspace-note">Choose the theme used across all Admin teams and modules.</p>
          <button type="button" className="theme-preference-toggle" onClick={onToggleTheme} aria-pressed={theme === 'dark'}>
            <span className="theme-preference-toggle__icon" aria-hidden="true">{theme === 'dark' ? '☾' : '☼'}</span>
            <span><strong>{theme === 'dark' ? 'Dark mode' : 'Light mode'}</strong><small>Click to switch to {theme === 'dark' ? 'light' : 'dark'} mode</small></span>
          </button>
        </article>
        <article className="data-section workspace-panel workspace-settings-runtime">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">LOCAL CLIENT</p><h2 className="section-title">Runtime information</h2></div>
            <span className="workspace-readonly">Read only</span>
          </div>
          {runtimeFields.length ? (
            <dl className="workspace-definition-list">
              {runtimeFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="mono">{value}</dd></div>)}
            </dl>
          ) : <p className="workspace-note">Runtime information is unavailable.</p>}
        </article>

        <article className="data-section workspace-panel workspace-settings-connectivity">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">CURRENT CHECK</p><h2 className="section-title">API reachability</h2></div>
            <span className={`workspace-connection-state${connection?.ok ? ' is-reachable' : ''}`} role="status">
              {checking ? 'Checking' : connection?.ok ? 'Reachable' : connection ? 'No response' : 'Unavailable'}
            </span>
          </div>
          {connection ? (
            <dl className="workspace-definition-list">
              <div><dt>Response status</dt><dd className="mono">{connection.status || 'No HTTP response'}</dd></div>
              <div><dt>Elapsed</dt><dd className="mono">{connection.latencyMs.toLocaleString()} ms</dd></div>
              <div><dt>Checked</dt><dd>{new Date(connection.timestamp).toLocaleString()}</dd></div>
            </dl>
          ) : <p className="workspace-note">No successful reachability result is available. This check does not represent service health or operational readiness.</p>}
          <p className="workspace-note">A successful ping confirms API reachability at the check time only.</p>
        </article>

        <article className="data-section workspace-panel workspace-settings-access">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">SIGNED-IN ADMIN</p><h2 className="section-title">Current access scope</h2></div>
            <span className="workspace-readonly">Assignment view</span>
          </div>
          <dl className="workspace-definition-list">
            <div><dt>Team</dt><dd>{context?.team?.replace(/_/g, ' ') ?? 'No active team shown'}</dd></div>
            <div><dt>Functional role</dt><dd>{context?.functionalRole?.replace(/_/g, ' ') ?? 'Not assigned'}</dd></div>
            <div className="workspace-definition-list__stacked"><dt>Assigned modules</dt><dd>{moduleNames.length ? moduleNames.join(' · ') : 'No modules listed'}</dd></div>
          </dl>
        </article>

        <article className="workspace-settings-limits">
          <p className="workspace-eyebrow">CONFIGURATION BOUNDARY</p>
          <h2>Governed controls remain protected</h2>
          <p>Appearance is a personal preference. Privileged service configuration and runtime-gate changes remain available only through their separately authorized workflows.</p>
        </article>
      </section>
    </div>
  );
};
