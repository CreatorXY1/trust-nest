import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminLogisticsSummary, LogisticsAction } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface LogisticsViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

interface UpdateModalState {
  orderId: string;
  action: LogisticsAction | '';
  courierPartner: string;
  trackingId: string;
  submitting: boolean;
  error: string | null;
}

export const LogisticsView: React.FC<LogisticsViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [summary, setSummary] = useState<AdminLogisticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<UpdateModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AppError) {
      if (err.code === 'AUTH_ERROR') { onAuthError(); return true; }
      if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return true; }
    }
    return false;
  }, [onAuthError, onForbidden]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getLogisticsSummary();
      setSummary(data);
    } catch (err) {
      if (handleError(err)) return;
      setError(err instanceof Error ? err.message : 'Failed to load logistics summary');
    } finally {
      setLoading(false);
    }
  }, [api, handleError]);

  useEffect(() => { load(); }, [load]);

  const handleUpdateSubmit = async () => {
    if (!modal || !modal.orderId.trim() || !modal.action) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      const result = await api.updateLogistics({
        orderId: modal.orderId.trim(),
        action: modal.action,
        courierPartner: modal.courierPartner || undefined,
        trackingId: modal.trackingId || undefined,
      });
      setModal(null);
      setSuccessMsg(`${modal.action === 'pickup_request' ? 'Pickup requested' : 'Shipping label created'} for order ${result.orderId} (${result.status})`);
      setTimeout(() => setSuccessMsg(null), 3000);
      await load();
    } catch (err) {
      const msg = err instanceof AppError ? err.message : 'Update failed';
      if (handleError(err)) { setModal(null); return; }
      setModal((m) => m ? { ...m, submitting: false, error: msg } : m);
    }
  };

  const fmt = (n: number) => n.toLocaleString();

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Logistics</h1>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button id="logistics-update-btn" type="button" className="btn btn-primary" onClick={() => setModal({ orderId: '', action: '', courierPartner: '', trackingId: '', submitting: false, error: null })}>
            + Update Logistics
          </button>
          <button id="logistics-refresh-btn" type="button" className="btn btn-secondary" onClick={load}>↻ Refresh</button>
        </div>
      </div>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={load}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading logistics data…</span></div>
      ) : summary ? (
        <>
          <div className="metrics-grid" style={{ marginBottom: '1.5rem' }}>
            <div className="metric-card">
              <div className="metric-value">{fmt(summary.metrics.awaitingPickup)}</div>
              <div className="metric-label">Awaiting Pickup</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-primary)' }}>{fmt(summary.metrics.inTransit)}</div>
              <div className="metric-label">In Transit</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-success)' }}>{fmt(summary.metrics.delivered)}</div>
              <div className="metric-label">Delivered</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-warning)' }}>{fmt(summary.metrics.handoverVerified)}</div>
              <div className="metric-label">Handover Verified</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-danger)' }}>{fmt(summary.metrics.exceptionOrders)}</div>
              <div className="metric-label">Exception Orders</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{fmt(summary.metrics.lowStockProducts)}</div>
              <div className="metric-label">Low Stock Products</div>
            </div>
          </div>

          <div className="view-section">
            <h2 className="view-section-title">Logistics Actions</h2>
            <p className="text-muted" style={{ fontSize: '0.875rem' }}>
              Use the <strong>Update Logistics</strong> button to request pickup or create a shipping label for a specific order. These actions can change order status; pickup requests also create delivery tasks.
              Navigate to the <strong>Orders</strong> module to search and filter shipments by tracking status.
            </p>
          </div>
        </>
      ) : null}

      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="logistics-update-title">
          <div className="modal-card">
            <h2 id="logistics-update-title" className="modal-title">Update Order Logistics</h2>
            <p className="modal-subtitle">Choose the order workflow to perform. Each action can change order status.</p>
            <div className="form-group">
              <label htmlFor="logistics-action" className="form-label">Action <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <select id="logistics-action" className="form-input" value={modal.action} onChange={(e) => setModal((m) => m ? { ...m, action: e.target.value as LogisticsAction | '' } : m)}>
                <option value="">Choose an action…</option>
                <option value="pickup_request">Request pickup (eligible orders move to SHIPPED and create a delivery task)</option>
                <option value="shipping_label">Create shipping label (eligible orders may move to OUT_FOR_DELIVERY)</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="logistics-order-id" className="form-label">Order ID <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input id="logistics-order-id" type="text" className="form-input" placeholder="Enter Order ID…" value={modal.orderId} onChange={(e) => setModal((m) => m ? { ...m, orderId: e.target.value } : m)} />
            </div>
            <div className="form-group">
              <label htmlFor="logistics-courier" className="form-label">Courier Partner</label>
              <input id="logistics-courier" type="text" className="form-input" placeholder="e.g. LBC, J&T, 2GO…" value={modal.courierPartner} onChange={(e) => setModal((m) => m ? { ...m, courierPartner: e.target.value } : m)} />
            </div>
            <div className="form-group">
              <label htmlFor="logistics-tracking" className="form-label">Tracking ID</label>
              <input id="logistics-tracking" type="text" className="form-input" placeholder="Courier tracking number…" value={modal.trackingId} onChange={(e) => setModal((m) => m ? { ...m, trackingId: e.target.value } : m)} />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button id="confirm-logistics-update-btn" type="button" className="btn btn-primary" onClick={handleUpdateSubmit} disabled={modal.submitting || !modal.orderId.trim() || !modal.action} aria-busy={modal.submitting}>
                {modal.submitting ? 'Processing…' : 'Perform Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
