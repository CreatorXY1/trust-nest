import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminBuyerSupportSummary } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface BuyerSupportViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

export const BuyerSupportView: React.FC<BuyerSupportViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [summary, setSummary] = useState<AdminBuyerSupportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getBuyerSupportSummary();
      setSummary(data);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load buyer support data');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(); }, [load]);

  const fmt = (n?: number | null) => (typeof n === 'number' ? n.toLocaleString() : '0');

  const statusBadgeClass = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'resolved': return 'badge-success';
      case 'open': return 'badge-warning';
      case 'pending': return 'badge-neutral';
      default: return 'badge-neutral';
    }
  };

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Buyer Support</h1>
        <button id="buyer-support-refresh-btn" type="button" className="btn btn-secondary" onClick={load}>↻ Refresh</button>
      </div>

      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={load}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading buyer support data…</span></div>
      ) : summary ? (
        <>
          <div className="metrics-grid" style={{ marginBottom: '1.5rem' }}>
            <div className="metric-card">
              <div className="metric-value">{fmt(summary.totalBuyers)}</div>
              <div className="metric-label">Total Buyers</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-success)' }}>{fmt(summary.activeBuyers)}</div>
              <div className="metric-label">Active Buyers</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-warning)' }}>{fmt(summary.pendingInquiries)}</div>
              <div className="metric-label">Pending Inquiries</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{fmt(summary.resolvedInquiries)}</div>
              <div className="metric-label">Resolved</div>
            </div>
            <div className="metric-card">
              <div className="metric-value" style={{ color: 'var(--color-danger)' }}>{fmt(summary.accountDeletionQueue)}</div>
              <div className="metric-label">Deletion Queue</div>
            </div>
          </div>

          <div className="view-section">
            <h2 className="view-section-title">Recent Inquiries</h2>
            {summary.recentInquiries && summary.recentInquiries.length > 0 ? (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Buyer</th>
                      <th>Subject</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.recentInquiries.map((inq) => (
                      <tr key={inq.id}>
                        <td>{inq.buyerName}</td>
                        <td>{inq.subject}</td>
                        <td><span className={`badge ${statusBadgeClass(inq.status)}`}>{inq.status}</span></td>
                        <td className="text-sm">{new Date(inq.createdAt).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.875rem' }}>No recent inquiries to display.</p>
            )}
          </div>

          <div className="view-section" style={{ marginTop: '1.5rem' }}>
            <h2 className="view-section-title">About Buyer Support</h2>
            <p className="text-muted" style={{ fontSize: '0.875rem' }}>
              This module provides Trust, Safety &amp; Resolution team members with an overview of buyer activity,
              pending support inquiries, and the account deletion queue.
              For dispute resolution and evidence review, use the <strong>Disputes</strong> module.
              For supported cross-team case investigations, use the <strong>Case Dockets &amp; RFIs</strong> module.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
};
