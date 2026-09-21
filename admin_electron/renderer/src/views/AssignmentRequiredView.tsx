import React, { useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser, AdminAssignmentRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface AssignmentRequiredViewProps {
  user: AdminUser;
  onAssigned: (assignment: AdminAssignmentRecord) => void;
  onLogout: () => void;
}

export const AssignmentRequiredView: React.FC<AssignmentRequiredViewProps> = ({
  user,
  onAssigned,
  onLogout,
}) => {
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;
  const status = user.assignmentContext?.assignmentStatus || 'UNASSIGNED';
  const isSuspended = status === 'SUSPENDED';
  const isRevoked = status === 'REVOKED';

  const handleActivate = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!api || isSuspended || isRevoked) return;

      const trimmedCode = code.trim();
      if (!trimmedCode) {
        setError('Please enter your assignment access code');
        return;
      }

      setError(null);
      setIsLoading(true);

      try {
        const result = await api.acceptAssignment(trimmedCode);
        if (result.success && result.assignment) {
          onAssigned(result.assignment);
        } else {
          setError('Unable to activate assignment. Please check your code.');
        }
      } catch (err) {
        const appErr = err instanceof AppError ? err : null;
        setError(appErr?.message || 'Failed to activate assignment code.');
      } finally {
        setIsLoading(false);
      }
    },
    [api, code, isRevoked, isSuspended, onAssigned]
  );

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

  return (
    <div className="login-container">
      <div className="login-card" style={{ maxWidth: '480px' }}>
        <div className="login-header">
          <div className="login-logo-mark" aria-hidden="true">
            🛡
          </div>
          <h1 className="login-title">Administrative Assignment</h1>
          <p className="login-subtitle">
            Governed Model A · Operational Access Boundary
          </p>
        </div>

        {/* User identification badge */}
        <div
          style={{
            background: 'var(--bg-secondary, rgba(255, 255, 255, 0.05))',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '20px',
            border: '1px solid var(--border-color, rgba(255, 255, 255, 0.1))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{user.name}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #94a3b8)' }}>
              {user.email}
            </div>
          </div>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: '999px',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              background:
                status === 'SUSPENDED'
                  ? 'rgba(239, 68, 68, 0.2)'
                  : status === 'REVOKED'
                  ? 'rgba(245, 158, 11, 0.2)'
                  : 'rgba(59, 130, 246, 0.2)',
              color:
                status === 'SUSPENDED'
                  ? '#ef4444'
                  : status === 'REVOKED'
                  ? '#f59e0b'
                  : '#60a5fa',
              border: `1px solid ${
                status === 'SUSPENDED'
                  ? 'rgba(239, 68, 68, 0.3)'
                  : status === 'REVOKED'
                  ? 'rgba(245, 158, 11, 0.3)'
                  : 'rgba(59, 130, 246, 0.3)'
              }`,
            }}
          >
            {status}
          </span>
        </div>

        {/* Suspended Notice */}
        {isSuspended || isRevoked ? (
          <div
            className={isRevoked ? 'alert alert-warning' : 'alert alert-danger'}
            role="alert"
            style={{ marginBottom: '20px', fontSize: '0.85rem', lineHeight: '1.4' }}
          >
            <strong>{isRevoked ? 'Assignment Revoked:' : 'Assignment Suspended:'}</strong>{' '}
            {isRevoked
              ? 'Your administrative operational assignment has been revoked. A new governed invitation is required; please contact a Platform Administrator.'
              : 'Your administrative operational assignment is currently suspended. You cannot access operational modules. Please contact your Platform Administrator for assistance.'}
          </div>
        ) : (
          <>
            <p
              style={{
                fontSize: '0.84rem',
                color: 'var(--text-secondary, #cbd5e1)',
                marginBottom: '16px',
                lineHeight: '1.5',
              }}
            >
              Your administrator account is authenticated, but requires an active functional team
              assignment before you can access administrative modules.
            </p>

            {error && (
              <div
                className="alert alert-danger"
                role="alert"
                style={{ marginBottom: '16px', fontSize: '0.82rem' }}
              >
                {error}
              </div>
            )}

            <form onSubmit={handleActivate} className="login-form">
              <div className="form-group">
                <label className="form-label" htmlFor="assignment-code">
                  Assignment Access Code <span className="required">*</span>
                </label>
                <input
                  id="assignment-code"
                  type="text"
                  className="input-field"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter assignment invitation code"
                  autoComplete="off"
                  disabled={isLoading}
                />
              </div>

              <button
                id="activate-assignment-btn"
                type="submit"
                className={`btn btn-primary btn-full${isLoading ? ' btn-loading' : ''}`}
                disabled={isLoading || !code.trim() || !api}
                aria-busy={isLoading}
              >
                {isLoading ? '' : 'Activate Assignment'}
              </button>
            </form>
          </>
        )}

        <div className="login-footer-actions" style={{ marginTop: '20px' }}>
          <button
            id="assignment-logout-btn"
            type="button"
            className="btn btn-secondary btn-full"
            onClick={handleSignOut}
            disabled={isSigningOut || isLoading}
          >
            {isSigningOut ? 'Signing out…' : 'Sign Out'}
          </button>
        </div>
      </div>
    </div>
  );
};
