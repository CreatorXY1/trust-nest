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

const ORDERS_PER_PAGE = 8;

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
  const copyOrderId = async (orderId: string) => {
    try { await navigator.clipboard.writeText(orderId); setCopyMessage(`Copied order ID ${orderId}`); }
    catch { setCopyMessage('Clipboard access is unavailable. Select the order ID to copy it manually.'); }
  };

  return (
    <div className="view-container admin-workspace dashboard-workspace">
      <div className="view-header dashboard-header">
        <div>
          <p className="workspace-eyebrow">PLATFORM GOVERNANCE / OVERVIEW</p>
          <h1 className="view-title">Platform Overview</h1>
          <p className="view-subtitle">Operational records available within your assigned Admin scope.</p>
        </div>
        <div className="dashboard-header-actions">
          <div className="dashboard-header-signals" aria-label="Platform governance data availability">
            <span><small>ESCROW INTEGRITY</small><strong>Not exposed by API</strong></span>
            <span><small>SYNC_ID</small><strong>Unavailable</strong></span>
          </div>
          <button id="dashboard-refresh-btn" type="button" className="btn btn-secondary" onClick={load}>↻ Refresh</button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="workspace-stat-grid dashboard-stat-grid">
        <div className="workspace-stat dashboard-stat--orders"><div className="workspace-stat-label">Total orders</div><div className="workspace-stat-value">{metrics.totalOrders.toLocaleString()}</div><small>Marketplace records</small></div>
        <div className="workspace-stat workspace-stat--accent"><div className="workspace-stat-label">Active orders</div><div className="workspace-stat-value">{metrics.activeOrders.toLocaleString()}</div><small>Current order state</small></div>
        <div className="workspace-stat workspace-stat--warning"><div className="workspace-stat-label">Open disputes</div><div className="workspace-stat-value">{metrics.openDisputes.toLocaleString()}</div><small>Current dispute state</small></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Buyers</div><div className="workspace-stat-value">{metrics.buyers.toLocaleString()}</div><small>Registered accounts</small></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Business sellers</div><div className="workspace-stat-value">{metrics.businessSellers.toLocaleString()}</div><small>Registered accounts</small></div>
        <div className="workspace-stat"><div className="workspace-stat-label">Administrators</div><div className="workspace-stat-value">{metrics.admins.toLocaleString()}</div><small>Admin directory</small></div>
      </div>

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
                  <th>Items / shops</th>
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
                    <td>{o.itemCount} items · {o.sellerCount} shops</td>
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
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">TRUST &amp; SAFETY</p><h2 className="section-title">Recent Disputes</h2><p className="workspace-panel-caption">Current dispute records returned by the overview service.</p></div><span className="section-count">{recentDisputes.length}</span></div>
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
                    <td className="mono">{d.id.slice(-8)}<small className="dashboard-record-subline">Order {d.orderId.slice(-8)}</small></td>
                    <td>{d.buyerName}</td>
                    <td><StatusBadge status={d.status} /></td>
                    <td>{Number.isNaN(Date.parse(d.createdAt)) ? '—' : new Date(d.createdAt).toLocaleDateString()}</td>
                    {canOpenDisputes && <td><button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenDispute(d.id)}>Open docket</button></td>}
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <div className="dashboard-dispute-tools">
            <div><strong>Case tools</strong><span>RFI creation and escrow holds require a case-specific authorized workflow.</span></div>
            {availableModules.includes('cases') ? <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigate('cases')}>Open Case Dockets &amp; RFIs</button> : <span className="dashboard-unavailable-action">Case workspace outside your scope</span>}
            <span className="dashboard-unavailable-action">Escrow hold action unavailable in overview</span>
          </div>
          <div className="dashboard-dispute-audit-note"><span aria-hidden="true">◷</span><div><strong>Audit sequence unavailable</strong><small>The dashboard overview service returns current dispute state and creation time only. It does not provide audit events or evidence history.</small></div></div>
        </section>
      </div>
      <section className="dashboard-lower-grid" aria-label="Governance status and authorized navigation">
        <section className="data-section workspace-panel dashboard-runtime-panel" aria-labelledby="dashboard-runtime-title">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">RUNTIME AUDIT SEQUENCE</p><h2 id="dashboard-runtime-title" className="section-title">Operational status</h2><p className="workspace-panel-caption">The overview API does not provide an audit event stream or runtime gate state.</p></div><button type="button" className="btn btn-secondary dashboard-compact-action" disabled={reachabilityLoading} onClick={() => void checkReachability()}>{reachabilityLoading ? 'Checking…' : 'Check API'}</button></div>
          <div className="dashboard-runtime-state" role="status"><span className={`dashboard-state-dot${reachability?.ok ? ' is-ok' : ''}`} />{reachabilityLoading ? 'Checking Admin API reachability' : reachability?.ok ? 'Admin API reachable' : 'Admin API reachability unavailable'}</div>
          {reachability?.ok && <p className="workspace-panel-caption">HTTP {reachability.status} · {reachability.latencyMs.toLocaleString()} ms · checked {new Date(reachability.timestamp).toLocaleTimeString()}</p>}
          <p className="workspace-note">Escrow integrity, sync identifier, delivery gate state, and infrastructure health are not exposed here.</p>
        </section>
        {availableModules.some((module) => ['buyer-support', 'cases', 'store-hub-recovery'].includes(module)) && (
          <section className="data-section workspace-panel workspace-shortcuts">
            <div><p className="workspace-eyebrow">AUTHORIZED WORKSPACES</p><h2 className="section-title">Continue to a team workflow</h2></div>
            <div className="workspace-shortcut-list">
              {([
                ['buyer-support', 'Buyer Support', 'Review available support records'],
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
      </section>
      <p className="dashboard-feed-note">Recent order list: {recentOrders.length} records returned · recent disputes: {recentDisputes.length} records returned. KPI totals come from the overview service.</p>
    </div>
  );
};
