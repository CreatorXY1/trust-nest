import React, { useEffect, useMemo, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminBuyerSupportSummary } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

interface BuyerSupportViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

const STATUS_OPTIONS = ['ALL', 'OPEN', 'PENDING', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

function statusBadgeClass(status: string): string {
  const normalized = status.toUpperCase();
  if (['RESOLVED', 'CLOSED', 'REFUNDED'].includes(normalized)) return 'badge-success';
  if (['OPEN', 'PENDING', 'UNDER_REVIEW'].includes(normalized)) return 'badge-warning';
  return 'badge-neutral';
}

function displayDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

export const BuyerSupportView: React.FC<BuyerSupportViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [summary, setSummary] = useState<AdminBuyerSupportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await api.getBuyerSupportSummary());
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

  useEffect(() => { void load(); }, [load]);

  const cases = useMemo(() => {
    const rows = summary?.cases ?? [];
    const term = search.trim().toLocaleLowerCase();
    return rows.filter((row) => {
      const matchesStatus = status === 'ALL' || row.status.toUpperCase() === status;
      const matchesSearch = !term || [row.buyerName, row.caseType, row.issueType, row.orderId, row.description]
        .some((field) => field?.toLocaleLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    });
  }, [search, status, summary]);

  const metrics = summary?.metrics;
  const statCards = metrics ? [
    { label: 'Open inquiries', value: metrics.openInquiries, tone: 'neutral' },
    { label: 'Return & refund cases', value: metrics.returnRefundCases, tone: 'warning' },
    { label: 'Open complaints', value: metrics.openComplaints, tone: 'warning' },
    { label: 'Active buyer orders', value: metrics.activeBuyerOrders, tone: 'neutral' },
    { label: 'Resolved · 30 days', value: metrics.resolved30Days, tone: 'success' },
  ] : [];

  return (
    <div className="view-container admin-workspace">
      <div className="view-header">
        <div>
          <p className="workspace-eyebrow">TRUST, SAFETY &amp; RESOLUTION</p>
          <h1 className="view-title">Buyer Support</h1>
          <p className="view-subtitle">Review the current support records available to your assigned team.</p>
        </div>
        <Button id="buyer-support-refresh-btn" variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh records'}
        </Button>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error} <Button variant="outline" onClick={() => void load()}>Retry</Button></div>}
      {loading ? (
        <div className="view-loading" role="status"><div className="spinner" /><span>Loading buyer support records…</span></div>
      ) : summary ? (
        <>
          <section className="workspace-stat-grid" aria-label="Buyer support summary">
            {statCards.map((stat) => (
              <article className={`workspace-stat workspace-stat--${stat.tone}`} key={stat.label}>
                <span className="workspace-stat-label">{stat.label}</span>
                <strong className="workspace-stat-value">{stat.value.toLocaleString()}</strong>
              </article>
            ))}
            <article className="workspace-stat workspace-stat--subtle">
              <span className="workspace-stat-label">Open feedback</span>
              <strong className="workspace-stat-value">{(metrics?.openBuyerFeedback ?? 0).toLocaleString()}</strong>
            </article>
          </section>

          <section className="data-section workspace-panel">
            <div className="workspace-section-heading">
              <div>
                <p className="workspace-eyebrow">CURRENT REVIEW WINDOW</p>
                <h2 className="section-title">Recent support records</h2>
              </div>
              <span className="workspace-count">{cases.length} shown</span>
            </div>
            <div className="filter-bar workspace-filters">
              <label className="workspace-search-label" htmlFor="buyer-support-search">Search loaded records</label>
              <Input
                id="buyer-support-search"
                className="filter-input"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buyer, order, issue…"
              />
              <label className="sr-only" htmlFor="buyer-support-status">Filter by status</label>
              <select id="buyer-support-status" className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
                {STATUS_OPTIONS.map((option) => <option key={option} value={option}>{option === 'ALL' ? 'All statuses' : option.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <p className="workspace-note">Search and filters apply to records returned by the current summary request. Buyer email addresses are not shown in this list.</p>
            {cases.length ? (
              <div className="table-wrapper table-scroll">
                <table className="data-table">
                  <thead><tr><th>Buyer</th><th>Record</th><th>Issue</th><th>Status</th><th>Received</th></tr></thead>
                  <tbody>{cases.map((row) => (
                    <tr key={row.caseKey}>
                      <td>{row.buyerName || 'Buyer'}</td>
                      <td><span className="case-type">{row.caseType}</span>{row.orderId && <span className="mono record-id">Order {row.orderId.slice(-8)}</span>}</td>
                      <td><span className="support-description">{row.description || row.issueType}</span></td>
                      <td><span className={`badge ${statusBadgeClass(row.status)}`}>{row.status.replace(/_/g, ' ')}</span></td>
                      <td>{displayDate(row.createdAt)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <div className="workspace-empty" role="status">
                <strong>{summary.cases.length ? 'No records match these filters' : 'No recent support records'}</strong>
                <span>{summary.cases.length ? 'Try a different search or status.' : 'New inquiries, return requests, and feedback will appear here when available.'}</span>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
