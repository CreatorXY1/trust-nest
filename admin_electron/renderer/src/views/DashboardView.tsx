import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminOverviewData, AdminRecentOrder, AdminRecentDispute, PingBackendResult } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface DashboardViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
  onNavigate: (moduleId: string) => void;
  onOpenDispute: (disputeId: string) => void;
  availableModules: string[];
}

function StatusBadge({ status }: { status: string }) {
  const cls = status === 'OPEN' || status === 'PENDING' ? 'badge-warning'
    : status === 'DELIVERED' || status === 'COMPLETED' ? 'badge-success'
    : status === 'DISPUTED' || status === 'REFUNDED' ? 'badge-danger'
    : 'badge-neutral';
  return <span className={`badge ${cls}`}>{status}</span>;
}

const ORDERS_PER_PAGE = 5;

export const DashboardView: React.FC<DashboardViewProps> = ({ api, onAuthError, onForbidden, onNavigate, onOpenDispute, availableModules }) => {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatus, setOrderStatus] = useState('ALL');
  const [orderPage, setOrderPage] = useState(0);
  const [reachability, setReachability] = useState<PingBackendResult | null>(null);
  const [reachabilityLoading, setReachabilityLoading] = useState(true);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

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

  const checkReachability = useCallback(async () => {
    setReachabilityLoading(true);
    try { const ping = await api.pingBackend(); setReachability(ping.ok ? ping : null); }
    catch (err) {
      setReachability(null);
      if (err instanceof AppError && err.code === 'AUTH_ERROR') onAuthError();
      else if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) onForbidden(err.message);
    } finally { setReachabilityLoading(false); }
  }, [api, onAuthError, onForbidden]);
  useEffect(() => { void checkReachability(); }, [checkReachability]);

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
  const canOpenDisputes = availableModules.includes('disputes');
  const orderStatuses = [...new Set(recentOrders.map((order) => order.status))].sort();
  const filteredOrders = recentOrders.filter((order) => {
    const matchesQuery = `${order.id} ${order.buyerName}`.toLowerCase().includes(orderQuery.trim().toLowerCase());
    return matchesQuery && (orderStatus === 'ALL' || order.status === orderStatus);
  });
  const orderPageCount = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const visibleOrders = filteredOrders.slice(orderPage * ORDERS_PER_PAGE, (orderPage + 1) * ORDERS_PER_PAGE);
  const activeRecentDisputes = recentDisputes.filter((dispute) => dispute.status === 'OPEN' || dispute.status === 'IN_REVIEW');
  const operationalRecords = [
    ...recentOrders.map((order) => ({ id: `order-${order.id}`, kind: 'Order' as const, detail: `${order.status.replace(/_/g, ' ')}·${order.buyerName}`, createdAt: order.createdAt })),
    ...recentDisputes.map((dispute) => ({ id: `dispute-${dispute.id}`, kind: 'Dispute' as const, detail: `${dispute.status.replace(/_/g, ' ')}·order ${dispute.orderId.slice(-8)}`, createdAt: dispute.createdAt })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8);
  const copyOrderId = async (orderId: string) => {
    try { await navigator.clipboard.writeText(orderId); setCopyMessage(`Copied order ID ${orderId}`); }
    catch { setCopyMessage('Clipboard access is unavailable. Select the order ID to copy it manually.'); }
  };

  return (
    <div className="view-container admin-workspace dashboard-workspace">
      <div className="view-header">
        <div>
          <p className="workspace-eyebrow">TRUSTNEST ADMIN</p>
          <h1 className="view-title">Platform Overview</h1>
          <p className="view-subtitle">A current snapshot of the marketplace data available to your account.</p>
        </div>
        <button id="dashboard-refresh-btn" type="button" className="btn btn-secondary" onClick={load}>
          ↻ Refresh
        </button>
      </div>

      {/* Metric Cards */}
      <div className="workspace-stat-grid dashboard-stat-grid">
        <div className="workspace-stat"><div className="workspace-stat-label">Total orders</div><div className="workspace-stat-value">{metrics.totalOrders.toLocaleString()}</div></div>
        <div className="workspace-stat workspace-stat--accent"><div className="workspace-stat-label">Active orders</div><div className="workspace-stat-value">{metrics.activeOrders.toLocaleString()}</div></div>
        <div className="workspace-stat workspace-stat--warning"><div className="workspace-stat-label">Open disputes</div><div className="workspace-stat-value">{metrics.openDisputes.toLocaleString()}</div></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Buyers</div><div className="workspace-stat-value">{metrics.buyers.toLocaleString()}</div></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Business sellers</div><div className="workspace-stat-value">{metrics.businessSellers.toLocaleString()}</div></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Administrators</div><div className="workspace-stat-value">{metrics.admins.toLocaleString()}</div></div>
        {metrics.pendingAccountDeletions > 0 && (
          <div className="workspace-stat workspace-stat--critical">
            <div className="workspace-stat-label">Pending account deletions</div>
            <div className="workspace-stat-value">{metrics.pendingAccountDeletions.toLocaleString()}</div>
          </div>
        )}
      </div>

      <div className="dashboard-operations-grid">
        <section className="data-section workspace-panel dashboard-runtime-panel" aria-labelledby="dashboard-runtime-title">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">LIVE CONNECTIVITY CHECK</p><h2 id="dashboard-runtime-title" className="section-title">Operational status</h2><p className="workspace-panel-caption">API reachability only; this does not establish service health or delivery-runtime readiness.</p></div><button type="button" className="btn btn-secondary dashboard-compact-action" disabled={reachabilityLoading} onClick={() => void checkReachability()}>{reachabilityLoading ? 'Checking…' : 'Check API'}</button></div>
          <div className="dashboard-runtime-state" role="status"><span className={`dashboard-state-dot${reachability?.ok ? ' is-ok' : ''}`} />{reachabilityLoading ? 'Checking API reachability' : reachability?.ok ? 'Admin API reachable' : 'API reachability unavailable'}</div>
          {reachability?.ok && <p className="workspace-panel-caption">HTTP {reachability.status}·{reachability.latencyMs.toLocaleString()} ms·checked {new Date(reachability.timestamp).toLocaleTimeString()}</p>}
          <p className="workspace-note">Delivery gate state and infrastructure health are not exposed by this overview.</p>
        </section>
        <section className="data-section workspace-panel dashboard-escalations-panel" aria-labelledby="dashboard-escalations-title">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">RECENT OVERVIEW RECORDS</p><h2 id="dashboard-escalations-title" className="section-title">Active dispute escalations</h2><p className="workspace-panel-caption">Open and in-review disputes in the recent response only.</p></div><span className="section-count">{activeRecentDisputes.length}</span></div>
          {activeRecentDisputes.length === 0 ? <div className="empty-state">No active disputes in the recent records returned.</div> : <ul className="dashboard-escalation-list">{activeRecentDisputes.slice(0, 4).map((dispute) => <li key={dispute.id}><span className="dashboard-escalation-marker" /><div className="dashboard-escalation-copy"><strong>{dispute.status.replace(/_/g, ' ')}</strong><span>{dispute.buyerName}·order {dispute.orderId.slice(-8)}</span></div>{canOpenDisputes && <button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenDispute(dispute.id)}>Open</button>}</li>)}</ul>}
        </section>
      </div>
      <section className="data-section workspace-panel dashboard-activity-panel" aria-labelledby="dashboard-activity-title">
        <div className="workspace-section-heading"><div><p className="workspace-eyebrow">CREATION TIMES·CURRENT STATES</p><h2 id="dashboard-activity-title" className="section-title">Recent operational records</h2><p className="workspace-panel-caption">A record-creation feed from this overview response, not an audit or state-transition timeline.</p></div></div>
        {operationalRecords.length === 0 ? <div className="empty-state">No recent activity records are available.</div> : <ol className="dashboard-activity-list">{operationalRecords.map((record) => <li key={record.id}><span className="dashboard-activity-marker" /><div className="dashboard-activity-main"><strong>{record.kind} created</strong><span>{record.detail}</span></div><time dateTime={record.createdAt}>{Number.isNaN(Date.parse(record.createdAt)) ? 'Time unavailable' : new Date(record.createdAt).toLocaleString()}</time></li>)}</ol>}
      </section>
      <div className="two-col-grid dashboard-content-grid">
        {/* Recent Orders */}
        <section className="data-section workspace-panel dashboard-orders-panel">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">MARKETPLACE ACTIVITY</p><h2 className="section-title">Recent Orders</h2><p className="workspace-panel-caption">Orders included in the current overview response.</p></div>
            <div className="dashboard-table-filters">
              <label className="sr-only" htmlFor="dashboard-order-search">Filter orders by ID or buyer</label>
              <input id="dashboard-order-search" className="filter-input" type="search" placeholder="Order ID or buyer" value={orderQuery} onChange={(event) => { setOrderQuery(event.target.value); setOrderPage(0); }} />
              <label className="sr-only" htmlFor="dashboard-order-status">Filter orders by status</label>
              <select id="dashboard-order-status" className="filter-input" value={orderStatus} onChange={(event) => { setOrderStatus(event.target.value); setOrderPage(0); }}>
                <option value="ALL">All statuses</option>
                {orderStatuses.map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
          </div>
          {recentOrders.length === 0 ? (
            <div className="empty-state">No recent orders</div>
          ) : filteredOrders.length === 0 ? (
            <div className="empty-state">No orders match these filters.</div>
          ) : (
            <div className="table-scroll"><table className="data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Buyer</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((o: AdminRecentOrder) => (
                  <tr key={o.id}>
                    <td className="mono">{o.id.slice(-8)}</td>
                    <td>{o.buyerName}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td>₱{Number(o.total).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td>
                    <td><button type="button" className="btn btn-sm btn-secondary" onClick={() => void copyOrderId(o.id)}>Copy ID</button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {copyMessage && <p className="dashboard-table-count" role="status">{copyMessage}</p>}
          {recentOrders.length > 0 && <div className="dashboard-pagination"><p className="dashboard-table-count" aria-live="polite">Showing {filteredOrders.length === 0 ? 0 : orderPage * ORDERS_PER_PAGE + 1}–{Math.min((orderPage + 1) * ORDERS_PER_PAGE, filteredOrders.length)} of {filteredOrders.length} matching orders ({recentOrders.length} returned)</p><div><button type="button" className="btn btn-sm btn-secondary" disabled={orderPage === 0} onClick={() => setOrderPage((page) => Math.max(0, page - 1))}>Previous</button><span aria-live="polite">Page {Math.min(orderPage + 1, orderPageCount)} of {orderPageCount}</span><button type="button" className="btn btn-sm btn-secondary" disabled={orderPage + 1 >= orderPageCount} onClick={() => setOrderPage((page) => Math.min(orderPageCount - 1, page + 1))}>Next</button></div></div>}
        </section>

        {/* Recent Disputes */}
        <section className="data-section workspace-panel dashboard-disputes-panel">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">TRUST &amp; SAFETY</p><h2 className="section-title">Recent Disputes</h2><p className="workspace-panel-caption">Current dispute records available to your account.</p></div><span className="section-count">{recentDisputes.length}</span></div>
          {recentDisputes.length === 0 ? (
            <div className="empty-state">No recent disputes</div>
          ) : (
            <div className="table-scroll"><table className="data-table">
              <thead>
                <tr>
                  <th>Dispute ID</th>
                  <th>Buyer</th>
                  <th>Status</th>
                  <th>Created</th>
                  {canOpenDisputes && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {recentDisputes.map((d: AdminRecentDispute) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id.slice(-8)}</td>
                    <td>{d.buyerName}</td>
                    <td><StatusBadge status={d.status} /></td>
                    <td>{Number.isNaN(Date.parse(d.createdAt)) ? '—' : new Date(d.createdAt).toLocaleDateString()}</td>
                    {canOpenDisputes && <td><button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenDispute(d.id)}>Details</button></td>}
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      </div>
      {availableModules.some((module) => ['buyer-support', 'cases', 'store-hub-recovery'].includes(module)) && (
        <section className="data-section workspace-panel workspace-shortcuts">
          <div><p className="workspace-eyebrow">AUTHORIZED WORKSPACES</p><h2 className="section-title">Continue to a team workflow</h2></div>
          <div className="workspace-shortcut-list">
            {([
              ['buyer-support', 'Buyer Support', 'Review recent support records'],
              ['cases', 'Case Dockets & RFIs', 'Open governed cross-team collaboration'],
              ['store-hub-recovery', 'Manager Recovery', 'Review authorized recovery cases'],
            ] as const).filter(([module]) => availableModules.includes(module)).map(([module, label, description]) => (
              <button className="workspace-shortcut" type="button" key={module} onClick={() => onNavigate(module)}>
                <span><strong>{label}</strong><small>{description}</small></span><span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
