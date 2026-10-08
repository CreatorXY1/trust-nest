/**
 * AssignmentRequiredView — §H.8 (Job 2.6.2 Gate 7)
 *
 * Renders when an authenticated admin has no ACTIVE assignment.
 * Per §H.8 (D-12): only an informational panel + Sign Out is presented.
 * The code-entry form and acceptAssignment() call have been removed —
 * the `admin:assignment:accept` server route remains available until Gate 9
 * but is no longer reachable from this view.
 */
import React, { useCallback, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';

interface AssignmentRequiredViewProps {
  user: AdminUser;
  onLogout: () => void;
}

export const AssignmentRequiredView: React.FC<AssignmentRequiredViewProps> = ({
  user,
  onLogout,
}) => {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;
  const status = user.assignmentContext?.assignmentStatus || 'UNASSIGNED';
  const isSuspended = status === 'SUSPENDED';
  const isRevoked = status === 'REVOKED';

  const employeeId = (user as unknown as Record<string, unknown>).employee_id as string | null
    ?? (user as unknown as Record<string, unknown>).adminEmployeeId as string | null;

  const handleSignOut = useCallback(async () => {
    if (!api || isSigningOut) return;
    setIsSigningOut(true);
    try {
      await api.logout();
    } catch {
      // Best-effort logout
    } finally {
      onLogout();
    }
  }, [api, isSigningOut, onLogout]);

  /* ── Status copy ───────────────────────────────────────────────────────── */
  const statusTitle = isSuspended
    ? 'Assignment Suspended'
    : isRevoked
    ? 'Assignment Revoked'
    : 'Assignment Required';

  const statusBody = isSuspended
    ? 'Your administrative operational assignment is currently suspended. You cannot access operational modules. Please contact your Platform Administrator for assistance.'
    : isRevoked
    ? 'Your administrative operational assignment has been revoked. A new enrollment credential must be provisioned by your Platform Administrator before you can re-register or request a new assignment.'
    : 'Your administrator account is authenticated, but you do not yet have an active functional team assignment. Please ask your Team Leader or Platform Administrator to provision an enrollment credential.';

  const statusColor =
    isSuspended
      ? { bg: 'rgba(239, 68, 68, 0.2)', text: '#ef4444', border: 'rgba(239, 68, 68, 0.3)' }
      : isRevoked
      ? { bg: 'rgba(245, 158, 11, 0.2)', text: '#f59e0b', border: 'rgba(245, 158, 11, 0.3)' }
      : { bg: 'rgba(59, 130, 246, 0.2)', text: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' };

  return (
    <div className="login-container">
      <div className="login-card" style={{ maxWidth: '480px' }}>
        {/* Header */}
        <div className="login-header">
          <div className="login-logo-mark" aria-hidden="true">🛡</div>
          <h1 className="login-title">Administrative Assignment</h1>
          <p className="login-subtitle">Governed Model A · Operational Access Boundary</p>
        </div>

        {/* User identification badge */}
        <div
          style={{
            background: 'var(--bg-secondary, rgba(255,255,255,0.05))',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '20px',
            border: '1px solid var(--border-color, rgba(255,255,255,0.1))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{user.name}</div>
            {employeeId && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #94a3b8)', fontFamily: 'monospace' }}>
                EID {employeeId}
              </div>
            )}
            {user.email && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #94a3b8)' }}>
                {user.email}
              </div>
            )}
          </div>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: '999px',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              background: statusColor.bg,
              color: statusColor.text,
              border: `1px solid ${statusColor.border}`,
            }}
          >
            {status}
          </span>
        </div>

        {/* Status panel */}
        <div
          className={
            isSuspended ? 'alert alert-danger' : isRevoked ? 'alert alert-warning' : 'alert alert-info'
          }
          role="status"
          style={{ marginBottom: '20px', fontSize: '0.85rem', lineHeight: '1.5' }}
        >
          <strong>{statusTitle}:</strong>{' '}{statusBody}
        </div>

        {/* What to do next */}
        <div
          style={{
            background: 'var(--bg-secondary, rgba(255,255,255,0.03))',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '20px',
            border: '1px solid var(--border-color, rgba(255,255,255,0.07))',
            fontSize: '0.82rem',
            color: 'var(--text-secondary, #cbd5e1)',
            lineHeight: '1.5',
          }}
        >
          <strong style={{ display: 'block', marginBottom: '6px', color: 'var(--text-primary, #f1f5f9)' }}>
            Next steps
          </strong>
          {isRevoked ? (
            <ol style={{ margin: 0, paddingLeft: '1.2em' }}>
              <li>Contact your Platform Administrator.</li>
              <li>A new enrollment credential will be provisioned for your Employee ID.</li>
              <li>Use that credential to register a new account, or sign out and wait for assistance.</li>
            </ol>
          ) : isSuspended ? (
            <ol style={{ margin: 0, paddingLeft: '1.2em' }}>
              <li>Contact your Platform Administrator or Team Leader.</li>
              <li>Request reinstatement of your operational assignment.</li>
            </ol>
          ) : (
            <ol style={{ margin: 0, paddingLeft: '1.2em' }}>
              <li>Contact your Team Leader or Platform Administrator.</li>
              <li>Ask them to provision an enrollment credential for your Employee ID.</li>
              <li>Use the credential on the registration screen to complete your account setup.</li>
            </ol>
          )}
        </div>

        {/* Sign Out — the only action available (§H.8 / D-12) */}
        <div className="login-footer-actions">
          <button
            id="assignment-logout-btn"
            type="button"
            className="btn btn-secondary btn-full"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
          >
            {isSigningOut ? 'Signing out…' : 'Sign Out'}
          </button>
        </div>
      </div>
    </div>
  );
};
