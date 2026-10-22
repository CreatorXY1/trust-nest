import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type {
  AdminPaymentsOverview,
  AdminEscrowLedgerEntry,
  AdminSettlementRecord,
  PaymentsReleaseRequest,
  PaymentsRefundRequest,
  PaymentsPartialRefundRequest,
  PaymentsFreezeRequest,
} from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { StoreHubPayoutsView } from './StoreHubPayoutsView';
import { StoreHubPayoutRequestsView } from './StoreHubPayoutRequestsView';

interface PaymentsViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

type Tab = 'overview' | 'ledger' | 'settlements' | 'monitoring' | 'audit' | 'reports' | 'store-hub-payouts';
type EscrowAction = 'RELEASE' | 'REFUND' | 'PARTIAL_REFUND' | 'FREEZE';

interface ActionModalState {
  action: EscrowAction;
  orderId: string;
  reason: string;
  amount: string;
  submitting: boolean;
  error: string | null;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<AdminPaymentsOverview | null>(null);
  const [ledger, setLedger] = useState<AdminEscrowLedgerEntry[]>([]);
  const [settlements, setSettlements] = useState<AdminSettlementRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ActionModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AppError) {
      if (err.code === 'AUTH_ERROR') { onAuthError(); return true; }
      if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return true; }
    }
    return false;
  }, [onAuthError, onForbidden]);

  const loadOverview = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const data = await api.getPaymentsOverview();
      setOverview(data);
    } catch (err) {
      if (!handleError(err)) setError(err instanceof Error ? err.message : 'Failed to load payments overview');
    } finally { setLoading(false); }
  }, [api, handleError]);

  const loadLedger = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const data = await api.getPaymentsLedger({ limit: 100 });
      setLedger(data.entries);
    } catch (err) {
      if (!handleError(err)) setError(err instanceof Error ? err.message : 'Failed to load ledger');
    } finally { setLoading(false); }
  }, [api, handleError]);

  const loadSettlements = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const data = await api.getPaymentsSettlements({ limit: 100 });
      setSettlements(data.settlements);
    } catch (err) {
      if (!handleError(err)) setError(err instanceof Error ? err.message : 'Failed to load settlements');
    } finally { setLoading(false); }
  }, [api, handleError]);

  useEffect(() => {
    if (activeTab === 'overview') loadOverview();
    else if (activeTab === 'ledger') loadLedger();
    else if (activeTab === 'settlements') loadSettlements();
  }, [activeTab, loadOverview, loadLedger, loadSettlements]);

  useEffect(() => {
    if (activeTab !== 'overview') return;
    const timer = window.setInterval(async () => {
      try {
        setOverview(await api.getPaymentsOverview());
      } catch (err) {
        if (!handleError(err)) setError(err instanceof Error ? err.message : 'Failed to refresh release queue');
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [activeTab, api, handleError]);

  const handleAction = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      if (modal.action === 'RELEASE') {
        const req: PaymentsReleaseRequest = { orderId: modal.orderId, reason: modal.reason };
        await api.releaseEscrow(req);
      } else if (modal.action === 'REFUND') {
        const req: PaymentsRefundRequest = { orderId: modal.orderId, reason: modal.reason };
        await api.refundEscrow(req);
      } else if (modal.action === 'PARTIAL_REFUND') {
        const req: PaymentsPartialRefundRequest = { orderId: modal.orderId, amount: parseFloat(modal.amount), reason: modal.reason };
        await api.partialRefundEscrow(req);
      } else if (modal.action === 'FREEZE') {
        const req: PaymentsFreezeRequest = { orderId: modal.orderId, reason: modal.reason };
        await api.freezeEscrow(req);
      }
      setModal(null);
      setSuccessMsg(`${modal.action.replace('_', ' ')} completed for order ${modal.orderId}`);
      setTimeout(() => setSuccessMsg(null), 4000);
      if (activeTab === 'ledger') loadLedger();
      else if (activeTab === 'overview') loadOverview();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      if (handleError(err)) { setModal(null); return; }
      setModal((m) => m ? { ...m, submitting: false, error: msg } : m);
    }
  };

  const openActionModal = (action: EscrowAction, orderId = '') => {
    setModal({ action, orderId, reason: '', amount: '', submitting: false, error: null });
  };

  const curr = (amount?: number | null, currency?: string) =>
    `${currency || 'PHP'} ${(amount ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'ledger', label: 'Escrow Ledger' },
    { id: 'settlements', label: 'Settlements' },
    { id: 'store-hub-payouts', label: 'Store Hub Payout Review' },
  ];

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Payments &amp; Escrow</h1>
        <div className="payments-header-actions" style={{ display: 'flex', gap: '6px' }}>
          {activeTab !== 'store-hub-payouts' && <button type="button" className="btn btn-sm btn-secondary" onClick={() => { if (activeTab === 'overview') void loadOverview(); else if (activeTab === 'ledger') void loadLedger(); else if (activeTab === 'settlements') void loadSettlements(); }} disabled={loading} aria-label="Refresh payment data"><i className="ti ti-refresh" aria-hidden="true" /> Refresh</button>}
          {activeTab !== 'store-hub-payouts' && <>
          <button id="payments-release-btn" type="button" className="btn btn-sm btn-primary" onClick={() => openActionModal('RELEASE')}>Release</button>
          <button id="payments-refund-btn" type="button" className="btn btn-sm btn-secondary" onClick={() => openActionModal('REFUND')}>Full Refund</button>
          <button id="payments-partial-refund-btn" type="button" className="btn btn-sm btn-secondary" onClick={() => openActionModal('PARTIAL_REFUND')}>Partial Refund</button>
          <button id="payments-freeze-btn" type="button" className="btn btn-sm btn-danger" onClick={() => openActionModal('FREEZE')}>Freeze</button>
          </>}
        </div>
      </div>

      <div className="tab-bar payments-tab-bar" role="group" aria-label="Payments sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`payments-tab-${t.id}`}
            type="button"
            className={`tab-btn ${activeTab === t.id ? 'tab-btn-active' : ''}`}
            aria-current={activeTab === t.id ? 'page' : undefined}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      {activeTab === 'store-hub-payouts' && <><StoreHubPayoutsView api={api} onAuthError={onAuthError} onForbidden={onForbidden} /><StoreHubPayoutRequestsView api={api} onAuthError={onAuthError} onForbidden={onForbidden} /></>}

      {activeTab !== 'store-hub-payouts' && loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading…</span></div>
      ) : activeTab !== 'store-hub-payouts' ? (
        <>
          {/* Overview Tab */}
          {activeTab === 'overview' && overview && (
            <>
              <div className="metrics-grid payments-metrics-grid">
                <div className="metric-card payment-metric">
                  <div className="payment-metric-value-row">
                    <span className="payment-metric-icon" aria-hidden="true"><i className="ti ti-lock" /></span>
                    <div className="metric-value">{curr(overview.totalEscrowHeld, overview.currency)}</div>
                  </div>
                  <div className="metric-label">Escrow Held</div>
                </div>
                <div className="metric-card payment-metric">
                  <div className="payment-metric-value-row">
                    <span className="payment-metric-icon" aria-hidden="true"><i className="ti ti-circle-check" /></span>
                    <div className="metric-value" style={{ color: 'var(--color-success)' }}>{curr(overview.totalReleased, overview.currency)}</div>
                  </div>
                  <div className="metric-label">Total Released</div>
                </div>
                <div className="metric-card payment-metric">
                  <div className="payment-metric-value-row">
                    <span className="payment-metric-icon" aria-hidden="true"><i className="ti ti-receipt-refund" /></span>
                    <div className="metric-value" style={{ color: 'var(--color-warning)' }}>{curr(overview.totalRefunded, overview.currency)}</div>
                  </div>
                  <div className="metric-label">Total Refunded</div>
                </div>
                <div className="metric-card payment-metric">
                  <div className="payment-metric-value-row">
                    <span className="payment-metric-icon" aria-hidden="true"><i className="ti ti-snowflake" /></span>
                    <div className="metric-value" style={{ color: 'var(--color-danger)' }}>{curr(overview.totalFrozen, overview.currency)}</div>
                  </div>
                  <div className="metric-label">Frozen</div>
                </div>
                <div className="metric-card payment-metric">
                  <div className="payment-metric-value-row">
                    <span className="payment-metric-icon" aria-hidden="true"><i className="ti ti-hourglass" /></span>
                    <div className="metric-value">{(overview.releaseQueue ?? []).length.toLocaleString()}</div>
                  </div>
                  <div className="metric-label">Verified orders awaiting Finance review</div>
                </div>
              </div>
              <div className="table-wrapper" style={{ marginTop: '1.5rem' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Buyer</th>
                      <th>Order status</th>
                      <th>Escrow</th>
                      <th>Release amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview.releaseQueue ?? []).length === 0 ? (
                      <tr><td colSpan={6} className="empty-cell">No verified orders are waiting for escrow release.</td></tr>
                    ) : (overview.releaseQueue ?? []).map((item) => (
                      <tr key={item.orderId}>
                        <td className="text-sm">{item.orderId}</td>
                        <td>{item.buyerName}</td>
                        <td><span className="badge badge-success">{item.orderStatus === 'HANDOVER_VERIFIED' ? 'Verified' : item.orderStatus.replaceAll('_', ' ')}</span></td>
                        <td><span className={`badge ${item.escrowState === 'FROZEN' ? 'badge-danger' : 'badge-neutral'}`}>{item.escrowState}</span></td>
                        <td>{curr(item.amount, overview.currency)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={!item.canRelease}
                            title={item.canRelease ? 'Release verified escrow' : 'Resolve the escrow freeze before release'}
                            onClick={() => openActionModal('RELEASE', item.orderId)}
                          >
                            Release
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-sm" style={{ marginTop: '0.75rem', color: 'var(--color-text-muted)' }}>
                  This queue refreshes every 30 seconds. Buyer-confirmed and 72-hour auto-verified orders appear here; release requires a Finance reason.
                </p>
              </div>
            </>
          )}

          {/* Ledger Tab */}
          {activeTab === 'ledger' && (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Buyer</th>
                    <th>Seller</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.length === 0 ? (
                    <tr><td colSpan={6} className="empty-cell">No ledger entries found</td></tr>
                  ) : ledger.map((e) => (
                    <tr key={e.id}>
                      <td className="text-sm">{e.orderId ? e.orderId.slice(-10) : '—'}</td>
                      <td>{e.buyerName}</td>
                      <td>{e.sellerName}</td>
                      <td>{curr(e.amount, e.currency)}</td>
                      <td>
                        <span className={`badge ${e.status === 'released' ? 'badge-success' : e.status === 'frozen' ? 'badge-danger' : e.status === 'refunded' ? 'badge-warning' : 'badge-neutral'}`}>
                          {e.status}
                        </span>
                      </td>
                      <td className="text-sm">{new Date(e.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Settlements Tab */}
          {activeTab === 'settlements' && (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Seller</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Settled At</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {settlements.length === 0 ? (
                    <tr><td colSpan={5} className="empty-cell">No settlements found</td></tr>
                  ) : settlements.map((s) => (
                    <tr key={s.id}>
                      <td>{s.sellerName}</td>
                      <td>{curr(s.amount, s.currency)}</td>
                      <td>
                        <span className={`badge ${s.status === 'settled' ? 'badge-success' : 'badge-neutral'}`}>{s.status}</span>
                      </td>
                      <td className="text-sm">{s.settledAt ? new Date(s.settledAt).toLocaleDateString() : '—'}</td>
                      <td className="text-sm">{new Date(s.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {/* Action Modal */}
      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="payments-action-title">
          <div className="modal-card">
            <h2 id="payments-action-title" className="modal-title">
              {modal.action === 'RELEASE' && 'Release Escrow Funds'}
              {modal.action === 'REFUND' && 'Full Refund'}
              {modal.action === 'PARTIAL_REFUND' && 'Partial Refund'}
              {modal.action === 'FREEZE' && 'Freeze Escrow Funds'}
            </h2>
            <p className="modal-subtitle">
              {modal.action === 'RELEASE' && 'Release verified escrow funds to the seller. This completes the order. Provide the Finance review reason.'}
              {modal.action === 'REFUND' && 'Fully refund escrow funds to the buyer.'}
              {modal.action === 'PARTIAL_REFUND' && 'Partially refund a specified amount to the buyer.'}
              {modal.action === 'FREEZE' && 'Freeze escrow funds pending investigation.'}
            </p>
            <div className="form-group">
              <label htmlFor="payments-order-id" className="form-label">Order ID <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input id="payments-order-id" type="text" className="form-input" placeholder="Enter Order ID…" value={modal.orderId} onChange={(e) => setModal((m) => m ? { ...m, orderId: e.target.value } : m)} />
            </div>
            {modal.action === 'PARTIAL_REFUND' && (
              <div className="form-group">
                <label htmlFor="payments-amount" className="form-label">Refund Amount <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <input id="payments-amount" type="number" min="0.01" step="0.01" className="form-input" placeholder="0.00" value={modal.amount} onChange={(e) => setModal((m) => m ? { ...m, amount: e.target.value } : m)} />
              </div>
            )}
            {(
              <div className="form-group">
                <label htmlFor="payments-reason" className="form-label">{modal.action === 'RELEASE' ? 'Release reason' : 'Reason'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <textarea id="payments-reason" className="form-textarea" rows={3} placeholder={modal.action === 'RELEASE' ? 'Why is this verified order being released?' : 'Provide justification for this financial action…'} value={modal.reason} onChange={(e) => setModal((m) => m ? { ...m, reason: e.target.value } : m)} />
              </div>
            )}
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-payments-action-btn"
                type="button"
                className={`btn ${modal.action === 'FREEZE' ? 'btn-danger' : 'btn-primary'}`}
                onClick={handleAction}
                disabled={
                  modal.submitting ||
                  !modal.orderId.trim() ||
                  !modal.reason.trim() ||
                  (modal.action === 'PARTIAL_REFUND' && (!modal.amount || parseFloat(modal.amount) <= 0))
                }
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Processing…' : `Confirm ${modal.action.replace('_', ' ')}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
