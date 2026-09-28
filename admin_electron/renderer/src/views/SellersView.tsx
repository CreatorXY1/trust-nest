import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminSellerRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface SellersViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

interface ActionModalState {
  seller: AdminSellerRecord;
  action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE' | 'FLAG_REVIEW';
  submitting: boolean;
  error: string | null;
  reason: string;
}

export const SellersView: React.FC<SellersViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [sellers, setSellers] = useState<AdminSellerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<ActionModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listSellers({ ...(q ? { q } : {}), limit: 150 });
      setSellers(result.sellers);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load sellers');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(); }, [load]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    load(search);
  };

  const openActionModal = (seller: AdminSellerRecord, action: ActionModalState['action']) => {
    setModal({ seller, action, submitting: false, error: null, reason: '' });
  };

  const handleAction = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      if (modal.action === 'APPROVE' || modal.action === 'REJECT') {
        await api.updateSellerApproval({
          sellerId: modal.seller.id,
          canSell: modal.action === 'APPROVE',
          reason: modal.reason || undefined,
        });
      } else {
        await api.recordSellerAction({
          sellerId: modal.seller.id,
          action: modal.action,
          reason: modal.reason,
        });
      }
      setModal(null);
      setSuccessMsg(`${modal.action} action on ${modal.seller.name} completed successfully`);
      setTimeout(() => setSuccessMsg(null), 3000);
      load(search);
    } catch (err) {
      const msg = err instanceof AppError ? err.message : 'Action failed';
      if (err instanceof AppError && err.code === 'AUTH_ERROR') { onAuthError(); return; }
      if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(msg); setModal(null); return; }
      setModal((m) => m ? { ...m, submitting: false, error: msg } : m);
    }
  };

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Seller Management</h1>
        <button id="sellers-refresh-btn" type="button" className="btn btn-secondary" onClick={() => load(search)}>↻ Refresh</button>
      </div>

      <form className="filter-bar" onSubmit={handleSearchSubmit}>
        <input
          id="sellers-search"
          type="search"
          className="filter-input"
          placeholder="Search by seller name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search sellers"
        />
        <button type="submit" className="btn btn-secondary">Search</button>
      </form>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={() => load(search)}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading sellers…</span></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Type</th>
                <th>Verified</th>
                <th>Can Sell</th>
                <th>Onboarding</th>
                <th>Products</th>
                <th>Rating</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sellers.length === 0 ? (
                <tr><td colSpan={9} className="empty-cell">No sellers found</td></tr>
              ) : (
                sellers.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="text-sm">{s.email}</td>
                    <td><span className="badge badge-neutral">{s.sellerType || '—'}</span></td>
                    <td>
                      {s.isVerified
                        ? <span className="badge badge-success">✓ Verified</span>
                        : <span className="badge badge-neutral">Unverified</span>}
                    </td>
                    <td>
                      {s.canSell
                        ? <span className="badge badge-success">Approved</span>
                        : <span className="badge badge-warning">Pending</span>}
                    </td>
                    <td>
                      <div className="text-sm">
                        {s.onboardingCompleted ? '✓ Complete' : 'Incomplete'}
                        {s.hasGovernmentId && <span title="Gov ID"> · 🪪</span>}
                        {s.hasBusinessRegistration && <span title="Biz Reg"> · 📄</span>}
                      </div>
                    </td>
                    <td className="text-sm">{s.totalProducts}</td>
                    <td className="text-sm">{s.avgRating > 0 ? `★ ${s.avgRating.toFixed(1)}` : '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {!s.canSell && (
                          <button id={`seller-approve-${s.id.slice(-6)}`} type="button" className="btn btn-sm btn-primary" onClick={() => openActionModal(s, 'APPROVE')}>Approve</button>
                        )}
                        {s.canSell && (
                          <button id={`seller-suspend-${s.id.slice(-6)}`} type="button" className="btn btn-sm btn-danger" onClick={() => openActionModal(s, 'SUSPEND')}>Suspend</button>
                        )}
                        {s.suspendedAt && (
                          <button id={`seller-reinstate-${s.id.slice(-6)}`} type="button" className="btn btn-sm btn-secondary" onClick={() => openActionModal(s, 'REINSTATE')}>Reinstate</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="seller-action-title">
          <div className="modal-card">
            <h2 id="seller-action-title" className="modal-title">{modal.action} Seller</h2>
            <p className="modal-subtitle">
              {modal.action === 'APPROVE' && `Approve ${modal.seller.name} to sell on the platform?`}
              {modal.action === 'REJECT' && `Reject seller application for ${modal.seller.name}?`}
              {modal.action === 'SUSPEND' && `Suspend selling privileges for ${modal.seller.name}?`}
              {modal.action === 'REINSTATE' && `Reinstate selling privileges for ${modal.seller.name}?`}
              {modal.action === 'FLAG_REVIEW' && `Flag ${modal.seller.name} for review?`}
            </p>
            <div className="form-group">
              <label htmlFor="seller-action-reason" className="form-label">Reason {modal.action !== 'APPROVE' ? '(required)' : '(optional)'}</label>
              <textarea
                id="seller-action-reason"
                className="form-textarea"
                rows={3}
                value={modal.reason}
                onChange={(e) => setModal((m) => m ? { ...m, reason: e.target.value } : m)}
                placeholder="Provide a reason for this action…"
              />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-seller-action-btn"
                type="button"
                className={`btn ${modal.action === 'APPROVE' || modal.action === 'REINSTATE' ? 'btn-primary' : 'btn-danger'}`}
                onClick={handleAction}
                disabled={modal.submitting || (modal.action !== 'APPROVE' && !modal.reason.trim())}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Processing…' : `Confirm ${modal.action}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
