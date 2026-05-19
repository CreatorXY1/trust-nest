import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  dashboardKpis,
  salesChartData,
  salesChartLabels,
  salesTimeFilters,
  recentOrders,
  quickActions,
  sellerTier,
} from './data/sellerMockData';
import { useAuth } from '../../context/AuthContext';

/* ============================================================
   SVG Area Chart
   ============================================================ */
function AreaChart({ data, width = 1000, height = 240 }) {
  const padX = 30;
  const padY = 30;
  const max = Math.max(...data.map((d) => d.value));
  const points = data.map((d, i) => {
    const x = padX + (i * (width - padX * 2)) / Math.max(1, data.length - 1);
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
      <polygon points={area} fill="url(#md-area-grad)" />
      <polyline points={line} className="md-chart-line" />
    </svg>
  );
}

/* ============================================================
   KPI Card
   ============================================================ */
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

  if (kpi.variant === 'avatars') {
    return (
      <div className="md-kpi-card">
        <p className="md-kpi-card__label">{kpi.title}</p>
        <p className="md-kpi-card__value">{kpi.value}</p>
        <div className="md-avatar-stack">
          {kpi.avatars.map((avatar) => (
            <img key={avatar.src} src={avatar.src} alt={avatar.alt} />
          ))}
          <div className="md-avatar-stack__count">+{kpi.avatarOverflow}</div>
        </div>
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

  // Default variant (revenue)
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
        {kpi.change && (
          <div className="md-kpi-card__change">
            <i className="ti ti-trending-up" />
            {kpi.change}
            {kpi.changeLabel && <span>{kpi.changeLabel}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   Sales Overview Section
   ============================================================ */
function SalesOverview() {
  const [activeFilter, setActiveFilter] = useState('30D');

  return (
    <div className="md-section-card">
      <div className="md-sales-header">
        <div>
          <h3 className="md-sales-header__title">Sales Overview</h3>
          <p className="md-sales-header__subtitle">
            Monitoring transaction volume across your active regions
          </p>
        </div>
        <div className="md-time-filter">
          {salesTimeFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              className={`md-time-filter__btn${activeFilter === filter ? ' md-time-filter__btn--active' : ''}`}
              onClick={() => setActiveFilter(filter)}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>
      <div className="md-chart-area">
        <AreaChart data={salesChartData} />
        <div className="md-chart-labels">
          {salesChartLabels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Recent Activity Table
   ============================================================ */
function RecentActivity() {
  return (
    <div className="md-section-card" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="md-activity-header">
        <div className="md-activity-header__left">
          <i className="ti ti-activity" />
          <h3>Recent Activity</h3>
        </div>
        <button type="button" className="md-activity-header__btn">
          View Logs
        </button>
      </div>
      <div style={{ flex: 1, overflowX: 'auto' }}>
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
            {recentOrders.map((order) => (
              <tr key={order.id}>
                <td className="md-order-ref">{order.id}</td>
                <td>
                  <div className="md-customer-cell">
                    <img
                      src={order.customerAvatar}
                      alt={order.customerName}
                      className="md-customer-avatar"
                      loading="lazy"
                    />
                    <div>
                      <div className="md-customer-name">{order.customerName}</div>
                      <div className="md-customer-tier">{order.customerTier}</div>
                    </div>
                  </div>
                </td>
                <td style={{ textAlign: 'center' }}>
                  <span className={`md-status-badge md-status-badge--${order.status}`}>
                    {order.status}
                  </span>
                </td>
                <td className="md-value-cell">{order.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================
   Quick Actions Panel
   ============================================================ */
function QuickActions() {
  return (
    <div className="md-section-card" style={{ padding: '2.5rem' }}>
      <h3 className="md-quick-actions__title">
        <i className="ti ti-bolt" />
        Quick Actions
      </h3>
      <div className="md-quick-actions__grid">
        {quickActions.map((action) => (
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

/* ============================================================
   Seller Tier Card
   ============================================================ */
function SellerTierCard() {
  return (
    <div className="md-tier-card">
      <div className="md-tier-card__content">
        <div className="md-tier-card__header">
          <div className="md-tier-card__icon">
            <i className="ti ti-award" />
          </div>
          <h4 className="md-tier-card__title">Seller Tier: {sellerTier.tier}</h4>
        </div>
        <p className="md-tier-card__desc">
          {sellerTier.description}{' '}
          <strong>{sellerTier.highlight}</strong> {sellerTier.remaining}
        </p>
        <div className="md-tier-card__progress-label">
          <span>Progress to Next Tier</span>
          <strong>{sellerTier.progress}%</strong>
        </div>
        <div className="md-tier-card__progress">
          <div
            className="md-tier-card__progress-fill"
            style={{ width: `${sellerTier.progress}%` }}
          />
        </div>
      </div>
      <div className="md-tier-card__bg-icon">
        <i className="ti ti-trophy" />
      </div>
    </div>
  );
}

/* ============================================================
   Dashboard Page
   ============================================================ */
export default function SellerDashboardPage() {
  const { user } = useAuth();
  const sellerFirstName = (user?.name ?? user?.email ?? 'Seller').split(' ')[0];

  return (
    <>
      {/* Greeting */}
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
              background: 'var(--md-emerald)',
              display: 'inline-block',
            }}
          />
          Store analytics updated 2 minutes ago
        </p>
      </div>

      {/* KPI Cards */}
      <div className="md-kpi-grid">
        {dashboardKpis.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </div>

      {/* Sales Overview */}
      <SalesOverview />

      {/* Bottom Grid */}
      <div className="md-bottom-grid">
        <RecentActivity />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <QuickActions />
          <SellerTierCard />
        </div>
      </div>
    </>
  );
}
