import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminBuyerSupportSummary } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

type RecordType = 'ALL' | 'INQUIRY' | 'RETURN' | 'FEEDBACK';

interface BuyerSupportViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
  onNavigate?: (module: 'disputes' | 'cases' | 'users') => void;
  availableModules?: Array<'disputes' | 'cases' | 'users'>;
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

function caseTypeMatches(type: RecordType, recordType: string): boolean {
  if (type === 'ALL') return true;
  if (type === 'INQUIRY') return recordType.toLowerCase().includes('inquiry') || recordType.toLowerCase().includes('complaint');
  if (type === 'RETURN') return recordType.toLowerCase().includes('return');
  return recordType.toLowerCase().includes('feedback');
}

export const BuyerSupportView: React.FC<BuyerSupportViewProps> = ({
  api, onAuthError, onForbidden, onNavigate, availableModules = [],
}) => {
  const [summary, setSummary] = useState<AdminBuyerSupportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [recordType, setRecordType] = useState<RecordType>('ALL');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await api.getBuyerSupportSummary());
      setLastRefreshed(new Date());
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
      const matchesType = caseTypeMatches(recordType, row.caseType);
      const matchesSearch = !term || [row.buyerName, row.caseType, row.issueType, row.orderId, row.description]
        .some((field) => field?.toLocaleLowerCase().includes(term));
      return matchesStatus && matchesType && matchesSearch;
    });
  }, [search, status, recordType, summary]);

  const metrics = summary?.metrics;
  const statCards = metrics ? [
    { label: 'Total buyers', value: 'Unavailable', hint: 'Not returned by the support summary API', tone: 'neutral', icon: 'ti ti-users' },
    { label: 'Active buyers', value: metrics.activeBuyers, hint: 'Current summary value', tone: 'accent', icon: 'ti ti-user-check' },
    { label: 'Pending inquiries', value: metrics.openInquiries, hint: 'Current inquiry count', tone: 'warning', icon: 'ti ti-inbox' },
    { label: 'Resolved', value: metrics.resolved30Days, hint: 'Resolved in the last 30 days', tone: 'success', icon: 'ti ti-circle-check' },
    { label: 'Deletion queue', value: 'Unavailable', hint: 'No deletion-request queue is exposed', tone: 'neutral', icon: 'ti ti-shield-lock' },
  ] : [];

  const canNavigate = (module: 'disputes' | 'cases' | 'users') => availableModules.includes(module);
  const showModule = (module: 'disputes' | 'cases' | 'users') => {
    if (canNavigate(module)) onNavigate?.(module);
  };

  return (
    <div className="view-container admin-workspace buyer-support-workspace">
      <div className="view-header buyer-support-page-heading">
        <div>
          <p className="workspace-eyebrow">TRUST, SAFETY &amp; RESOLUTION</p>
          <h1 className="view-title">Buyer Support Operations</h1>
          <p className="view-subtitle">Review buyer inquiries, returns, feedback, and related support records available to your team.</p>
        </div>
        <div className="buyer-support-header-actions">
          <span className="buyer-support-queue-state"><span aria-hidden="true" />Data from support summary</span>
          <Button id="buyer-support-refresh-btn" variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh records'}
          </Button>
        </div>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error} <Button variant="outline" onClick={() => void load()}>Retry</Button></div>}
      {loading && !summary ? (
        <div className="view-loading" role="status"><div className="spinner" /><span>Loading buyer support records…</span></div>
      ) : summary ? (
        <>
          <section className="buyer-support-stat-grid" aria-label="Buyer support summary">
            {statCards.map((stat) => (
              <article className={`buyer-support-stat buyer-support-stat--${stat.tone}`} key={stat.label}>
                <div className="buyer-support-stat-top"><span>{stat.label}</span><span className="buyer-support-stat-mark" aria-hidden="true"><i className={stat.icon} /></span></div>
                <strong className={typeof stat.value === 'string' ? 'buyer-support-stat-value--unavailable' : undefined}>{typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}</strong>
                <span className="buyer-support-stat-hint">{stat.hint}</span>
              </article>
            ))}
          </section>

          <div className="buyer-support-main-grid">
            <section className="buyer-support-card buyer-support-inquiries" aria-labelledby="buyer-support-inquiries-title">
              <div className="buyer-support-card-heading">
                <div>
                  <p className="workspace-eyebrow">CURRENT REVIEW WINDOW</p>
                  <h2 id="buyer-support-inquiries-title">Recent inquiries</h2>
                </div>
                <span className="workspace-count">{cases.length} shown</span>
              </div>

              <div className="buyer-support-filter-row" role="group" aria-label="Filter records by type">
                {([
                  ['ALL', 'All'], ['INQUIRY', 'Inquiries'], ['RETURN', 'Returns'], ['FEEDBACK', 'Feedback'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    className={`buyer-support-filter${recordType === key ? ' is-active' : ''}`}
                    type="button"
                    aria-pressed={recordType === key}
                    onClick={() => setRecordType(key)}
                  >{label}</button>
                ))}
              </div>

              <div className="buyer-support-tools">
                <label className="sr-only" htmlFor="buyer-support-search">Search loaded support records</label>
                <Input
                  id="buyer-support-search"
                  className="filter-input"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search loaded records by buyer, order, or issue"
                />
                <label className="sr-only" htmlFor="buyer-support-status">Filter by status</label>
                <select id="buyer-support-status" className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
                  {STATUS_OPTIONS.map((option) => <option key={option} value={option}>{option === 'ALL' ? 'All statuses' : option.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <p className="workspace-note">Search and filters apply to this summary response only. Priority and escalation flags are not exposed by its data contract; buyer email addresses are intentionally omitted.</p>

              {cases.length ? (
                <div className="table-wrapper table-scroll buyer-support-table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Buyer</th><th>Record</th><th>Issue</th><th>Status</th><th>Received</th></tr></thead>
                    <tbody>{cases.map((row) => (
                      <tr key={row.caseKey}>
                        <td>{row.buyerName || 'Buyer'}</td>
                        <td><span className="case-type">{row.caseType}</span>{row.orderId && <span className="mono record-id">Order {row.orderId.slice(-8)}</span>}</td>
                        <td><span className="support-description" title={row.description || row.issueType}>{row.description || row.issueType}</span></td>
                        <td><span className={`badge ${statusBadgeClass(row.status)}`}>{row.status.replace(/_/g, ' ')}</span></td>
                        <td>{displayDate(row.createdAt)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : (
                <div className="buyer-support-empty" role="status">
                  <span className="buyer-support-empty-mark" aria-hidden="true">✓</span>
                  <h3>{summary.cases.length ? 'No records match these filters' : 'No recent inquiries to display'}</h3>
                  <p>{summary.cases.length ? 'Try another record type, search term, or status.' : 'There are no support records in the current response.'}</p>
                  <div className="buyer-support-activity-note">
                    <span className="buyer-support-activity-dot" aria-hidden="true" />
                    <span><strong>Queue refresh</strong><small>{lastRefreshed ? `Last refreshed ${lastRefreshed.toLocaleTimeString()}` : 'Refresh to request the latest available records'}</small></span>
                    <span className="buyer-support-readonly">Manual sync unavailable</span>
                  </div>
                </div>
              )}

              <div className="buyer-support-card-footer">
                <span>Last refreshed: <strong>{lastRefreshed ? lastRefreshed.toLocaleString() : 'Not yet refreshed'}</strong></span>
                <Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh queue'}</Button>
              </div>
            </section>

            <aside className="buyer-support-side-column" aria-label="Buyer support guidance">
              <section className="buyer-support-card buyer-support-about">
                <div className="buyer-support-card-heading">
                  <div><p className="workspace-eyebrow">TEAM SCOPE</p><h2>About Buyer Support</h2></div>
                  <span className="workspace-readonly">Read only</span>
                </div>
                <p>This workspace summarizes the buyer support records exposed to Trust, Safety &amp; Resolution. Use the dedicated modules for dispute decisions and governed cross-team case collaboration.</p>
                <div className="buyer-support-module-links">
                  <button type="button" disabled={!canNavigate('disputes')} onClick={() => showModule('disputes')}><span><small>Direct module</small><strong>Disputes</strong></span><span aria-hidden="true">↗</span></button>
                  <button type="button" disabled={!canNavigate('cases')} onClick={() => showModule('cases')}><span><small>Direct module</small><strong>Case Dockets &amp; RFIs</strong></span><span aria-hidden="true">↗</span></button>
                </div>
              </section>

              <section className="buyer-support-card buyer-support-privacy">
                <div className="buyer-support-card-heading">
                  <div><p className="workspace-eyebrow">PRIVACY &amp; REQUESTS</p><h2>Account deletion &amp; data privacy</h2></div>
                  <span className="workspace-readonly">Unavailable</span>
                </div>
                <p>The current Buyer Support API does not expose a deletion-request queue, deletion SLA, or cryptographic-erasure status. No request count or completion claim is shown here.</p>
                <div className="buyer-support-privacy-footnote"><strong>Data shown in this view</strong><span>Email addresses are omitted from the support-record list. Access remains governed by your Admin assignment.</span></div>
              </section>
            </aside>
          </div>

          <section className="buyer-support-bottom-grid" aria-label="Support operations">
            <article className="buyer-support-card buyer-support-signal-card">
              <div className="buyer-support-card-heading"><div><p className="workspace-eyebrow">BUYER ACTIVITY</p><h2>Support volume</h2></div><span className="workspace-readonly">Summary data</span></div>
              <div className="buyer-support-detail-metric"><strong>{(metrics?.activeBuyers ?? 0).toLocaleString()}</strong><span>active buyers</span></div>
              <div className="buyer-support-detail-row"><span>Active buyer orders</span><strong>{(metrics?.activeBuyerOrders ?? 0).toLocaleString()}</strong></div>
              <div className="buyer-support-detail-row"><span>Return &amp; refund cases</span><strong>{(metrics?.returnRefundCases ?? 0).toLocaleString()}</strong></div>
              <div className="buyer-support-detail-row"><span>Open complaints</span><strong>{(metrics?.openComplaints ?? 0).toLocaleString()}</strong></div>
              <div className="buyer-support-detail-row"><span>Open buyer feedback</span><strong>{(metrics?.openBuyerFeedback ?? 0).toLocaleString()}</strong></div>
            </article>
            <article className="buyer-support-card buyer-support-signal-card">
              <div className="buyer-support-card-heading"><div><p className="workspace-eyebrow">RESOLUTION ACTIVITY</p><h2>Recent outcomes</h2></div><span className="workspace-readonly">30-day count</span></div>
              <div className="buyer-support-detail-metric"><strong>{(metrics?.resolved30Days ?? 0).toLocaleString()}</strong><span>records resolved</span></div>
              <p className="buyer-support-detail-copy">The support summary does not include response-time targets, median handling times, or verification rates.</p>
            </article>
            <article className="buyer-support-card buyer-support-quick-actions">
              <div className="buyer-support-card-heading"><div><p className="workspace-eyebrow">AVAILABLE DESTINATIONS</p><h2>Quick access</h2></div></div>
              <button type="button" onClick={() => document.getElementById('buyer-support-search')?.focus()}>Search loaded support records <span aria-hidden="true">⌕</span></button>
              <button type="button" disabled={!canNavigate('users')} onClick={() => showModule('users')}>Buyer &amp; Manager Accounts <span aria-hidden="true">↗</span></button>
              <p className="workspace-note">Manual verification and inquiry-log export are not available through the current support interface.</p>
            </article>
          </section>
        </>
      ) : null}
    </div>
  );
};
