import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const metricConfigs = [
  {
    key: 'totalProducts',
    label: 'Total Products',
    hintKey: 'activeProducts',
    hintLabel: 'currently active',
    icon: <BoxIcon />,
    accentColor: 'var(--sv-metric-navy)',
    accentBg: 'var(--sv-metric-navy-bg)',
    accentBorder: 'var(--sv-metric-navy-border)',
  },
  {
    key: 'activeOrders',
    label: 'Active Orders',
    hintKey: 'completedOrders',
    hintLabel: 'completed orders',
    icon: <OrderIcon />,
    accentColor: 'var(--sv-metric-blue)',
    accentBg: 'var(--sv-metric-blue-bg)',
    accentBorder: 'var(--sv-metric-blue-border)',
  },
  {
    key: 'lowStockProducts',
    label: 'Low Stock Alerts',
    hintLabel: 'Products with stock ≤ 5',
    icon: <AlertIcon />,
    accentColor: 'var(--sv-metric-amber)',
    accentBg: 'var(--sv-metric-amber-bg)',
    accentBorder: 'var(--sv-metric-amber-border)',
  },
  {
    key: 'grossRevenue',
    label: 'Gross Revenue',
    hintLabel: 'Based on completed orders',
    isCurrency: true,
    icon: <CoinIcon />,
    accentColor: 'var(--sv-metric-sky)',
    accentBg: 'var(--sv-metric-sky-bg)',
    accentBorder: 'var(--sv-metric-sky-border)',
  },
  {
    key: 'completedOrders',
    label: 'Completed Orders',
    hintLabel: 'Confirmed by buyers',
    icon: <CheckIcon />,
    accentColor: 'var(--sv-metric-green)',
    accentBg: 'var(--sv-metric-green-bg)',
    accentBorder: 'var(--sv-metric-green-border)',
  },
];

function MetricCard({ label, value, hint, icon, accentColor, accentBg, accentBorder }) {
  return (
    <div style={{ cursor: 'default', background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', borderRadius: 14, padding: '18px 20px', boxShadow: '0 1px 4px rgba(15,23,42,0.06)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--sv-text-secondary)', letterSpacing: '0.07em', marginBottom: 10, textTransform: 'uppercase' }}>
            {label}
          </p>
          <p style={{
            fontFamily: 'var(--font-display)',
            fontSize: 28, fontWeight: 800,
            color: accentColor,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
          }}>
            {value}
          </p>
          {hint && (
            <p style={{ fontSize: 11.5, color: 'var(--sv-text-secondary)', marginTop: 6 }}>{hint}</p>
          )}
        </div>
        <div style={{
          width: 42, height: 42, borderRadius: 12,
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

export default function SellerDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);

  useEffect(() => {
    let ignore = false;
    async function loadDashboard() {
      try {
        setLoading(true); setError('');
        const data = await sellerAPI.dashboard();
        if (ignore) return;
        setMetrics(data.metrics ?? null);
        setRecentOrders(data.recentOrders ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load seller dashboard.');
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
      borderRadius: 12, padding: 20,
      background: 'rgba(239,68,68,0.06)',
      border: '1px solid rgba(239,68,68,0.2)',
    }}>
      <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14 }}>{error}</p>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>

      {/* Page header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: 'clamp(1.35rem, 5.5vw, 1.75rem)', fontWeight: 800, color: 'var(--sv-text)', letterSpacing: '-0.02em', marginBottom: 4 }}>
            Seller Dashboard
          </h1>
          <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)' }}>Overview of your listings, orders, and earnings.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', maxWidth: 360 }}>
          <Link to="/seller/listings" style={{ flex: '1 1 160px' }}>
            <Button className="inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none border border-navy-300 hover:bg-navy-400 active:scale-95 px-5 py-2.5 text-sm rounded-[10px] w-full manage-listings-btn ai-style-change-1" style="color: rgb(255, 255, 255) !important; background-color: rgb(12, 18, 27)" fullWidth>Manage Listings</Button>
          </Link>
          <Link to="/seller/orders" style={{ flex: '1 1 160px' }}>
            <Button fullWidth>Process Orders</Button>
          </Link>
        </div>
      </div>

      {/* Metrics grid */}
      <section style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        {
          metricConfigs.map((cfg) => {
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
          })
        }
      </section >

      {/* Recent orders */}
      < section style={{
        borderRadius: 16, overflow: 'hidden',
        background: 'var(--sv-bg-card)',
        border: '1px solid var(--sv-border-light)',
        boxShadow: '0 1px 4px rgba(15,23,42,0.06)',
      }}>
        {/* Section header */}
        < div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--sv-row-divider)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          background: 'var(--sv-bg-section)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 9,
              background: 'var(--sv-order-icon-bg)',
              border: '1px solid var(--sv-order-icon-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--sv-order-icon-color)',
            }}>
              <OrderIcon />
            </div>
            <h2 style={{
              fontFamily: 'Syne, sans-serif',
              fontSize: 17,
              fontWeight: 700,
              color: 'var(--sv-text)',
            }}>Recent Orders</h2>
          </div>
          <Link to="/seller/orders">
            <Button size="sm" variant="ghost">View All →</Button>
          </Link>
        </div >

        {
          recentOrders.length === 0 ? (
            <div style={{ padding: 24, fontSize: 14, color: 'var(--sv-text-secondary)', textAlign: 'center' }}>
              No seller orders yet. Your recent transactions will appear here.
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
                      borderBottom: idx < recentOrders.length - 1 ? '1px solid var(--sv-row-divider)' : 'none',
                      transition: 'background 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'var(--sv-row-hover)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{
                        width: 36, height: 36, borderRadius: 10,
                        background: 'var(--sv-order-icon-bg)',
                        border: '1px solid var(--sv-order-icon-border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 11, fontFamily: 'Syne, sans-serif', fontWeight: 700,
                        color: 'var(--sv-order-icon-color)', flexShrink: 0,
                      }}>
                        {String(idx + 1).padStart(2, '0')}
                      </div>
                      <div>
                        <p style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--sv-text)', marginBottom: 2 }}>{order.id}</p>
                        <p style={{ fontSize: 12, color: 'var(--sv-text-secondary)' }}>
                          {order.buyer_name} · {order.item_count} item(s) · {dateTime(order.created_at)}
                        </p>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <Badge
                        color={status.label === 'Completed' ? 'green' : 'blue'}
                      >
                        {status.label}
                      </Badge>
                      <p style={{ fontSize: 14, color: 'var(--sv-card-money)', fontWeight: 600, marginTop: 4, fontFamily: 'Syne, sans-serif' }}>
                        {currency(order.seller_subtotal)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        }
      </section >
    </div >
  );
}

/* Icons */
function BoxIcon() { return <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>; }
function OrderIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>; }
function AlertIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>; }
function CoinIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v2m0 8v2M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3m0 0h.01" /></svg>; }
function CheckIcon() { return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>; }