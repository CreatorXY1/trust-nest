import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { resellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const metricConfigs = [
  {
    key: 'totalProducts',
    label: 'Total Products',
    hintKey: 'activeProducts',
    hintLabel: 'currently active',
    icon: <BoxIcon />,
    accentColor: 'rgba(139,92,246,0.9)',
    accentBg: 'rgba(124,58,237,0.12)',
    accentBorder: 'rgba(124,58,237,0.25)',
  },
  {
    key: 'activeOrders',
    label: 'Active Orders',
    hintKey: 'completedOrders',
    hintLabel: 'completed orders',
    icon: <OrderIcon />,
    accentColor: 'rgba(167,139,250,0.9)',
    accentBg: 'rgba(109,58,220,0.12)',
    accentBorder: 'rgba(109,58,220,0.25)',
  },
  {
    key: 'lowStockProducts',
    label: 'Low Stock Alerts',
    hintLabel: 'Products with stock ≤ 5',
    icon: <AlertIcon />,
    accentColor: 'rgba(251,191,36,0.9)',
    accentBg: 'rgba(245,158,11,0.1)',
    accentBorder: 'rgba(245,158,11,0.2)',
  },
  {
    key: 'grossRevenue',
    label: 'Gross Revenue',
    hintLabel: 'Based on completed orders',
    isCurrency: true,
    icon: <CoinIcon />,
    accentColor: 'rgba(251,191,36,1)',
    accentBg: 'rgba(245,158,11,0.12)',
    accentBorder: 'rgba(245,158,11,0.28)',
  },
  {
    key: 'completedOrders',
    label: 'Completed Orders',
    hintLabel: 'Confirmed by buyers',
    icon: <CheckIcon />,
    accentColor: 'rgba(74,222,128,0.9)',
    accentBg: 'rgba(34,197,94,0.1)',
    accentBorder: 'rgba(34,197,94,0.22)',
  },
];

function MetricCard({ label, value, hint, icon, accentColor, accentBg, accentBorder }) {
  return (
    <div className="seller-metric-card" style={{ cursor: 'default' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--sv-muted)', letterSpacing: '0.04em', marginBottom: 10 }}>
            {label.toUpperCase()}
          </p>
          <p style={{
            fontFamily: 'Syne, sans-serif',
            fontSize: 28, fontWeight: 800,
            color: accentColor,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
          }}>
            {value}
          </p>
          {hint && (
            <p style={{ fontSize: 11.5, color: 'var(--sv-dim)', marginTop: 6 }}>{hint}</p>
          )}
        </div>
        <div style={{
          width: 42, height: 42, borderRadius: 13,
          background: accentBg,
          border: `1px solid ${accentBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: accentColor, flexShrink: 0,
        }}>
          {icon}
        </div>
      </div>
    </div>
  );
}

export default function ResellerDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);

  useEffect(() => {
    let ignore = false;
    async function loadDashboard() {
      try {
        setLoading(true); setError('');
        const data = await resellerAPI.dashboard();
        if (ignore) return;
        setMetrics(data.metrics ?? null);
        setRecentOrders(data.recentOrders ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load reseller dashboard.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadDashboard();
    return () => { ignore = true; };
  }, []);

  if (loading) return (
    <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Spinner size="lg" />
    </div>
  );

  if (error) return (
    <div style={{
      borderRadius: 16, padding: 20,
      background: 'rgba(239,68,68,0.08)',
      border: '1px solid rgba(239,68,68,0.25)',
    }}>
      <p style={{ color: '#f87171', fontSize: 14 }}>{error}</p>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>

      {/* Page header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: 'clamp(1.35rem, 5.5vw, 1.75rem)', fontWeight: 800, color: '#f0ecff', letterSpacing: '-0.02em', marginBottom: 4 }}>
            Reseller Dashboard
          </h1>
          <p style={{ fontSize: 14, color: 'var(--sv-muted)' }}>Overview of your listings, orders, and earnings.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', maxWidth: 360 }}>
          <Link to="/reseller/products" style={{ flex: '1 1 160px' }}>
            <Button variant="secondary" className="seller-btn-secondary" fullWidth>Manage Products</Button>
          </Link>
          <Link to="/reseller/orders" style={{ flex: '1 1 160px' }}>
            <Button className="seller-btn-primary" fullWidth>Process Orders</Button>
          </Link>
        </div>
      </div>

      {/* Metrics grid */}
      <section style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        {metricConfigs.map((cfg) => {
          const raw = metrics?.[cfg.key] ?? 0;
          const value = cfg.isCurrency ? currency(raw) : raw;
          const hintVal = cfg.hintKey ? metrics?.[cfg.hintKey] ?? 0 : null;
          const hint = hintVal !== null ? `${hintVal} ${cfg.hintLabel}` : cfg.hintLabel;
          return (
            <MetricCard
              key={cfg.key}
              label={cfg.label}
              value={value}
              hint={hint}
              icon={cfg.icon}
              accentColor={cfg.accentColor}
              accentBg={cfg.accentBg}
              accentBorder={cfg.accentBorder}
            />
          );
        })}
      </section>

      {/* Recent orders */}
      <section style={{
        borderRadius: 18, overflow: 'hidden',
        background: 'rgba(14,9,28,0.7)',
        border: '1px solid var(--sv-border)',
      }}>
        {/* Section header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid rgba(100,72,200,0.14)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          background: 'rgba(20,14,40,0.5)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 9,
              background: 'rgba(124,58,237,0.14)',
              border: '1px solid rgba(124,58,237,0.28)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#a78bfa',
            }}>
              <OrderIcon />
            </div>
            <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: 17, fontWeight: 700, color: '#f0ecff' }}>Recent Orders</h2>
          </div>
          <Link to="/reseller/orders">
            <Button size="sm" variant="ghost" className="seller-btn-ghost">View All →</Button>
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <div style={{ padding: 24, fontSize: 14, color: 'var(--sv-muted)', textAlign: 'center' }}>
            No reseller orders yet. Your recent transactions will appear here.
          </div>
        ) : (
          <div>
            {recentOrders.map((order, idx) => {
              const status = getOrderStatus(order.status);
              return (
                <div
                  key={order.id}
                  style={{
                    padding: '14px 20px',
                    display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                    borderBottom: idx < recentOrders.length - 1 ? '1px solid rgba(100,72,200,0.1)' : 'none',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(22,15,46,0.5)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 36, height: 36, borderRadius: 10,
                      background: 'rgba(124,58,237,0.1)',
                      border: '1px solid rgba(124,58,237,0.2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11, fontFamily: 'Syne, sans-serif', fontWeight: 700,
                      color: '#a78bfa', flexShrink: 0,
                    }}>
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                    <div>
                      <p style={{ fontSize: 13.5, fontWeight: 600, color: '#f0ecff', marginBottom: 2 }}>{order.id}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>
                        {order.buyer_name} · {order.item_count} item(s) · {dateTime(order.created_at)}
                      </p>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <Badge
                      color={status.label === 'Completed' ? 'green' : 'blue'}
                      className={status.label !== 'Completed' ? 'seller-badge' : ''}
                    >
                      {status.label}
                    </Badge>
                    <p style={{ fontSize: 14, color: 'var(--sv-money)', fontWeight: 600, marginTop: 4, fontFamily: 'Syne, sans-serif' }}>
                      {currency(order.seller_subtotal)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* Icons */
function BoxIcon() { return <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>; }
function OrderIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>; }
function AlertIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>; }
function CoinIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v2m0 8v2M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3m0 0h.01" /></svg>; }
function CheckIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>; }
