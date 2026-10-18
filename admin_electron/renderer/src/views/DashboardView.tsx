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

function getBentoStatusClass(status: string): string {
  const s = status.toLowerCase();
  if (s === 'active' || s === 'completed' || s === 'delivered') return 'bento-status-badge--active';
  if (s === 'pending' || s === 'open') return 'bento-status-badge--open';
  if (s === 'disputed' || s === 'refunded' || s === 'cancelled') return 'bento-status-badge--disputed';
  if (s === 'shipped' || s === 'in_transit') return 'bento-status-badge--shipped';
  if (s === 'suspended') return 'bento-status-badge--suspended';
  if (s === 'payment_held') return 'bento-status-badge--payment_held';
  return 'bento-status-badge--neutral';
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`bento-status-badge ${getBentoStatusClass(status)}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

const ORDERS_PER_PAGE = 8;

export const DashboardView: React.FC<DashboardViewProps> = ({
  api,
  onAuthError,
  onForbidden,
  onNavigate,
  onOpenDispute,
  availableModules,
}) => {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatus, setOrderStatus] = useState('ALL');
  const [orderPage, setOrderPage] = useState(0);
  const [reachability, setReachability] = useState<PingBackendResult | null>(null);
  const [reachabilityLoading, setReachabilityLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedDispute, setSelectedDispute] = useState<AdminRecentDispute | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getDashboardOverview();
      setData(result);
      if (result.recentDisputes.length > 0) setSelectedDispute(result.recentDisputes[0]);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) {
          onForbidden(err.message); return;
        }
      }
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { void load(); }, [load]);

  const checkReachability = useCallback(async () => {
    setReachabilityLoading(true);
    try {
      const ping = await api.pingBackend();
      setReachability(ping.ok ? ping : null);
    } catch (err) {
      setReachability(null);
      if (err instanceof AppError && err.code === 'AUTH_ERROR') onAuthError();
      else if (err instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) onForbidden(err.message);
    } finally {
      setReachabilityLoading(false);
    }
  }, [api, onAuthError, onForbidden]);

  useEffect(() => { void checkReachability(); }, [checkReachability]);

  const copyOrderId = async (orderId: string) => {
    try {
      await navigator.clipboard.writeText(orderId);
      setCopiedId(orderId);
      setTimeout(() => setCopiedId(null), 1500);
    } catch { /* clipboard unavailable */ }
  };

  if (loading) {
    return (
      <div className="bento-view">
        <div className="bento-loading">
          <div className="bento-spinner" aria-label="Loading dashboard" />
          <span>Loading dashboard…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bento-view">
        <div className="bento-error">
          <div className="bento-error-icon">⚠</div>
          <p className="bento-error-text">{error}</p>
          <button type="button" className="bento-btn-primary" style={{ width: 'auto', padding: '0.5rem 1.25rem' }} onClick={() => void load()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { metrics, recentOrders, recentDisputes } = data;
  const canOpenDisputes = availableModules.includes('disputes');

  const orderStatuses = [...new Set(recentOrders.map((o) => o.status))].sort();
  const filteredOrders = recentOrders.filter((o) => {
    const matchQuery = `${o.id} ${o.buyerName}`.toLowerCase().includes(orderQuery.trim().toLowerCase());
    return matchQuery && (orderStatus === 'ALL' || o.status === orderStatus);
  });
  const orderPageCount = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const visibleOrders = filteredOrders.slice(orderPage * ORDERS_PER_PAGE, (orderPage + 1) * ORDERS_PER_PAGE);

  const hasDisputes = recentDisputes.length > 0;
  const activeDispute = selectedDispute ?? (hasDisputes ? recentDisputes[0] : null);

  return (
    <div className="bento-view">
      {/* ── Topbar ── */}
      <header className="bento-topbar">
        <div className="bento-topbar-left">
          <span className="bento-topbar-breadcrumb-icon" style={{ fontSize: '1.25rem', color: 'var(--bento-primary-container)', display: 'flex', alignItems: 'center' }}>
            <i className="ti ti-layout-dashboard" />
          </span>
          <div className="bento-topbar-breadcrumb">
            <span className="bento-topbar-breadcrumb-system">TrustNest Admin</span>
            <span className="bento-topbar-breadcrumb-sep">/</span>
            <span className="bento-topbar-breadcrumb-page">Platform Overview</span>
          </div>
        </div>
        <div className="bento-topbar-right">
          <button
            id="dashboard-refresh-btn"
            type="button"
            className="bento-refresh-btn"
            onClick={() => void load()}
          >
            <span className="bento-refresh-btn-icon"><i className="ti ti-refresh" /></span>
            Refresh
          </button>
          <div className="bento-topbar-divider" />
          <div className="bento-role-badge">
            <span className="bento-role-dot" />
            PLATFORM_ADMINISTRATOR
          </div>
        </div>
      </header>

      {/* ── Canvas ── */}
      <div className="bento-canvas">

        {/* ── Page Header ── */}
        <section className="bento-page-header">
          <div>
            <h1 className="bento-page-title">Platform Overview</h1>
            <p className="bento-page-desc">
              Operational records available within your assigned Admin scope.
            </p>
          </div>
          <div className="bento-page-header-meta">
            <span className="bento-integrity-badge">
              <span className="bento-integrity-dot" />
              Escrow Integrity — API
            </span>
            <span className="bento-sync-badge">
              SYNC_ID: UNAVAILABLE
            </span>
          </div>
        </section>

        {/* ── KPI Row ── */}
        <section className="bento-kpi-grid" aria-label="Platform metrics">
          {/* Total Orders */}
          <div className="bento-kpi-card">
            <div className="bento-kpi-top">
              <span className="bento-kpi-label">Total Orders</span>
              <span className="bento-kpi-icon"><i className="ti ti-shopping-cart" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className="bento-kpi-value">{metrics.totalOrders.toLocaleString()}</span>
              <span className="bento-kpi-tag bento-kpi-tag--growth">↑ Mkt</span>
            </div>
            <p className="bento-kpi-sub">Marketplace records</p>
          </div>

          {/* Active Orders */}
          <div className="bento-kpi-card">
            <div className="bento-kpi-top">
              <span className="bento-kpi-label">Active Orders</span>
              <span className="bento-kpi-icon bento-kpi-icon--secondary"><i className="ti ti-clock" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className="bento-kpi-value">{metrics.activeOrders.toLocaleString()}</span>
              <span className="bento-kpi-tag bento-kpi-tag--inflight">
                <span className="bento-pulse-dot" /> In-flight
              </span>
            </div>
            <p className="bento-kpi-sub">Current order state</p>
          </div>

          {/* Open Disputes */}
          <div className={`bento-kpi-card${metrics.openDisputes > 0 ? ' bento-kpi-card--alert' : ''}`}>
            <div className="bento-kpi-top">
              <span className={`bento-kpi-label${metrics.openDisputes > 0 ? ' bento-kpi-label--alert' : ''}`}>Open Disputes</span>
              <span className={`bento-kpi-icon${metrics.openDisputes > 0 ? ' bento-kpi-icon--alert' : ' bento-kpi-icon--secondary'}`}><i className="ti ti-gavel" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className={`bento-kpi-value${metrics.openDisputes > 0 ? ' bento-kpi-value--alert' : ''}`}>
                {metrics.openDisputes.toLocaleString()}
              </span>
              {metrics.openDisputes > 0 && (
                <span className="bento-kpi-tag bento-kpi-tag--alert">Escalated</span>
              )}
            </div>
            <p className="bento-kpi-sub">Current dispute state</p>
          </div>

          {/* Buyers */}
          <div className="bento-kpi-card">
            <div className="bento-kpi-top">
              <span className="bento-kpi-label">Buyers</span>
              <span className="bento-kpi-icon bento-kpi-icon--secondary"><i className="ti ti-users" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className="bento-kpi-value">{metrics.buyers.toLocaleString()}</span>
              <span className="bento-kpi-tag bento-kpi-tag--success">↑ Reg.</span>
            </div>
            <p className="bento-kpi-sub">Registered accounts</p>
          </div>

          {/* Business Sellers */}
          <div className="bento-kpi-card">
            <div className="bento-kpi-top">
              <span className="bento-kpi-label">Business Sellers</span>
              <span className="bento-kpi-icon bento-kpi-icon--secondary"><i className="ti ti-building-store" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className="bento-kpi-value">{metrics.businessSellers.toLocaleString()}</span>
              <span className="bento-kpi-tag bento-kpi-tag--muted">Verified</span>
            </div>
            <p className="bento-kpi-sub">Registered accounts</p>
          </div>

          {/* Administrators */}
          <div className="bento-kpi-card">
            <div className="bento-kpi-top">
              <span className="bento-kpi-label">Administrators</span>
              <span className="bento-kpi-icon bento-kpi-icon--secondary"><i className="ti ti-shield-check" /></span>
            </div>
            <div className="bento-kpi-bottom">
              <span className="bento-kpi-value">{metrics.admins.toLocaleString()}</span>
              <span className="bento-kpi-tag bento-kpi-tag--muted">Directory</span>
            </div>
            <p className="bento-kpi-sub">Admin directory</p>
          </div>
        </section>

        {/* ── Main Grid: Orders Table + Disputes Panel ── */}
        <section className="bento-main-grid">

          {/* ── Recent Orders ── */}
          <div className="bento-table-section">
            <div className="bento-table-header">
              <div>
                <div className="bento-table-title-row">
                  <h2 className="bento-table-title">Recent Orders</h2>
                  <span className="bento-table-count-badge">{recentOrders.length}</span>
                </div>
                <p className="bento-table-desc">Orders included in the current overview response.</p>
              </div>
              <div className="bento-table-controls">
                <div className="bento-search-wrap">
                  <span className="bento-search-icon"><i className="ti ti-search" /></span>
                  <input
                    id="dashboard-order-search"
                    className="bento-search-input"
                    type="search"
                    placeholder="Order ID or buyer…"
                    value={orderQuery}
                    onChange={(e) => { setOrderQuery(e.target.value); setOrderPage(0); }}
                    aria-label="Filter orders by ID or buyer"
                  />
                </div>
                <label className="sr-only" htmlFor="dashboard-order-status">Filter by status</label>
                <select
                  id="dashboard-order-status"
                  className="bento-filter-btn"
                  value={orderStatus}
                  onChange={(e) => { setOrderStatus(e.target.value); setOrderPage(0); }}
                  style={{ fontFamily: 'var(--bento-font-body)', cursor: 'pointer' }}
                >
                  <option value="ALL">All statuses</option>
                  {orderStatuses.map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
            </div>

            {recentOrders.length === 0 ? (
              <div className="bento-empty">
                <span className="bento-empty-icon"><i className="ti ti-package" /></span>
                No recent orders
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bento-empty">
                <span className="bento-empty-icon"><i className="ti ti-search-off" /></span>
                No orders match these filters.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="bento-data-table">
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Buyer</th>
                      <th>Status</th>
                      <th>Items / Shops</th>
                      <th className="text-right">Total</th>
                      <th className="text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOrders.map((o: AdminRecentOrder) => (
                      <tr key={o.id}>
                        <td>
                          <div className="bento-order-id-cell">
                            <span className="bento-order-id">…{o.id.slice(-8)}</span>
                            <button
                              type="button"
                              className="bento-copy-btn"
                              onClick={() => void copyOrderId(o.id)}
                              title="Copy Order ID"
                            >
                              {copiedId === o.id
                                ? <i className="ti ti-check" style={{ color: 'var(--bento-tertiary)' }} />
                                : <i className="ti ti-copy" />
                              }
                            </button>
                          </div>
                        </td>
                        <td>{o.buyerName}</td>
                        <td><StatusBadge status={o.status} /></td>
                        <td style={{ color: 'var(--bento-text-body)', fontFamily: 'var(--bento-font-body)', fontSize: '0.75rem' }}>
                          {o.itemCount} items · {o.sellerCount} shops
                        </td>
                        <td className="text-right">
                          <span className="bento-order-total">
                            ₱{Number(o.total).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                          </span>
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            className="bento-row-action-btn"
                            onClick={() => void copyOrderId(o.id)}
                            title="Copy Order ID"
                          >
                            <i className="ti ti-copy" style={{ fontSize: '0.875rem' }} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {recentOrders.length > 0 && (
              <div className="bento-table-footer">
                <p className="bento-table-showing" aria-live="polite">
                  Showing <strong>
                    {filteredOrders.length === 0 ? 0 : orderPage * ORDERS_PER_PAGE + 1}–{Math.min((orderPage + 1) * ORDERS_PER_PAGE, filteredOrders.length)}
                  </strong> of <strong>{filteredOrders.length}</strong> orders
                </p>
                <div className="bento-pagination">
                  <button
                    type="button"
                    className="bento-page-btn"
                    disabled={orderPage === 0}
                    onClick={() => setOrderPage((p) => Math.max(0, p - 1))}
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    className="bento-page-btn bento-page-btn--active"
                    aria-current="page"
                  >
                    {orderPage + 1} / {orderPageCount}
                  </button>
                  <button
                    type="button"
                    className="bento-page-btn"
                    disabled={orderPage + 1 >= orderPageCount}
                    onClick={() => setOrderPage((p) => Math.min(orderPageCount - 1, p + 1))}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ── Disputes Side Panel ── */}
          <div className="bento-side-col">
            <div className="bento-dispute-card">
              <div className="bento-dispute-header">
                <div className="bento-dispute-header-left">
                  {metrics.openDisputes > 0 && <div className="bento-ping-dot" aria-hidden="true" />}
                  <h2 className="bento-dispute-title">Recent Disputes</h2>
                </div>
                {metrics.openDisputes > 0 && (
                  <span className="bento-escalated-badge">
                    {metrics.openDisputes} open
                  </span>
                )}
              </div>

              {!hasDisputes ? (
                <div className="bento-empty" style={{ padding: '2rem 1rem' }}>
                  <span className="bento-empty-icon"><i className="ti ti-circle-check" /></span>
                  No recent disputes
                </div>
              ) : (
                <>
                  {/* Dispute selector — list of recent disputes */}
                  {recentDisputes.length > 1 && (
                    <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      {recentDisputes.slice(0, 5).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedDispute(d)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '0.5rem',
                            background: activeDispute?.id === d.id ? 'var(--bento-surface-low)' : 'transparent',
                            border: activeDispute?.id === d.id ? '1px solid var(--bento-border-muted)' : '1px solid transparent',
                            cursor: 'pointer',
                            width: '100%',
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.6875rem', color: 'var(--bento-text-body)' }}>
                            …{d.id.slice(-8)}
                          </span>
                          <StatusBadge status={d.status} />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Active dispute detail */}
                  {activeDispute && (
                    <div className="bento-dispute-detail">
                      <div className="bento-dispute-id-row">
                        <div className="bento-dispute-id-block">
                          <span className="bento-dispute-id-label">Dispute ID</span>
                          <span className="bento-dispute-id-value">…{activeDispute.id.slice(-12)}</span>
                        </div>
                        <StatusBadge status={activeDispute.status} />
                      </div>

                      <div className="bento-dispute-meta-grid">
                        <div className="bento-dispute-meta-item">
                          <span className="bento-dispute-meta-label">Buyer</span>
                          <span className="bento-dispute-meta-value">{activeDispute.buyerName}</span>
                        </div>
                        <div className="bento-dispute-meta-item">
                          <span className="bento-dispute-meta-label">Order</span>
                          <span className="bento-dispute-meta-value bento-dispute-meta-value--mono">
                            …{activeDispute.orderId.slice(-8)}
                          </span>
                        </div>
                        <div className="bento-dispute-meta-item" style={{ gridColumn: '1 / -1' }}>
                          <span className="bento-dispute-meta-label">Opened</span>
                          <span className="bento-dispute-meta-value">
                            {Number.isNaN(Date.parse(activeDispute.createdAt))
                              ? '—'
                              : new Date(activeDispute.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Dispute actions */}
                  <div className="bento-dispute-actions">
                    {canOpenDisputes && activeDispute ? (
                      <button
                        type="button"
                        className="bento-btn-primary"
                        onClick={() => onOpenDispute(activeDispute.id)}
                      >
                        <i className="ti ti-external-link" />
                        Open Case Docket
                      </button>
                    ) : null}
                    {availableModules.includes('cases') ? (
                      <button
                        type="button"
                        className="bento-btn-secondary"
                        onClick={() => onNavigate('cases')}
                      >
                        View All Case Dockets & RFIs
                      </button>
                    ) : (
                      <p style={{ fontSize: '0.75rem', color: 'var(--bento-text-muted)', textAlign: 'center', margin: 0 }}>
                        Case workspace outside your scope
                      </p>
                    )}
                  </div>

                  {/* Runtime Audit Sequence — abbreviated */}
                  <div className="bento-audit-section">
                    <span className="bento-audit-label">Runtime Audit Sequence</span>
                    <ul className="bento-audit-timeline" aria-label="Audit events">
                      <li className="bento-audit-item">
                        <span className="bento-audit-timestamp">Admin API</span>
                        <p className="bento-audit-text">
                          {reachabilityLoading
                            ? 'Checking API reachability…'
                            : reachability?.ok
                              ? `Reachable · HTTP ${reachability.status} · ${reachability.latencyMs}ms`
                              : 'API reachability unavailable'}
                        </p>
                      </li>
                      <li className="bento-audit-item bento-audit-item--buyer">
                        <span className="bento-audit-timestamp">Dispute State</span>
                        <p className="bento-audit-text">
                          {metrics.openDisputes > 0
                            ? `${metrics.openDisputes} disputes require attention`
                            : 'No disputes escalated'}
                        </p>
                      </li>
                      <li className="bento-audit-item bento-audit-item--queued">
                        <span className="bento-audit-timestamp">Escrow / Gate</span>
                        <p className="bento-audit-text">Not exposed by overview API</p>
                      </li>
                    </ul>
                  </div>
                </>
              )}
            </div>

            {/* Runtime Status Card */}
            <div className="bento-runtime-card">
              <div className="bento-runtime-card-left">
                <div className="bento-runtime-icon"><i className="ti ti-server" /></div>
                <div>
                  <p className="bento-runtime-title">
                    {reachabilityLoading ? 'Checking…' : reachability?.ok ? 'API Online' : 'API Status Unknown'}
                  </p>
                  <p className="bento-runtime-sub">
                    {reachability?.ok
                      ? `${reachability.latencyMs}ms · ${new Date(reachability.timestamp).toLocaleTimeString()}`
                      : 'Escrow, gate & infra not exposed here'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="bento-refresh-btn"
                disabled={reachabilityLoading}
                onClick={() => void checkReachability()}
              >
                {reachabilityLoading ? 'Checking…' : 'Check API'}
              </button>
            </div>

            {/* Authorized Workspaces — shortcuts */}
            {availableModules.some((m) => ['buyer-support', 'cases', 'store-hub-recovery'].includes(m)) && (
              <div className="bento-card" style={{ padding: 'var(--bento-card-pad)' }}>
                <p style={{
                  fontFamily: 'var(--bento-font-body)',
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#565e74',
                  marginBottom: '0.75rem',
                }}>
                  Authorized Workspaces
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                  {(([
                    ['buyer-support', 'Buyer Support', 'ti-message'],
                    ['cases', 'Case Dockets & RFIs', 'ti-files'],
                    ['store-hub-recovery', 'Manager Recovery', 'ti-key'],
                  ] as const).filter(([module]) => availableModules.includes(module)).map(([module, label, icon]) => (
                    <button
                      key={module}
                      type="button"
                      className="bento-btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'flex-start' }}
                      onClick={() => onNavigate(module)}
                    >
                      <i className={`ti ${icon}`} />
                      {label}
                    </button>
                  )))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ── Feed Note ── */}
        <p style={{
          fontFamily: 'var(--bento-font-mono)',
          fontSize: '0.6875rem',
          color: 'var(--bento-text-muted)',
          textAlign: 'center',
          padding: '0.5rem 0',
        }}>
          Recent orders: {recentOrders.length} records · disputes: {recentDisputes.length} records · KPI totals from overview service
        </p>
      </div>
    </div>
  );
};
