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

const QUICK_ACTIONS = [
  { label: 'Add Product', icon: 'ti-plus', to: '/seller/products', isPrimary: true },
  { label: 'Orders', icon: 'ti-shopping-cart', to: '/seller/orders' },
  { label: 'Inventory', icon: 'ti-package', to: '/seller/inventory' },
  { label: 'Support', icon: 'ti-mail', to: '/seller/messages' },
];

const SELLER_TIER = {
  tier: 'Emerald',
  description: "You're in the top 3% of sellers this month. Unlock",
  highlight: 'Premium Promotions',
  remaining: 'in 12 more sales.',
  progress: 88,
};

function AreaChart({ data, width = 1000, height = 240 }) {
  const rows = normalizeChartRows(data);
  const max = chartMaxValue(rows);
  const padX = 30;
  const padY = 30;

  if (!rows.length) {
    return (
      <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#9ca3af' }}>
        No revenue data for this period yet.
      </div>
    );
  }

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - ((d.value / max) * (height - padY * 2));
    return `${x},${y}`;
  });
  const line = points.join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ opacity: 0.8 }}>
      <defs>
        <linearGradient id="md-area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(0,229,255,0.25)" />
          <stop offset="100%" stopColor="rgba(0,229,255,0)" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((pct) => (
        <line
          key={pct}
          x1={padX}
          y1={height - padY - pct * (height - padY * 2)}
          x2={width - padX}
          y2={height - padY - pct * (height - padY * 2)}
          className="md-chart-grid-line"
        />
      ))}
      <polygon points={area} fill="url(#md-area-grad)" />
      <polyline points={line} className="md-chart-line" />
    </svg>
  );
}

function KpiCard({ kpi }) {
  if (kpi.variant === 'danger') {
    return (
      <div className="md-kpi-card md-kpi-card--low-stock">
        <p className="md-kpi-card__label">{kpi.title}</p>
        <p className="md-kpi-card__value md-kpi-card__value--danger">{kpi.value}</p>
        <p className="md-kpi-card__subtitle">{kpi.subtitle}</p>
      </div>
    );
  }

  if (kpi.variant === 'progress') {
    return (
      <div className="md-kpi-card" style={{ position: 'relative', overflow: 'hidden' }}>
        {kpi.icon && (
          <div className="md-kpi-card__bg-icon">
            <i className={`ti ${kpi.icon}`} style={{ color: 'white' }} />
          </div>
        )}
        <p className="md-kpi-card__label">{kpi.title}</p>
        <p className="md-kpi-card__value">{kpi.value}</p>
        <div className="md-progress">
          <div className="md-progress__bar" style={{ width: `${kpi.progress}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div className="md-kpi-card" style={{ position: 'relative', overflow: 'hidden' }}>
      {kpi.icon && (
        <div className="md-kpi-card__bg-icon">
          <i className={`ti ${kpi.icon}`} style={{ color: 'var(--md-primary)' }} />
        </div>
      )}
      <p className="md-kpi-card__label">{kpi.title}</p>
      <div>
        <p className="md-kpi-card__value">{kpi.value}</p>
      </div>
    </div>
  );
}

function SalesOverview({ chartData, activeFilter, onFilterChange, loading }) {
  const labels = useMemo(() => sampleChartLabels(chartData), [chartData]);

  return (
    <div className="md-section-card">
      <div className="md-sales-header">
        <div>
          <h3 className="md-sales-header__title">Sales Overview</h3>
          <p className="md-sales-header__subtitle">
            Completed revenue across the selected period
          </p>
        </div>
        <div className="md-time-filter">
          {DASHBOARD_RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              className={`md-time-filter__btn${activeFilter === value ? ' md-time-filter__btn--active' : ''}`}
              onClick={() => onFilterChange(value)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="md-chart-area">
        {loading ? (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#9ca3af' }}>
            Loading chart…
          </div>
        ) : (
          <>
            <AreaChart data={chartData} />
            <div className="md-chart-labels">
              {labels.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RecentActivity({ orders, formatAmount, loading }) {
  return (
    <div className="md-section-card" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="md-activity-header">
        <div className="md-activity-header__left">
          <i className="ti ti-activity" />
          <h3>Recent Activity</h3>
        </div>
        <Link to="/seller/orders" className="md-activity-header__btn" style={{ textDecoration: 'none' }}>
          View Orders
        </Link>
      </div>
      <div style={{ flex: 1, overflowX: 'auto' }}>
        {loading ? (
          <p style={{ padding: '1.5rem', color: '#9ca3af' }}>Loading recent orders…</p>
        ) : !orders.length ? (
          <p style={{ padding: '1.5rem', color: '#9ca3af' }}>No orders yet. New orders will appear here.</p>
        ) : (
          <table className="md-activity-table">
            <thead>
              <tr>
                <th>Order Reference</th>
                <th>Customer</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'right' }}>Value</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const statusKey = String(order.status ?? '').toLowerCase().replace(/_/g, '-');
                return (
                  <tr key={order.id}>
                    <td className="md-order-ref">#{String(order.id).slice(0, 8).toUpperCase()}</td>
                    <td>
                      <div className="md-customer-cell">
                        <div
                          className="md-customer-avatar"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'var(--md-primary)',
                            color: '#0f172a',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                          }}
                          aria-hidden
                        >
                          {initials(order.buyer_name ?? 'Buyer')}
                        </div>
                        <div>
                          <div className="md-customer-name">{order.buyer_name ?? 'Buyer'}</div>
                          <div className="md-customer-tier">{timeAgo(order.created_at)}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`md-status-badge md-status-badge--${statusKey}`}>
                        {getOrderStatus(order.status).label}
                      </span>
                    </td>
                    <td className="md-value-cell">
                      {formatAmount(order.seller_subtotal ?? order.total ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function QuickActions() {
  return (
    <div className="md-section-card" style={{ padding: '2.5rem' }}>
      <h3 className="md-quick-actions__title">
        <i className="ti ti-bolt" />
        Quick Actions
      </h3>
      <div className="md-quick-actions__grid">
        {QUICK_ACTIONS.map((action) => (
          <Link key={action.label} to={action.to} style={{ textDecoration: 'none' }}>
            <button type="button" className="md-quick-action-btn">
              <div
                className={`md-quick-action-btn__icon ${
                  action.isPrimary
                    ? 'md-quick-action-btn__icon--primary'
                    : 'md-quick-action-btn__icon--default'
                }`}
              >
                <i className={`ti ${action.icon}`} />
              </div>
              <span className="md-quick-action-btn__label">{action.label}</span>
            </button>
          </Link>
        ))}
      </div>
    </div>
  );
}

function SellerTierCard() {
  return (
    <div className="md-tier-card">
      <div className="md-tier-card__content">
        <div className="md-tier-card__header">
          <div className="md-tier-card__icon">
            <i className="ti ti-award" />
          </div>
          <h4 className="md-tier-card__title">Seller Tier: {SELLER_TIER.tier}</h4>
        </div>
        <p className="md-tier-card__desc">
          {SELLER_TIER.description}{' '}
          <strong>{SELLER_TIER.highlight}</strong> {SELLER_TIER.remaining}
        </p>
        <div className="md-tier-card__progress-label">
          <span>Progress to Next Tier</span>
          <strong>{SELLER_TIER.progress}%</strong>
        </div>
        <div className="md-tier-card__progress">
          <div
            className="md-tier-card__progress-fill"
            style={{ width: `${SELLER_TIER.progress}%` }}
          />
        </div>
      </div>
      <div className="md-tier-card__bg-icon">
        <i className="ti ti-trophy" />
      </div>
    </div>
  );
}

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
        id: 'revenue',
        title: 'Gross Revenue',
        value: formatAmount(metrics.grossRevenue ?? 0),
        icon: 'ti-chart-dots-2',
        variant: 'default',
      },
      {
        id: 'orders',
        title: 'Active Orders',
        value: String(metrics.activeOrders ?? 0),
        variant: 'default',
      },
      {
        id: 'lowStock',
        title: 'Low Stock',
        value: String(metrics.lowStockProducts ?? 0),
        subtitle: 'Items at or below 5 units',
        variant: 'danger',
      },
      {
        id: 'liveProducts',
        title: 'Live Products',
        value: String(activeProducts),
        progress,
        icon: 'ti-package',
        variant: 'progress',
      },
    ];
  }, [dashboard, formatAmount]);

  const chartData = dashboard?.charts?.revenueByDay ?? [];
  const recentOrders = dashboard?.recentOrders ?? [];

  return (
    <>
      <div>
        <h1
          style={{
            fontFamily: 'var(--md-font-display)',
            fontSize: '2.5rem',
            fontWeight: 800,
            letterSpacing: '-0.025em',
            color: 'white',
            margin: 0,
          }}
        >
          Good morning, {sellerFirstName}
        </h1>
        <p
          style={{
            color: '#9ca3af',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginTop: '0.25rem',
          }}
        >
          <span
            style={{
              width: '0.375rem',
              height: '0.375rem',
              borderRadius: '50%',
              background: loading ? '#64748b' : 'var(--md-emerald)',
              display: 'inline-block',
            }}
          />
          {loading
            ? 'Refreshing store analytics…'
            : lastFetchedAt
              ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
              : 'Store analytics unavailable'}
        </p>
      </div>

      {error && (
        <div
          style={{
            padding: '0.875rem 1rem',
            borderRadius: 10,
            background: 'rgba(239,68,68,0.12)',
            border: '1px solid rgba(239,68,68,0.25)',
            color: '#fca5a5',
          }}
        >
          {error}
        </div>
      )}

      <div className="md-kpi-grid">
        {loading && !dashboard
          ? Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="md-kpi-card" style={{ minHeight: 120, opacity: 0.5 }}>
                <p className="md-kpi-card__label">Loading…</p>
              </div>
            ))
          : kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
      </div>

      <SalesOverview
        chartData={chartData}
        activeFilter={range}
        onFilterChange={setRange}
        loading={loading}
      />

      <div className="md-bottom-grid">
        <RecentActivity orders={recentOrders} formatAmount={formatAmount} loading={loading && !dashboard} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <QuickActions />
          <SellerTierCard />
        </div>
      </div>
    </>
  );
}
