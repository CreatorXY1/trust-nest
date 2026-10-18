import React, { useEffect, useState, useCallback, useMemo } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminDispute, AdminDisputeDetail } from '../../../shared/ipc-contracts';
import { SAFE_DISPUTE_STATUSES, AppError } from '../../../shared/ipc-contracts';

interface DisputesViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
  initialDisputeId?: string | null;
}

const STATUS_FILTER_OPTIONS = ['', 'OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'];
const STATUS_LABELS: Record<string, string> = {
  '': 'All Statuses', OPEN: 'Open', IN_REVIEW: 'In Review', RESOLVED: 'Resolved', CLOSED: 'Closed',
};

function StatusBadge({ status }: { status: string }) {
  const cls = status === 'OPEN' ? 'badge-warning'
    : status === 'IN_REVIEW' ? 'badge-info'
    : status === 'RESOLVED' ? 'badge-success'
    : 'badge-neutral';
  return <span className={`badge ${cls}`}>{STATUS_LABELS[status] ?? status}</span>;
}

interface UpdateModalState {
  dispute: AdminDispute;
  newStatus: 'OPEN' | 'IN_REVIEW';
  note: string;
  submitting: boolean;
  error: string | null;
}

export const DisputesView: React.FC<DisputesViewProps> = ({ api, onAuthError, onForbidden, initialDisputeId }) => {
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<AdminDisputeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [modal, setModal] = useState<UpdateModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const load = useCallback(async (status?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listDisputes({ ...(status ? { status } : {}), limit: 100 });
      setDisputes(result.disputes);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load disputes');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(statusFilter); }, [load, statusFilter]);

  // Client-side search (backend has no ?q= param for disputes)
  const filtered = useMemo(() => {
    if (!search.trim()) return disputes;
    const q = search.toLowerCase();
    return disputes.filter(
      (d) =>
        d.buyerName?.toLowerCase().includes(q) ||
        d.buyerEmail?.toLowerCase().includes(q) ||
        d.orderId?.toLowerCase().includes(q) ||
        d.id?.toLowerCase().includes(q)
    );
  }, [disputes, search]);

  const openDetail = useCallback(async (disputeId: string) => {
    setDetailLoading(true);
    try {
      const result = await api.getDisputeDetail(disputeId);
      setDetail(result);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
    } finally {
      setDetailLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { if (initialDisputeId) void openDetail(initialDisputeId); }, [initialDisputeId, openDetail]);

  const handleUpdate = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      await api.updateDisputeStatus({
        disputeId: modal.dispute.id,
        status: modal.newStatus,
        resolutionNote: modal.note || undefined,
      });
      setModal(null);
      setSuccessMsg(`Dispute status updated to ${modal.newStatus}`);
      setTimeout(() => setSuccessMsg(null), 3000);
      load(statusFilter);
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
        <h1 className="view-title">Disputes</h1>
        <button id="disputes-refresh-btn" type="button" className="btn btn-secondary" onClick={() => load(statusFilter)}>↻ Refresh</button>
      </div>

      <div className="alert alert-info" style={{ fontSize: '0.8rem' }}>
        🔒 Dispute resolution involving financial disbursements or refunds is managed through the
        escrow settlement authority and is deferred to a future release.
        Operational status updates (Open ↔ In Review) are available below.
      </div>

      <div className="filter-bar">
        <select
          id="disputes-status-filter"
          className="filter-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          {STATUS_FILTER_OPTIONS.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
          ))}
        </select>
        <input
          id="disputes-search"
          type="search"
          className="filter-input"
          placeholder="Search by buyer, email, or order ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search disputes"
        />
      </div>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={() => load(statusFilter)}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading disputes…</span></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Dispute ID</th>
                <th>Order</th>
                <th>Buyer</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="empty-cell">No disputes found</td></tr>
              ) : (
                filtered.map((d: AdminDispute) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id.slice(-8)}</td>
                    <td className="mono">{d.orderId.slice(-8)}</td>
                    <td>
                      <div>{d.buyerName}</div>
                      <div className="text-muted text-sm">{d.buyerEmail}</div>
                    </td>
                    <td><StatusBadge status={d.status} /></td>
                    <td className="text-sm">{new Date(d.createdAt).toLocaleDateString()}</td>
                    <td className="action-cell">
                      <button
                        id={`dispute-detail-btn-${d.id.slice(-6)}`}
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => openDetail(d.id)}
                      >
                        Details
                      </button>
                      {(d.status === 'OPEN' || d.status === 'IN_REVIEW') && (
                        <button
                          id={`dispute-update-btn-${d.id.slice(-6)}`}
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setModal({ dispute: d, newStatus: 'IN_REVIEW', note: '', submitting: false, error: null })}
                        >
                          Update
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

      {/* Detail Drawer */}
      {(detail || detailLoading) && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="dispute-detail-title">
          <div className="modal-card modal-card--wide">
            <div className="modal-header">
              <h2 id="dispute-detail-title" className="modal-title">Dispute Detail</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail(null)}>✕ Close</button>
            </div>
            {detailLoading ? (
              <div className="view-loading"><div className="spinner" /></div>
            ) : detail ? (
              <div>
                <div className="detail-row">
                  <span className="detail-label">Dispute ID</span>
                  <span className="mono">{detail.dispute.id}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Order ID</span>
                  <span className="mono">{detail.dispute.orderId}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Status</span>
                  <StatusBadge status={detail.dispute.status} />
                </div>
                <div className="detail-row">
                  <span className="detail-label">Description</span>
                  <div className="typeset typeset-docs" style={{ flex: 1, minWidth: 0 }}>{detail.dispute.description}</div>
                </div>
                {detail.evidence.length > 0 && (
                  <div>
                    <div className="section-title" style={{ marginTop: '1rem' }}>Evidence ({detail.evidence.length})</div>
                    <ul className="evidence-list">
                      {detail.evidence.map((e) => (
                        <li key={e.id}><a href={e.fileUrl} target="_blank" rel="noreferrer">{e.fileType ?? 'File'}</a></li>
                      ))}
                    </ul>
                  </div>
                )}
                {detail.statusLogs.length > 0 && (
                  <div>
                    <div className="section-title" style={{ marginTop: '1rem' }}>Status History</div>
                    <table className="data-table">
                      <thead><tr><th>Status</th><th>Note</th><th>Date</th></tr></thead>
                      <tbody>
                        {detail.statusLogs.map((l) => (
                          <tr key={l.id}>
                            <td><StatusBadge status={l.status} /></td>
                            <td>{l.note ?? '—'}</td>
                            <td className="text-sm">{l.createdAt ? new Date(l.createdAt).toLocaleString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Update Modal */}
      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="dispute-modal-title">
          <div className="modal-card">
            <h2 id="dispute-modal-title" className="modal-title">Update Dispute Status</h2>
            <p className="modal-subtitle">Dispute <span className="mono">{modal.dispute.id.slice(-8)}</span></p>
            <div className="form-field">
              <label htmlFor="dispute-status-select" className="form-label">New Status</label>
              <select
                id="dispute-status-select"
                className="filter-select"
                value={modal.newStatus}
                onChange={(e) => setModal((m) => m ? { ...m, newStatus: e.target.value as 'OPEN' | 'IN_REVIEW' } : m)}
                disabled={modal.submitting}
              >
                {SAFE_DISPUTE_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
                ))}
              </select>
              <p className="form-hint">RESOLVED and CLOSED require Finance/Dispute Authorization (deferred).</p>
            </div>
            <div className="form-field">
              <label htmlFor="dispute-note" className="form-label">Note (optional)</label>
              <textarea
                id="dispute-note"
                className="filter-input"
                rows={3}
                maxLength={1000}
                placeholder="Add a note…"
                value={modal.note}
                onChange={(e) => setModal((m) => m ? { ...m, note: e.target.value } : m)}
                disabled={modal.submitting}
              />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-dispute-update-btn"
                type="button"
                className="btn btn-primary"
                onClick={handleUpdate}
                disabled={modal.submitting}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Updating…' : `Confirm: ${STATUS_LABELS[modal.newStatus]}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
