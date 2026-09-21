import React, { useEffect, useState, useCallback, useRef } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminOrder, AdminOrdersData } from '../../../shared/ipc-contracts';
import { SAFE_ORDER_STATUSES, AppError } from '../../../shared/ipc-contracts';

interface OrdersViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

const ALL_STATUSES = [
  '', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY',
  'DELIVERED', 'HANDOVER_VERIFIED', 'COMPLETED', 'DISPUTED', 'REFUNDED', 'CANCELLED',
] as const;

const STATUS_LABELS: Record<string, string> = {
  '': 'All Statuses',
  CONFIRMED: 'Confirmed', PROCESSING: 'Processing', SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered',
  HANDOVER_VERIFIED: 'Handover Verified', COMPLETED: 'Completed',
  DISPUTED: 'Disputed', REFUNDED: 'Refunded', CANCELLED: 'Cancelled',
};

function StatusBadge({ status }: { status: string }) {
  const cls = ['DELIVERED', 'COMPLETED'].includes(status) ? 'badge-success'
    : ['DISPUTED', 'REFUNDED', 'CANCELLED'].includes(status) ? 'badge-danger'
    : ['PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'CONFIRMED'].includes(status) ? 'badge-info'
    : 'badge-neutral';
  return <span className={`badge ${cls}`}>{STATUS_LABELS[status] ?? status}</span>;
}

interface UpdateModalState {
  order: AdminOrder;
  newStatus: (typeof SAFE_ORDER_STATUSES)[number];
  note: string;
  submitting: boolean;
  error: string | null;
}

export const OrdersView: React.FC<OrdersViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [data, setData] = useState<AdminOrdersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<UpdateModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const searchRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (q?: string, status?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listOrders({
        ...(status ? { status } : {}),
        ...(q ? { q } : {}),
        limit: 100,
      });
      setData(result);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(search, statusFilter); }, [load, statusFilter]);

  const handleSearch = (val: string) => {
    setSearch(val);
    if (searchRef.current) clearTimeout(searchRef.current);
    searchRef.current = setTimeout(() => load(val, statusFilter), 400);
  };

  const openUpdateModal = (order: AdminOrder) => {
    setModal({ order, newStatus: 'PROCESSING', note: '', submitting: false, error: null });
  };

  const handleUpdate = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      await api.updateOrderStatus({ orderId: modal.order.id, status: modal.newStatus, note: modal.note || undefined });
      setModal(null);
      setSuccessMsg(`Order status updated to ${modal.newStatus}`);
      setTimeout(() => setSuccessMsg(null), 3000);
      load(search, statusFilter);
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
        <h1 className="view-title">Orders</h1>
        <button id="orders-refresh-btn" type="button" className="btn btn-secondary" onClick={() => load(search, statusFilter)}>↻ Refresh</button>
      </div>

      {/* Filters */}
      <div className="filter-bar">
        <select
          id="orders-status-filter"
          className="filter-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
          ))}
        </select>
        <input
          id="orders-search"
          type="search"
          className="filter-input"
          placeholder="Search orders…"
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          aria-label="Search orders"
        />
      </div>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={() => load(search, statusFilter)}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading orders…</span></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Buyer</th>
                <th>Status</th>
                <th>Items</th>
                <th>Total</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(data?.orders ?? []).length === 0 ? (
                <tr><td colSpan={7} className="empty-cell">No orders found</td></tr>
              ) : (
                (data?.orders ?? []).map((o: AdminOrder) => (
                  <tr key={o.id}>
                    <td className="mono">{o.id.slice(-10)}</td>
                    <td>
                      <div>{o.buyerName}</div>
                      <div className="text-muted text-sm">{o.buyerEmail}</div>
                    </td>
                    <td><StatusBadge status={o.status} /></td>
                    <td>{o.itemCount}</td>
                    <td>₱{Number(o.total).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td>
                    <td className="text-sm">{new Date(o.createdAt).toLocaleDateString()}</td>
                    <td>
                      <button
                        id={`order-update-btn-${o.id.slice(-6)}`}
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => openUpdateModal(o)}
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Update Status Modal */}
      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="order-modal-title">
          <div className="modal-card">
            <h2 id="order-modal-title" className="modal-title">Update Order Status</h2>
            <p className="modal-subtitle">
              Order <span className="mono">{modal.order.id.slice(-10)}</span> · {modal.order.buyerName}
            </p>
            <div className="form-field">
              <label htmlFor="update-status-select" className="form-label">New Status</label>
              <select
                id="update-status-select"
                className="filter-select"
                value={modal.newStatus}
                onChange={(e) => setModal((m) => m ? { ...m, newStatus: e.target.value as typeof modal.newStatus } : m)}
                disabled={modal.submitting}
              >
                {SAFE_ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
                ))}
              </select>
              <p className="form-hint">
                Only operational statuses are shown. COMPLETED, REFUNDED, DISPUTED and HANDOVER_VERIFIED
                are managed by the escrow authority and are not available here.
              </p>
            </div>
            <div className="form-field">
              <label htmlFor="update-note" className="form-label">Note (optional)</label>
              <textarea
                id="update-note"
                className="filter-input"
                rows={3}
                maxLength={500}
                placeholder="Add a note…"
                value={modal.note}
                onChange={(e) => setModal((m) => m ? { ...m, note: e.target.value } : m)}
                disabled={modal.submitting}
              />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>
                Cancel
              </button>
              <button
                id="confirm-update-btn"
                type="button"
                className="btn btn-primary"
                onClick={handleUpdate}
                disabled={modal.submitting}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Updating…' : `Confirm: ${STATUS_LABELS[modal.newStatus] ?? modal.newStatus}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
