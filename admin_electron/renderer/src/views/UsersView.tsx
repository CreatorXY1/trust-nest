import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUserRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface UsersViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

const ROLE_OPTIONS = ['', 'buyer', 'seller', 'admin'];
const ROLE_LABELS: Record<string, string> = { '': 'All Roles', buyer: 'Buyer', seller: 'Seller', admin: 'Admin' };

interface VerifyModalState {
  user: AdminUserRecord;
  targetValue: boolean;
  submitting: boolean;
  error: string | null;
}

export const UsersView: React.FC<UsersViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [modal, setModal] = useState<VerifyModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const load = useCallback(async (q?: string, role?: string, deleted?: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listUsers({
        ...(role ? { role } : {}),
        ...(q ? { q } : {}),
        ...(deleted ? { includeDeleted: true } : {}),
        limit: 150,
      });
      setUsers(result.users);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(search, roleFilter, includeDeleted); }, [load, roleFilter, includeDeleted]);

  const handleSearchChange = (val: string) => {
    setSearch(val);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    load(search, roleFilter, includeDeleted);
  };

  const openVerifyModal = (user: AdminUserRecord, target: boolean) => {
    setModal({ user, targetValue: target, submitting: false, error: null });
  };

  const handleVerify = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      await api.verifyUser({ userId: modal.user.id, isVerified: modal.targetValue });
      setModal(null);
      setSuccessMsg(`User ${modal.user.name} ${modal.targetValue ? 'verified' : 'unverified'} successfully`);
      setTimeout(() => setSuccessMsg(null), 3000);
      load(search, roleFilter, includeDeleted);
    } catch (err) {
      const msg = err instanceof AppError ? err.message : 'Update failed';
      if (err instanceof AppError && err.code === 'AUTH_ERROR') { onAuthError(); return; }
      if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(msg); setModal(null); return; }
      setModal((m) => m ? { ...m, submitting: false, error: msg } : m);
    }
  };

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Users</h1>
        <button id="users-refresh-btn" type="button" className="btn btn-secondary" onClick={() => load(search, roleFilter, includeDeleted)}>↻ Refresh</button>
      </div>

      <form className="filter-bar" onSubmit={handleSearchSubmit}>
        <select
          id="users-role-filter"
          className="filter-select"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filter by role"
        >
          {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>)}
        </select>
        <input
          id="users-search"
          type="search"
          className="filter-input"
          placeholder="Search by name or email…"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          aria-label="Search users"
        />
        <button type="submit" className="btn btn-secondary">Search</button>
        <label className="toggle-label">
          <input
            id="users-include-deleted"
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => setIncludeDeleted(e.target.checked)}
          />
          Include deleted
        </label>
      </form>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={() => load(search, roleFilter, includeDeleted)}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading users…</span></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Verified</th>
                <th>Seller Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr><td colSpan={7} className="empty-cell">No users found</td></tr>
              ) : (
                users.map((u: AdminUserRecord) => (
                  <tr key={u.id} className={u.deletedAt ? 'row-deleted' : ''}>
                    <td>
                      <div>{u.name}</div>
                      {u.deletedAt && <span className="badge badge-danger">Deleted</span>}
                    </td>
                    <td className="text-sm">{u.email}</td>
                    <td>
                      <span className={`badge ${u.role === 'admin' ? 'badge-info' : u.role === 'seller' ? 'badge-warning' : 'badge-neutral'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      {u.isVerified
                        ? <span className="badge badge-success">✓ Verified</span>
                        : <span className="badge badge-neutral">Unverified</span>
                      }
                    </td>
                    <td>
                      {u.role === 'seller'
                        ? (u.sellerCanSell
                          ? <span className="badge badge-success">Can Sell</span>
                          : <span className="badge badge-neutral">Pending</span>)
                        : <span className="text-muted">—</span>
                      }
                    </td>
                    <td className="text-sm">{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td>
                      {!u.deletedAt && (
                        <button
                          id={`user-verify-btn-${u.id.slice(-6)}`}
                          type="button"
                          className={`btn btn-sm ${u.isVerified ? 'btn-secondary' : 'btn-primary'}`}
                          onClick={() => openVerifyModal(u, !u.isVerified)}
                        >
                          {u.isVerified ? 'Unverify' : 'Verify'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Verify Confirmation Modal */}
      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="verify-modal-title">
          <div className="modal-card">
            <h2 id="verify-modal-title" className="modal-title">
              {modal.targetValue ? 'Verify User' : 'Remove Verification'}
            </h2>
            <p className="modal-subtitle">
              {modal.targetValue
                ? `Mark ${modal.user.name} as identity-verified?`
                : `Remove identity verification from ${modal.user.name}?`
              }
            </p>
            <p className="form-hint">
              This updates the user's identity verification status only (users.is_verified).
              It does not affect seller operating permissions or onboarding status.
            </p>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-verify-btn"
                type="button"
                className={`btn ${modal.targetValue ? 'btn-primary' : 'btn-danger'}`}
                onClick={handleVerify}
                disabled={modal.submitting}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Updating…' : modal.targetValue ? 'Confirm Verify' : 'Confirm Unverify'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
