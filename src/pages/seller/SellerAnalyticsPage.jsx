import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { sellerAPI } from '../../services/api';
import {
  ANALYTICS_RANGE_OPTIONS,
  buildCategoryBars,
  buildCompletionRate,
  buildRevenueSummary,
  chartMaxValue,
  formatSellerAmount,
  getStockLevel,
  normalizeChartRows,
  sampleChartLabels,
  stockBarPercent,
  sumChartValues,
} from '../../utils/sellerDashboard';
import { getOrderStatus, timeAgo } from '../../utils/formatters';

function LineChart({ data, width = 1000, height = 300, showArea = true, color = 'var(--md-primary)', id = 'default' }) {
  const rows = normalizeChartRows(data);
  const max = chartMaxValue(rows);
  const padX = 20;
  const padY = 20;

  if (!rows.length) {
    return (
      <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#9ca3af' }}>
        No data for this period.
      </div>
    );
  }

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - ((d.value / max) * (height - padY * 2));
    return { x, y };
  });

  const line = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`line-grad-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(0,229,255,0.2)" />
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
      {showArea && <polygon points={area} fill={`url(#line-grad-${id})`} />}
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r="3"
          fill="var(--md-bg-deep)"
          stroke={color}
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

function RevenueChart({ revenueByDay, formatAmount, loading }) {
  const summary = useMemo(
    () => buildRevenueSummary(revenueByDay, formatAmount),
    [revenueByDay, formatAmount],
  );
  const labels = useMemo(() => sampleChartLabels(revenueByDay), [revenueByDay]);

  return (
    <section className="md-section-card md-revenue-chart">
      <div className="md-revenue-chart__glow" />

      <div className="md-revenue-chart__stats">
        <div>
          <p className="md-revenue-chart__main-label">Revenue Over Time</p>
          <div className="md-revenue-chart__main-value">
            <span className="md-revenue-chart__amount">
              {loading ? '…' : summary.total}
            </span>
          </div>
        </div>

        <div className="md-revenue-chart__side-stats">
          <div className="md-revenue-chart__side-stat">
            <p className="md-revenue-chart__side-stat-label">Peak Daily</p>
            <p className="md-revenue-chart__side-stat-value">
              {loading ? '…' : summary.peakDaily}
            </p>
          </div>
        </div>
      </div>

      <div className="md-revenue-chart__svg-area">
        {loading ? (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#9ca3af' }}>
            Loading revenue chart…
          </div>
        ) : (
          <LineChart data={revenueByDay} width={1000} height={300} id="revenue" />
        )}
      </div>

      <div className="md-revenue-chart__date-labels">
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </section>
  );
}

function OrdersTrend({ ordersByDay, loading }) {
  const total = sumChartValues(ordersByDay);
  const labels = sampleChartLabels(ordersByDay, 5);

  return (
    <div className="md-section-card md-orders-trend">
      <div className="md-orders-trend__header">
        <div>
          <p className="md-orders-trend__label">Orders Trend</p>
          <p className="md-orders-trend__value">
            {loading ? '…' : total.toLocaleString()} <span>orders in period</span>
          </p>
        </div>
        <div className="md-orders-trend__icon">
          <i className="ti ti-activity" />
        </div>
      </div>

      <div className="md-orders-trend__chart">
        {loading ? (
          <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#9ca3af' }}>
            Loading…
          </div>
        ) : (
          <LineChart data={ordersByDay} width={600} height={120} showArea={false} id="orders" />
        )}
      </div>

      <div className="md-orders-trend__labels">
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}

function OrderCompletionCard({ metrics, ordersByStatus, loading }) {
  const completion = buildCompletionRate(metrics);
  const statusRows = normalizeChartRows(ordersByStatus).slice(0, 4);

  return (
    <div className="md-section-card md-conversion">
      <div className="md-conversion__bg-icon">
        <i className="ti ti-chart-dots-2" />
      </div>

      <div>
        <p className="md-conversion__label">Order Completion Rate</p>
        <p className="md-conversion__value">{loading ? '…' : completion.rate}</p>

        <div className="md-conversion__progress">
          <div
            className="md-conversion__progress-fill"
            style={{ width: `${completion.progressPercent}%` }}
          />
        </div>
        <div className="md-conversion__progress-labels">
          <span>{loading ? '…' : `${completion.completed} completed`}</span>
          <span>{loading ? '…' : `${completion.active} active`}</span>
        </div>
      </div>

      <div className="md-conversion__devices">
        {statusRows.length ? statusRows.map((row) => (
          <div key={row.label} className="md-conversion__device">
            <p className="md-conversion__device-label">{getOrderStatus(row.label).label}</p>
            <p className="md-conversion__device-value">{row.value}</p>
          </div>
        )) : (
          <p style={{ color: '#9ca3af', fontSize: '0.875rem' }}>No order status breakdown yet.</p>
        )}
      </div>
    </div>
  );
}

function InventoryHealthCard({ lowStockProducts, loading }) {
  const items = normalizeChartRows(lowStockProducts);
  const criticalCount = items.filter((item) => getStockLevel(item.value) === 'critical').length;

  return (
    <div className="md-section-card md-inventory">
      <div className="md-inventory__header">
        <h3 className="md-inventory__title">Inventory Health</h3>
        {criticalCount > 0 && (
          <span className="md-inventory__alert-badge">
            {criticalCount} Critical Alert{criticalCount === 1 ? '' : 's'}
          </span>
        )}
      </div>

      <div className="md-inventory__list">
        {loading ? (
          <p style={{ padding: '1rem', color: '#9ca3af' }}>Loading inventory…</p>
        ) : !items.length ? (
          <p style={{ padding: '1rem', color: '#9ca3af' }}>No low-stock products right now.</p>
        ) : items.map((item) => {
          const level = getStockLevel(item.value);
          return (
            <div key={item.label} className="md-inventory__item">
              <div
                className="md-inventory__item-image"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0,229,255,0.08)',
                }}
              >
                <i className="ti ti-package" style={{ fontSize: '1.25rem', color: 'var(--md-primary)' }} />
              </div>
              <div className="md-inventory__item-info">
                <div className="md-inventory__item-top">
                  <span className="md-inventory__item-name">{item.label}</span>
                  <span className={`md-inventory__item-stock md-inventory__item-stock--${level}`}>
                    {item.value} left
                  </span>
                </div>
                <div className="md-inventory__item-bar">
                  <div
                    className={`md-inventory__item-bar-fill md-inventory__item-bar-fill--${level}`}
                    style={{ width: `${stockBarPercent(item.value)}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProductsByCategoryCard({ productsByCategory, loading }) {
  const categories = useMemo(
    () => buildCategoryBars(productsByCategory),
    [productsByCategory],
  );

  return (
    <div className="md-section-card md-category-revenue">
      <div className="md-category-revenue__header">
        <h3 className="md-category-revenue__title">Products by Category</h3>
      </div>

      <div className="md-category-revenue__list">
        {loading ? (
          <p style={{ padding: '1rem', color: '#9ca3af' }}>Loading categories…</p>
        ) : !categories.length ? (
          <p style={{ padding: '1rem', color: '#9ca3af' }}>No categorized products yet.</p>
        ) : categories.map((cat) => (
          <div key={cat.name} className="md-category-revenue__item">
            <div className="md-category-revenue__item-labels">
              <span className={`md-category-revenue__item-name md-category-revenue__item-name--${cat.color}`}>
                {cat.name}
              </span>
              <span className={`md-category-revenue__item-value md-category-revenue__item-value--${cat.color}`}>
                {cat.displayValue} products
              </span>
            </div>
            <div className="md-category-revenue__bar">
              <div
                className={`md-category-revenue__bar-fill md-category-revenue__bar-fill--${cat.color}`}
                style={{ width: `${cat.percent}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BestSellersPlaceholder() {
  return (
    <section className="md-section-card">
      <div className="md-best-sellers__header">
        <div>
          <h3 className="md-best-sellers__title">Best Selling Products</h3>
          <p className="md-best-sellers__subtitle">
            Product-level sales rankings will appear here once reporting is extended for alpha.
          </p>
        </div>
      </div>
      <div style={{ padding: '2rem 1.5rem', color: '#9ca3af', textAlign: 'center' }}>
        <i className="ti ti-chart-bar" style={{ fontSize: '2rem', display: 'block', marginBottom: '0.75rem' }} />
        No best-seller report is available yet for this alpha release.
      </div>
    </section>
  );
}

export default function SellerAnalyticsPage() {
  const { user } = useAuth();
  const currencyCode = user?.preferred_currency ?? user?.preferredCurrency ?? 'PHP';

  const [activeFilter, setActiveFilter] = useState(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  const formatAmount = useCallback(
    (amount) => formatSellerAmount(amount, currencyCode),
    [currencyCode],
  );

  useEffect(() => {
    let ignore = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await sellerAPI.dashboard({ range: activeFilter });
        if (ignore) return;
        setDashboard(data);
        setLastFetchedAt(new Date());
      } catch (e) {
        if (!ignore) setError(e.message ?? 'Failed to load analytics.');
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => { ignore = true; };
  }, [activeFilter]);

  const charts = dashboard?.charts ?? {};
  const metrics = dashboard?.metrics ?? {};

  return (
    <>
      <div className="md-analytics-header">
        <div>
          <h1>Performance Insights</h1>
          <p>
            <span className="md-dot" />
            {loading
              ? 'Loading store performance…'
              : lastFetchedAt
                ? `Updated ${timeAgo(lastFetchedAt)}`
                : 'Deep-dive analysis of your store performance.'}
          </p>
        </div>

        <div className="md-time-filter" style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.25)' }}>
          {ANALYTICS_RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              className={`md-time-filter__btn${activeFilter === value ? ' md-time-filter__btn--active' : ''}`}
              onClick={() => setActiveFilter(value)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>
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

      <RevenueChart
        revenueByDay={charts.revenueByDay ?? []}
        formatAmount={formatAmount}
        loading={loading && !dashboard}
      />

      <div className="md-analytics-mid-grid">
        <OrdersTrend ordersByDay={charts.ordersByDay ?? []} loading={loading && !dashboard} />
        <OrderCompletionCard
          metrics={metrics}
          ordersByStatus={charts.ordersByStatus ?? []}
          loading={loading && !dashboard}
        />
      </div>

      <div className="md-analytics-bottom-grid">
        <InventoryHealthCard
          lowStockProducts={charts.lowStockProducts ?? []}
          loading={loading && !dashboard}
        />
        <ProductsByCategoryCard
          productsByCategory={charts.productsByCategory ?? []}
          loading={loading && !dashboard}
        />
      </div>

      <BestSellersPlaceholder />
    </>
  );
}
