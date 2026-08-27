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
  NOT_STARTED:        { icon: 'ti-circle-dashed',  tone: 'amber',   label: 'Registration not started',      action: 'Start registration' },
  INCOMPLETE:         { icon: 'ti-pencil',          tone: 'amber',   label: 'Registration incomplete',        action: 'Continue registration' },
  SUBMITTED:          { icon: 'ti-clock-hour-4',    tone: 'blue',    label: 'Application under review',       action: 'View application' },
  UNDER_REVIEW:       { icon: 'ti-shield-search',   tone: 'blue',    label: 'Application under review',       action: 'View application' },
  NEEDS_RESUBMISSION: { icon: 'ti-alert-triangle',  tone: 'red',     label: 'Resubmission required',          action: 'Fix and resubmit' },
  REJECTED:           { icon: 'ti-circle-x',        tone: 'red',     label: 'Application rejected',           action: 'View details' },
  SUSPENDED:          { icon: 'ti-lock',             tone: 'red',     label: 'Account suspended',              action: 'View details' },
};

const TONE_STYLES = {
  amber: {
    wrapper: 'border-amber-400 bg-amber-950/40',
    icon:    'text-amber-400',
    label:   'text-amber-200',
    sub:     'text-amber-400/80',
    btn:     'bg-amber-400 text-amber-950 hover:bg-amber-300',
  },
  blue: {
    wrapper: 'border-blue-400 bg-blue-950/40',
    icon:    'text-blue-400',
    label:   'text-blue-200',
    sub:     'text-blue-400/80',
    btn:     'bg-blue-400 text-blue-950 hover:bg-blue-300',
  },
  red: {
    wrapper: 'border-red-400 bg-red-950/40',
    icon:    'text-red-400',
    label:   'text-red-200',
    sub:     'text-red-400/80',
    btn:     'bg-red-400 text-white hover:bg-red-300',
  },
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
  const tone = TONE_STYLES[meta.tone];

  // Build step label list for incomplete sellers
  const STEP_NAMES = { 2: 'Business Identity', 3: 'Ownership & Authorization', 4: 'Verification & Compliance', 5: 'Payout Setup' };
  const incompleteSteps = stepStatuses
    .filter((s) => !['VERIFIED', 'COMPLETE', 'SUBMITTED', 'UNDER_REVIEW'].includes(String(s.status ?? 'NOT_STARTED').toUpperCase()))
    .map((s) => STEP_NAMES[s.step])
    .filter(Boolean);

  return (
    <div
      className={`flex flex-wrap items-start gap-4 rounded-2xl border p-5 ${tone.wrapper}`}
      role="status"
      aria-live="polite"
    >
      <span className={`mt-0.5 flex-shrink-0 text-2xl ${tone.icon}`}>
        <i className={`ti ${meta.icon}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`font-semibold text-sm ${tone.label}`}>{meta.label}</p>
        {incompleteSteps.length > 0 && (
          <p className={`mt-1 text-xs ${tone.sub}`}>
            Incomplete steps: {incompleteSteps.join(', ')}
          </p>
        )}
        {['SUBMITTED', 'UNDER_REVIEW'].includes(normalizedStatus) && (
          <p className={`mt-1 text-xs ${tone.sub}`}>
            TrustNest is reviewing your application. Selling will be enabled once all requirements are verified.
          </p>
        )}
        {normalizedStatus === 'NEEDS_RESUBMISSION' && (
          <p className={`mt-1 text-xs ${tone.sub}`}>
            One or more steps need to be corrected. Open your application to see what is required.
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => navigate(`/seller/onboarding?step=${resumeStep}`)}
        className={`flex-shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${tone.btn}`}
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
        stroke="rgba(255,255,255,0.08)"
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
          <stop offset="0%" stopColor="rgba(52,211,153,0.35)" />
          <stop offset="100%" stopColor="rgba(52,211,153,0)" />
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
          <i className="ti ti-shield-check" />
          Verified revenue, this period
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
          <p className="tn-card__subtitle">Completed revenue across the selected period</p>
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
        variant: 'default',
      },
      {
        id: 'lowStock',
        title: 'Low stock',
        value: String(metrics.lowStockProducts ?? 0),
        subtitle: 'Items at or below 5 units',
        icon: 'ti-alert-triangle',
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
  const grossRevenue = formatAmount(dashboard?.metrics?.grossRevenue ?? 0);
  const revenueChangePct = dashboard?.metrics?.revenueChangePct;

  return (
    <div className="tn-dashboard">
      <style>{`
        .tn-dashboard {
          --tn-bg: #0a1412;
          --tn-surface: #10201c;
          --tn-card: #142822;
          --tn-card-hover: #17302a;
          --tn-border: rgba(255,255,255,0.07);
          --tn-emerald: #34d399;
          --tn-emerald-dim: #1f5a47;
          --tn-gold: #f5a623;
          --tn-danger: #f87171;
          --tn-text: #f1f5f3;
          --tn-text-muted: #8fa39d;
          --tn-radius: 16px;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          color: var(--tn-text);
          display: flex;
          flex-direction: column;
          gap: 1.75rem;
        }
        .tn-dashboard * { box-sizing: border-box; }
        .tn-dashboard h1, .tn-dashboard h2, .tn-dashboard h3, .tn-dashboard h4 {
          font-family: 'Sora', 'Inter', sans-serif;
          margin: 0;
        }

        /* header */
        .tn-header__title {
          font-size: clamp(1.75rem, 2.5vw, 2.5rem);
          font-weight: 700;
          letter-spacing: -0.02em;
        }
        .tn-header__status {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          color: var(--tn-text-muted);
          font-weight: 500;
          margin-top: 0.375rem;
        }
        .tn-header__dot {
          width: 0.4rem;
          height: 0.4rem;
          border-radius: 50%;
          background: var(--tn-emerald);
        }
        .tn-header__dot.is-loading { background: #64748b; }
        .tn-error {
          padding: 0.875rem 1rem;
          border-radius: 10px;
          background: rgba(248,113,113,0.1);
          border: 1px solid rgba(248,113,113,0.25);
          color: #fca5a5;
        }

        /* shared card */
        .tn-card {
          background: var(--tn-card);
          border: 1px solid var(--tn-border);
          border-radius: var(--tn-radius);
          padding: 1.5rem;
          transition: border-color 0.2s ease, background 0.2s ease;
        }
        .tn-card__title { font-size: 1.05rem; font-weight: 600; }
        .tn-card__title--tight { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 1.1rem; }
        .tn-card__subtitle { color: var(--tn-text-muted); font-size: 0.875rem; margin: 0.25rem 0 0; }

        /* hero revenue */
        .tn-hero {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2rem;
          background: linear-gradient(135deg, var(--tn-card) 0%, var(--tn-emerald-dim) 220%);
        }
        .tn-hero__eyebrow {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          font-size: 0.8rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--tn-emerald);
        }
        .tn-hero__value {
          font-size: clamp(2rem, 4vw, 2.75rem);
          font-weight: 700;
          font-family: 'Sora', sans-serif;
          margin: 0.5rem 0 0.375rem;
          letter-spacing: -0.02em;
        }
        .tn-hero__trend { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.85rem; font-weight: 600; }
        .tn-hero__trend.is-up { color: var(--tn-emerald); }
        .tn-hero__trend.is-down { color: var(--tn-danger); }
        .tn-hero__spark { width: 220px; flex-shrink: 0; }

        /* KPI grid */
        .tn-kpi-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 1.25rem;
        }
        .tn-kpi__top { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.9rem; }
        .tn-kpi__icon {
          width: 34px; height: 34px;
          display: flex; align-items: center; justify-content: center;
          border-radius: 10px;
          background: rgba(52,211,153,0.12);
          color: var(--tn-emerald);
          font-size: 1rem;
        }
        .tn-kpi--danger .tn-kpi__icon { background: rgba(248,113,113,0.12); color: var(--tn-danger); }
        .tn-kpi__label { color: var(--tn-text-muted); font-size: 0.85rem; font-weight: 500; }
        .tn-kpi__bottom { display: flex; align-items: center; justify-content: space-between; }
        .tn-kpi__value { font-size: 1.85rem; font-weight: 700; font-family: 'Sora', sans-serif; margin: 0; }
        .tn-kpi__subtitle { color: var(--tn-text-muted); font-size: 0.8rem; margin: 0.6rem 0 0; }

        /* trust ring */
        .tn-ring__progress { transition: stroke-dashoffset 0.5s ease; }

        /* sales overview */
        .tn-sales__header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }
        .tn-tabs { display: flex; gap: 0.25rem; background: var(--tn-surface); padding: 0.25rem; border-radius: 10px; }
        .tn-tabs__btn {
          border: none; background: transparent; color: var(--tn-text-muted);
          padding: 0.4rem 0.85rem; border-radius: 8px; font-size: 0.85rem; font-weight: 600;
          cursor: pointer; transition: background 0.15s ease, color 0.15s ease;
        }
        .tn-tabs__btn:hover:not(:disabled) { color: var(--tn-text); }
        .tn-tabs__btn.is-active { background: var(--tn-emerald); color: #06231a; }
        .tn-tabs__btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .tn-chart { width: 100%; height: 220px; }
        .tn-chart--spark { height: 90px; }
        .tn-chart__grid { stroke: rgba(255,255,255,0.06); stroke-width: 1; }
        .tn-chart__line { fill: none; stroke: var(--tn-emerald); stroke-width: 2.5; }
        .tn-chart__dot { fill: var(--tn-card); stroke: var(--tn-emerald); stroke-width: 2; }
        .tn-chart-empty { padding: 3rem 1rem; text-align: center; color: var(--tn-text-muted); }
        .tn-chart-labels {
          display: flex; justify-content: space-between; margin-top: 0.5rem;
          color: var(--tn-text-muted); font-size: 0.75rem;
        }

        /* bottom split */
        .tn-bottom-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1.75rem; align-items: start; }
        .tn-side-stack { display: flex; flex-direction: column; gap: 1.75rem; }

        /* activity */
        .tn-activity__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; }
        .tn-activity__heading { display: flex; align-items: center; gap: 0.6rem; color: var(--tn-text-muted); }
        .tn-activity__heading .tn-card__title { color: var(--tn-text); }
        .tn-link { display: inline-flex; align-items: center; gap: 0.3rem; color: var(--tn-emerald); font-size: 0.85rem; font-weight: 600; text-decoration: none; }
        .tn-link:hover { text-decoration: underline; }
        .tn-activity__body { overflow-x: auto; }
        .tn-activity__empty { padding: 2rem 1rem; text-align: center; color: var(--tn-text-muted); }
        .tn-activity__empty--state { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }
        .tn-activity__empty--state i { font-size: 1.75rem; opacity: 0.5; }

        .tn-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
        .tn-table th {
          text-align: left; color: var(--tn-text-muted); font-weight: 600; font-size: 0.75rem;
          text-transform: uppercase; letter-spacing: 0.04em; padding: 0 0.75rem 0.75rem;
          border-bottom: 1px solid var(--tn-border);
        }
        .tn-table td { padding: 0.85rem 0.75rem; border-bottom: 1px solid var(--tn-border); }
        .tn-table tr:last-child td { border-bottom: none; }
        .tn-table__center { text-align: center; }
        .tn-table__right { text-align: right; }
        .tn-order-ref { font-family: 'JetBrains Mono', monospace; color: var(--tn-text-muted); font-size: 0.8rem; }
        .tn-customer-cell { display: flex; align-items: center; gap: 0.65rem; }
        .tn-customer-avatar {
          width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: var(--tn-emerald); color: #06231a; font-weight: 700; font-size: 0.75rem;
        }
        .tn-customer__name { font-weight: 600; }
        .tn-customer__meta { color: var(--tn-text-muted); font-size: 0.78rem; }
        .tn-value-cell { font-family: 'JetBrains Mono', monospace; font-weight: 600; }

        .tn-status {
          display: inline-block; padding: 0.3rem 0.7rem; border-radius: 999px;
          font-size: 0.75rem; font-weight: 600; background: rgba(148,163,184,0.15); color: #cbd5e1;
        }
        .tn-status--completed, .tn-status--delivered { background: rgba(52,211,153,0.15); color: var(--tn-emerald); }
        .tn-status--pending, .tn-status--processing { background: rgba(245,166,35,0.15); color: var(--tn-gold); }
        .tn-status--cancelled, .tn-status--disputed { background: rgba(248,113,113,0.15); color: var(--tn-danger); }

        /* quick actions */
        .tn-qa-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; }
        .tn-qa-link { text-decoration: none; }
        .tn-qa-btn {
          width: 100%; display: flex; flex-direction: column; align-items: center; gap: 0.5rem;
          padding: 1.1rem 0.5rem; border-radius: 12px; border: 1px solid var(--tn-border);
          background: var(--tn-surface); color: var(--tn-text); cursor: pointer;
          font-family: inherit; transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .tn-qa-btn:hover { border-color: var(--tn-emerald); transform: translateY(-2px); }
        .tn-qa-btn.is-primary { background: var(--tn-gold); border-color: var(--tn-gold); color: #2b1a04; }
        .tn-qa-btn__icon { font-size: 1.2rem; }
        .tn-qa-btn__label { font-size: 0.82rem; font-weight: 600; }

        /* tier card */
        .tn-tier__header { display: flex; align-items: center; gap: 0.85rem; margin-bottom: 1rem; }
        .tn-tier__icon {
          width: 40px; height: 40px; border-radius: 10px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: rgba(245,166,35,0.15); color: var(--tn-gold); font-size: 1.1rem;
        }
        .tn-tier__eyebrow { color: var(--tn-text-muted); font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
        .tn-tier__title { font-size: 1.15rem; font-weight: 700; }
        .tn-tier__ring { margin-left: auto; position: relative; display: flex; align-items: center; justify-content: center; }
        .tn-tier__ring-label { position: absolute; font-size: 0.65rem; font-weight: 700; }
        .tn-tier__desc { color: var(--tn-text-muted); font-size: 0.88rem; line-height: 1.5; margin: 0 0 1rem; }
        .tn-tier__desc strong { color: var(--tn-text); }
        .tn-tier__bar { height: 6px; border-radius: 999px; background: var(--tn-surface); overflow: hidden; }
        .tn-tier__bar-fill { height: 100%; background: var(--tn-gold); border-radius: 999px; }

        /* responsive */
        @media (max-width: 960px) {
          .tn-bottom-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 700px) {
          .tn-kpi-grid { grid-template-columns: 1fr; }
          .tn-hero { flex-direction: column; align-items: flex-start; }
          .tn-hero__spark { width: 100%; }
          .tn-qa-grid { grid-template-columns: 1fr; }
        }
        @media (prefers-reduced-motion: reduce) {
          .tn-ring__progress, .tn-qa-btn { transition: none; }
        }
      `}</style>

      <div>
        <h1 className="tn-header__title">{getGreeting()}, {sellerFirstName}</h1>
        <p className="tn-header__status">
          <span className={`tn-header__dot${loading ? ' is-loading' : ''}`} />
          {loading
            ? 'Refreshing store analytics…'
            : lastFetchedAt
              ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
              : 'Store analytics unavailable'}
        </p>
      </div>

      {error && <div className="tn-error">{error}</div>}

      <HeroRevenueCard amount={grossRevenue} sparkline={chartData} changePct={revenueChangePct} />

      <div className="tn-kpi-grid">
        {loading && !dashboard
          ? Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="tn-card tn-kpi" style={{ minHeight: 120, opacity: 0.5 }}>
                <p className="tn-kpi__label">Loading…</p>
              </div>
            ))
          : kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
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

