import { useState } from 'react';
import {
  analyticsRevenueData,
  analyticsRevenueSummary,
  analyticsRevenueLabels,
  analyticsDateFilters,
  ordersTrendData,
  ordersTrendLabels,
  ordersTrendSummary,
  conversionRate,
  inventoryHealth,
  revenueByCategory,
  bestSellingProducts,
} from './data/sellerMockData';

/* ============================================================
   SVG Line Chart (reusable)
   ============================================================ */
function LineChart({ data, width = 1000, height = 300, showArea = true, color = 'var(--md-primary)', id = 'default' }) {
  const padX = 20;
  const padY = 20;
  const max = Math.max(...data.map((d) => d.value));

  const points = data.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, data.length - 1);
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
      {/* Grid lines */}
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
      {/* Dots */}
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

/* ============================================================
   Revenue Over Time Section
   ============================================================ */
function RevenueChart() {
  const [activeFilter, setActiveFilter] = useState('7D');

  return (
    <section className="md-section-card md-revenue-chart">
      <div className="md-revenue-chart__glow" />

      {/* Stats header */}
      <div className="md-revenue-chart__stats">
        <div>
          <p className="md-revenue-chart__main-label">Revenue Over Time</p>
          <div className="md-revenue-chart__main-value">
            <span className="md-revenue-chart__amount">{analyticsRevenueSummary.total}</span>
            <div className="md-revenue-chart__badge">
              <i className="ti ti-trending-up" />
              <span>{analyticsRevenueSummary.change}</span>
            </div>
          </div>
        </div>

        <div className="md-revenue-chart__side-stats">
          <div className="md-revenue-chart__side-stat">
            <p className="md-revenue-chart__side-stat-label">Peak Daily</p>
            <p className="md-revenue-chart__side-stat-value">{analyticsRevenueSummary.peakDaily}</p>
          </div>
          <div className="md-revenue-chart__side-divider" />
          <div className="md-revenue-chart__side-stat">
            <p className="md-revenue-chart__side-stat-label">Projected</p>
            <p className="md-revenue-chart__side-stat-value md-revenue-chart__side-stat-value--pink">
              {analyticsRevenueSummary.projected}
            </p>
          </div>
        </div>
      </div>

      {/* SVG Chart */}
      <div className="md-revenue-chart__svg-area">
        <LineChart data={analyticsRevenueData} width={1000} height={300} id="revenue" />
        {/* Tooltip */}
        <div className="md-revenue-chart__tooltip">
          <p className="md-revenue-chart__tooltip-date">Monday, Oct 14</p>
          <div className="md-revenue-chart__tooltip-value">
            <div className="md-revenue-chart__tooltip-dot" />
            <span className="md-revenue-chart__tooltip-amount">$12,490.00</span>
          </div>
        </div>
      </div>

      {/* Date labels */}
      <div className="md-revenue-chart__date-labels">
        {analyticsRevenueLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </section>
  );
}

/* ============================================================
   Orders Trend Section
   ============================================================ */
function OrdersTrend() {
  return (
    <div className="md-section-card md-orders-trend">
      <div className="md-orders-trend__header">
        <div>
          <p className="md-orders-trend__label">Orders Trend</p>
          <p className="md-orders-trend__value">
            {ordersTrendSummary.total} <span>{ordersTrendSummary.change}</span>
          </p>
        </div>
        <div className="md-orders-trend__icon">
          <i className="ti ti-activity" />
        </div>
      </div>

      <div className="md-orders-trend__chart">
        <LineChart data={ordersTrendData} width={600} height={120} showArea={false} id="orders" />
      </div>

      <div className="md-orders-trend__labels">
        {ordersTrendLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   Conversion Rate Section
   ============================================================ */
function ConversionRateCard() {
  return (
    <div className="md-section-card md-conversion">
      <div className="md-conversion__bg-icon">
        <i className="ti ti-chart-dots-2" />
      </div>

      <div>
        <p className="md-conversion__label">Conversion Rate</p>
        <p className="md-conversion__value">{conversionRate.rate}</p>

        <div className="md-conversion__progress">
          <div
            className="md-conversion__progress-fill"
            style={{ width: `${conversionRate.progressPercent}%` }}
          />
        </div>
        <div className="md-conversion__progress-labels">
          <span>Current Period</span>
          <span>Target: {conversionRate.target}</span>
        </div>
      </div>

      <div className="md-conversion__devices">
        <div className="md-conversion__device">
          <p className="md-conversion__device-label">Desktop</p>
          <p className="md-conversion__device-value">{conversionRate.desktop}</p>
        </div>
        <div className="md-conversion__device">
          <p className="md-conversion__device-label">Mobile</p>
          <p className="md-conversion__device-value">{conversionRate.mobile}</p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Inventory Health Section
   ============================================================ */
function InventoryHealthCard() {
  return (
    <div className="md-section-card md-inventory">
      <div className="md-inventory__header">
        <h3 className="md-inventory__title">Inventory Health</h3>
        <span className="md-inventory__alert-badge">3 Critical Alerts</span>
      </div>

      <div className="md-inventory__list">
        {inventoryHealth.map((item) => (
          <div key={item.name} className="md-inventory__item">
            <div className="md-inventory__item-image">
              <img src={item.image} alt={item.name} loading="lazy" />
            </div>
            <div className="md-inventory__item-info">
              <div className="md-inventory__item-top">
                <span className="md-inventory__item-name">{item.name}</span>
                <span className={`md-inventory__item-stock md-inventory__item-stock--${item.level}`}>
                  {item.stock} left
                </span>
              </div>
              <div className="md-inventory__item-bar">
                <div
                  className={`md-inventory__item-bar-fill md-inventory__item-bar-fill--${item.level}`}
                  style={{ width: `${item.barPercent}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              className="md-inventory__restock-btn"
              aria-label={`Restock ${item.name}`}
              title="Restock"
            >
              <i className="ti ti-plus" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   Revenue by Category Section
   ============================================================ */
function RevenueByCategoryCard() {
  return (
    <div className="md-section-card md-category-revenue">
      <div className="md-category-revenue__header">
        <h3 className="md-category-revenue__title">Revenue by Category</h3>
        <button
          type="button"
          className="md-category-revenue__menu-btn"
          aria-label="More options"
          title="More options"
        >
          <i className="ti ti-dots-vertical" />
        </button>
      </div>

      <div className="md-category-revenue__list">
        {revenueByCategory.map((cat) => (
          <div key={cat.name} className="md-category-revenue__item">
            <div className="md-category-revenue__item-labels">
              <span className={`md-category-revenue__item-name md-category-revenue__item-name--${cat.color}`}>
                {cat.name}
              </span>
              <span className={`md-category-revenue__item-value md-category-revenue__item-value--${cat.color}`}>
                {cat.value}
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

/* ============================================================
   Best Selling Products Section
   ============================================================ */
function BestSellersTable() {
  const growthIcon = (direction) => {
    if (direction === 'up') return 'ti-trending-up';
    if (direction === 'down') return 'ti-trending-down';
    return 'ti-minus';
  };

  const growthClass = (direction) => {
    if (direction === 'up') return 'md-best-sellers__growth--up';
    if (direction === 'down') return 'md-best-sellers__growth--down';
    return 'md-best-sellers__growth--flat';
  };

  const growthText = (growth, direction) => {
    if (direction === 'flat') return '0%';
    return `${growth > 0 ? '+' : ''}${growth}%`;
  };

  return (
    <section className="md-section-card">
      <div className="md-best-sellers__header">
        <div>
          <h3 className="md-best-sellers__title">Best Selling Products</h3>
          <p className="md-best-sellers__subtitle">
            Products driving the highest revenue in the current period.
          </p>
        </div>
        <button type="button" className="md-best-sellers__report-btn">
          <span>Detailed Report</span>
          <i className="ti ti-arrow-up-right" />
        </button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="md-best-sellers__table">
          <thead>
            <tr>
              <th>Product Details</th>
              <th>Category</th>
              <th>Units Sold</th>
              <th>Revenue</th>
              <th style={{ textAlign: 'right' }}>Growth</th>
            </tr>
          </thead>
          <tbody>
            {bestSellingProducts.map((product) => (
              <tr key={product.sku}>
                <td>
                  <div className="md-best-sellers__product-cell">
                    <div className="md-best-sellers__product-image">
                      <img src={product.image} alt={product.name} loading="lazy" />
                    </div>
                    <div>
                      <div className="md-best-sellers__product-name">{product.name}</div>
                      <div className="md-best-sellers__product-sku">{product.sku}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="md-best-sellers__category-badge">{product.category}</span>
                </td>
                <td>
                  <span className="md-best-sellers__units">
                    {product.unitsSold} <span>units</span>
                  </span>
                </td>
                <td>
                  <span className="md-best-sellers__revenue">{product.revenue}</span>
                </td>
                <td>
                  <span className={`md-best-sellers__growth ${growthClass(product.growthDirection)}`}>
                    <i className={`ti ${growthIcon(product.growthDirection)}`} />
                    <span>{growthText(product.growth, product.growthDirection)}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md-best-sellers__load-more">
        <button type="button" className="md-best-sellers__load-more-btn">
          <span>Load More Data</span>
          <i className="ti ti-chevron-down" />
        </button>
      </div>
    </section>
  );
}

/* ============================================================
   Analytics Page
   ============================================================ */
export default function SellerAnalyticsPage() {
  const [activeFilter, setActiveFilter] = useState('7D');

  return (
    <>
      {/* Page Header */}
      <div className="md-analytics-header">
        <div>
          <h1>Performance Insights</h1>
          <p>
            <span className="md-dot" />
            Deep-dive analysis of your store&rsquo;s performance across all channels.
          </p>
        </div>

        <div className="md-time-filter" style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.25)' }}>
          {analyticsDateFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              className={`md-time-filter__btn${activeFilter === filter ? ' md-time-filter__btn--active' : ''}`}
              onClick={() => setActiveFilter(filter)}
            >
              {filter}
            </button>
          ))}
          <div className="md-time-filter__divider" />
          <button
            type="button"
            className="md-time-filter__btn"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <i className="ti ti-calendar" style={{ fontSize: '0.875rem' }} />
            <span>Custom</span>
          </button>
        </div>
      </div>

      {/* Revenue Over Time */}
      <RevenueChart />

      {/* Orders Trend + Conversion Rate */}
      <div className="md-analytics-mid-grid">
        <OrdersTrend />
        <ConversionRateCard />
      </div>

      {/* Inventory Health + Revenue by Category */}
      <div className="md-analytics-bottom-grid">
        <InventoryHealthCard />
        <RevenueByCategoryCard />
      </div>

      {/* Best Selling Products */}
      <BestSellersTable />
    </>
  );
}
