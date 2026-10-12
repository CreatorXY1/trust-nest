import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUserRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface UsersViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
  canManageAccounts?: boolean;
}

const ROLE_OPTIONS = ['', 'buyer', 'seller', 'store_hub', 'admin'];
const ROLE_LABELS: Record<string, string> = { '': 'All Roles', buyer: 'Buyer', seller: 'Seller', store_hub: 'Store Hub', admin: 'Admin' };

interface VerifyModalState {
  user: AdminUserRecord;
  targetValue: boolean;
  submitting: boolean;
  error: string | null;
}

interface AccountStatusModalState {
  user: AdminUserRecord;
  targetStatus: 'ACTIVE' | 'SUSPENDED';
  reason: string;
  submitting: boolean;
  error: string | null;
}

export const UsersView: React.FC<UsersViewProps> = ({ api, onAuthError, onForbidden, canManageAccounts = false }) => {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [modal, setModal] = useState<VerifyModalState | null>(null);
  const [accountStatusModal, setAccountStatusModal] = useState<AccountStatusModalState | null>(null);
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

  const handleAccountStatusUpdate = async () => {
    if (!accountStatusModal) return;
    setAccountStatusModal((current) => current ? { ...current, submitting: true, error: null } : current);
    try {
      await api.updateUserAccountStatus({
        userId: accountStatusModal.user.id,
        status: accountStatusModal.targetStatus,
        reason: accountStatusModal.reason.trim(),
      });
      setAccountStatusModal(null);
      setSuccessMsg(`${accountStatusModal.user.name} account ${accountStatusModal.targetStatus.toLowerCase()}.`);
      window.setTimeout(() => setSuccessMsg(null), 3000);
      await load(search, roleFilter, includeDeleted);
    } catch (err) {
      const message = err instanceof AppError ? err.message : 'Account status update failed';
      if (err instanceof AppError && err.code === 'AUTH_ERROR') { onAuthError(); return; }
      if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(message); setAccountStatusModal(null); return; }
      setAccountStatusModal((current) => current ? { ...current, submitting: false, error: message } : current);
    }
  };

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1 className="view-title">Buyer &amp; Manager Accounts</h1>
          <p className="text-muted">Admin account controls apply to Buyer and Store Hub Manager accounts. Seller and Delivery employee status remains under each business Manager.</p>
        </div>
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
                <th>Store Hub Employee ID</th>
                <th>Global role</th>
                <th>Account status</th>
                <th>Store Hub business relationship</th>
                <th>Verified</th>
                <th>Seller Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr><td colSpan={10} className="empty-cell">No users found</td></tr>
              ) : (
                users.map((u: AdminUserRecord) => (
                  <tr key={u.id} className={u.deletedAt ? 'row-deleted' : ''}>
                    <td>
                      <div>{u.name}</div>
                      {u.deletedAt && <span className="badge badge-danger">Deleted</span>}
                    </td>
                    <td className="text-sm">{u.email}</td>
                    <td className="text-sm">{u.storeHubEmployeeId ?? '—'}</td>
                    <td>
                      <span className={`badge ${u.role === 'admin' ? 'badge-info' : u.role === 'seller' ? 'badge-warning' : 'badge-neutral'}`}>
                        {ROLE_LABELS[u.role] ?? u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.accountStatus === 'SUSPENDED' ? 'badge-danger' : 'badge-success'}`}>
                        {u.accountStatus === 'SUSPENDED' ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td>
                      {u.storeHubRelationships.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          {u.storeHubRelationships.map((relationship) => (
                            <span key={`${relationship.businessId}-${relationship.role}`} className="text-sm">
                              {relationship.businessName} · {relationship.role.replaceAll('_', ' ')} · {relationship.status}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted">{u.role === 'store_hub' ? 'No linked business relationship' : '—'}</span>
                      )}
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
                        <div className="flex gap-1">
                        {canManageAccounts && (u.role === 'buyer' || (u.role === 'store_hub' && u.storeHubRelationships.some((relationship) => relationship.role === 'MANAGER'))) && (
                          <button
                            type="button"
                            className={`btn btn-sm ${u.accountStatus === 'SUSPENDED' ? 'btn-primary' : 'btn-danger'}`}
                            onClick={() => setAccountStatusModal({ user: u, targetStatus: u.accountStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED', reason: '', submitting: false, error: null })}
                          >
                            {u.accountStatus === 'SUSPENDED' ? 'Activate account' : 'Suspend account'}
                          </button>
                        )}
                        <button
                          id={`user-verify-btn-${u.id.slice(-6)}`}
                          type="button"
                          className={`btn btn-sm ${u.isVerified ? 'btn-secondary' : 'btn-primary'}`}
                          onClick={() => openVerifyModal(u, !u.isVerified)}
                        >
                          {u.isVerified ? 'Unverify' : 'Verify'}
                        </button>
                        </div>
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
      {accountStatusModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="account-status-modal-title">
          <div className="modal-card">
            <h2 id="account-status-modal-title" className="modal-title">
              {accountStatusModal.targetStatus === 'SUSPENDED' ? 'Suspend account' : 'Reactivate account'}
            </h2>
            <p className="modal-subtitle">{accountStatusModal.user.name} · {ROLE_LABELS[accountStatusModal.user.role] ?? accountStatusModal.user.role}</p>
            <p className="form-hint">This changes account access only. It does not change identity verification, business verification, or a Manager’s Seller/Delivery workforce memberships. Suspending also revokes existing sessions.</p>
            <label className="form-label" htmlFor="account-status-reason">Reason (required)</label>
            <textarea id="account-status-reason" className="form-input" rows={3} maxLength={1000} value={accountStatusModal.reason} onChange={(event) => setAccountStatusModal((current) => current ? { ...current, reason: event.target.value } : current)} />
            {accountStatusModal.error && <div className="alert alert-danger">{accountStatusModal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAccountStatusModal(null)} disabled={accountStatusModal.submitting}>Cancel</button>
              <button type="button" className={`btn ${accountStatusModal.targetStatus === 'SUSPENDED' ? 'btn-danger' : 'btn-primary'}`} onClick={handleAccountStatusUpdate} disabled={accountStatusModal.submitting || accountStatusModal.reason.trim().length < 3} aria-busy={accountStatusModal.submitting}>
                {accountStatusModal.submitting ? 'Updating…' : accountStatusModal.targetStatus === 'SUSPENDED' ? 'Confirm suspension' : 'Confirm reactivation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
