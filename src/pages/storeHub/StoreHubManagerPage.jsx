/**
 * StoreHubManagerPage
 * ───────────────────
 * Premium Store Hub Manager Portal with:
 * - Resizable sidebar navigation
 * - 5 modules: Overview, Verification, Workforce, Catalog, Payouts
 * - Dual light/dark theme
 * - Responsive desktop/tablet/mobile layout
 * - All panels connected to existing backend services
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStoreHubTheme } from '../../context/StoreHubThemeContext';
import { authAPI } from '../../services/api';
import { PRODUCT_CATEGORY_OPTIONS, normalizeProductCategory } from '../../constants/productCategories';
import NotificationBell from '../../components/notifications/NotificationBell';
import { downloadCatalogCsv, downloadOverviewPdf } from './managerExports';

const managerReadCache = new Map();
const MANAGER_READ_CACHE_TTL_MS = 8_000;

function readManagerData(businessId, resource, load, forceRefresh = false) {
  const key = `${businessId ?? 'unknown'}:${resource}`;
  const cached = managerReadCache.get(key);
  if (!forceRefresh && cached && (!cached.settled || cached.expiresAt > Date.now())) return cached.promise;

  const entry = { promise: null, settled: false, expiresAt: 0 };
  entry.promise = Promise.resolve().then(load).then((value) => {
    entry.settled = true;
    entry.expiresAt = Date.now() + MANAGER_READ_CACHE_TTL_MS;
    return value;
  }).catch((error) => {
    if (managerReadCache.get(key) === entry) managerReadCache.delete(key);
    throw error;
  });
  managerReadCache.set(key, entry);
  return entry.promise;
}

function clearManagerReadCache() {
  managerReadCache.clear();
}

// ── Icon helper (Material Symbols via Google Fonts CDN) ─────────────────────
function Icon({ name, size = 20, filled = false, className = '' }) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={{
        fontSize: `${size}px`,
        fontVariationSettings: filled ? "'FILL' 1" : "'FILL' 0",
        lineHeight: 1,
        display: 'inline-flex',
        alignItems: 'center',
      }}
    >
      {name}
    </span>
  );
}

// ── Status badge helper ──────────────────────────────────────────────────────
function StatusBadge({ status, children }) {
  const map = {
    VERIFIED: 'hub-badge-success',
    ACTIVE: 'hub-badge-success',
    OPERATIONAL: 'hub-badge-success',
    APPROVED: 'hub-badge-success',
    SETTLED: 'hub-badge-success',
    PENDING: 'hub-badge-warning',
    PENDING_REVIEW: 'hub-badge-warning',
    IN_TRANSIT: 'hub-badge-info',
    SUSPENDED: 'hub-badge-danger',
    INACTIVE: 'hub-badge-neutral',
    REJECTED: 'hub-badge-danger',
    DECLINED: 'hub-badge-danger',
    NEEDS_RESUBMISSION: 'hub-badge-warning',
  };
  const cls = map[status] ?? 'hub-badge-neutral';
  return (
    <span className={`hub-badge ${cls}`}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'currentColor', flexShrink: 0 }} />
      {children ?? status?.replace(/_/g, ' ')}
    </span>
  );
}

// ── Alert helper ─────────────────────────────────────────────────────────────
function Alert({ type = 'error', children }) {
  if (!children) return null;
  const cls = { error: 'hub-alert-error', success: 'hub-alert-success', warning: 'hub-alert-warning', info: 'hub-alert-info' }[type];
  return <div className={`hub-alert ${cls}`} role={type === 'error' ? 'alert' : 'status'}>{children}</div>;
}

// ── Form field wrapper ───────────────────────────────────────────────────────
function Field({ label, hint, required, className = '', children }) {
  return (
    <label className={`hub-field${className ? ` ${className}` : ''}`}>
      <span className="hub-label" style={{ display: 'flex', gap: 4 }}>
        {label}
        {required && <span style={{ color: '#EF4444' }}>*</span>}
      </span>
      {children}
      {hint && <span className="hub-body-sm">{hint}</span>}
    </label>
  );
}

function SummaryField({ label, value, mono = false }) {
  return (
    <div className="hub-summary-field">
      <p className="hub-label-sm">{label}</p>
      <p className={`hub-summary-value${mono ? ' hub-mono' : ' hub-label'}`} title={String(value ?? '')}>{value}</p>
    </div>
  );
}

// ── KPI card ─────────────────────────────────────────────────────────────────
function KpiCard({ eyebrow, metric, metricSuffix, badge, subgrid, footerLeft, footerRight, onClick }) {
  return (
    <div className="hub-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span className="hub-eyebrow">{eyebrow}</span>
            {badge}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="hub-metric">{metric}</span>
            {metricSuffix && <span className="hub-body">{metricSuffix}</span>}
          </div>
        </div>
        {subgrid}
      </div>
      {(footerLeft || footerRight) && (
        <div style={{
          paddingTop: 12,
          marginTop: 4,
          borderTop: '1px solid var(--hub-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span className="hub-body-sm">{footerLeft}</span>
          {footerRight && (
            <button
              type="button"
              onClick={onClick}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--hub-primary)',
                font: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
                padding: 0,
              }}
            >
              {footerRight}
              <Icon name="arrow_forward" size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE A — EXECUTIVE OVERVIEW
// ═══════════════════════════════════════════════════════════════════════════
function OverviewModule({ ctx, onNavigate }) {
  const exportTriggerRef = useRef(null);
  const exportCloseRef = useRef(null);
  const [workforce, setWorkforce] = useState([]);
  const [products, setProducts] = useState([]);
  const [payoutOverview, setPayoutOverview] = useState(null);
  const [verificationStatus, setVerificationStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportType, setExportType] = useState('overview');
  const [exportError, setExportError] = useState('');
  const [exportAvailability, setExportAvailability] = useState({ overview: false, catalog: false });

  useEffect(() => {
    if (!exportOpen) return undefined;
    const previousFocus = document.activeElement;
    exportCloseRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setExportOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [exportOpen]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [wf, prod, payout, reg] = await Promise.allSettled([
          readManagerData(ctx?.businessId, 'workforce', () => authAPI.storeHubWorkforce()),
          readManagerData(ctx?.businessId, 'catalog', () => authAPI.storeHubCatalog(true)),
          readManagerData(ctx?.businessId, 'payout-overview', () => authAPI.storeHubPayoutOverview()),
          readManagerData(ctx?.businessId, 'registration', () => authAPI.storeHubManagerRegistration(ctx?.businessId)),
        ]);
        if (!mounted) return;
        setExportAvailability({
          overview: [wf, prod, payout, reg].every((result) => result.status === 'fulfilled'),
          catalog: prod.status === 'fulfilled',
        });
        if (wf.status === 'fulfilled') setWorkforce(wf.value?.workforce ?? []);
        if (prod.status === 'fulfilled') setProducts((prod.value?.products ?? prod.value) ?? []);
        if (payout.status === 'fulfilled') setPayoutOverview(payout.value);
        if (reg.status === 'fulfilled') setVerificationStatus(reg.value?.registration?.status ?? '');
      } catch (e) {
        if (mounted) {
          setError(e.message);
          setExportAvailability({ overview: false, catalog: false });
        }
      } finally {
        if (mounted) {
          setLoading(false);
          // Warm remaining read-only module data after the dashboard requests finish.
          readManagerData(ctx?.businessId, 'catalog-fee-policy', () => authAPI.storeHubCatalogFeePolicy()).catch(() => {});
          readManagerData(ctx?.businessId, 'payout-requests', () => authAPI.storeHubPayoutChangeRequests()).catch(() => {});
        }
      }
    }
    load();
    return () => { mounted = false; };
  }, [ctx?.businessId]);

  const activeStaff = workforce.filter(w => w.status === 'ACTIVE').length;
  const activeProducts = products.filter(p => p.status === 'ACTIVE').length;
  const totalStock = products.reduce((s, p) => s + (p.stock_quantity ?? 0), 0);

  const dest = payoutOverview?.activeDestination;
  const isVerified = verificationStatus === 'APPROVED' || verificationStatus === 'VERIFIED';

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 36, height: 36, border: '3px solid rgba(37,99,235,0.2)', borderTopColor: '#2563EB', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
        <p className="hub-body">Loading dashboard…</p>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 className="hub-page-title">Store Hub Overview</h2>
          <p className="hub-body" style={{ marginTop: 4 }}>
            Executive operational summary and store health metrics for{' '}
            <strong style={{ fontWeight: 600 }}>{ctx?.businessName ?? 'your business'}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button ref={exportTriggerRef} className="hub-btn-ghost" type="button" onClick={() => { setExportError(''); setExportOpen(true); }}>
            <Icon name="download" size={16} />
            Export data
          </button>
          <button className="hub-btn-primary" onClick={() => onNavigate('settings')}>
            <Icon name="tune" size={16} />
            Store Settings
          </button>
        </div>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      {exportOpen && (
        <div className="hub-export-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setExportOpen(false); }}>
          <section className="hub-export-dialog" role="dialog" aria-modal="true" aria-labelledby="hub-export-title">
            <div className="hub-export-dialog-header">
              <div>
                <h3 id="hub-export-title" className="hub-section-title">Export data</h3>
                <p className="hub-body-sm">Choose a report to download for {ctx?.businessName ?? 'your business'}.</p>
              </div>
              <button ref={exportCloseRef} type="button" className="hub-export-close" aria-label="Close export dialog" onClick={() => setExportOpen(false)}>×</button>
            </div>
            <div className="hub-export-options">
              <label className={`hub-export-option${exportType === 'overview' ? ' is-selected' : ''}${!exportAvailability.overview ? ' is-disabled' : ''}`}>
                <input type="radio" name="hub-export-type" value="overview" checked={exportType === 'overview'} disabled={!exportAvailability.overview} onChange={() => setExportType('overview')} />
                <span><strong>Overview summary</strong><small>{exportAvailability.overview ? 'PDF · Verification, workforce, catalog, and payout status' : 'Unavailable because some summary data could not be loaded.'}</small></span>
              </label>
              <label className={`hub-export-option${exportType === 'catalog' ? ' is-selected' : ''}${!exportAvailability.catalog ? ' is-disabled' : ''}`}>
                <input type="radio" name="hub-export-type" value="catalog" checked={exportType === 'catalog'} disabled={!exportAvailability.catalog} onChange={() => setExportType('catalog')} />
                <span><strong>Product catalog</strong><small>{exportAvailability.catalog ? 'CSV · SKU, name, category, stock, price, and status' : 'Unavailable because catalog data could not be loaded.'}</small></span>
              </label>
            </div>
            {exportError && <Alert type="error">{exportError}</Alert>}
            <p className="hub-export-privacy">Payout account identifiers and uploaded identity documents are never included.</p>
            <div className="hub-export-actions">
              <button type="button" className="hub-btn-ghost" onClick={() => setExportOpen(false)}>Cancel</button>
              <button type="button" className="hub-btn-primary" disabled={!exportAvailability[exportType]} onClick={() => {
                try {
                  const details = { businessName: ctx?.businessName, products, workforce, verificationStatus, payoutOverview };
                  if (exportType === 'catalog') downloadCatalogCsv(details);
                  else downloadOverviewPdf(details);
                  setExportOpen(false);
                } catch {
                  setExportError('The file could not be generated. Please try again.');
                }
              }}>
                <Icon name="download" size={16} /> Download {exportType === 'catalog' ? 'CSV' : 'PDF'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ── 4 KPI Cards ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
        {/* Card 1 */}
        <KpiCard
          eyebrow="Trust & Compliance"
          metric={isVerified ? '✓' : '—'}
          metricSuffix={isVerified ? 'Verified' : verificationStatus || 'Unknown'}
          badge={<StatusBadge status={isVerified ? 'VERIFIED' : 'PENDING'}>{isVerified ? 'Accredited' : 'Pending'}</StatusBadge>}
          subgrid={
            <div style={{ background: 'var(--hub-card-low)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--hub-border)' }}>
              <p className="hub-body-sm">
                {isVerified
                  ? 'Business accreditation is active. Documents on file with TrustNest.'
                  : 'Verification is pending Admin review. Upload required documents.'}
              </p>
            </div>
          }
          footerLeft={<span style={{ display: 'flex', alignItems: 'center', gap: 4, color: isVerified ? '#10B981' : '#F59E0B' }}>
            <Icon name={isVerified ? 'verified' : 'pending'} size={14} />
            {isVerified ? 'Zero Violations' : 'Action Needed'}
          </span>}
          footerRight="View Credentials"
          onClick={() => onNavigate('verification')}
        />
        {/* Card 2 */}
        <KpiCard
          eyebrow="Active Personnel"
          metric={activeStaff}
          metricSuffix="Active staff"
          badge={<StatusBadge status="ACTIVE">Live Shift</StatusBadge>}
          subgrid={
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, background: 'var(--hub-card-low)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--hub-border)', textAlign: 'center' }}>
              <div>
                <p className="hub-label">{workforce.filter(w => w.account_type === 'SELLER' && w.status === 'ACTIVE').length}</p>
                <p className="hub-body-sm">Sellers</p>
              </div>
              <div style={{ borderLeft: '1px solid var(--hub-border)', borderRight: '1px solid var(--hub-border)' }}>
                <p className="hub-label">{workforce.filter(w => w.account_type === 'DELIVERY_WORKER' && w.status === 'ACTIVE').length}</p>
                <p className="hub-body-sm">Delivery</p>
              </div>
              <div>
                <p className="hub-label">{workforce.filter(w => w.status === 'PENDING').length}</p>
                <p className="hub-body-sm">Pending</p>
              </div>
            </div>
          }
          footerLeft={<span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="radio_button_checked" size={12} style={{ color: '#10B981' }} /> All accounts active</span>}
          footerRight="Manage Workforce"
          onClick={() => onNavigate('workforce')}
        />
        {/* Card 3 */}
        <KpiCard
          eyebrow="Catalog Sync"
          metric={activeProducts}
          metricSuffix={`Active SKUs (${totalStock} units)`}
          badge={<span className="hub-badge hub-badge-info">{activeProducts > 0 ? 'Synced' : 'Empty'}</span>}
          subgrid={
            <div style={{ background: 'var(--hub-card-low)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--hub-border)' }}>
              <p className="hub-body-sm">
                {activeProducts > 0
                  ? `${products.length} total catalog items, ${activeProducts} active.`
                  : 'No active catalog items yet. Add products to get started.'}
              </p>
            </div>
          }
          footerLeft={<span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#10B981' }}><Icon name="check_circle" size={14} /> Hub Synced</span>}
          footerRight="Open Catalog"
          onClick={() => onNavigate('catalog')}
        />
        {/* Card 4 */}
        <KpiCard
          eyebrow="Next Settlement"
          metric={dest?.account_identifier_last4 ? `•••• ${dest.account_identifier_last4}` : '—'}
          metricSuffix={dest ? dest.provider ?? '' : 'No destination set'}
          badge={<StatusBadge status={dest?.status ?? 'INACTIVE'}>{dest?.status?.replace(/_/g, ' ') ?? 'Not Set'}</StatusBadge>}
          subgrid={
            <div style={{ background: 'var(--hub-card-low)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--hub-border)' }}>
              <p className="hub-body-sm">
                {dest
                  ? `${dest.method?.replace(/_/g, ' ')} · Holder: ${dest.account_holder_name ?? '—'}`
                  : 'No payout destination configured. Submit a destination to enable settlements.'}
              </p>
            </div>
          }
          footerLeft={<span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="lock" size={12} /> Escrow Protected</span>}
          footerRight="View Payouts"
          onClick={() => onNavigate('payouts')}
        />
      </div>

      {/* ── Middle grid: Feed + Integrity + Launchpad ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20, alignItems: 'start' }}>
          {/* Live Operations Feed */}
          <div className="hub-card" style={{ gridColumn: 'span 2' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--hub-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: '#EFF4FF', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563EB' }}>
                  <Icon name="rss_feed" size={18} />
                </div>
                <div>
                  <h3 className="hub-section-title" style={{ fontSize: 16 }}>Live Store Operations Feed</h3>
                  <p className="hub-body-sm">Real-time audit events and store activity</p>
                </div>
              </div>
              <span className="hub-badge hub-badge-success" style={{ display: 'flex', gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981', flexShrink: 0, animation: 'pulse 2s infinite' }} />
                Realtime
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {workforce.slice(0, 4).map((worker, i) => (
                <div key={worker.relationship_id ?? i} className="hub-feed-item">
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#EFF4FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontFamily: 'var(--font-hub-heading)', fontWeight: 700, fontSize: 12 }}>
                    {worker.name ? worker.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : <Icon name="person" size={18} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                      <p className="hub-label" style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {worker.name ?? worker.email} — {worker.account_type?.replace(/_/g, ' ')}
                      </p>
                      <span className="hub-body-sm" style={{ flexShrink: 0 }}>{worker.status}</span>
                    </div>
                    <p className="hub-body-sm">
                      Employee ID: <span className="hub-mono">{worker.employee_id ?? 'Pending setup'}</span>
                      {' · '}{worker.email}
                    </p>
                  </div>
                </div>
              ))}
              {workforce.length === 0 && (
                <div style={{ padding: '24px 12px', textAlign: 'center' }}>
                  <Icon name="people_outline" size={32} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
                  <p className="hub-body-sm">No active workforce members yet. Invite workers to see activity here.</p>
                </div>
              )}
            </div>
            <div style={{ paddingTop: 12, marginTop: 4, borderTop: '1px solid var(--hub-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="hub-body-sm">Showing recent {Math.min(4, workforce.length)} entries</span>
              <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('workforce')}>
                View All Workforce <Icon name="east" size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Second row: Integrity + Launchpad */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20, alignItems: 'start' }}>
          {/* Store Hub Integrity */}
          <div className="hub-card" style={{ position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', right: -20, bottom: -20, opacity: 0.06, pointerEvents: 'none' }}>
              <Icon name="shield" size={120} />
            </div>
            <div style={{ position: 'relative' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span className="hub-eyebrow">Store Hub Integrity</span>
                <span className="hub-badge hub-badge-success">
                  <Icon name="lock" size={10} /> ACTIVE ESCROW
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name="security" size={24} style={{ color: '#4EDE A3' }} filled />
                </div>
                <div>
                  <h4 className="hub-section-title" style={{ fontSize: 16 }}>Escrow & Vault State</h4>
                  <p className="hub-body-sm">TrustNest secure escrow protection</p>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--hub-card-low)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--hub-border)', marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="hub-body-sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                    Seller Mobile App Sync
                  </span>
                  <span className="hub-label" style={{ fontSize: 12 }}>Active</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="hub-body-sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                    Business Node ID
                  </span>
                  <span className="hub-mono" style={{ fontSize: 11 }}>{ctx?.businessId?.slice(0, 12) ?? '—'}…</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--hub-border)' }}>
                  <span className="hub-body-sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563EB' }} />
                    Verification Status
                  </span>
                  <StatusBadge status={verificationStatus || 'PENDING'}>{verificationStatus || 'Pending'}</StatusBadge>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <p className="hub-body-sm" style={{ flex: 1, marginRight: 12, lineHeight: 1.5 }}>
                  Protected under TrustNest Hub Guarantee Protocol.
                </p>
                <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('verification')}>
                  Verify
                </button>
              </div>
            </div>
          </div>

          {/* Manager Launchpad */}
          <div className="hub-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <span className="hub-eyebrow">Manager Launchpad</span>
              <span className="hub-label-sm">Quick Actions</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                { icon: 'add_box', label: 'Add Product', desc: 'Catalog SKU creation', module: 'catalog', color: '#EFF4FF', iconColor: '#2563EB' },
                { icon: 'person_add', label: 'Invite Worker', desc: 'Create workforce member', module: 'workforce', color: '#F0FDF4', iconColor: '#16A34A' },
                { icon: 'account_balance', label: 'Payout Account', desc: 'Review bank destination', module: 'payouts', color: '#ECFDF5', iconColor: '#059669' },
                { icon: 'policy', label: 'View Verification', desc: 'Documents & compliance', module: 'verification', color: 'var(--hub-card-low)', iconColor: '#64748B' },
              ].map(item => (
                <button
                  key={item.label}
                  type="button"
                  className="hub-launch-card"
                  onClick={() => onNavigate(item.module)}
                  style={{ border: 'none', textAlign: 'left', cursor: 'pointer', minHeight: 100 }}
                >
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: item.color, color: item.iconColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={item.icon} size={16} />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <p className="hub-label">{item.label}</p>
                    <p className="hub-body-sm" style={{ marginTop: 2 }}>{item.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Today's Hub Transactions (Catalog-sourced as proxy) ── */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--hub-border)' }}>
          <div>
            <h3 className="hub-section-title" style={{ fontSize: 16 }}>Registered Catalog Products Snapshot</h3>
            <p className="hub-body-sm">Latest products registered to this business hub</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="hub-body-sm">Active catalog</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
          </div>
        </div>
        <div className="hub-table-scroll" style={{ overflowX: 'auto' }}>
          <table className="hub-table">
            <thead>
              <tr>
                <th>Product / SKU</th>
                <th>Category</th>
                <th>Stock</th>
                <th>Price (PHP)</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {products.slice(0, 5).map(p => (
                <tr key={p.id}>
                  <td>
                    <div className="hub-label" style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="hub-mono" style={{ color: 'var(--hub-text-muted)', marginTop: 2 }}>{p.sku}</div>
                  </td>
                  <td><span className="hub-body">{p.category}</span></td>
                  <td><span className="hub-label">{p.stock_quantity ?? 0}</span></td>
                  <td className="hub-label">
                    {p.original_price != null ? `₱${Number(p.original_price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td><StatusBadge status={p.status}>{p.status}</StatusBadge></td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('catalog')}>
                      View <Icon name="chevron_right" size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '32px 16px' }}>
                    <Icon name="inventory_2" size={28} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
                    <p className="hub-body-sm">No catalog products yet. Add items to your catalog to see them here.</p>
                    <button type="button" className="hub-btn-primary" style={{ marginTop: 12 }} onClick={() => onNavigate('catalog')}>
                      <Icon name="add" size={15} /> Add First Product
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {products.length > 0 && (
          <div style={{ paddingTop: 12, marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--hub-border)' }}>
            <span className="hub-body-sm">Showing {Math.min(5, products.length)} of {products.length} catalog items</span>
            <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onNavigate('catalog')}>
              View Full Catalog <Icon name="east" size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE B — BUSINESS VERIFICATION
// ═══════════════════════════════════════════════════════════════════════════
const documentTypes = [
  ['GOVERNMENT_ID_FRONT', 'Government ID (Front)'],
  ['GOVERNMENT_ID_BACK', 'Government ID (Back)'],
  ['PROOF_OF_ADDRESS', 'Proof of Business Address'],
  ['BUSINESS_REGISTRATION', 'Business Registration Document'],
  ['TAX_DOCUMENT', 'Tax Document'],
  ['SELFIE_LIVENESS', 'Owner Selfie / Liveness'],
  ['AUTHORIZATION_DOCUMENT', 'Authorization Document'],
  ['ADDITIONAL_COMPLIANCE', 'Additional Compliance Evidence'],
];

function VerificationModule({ ctx, active }) {
  const businessId = ctx?.businessId;
  const [form, setForm] = useState({
    legalOwnerName: '', legalOwnerEmail: '', legalOwnerPhone: '',
    governmentIdType: '', governmentIdNumber: '', registrationType: '',
    registrationNumber: '', taxIdentificationNumber: '', taxNotApplicable: false, proofOfAddressType: '',
  });
  const [docs, setDocs] = useState([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadType, setUploadType] = useState(documentTypes[0][0]);

  const refresh = useCallback(async (forceRefresh = false) => {
    setError('');
    setLoading(true);
    if (!businessId) { setStatus('Business context unavailable.'); setLoading(false); return; }
    try {
      const data = await readManagerData(businessId, 'registration', () => authAPI.storeHubManagerRegistration(businessId), forceRefresh);
      const row = data.registration ?? {};
      setForm(f => ({
        ...f,
        legalOwnerName: row.legal_owner_name ?? f.legalOwnerName,
        legalOwnerEmail: row.legal_owner_email ?? f.legalOwnerEmail,
        legalOwnerPhone: row.legal_owner_phone ?? f.legalOwnerPhone,
        governmentIdType: row.government_id_type ?? f.governmentIdType,
        governmentIdNumber: row.government_id_number ?? f.governmentIdNumber,
        registrationType: row.registration_type ?? f.registrationType,
        registrationNumber: row.registration_number ?? f.registrationNumber,
        taxIdentificationNumber: row.tax_identification_number ?? f.taxIdentificationNumber,
        taxNotApplicable: row.tax_not_applicable ?? f.taxNotApplicable,
        proofOfAddressType: row.proof_of_address_type ?? f.proofOfAddressType,
      }));
      setDocs(data.documents ?? []);
      setStatus(data.registration?.status ?? 'PENDING');
    } catch (e) {
      setError(e.message);
      setStatus('Error loading registration.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await authAPI.saveStoreHubLegalDetails(businessId, form);
      setMessage('Legal details saved successfully.');
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function upload(file) {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await authAPI.uploadStoreHubVerificationDocument(businessId, file, uploadType);
      setMessage(`Document uploaded: ${documentTypes.find(([t]) => t === uploadType)?.[1] ?? uploadType}`);
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function sendOwnerLink() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await authAPI.sendStoreHubOwnerVerification(businessId);
      setMessage(`Verification link sent to legal owner. Expires in ${Math.floor(result.expiresInSeconds / 3600)} hours.`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function submitReview() {
    if (!window.confirm('Submit this registration for Admin review? Ensure all documents are uploaded.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await authAPI.submitStoreHubRegistration(businessId);
      setStatus(result.status);
      setMessage('Registration submitted for Admin review.');
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const editable = ['PENDING', 'NEEDS_RESUBMISSION'].includes(status);
  if (loading) return <div className="hub-body" style={{ padding: 24 }}>Loading verification status…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 className="hub-page-title">Business Verification</h2>
          <p className="hub-body" style={{ marginTop: 4 }}>Manage compliance documents, legal identity, and verification evidence</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button className="hub-btn-ghost" onClick={() => refresh(true)} disabled={busy || loading}>
            <Icon name="refresh" size={15} /> {loading ? 'Refreshing…' : 'Refresh Status'}
          </button>
          {editable && (
            <button className="hub-btn-primary" onClick={submitReview} disabled={busy}>
              <Icon name="send" size={15} /> Request Review
            </button>
          )}
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      <Alert type="success">{message}</Alert>

      {/* Verification Status Card */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <span className="hub-eyebrow">Verification Status</span>
            <h3 className="hub-section-title" style={{ marginTop: 4 }}>{ctx?.businessName ?? 'Your Business'}</h3>
          </div>
          <StatusBadge status={status}>{status?.replace(/_/g, ' ') || 'Unknown'}</StatusBadge>
        </div>
        <div className="hub-summary-grid">
          {[
            { label: 'Business ID', value: businessId ? `${businessId.slice(0, 16)}…` : 'Not available', mono: true },
            { label: 'Verification Status', value: status || 'Pending', mono: false },
            { label: 'Business Type', value: form.registrationType?.replace(/_/g, ' ') || 'Not set', mono: false },
            { label: 'Legal Owner', value: form.legalOwnerName || 'Not set', mono: false },
          ].map(f => (
            <SummaryField key={f.label} {...f} />
          ))}
        </div>
        {(status === 'REJECTED' || status === 'NEEDS_RESUBMISSION') && (
          <div className="hub-alert hub-alert-warning" style={{ marginTop: 12 }}>
            <Icon name="warning" size={15} /> Your registration requires resubmission. Update the legal details and re-upload required documents.
          </div>
        )}
      </div>

      {/* Legal Details Form */}
      {editable && (
        <div className="hub-card">
          <h3 className="hub-section-title" style={{ marginBottom: 4 }}>Legal Identity Details</h3>
          <p className="hub-body" style={{ marginBottom: 16 }}>Update your business's legal owner information and registration details.</p>
          <form onSubmit={save} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <Field label="Legal Owner Full Name" required>
              <input className="hub-input" type="text" maxLength={120} value={form.legalOwnerName} required onChange={e => setForm(f => ({ ...f, legalOwnerName: e.target.value }))} />
            </Field>
            <Field label="Legal Owner Email" required>
              <input className="hub-input" type="email" maxLength={254} value={form.legalOwnerEmail} required onChange={e => setForm(f => ({ ...f, legalOwnerEmail: e.target.value }))} />
            </Field>
            <Field label="Legal Owner Phone">
              <input className="hub-input" type="tel" maxLength={40} value={form.legalOwnerPhone} onChange={e => setForm(f => ({ ...f, legalOwnerPhone: e.target.value }))} />
            </Field>
            <Field label="Government ID Type">
              <input className="hub-input" type="text" maxLength={80} placeholder="e.g. Philippine Passport" value={form.governmentIdType} onChange={e => setForm(f => ({ ...f, governmentIdType: e.target.value }))} />
            </Field>
            <Field label="Government ID Number">
              <input className="hub-input" type="text" maxLength={80} value={form.governmentIdNumber} onChange={e => setForm(f => ({ ...f, governmentIdNumber: e.target.value }))} />
            </Field>
            <Field label="Business Registration Type" required>
              <select className="hub-select" value={form.registrationType} required onChange={e => setForm(f => ({ ...f, registrationType: e.target.value }))}>
                <option value="">Select type</option>
                <option value="SOLE_PROPRIETOR">Sole Proprietor</option>
                <option value="PARTNERSHIP">Partnership</option>
                <option value="CORPORATION">Corporation</option>
                <option value="COOPERATIVE">Cooperative</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
            <Field label="Registration Number">
              <input className="hub-input" type="text" maxLength={80} value={form.registrationNumber} onChange={e => setForm(f => ({ ...f, registrationNumber: e.target.value }))} />
            </Field>
            <Field label="Tax Identification Number" hint={form.taxNotApplicable ? 'Marked as not applicable.' : ''}>
              <input className="hub-input" type="text" maxLength={80} disabled={form.taxNotApplicable} value={form.taxIdentificationNumber} onChange={e => setForm(f => ({ ...f, taxIdentificationNumber: e.target.value }))} />
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.taxNotApplicable} onChange={e => setForm(f => ({ ...f, taxNotApplicable: e.target.checked }))} />
                <span className="hub-body">Tax ID is not applicable to this business</span>
              </label>
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="hub-btn-primary" disabled={busy}>
                {busy ? 'Saving…' : <><Icon name="save" size={15} /> Save Legal Details</>}
              </button>
              <button type="button" className="hub-btn-ghost" onClick={sendOwnerLink} disabled={busy || !form.legalOwnerEmail}>
                <Icon name="mail" size={15} /> Send Owner Verification Link
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Submit Evidence Documents */}
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 4 }}>Submit Supplementary Evidence</h3>
        <p className="hub-body" style={{ marginBottom: 16 }}>Upload compliance documents required for business verification.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 16 }}>
          <Field label="Document Category" required>
            <select className="hub-select" value={uploadType} onChange={e => setUploadType(e.target.value)}>
              {documentTypes.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="Upload File" hint="PDF, JPEG, PNG, WebP. Maximum 12 MiB.">
            <input
              type="file"
              className="hub-input"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={e => { const f = e.target.files?.[0]; if (f) { upload(f); e.target.value = ''; } }}
            />
          </Field>
        </div>
      </div>

      {/* Submitted Documents */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 className="hub-section-title">Submitted Evidence Documents</h3>
          <span className="hub-badge hub-badge-neutral">{docs.length} document{docs.length !== 1 ? 's' : ''}</span>
        </div>
        {docs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <Icon name="folder_open" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">No documents uploaded yet. Use the form above to submit evidence.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {docs.map(doc => (
              <div key={doc.id} className="hub-document-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 6, background: '#EFF4FF', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563EB', flexShrink: 0 }}>
                    <Icon name="description" size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p className="hub-label" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {documentTypes.find(([t]) => t === doc.document_type)?.[1] ?? doc.document_type?.replace(/_/g, ' ')}
                    </p>
                    <p className="hub-body-sm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.file_name}</p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, marginLeft: 10 }}>
                  <StatusBadge status={doc.status}>{doc.status?.replace(/_/g, ' ')}</StatusBadge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Compliance Checklist */}
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 16 }}>Compliance Health Checklist</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          {[
            { label: 'Legal Identity', done: !!form.legalOwnerName && !!form.legalOwnerEmail },
            { label: 'Registration Type', done: !!form.registrationType },
            { label: 'Government ID', done: !!form.governmentIdType },
            { label: 'Documents Submitted', done: docs.length > 0 },
            { label: 'Owner Verified', done: status === 'APPROVED' || status === 'VERIFIED' },
            { label: 'Admin Approved', done: status === 'APPROVED' || status === 'VERIFIED' },
          ].map(item => (
            <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 8, border: `1px solid ${item.done ? 'rgba(16,185,129,0.3)' : 'var(--hub-border)'}`, background: item.done ? 'rgba(16,185,129,0.05)' : 'var(--hub-card-low)' }}>
              <Icon name={item.done ? 'check_circle' : 'radio_button_unchecked'} size={18} filled={item.done} style={{ color: item.done ? '#10B981' : 'var(--hub-text-muted)', flexShrink: 0 }} />
              <span className="hub-label" style={{ fontWeight: item.done ? 600 : 400 }}>{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE C — BUSINESS WORKFORCE
// ═══════════════════════════════════════════════════════════════════════════
const initialInviteForm = { accountType: 'SELLER', employeeName: '', email: '', contactPhone: '' };

function WorkforceModule({ ctx, active }) {
  const [form, setForm] = useState(initialInviteForm);
  const [workforce, setWorkforce] = useState([]);
  const [setupCode, setSetupCode] = useState('');
  const [lastEmployeeId, setLastEmployeeId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');

  const refresh = useCallback(async (forceRefresh = false) => {
    if (!ctx?.businessId) return;
    try {
      const result = await readManagerData(ctx.businessId, 'workforce', () => authAPI.storeHubWorkforce(), forceRefresh);
      setWorkforce(result.workforce ?? []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [ctx?.businessId]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  async function invite(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage(''); setSetupCode('');
    try {
      const result = await authAPI.inviteStoreHubWorker(form);
      setSetupCode(result.setupCode);
      setLastEmployeeId(result.employeeId);
      setMessage(`${form.employeeName} (${form.email}) — Employee ID: ${result.employeeId}. One-time setup code displayed below. Expires: ${new Date(result.invitation.expires_at).toLocaleString()}.`);
      setForm(initialInviteForm);
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function revoke(row) {
    const label = row.name || row.email;
    if (!window.confirm(`Revoke ${row.account_type?.replace(/_/g, ' ')} access for ${label}?`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await authAPI.revokeStoreHubWorkforce(row.relationship_id);
      setMessage('Access revoked.');
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function changeStatus(row) {
    const next = row.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    if (!window.confirm(`${next === 'ACTIVE' ? 'Activate' : 'Suspend'} Store Hub access for ${row.name || row.employee_id}?`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await authAPI.setStoreHubWorkforceStatus(row.relationship_id, next);
      setMessage(`Employee ${row.employee_id} is now ${next.toLowerCase()}.`);
      await refresh(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(setupCode);
      setMessage('Setup code copied to clipboard.');
    } catch { setError('Clipboard unavailable. Copy the code manually.'); }
  }

  const filtered = workforce.filter(w => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (w.name ?? '').toLowerCase().includes(q) || (w.email ?? '').toLowerCase().includes(q) || (w.employee_id ?? '').toLowerCase().includes(q);
  });

  const totalActive = workforce.filter(w => w.status === 'ACTIVE').length;
  const sellers = workforce.filter(w => w.account_type === 'SELLER').length;
  const delivery = workforce.filter(w => w.account_type === 'DELIVERY_WORKER').length;
  const pending = workforce.filter(w => w.status === 'PENDING').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 className="hub-page-title">Business Workforce</h2>
          <p className="hub-body" style={{ marginTop: 4 }}>Manage Sellers and Delivery Workers for {ctx?.businessName ?? 'your business'}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button className="hub-btn-ghost">
            <Icon name="download" size={15} /> Export Roster
          </button>
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      <Alert type="success">{message}</Alert>

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 16 }}>
        {[
          { label: 'Total Active Staff', value: totalActive, icon: 'group', color: '#EFF4FF', iconColor: '#2563EB' },
          { label: 'Sellers', value: sellers, icon: 'storefront', color: '#F0FDF4', iconColor: '#16A34A' },
          { label: 'Delivery Workers', value: delivery, icon: 'local_shipping', color: '#ECFDF5', iconColor: '#059669' },
          { label: 'Pending Invitations', value: pending, icon: 'schedule', color: '#FFFBEB', iconColor: '#D97706' },
        ].map(k => (
          <div key={k.label} className="hub-card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: k.color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: k.iconColor, flexShrink: 0 }}>
              <Icon name={k.icon} size={22} />
            </div>
            <div>
              <p className="hub-eyebrow" style={{ fontSize: 10 }}>{k.label}</p>
              <p className="hub-metric" style={{ fontSize: 28 }}>{k.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Setup Code Display */}
      {setupCode && (
        <div style={{ padding: 16, border: '1px solid rgba(245,158,11,0.4)', borderRadius: 12, background: 'rgba(245,158,11,0.06)' }}>
          <p className="hub-label">One-Time Account Setup Code</p>
          <p className="hub-body-sm" style={{ marginTop: 4, marginBottom: 12 }}>
            Employee ID: <span className="hub-mono">{lastEmployeeId}</span> — Share this code directly with the employee. TrustNest will not show it again after you leave this page.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <code className="hub-mono" style={{ flex: 1, minWidth: 200, padding: '10px 14px', background: 'var(--hub-card)', border: '1px solid var(--hub-border)', borderRadius: 8, wordBreak: 'break-all', fontSize: 13 }}>
              {setupCode}
            </code>
            <button type="button" className="hub-btn-ghost" onClick={copyCode}>
              <Icon name="content_copy" size={14} /> Copy
            </button>
            <button type="button" className="hub-btn-ghost" onClick={() => setSetupCode('')}>
              Hide
            </button>
          </div>
        </div>
      )}

      {/* Invite Form */}
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 4 }}>Create Setup Invitation</h3>
        <p className="hub-body hub-workforce-invite-description" style={{ marginBottom: 16 }}>
          The system assigns a unique Employee ID. The new employee sets their own password at <code>/store-hub/setup-account</code> using their Employee ID and the one-time code.
          Email is for contact and account recovery only — it is not used for sign-in.
        </p>
        <form onSubmit={invite} className="hub-form-grid hub-workforce-invite-grid">
          <Field label="Account Type" required>
            <select className="hub-select" value={form.accountType} onChange={e => setForm(f => ({ ...f, accountType: e.target.value }))}>
              <option value="SELLER">Seller (Showroom & POS access)</option>
              <option value="DELIVERY_WORKER">Delivery Worker (Fleet & Handover)</option>
            </select>
          </Field>
          <Field label="Employee Full Name" required>
            <input className="hub-input" type="text" required minLength={2} maxLength={120} autoComplete="off" value={form.employeeName} onChange={e => setForm(f => ({ ...f, employeeName: e.target.value }))} />
          </Field>
          <Field label="Contact and Recovery Email" required hint="Used for account recovery only, not for sign-in.">
            <input className="hub-input" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </Field>
          {form.accountType === 'DELIVERY_WORKER' && (
            <Field label="Worker Contact Phone" required>
              <input className="hub-input" type="tel" required minLength={5} maxLength={40} autoComplete="tel" value={form.contactPhone} onChange={e => setForm(f => ({ ...f, contactPhone: e.target.value }))} />
            </Field>
          )}
          <div className="hub-form-actions">
            <button type="submit" className="hub-btn-primary" disabled={busy}>
              {busy ? 'Creating…' : <><Icon name="person_add" size={15} /> Create Setup Invitation</>}
            </button>
          </div>
        </form>
      </div>

      {/* Roster Table */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 className="hub-section-title">People and Pending Invitations</h3>
            <p className="hub-body-sm">{workforce.length} total record{workforce.length !== 1 ? 's' : ''}</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div className="hub-input hub-inline-search" style={{ width: 240, maxWidth: '100%' }}>
              <Icon name="search" size={16} style={{ color: 'var(--hub-text-muted)', flexShrink: 0 }} />
              <input
                className="hub-inline-search-input"
                type="search"
                placeholder="Search name, email, ID…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
        {loading ? (
          <p className="hub-body" style={{ padding: '24px 0' }}>Loading workforce…</p>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 16px' }}>
            <Icon name="group_off" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">{search ? 'No results match your search.' : 'No Sellers, Delivery Workers, or pending invitations yet.'}</p>
          </div>
        ) : (
          <div className="hub-table-scroll" style={{ overflowX: 'auto' }}>
            <table className="hub-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Account Type</th>
                  <th>Employee ID</th>
                  <th>Status</th>
                  <th>Contact</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => (
                  <tr key={`${row.account_type}:${row.relationship_id}`}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#EFF4FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontFamily: 'var(--font-hub-heading)', fontWeight: 700, fontSize: 11 }}>
                          {row.name ? row.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : '??'}
                        </div>
                        <span className="hub-label">{row.name || '—'}</span>
                      </div>
                    </td>
                    <td>
                      <span className="hub-badge hub-badge-neutral">
                        {row.account_type?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td>
                      <span className="hub-mono">{row.employee_id || 'Assigned at setup'}</span>
                    </td>
                    <td><StatusBadge status={row.status}>{row.status?.replace(/_/g, ' ')}</StatusBadge></td>
                    <td className="hub-body-sm">{row.email}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {row.status !== 'PENDING' && (
                          <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} disabled={busy} onClick={() => changeStatus(row)}>
                            {row.status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                          </button>
                        )}
                        <button type="button" className="hub-btn-danger" disabled={busy} onClick={() => revoke(row)}>
                          <Icon name="block" size={12} /> {row.status === 'PENDING' ? 'Revoke Setup' : 'Revoke Access'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filtered.length > 0 && (
          <div style={{ paddingTop: 12, borderTop: '1px solid var(--hub-border)', marginTop: 4 }}>
            <p className="hub-body-sm">Showing {filtered.length} of {workforce.length} records · Managers cannot modify other managers' access</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE D — BUSINESS PRODUCT CATALOG
// ═══════════════════════════════════════════════════════════════════════════
const EMPTY_PRODUCT = {
  sku: '', name: '', category: '', description: '', barcode: '', gtin: '',
  stockQuantity: 0, originalPrice: '', discountPercent: 0, specificationsText: '', variantsText: '',
};

function calculateCatalogFinalPrice(originalPrice, discountPercent) {
  if (originalPrice === '' || originalPrice == null) return '';
  const original = Number(originalPrice);
  const discount = discountPercent === '' || discountPercent == null ? 0 : Number(discountPercent);
  if (!Number.isFinite(original) || original < 0 || !Number.isInteger(discount) || discount < 0 || discount > 100) return '';
  return String(Math.round(original * (100 - discount)) / 100);
}

function CatalogModule({ ctx, active }) {
  const [products, setProducts] = useState([]);
  const [escrowFeePercent, setEscrowFeePercent] = useState(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [imageFiles, setImageFiles] = useState([]);
  const [editingId, setEditingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const PER_PAGE = 10;

  const refresh = useCallback(async (forceRefresh = false) => {
    try {
      const [result, feePolicy] = await Promise.all([
        readManagerData(ctx?.businessId, 'catalog', () => authAPI.storeHubCatalog(true), forceRefresh),
        readManagerData(ctx?.businessId, 'catalog-fee-policy', () => authAPI.storeHubCatalogFeePolicy(), forceRefresh),
      ]);
      setProducts(result.products ?? []);
      setEscrowFeePercent(Number(feePolicy.policy.fee_percent));
    } catch (e) { setError(e.message || 'Catalog could not be loaded.'); }
    finally { setLoading(false); }
  }, [ctx?.businessId]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  function beginEdit(product) {
    setEditingId(product.id);
    setForm({
      ...EMPTY_PRODUCT,
      sku: product.sku ?? '',
      name: product.name ?? '',
      category: normalizeProductCategory(product.category),
      description: product.description ?? '',
      barcode: product.barcode ?? '',
      gtin: product.gtin ?? '',
      stockQuantity: product.stock_quantity ?? 0,
      originalPrice: product.original_price ?? '',
      discountPercent: product.discount_percent ?? 0,
      specificationsText: (product.specifications ?? []).join('\n'),
      variantsText: (product.variants ?? []).join('\n'),
    });
    setError(''); setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() { setEditingId(''); setForm(EMPTY_PRODUCT); setImageFiles([]); }

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const payload = {
      ...form,
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      barcode: form.barcode.trim() || null,
      gtin: form.gtin.trim() || null,
      stockQuantity: Number(form.stockQuantity),
      originalPrice: form.originalPrice === '' ? null : Number(form.originalPrice),
      discountPercent: Number(form.discountPercent),
      specifications: form.specificationsText.split('\n').map(v => v.trim()).filter(Boolean),
      variants: form.variantsText.split('\n').map(v => v.trim()).filter(Boolean),
    };
    try {
      if (editingId) {
        await authAPI.updateStoreHubCatalogProduct(editingId, payload);
        setMessage('Catalog product updated.');
      } else {
        const body = new FormData();
        body.append('product', JSON.stringify(payload));
        imageFiles.forEach(f => body.append('images', f));
        await authAPI.createStoreHubCatalogProduct(body);
        setMessage('Catalog product created.');
      }
      resetForm();
      await refresh(true);
    } catch (e) { setError(e.message || 'Catalog product could not be saved.'); }
    finally { setBusy(false); }
  }

  async function toggleStatus(product) {
    setError(''); setMessage('');
    try {
      await authAPI.setStoreHubCatalogProductStatus(product.id, product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
      await refresh(true);
    } catch (e) { setError(e.message || 'Status could not be changed.'); }
  }

  async function handleImageUpload(productId, files) {
    if (!files?.length) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const body = new FormData();
      [...files].slice(0, 15).forEach(f => body.append('images', f));
      await authAPI.uploadStoreHubCatalogImages(productId, body);
      setMessage('Images uploaded.');
      await refresh(true);
    } catch (e) { setError(e.message || 'Images could not be uploaded.'); }
    finally { setBusy(false); }
  }

  const filtered = products.filter(p => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (p.name ?? '').toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || (p.category ?? '').toLowerCase().includes(q);
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const pageItems = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 className="hub-page-title">Business Product Catalog</h2>
          <p className="hub-body" style={{ marginTop: 4 }}>Manage products recognized by {ctx?.businessName ?? 'your business'}. Sellers can only create listings from active catalog items.</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button className="hub-btn-ghost" onClick={() => refresh(true)} disabled={busy}>
            <Icon name="refresh" size={15} /> Refresh
          </button>
          <button className="hub-btn-ghost" disabled>
            <Icon name="upload_file" size={15} /> Batch Import
          </button>
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      <Alert type="success">{message}</Alert>

      {/* Register Form */}
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 4 }}>
          {editingId ? 'Edit Catalog Product' : 'Register New Catalog Item'}
        </h3>
        <p className="hub-body" style={{ marginBottom: 16 }}>
          {editingId ? 'Update the product details. SKU cannot be changed after creation.' : 'SKU is required, unique within this business, and cannot be changed after creation. Barcode and GTIN are optional.'}
        </p>
        {escrowFeePercent !== null && (
          <div className="hub-alert hub-alert-info" style={{ marginBottom: 16 }}>
            <Icon name="info" size={14} /> Escrow fee rate: <strong>{escrowFeePercent}%</strong> — set by the TrustNest Admin Finance team. This rate cannot be modified by managers.
          </div>
        )}
        <form onSubmit={submit} className="hub-form-grid hub-catalog-grid">
          <Field className="hub-catalog-sku" label="Business SKU" required hint={editingId ? 'SKU cannot be changed after creation.' : 'Unique identifier, e.g. FNB-JDI-COF250'}>
            <input className="hub-input" type="text" required maxLength={64} disabled={!!editingId} value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} />
          </Field>
          <Field className="hub-catalog-name" label="Product Name" required>
            <input className="hub-input" type="text" required maxLength={180} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="Category" required>
            <select className="hub-select" value={form.category} required onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
              <option value="">Select category</option>
              {PRODUCT_CATEGORY_OPTIONS.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </Field>
          <Field label="Barcode (optional)" hint="e.g. 012345678901">
            <input className="hub-input" type="text" maxLength={128} value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
          </Field>
          <Field label="GTIN (optional)" hint="8, 12, 13, or 14 digits">
            <input className="hub-input" type="text" inputMode="numeric" maxLength={14} value={form.gtin} onChange={e => setForm(f => ({ ...f, gtin: e.target.value }))} />
          </Field>
          <Field label="Total Available Stock">
            <input className="hub-input" type="number" min={0} step={1} value={form.stockQuantity} onChange={e => setForm(f => ({ ...f, stockQuantity: e.target.value }))} />
          </Field>
          <Field label="Original Price (PHP)">
            <input className="hub-input" type="number" min={0} step={0.01} value={form.originalPrice} onChange={e => setForm(f => ({ ...f, originalPrice: e.target.value }))} />
          </Field>
          <Field label="Discount %" hint="Leave 0 for no discount">
            <input className="hub-input" type="number" min={0} max={100} step={1} value={form.discountPercent} onChange={e => setForm(f => ({ ...f, discountPercent: e.target.value }))} />
          </Field>
          <Field label="Final Selling Price (Calculated)" hint="Automatically calculated from original price and discount.">
            <input className="hub-input" type="number" min={0} step={0.01} value={calculateCatalogFinalPrice(form.originalPrice, form.discountPercent)} readOnly aria-readonly="true" />
          </Field>
          <Field className="hub-catalog-description" label="Product Description" hint="Maximum 2000 characters">
            <textarea className="hub-textarea" rows={4} maxLength={2000} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </Field>
          <Field className="hub-catalog-textarea" label="Specifications" hint="One key: value per line">
            <textarea className="hub-textarea" rows={3} value={form.specificationsText} onChange={e => setForm(f => ({ ...f, specificationsText: e.target.value }))} />
          </Field>
          <Field className="hub-catalog-textarea" label="Variants" hint="One variant per line, e.g. Size: Large / Color: Blue">
            <textarea className="hub-textarea" rows={3} value={form.variantsText} onChange={e => setForm(f => ({ ...f, variantsText: e.target.value }))} />
          </Field>

          {/* Photo Upload */}
          {!editingId && (
            <div className="hub-catalog-photos">
              <p className="hub-label" style={{ marginBottom: 8 }}>Product Photos (optional, up to 15)</p>
              <div
                className="hub-dropzone"
                onClick={() => document.getElementById('catalog-photo-input')?.click()}
                onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
                onDragLeave={e => e.currentTarget.classList.remove('drag-over')}
                onDrop={e => {
                  e.preventDefault();
                  e.currentTarget.classList.remove('drag-over');
                  const files = Array.from(e.dataTransfer.files ?? []);
                  if (files.length > 15) { setError('Choose no more than 15 photos.'); return; }
                  if (files.some(f => f.size > 10 * 1024 * 1024)) { setError('Each photo must be 10 MB or smaller.'); return; }
                  setImageFiles(files); setError('');
                }}
              >
                <Icon name="cloud_upload" size={28} style={{ color: 'var(--hub-primary)', marginBottom: 8 }} />
                <p className="hub-label">Drag photos here or click to browse</p>
                <p className="hub-body-sm" style={{ marginTop: 4 }}>JPEG, PNG, WebP, or GIF · Max 10 MB per photo</p>
                {imageFiles.length > 0 && (
                  <p className="hub-body-sm" style={{ marginTop: 8, color: '#2563EB' }}>
                    {imageFiles.length} photo{imageFiles.length !== 1 ? 's' : ''} selected: {imageFiles.map(f => f.name).join(', ')}
                  </p>
                )}
              </div>
              <input
                id="catalog-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                style={{ display: 'none' }}
                disabled={busy}
                onChange={e => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 15) { setError('Choose no more than 15 photos.'); }
                  else if (files.some(f => f.size > 10 * 1024 * 1024)) { setError('Each photo must be 10 MB or smaller.'); }
                  else { setImageFiles(files); setError(''); }
                  e.target.value = '';
                }}
              />
            </div>
          )}

          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="submit" className="hub-btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editingId ? <><Icon name="edit" size={15} /> Update Product</> : <><Icon name="add" size={15} /> Add Catalog Product</>}
            </button>
            {editingId && (
              <button type="button" className="hub-btn-ghost" onClick={resetForm} disabled={busy}>
                Cancel Edit
              </button>
            )}
            {!editingId && (
              <button type="button" className="hub-btn-ghost" onClick={resetForm}>
                Clear Form
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Product Table */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 className="hub-section-title">Registered Master Catalog Products</h3>
            <p className="hub-body-sm">{products.length} total product{products.length !== 1 ? 's' : ''}</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Icon name="search" size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--hub-text-muted)' }} />
              <input
                className="hub-input"
                type="search"
                placeholder="Search product, SKU, category…"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                style={{ paddingLeft: 34, maxWidth: 260 }}
              />
            </div>
            <button className="hub-btn-ghost" type="button" style={{ padding: '6px 12px' }} onClick={() => downloadCatalogCsv({ businessName: ctx?.businessName, products })}>
              <Icon name="download" size={14} /> Export CSV
            </button>
          </div>
        </div>

        {loading ? (
          <p className="hub-body" style={{ padding: '24px 0' }}>Loading catalog…</p>
        ) : pageItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 16px' }}>
            <Icon name="inventory_2" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">{search ? 'No products match your search.' : 'No catalog products yet. Use the form above to add your first item.'}</p>
          </div>
        ) : (
          <div className="hub-table-scroll" style={{ overflowX: 'auto' }}>
            <table className="hub-table">
              <thead>
                <tr>
                  <th>Product / SKU</th>
                  <th>Category</th>
                  <th>Stock</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map(p => (
                  <tr key={p.id}>
                    <td>
                      <p className="hub-label">{p.name}</p>
                      <p className="hub-mono" style={{ color: 'var(--hub-text-muted)', marginTop: 2 }}>{p.sku}</p>
                    </td>
                    <td><span className="hub-body">{p.category}</span></td>
                    <td className="hub-label">{p.stock_quantity ?? 0}</td>
                    <td className="hub-label">
                      {p.final_price != null ? (
                        <>
                          <span>₱{Number(p.final_price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</span>
                          {p.original_price != null && Number(p.original_price) > Number(p.final_price) && (
                            <span className="hub-body-sm" style={{ display: 'block' }}>
                              <del>₱{Number(p.original_price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</del> · {p.discount_percent}% off
                            </span>
                          )}
                        </>
                      ) : '—'}
                    </td>
                    <td><StatusBadge status={p.status}>{p.status}</StatusBadge></td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => beginEdit(p)}>
                          <Icon name="edit" size={13} /> Edit
                        </button>
                        <label style={{ cursor: 'pointer' }} title="Upload images">
                          <span className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Icon name="image" size={13} /> Images
                          </span>
                          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple style={{ display: 'none' }} disabled={busy}
                            onChange={e => { const files = e.target.files; if (files?.length) handleImageUpload(p.id, files); e.target.value = ''; }} />
                        </label>
                        <button
                          type="button"
                          className={p.status === 'ACTIVE' ? 'hub-btn-danger' : 'hub-btn-ghost'}
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => toggleStatus(p)}
                        >
                          {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > PER_PAGE && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, marginTop: 4, borderTop: '1px solid var(--hub-border)' }}>
            <span className="hub-body-sm">Showing {(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, filtered.length)} of {filtered.length}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} disabled={page === 1} onClick={() => setPage(p => p - 1)}>
                <Icon name="chevron_left" size={14} /> Previous
              </button>
              <button className="hub-btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>
                Next <Icon name="chevron_right" size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE E — BUSINESS PAYOUT MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════
function PayoutModule({ ctx, active }) {
  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reviewReasons, setReviewReasons] = useState({});

  const refresh = useCallback(async (forceRefresh = false) => {
    setError('');
    const [overviewResult, requestsResult] = await Promise.allSettled([
        readManagerData(ctx?.businessId, 'payout-overview', () => authAPI.storeHubPayoutOverview(), forceRefresh),
        readManagerData(ctx?.businessId, 'payout-requests', () => authAPI.storeHubPayoutChangeRequests(), forceRefresh),
    ]);
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value);
    if (requestsResult.status === 'fulfilled') setRequests(Array.isArray(requestsResult.value) ? requestsResult.value : []);
    const failures = [overviewResult, requestsResult].filter(result => result.status === 'rejected');
    if (failures.length) setError(failures.map(result => result.reason?.message || 'Payout information could not be loaded.').join(' '));
    setLoading(false);
  }, [ctx?.businessId]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  function reviewRequest(req, decision) {
    const reason = String(reviewReasons[req.id] ?? '').trim();
    if (decision === 'DECLINED' && reason.length < 10) { setError('Provide a reason (at least 10 characters) when declining.'); return; }
    setBusy(true); setError(''); setMessage('');
    authAPI.reviewStoreHubPayoutChange(req.id, decision, reason)
      .then(() => { setMessage(`Request ${decision.toLowerCase()}.`); return refresh(true); })
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  }

  const dest = overview?.activeDestination;
  const settled = overview?.settledPayouts ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 className="hub-page-title">Business Payout Management</h2>
          <p className="hub-body" style={{ marginTop: 4 }}>Manage payout destinations, settlement history, and change requests for {ctx?.businessName ?? 'your business'}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button className="hub-btn-ghost" onClick={() => refresh(true)} disabled={busy}>
            <Icon name="refresh" size={15} /> Refresh
          </button>
          <button className="hub-btn-ghost" disabled>
            <Icon name="receipt_long" size={15} /> Payout History Statement
          </button>
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      <Alert type="success">{message}</Alert>
      {loading && <p className="hub-body-sm" role="status">Loading payout information…</p>}

      {/* Active Destination Card */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <span className="hub-eyebrow">Active Payout Destination</span>
          {dest && <StatusBadge status={dest.status}>{dest.status?.replace(/_/g, ' ')}</StatusBadge>}
        </div>
        {loading && !overview ? (
          <p className="hub-body-sm" role="status">Loading payout destination…</p>
        ) : dest ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
            {[
              { label: 'Financial Institution', value: dest.provider || '—' },
              { label: 'Account Identifier', value: dest.account_identifier_last4 ? `•••• ${dest.account_identifier_last4}` : 'Masked', mono: true },
              { label: 'Account Holder', value: dest.account_holder_name || '—' },
              { label: 'Settlement Method', value: dest.method?.replace(/_/g, ' ') || '—' },
              { label: 'Currency', value: dest.currency || 'PHP' },
              { label: 'Verification Status', value: dest.status?.replace(/_/g, ' ') || '—' },
            ].map(f => (
              <div key={f.label} style={{ padding: '10px 14px', background: 'var(--hub-card-low)', borderRadius: 8, border: '1px solid var(--hub-border)' }}>
                <p className="hub-label-sm">{f.label}</p>
                <p className={f.mono ? 'hub-mono' : 'hub-label'} style={{ marginTop: 4 }}>{f.value}</p>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <Icon name="account_balance" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">No active payout destination configured.</p>
            <p className="hub-body-sm" style={{ marginTop: 4 }}>Approve a Seller request so the Seller can submit a bank or e-wallet destination for Finance review.</p>
          </div>
        )}
        {dest?.verification_reason && (
          <div className="hub-alert hub-alert-info" style={{ marginTop: 12 }}>
            Review note: {dest.verification_reason}
          </div>
        )}
      </div>

      {/* Settlement Summary */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 className="hub-section-title">Settlement Summary</h3>
          <span className="hub-badge hub-badge-info">Current Period</span>
        </div>
        {loading && !overview ? (
          <p className="hub-body-sm" role="status">Loading settlement history…</p>
        ) : settled.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <Icon name="receipt" size={32} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">No completed disbursements yet.</p>
          </div>
        ) : (
          <div className="hub-table-scroll" style={{ overflowX: 'auto' }}>
            <table className="hub-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Provider</th>
                </tr>
              </thead>
              <tbody>
                {settled.slice(0, 10).map(s => (
                  <tr key={s.id}>
                    <td><span className="hub-mono">{s.reference_id || s.id?.slice(0, 10) + '…'}</span></td>
                    <td className="hub-body">{s.created_at ? new Date(s.created_at).toLocaleDateString('en-PH') : '—'}</td>
                    <td className="hub-label">
                      {s.amount != null ? `₱${Number(s.amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : '—'}
                    </td>
                    <td><StatusBadge status={s.status}>{s.status?.replace(/_/g, ' ')}</StatusBadge></td>
                    <td className="hub-body">{s.provider || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Seller Change Requests */}
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h3 className="hub-section-title">Seller Change Requests</h3>
            <p className="hub-body-sm" style={{ marginTop: 4 }}>Review seller-submitted payout destination change requests</p>
          </div>
          <span className="hub-badge hub-badge-neutral">{requests === null ? 'Loading…' : `${requests.filter(r => r.status === 'OPEN').length} pending`}</span>
        </div>
        {requests === null ? (
          <p className="hub-body-sm" role="status">Loading seller change requests…</p>
        ) : requests.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <Icon name="inbox" size={32} style={{ color: 'var(--hub-text-muted)', marginBottom: 8 }} />
            <p className="hub-body-sm">No change requests submitted yet.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {requests.map(req => (
              <div key={req.id} style={{ padding: '14px 16px', borderRadius: 10, border: '1px solid var(--hub-border)', background: 'var(--hub-card-low)' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <StatusBadge status={req.status}>{req.status?.replace(/_/g, ' ')}</StatusBadge>
                      <span className="hub-mono" style={{ fontSize: 11 }}>{req.id?.slice(0, 14)}…</span>
                    </div>
                    <p className="hub-body">{req.reason || 'No reason provided.'}</p>
                    <p className="hub-body-sm" style={{ marginTop: 4 }}>
                      Submitted: {req.created_at ? new Date(req.created_at).toLocaleString('en-PH') : '—'}
                    </p>
                  </div>
                  {req.status === 'OPEN' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 200 }}>
                      <textarea
                        className="hub-textarea"
                        placeholder="Review reason (required if declining)"
                        rows={2}
                        value={reviewReasons[req.id] ?? ''}
                        onChange={e => setReviewReasons(r => ({ ...r, [req.id]: e.target.value }))}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="hub-btn-primary" style={{ flex: 1, justifyContent: 'center' }} disabled={busy} onClick={() => reviewRequest(req, 'APPROVED')}>
                          Approve
                        </button>
                        <button type="button" className="hub-btn-danger" style={{ flex: 1, justifyContent: 'center' }} disabled={busy || String(reviewReasons[req.id] ?? '').trim().length < 10} onClick={() => reviewRequest(req, 'DECLINED')}>
                          Decline
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {req.status === 'APPROVED' && <p className="hub-body-sm" style={{ marginTop: 10 }}>Approved. The Seller can now submit the bank or e-wallet details for Finance verification.</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="hub-card">
        <div style={{ marginBottom: 16 }}>
          <h3 className="hub-section-title">Destination change controls</h3>
          <p className="hub-body" style={{ marginTop: 4 }}>
            Approve a Seller request to let that Seller submit the replacement bank or e-wallet details. Finance verifies the submitted destination before it becomes active; Managers do not enter or see full account identifiers.
          </p>
        </div>
      </div>

      {/* Escrow & Release Policy */}
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 12 }}>Escrow & Release Policy</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[
            'Payouts are released according to the TrustNest settlement schedule agreed upon during business registration.',
            'All destination changes require dual-authorization: a seller-initiated request reviewed and approved by the Manager, then verified by the Admin/Finance team.',
            'Escrow reserves are maintained per the TrustNest Hub Guarantee Protocol.',
            'Contact TrustNest support for questions about holding periods, release conditions, or compliance requirements.',
          ].map((text, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 14px', borderRadius: 8, background: 'var(--hub-card-low)', border: '1px solid var(--hub-border)' }}>
              <Icon name="info" size={15} style={{ color: '#2563EB', flexShrink: 0, marginTop: 1 }} />
              <p className="hub-body">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MODULE: SETTINGS (minimal, links to existing UI)
// ═══════════════════════════════════════════════════════════════════════════
function BusinessProfileImageCard({ ctx }) {
  const [profileImageUrl, setProfileImageUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let active = true;
    setStatus(null);
    if (!ctx?.businessId) return () => { active = false; };
    authAPI.storeHubSettings()
      .then((business) => {
        if (active) setProfileImageUrl(business?.profile_image_url ?? null);
      })
      .catch((error) => {
        if (active) setStatus({ type: 'error', message: error?.message ?? 'Business profile image settings could not be loaded.' });
      });
    return () => { active = false; };
  }, [ctx?.businessId]);

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const business = await authAPI.uploadStoreHubBusinessProfileImage(file);
      setProfileImageUrl(business?.profile_image_url ?? null);
      setStatus({ type: 'success', message: 'Business profile image updated.' });
    } catch (error) {
      setStatus({ type: 'error', message: error?.message ?? 'Business profile image could not be uploaded.' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await authAPI.removeStoreHubBusinessProfileImage();
      setProfileImageUrl(null);
      setStatus({ type: 'success', message: 'Business profile image removed.' });
    } catch (error) {
      setStatus({ type: 'error', message: error?.message ?? 'Business profile image could not be removed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hub-card">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h3 className="hub-section-title">Business profile image</h3>
          <p className="hub-body" style={{ marginTop: 4, maxWidth: 620 }}>
            This image appears as the circular avatar for your verified shop on the TrustNest homepage. If you do not add one, shoppers see the store icon instead.
          </p>
        </div>
        <div aria-label={profileImageUrl ? 'Current business profile image' : 'Default store icon'} style={{ width: 84, height: 84, borderRadius: '50%', overflow: 'hidden', display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--hub-card-low)', border: '1px solid var(--hub-border)', color: 'var(--hub-text-muted)' }}>
          {profileImageUrl ? <img src={profileImageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon name="storefront" size={34} />}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
        <label className="hub-btn-primary" style={{ cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.65 : 1 }}>
          <Icon name="upload" size={15} /> {busy ? 'Saving…' : 'Upload image'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={busy} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }} />
        </label>
        {profileImageUrl && <button type="button" className="hub-btn-ghost" onClick={remove} disabled={busy}><Icon name="delete" size={15} /> Remove</button>}
      </div>
      <p className="hub-body-sm" style={{ marginTop: 10 }}>JPEG, PNG, WebP, or GIF. Maximum file size: 6MB.</p>
      {status && <div style={{ marginTop: 12 }}><Alert type={status.type}>{status.message}</Alert></div>}
    </div>
  );
}

function SettingsModule({ ctx, onLogout }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 className="hub-page-title">Manager Settings</h2>
        <p className="hub-body" style={{ marginTop: 4 }}>Account and business configuration for {ctx?.businessName ?? 'your business'}</p>
      </div>
      <div className="hub-card">
        <h3 className="hub-section-title" style={{ marginBottom: 12 }}>Business Information</h3>
        <div className="hub-summary-grid">
          {[
            { label: 'Business Name', value: ctx?.businessName ?? '—' },
            { label: 'Business ID', value: ctx?.businessId ? `${ctx.businessId.slice(0, 16)}…` : 'Not available', mono: true },
            { label: 'Access Mode', value: ctx?.accessMode?.replace(/_/g, ' ') ?? '—' },
            { label: 'Verification Status', value: ctx?.businessVerificationStatus?.replace(/_/g, ' ') ?? '—' },
          ].map(f => (
            <SummaryField key={f.label} {...f} />
          ))}
        </div>
      </div>
      <BusinessProfileImageCard ctx={ctx} />
      <div className="hub-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h3 className="hub-section-title">Sign Out</h3>
          <p className="hub-body" style={{ marginTop: 4 }}>Sign out of the Store Hub Manager portal.</p>
        </div>
        <button className="hub-btn-danger" onClick={onLogout} style={{ padding: '8px 16px', fontSize: 13 }}>
          <Icon name="logout" size={15} /> Sign Out
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SIDEBAR
// ═══════════════════════════════════════════════════════════════════════════
const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'verification', label: 'Verification', icon: 'verified_user' },
  { id: 'workforce', label: 'Workforce', icon: 'group' },
  { id: 'catalog', label: 'Catalog', icon: 'inventory_2' },
  { id: 'payouts', label: 'Payouts', icon: 'account_balance_wallet' },
];

function Sidebar({ ctx, activeModule, onNavigate, sidebarWidth, onResizerMouseDown, mobileOpen, onMobileClose }) {
  const sidebarScrollRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      sidebarScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [mobileOpen]);

  return (
    <>
      {mobileOpen && <div className="hub-mobile-menu-overlay" onClick={onMobileClose} style={{ zIndex: 39 }} />}
      <aside
        id="hub-sidebar"
        ref={sidebarScrollRef}
        className={`hub-sidebar${mobileOpen ? ' is-open' : ''}`}
        style={{ width: `${sidebarWidth}px` }}
        aria-label="Store Hub Manager Navigation"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, overflow: 'hidden' }}>
          {/* Brand */}
          <div style={{ padding: '0 8px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="/trustnest-logo-icon.png" alt="TrustNest logo" style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'contain', flexShrink: 0, background: '#fff', padding: 3 }} />
            <div style={{ overflow: 'hidden' }}>
              <p className="hub-sidebar-brand-name" style={{ fontFamily: 'var(--font-hub-heading)', fontSize: 18, fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>TrustNest</p>
              <p className="hub-sidebar-brand-subtitle" style={{ fontSize: 11, fontWeight: 500, marginTop: 1, whiteSpace: 'nowrap' }}>Hub Manager Portal</p>
            </div>
          </div>

          {/* Business Context */}
          <div className="hub-sidebar-context" style={{ margin: '0 4px', padding: '10px 12px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <p className="hub-sidebar-business-label" style={{ fontSize: 12, marginBottom: 2, whiteSpace: 'nowrap' }}>Active Business</p>
              <p className="hub-sidebar-business-name" style={{ fontFamily: 'var(--font-hub-heading)', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ctx?.businessName ?? 'Loading…'}</p>
            </div>
          </div>

          {/* Main Navigation */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {NAV_ITEMS.map(item => (
              <button
                key={item.id}
                type="button"
                className={`hub-nav-link${activeModule === item.id ? ' active' : ''}`}
                onClick={() => { onNavigate(item.id); onMobileClose(); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}
                title={item.label}
              >
                <Icon name={item.icon} size={20} filled={activeModule === item.id} style={{ flexShrink: 0 }} />
                <span className="hub-sidebar-label" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Footer */}
        <div className="hub-sidebar-footer" style={{ borderTop: '1px solid', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button
            type="button"
            className={`hub-nav-link${activeModule === 'settings' ? ' active' : ''}`}
            onClick={() => { onNavigate('settings'); onMobileClose(); }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}
          >
            <Icon name="settings" size={20} style={{ flexShrink: 0 }} />
            <span className="hub-sidebar-label">Settings</span>
          </button>
          <div className="hub-sidebar-system-status" style={{ margin: '8px 0 0', padding: '8px 12px', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10B981', animation: 'pulse 2s infinite' }} />
              <span className="hub-sidebar-system-label" style={{ fontSize: 11 }}>System Online</span>
            </div>
            <span style={{ fontSize: 10, color: '#64748B' }}>v4.x-prod</span>
          </div>
        </div>

        {/* Resize handle */}
        <div
          className="hub-sidebar-resizer"
          onMouseDown={onResizerMouseDown}
          title="Drag to resize sidebar (double-click to reset)"
          onDoubleClick={() => {/* reset handled in parent */ }}
        />
      </aside>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// TOP BAR
// ═══════════════════════════════════════════════════════════════════════════
function TopBar({ user, activeModule, theme, onToggleTheme, onMobileMenuOpen, onLogout, onNavigate }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const moduleTitle = NAV_ITEMS.find(n => n.id === activeModule)?.label ?? 'Settings';
  const initials = user?.firstName
    ? `${user.firstName[0]}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : (user?.email?.[0] ?? 'M').toUpperCase();
  const displayName = user?.firstName ? `${user.firstName} ${user.lastName ?? ''}`.trim() : user?.email ?? 'Manager';

  return (
    <header className="hub-topbar">
      <div className="hub-topbar-start">
        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={onMobileMenuOpen}
          style={{ display: 'none', background: 'none', border: '1px solid var(--hub-border)', borderRadius: 8, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--hub-text-muted)', flexShrink: 0 }}
          className="hub-mobile-menu-btn"
          aria-label="Open navigation"
        >
          <Icon name="menu" size={20} />
        </button>
        <p className="hub-topbar-title">
          {moduleTitle}
        </p>
        <div className={`hub-topbar-search${searchOpen ? ' is-open' : ''}`}>
          <button
            type="button"
            className="hub-topbar-search-toggle"
            onClick={() => setSearchOpen((open) => !open)}
            aria-label={searchOpen ? 'Close search' : 'Open search'}
            aria-expanded={searchOpen}
            title={searchOpen ? 'Close search' : 'Open search'}
          >
            <Icon name="search" size={17} />
          </button>
          <input
            type="search"
            aria-label="Search orders, staff, and SKUs"
            placeholder="Search orders, staff, SKUs…"
            className="hub-input"
            autoFocus={searchOpen}
          />
        </div>
      </div>
      <div className="hub-topbar-actions">
        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          aria-pressed={theme === 'dark'}
          style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid var(--hub-border)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--hub-text-muted)', transition: 'background 150ms' }}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
        </button>
        <NotificationBell
          buttonClassName="hub-notification-trigger"
          onItemClick={(notification) => {
            const moduleByEvent = {
              STORE_HUB_VERIFICATION_UPDATED: 'verification',
              STORE_HUB_WORKFORCE_INVITATION_ACCEPTED: 'workforce',
              STORE_HUB_PAYOUT_CHANGE_REQUESTED: 'payouts',
            };
            const module = moduleByEvent[notification.type];
            if (module) onNavigate(module);
          }}
        />
        {/* User avatar */}
        <div className="hub-topbar-profile">
          <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#DBE1FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-hub-heading)', fontWeight: 700, fontSize: 13, border: '1px solid rgba(37,99,235,0.2)' }}>
            {initials}
          </div>
          <div className="hub-topbar-profile-copy">
            <p className="hub-label" style={{ lineHeight: 1.3 }}>{displayName}</p>
            <p className="hub-body-sm">Hub Manager</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--hub-text-muted)', padding: 4, borderRadius: 6 }}
            title="Sign out"
          >
            <Icon name="logout" size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE COMPONENT
// ═══════════════════════════════════════════════════════════════════════════
export default function StoreHubManagerPage() {
  const { storeHubContext, user, logout } = useAuth();
  const { theme, toggleTheme } = useStoreHubTheme();
  const navigate = useNavigate();

  const [activeModule, setActiveModule] = useState('overview');
  const [visitedModules, setVisitedModules] = useState(() => new Set(['overview']));
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try { const w = parseInt(localStorage.getItem('hub_sidebar_width'), 10); return !isNaN(w) ? w : 260; } catch { return 260; }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const resizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(260);

  const MIN_W = 200, MAX_W = 420, DEFAULT_W = 260;

  // Sidebar resize
  function handleResizerMouseDown(e) {
    e.preventDefault();
    resizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = sidebarWidth;
    document.body.classList.add('hub-resizing-active');
  }

  useEffect(() => {
    function onMouseMove(e) {
      if (!resizingRef.current) return;
      const delta = e.clientX - startXRef.current;
      const newW = Math.max(MIN_W, Math.min(MAX_W, startWidthRef.current + delta));
      setSidebarWidth(newW);
      try { localStorage.setItem('hub_sidebar_width', newW); } catch { /* ok */ }
    }
    function onMouseUp() {
      if (resizingRef.current) {
        resizingRef.current = false;
        document.body.classList.remove('hub-resizing-active');
      }
    }
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); };
  }, []);

  function handleLogout() { clearManagerReadCache(); logout(); navigate('/store-hub/login'); }
  function handleNavigate(module) {
    setActiveModule(module);
    setVisitedModules((current) => {
      if (current.has(module)) return current;
      const next = new Set(current);
      next.add(module);
      return next;
    });
  }

  // Load Material Symbols font
  useEffect(() => {
    if (!document.querySelector('link[data-hub-icons]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap';
      link.setAttribute('data-hub-icons', '1');
      document.head.appendChild(link);
    }
  }, []);

  const ctx = storeHubContext;

  return (
    <div className="hub-shell" style={{ position: 'relative' }}>
      <style>{`
        @media (max-width: 767px) {
          .hub-mobile-menu-btn { display: flex !important; }
          #hub-main-canvas { margin-left: 0 !important; }
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
      `}</style>

      <Sidebar
        ctx={ctx}
        activeModule={activeModule}
        onNavigate={handleNavigate}
        sidebarWidth={sidebarWidth}
        onResizerMouseDown={handleResizerMouseDown}
        mobileOpen={mobileMenuOpen}
        onMobileClose={() => setMobileMenuOpen(false)}
      />

      {/* Main canvas */}
      <div
        id="hub-main-canvas"
        className="hub-canvas"
        style={{ marginLeft: `${sidebarWidth}px` }}
      >
        <TopBar
          user={user}
          activeModule={activeModule}
          theme={theme}
          onToggleTheme={toggleTheme}
          onMobileMenuOpen={() => setMobileMenuOpen(true)}
          onLogout={handleLogout}
          onNavigate={handleNavigate}
        />

        <main className="hub-page-content">
          {activeModule === 'overview' && (
            <OverviewModule ctx={ctx} onNavigate={handleNavigate} />
          )}
          {visitedModules.has('verification') && (
            <div hidden={activeModule !== 'verification'}>
              <VerificationModule ctx={ctx} active={activeModule === 'verification'} />
            </div>
          )}
          {visitedModules.has('workforce') && (
            <div hidden={activeModule !== 'workforce'}>
              <WorkforceModule ctx={ctx} active={activeModule === 'workforce'} />
            </div>
          )}
          {visitedModules.has('catalog') && (
            <div hidden={activeModule !== 'catalog'}>
              {ctx?.accessMode === 'OPERATIONAL'
                ? <CatalogModule ctx={ctx} active={activeModule === 'catalog'} />
                : (
                <div className="hub-card" style={{ textAlign: 'center', padding: 40 }}>
                  <Icon name="lock" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 12 }} />
                  <h3 className="hub-section-title">Catalog Unavailable</h3>
                  <p className="hub-body" style={{ marginTop: 8 }}>Product Catalog requires OPERATIONAL access mode. Current mode: {ctx?.accessMode ?? 'unknown'}.</p>
                </div>
                )}
            </div>
          )}
          {visitedModules.has('payouts') && (
            <div hidden={activeModule !== 'payouts'}>
              {ctx?.accessMode === 'OPERATIONAL'
                ? <PayoutModule ctx={ctx} active={activeModule === 'payouts'} />
                : (
                <div className="hub-card" style={{ textAlign: 'center', padding: 40 }}>
                  <Icon name="lock" size={36} style={{ color: 'var(--hub-text-muted)', marginBottom: 12 }} />
                  <h3 className="hub-section-title">Payout Management Unavailable</h3>
                  <p className="hub-body" style={{ marginTop: 8 }}>Payout management requires OPERATIONAL access mode. Current mode: {ctx?.accessMode ?? 'unknown'}.</p>
                </div>
                )}
            </div>
          )}
          {visitedModules.has('settings') && (
            <div hidden={activeModule !== 'settings'}>
              <SettingsModule ctx={ctx} onLogout={handleLogout} />
            </div>
          )}

          {/* Footer */}
          <footer style={{ marginTop: 40, paddingTop: 20, borderTop: '1px solid var(--hub-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <p className="hub-body-sm">
              © {new Date().getFullYear()} TrustNest · Store Hub Manager Portal
            </p>
            <div style={{ display: 'flex', gap: 16 }}>
              <button type="button" className="hub-body-sm" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--hub-text-muted)', padding: 0 }}>
                Support
              </button>
              <button type="button" className="hub-body-sm" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--hub-text-muted)', padding: 0 }}>
                Privacy Policy
              </button>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
