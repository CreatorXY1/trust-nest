import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminSellerRecord, SellerRecordAction } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface SellersViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

interface ActionModalState {
  seller: AdminSellerRecord;
  action: 'APPROVE' | 'RECORD_ACTION';
  actionType: SellerRecordAction;
  submitting: boolean;
  error: string | null;
  reason: string;
}

const SELLER_RECORD_ACTIONS: Array<{ value: SellerRecordAction; label: string; description: string }> = [
  { value: 'TRAINING_PROVIDED', label: 'Training provided', description: 'Record seller training.' },
  { value: 'SUPPORT_NOTE', label: 'Support note', description: 'Record a support interaction.' },
  { value: 'WARNING_ISSUED', label: 'Warning issued', description: 'Record a warning; this does not change selling eligibility.' },
  { value: 'PENALTY_APPLIED', label: 'Penalty applied', description: 'This also clears verification and disables selling eligibility.' },
];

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
    setModal({ seller, action, actionType: 'SUPPORT_NOTE', submitting: false, error: null, reason: '' });
  };

  const handleAction = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      if (modal.action === 'APPROVE') {
        await api.updateSellerApproval({
          sellerId: modal.seller.id,
          isVerified: true,
          canSell: true,
          note: modal.reason || undefined,
        });
      } else {
        await api.recordSellerAction({
          sellerId: modal.seller.id,
          actionType: modal.actionType,
          note: modal.reason,
        });
      }
      setModal(null);
      setSuccessMsg(modal.action === 'APPROVE'
        ? `Approved ${modal.seller.name}`
        : `Recorded ${modal.actionType.replaceAll('_', ' ').toLowerCase()} for ${modal.seller.name}`);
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
        <h1 className="view-title">Legacy Seller Approval</h1>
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
                        <button id={`seller-record-action-${s.id.slice(-6)}`} type="button" className="btn btn-sm btn-secondary" onClick={() => openActionModal(s, 'RECORD_ACTION')}>Record action</button>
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
            <h2 id="seller-action-title" className="modal-title">{modal.action === 'APPROVE' ? 'Approve Seller' : 'Record Seller Action'}</h2>
            <p className="modal-subtitle">
              {modal.action === 'APPROVE' && `Mark ${modal.seller.name} verified and eligible to sell? Five-step applications must use their verification and payout review workflow.`}
              {modal.action === 'RECORD_ACTION' && SELLER_RECORD_ACTIONS.find((item) => item.value === modal.actionType)?.description}
            </p>
            {modal.action === 'RECORD_ACTION' && (
              <div className="form-group">
                <label htmlFor="seller-record-action-type" className="form-label">Action</label>
                <select id="seller-record-action-type" className="form-input" value={modal.actionType} onChange={(e) => setModal((m) => m ? { ...m, actionType: e.target.value as SellerRecordAction } : m)}>
                  {SELLER_RECORD_ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
            )}
            <div className="form-group">
              <label htmlFor="seller-action-reason" className="form-label">{modal.action === 'APPROVE' ? 'Note (optional)' : 'Note (required)'}</label>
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
                className={`btn ${modal.action === 'RECORD_ACTION' && modal.actionType === 'PENALTY_APPLIED' ? 'btn-danger' : 'btn-primary'}`}
                onClick={handleAction}
                disabled={modal.submitting || (modal.action === 'RECORD_ACTION' && !modal.reason.trim())}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Processing…' : modal.action === 'APPROVE' ? 'Confirm Approval' : `Record ${modal.actionType.replaceAll('_', ' ')}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
