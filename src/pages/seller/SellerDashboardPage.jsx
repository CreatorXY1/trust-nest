import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { sellerAPI, sellerOnboardingAPI } from '../../services/api';
import {
  DASHBOARD_RANGE_OPTIONS,
  chartMaxValue,
  formatSellerAmount,
  normalizeChartRows,
  sampleChartLabels,
} from '../../utils/sellerDashboard';
import { getOrderStatus, initials, timeAgo } from '../../utils/formatters';

const QUICK_ACTIONS = [
  { label: 'Add product', icon: 'ti-plus', to: '/seller/products', isPrimary: true },
  { label: 'Orders', icon: 'ti-shopping-cart', to: '/seller/orders' },
  { label: 'Inventory', icon: 'ti-box', to: '/seller/inventory' },
  { label: 'Support', icon: 'ti-mail', to: '/seller/messages' },
];

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/* ============================================================
   Onboarding status banner — shown when seller is not yet
   approved to sell (incomplete, submitted, needs resubmission)
   ============================================================ */
const STATUS_META = {
  NOT_STARTED: { icon: 'ti-circle-dashed', tone: 'amber', label: 'Registration not started', action: 'Start registration' },
  INCOMPLETE: { icon: 'ti-pencil', tone: 'amber', label: 'Registration incomplete', action: 'Continue registration' },
  SUBMITTED: { icon: 'ti-clock-hour-4', tone: 'blue', label: 'Application under review', action: 'View application' },
  UNDER_REVIEW: { icon: 'ti-shield-search', tone: 'blue', label: 'Application under review', action: 'View application' },
  NEEDS_RESUBMISSION: { icon: 'ti-alert-triangle', tone: 'red', label: 'Resubmission required', action: 'Fix and resubmit' },
  REJECTED: { icon: 'ti-circle-x', tone: 'red', label: 'Application rejected', action: 'View details' },
  SUSPENDED: { icon: 'ti-lock', tone: 'red', label: 'Account suspended', action: 'View details' },
};

function OnboardingStatusBanner({ onboarding }) {
  const navigate = useNavigate();
  if (!onboarding) return null;

  // Derive an overall status — if the seller is already activated, hide the banner
  const overallStatus = onboarding.overallStatus ?? onboarding.status ?? '';
  const canSell = onboarding.canSell ?? onboarding.seller_can_sell ?? false;
  if (canSell || String(overallStatus).toUpperCase() === 'SELLER_ACTIVATED') return null;

  // Determine which step needs attention (first non-verified step)
  const stepStatuses = [
    { step: 2, status: onboarding.businessStatus },
    { step: 3, status: onboarding.ownershipStatus },
    { step: 4, status: onboarding.complianceStatus },
    { step: 5, status: onboarding.payoutStatus },
  ];
  const needsAttention = stepStatuses.find(
    (s) => ['NOT_STARTED', 'NEEDS_RESUBMISSION', 'REJECTED'].includes(String(s.status ?? 'NOT_STARTED').toUpperCase())
  );
  const resumeStep = needsAttention?.step ?? 2;

  // Map overall status to display meta
  const normalizedStatus = String(overallStatus).toUpperCase();
  const meta = STATUS_META[normalizedStatus] ?? STATUS_META.INCOMPLETE;
  // Build step label list for incomplete sellers
  const STEP_NAMES = { 2: 'Business Identity', 3: 'Ownership & Authorization', 4: 'Verification & Compliance', 5: 'Payout Setup' };
  const incompleteSteps = stepStatuses
    .filter((s) => !['VERIFIED', 'COMPLETE', 'SUBMITTED', 'UNDER_REVIEW'].includes(String(s.status ?? 'NOT_STARTED').toUpperCase()))
    .map((s) => STEP_NAMES[s.step])
    .filter(Boolean);

  return (
    <div
      className={`tn-onboarding tn-onboarding--${meta.tone}`}
      role="status"
      aria-live="polite"
    >
      <span className="tn-onboarding__icon">
        <i className={`ti ${meta.icon}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="tn-onboarding__label">{meta.label}</p>
        {incompleteSteps.length > 0 && (
          <p className="tn-onboarding__sub">
            Incomplete steps: {incompleteSteps.join(', ')}
          </p>
        )}
        {['SUBMITTED', 'UNDER_REVIEW'].includes(normalizedStatus) && (
          <p className="tn-onboarding__sub">
            Home Essential & Tools Portal is reviewing your application. Selling will be enabled once all requirements are verified.
          </p>
        )}
        {normalizedStatus === 'NEEDS_RESUBMISSION' && (
          <p className="tn-onboarding__sub">
            One or more steps need to be corrected. Open your application to see what is required.
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => navigate(`/seller/onboarding?step=${resumeStep}`)}
        className="tn-onboarding__btn"
      >
        {meta.action}
        <i className="ti ti-arrow-right ml-1" />
      </button>
    </div>
  );
}

/* ============================================================
   Trust ring — signature circular progress indicator
   ============================================================ */
function TrustRing({ progress = 0, size = 56, stroke = 5, accent = 'var(--tn-emerald)' }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, progress)) / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="tn-ring">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--sv-border, rgba(255,255,255,0.08))"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={accent}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="tn-ring__progress"
      />
    </svg>
  );
}

/* ============================================================
   Revenue area chart
   ============================================================ */
function AreaChart({ data, width = 1000, height = 220, compact = false }) {
  const rows = normalizeChartRows(data);

  if (!rows.length) {
    return <div className="tn-chart-empty">No revenue data for this period yet.</div>;
  }

  const max = chartMaxValue(rows);
  const padX = compact ? 6 : 28;
  const padY = compact ? 10 : 26;

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - (d.value / max) * (height - padY * 2);
    return [x, y];
  });
  const line = points.map(([x, y]) => `${x},${y}`).join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;
  const gradId = compact ? 'tn-area-grad-spark' : 'tn-area-grad';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={compact ? 'tn-chart tn-chart--spark' : 'tn-chart'}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--chart-teal)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--chart-teal)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {!compact &&
        [0.25, 0.5, 0.75].map((pct) => (
          <line
            key={pct}
            x1={padX}
            y1={height - padY - pct * (height - padY * 2)}
            x2={width - padX}
            y2={height - padY - pct * (height - padY * 2)}
            className="tn-chart__grid"
          />
        ))}
      <polygon points={area} fill={`url(#${gradId})`} />
      <polyline points={line} className="tn-chart__line" />
      {!compact &&
        points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" className="tn-chart__dot" />)}
    </svg>
  );
}

/* ============================================================
   Hero revenue card
   ============================================================ */
function HeroRevenueCard({ amount, sparkline, changePct }) {
  const trendUp = typeof changePct === 'number' ? changePct >= 0 : null;

  return (
    <div className="tn-card tn-hero">
      <div className="tn-hero__info">
        <div className="tn-hero__eyebrow">
          <i className="ti ti-wallet" />
          Released revenue
        </div>
        <p className="tn-hero__value">{amount}</p>
        {trendUp !== null && (
          <span className={`tn-hero__trend ${trendUp ? 'is-up' : 'is-down'}`}>
            <i className={`ti ${trendUp ? 'ti-trending-up' : 'ti-trending-down'}`} />
            {Math.abs(changePct).toFixed(1)}% vs last period
          </span>
        )}
      </div>
      <div className="tn-hero__spark">
        <AreaChart data={sparkline} width={320} height={90} compact />
      </div>
    </div>
  );
}

/* ============================================================
   Secondary KPI card
   ============================================================ */
function KpiCard({ kpi }) {
  return (
    <div className={`tn-card tn-kpi tn-kpi--${kpi.variant}`}>
      <div className="tn-kpi__top">
        {kpi.icon && (
          <span className="tn-kpi__icon">
            <i className={`ti ${kpi.icon}`} />
          </span>
        )}
        <span className="tn-kpi__label">{kpi.title}</span>
      </div>
      <div className="tn-kpi__bottom">
        <p className="tn-kpi__value">{kpi.value}</p>
        {typeof kpi.progress === 'number' ? (
          <TrustRing progress={kpi.progress} size={44} stroke={4} />
        ) : null}
      </div>
      {kpi.subtitle && <p className="tn-kpi__subtitle">{kpi.subtitle}</p>}
    </div>
  );
}

/* ============================================================
   Sales overview card
   ============================================================ */
function SalesOverview({ chartData, activeFilter, onFilterChange, loading }) {
  const labels = useMemo(() => sampleChartLabels(chartData), [chartData]);

  return (
    <section className="tn-card tn-sales" aria-labelledby="tn-sales-heading">
      <div className="tn-sales__header">
        <div>
          <h3 id="tn-sales-heading" className="tn-card__title">Sales overview</h3>
          <p className="tn-card__subtitle">Revenue released to the seller across the selected period</p>
        </div>
        <div className="tn-tabs" role="tablist" aria-label="Date range">
          {DASHBOARD_RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={activeFilter === value}
              className={`tn-tabs__btn${activeFilter === value ? ' is-active' : ''}`}
              onClick={() => onFilterChange(value)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="tn-sales__chart">
        {loading ? (
          <div className="tn-chart-empty">Loading chart…</div>
        ) : (
          <>
            <AreaChart data={chartData} />
            <div className="tn-chart-labels">
              {labels.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ============================================================
   Recent activity
   ============================================================ */
function RecentActivity({ orders, formatAmount, loading }) {
  return (
    <section className="tn-card tn-activity" aria-labelledby="tn-activity-heading">
      <div className="tn-activity__header">
        <div className="tn-activity__heading">
          <i className="ti ti-history" />
          <h2 id="tn-activity-heading" className="tn-card__title">Recent activity</h2>
        </div>
        <Link to="/seller/orders" className="tn-link">
          View orders <i className="ti ti-arrow-right" />
        </Link>
      </div>

      <div className="tn-activity__body">
        {loading ? (
          <p className="tn-activity__empty">Loading recent orders…</p>
        ) : !orders.length ? (
          <div className="tn-activity__empty tn-activity__empty--state">
            <i className="ti ti-package" />
            <p>No orders yet. New orders will appear here.</p>
          </div>
        ) : (
          <table className="tn-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th className="tn-table__center">Status</th>
                <th className="tn-table__right">Value</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const statusKey = String(order.status ?? '').toLowerCase().replace(/_/g, '-');
                const buyerName = order.buyer_name ?? 'Buyer';
                return (
                  <tr key={order.id}>
                    <td className="tn-order-ref">#{String(order.id).slice(0, 8).toUpperCase()}</td>
                    <td>
                      <div className="tn-customer-cell">
                        <div className="tn-customer-avatar" aria-hidden>
                          {initials(buyerName)}
                        </div>
                        <div>
                          <div className="tn-customer__name">{buyerName}</div>
                          <div className="tn-customer__meta">{timeAgo(order.created_at)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="tn-table__center">
                      <span className={`tn-status tn-status--${statusKey}`}>
                        {getOrderStatus(order.status).label}
                      </span>
                    </td>
                    <td className="tn-table__right tn-value-cell">
                      {formatAmount(order.seller_subtotal ?? order.total ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/* ============================================================
   Quick actions
   ============================================================ */
function QuickActions() {
  return (
    <div className="tn-card tn-quick-actions">
      <h3 className="tn-card__title tn-card__title--tight">
        <i className="ti ti-bolt" />
        Quick actions
      </h3>
      <div className="tn-qa-grid">
        {QUICK_ACTIONS.map((action) => (
          <Link key={action.label} to={action.to} className="tn-qa-link">
            <button type="button" className={`tn-qa-btn${action.isPrimary ? ' is-primary' : ''}`}>
              <span className="tn-qa-btn__icon">
                <i className={`ti ${action.icon}`} />
              </span>
              <span className="tn-qa-btn__label">{action.label}</span>
            </button>
          </Link>
        ))}
      </div>
    </div>
  );
}

/* SellerTierCard removed — was displaying hardcoded mock data (Emerald tier, 88%) */

/* ============================================================
   Page
   ============================================================ */
export default function SellerDashboardPage() {
  const { user } = useAuth();
  const sellerFirstName = (user?.name ?? user?.email ?? 'Seller').split(' ')[0];
  const currencyCode = user?.preferred_currency ?? user?.preferredCurrency ?? 'PHP';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [range, setRange] = useState(14);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [onboarding, setOnboarding] = useState(null);

  const formatAmount = useCallback(
    (amount) => formatSellerAmount(amount, currencyCode),
    [currencyCode],
  );

  const loadDashboard = useCallback(async (selectedRange) => {
    setLoading(true);
    setError('');
    try {
      const data = await sellerAPI.dashboard({ range: selectedRange });
      setDashboard(data);
      setLastFetchedAt(new Date());
    } catch (e) {
      setError(e.message ?? 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(range);
  }, [loadDashboard, range]);

  // Load onboarding status to power the banner
  useEffect(() => {
    let mounted = true;
    sellerOnboardingAPI.get()
      .then((result) => { if (mounted) setOnboarding(result?.onboarding ?? null); })
      .catch(() => { /* non-critical — banner simply won't show */ })
    return () => { mounted = false; };
  }, []);

  const kpis = useMemo(() => {
    const metrics = dashboard?.metrics ?? {};
    const totalProducts = Number(metrics.totalProducts ?? 0);
    const activeProducts = Number(metrics.activeProducts ?? 0);
    const progress = totalProducts > 0 ? Math.round((activeProducts / totalProducts) * 100) : 0;

    return [
      {
        id: 'orders',
        title: 'Active orders',
        value: String(metrics.activeOrders ?? 0),
        icon: 'ti-shopping-cart',
        progress: 0,
        variant: 'default',
      },
      {
        id: 'lowStock',
        title: 'Low stock',
        value: String(metrics.lowStockProducts ?? 0),
        subtitle: 'Items at or below 5 units',
        icon: 'ti-alert-triangle',
        progress: 0,
        variant: 'danger',
      },
      {
        id: 'liveProducts',
        title: 'Live products',
        value: String(activeProducts),
        subtitle: `${activeProducts} of ${totalProducts} products active`,
        progress,
        icon: 'ti-box',
        variant: 'default',
      },
    ];
  }, [dashboard]);

  const chartData = dashboard?.charts?.revenueByDay ?? [];
  const recentOrders = dashboard?.recentOrders ?? [];
  const releasedRevenue = formatAmount(dashboard?.metrics?.releasedRevenue ?? 0);
  const revenueChangePct = dashboard?.metrics?.revenueChangePct;

  return (
    <div className="tn-dashboard">
      <style>{`
        /* Dashboard tokens — inherit from SellerLayout :root / [data-seller-theme] */
        .tn-dashboard {
          --tn-accent:      var(--sv-accent, #4F46E5);
          --tn-accent-pale: var(--sv-accent-pale, rgba(79,70,229,0.08));
          --tn-card:        var(--sv-bg-card, #FFFFFF);
          --tn-surface:     var(--sv-surface, #FFFFFF);
          --tn-border:      var(--sv-border, #E2E8F0);
          --tn-text:        var(--sv-text, #0F172A);
          --tn-text-muted:  var(--sv-muted, #475569);
          --tn-radius:      14px;
          --tn-emerald:     var(--success, #047857);
          --tn-chart:       var(--chart-teal);
          --tn-gold:        var(--sv-warn, #D97706);
          --tn-danger:      var(--sv-danger, #DC2626);
          font-family: var(--font-body, 'Inter', sans-serif);
          color: var(--tn-text);
          display: flex; flex-direction: column; gap: 1.75rem;
        }
        .tn-dashboard * { box-sizing: border-box; }
        .tn-dashboard h1,.tn-dashboard h2,.tn-dashboard h3,.tn-dashboard h4 { font-family: var(--font-display,'Space Grotesk','Inter',sans-serif); margin:0; }
        .tn-onboarding { display:flex; flex-wrap:wrap; align-items:flex-start; gap:1rem; border:1px solid; border-radius:1rem; padding:1.25rem; }
        .tn-onboarding--amber { background:var(--sv-btn-danger-bg); border-color:var(--sv-btn-danger-border); }
        .tn-onboarding--blue { background:var(--sv-accent-pale); border-color:var(--sv-border-bright); }
        .tn-onboarding--red { background:var(--sv-btn-danger-bg); border-color:var(--sv-btn-danger-border); }
        .tn-onboarding__icon { flex-shrink:0; color:var(--sv-danger); font-size:1.5rem; }
        .tn-onboarding--blue .tn-onboarding__icon { color:var(--sv-accent); }
        .tn-onboarding--red .tn-onboarding__icon { color:var(--sv-danger); }
        .tn-onboarding__label { margin:0; color:var(--sv-text); font-size:.875rem; font-weight:700; }
        .tn-onboarding__sub { margin:.25rem 0 0; color:var(--sv-muted); font-size:.75rem; }
        .tn-onboarding__btn { flex-shrink:0; border:0; border-radius:10px; padding:.5rem 1rem; background:var(--sv-danger); color:#fff; font-size:.75rem; font-weight:700; cursor:pointer; }
        .tn-onboarding--blue .tn-onboarding__btn { background:var(--sv-accent); }
        .tn-onboarding--red .tn-onboarding__btn { background:var(--sv-danger); }
        .tn-header__title { font-size:clamp(1.6rem,2.5vw,2.25rem); font-weight:700; letter-spacing:-0.02em; color:var(--tn-text); }
        .tn-header__status { display:flex; align-items:center; gap:.5rem; color:var(--tn-text-muted); font-weight:500; margin-top:.375rem; font-size:.875rem; }
        .tn-header__dot { width:.45rem; height:.45rem; border-radius:50%; background:var(--tn-emerald); }
        .tn-header__dot.is-loading { background:var(--sv-dim,#64748B); }
        .tn-error { padding:.875rem 1rem; border-radius:10px; background:var(--status-danger-bg); border:1px solid var(--status-danger-border); color:var(--status-danger); }
        .tn-card { background:var(--tn-card); border:1px solid var(--tn-border); border-radius:var(--tn-radius); padding:1.5rem; box-shadow:var(--md-shadow-card); transition:border-color .2s,background .2s,box-shadow .2s; }
        .tn-card__title { font-size:1rem; font-weight:700; color:var(--tn-text); }
        .tn-card__title--tight { display:flex; align-items:center; gap:.5rem; margin-bottom:1.1rem; }
        .tn-card__subtitle { color:var(--tn-text-muted); font-size:.875rem; margin:.25rem 0 0; }
        .tn-hero { display:flex; align-items:center; justify-content:space-between; gap:2rem; background:var(--tn-card); position:relative; overflow:hidden; }
        .tn-hero::after { content:''; position:absolute; inset:0; background:linear-gradient(135deg,transparent 50%,rgba(79,70,229,0.04)); pointer-events:none; }
        .tn-hero__eyebrow { display:flex; align-items:center; gap:.4rem; font-size:.75rem; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--tn-emerald); }
        .tn-hero__value { font-size:clamp(2rem,4vw,2.75rem); font-weight:700; margin:.5rem 0 .375rem; letter-spacing:-0.02em; color:var(--tn-text); }
        .tn-hero__trend { display:inline-flex; align-items:center; gap:.3rem; font-size:.85rem; font-weight:600; }
        .tn-hero__trend.is-up { color:var(--tn-emerald); }
        .tn-hero__trend.is-down { color:var(--tn-danger); }
        .tn-hero__spark { width:220px; flex-shrink:0; }
        .tn-kpi-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:1.25rem; }
        .tn-kpi__top { display:flex; align-items:center; gap:.6rem; margin-bottom:.9rem; }
        .tn-kpi__icon { width:34px; height:34px; display:flex; align-items:center; justify-content:center; border-radius:10px; background:var(--tn-accent-pale); color:var(--tn-accent); font-size:1rem; }
        .tn-kpi--danger .tn-kpi__icon { background:rgba(220,38,38,0.10); color:var(--tn-danger); }
        .tn-kpi__label { color:var(--tn-text-muted); font-size:.85rem; font-weight:500; }
        .tn-kpi__bottom { display:flex; align-items:center; justify-content:space-between; }
        .tn-kpi__value { font-size:1.85rem; font-weight:700; margin:0; color:var(--tn-text); }
        .tn-kpi__subtitle { color:var(--tn-text-muted); font-size:.8rem; margin:.6rem 0 0; }
        .tn-ring__progress { transition:stroke-dashoffset .5s ease; }
        .tn-sales__header { display:flex; align-items:flex-start; justify-content:space-between; flex-wrap:wrap; gap:1rem; margin-bottom:1.5rem; }
        .tn-tabs { display:flex; gap:.25rem; background:var(--sv-surface-soft,#F1F5F9); border:1px solid var(--sv-border,#E2E8F0); padding:.25rem; border-radius:10px; }
        .tn-tabs__btn { border:none; background:transparent; color:var(--tn-text-muted); padding:.4rem .85rem; border-radius:8px; font-size:.85rem; font-weight:600; cursor:pointer; transition:background .15s,color .15s; }
        .tn-tabs__btn:hover:not(:disabled) { color:var(--tn-text); background:rgba(79,70,229,0.06); }
        .tn-tabs__btn.is-active { background:var(--tn-accent); color:#FFFFFF; }
        .tn-tabs__btn:disabled { opacity:.5; cursor:not-allowed; }
        .tn-chart { width:100%; height:220px; }
        .tn-chart--spark { height:90px; }
        .tn-chart__grid { stroke:var(--tn-border,#E2E8F0); stroke-width:1; }
        .tn-chart__line { fill:none; stroke:var(--tn-chart); stroke-width:2.5; stroke-linecap:round; stroke-linejoin:round; }
        .tn-chart__dot { fill:var(--tn-card); stroke:var(--tn-chart); stroke-width:2; }
        .tn-chart-empty { padding:3rem 1rem; text-align:center; color:var(--tn-text-muted); font-size:.9rem; }
        .tn-chart-labels { display:flex; justify-content:space-between; margin-top:.5rem; color:var(--tn-text-muted); font-size:.75rem; }
        .tn-bottom-grid { display:grid; grid-template-columns:2fr 1fr; gap:1.75rem; align-items:start; }
        .tn-side-stack { display:flex; flex-direction:column; gap:1.75rem; }
        .tn-activity__header { display:flex; align-items:center; justify-content:space-between; margin-bottom:1.25rem; }
        .tn-activity__heading { display:flex; align-items:center; gap:.6rem; color:var(--tn-text-muted); }
        .tn-activity__heading .tn-card__title { color:var(--tn-text); }
        .tn-link { display:inline-flex; align-items:center; gap:.3rem; color:var(--tn-text); font-size:.85rem; font-weight:600; text-decoration:none; }
        .tn-link:hover { color:var(--tn-accent); text-decoration:underline; }
        .tn-activity__body { overflow-x:auto; }
        .tn-activity__empty { padding:2rem 1rem; text-align:center; color:var(--tn-text-muted); font-size:.9rem; }
        .tn-activity__empty--state { display:flex; flex-direction:column; align-items:center; gap:.5rem; }
        .tn-activity__empty--state i { font-size:1.75rem; opacity:.4; }
        .tn-table { width:100%; border-collapse:collapse; font-size:.9rem; }
        .tn-table th { text-align:left; color:var(--tn-text-muted); font-weight:700; font-size:.72rem; text-transform:uppercase; letter-spacing:.06em; padding:0 .75rem .75rem; border-bottom:1px solid var(--tn-border); }
        .tn-table td { padding:.85rem .75rem; border-bottom:1px solid var(--tn-border); }
        .tn-table tr:last-child td { border-bottom:none; }
        .tn-table tr:hover td { background:var(--sv-row-hover,#F1F5F9); }
        .tn-table__center { text-align:center; }
        .tn-table__right { text-align:right; }
        .tn-order-ref { font-family:var(--font-mono,monospace); color:var(--tn-text-muted); font-size:.8rem; }
        .tn-customer-cell { display:flex; align-items:center; gap:.65rem; }
        .tn-customer-avatar { width:32px; height:32px; border-radius:50%; flex-shrink:0; display:flex; align-items:center; justify-content:center; background:var(--tn-accent-pale); color:var(--tn-accent); font-weight:700; font-size:.75rem; }
        .tn-customer__name { font-weight:600; color:var(--tn-text); }
        .tn-customer__meta { color:var(--tn-text-muted); font-size:.78rem; }
        .tn-value-cell { font-family:var(--font-mono,monospace); font-weight:700; color:var(--sv-money,var(--tn-emerald)); }
        .tn-status { display:inline-block; padding:.25rem .65rem; border-radius:999px; font-size:.72rem; font-weight:700; background:var(--status-neutral-bg); color:var(--status-neutral); }
        .tn-status--completed,.tn-status--delivered { background:var(--status-success-bg); color:var(--status-success); }
        .tn-status--pending,.tn-status--processing,.tn-status--payment-held,.tn-status--confirmed { background:var(--tn-accent-pale); color:var(--tn-accent); }
        .tn-status--cancelled,.tn-status--disputed { background:var(--status-danger-bg); color:var(--status-danger); }
        .tn-qa-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:.75rem; }
        .tn-qa-link { text-decoration:none; }
        .tn-qa-btn { width:100%; display:flex; flex-direction:column; align-items:center; gap:.5rem; padding:1.1rem .5rem; border-radius:12px; border:1px solid var(--tn-border); background:var(--tn-card); color:var(--tn-text); cursor:pointer; font-family:inherit; transition:border-color .15s,transform .15s,box-shadow .15s; }
        .tn-qa-btn:hover { border-color:var(--tn-accent); transform:translateY(-2px); box-shadow:0 4px 12px rgba(79,70,229,0.14); }
        .tn-qa-btn.is-primary { background:var(--tn-accent); border-color:var(--tn-accent); color:#FFFFFF; }
        .tn-qa-btn__icon { font-size:1.2rem; }
        .tn-qa-btn__label { font-size:.82rem; font-weight:600; }
        @media (max-width:960px) { .tn-bottom-grid { grid-template-columns:1fr; } }
        @media (max-width:700px) { .tn-kpi-grid { grid-template-columns:1fr 1fr; } .tn-hero { flex-direction:column; align-items:flex-start; } .tn-hero__spark { width:100%; } .tn-qa-grid { grid-template-columns:1fr; } }
        @media (max-width:480px) { .tn-kpi-grid { grid-template-columns:1fr; } }
        @media (prefers-reduced-motion:reduce) { .tn-ring__progress,.tn-qa-btn { transition:none; } }
      `}</style>

      <header className="tn-dashboard__header">
        <h1 className="tn-header__title">{getGreeting()}, {sellerFirstName}</h1>
        <p className="tn-header__status">
          <span className={`tn-header__dot${loading ? ' is-loading' : ''}`} />
          {loading
            ? 'Refreshing store analytics…'
            : lastFetchedAt
              ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
              : 'Store analytics unavailable'}
        </p>
      </header>

      {error && <div className="tn-error">{error}</div>}

      <div className="tn-dashboard__metrics">
        <HeroRevenueCard amount={releasedRevenue} sparkline={chartData} changePct={revenueChangePct} />
        <div className="tn-kpi-grid">
          {loading && !dashboard
            ? Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="tn-card tn-kpi" style={{ minHeight: 120, opacity: 0.5 }}>
                <p className="tn-kpi__label">Loading…</p>
              </div>
            ))
            : kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
        </div>
      </div>

      <SalesOverview chartData={chartData} activeFilter={range} onFilterChange={setRange} loading={loading} />

      <OnboardingStatusBanner onboarding={onboarding} />

      <div className="tn-bottom-grid">
        <RecentActivity orders={recentOrders} formatAmount={formatAmount} loading={loading && !dashboard} />
        <div className="tn-side-stack">
          <QuickActions />
        </div>
      </div>
    </div>
  );
}

