import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { sellerAPI } from '../../services/api';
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

const SELLER_TIER = {
  tier: 'Emerald',
  description: "You're in the top 3% of sellers this month. Unlock",
  highlight: 'Premium Promotions',
  remaining: 'in 12 more sales.',
  progress: 88,
  milestones: [
    { label: 'Bronze', at: 0 },
    { label: 'Silver', at: 35 },
    { label: 'Gold', at: 65 },
    { label: 'Emerald', at: 88 },
  ],
};

/* ============================================================
   Trust ring — circular progress indicator
   ============================================================ */
function TrustRing({ progress = 0, size = 56, stroke = 5, accent = 'var(--sd-primary)' }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, progress)) / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="sd-ring">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--sd-track)" strokeWidth={stroke} />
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
        className="sd-ring__progress"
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
    return (
      <div className="sd-chart-empty">
        <i className="ti ti-chart-area-line" />
        <span>No revenue recorded for this period yet.</span>
      </div>
    );
  }

  const max = chartMaxValue(rows);
  const padX = compact ? 4 : 28;
  const padY = compact ? 8 : 26;

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - (d.value / max) * (height - padY * 2);
    return [x, y];
  });
  const line = points.map(([x, y]) => `${x},${y}`).join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;
  const gradId = compact ? 'sd-area-grad-spark' : 'sd-area-grad';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={compact ? 'sd-chart sd-chart--spark' : 'sd-chart'}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(37,99,235,0.30)" />
          <stop offset="100%" stopColor="rgba(37,99,235,0)" />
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
            className="sd-chart__grid"
          />
        ))}
      <polygon points={area} fill={`url(#${gradId})`} />
      <polyline points={line} className="sd-chart__line" />
      {!compact && points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" className="sd-chart__dot" />)}
    </svg>
  );
}

/* ============================================================
   Hero revenue card — the storefront's headline metric
   ============================================================ */
function HeroRevenueCard({ amount, sparkline, changePct }) {
  const trendUp = typeof changePct === 'number' ? changePct >= 0 : null;

  return (
    <div className="sd-card sd-hero">
      <div className="sd-hero__mesh" aria-hidden="true" />
      <div className="sd-hero__info">
        <div className="sd-hero__eyebrow">
          <i className="ti ti-shield-check" />
          Verified revenue · this period
        </div>
        <p className="sd-hero__value">{amount}</p>
        {trendUp !== null && (
          <span className={`sd-hero__trend ${trendUp ? 'is-up' : 'is-down'}`}>
            <i className={`ti ${trendUp ? 'ti-trending-up' : 'ti-trending-down'}`} />
            {Math.abs(changePct).toFixed(1)}% vs last period
          </span>
        )}
      </div>
      <div className="sd-hero__spark">
        <AreaChart data={sparkline} width={320} height={96} compact />
      </div>
    </div>
  );
}

/* ============================================================
   Stat tile — compact KPI card
   ============================================================ */
function KpiCard({ kpi }) {
  return (
    <div className={`sd-card sd-kpi sd-kpi--${kpi.variant}`}>
      <div className="sd-kpi__top">
        {kpi.icon && (
          <span className="sd-kpi__icon">
            <i className={`ti ${kpi.icon}`} />
          </span>
        )}
        <span className="sd-kpi__label">{kpi.title}</span>
      </div>
      <div className="sd-kpi__bottom">
        <p className="sd-kpi__value">{kpi.value}</p>
        {typeof kpi.progress === 'number' ? (
          <TrustRing
            progress={kpi.progress}
            size={42}
            stroke={4}
            accent={kpi.variant === 'danger' ? 'var(--sd-danger)' : 'var(--sd-primary)'}
          />
        ) : null}
      </div>
      {kpi.subtitle && <p className="sd-kpi__subtitle">{kpi.subtitle}</p>}
    </div>
  );
}

/* ============================================================
   Sales overview card
   ============================================================ */
function SalesOverview({ chartData, activeFilter, onFilterChange, loading }) {
  const labels = useMemo(() => sampleChartLabels(chartData), [chartData]);

  return (
    <section className="sd-card sd-sales" aria-labelledby="sd-sales-heading">
      <div className="sd-sales__header">
        <div>
          <h3 id="sd-sales-heading" className="sd-card__title">Sales overview</h3>
          <p className="sd-card__subtitle">Completed revenue across the selected period</p>
        </div>
        <div className="sd-tabs" role="tablist" aria-label="Date range">
          {DASHBOARD_RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={activeFilter === value}
              className={`sd-tabs__btn${activeFilter === value ? ' is-active' : ''}`}
              onClick={() => onFilterChange(value)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="sd-sales__chart">
        {loading ? (
          <div className="sd-chart-empty">
            <i className="ti ti-loader-2 sd-spin" />
            <span>Loading chart…</span>
          </div>
        ) : (
          <>
            <AreaChart data={chartData} />
            <div className="sd-chart-labels">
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
   Recent activity — orders feed
   ============================================================ */
function RecentActivity({ orders, formatAmount, loading }) {
  return (
    <section className="sd-card sd-activity" aria-labelledby="sd-activity-heading">
      <div className="sd-activity__header">
        <div className="sd-activity__heading">
          <i className="ti ti-history" />
          <h2 id="sd-activity-heading" className="sd-card__title">Recent activity</h2>
        </div>
        <Link to="/seller/orders" className="sd-link">
          View all orders <i className="ti ti-arrow-right" />
        </Link>
      </div>

      <div className="sd-activity__body">
        {loading ? (
          <div className="sd-activity__empty">
            <i className="ti ti-loader-2 sd-spin" />
            <p>Loading recent orders…</p>
          </div>
        ) : !orders.length ? (
          <div className="sd-activity__empty sd-activity__empty--state">
            <i className="ti ti-package" />
            <p>No orders yet</p>
            <span>New orders will appear here as customers check out.</span>
          </div>
        ) : (
          <div className="sd-table-wrap">
            <table className="sd-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th className="sd-table__center">Status</th>
                  <th className="sd-table__right">Value</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const statusKey = String(order.status ?? '').toLowerCase().replace(/_/g, '-');
                  const buyerName = order.buyer_name ?? 'Buyer';
                  return (
                    <tr key={order.id}>
                      <td className="sd-order-ref">#{String(order.id).slice(0, 8).toUpperCase()}</td>
                      <td>
                        <div className="sd-customer-cell">
                          <div className="sd-customer-avatar" aria-hidden>
                            {initials(buyerName)}
                          </div>
                          <div>
                            <div className="sd-customer__name">{buyerName}</div>
                            <div className="sd-customer__meta">{timeAgo(order.created_at)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="sd-table__center">
                        <span className={`sd-status sd-status--${statusKey}`}>
                          {getOrderStatus(order.status).label}
                        </span>
                      </td>
                      <td className="sd-table__right sd-value-cell">
                        {formatAmount(order.seller_subtotal ?? order.total ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
    <div className="sd-card sd-quick-actions">
      <h3 className="sd-card__title sd-card__title--tight">
        <i className="ti ti-bolt" />
        Quick actions
      </h3>
      <div className="sd-qa-grid">
        {QUICK_ACTIONS.map((action) => (
          <Link key={action.label} to={action.to} className="sd-qa-link">
            <button type="button" className={`sd-qa-btn${action.isPrimary ? ' is-primary' : ''}`}>
              <span className="sd-qa-btn__icon">
                <i className={`ti ${action.icon}`} />
              </span>
              <span className="sd-qa-btn__label">{action.label}</span>
            </button>
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   Seller tier card — store health / milestone progress
   ============================================================ */
function SellerTierCard() {
  return (
    <div className="sd-card sd-tier">
      <div className="sd-tier__header">
        <div className="sd-tier__icon">
          <i className="ti ti-award" />
        </div>
        <div>
          <p className="sd-tier__eyebrow">Seller tier</p>
          <h4 className="sd-tier__title">{SELLER_TIER.tier}</h4>
        </div>
        <div className="sd-tier__ring">
          <TrustRing progress={SELLER_TIER.progress} size={50} stroke={5} accent="var(--sd-accent)" />
          <span className="sd-tier__ring-label">{SELLER_TIER.progress}%</span>
        </div>
      </div>
      <p className="sd-tier__desc">
        {SELLER_TIER.description} <strong>{SELLER_TIER.highlight}</strong> {SELLER_TIER.remaining}
      </p>
      <div className="sd-tier__track">
        <div className="sd-tier__track-fill" style={{ width: `${SELLER_TIER.progress}%` }} />
        {SELLER_TIER.milestones.map((m) => (
          <div
            key={m.label}
            className={`sd-tier__milestone${SELLER_TIER.progress >= m.at ? ' is-reached' : ''}`}
            style={{ left: `${m.at}%` }}
            title={m.label}
          />
        ))}
      </div>
      <div className="sd-tier__labels">
        {SELLER_TIER.milestones.map((m) => (
          <span key={m.label}>{m.label}</span>
        ))}
      </div>
    </div>
  );
}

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
        subtitle: 'Awaiting fulfillment',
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
    <div className="sd-dashboard">
      <style>{`
        .sd-dashboard {
          /* ---- design tokens (brand palette) ---- */
          --sd-primary: #2563EB;
          --sd-primary-dark: #1D4ED8;
          --sd-primary-tint: #EFF6FF;
          --sd-accent: #F97316;
          --sd-accent-dark: #EA6A0C;
          --sd-accent-tint: #FFF7ED;
          --sd-bg: #F8FAFC;
          --sd-card: #FFFFFF;
          --sd-border: #E7EBF0;
          --sd-track: #EEF1F5;
          --sd-text: #111827;
          --sd-text-muted: #6B7280;
          --sd-success: #16A34A;
          --sd-success-tint: #F0FDF4;
          --sd-danger: #DC2626;
          --sd-danger-tint: #FEF2F2;

          --sd-radius-sm: 10px;
          --sd-radius-md: 16px;
          --sd-radius-lg: 24px;
          --sd-shadow-sm: 0 1px 2px rgba(17,24,39,0.05);
          --sd-shadow-md: 0 10px 26px rgba(17,24,39,0.07);
          --sd-shadow-lg: 0 20px 48px rgba(37,99,235,0.12);
          --sd-font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif;
          --sd-font-body: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          --sd-font-mono: 'JetBrains Mono', 'SFMono-Regular', monospace;

          background: var(--sd-bg);
          font-family: var(--sd-font-body);
          color: var(--sd-text);
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          padding: clamp(1rem, 2vw, 1.75rem);
          border-radius: var(--sd-radius-lg);
        }
        .sd-dashboard * { box-sizing: border-box; }
        .sd-dashboard h1, .sd-dashboard h2, .sd-dashboard h3, .sd-dashboard h4 {
          font-family: var(--sd-font-display);
          margin: 0;
        }
        .sd-dashboard :focus-visible { outline: 2px solid var(--sd-primary); outline-offset: 2px; }

        /* header */
        .sd-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 0.75rem;
        }
        .sd-header__title { font-size: clamp(1.4rem, 2.2vw, 2rem); font-weight: 800; letter-spacing: -0.02em; }
        .sd-header__status {
          display: flex; align-items: center; gap: 0.5rem;
          color: var(--sd-text-muted); font-weight: 500; font-size: 0.88rem; margin-top: 0.35rem;
        }
        .sd-header__dot { width: 0.45rem; height: 0.45rem; border-radius: 50%; background: var(--sd-success); box-shadow: 0 0 0 3px var(--sd-success-tint); }
        .sd-header__dot.is-loading { background: #9CA3AF; box-shadow: 0 0 0 3px #F3F4F6; }
        .sd-header__cta {
          display: inline-flex; align-items: center; gap: 0.4rem;
          background: var(--sd-primary); color: #fff; border: none; text-decoration: none;
          padding: 0.65rem 1.1rem; border-radius: 10px; font-weight: 700; font-size: 0.88rem;
          box-shadow: 0 6px 16px rgba(37,99,235,0.24); transition: background 0.15s ease, transform 0.15s ease;
        }
        .sd-header__cta:hover { background: var(--sd-primary-dark); transform: translateY(-1px); }

        .sd-error {
          padding: 0.875rem 1rem; border-radius: var(--sd-radius-sm);
          background: var(--sd-danger-tint); border: 1px solid #e70606; color: #d70b0b; font-size: 0.9rem;
          display: flex; align-items: center; gap: 0.5rem;
        }

        /* shared card */
        .sd-card {
          position: relative;
          background: var(--sd-card);
          border: 1px solid var(--sd-border);
          border-radius: var(--sd-radius-md);
          padding: 1.5rem;
          box-shadow: var(--sd-shadow-sm);
          transition: box-shadow 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
        }
        .sd-card__title { font-size: 1.05rem; font-weight: 700; }
        .sd-card__title--tight { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 1.1rem; }
        .sd-card__title--tight i { color: var(--sd-primary); }
        .sd-card__subtitle { color: var(--sd-text-muted); font-size: 0.85rem; margin: 0.25rem 0 0; }

        /* hero revenue — signature card */
        .sd-hero {
          overflow: hidden;
          display: flex; align-items: center; justify-content: space-between; gap: 2rem; flex-wrap: wrap;
          background: linear-gradient(135deg, #FFFFFF 0%, var(--sd-primary-tint) 100%);
          border-color: #DCE6FB;
          box-shadow: var(--sd-shadow-lg);
        }
        .sd-hero__mesh {
          position: absolute; inset: -40% -20% auto auto; width: 320px; height: 320px; border-radius: 50%;
          background: radial-gradient(circle at 30% 30%, rgba(37,99,235,0.20), rgba(249,115,22,0.12) 55%, transparent 75%);
          pointer-events: none;
        }
        .sd-hero__info { position: relative; z-index: 1; }
        .sd-hero__eyebrow {
          display: flex; align-items: center; gap: 0.4rem;
          font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
          color: var(--sd-primary-dark);
        }
        .sd-hero__value {
          font-size: clamp(2rem, 4vw, 2.75rem); font-weight: 800; font-family: var(--sd-font-display);
          margin: 0.5rem 0 0.4rem; letter-spacing: -0.02em;
        }
        .sd-hero__trend {
          display: inline-flex; align-items: center; gap: 0.3rem;
          font-size: 0.82rem; font-weight: 700; padding: 0.2rem 0.65rem; border-radius: 999px;
        }
        .sd-hero__trend.is-up { color: var(--sd-success); background: var(--sd-success-tint); }
        .sd-hero__trend.is-down { color: var(--sd-danger); background: var(--sd-danger-tint); }
        .sd-hero__spark { position: relative; z-index: 1; width: 240px; flex: 1 1 200px; max-width: 320px; }

        /* KPI grid */
        .sd-kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.25rem; }
        .sd-kpi { border-left: 3px solid var(--sd-primary); }
        .sd-kpi--danger { border-left-color: var(--sd-accent); }
        .sd-kpi:hover { box-shadow: var(--sd-shadow-md); transform: translateY(-2px); }
        .sd-kpi__top { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.9rem; }
        .sd-kpi__icon {
          width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;
          border-radius: 10px; background: var(--sd-primary-tint); color: var(--sd-primary); font-size: 1rem; flex-shrink: 0;
        }
        .sd-kpi--danger .sd-kpi__icon { background: var(--sd-accent-tint); color: var(--sd-accent); }
        .sd-kpi__label { color: var(--sd-text-muted); font-size: 0.85rem; font-weight: 600; }
        .sd-kpi__bottom { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
        .sd-kpi__value { font-size: 1.85rem; font-weight: 800; font-family: var(--sd-font-display); margin: 0; }
        .sd-kpi__subtitle { color: var(--sd-text-muted); font-size: 0.8rem; margin: 0.6rem 0 0; }

        .sd-ring__progress { transition: stroke-dashoffset 0.5s ease; }

        /* sales overview */
        .sd-sales__header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.5rem; }
        .sd-tabs { display: flex; gap: 0.25rem; background: var(--sd-bg); border: 1px solid var(--sd-border); padding: 0.25rem; border-radius: 10px; overflow-x: auto; }
        .sd-tabs__btn {
          border: none; background: transparent; color: var(--sd-text-muted);
          padding: 0.4rem 0.85rem; border-radius: 8px; font-size: 0.85rem; font-weight: 600;
          cursor: pointer; transition: background 0.15s ease, color 0.15s ease; white-space: nowrap;
        }
        .sd-tabs__btn:hover:not(:disabled) { color: var(--sd-text); }
        .sd-tabs__btn.is-active { background: var(--sd-primary); color: #fff; }
        .sd-tabs__btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .sd-chart { width: 100%; height: 220px; }
        .sd-chart--spark { height: 96px; }
        .sd-chart__grid { stroke: #EEF1F5; stroke-width: 1; }
        .sd-chart__line { fill: none; stroke: var(--sd-primary); stroke-width: 2.5; }
        .sd-chart__dot { fill: var(--sd-card); stroke: var(--sd-primary); stroke-width: 2; }
        .sd-chart-empty {
          padding: 2.5rem 1rem; text-align: center; color: var(--sd-text-muted);
          display: flex; flex-direction: column; align-items: center; gap: 0.5rem; font-size: 0.88rem;
        }
        .sd-chart-empty i { font-size: 1.6rem; opacity: 0.5; }
        .sd-chart-labels { display: flex; justify-content: space-between; margin-top: 0.5rem; color: var(--sd-text-muted); font-size: 0.75rem; }
        .sd-spin { animation: sd-spin-anim 0.8s linear infinite; }
        @keyframes sd-spin-anim { to { transform: rotate(360deg); } }

        /* bottom split */
        .sd-bottom-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1.5rem; align-items: start; }
        .sd-side-stack { display: flex; flex-direction: column; gap: 1.5rem; }

        /* activity */
        .sd-activity__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 0.5rem; }
        .sd-activity__heading { display: flex; align-items: center; gap: 0.6rem; color: var(--sd-text-muted); }
        .sd-activity__heading i { color: var(--sd-primary); }
        .sd-activity__heading .sd-card__title { color: var(--sd-text); }
        .sd-link { display: inline-flex; align-items: center; gap: 0.3rem; color: var(--sd-primary); font-size: 0.85rem; font-weight: 700; text-decoration: none; }
        .sd-link:hover { color: var(--sd-primary-dark); text-decoration: underline; }
        .sd-activity__body { overflow: hidden; }
        .sd-activity__empty { padding: 2.5rem 1rem; text-align: center; color: var(--sd-text-muted); display: flex; flex-direction: column; align-items: center; gap: 0.4rem; }
        .sd-activity__empty--state i { font-size: 1.9rem; opacity: 0.45; margin-bottom: 0.2rem; }
        .sd-activity__empty--state p { font-weight: 700; color: var(--sd-text); margin: 0; }
        .sd-activity__empty--state span { font-size: 0.85rem; }

        .sd-table-wrap { overflow-x: auto; }
        .sd-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; min-width: 480px; }
        .sd-table th {
          text-align: left; color: var(--sd-text-muted); font-weight: 700; font-size: 0.72rem;
          text-transform: uppercase; letter-spacing: 0.04em; padding: 0 0.75rem 0.75rem; border-bottom: 1px solid var(--sd-border);
        }
        .sd-table td { padding: 0.85rem 0.75rem; border-bottom: 1px solid var(--sd-border); }
        .sd-table tr:last-child td { border-bottom: none; }
        .sd-table tr:hover td { background: var(--sd-bg); }
        .sd-table__center { text-align: center; }
        .sd-table__right { text-align: right; }
        .sd-order-ref { font-family: var(--sd-font-mono); color: var(--sd-text-muted); font-size: 0.8rem; }
        .sd-customer-cell { display: flex; align-items: center; gap: 0.65rem; }
        .sd-customer-avatar {
          width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: linear-gradient(135deg, var(--sd-primary), var(--sd-accent));
          color: #fff; font-weight: 700; font-size: 0.75rem;
        }
        .sd-customer__name { font-weight: 600; }
        .sd-customer__meta { color: var(--sd-text-muted); font-size: 0.78rem; }
        .sd-value-cell { font-family: var(--sd-font-mono); font-weight: 700; }

        .sd-status {
          display: inline-block; padding: 0.3rem 0.7rem; border-radius: 999px;
          font-size: 0.75rem; font-weight: 700; background: var(--sd-bg); color: var(--sd-text-muted); border: 1px solid var(--sd-border);
        }
        .sd-status--completed, .sd-status--delivered { background: var(--sd-success-tint); color: var(--sd-success); border-color: #BBF7D0; }
        .sd-status--pending, .sd-status--processing { background: var(--sd-accent-tint); color: var(--sd-accent-dark); border-color: #FED7AA; }
        .sd-status--cancelled, .sd-status--disputed { background: var(--sd-danger-tint); color: var(--sd-danger); border-color: #FECACA; }

        /* quick actions */
        .sd-qa-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; }
        .sd-qa-link { text-decoration: none; }
        .sd-qa-btn {
          width: 100%; display: flex; flex-direction: column; align-items: center; gap: 0.5rem;
          padding: 1.1rem 0.5rem; border-radius: 12px; border: 1px solid var(--sd-border);
          background: var(--sd-bg); color: var(--sd-text); cursor: pointer;
          font-family: inherit; transition: border-color 0.15s ease, transform 0.15s ease, background 0.15s ease;
        }
        .sd-qa-btn:hover { border-color: var(--sd-primary); background: var(--sd-primary-tint); transform: translateY(-2px); }
        .sd-qa-btn.is-primary { background: var(--sd-accent); border-color: var(--sd-accent); color: #fff; }
        .sd-qa-btn.is-primary:hover { background: var(--sd-accent-dark); border-color: var(--sd-accent-dark); }
        .sd-qa-btn__icon { font-size: 1.2rem; }
        .sd-qa-btn__label { font-size: 0.82rem; font-weight: 700; }

        /* tier / store health card */
        .sd-tier__header { display: flex; align-items: center; gap: 0.85rem; margin-bottom: 1rem; }
        .sd-tier__icon {
          width: 40px; height: 40px; border-radius: 10px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: var(--sd-accent-tint); color: var(--sd-accent); font-size: 1.1rem;
        }
        .sd-tier__eyebrow { color: var(--sd-text-muted); font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
        .sd-tier__title { font-size: 1.1rem; font-weight: 800; }
        .sd-tier__ring { margin-left: auto; position: relative; display: flex; align-items: center; justify-content: center; }
        .sd-tier__ring-label { position: absolute; font-size: 0.65rem; font-weight: 800; }
        .sd-tier__desc { color: var(--sd-text-muted); font-size: 0.88rem; line-height: 1.5; margin: 0 0 1.1rem; }
        .sd-tier__desc strong { color: var(--sd-text); }
        .sd-tier__track { position: relative; height: 6px; border-radius: 999px; background: var(--sd-track); margin: 0 2px; }
        .sd-tier__track-fill { height: 100%; background: linear-gradient(90deg, var(--sd-primary), var(--sd-accent)); border-radius: 999px; }
        .sd-tier__milestone {
          position: absolute; top: 50%; width: 9px; height: 9px; border-radius: 50%;
          background: var(--sd-card); border: 2px solid var(--sd-border); transform: translate(-50%, -50%);
        }
        .sd-tier__milestone.is-reached { border-color: var(--sd-primary); background: var(--sd-primary); }
        .sd-tier__labels { display: flex; justify-content: space-between; margin-top: 0.5rem; font-size: 0.7rem; color: var(--sd-text-muted); font-weight: 600; }

        /* responsive */
        @media (max-width: 960px) {
          .sd-bottom-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 700px) {
          .sd-dashboard { padding: 1.1rem; gap: 1.1rem; }
          .sd-kpi-grid { grid-template-columns: 1fr; }
          .sd-hero { flex-direction: column; align-items: flex-start; }
          .sd-hero__spark { width: 100%; max-width: none; }
          .sd-qa-grid { grid-template-columns: 1fr; }
          .sd-header { align-items: flex-start; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sd-ring__progress, .sd-kpi, .sd-qa-btn, .sd-header__cta { transition: none; }
          .sd-spin { animation: none; }
        }
      `}</style>

      <div className="sd-header">
        <div>
          <h1 className="sd-header__title">Good morning, {sellerFirstName}</h1>
          <p className="sd-header__status">
            <span className={`sd-header__dot${loading ? ' is-loading' : ''}`} />
            {loading
              ? 'Refreshing store analytics…'
              : lastFetchedAt
                ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
                : 'Store analytics unavailable'}
          </p>
        </div>
        <Link to="/seller/products" className="sd-header__cta">
          <i className="ti ti-plus" /> Add product
        </Link>
      </div>

      {error && (
        <div className="sd-error">
          <i className="ti ti-alert-circle" /> {error}
        </div>
      )}

      <HeroRevenueCard amount={grossRevenue} sparkline={chartData} changePct={revenueChangePct} />

      <div className="sd-kpi-grid">
        {loading && !dashboard
          ? Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="sd-card sd-kpi" style={{ minHeight: 120, opacity: 0.5 }}>
                <p className="sd-kpi__label">Loading…</p>
              </div>
            ))
          : kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
      </div>

      <SalesOverview chartData={chartData} activeFilter={range} onFilterChange={setRange} loading={loading} />

      <div className="sd-bottom-grid">
        <RecentActivity orders={recentOrders} formatAmount={formatAmount} loading={loading && !dashboard} />
        <div className="sd-side-stack">
          <QuickActions />
          <SellerTierCard />
        </div>
      </div>
    </div>
  );
}