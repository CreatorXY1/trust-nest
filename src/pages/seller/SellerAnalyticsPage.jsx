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
   Styles — this page previously assumed a set of global "Ledger"
   tokens (--ink, --paper, --brand, --accent, etc.) would be
   defined by SellerShell. SellerShell doesn't actually define
   those names (it uses its own --md-* tokens), so those variables
   were resolving to nothing and this page was likely rendering
   unstyled. The token block below defines the same variable
   NAMES this page already reads, scoped to the .md-analytics
   wrapper, with values mapped to the seller portal's real brand
   palette (primary blue / accent orange / light surfaces) so it
   now matches Dashboard, Layout, Products, and Settings. A small
   number of extra hues (pink/blue-slate/purple/teal) remain for
   category-differentiation only, per the original note below —
   the design system doesn't define enough distinct hues on its
   own for a categorical chart legend.
   ============================================================ */
const ANALYTICS_STYLES = `
.md-analytics {
  --ink: #111827;
  --ink-soft: #6B7280;
  --ink-faint: #9CA3AF;
  --paper: #FFFFFF;
  --surface: #FFFFFF;
  --surface-sunken: #F8FAFC;
  --border: #E7EBF0;
  --brand: #2563EB;
  --brand-light: #60A5FA;
  --accent: #F97316;
  --accent-dark: #C2410C;
  --success: #16A34A;
  --danger: #DC2626;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 18px;
  --shadow-sm: 0 1px 2px rgba(17,24,39,.05);
  --shadow-md: 0 8px 24px rgba(17,24,39,.07);
  --font-display: 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif;
  --font-body: 'Inter', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', 'SFMono-Regular', monospace;
  --ease: cubic-bezier(0.4,0,0.2,1);
  color: var(--ink);
  font-family: var(--font-body);
}
.md-analytics-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-bottom: 24px; }
.md-analytics-header h1 { font-family: var(--font-display); font-size: clamp(1.6rem, 2.4vw, 2.1rem); font-weight: 700; color: var(--ink); margin: 0; letter-spacing: -0.01em; }
.md-analytics-header p { display: flex; align-items: center; gap: 8px; color: var(--ink-soft); font-size: 13.5px; margin: 8px 0 0; max-width: 520px; }
.md-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--brand-light); flex-shrink: 0; }

.md-time-filter { display: flex; align-items: center; gap: 2px; background: var(--surface-sunken); border: 1px solid var(--border); padding: 4px; border-radius: 999px; }
.md-time-filter__btn {
  border: none; background: transparent; color: var(--ink-soft); padding: 7px 14px; border-radius: 999px;
  font-size: 12.5px; font-weight: 600; cursor: pointer; font-family: var(--font-body);
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-time-filter__btn:hover { color: var(--ink); }
.md-time-filter__btn--active { background: var(--brand); color: #fff; }
.md-time-filter__divider { width: 1px; height: 20px; background: var(--border); margin: 0 4px; }

.md-section-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 24px; }
.md-chart-grid-line { stroke: var(--border); stroke-width: 1; }

/* revenue chart */
.md-revenue-chart { position: relative; overflow: hidden; margin-bottom: 24px; }
.md-revenue-chart__glow {
  position: absolute; top: -40%; right: -8%; width: 320px; height: 320px; border-radius: 50%;
  background: radial-gradient(circle, rgba(37,99,235,0.12), transparent 70%); pointer-events: none; z-index: 0;
}
.md-revenue-chart__stats { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 20px; margin-bottom: 20px; position: relative; z-index: 1; }
.md-revenue-chart__main-label { color: var(--ink-soft); font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 8px; }
.md-revenue-chart__main-value { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.md-revenue-chart__amount { font-family: var(--font-display); font-size: clamp(1.9rem, 3.6vw, 2.5rem); font-weight: 700; color: var(--ink); letter-spacing: -0.015em; }
.md-revenue-chart__badge { display: inline-flex; align-items: center; gap: 5px; background: rgba(22,163,74,0.14); color: var(--success); padding: 4px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700; }
.md-revenue-chart__side-stats { display: flex; align-items: center; gap: 20px; }
.md-revenue-chart__side-stat-label { color: var(--ink-faint); font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 4px; }
.md-revenue-chart__side-stat-value { font-family: var(--font-display); font-size: 1.15rem; font-weight: 700; color: var(--ink); margin: 0; }
.md-revenue-chart__side-stat-value--pink { color: #C9457B; }
.md-revenue-chart__side-divider { width: 1px; height: 32px; background: var(--border); }

.md-revenue-chart__svg-area { position: relative; height: 300px; z-index: 1; }
.md-revenue-chart__svg-area svg { width: 100%; height: 100%; }
.md-revenue-chart__tooltip {
  position: absolute; top: 16px; right: 16px; background: var(--paper); border: 1px solid var(--border);
  border-radius: var(--radius-md); padding: 10px 14px; box-shadow: var(--shadow-md); pointer-events: none;
}
.md-revenue-chart__tooltip-date { font-size: 11.5px; color: var(--ink-faint); margin: 0 0 4px; font-weight: 600; }
.md-revenue-chart__tooltip-value { display: flex; align-items: center; gap: 6px; }
.md-revenue-chart__tooltip-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--brand); }
.md-revenue-chart__tooltip-amount { font-family: var(--font-mono); font-weight: 700; font-size: 13.5px; color: var(--ink); }
.md-revenue-chart__date-labels { display: flex; justify-content: space-between; margin-top: 10px; color: var(--ink-faint); font-size: 11.5px; }

/* mid / bottom grids */
.md-analytics-mid-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 20px; margin-bottom: 24px; }
.md-analytics-bottom-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }

/* orders trend */
.md-orders-trend__header { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 14px; }
.md-orders-trend__label { color: var(--ink-soft); font-size: 12.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 6px; }
.md-orders-trend__value { font-family: var(--font-display); font-size: 1.5rem; font-weight: 700; color: var(--ink); margin: 0; }
.md-orders-trend__value span { font-family: var(--font-body); font-size: 12.5px; font-weight: 700; color: var(--success); margin-left: 8px; }
.md-orders-trend__icon { width: 34px; height: 34px; border-radius: var(--radius-sm); background: var(--surface-sunken); color: var(--brand); display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0; }
.md-orders-trend__chart { height: 100px; }
.md-orders-trend__chart svg { width: 100%; height: 100%; }
.md-orders-trend__labels { display: flex; justify-content: space-between; margin-top: 8px; color: var(--ink-faint); font-size: 11px; }

/* conversion */
.md-conversion { position: relative; overflow: hidden; }
.md-conversion__bg-icon { position: absolute; top: -10px; right: -10px; font-size: 96px; color: var(--surface-sunken); z-index: 0; line-height: 1; }
.md-conversion__label { color: var(--ink-soft); font-size: 12.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 6px; position: relative; z-index: 1; }
.md-conversion__value { font-family: var(--font-display); font-size: 2rem; font-weight: 700; color: var(--ink); margin: 0 0 14px; position: relative; z-index: 1; }
.md-conversion__progress { height: 8px; border-radius: 999px; background: var(--surface-sunken); overflow: hidden; position: relative; z-index: 1; }
.md-conversion__progress-fill { height: 100%; background: var(--brand); border-radius: 999px; transition: width 0.3s var(--ease); }
.md-conversion__progress-labels { display: flex; justify-content: space-between; margin-top: 8px; color: var(--ink-faint); font-size: 11.5px; position: relative; z-index: 1; }
.md-conversion__devices { display: flex; gap: 24px; margin-top: 18px; position: relative; z-index: 1; }
.md-conversion__device-label { color: var(--ink-faint); font-size: 11.5px; font-weight: 600; margin: 0 0 4px; }
.md-conversion__device-value { font-family: var(--font-display); font-size: 1.1rem; font-weight: 700; color: var(--ink); margin: 0; }

/* inventory health */
.md-inventory__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.md-inventory__title { font-family: var(--font-display); font-size: 16px; font-weight: 600; color: var(--ink); margin: 0; }
.md-inventory__alert-badge { background: rgba(220,38,38,0.12); color: var(--danger); font-size: 11.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
.md-inventory__list { display: flex; flex-direction: column; gap: 14px; }
.md-inventory__item { display: flex; align-items: center; gap: 12px; }
.md-inventory__item-image { width: 40px; height: 40px; border-radius: var(--radius-sm); overflow: hidden; flex-shrink: 0; background: var(--surface-sunken); }
.md-inventory__item-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
.md-inventory__item-info { flex: 1; min-width: 0; }
.md-inventory__item-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.md-inventory__item-name { font-size: 13px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md-inventory__item-stock { font-size: 11px; font-weight: 700; flex-shrink: 0; }
.md-inventory__item-stock--critical { color: var(--danger); }
.md-inventory__item-stock--low, .md-inventory__item-stock--medium { color: var(--accent-dark); }
.md-inventory__item-stock--healthy, .md-inventory__item-stock--ok { color: var(--success); }
.md-inventory__item-bar { height: 5px; border-radius: 999px; background: var(--surface-sunken); overflow: hidden; }
.md-inventory__item-bar-fill { height: 100%; border-radius: 999px; transition: width 0.3s var(--ease); }
.md-inventory__item-bar-fill--critical { background: var(--danger); }
.md-inventory__item-bar-fill--low, .md-inventory__item-bar-fill--medium { background: var(--accent); }
.md-inventory__item-bar-fill--healthy, .md-inventory__item-bar-fill--ok { background: var(--success); }
.md-inventory__restock-btn {
  width: 30px; height: 30px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--paper);
  color: var(--brand); display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0;
  transition: border-color 0.15s var(--ease), background 0.15s var(--ease);
}
.md-inventory__restock-btn:hover { border-color: var(--brand); background: var(--surface-sunken); }

/* revenue by category */
.md-category-revenue__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.md-category-revenue__title { font-family: var(--font-display); font-size: 16px; font-weight: 600; color: var(--ink); margin: 0; }
.md-category-revenue__menu-btn {
  width: 30px; height: 30px; border-radius: 50%; border: none; background: transparent; color: var(--ink-faint);
  display: flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.15s var(--ease);
}
.md-category-revenue__menu-btn:hover { background: var(--surface-sunken); color: var(--ink); }
.md-category-revenue__list { display: flex; flex-direction: column; gap: 16px; }
.md-category-revenue__item-labels { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.md-category-revenue__item-name { font-size: 13px; font-weight: 600; color: var(--ink); }
.md-category-revenue__item-value { font-family: var(--font-mono); font-size: 12.5px; font-weight: 600; color: var(--ink); }
.md-category-revenue__bar { height: 7px; border-radius: 999px; background: var(--surface-sunken); overflow: hidden; }
.md-category-revenue__bar-fill { height: 100%; border-radius: 999px; transition: width 0.3s var(--ease); }

.md-category-revenue__item-name--pink, .md-category-revenue__item-value--pink { color: #C9457B; }
.md-category-revenue__bar-fill--pink { background: #C9457B; }
.md-category-revenue__item-name--blue, .md-category-revenue__item-value--blue { color: #3E6FA6; }
.md-category-revenue__bar-fill--blue { background: #3E6FA6; }
.md-category-revenue__item-name--purple, .md-category-revenue__item-value--purple { color: #6E4BC9; }
.md-category-revenue__bar-fill--purple { background: #6E4BC9; }
.md-category-revenue__item-name--green, .md-category-revenue__item-value--green { color: var(--success); }
.md-category-revenue__bar-fill--green { background: var(--success); }
.md-category-revenue__item-name--orange, .md-category-revenue__item-value--orange { color: var(--accent); }
.md-category-revenue__bar-fill--orange { background: var(--accent); }
.md-category-revenue__item-name--teal, .md-category-revenue__item-value--teal { color: #1D7A8C; }
.md-category-revenue__bar-fill--teal { background: #1D7A8C; }
.md-category-revenue__item-name--yellow, .md-category-revenue__item-value--yellow { color: #CA8A04; }
.md-category-revenue__bar-fill--yellow { background: #CA8A04; }
.md-category-revenue__item-name--red, .md-category-revenue__item-value--red { color: var(--danger); }
.md-category-revenue__bar-fill--red { background: var(--danger); }

/* best sellers */
.md-best-sellers__header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 14px; margin-bottom: 20px; }
.md-best-sellers__title { font-family: var(--font-display); font-size: 16px; font-weight: 600; color: var(--ink); margin: 0; }
.md-best-sellers__subtitle { color: var(--ink-soft); font-size: 13px; margin: 4px 0 0; }
.md-best-sellers__report-btn {
  display: inline-flex; align-items: center; gap: 6px; background: transparent; border: 1px solid var(--border);
  color: var(--ink); padding: 8px 14px; border-radius: var(--radius-md); font-size: 12.5px; font-weight: 600;
  cursor: pointer; font-family: var(--font-body); transition: border-color 0.15s var(--ease), background 0.15s var(--ease);
}
.md-best-sellers__report-btn:hover { border-color: var(--brand); background: var(--surface-sunken); }

.md-best-sellers__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.md-best-sellers__table th { text-align: left; color: var(--ink-faint); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; padding: 0 12px 10px; border-bottom: 1px solid var(--border); }
.md-best-sellers__table td { padding: 12px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.md-best-sellers__table tr:last-child td { border-bottom: none; }
.md-best-sellers__table td:last-child { text-align: right; }

.md-best-sellers__product-cell { display: flex; align-items: center; gap: 12px; }
.md-best-sellers__product-image { width: 38px; height: 38px; border-radius: var(--radius-sm); overflow: hidden; flex-shrink: 0; background: var(--surface-sunken); }
.md-best-sellers__product-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
.md-best-sellers__product-name { font-weight: 600; color: var(--ink); }
.md-best-sellers__product-sku { font-family: var(--font-mono); font-size: 11.5px; color: var(--ink-faint); margin-top: 2px; }
.md-best-sellers__category-badge { background: var(--surface-sunken); color: var(--ink-soft); padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }
.md-best-sellers__units { color: var(--ink); font-weight: 600; }
.md-best-sellers__units span { color: var(--ink-faint); font-weight: 500; font-size: 12px; margin-left: 2px; }
.md-best-sellers__revenue { font-family: var(--font-mono); font-weight: 700; color: var(--ink); }
.md-best-sellers__growth { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; font-size: 12.5px; }
.md-best-sellers__growth--up { color: var(--success); }
.md-best-sellers__growth--down { color: var(--danger); }
.md-best-sellers__growth--flat { color: var(--ink-faint); }

.md-best-sellers__load-more { display: flex; justify-content: center; margin-top: 20px; }
.md-best-sellers__load-more-btn {
  display: inline-flex; align-items: center; gap: 6px; background: transparent; border: 1px solid var(--border);
  color: var(--ink-soft); padding: 9px 18px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
  cursor: pointer; font-family: var(--font-body); transition: border-color 0.15s var(--ease), color 0.15s var(--ease);
}
.md-best-sellers__load-more-btn:hover { border-color: var(--brand); color: var(--brand); }

/* responsive */
@media (max-width: 960px) {
  .md-analytics-mid-grid, .md-analytics-bottom-grid { grid-template-columns: 1fr; }
}
@media (max-width: 700px) {
  .md-analytics-header { flex-direction: column; align-items: flex-start; }
  .md-revenue-chart__stats { flex-direction: column; }
  .md-conversion__devices { gap: 16px; }
}
`;

function AnalyticsStyles() {
  return <style dangerouslySetInnerHTML={{ __html: ANALYTICS_STYLES }} />;
}

/* ============================================================
   SVG Line Chart (reusable)
   ============================================================ */
function LineChart({ data, width = 1000, height = 300, showArea = true, color = 'var(--brand)', id = 'default' }) {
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
          <stop offset="0%" stopColor="rgba(37,99,235,0.2)" />
          <stop offset="100%" stopColor="rgba(37,99,235,0)" />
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
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Dots */}
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r="3.5"
          fill="var(--surface)"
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
    <div className="md-analytics">
      <AnalyticsStyles />

      {/* Page Header */}
      <div className="md-analytics-header">
        <div>
          <h1>Performance Insights</h1>
          <p>
            <span className="md-dot" />
            Deep-dive analysis of your store&rsquo;s performance across all channels.
          </p>
        </div>

        <div className="md-time-filter">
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
    </div>
  );
}
