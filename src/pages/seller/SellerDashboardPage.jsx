import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { sellerAPI } from '../../services/api';
import {
  DASHBOARD_RANGE_OPTIONS,
  buildRevenueSummary,
  chartMaxValue,
  formatSellerAmount,
  normalizeChartRows,
  sampleChartLabels,
} from '../../utils/sellerDashboard';
import { getOrderStatus, initials, timeAgo } from '../../utils/formatters';
import './styles/seller-dashboard.css';

/* ============================================================
   Icon set — inline SVGs so rendering never depends on an
   external icon font being loaded on this page.
   ============================================================ */
const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

const IconRevenue = (p) => (
  <svg {...iconProps} {...p}><path d="M3 17l5-5 4 4 8-9" /><path d="M14 7h7v7" /></svg>
);
const IconCart = (p) => (
  <svg {...iconProps} {...p}><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /><path d="M2.5 3h2.2l2 12.4a2 2 0 0 0 2 1.6h8a2 2 0 0 0 2-1.6L21 7H6" /></svg>
);
const IconBox = (p) => (
  <svg {...iconProps} {...p}><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></svg>
);
const IconAlert = (p) => (
  <svg {...iconProps} {...p}><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v4" /><circle cx="12" cy="17.5" r="0.9" fill="currentColor" stroke="none" /></svg>
);
const IconActivity = (p) => (
  <svg {...iconProps} {...p}><path d="M2.5 12h4l2.5-7 4 14 2.5-7h6.5" /></svg>
);
const IconBolt = (p) => (
  <svg {...iconProps} {...p}><path d="M12.5 2.5L4 14h6l-1 7.5L20 10h-6l-1.5-7.5z" /></svg>
);
const IconMail = (p) => (
  <svg {...iconProps} {...p}><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M3.5 6.5l8.5 6.5 8.5-6.5" /></svg>
);
const IconAward = (p) => (
  <svg {...iconProps} {...p}><circle cx="12" cy="8.5" r="5.5" /><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5" /></svg>
);
const IconTrophy = (p) => (
  <svg {...iconProps} {...p}><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 5H4.5A2.5 2.5 0 0 0 7 8.5" /><path d="M16 5h3.5A2.5 2.5 0 0 1 17 8.5" /><path d="M10 15.5v2M14 15.5v2" /><path d="M8 21h8" /><path d="M9 17.5h6v1.5a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-1.5z" /></svg>
);
const IconArrowRight = (p) => (
  <svg {...iconProps} {...p}><path d="M4 12h16" /><path d="M13 5l7 7-7 7" /></svg>
);

/* ============================================================
   Static config
   ============================================================ */
const QUICK_ACTIONS = [
  { label: 'Add product', icon: IconRevenue, to: '/seller/products', isPrimary: true },
  { label: 'Orders', icon: IconCart, to: '/seller/orders' },
  { label: 'Inventory', icon: IconBox, to: '/seller/inventory' },
  { label: 'Support', icon: IconMail, to: '/seller/messages' },
];

const SELLER_TIER = {
  tier: 'Emerald',
  description: "You're in the top 3% of sellers this month. Unlock",
  highlight: 'Premium Promotions',
  remaining: 'in 12 more sales.',
  progress: 88,
};

/* ============================================================
   Sales chart — same data contract as before, redrawn with
   gridlines, axis labels, and an accessible fallback.
   ============================================================ */
function AreaChart({ data, width = 1000, height = 220, compact = false }) {
  const rows = normalizeChartRows(data);

  if (!rows.length) {
    if (compact) {
      return <div className="sd-chart-empty sd-chart-empty--compact" aria-hidden />;
    }
    return (
      <div className="sd-chart-empty">
        <IconRevenue />
        <p>No revenue data for this period yet.</p>
      </div>
    );
  }

  const max = chartMaxValue(rows);
  const padX = 8;
  const padY = 16;

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - (max > 0 ? (d.value / max) * (height - padY * 2) : 0);
    return [x, y];
  });
  const line = points.map((p) => p.join(',')).join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;

  const gradId = compact ? 'sd-area-grad-spark' : 'sd-area-grad';

  return (
    <svg
      className={`sd-chart-svg${compact ? ' sd-chart-svg--spark' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Revenue trend for the selected period"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity={compact ? 0.25 : 0.35} />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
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
            className="sd-chart-grid"
          />
        ))}
      <polygon points={area} fill={`url(#${gradId})`} />
      <polyline points={line} className="sd-chart-line" />
      {!compact &&
        points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3" className="sd-chart-dot" />
        ))}
    </svg>
  );
}

/* ============================================================
   KPI cards
   ============================================================ */
function HeroKpiCard({ title, value, sparkline }) {
  return (
    <div className="sd-kpi sd-kpi--hero">
      <div className="sd-kpi__top">
        <span className="sd-kpi__label">{title}</span>
        <span className="sd-kpi__icon"><IconRevenue /></span>
      </div>
      <p className="sd-kpi__value">{value}</p>
      <div className="sd-kpi__spark">
        <AreaChart data={sparkline} width={280} height={54} compact />
      </div>
      <span className="sd-kpi__foot">This period</span>
    </div>
  );
}

function KpiCard({ kpi }) {
  const Icon = kpi.icon;
  return (
    <div className={`sd-kpi${kpi.variant === 'danger' ? ' sd-kpi--danger' : ''}`}>
      <div className="sd-kpi__top">
        <span className="sd-kpi__label">{kpi.title}</span>
        {Icon && (
          <span className={`sd-kpi__icon${kpi.variant === 'danger' ? ' sd-kpi__icon--danger' : ''}`}>
            <Icon />
          </span>
        )}
      </div>
      <p className={`sd-kpi__value${kpi.variant === 'danger' ? ' sd-kpi__value--danger' : ''}`}>
        {kpi.value}
      </p>
      {kpi.subtitle && <p className="sd-kpi__foot">{kpi.subtitle}</p>}
      {typeof kpi.progress === 'number' && (
        <div className="sd-progress">
          <div className="sd-progress__bar" style={{ width: `${kpi.progress}%` }} />
        </div>
      )}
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
          <h2 id="sd-sales-heading" className="sd-card__title">Sales overview</h2>
          <p className="sd-card__subtitle">Completed revenue across the selected period</p>
        </div>
        <div className="sd-tabs" role="tablist" aria-label="Date range">
          {DASHBOARD_RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={activeFilter === value}
              className={`sd-tabs__btn${activeFilter === value ? ' sd-tabs__btn--active' : ''}`}
              onClick={() => onFilterChange(value)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="sd-chart-area">
        {loading ? (
          <div className="sd-chart-empty" aria-live="polite">
            <div className="sd-spinner" aria-hidden />
            <p>Loading chart…</p>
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
   Recent activity — responsive table (collapses to cards
   on narrow screens via CSS, using data-label attributes)
   ============================================================ */
function RecentActivity({ orders, formatAmount, loading }) {
  return (
    <section className="sd-card sd-activity" aria-labelledby="sd-activity-heading">
      <div className="sd-activity__header">
        <div className="sd-activity__heading">
          <IconActivity />
          <h2 id="sd-activity-heading" className="sd-card__title">Recent activity</h2>
        </div>
        <Link to="/seller/orders" className="sd-link">
          View orders <IconArrowRight width={16} height={16} />
        </Link>
      </div>

      {loading ? (
        <div className="sd-empty-state">
          <div className="sd-spinner" aria-hidden />
          <p>Loading recent orders…</p>
        </div>
      ) : !orders.length ? (
        <div className="sd-empty-state">
          <IconCart width={28} height={28} />
          <p>No orders yet. New orders will appear here.</p>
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
                    <td data-label="Order">
                      <span className="sd-order-ref">#{String(order.id).slice(0, 8).toUpperCase()}</span>
                    </td>
                    <td data-label="Customer">
                      <div className="sd-customer">
                        <span className="sd-avatar" aria-hidden>{initials(buyerName)}</span>
                        <div>
                          <div className="sd-customer__name">{buyerName}</div>
                          <div className="sd-customer__meta">{timeAgo(order.created_at)}</div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Status" className="sd-table__center">
                      <span className={`sd-badge sd-badge--${statusKey}`}>
                        {getOrderStatus(order.status).label}
                      </span>
                    </td>
                    <td data-label="Value" className="sd-table__right sd-table__value">
                      {formatAmount(order.seller_subtotal ?? order.total ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ============================================================
   Quick actions
   ============================================================ */
function QuickActions() {
  return (
    <section className="sd-card sd-quick" aria-labelledby="sd-quick-heading">
      <h2 id="sd-quick-heading" className="sd-card__title sd-quick__title">
        <IconBolt width={18} height={18} /> Quick actions
      </h2>
      <div className="sd-quick__grid">
        {QUICK_ACTIONS.map(({ label, icon: Icon, to, isPrimary }) => (
          <Link key={label} to={to} className="sd-quick__link">
            <span className={`sd-quick__icon${isPrimary ? ' sd-quick__icon--primary' : ''}`}>
              <Icon />
            </span>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ============================================================
   Seller tier card
   ============================================================ */
function SellerTierCard() {
  return (
    <section className="sd-tier" aria-labelledby="sd-tier-heading">
      <span className="sd-tier__bg-icon" aria-hidden><IconTrophy width={72} height={72} /></span>
      <div className="sd-tier__icon"><IconAward /></div>
      <h3 id="sd-tier-heading" className="sd-tier__title">Seller tier: {SELLER_TIER.tier}</h3>
      <p className="sd-tier__desc">
        {SELLER_TIER.description} <strong>{SELLER_TIER.highlight}</strong> {SELLER_TIER.remaining}
      </p>
      <div className="sd-tier__progress-label">
        <span>Progress to next tier</span>
        <strong>{SELLER_TIER.progress}%</strong>
      </div>
      <div className="sd-progress sd-progress--tier">
        <div className="sd-progress__bar" style={{ width: `${SELLER_TIER.progress}%` }} />
      </div>
    </section>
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
        icon: IconCart,
        variant: 'default',
      },
      {
        id: 'lowStock',
        title: 'Low stock',
        value: String(metrics.lowStockProducts ?? 0),
        subtitle: 'Items at or below 5 units',
        icon: IconAlert,
        variant: 'danger',
      },
      {
        id: 'liveProducts',
        title: 'Live products',
        value: String(activeProducts),
        subtitle: `${activeProducts} of ${totalProducts} products active`,
        progress,
        icon: IconBox,
        variant: 'default',
      },
    ];
  }, [dashboard]);

  const chartData = dashboard?.charts?.revenueByDay ?? [];
  const recentOrders = dashboard?.recentOrders ?? [];
  const grossRevenue = formatAmount(dashboard?.metrics?.grossRevenue ?? 0);

  return (
    <div className="sd-dash">
      <div className="sd-page-head">
        <div>
          <h1 className="sd-page-head__title">Good morning, {sellerFirstName}</h1>
          <p className="sd-page-head__status">
            <span className={`sd-status-dot${loading ? ' sd-status-dot--pending' : ''}`} aria-hidden />
            {loading
              ? 'Refreshing store analytics…'
              : lastFetchedAt
                ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
                : 'Store analytics unavailable'}
          </p>
        </div>
      </div>

      {error && (
        <div className="sd-alert" role="alert">
          <IconAlert width={18} height={18} />
          {error}
        </div>
      )}

      <div className="sd-kpi-grid">
        {loading && !dashboard ? (
          Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="sd-kpi sd-kpi--loading" aria-hidden>
              <div className="sd-skeleton sd-skeleton--label" />
              <div className="sd-skeleton sd-skeleton--value" />
            </div>
          ))
        ) : (
          <>
            <HeroKpiCard title="Gross revenue" value={grossRevenue} sparkline={chartData} />
            {kpis.map((kpi) => (
              <KpiCard key={kpi.id} kpi={kpi} />
            ))}
          </>
        )}
      </div>

      <SalesOverview
        chartData={chartData}
        activeFilter={range}
        onFilterChange={setRange}
        loading={loading}
      />

      <div className="sd-bottom-grid">
        <RecentActivity orders={recentOrders} formatAmount={formatAmount} loading={loading && !dashboard} />
        <div className="sd-bottom-grid__aside">
          <QuickActions />
          <SellerTierCard />
        </div>
      </div>
    </div>
  );
}