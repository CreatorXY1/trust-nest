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

/* ============================================================
   Styles — same "Ledger" tokens as the seller shell, so this
   page looks native inside it. Safe to duplicate the :root
   block; CSS custom properties on :root simply merge.
   ============================================================ */
const DASHBOARD_STYLES = `
:root {
  --ink: #16231F;
  --ink-soft: #55665F;
  --ink-faint: #8A978F;

  --paper: #F3F6F4;
  --surface: #FFFFFF;
  --surface-sunken: #EBEFEC;

  --brand: #145C4B;
  --brand-dark: #0C201B;
  --brand-mid: #123B31;
  --brand-light: #1C8068;
  --brand-soft: #E1EEEA;

  --accent: #E3A008;
  --accent-dark: #B9800A;
  --accent-soft: #FBEBC4;

  --border: #DCE3DF;

  --danger: #C1443B;
  --danger-soft: #F7E2E0;
  --success: #2F9E64;
  --success-soft: #DFF3E8;

  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 18px;

  --shadow-sm: 0 1px 2px rgba(12,32,27,0.06);
  --shadow-md: 0 8px 24px -8px rgba(12,32,27,0.14);
  --shadow-lg: 0 16px 40px -12px rgba(12,32,27,0.24);

  --font-display: 'Space Grotesk', 'Inter', sans-serif;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'IBM Plex Mono', 'SFMono-Regular', monospace;

  --ease: cubic-bezier(0.4, 0, 0.2, 1);
}

.md-dash, .md-dash * { box-sizing: border-box; }
.md-dash {
  display: flex;
  flex-direction: column;
  gap: 24px;
  font-family: var(--font-body);
  color: var(--ink);
}

/* ---- Greeting header ---- */
.md-dash__greeting-title {
  font-family: var(--font-display);
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ink);
  margin: 0;
}
.md-dash__greeting-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-soft);
  font-weight: 500;
  font-size: 13.5px;
  margin-top: 6px;
}
.md-dash__status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
  background: var(--ink-faint);
}
.md-dash__status-dot--live { background: var(--success); box-shadow: 0 0 0 3px var(--success-soft); }

.md-dash__error {
  padding: 12px 16px;
  border-radius: var(--radius-md);
  background: var(--danger-soft);
  border: 1px solid rgba(193,68,59,0.25);
  color: var(--danger);
  font-size: 13.5px;
  font-weight: 500;
}

/* ---- Shared card surface ---- */
.md-section-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}

/* ---- KPI grid ---- */
.md-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
}
.md-kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px 22px;
  box-shadow: var(--shadow-sm);
  transition: transform 0.15s var(--ease), box-shadow 0.15s var(--ease);
}
.md-kpi-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); }
.md-kpi-card__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 0 0 10px;
}
.md-kpi-card__value {
  font-family: var(--font-display);
  font-size: 1.7rem;
  font-weight: 700;
  color: var(--ink);
  margin: 0;
  letter-spacing: -0.01em;
}
.md-kpi-card__value--danger { color: var(--danger); }
.md-kpi-card__subtitle { font-size: 12px; color: var(--ink-faint); margin: 6px 0 0; }
.md-kpi-card__bg-icon {
  position: absolute;
  top: 14px;
  right: 16px;
  font-size: 34px;
  opacity: 0.1;
  color: var(--brand);
}
.md-kpi-card--low-stock { border-color: rgba(193,68,59,0.3); background: linear-gradient(180deg, var(--danger-soft) 0%, var(--surface) 55%); }

.md-progress {
  margin-top: 12px;
  height: 6px;
  border-radius: 999px;
  background: var(--surface-sunken);
  overflow: hidden;
}
.md-progress__bar {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--brand) 0%, var(--brand-light) 100%);
  transition: width 0.4s var(--ease);
}

/* ---- Sales overview ---- */
.md-sales-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 22px 24px 6px;
}
.md-sales-header__title {
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--ink);
  margin: 0 0 4px;
}
.md-sales-header__subtitle { font-size: 12.5px; color: var(--ink-faint); margin: 0; }

.md-time-filter {
  display: flex;
  background: var(--surface-sunken);
  border-radius: 999px;
  padding: 3px;
  gap: 2px;
}
.md-time-filter__btn {
  border: none;
  background: transparent;
  padding: 6px 13px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
  cursor: pointer;
  transition: background 0.15s var(--ease), color 0.15s var(--ease);
}
.md-time-filter__btn:disabled { cursor: default; opacity: 0.6; }
.md-time-filter__btn--active { background: var(--surface); color: var(--brand); box-shadow: var(--shadow-sm); }

.md-chart-area { padding: 12px 24px 24px; }
.md-chart-grid-line { stroke: var(--border); stroke-width: 1; stroke-dasharray: 4 4; }
.md-chart-line { fill: none; stroke: var(--brand); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.md-chart-labels {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-size: 11px;
  color: var(--ink-faint);
  font-family: var(--font-mono);
}
.md-chart-empty, .md-chart-loading { padding: 3rem 1rem; text-align: center; color: var(--ink-faint); font-size: 13.5px; }

/* ---- Bottom grid ---- */
.md-bottom-grid {
  display: grid;
  grid-template-columns: 1.7fr 1fr;
  gap: 20px;
  align-items: start;
}
.md-side-stack { display: flex; flex-direction: column; gap: 20px; }

/* ---- Recent activity ---- */
.md-activity-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 22px 14px;
  border-bottom: 1px solid var(--border);
}
.md-activity-header__left { display: flex; align-items: center; gap: 9px; }
.md-activity-header__left i { color: var(--brand); font-size: 18px; }
.md-activity-header__left h3 { font-family: var(--font-display); font-size: 1rem; font-weight: 700; margin: 0; color: var(--ink); }
.md-activity-header__btn {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--brand);
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--brand-soft);
  transition: background 0.15s var(--ease);
}
.md-activity-header__btn:hover { background: var(--surface-sunken); }

.md-activity-empty { padding: 1.5rem 22px; color: var(--ink-faint); font-size: 13.5px; }

.md-activity-table { width: 100%; border-collapse: collapse; min-width: 480px; }
.md-activity-table thead th {
  text-align: left;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ink-faint);
  padding: 10px 22px;
  border-bottom: 1px solid var(--border);
}
.md-activity-table tbody td {
  padding: 13px 22px;
  border-bottom: 1px solid var(--border);
  font-size: 13.5px;
  vertical-align: middle;
}
.md-activity-table tbody tr:last-child td { border-bottom: none; }
.md-activity-table tbody tr:hover { background: var(--paper); }

.md-order-ref { font-family: var(--font-mono); font-size: 12.5px; color: var(--ink-soft); font-weight: 500; }
.md-customer-cell { display: flex; align-items: center; gap: 10px; }
.md-customer-avatar {
  width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
  background: var(--brand-soft); color: var(--brand-dark);
  display: flex; align-items: center; justify-content: center;
  font-family: var(--font-display); font-weight: 700; font-size: 12px;
}
.md-customer-name { font-weight: 600; color: var(--ink); font-size: 13.5px; }
.md-customer-tier { font-size: 11.5px; color: var(--ink-faint); }
.md-value-cell { text-align: right; font-weight: 600; font-family: var(--font-mono); color: var(--ink); }

.md-status-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}
.md-status-badge--success { background: var(--success-soft); color: #1F7A4C; }
.md-status-badge--brand { background: var(--brand-soft); color: var(--brand-dark); }
.md-status-badge--pending { background: var(--accent-soft); color: var(--accent-dark); }
.md-status-badge--danger { background: var(--danger-soft); color: var(--danger); }
.md-status-badge--neutral { background: var(--surface-sunken); color: var(--ink-soft); }

/* ---- Quick actions ---- */
.md-quick-actions__title {
  display: flex; align-items: center; gap: 9px;
  font-family: var(--font-display); font-size: 1rem; font-weight: 700; color: var(--ink);
  margin: 0 0 16px;
}
.md-quick-actions__title i { color: var(--accent-dark); font-size: 18px; }
.md-quick-actions__grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.md-quick-action-btn {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  border: 1px solid var(--border);
  background: var(--paper);
  border-radius: var(--radius-md);
  padding: 14px;
  cursor: pointer;
  transition: border-color 0.15s var(--ease), transform 0.15s var(--ease), background 0.15s var(--ease);
}
.md-quick-action-btn:hover { border-color: var(--brand); background: var(--surface); transform: translateY(-2px); }
.md-quick-action-btn__icon {
  width: 34px; height: 34px; border-radius: var(--radius-sm);
  display: flex; align-items: center; justify-content: center; font-size: 16px;
}
.md-quick-action-btn__icon--primary { background: var(--brand); color: #fff; }
.md-quick-action-btn__icon--default { background: var(--surface-sunken); color: var(--brand); }
.md-quick-action-btn__label { font-size: 13px; font-weight: 600; color: var(--ink); }

/* ---- Seller tier card ---- */
.md-tier-card {
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-lg);
  padding: 22px;
  background: linear-gradient(155deg, var(--brand-dark) 0%, var(--brand) 100%);
  color: #fff;
  box-shadow: var(--shadow-md);
}
.md-tier-card__content { position: relative; z-index: 1; }
.md-tier-card__header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.md-tier-card__icon {
  width: 32px; height: 32px; border-radius: 50%;
  background: var(--accent); color: #241a02;
  display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0;
}
.md-tier-card__title { font-family: var(--font-display); font-size: 0.95rem; font-weight: 700; margin: 0; }
.md-tier-card__desc { font-size: 12.5px; line-height: 1.5; color: rgba(255,255,255,0.82); margin: 0 0 16px; }
.md-tier-card__desc strong { color: var(--accent); font-weight: 700; }
.md-tier-card__progress-label {
  display: flex; justify-content: space-between; font-size: 11.5px;
  color: rgba(255,255,255,0.7); margin-bottom: 6px;
}
.md-tier-card__progress-label strong { color: #fff; }
.md-tier-card__progress { height: 6px; border-radius: 999px; background: rgba(255,255,255,0.18); overflow: hidden; }
.md-tier-card__progress-fill { height: 100%; border-radius: 999px; background: var(--accent); }
.md-tier-card__bg-icon {
  position: absolute; right: -10px; bottom: -18px; font-size: 100px;
  color: rgba(255,255,255,0.08);
}

/* ---- Responsive ---- */
@media (max-width: 1080px) {
  .md-bottom-grid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .md-dash__greeting-title { font-size: 1.5rem; }
  .md-sales-header { padding: 18px 16px 4px; flex-direction: column; align-items: stretch; }
  .md-chart-area { padding: 10px 16px 18px; }
  .md-activity-header { padding: 16px 16px 12px; }
  .md-activity-table thead th, .md-activity-table tbody td { padding: 11px 16px; }
  .md-quick-actions__grid { grid-template-columns: 1fr 1fr; }
  .md-kpi-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 420px) {
  .md-kpi-grid { grid-template-columns: 1fr; }
}
`;

function DashboardStyles() {
  return <style dangerouslySetInnerHTML={{ __html: DASHBOARD_STYLES }} />;
}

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

/* Maps an order status key to one of the badge color variants. */
function statusVariant(statusKey) {
  const success = ['delivered', 'completed', 'fulfilled'];
  const pending = ['pending', 'awaiting-payment', 'awaiting-fulfillment'];
  const danger = ['cancelled', 'canceled', 'refunded', 'disputed', 'failed'];
  if (success.includes(statusKey)) return 'success';
  if (pending.includes(statusKey)) return 'pending';
  if (danger.includes(statusKey)) return 'danger';
  if (statusKey) return 'brand';
  return 'neutral';
}

function AreaChart({ data, width = 1000, height = 220 }) {
  const rows = normalizeChartRows(data);
  const max = chartMaxValue(rows);
  const padX = 30;
  const padY = 20;

  if (!rows.length) {
    return <div className="md-chart-empty">No revenue data for this period yet.</div>;
  }

  const points = rows.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - (d.value / max) * (height - padY * 2);
    return `${x},${y}`;
  });
  const line = points.join(' ');
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="md-area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(20,92,75,0.22)" />
          <stop offset="100%" stopColor="rgba(20,92,75,0)" />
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
      <div className="md-kpi-card">
        {kpi.icon && (
          <div className="md-kpi-card__bg-icon">
            <i className={`ti ${kpi.icon}`} />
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
    <div className="md-kpi-card">
      {kpi.icon && (
        <div className="md-kpi-card__bg-icon">
          <i className={`ti ${kpi.icon}`} />
        </div>
      )}
      <p className="md-kpi-card__label">{kpi.title}</p>
      <p className="md-kpi-card__value">{kpi.value}</p>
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
          <p className="md-sales-header__subtitle">Completed revenue across the selected period</p>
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
          <div className="md-chart-loading">Loading chart…</div>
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
          <p className="md-activity-empty">Loading recent orders…</p>
        ) : !orders.length ? (
          <p className="md-activity-empty">No orders yet. New orders will appear here.</p>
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
                const variant = statusVariant(statusKey);
                return (
                  <tr key={order.id}>
                    <td className="md-order-ref">#{String(order.id).slice(0, 8).toUpperCase()}</td>
                    <td>
                      <div className="md-customer-cell">
                        <div className="md-customer-avatar" aria-hidden>
                          {initials(order.buyer_name ?? 'Buyer')}
                        </div>
                        <div>
                          <div className="md-customer-name">{order.buyer_name ?? 'Buyer'}</div>
                          <div className="md-customer-tier">{timeAgo(order.created_at)}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`md-status-badge md-status-badge--${variant}`}>
                        {getOrderStatus(order.status).label}
                      </span>
                    </td>
                    <td className="md-value-cell">{formatAmount(order.seller_subtotal ?? order.total ?? 0)}</td>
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
    <div className="md-section-card" style={{ padding: '20px 22px' }}>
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
                  action.isPrimary ? 'md-quick-action-btn__icon--primary' : 'md-quick-action-btn__icon--default'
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
          {SELLER_TIER.description} <strong>{SELLER_TIER.highlight}</strong> {SELLER_TIER.remaining}
        </p>
        <div className="md-tier-card__progress-label">
          <span>Progress to Next Tier</span>
          <strong>{SELLER_TIER.progress}%</strong>
        </div>
        <div className="md-tier-card__progress">
          <div className="md-tier-card__progress-fill" style={{ width: `${SELLER_TIER.progress}%` }} />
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
        icon: 'ti-shopping-cart',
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
    <div className="md-dash">
      <DashboardStyles />

      <div>
        <h1 className="md-dash__greeting-title">Good morning, {sellerFirstName}</h1>
        <p className="md-dash__greeting-sub">
          <span className={`md-dash__status-dot${!loading ? ' md-dash__status-dot--live' : ''}`} />
          {loading
            ? 'Refreshing store analytics…'
            : lastFetchedAt
              ? `Store analytics updated ${timeAgo(lastFetchedAt)}`
              : 'Store analytics unavailable'}
        </p>
      </div>

      {error && <div className="md-dash__error">{error}</div>}

      <div className="md-kpi-grid">
        {loading && !dashboard
          ? Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="md-kpi-card" style={{ minHeight: 108, opacity: 0.5 }}>
                <p className="md-kpi-card__label">Loading…</p>
              </div>
            ))
          : kpis.map((kpi) => <KpiCard key={kpi.id} kpi={kpi} />)}
      </div>

      <SalesOverview chartData={chartData} activeFilter={range} onFilterChange={setRange} loading={loading} />

      <div className="md-bottom-grid">
        <RecentActivity orders={recentOrders} formatAmount={formatAmount} loading={loading && !dashboard} />
        <div className="md-side-stack">
          <QuickActions />
          <SellerTierCard />
        </div>
      </div>
    </div>
  );
}