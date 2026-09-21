import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminOverviewData, AdminRecentOrder, AdminRecentDispute } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface DashboardViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

function StatusBadge({ status }: { status: string }) {
  const cls = status === 'OPEN' || status === 'PENDING' ? 'badge-warning'
    : status === 'DELIVERED' || status === 'COMPLETED' ? 'badge-success'
    : status === 'DISPUTED' || status === 'REFUNDED' ? 'badge-danger'
    : 'badge-neutral';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getDashboardOverview();
      setData(result);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      }
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { load(); }, [load]);

  if (loading) return (
    <div className="view-loading">
      <div className="spinner" aria-label="Loading dashboard" />
      <span>Loading dashboard…</span>
    </div>
  );

  if (error) return (
    <div className="view-error">
      <div className="view-error-icon">⚠</div>
      <div>{error}</div>
      <button type="button" className="btn btn-primary" onClick={load}>Retry</button>
    </div>
  );

  if (!data) return null;

  const { metrics, recentOrders, recentDisputes } = data;

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1 className="view-title">Platform Overview</h1>
          <p className="view-subtitle">
            Global · Role-scoped team command centers are planned for a future release.
          </p>
        </div>
        <button id="dashboard-refresh-btn" type="button" className="btn btn-secondary" onClick={load}>
          ↻ Refresh
        </button>
      </div>

      {/* Metric Cards */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-value">{metrics.totalOrders.toLocaleString()}</div>
          <div className="metric-label">Total Orders</div>
        </div>
        <div className="metric-card metric-card--highlight">
          <div className="metric-value">{metrics.activeOrders.toLocaleString()}</div>
          <div className="metric-label">Active Orders</div>
        </div>
        <div className="metric-card metric-card--warn">
          <div className="metric-value">{metrics.openDisputes.toLocaleString()}</div>
          <div className="metric-label">Open Disputes</div>
        </div>
        <div className="metric-card">
          <div className="metric-value">{metrics.buyers.toLocaleString()}</div>
          <div className="metric-label">Buyers</div>
        </div>
        <div className="metric-card">
          <div className="metric-value">{metrics.businessSellers.toLocaleString()}</div>
          <div className="metric-label">Business Sellers</div>
        </div>
        <div className="metric-card">
          <div className="metric-value">{metrics.admins.toLocaleString()}</div>
          <div className="metric-label">Admins</div>
        </div>
        {metrics.pendingAccountDeletions > 0 && (
          <div className="metric-card metric-card--danger">
            <div className="metric-value">{metrics.pendingAccountDeletions.toLocaleString()}</div>
            <div className="metric-label">Pending Deletions</div>
          </div>
        )}
      </div>

      <div className="two-col-grid">
        {/* Recent Orders */}
        <section className="data-section">
          <h2 className="section-title">Recent Orders</h2>
          {recentOrders.length === 0 ? (
            <div className="empty-state">No recent orders</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Buyer</th>
                  <th>Status</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map((o: AdminRecentOrder) => (
                  <tr key={o.id}>
                    <td className="mono">{o.id.slice(-8)}</td>
                    <td>{o.buyerName}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td>₱{Number(o.total).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Recent Disputes */}
        <section className="data-section">
          <h2 className="section-title">Recent Disputes</h2>
          {recentDisputes.length === 0 ? (
            <div className="empty-state">No recent disputes</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dispute ID</th>
                  <th>Buyer</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentDisputes.map((d: AdminRecentDispute) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id.slice(-8)}</td>
                    <td>{d.buyerName}</td>
                    <td><StatusBadge status={d.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
};
