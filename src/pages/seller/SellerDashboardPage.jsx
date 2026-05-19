import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

function sum(values) {
  return values.reduce((total, value) => total + (Number(value) || 0), 0);
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return '';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(0)}%`;
}

function greetingForHour(hour) {
  if (hour < 12) return 'Good Morning';
  if (hour < 18) return 'Good Afternoon';
  return 'Good Evening';
}

function Card({ children, style }) {
  return (
    <section
      style={{
        background: 'var(--sv-bg-card)',
        border: '1px solid var(--sv-border-light)',
        borderRadius: 16,
        boxShadow: '0 1px 4px rgba(15,23,42,0.06)',
        ...style,
      }}
    >
      {children}
    </section>
  );
}

function KpiMiniCard({ title, value, hint, tone = 'default' }) {
  const tones = {
    default: { valueColor: 'var(--sv-text)' },
    success: { valueColor: 'var(--sv-success)' },
    warn: { valueColor: 'var(--sv-warn)' },
    primary: { valueColor: 'var(--sv-money)' },
  };

  return (
    <Card style={{ padding: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)', fontWeight: 600 }}>
          {title}
        </p>
        <p
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 28,
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: '-0.02em',
            color: tones[tone]?.valueColor ?? tones.default.valueColor,
          }}
        >
          {value}
        </p>
        {hint ? <p style={{ fontSize: 12, color: 'var(--sv-text-secondary)' }}>{hint}</p> : null}
      </div>
    </Card>
  );
}

export default function SellerDashboardPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [charts, setCharts] = useState({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadDashboard() {
      try {
        setLoading(true); setError('');
        const data = await sellerAPI.dashboard();
        if (ignore) return;
        setMetrics(data.metrics ?? null);
        setRecentOrders(data.recentOrders ?? []);
        setCharts(data.charts ?? {});
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load seller dashboard.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadDashboard();
    return () => { ignore = true; };
  }, []);

  const sellerName = useMemo(() => {
    const name = String(user?.name ?? '').trim();
    return name || String(user?.email ?? '').trim() || 'Seller';
  }, [user]);

  const greeting = useMemo(() => {
    const now = new Date();
    return `${greetingForHour(now.getHours())}, ${sellerName.split(' ')[0] || sellerName}`;
  }, [sellerName]);

  const revenueDelta = useMemo(() => {
    const series = (charts.revenueByDay ?? []).map((item) => Number(item.value) || 0);
    if (series.length < 8) return null;
    const last7 = sum(series.slice(-7));
    const prev7 = sum(series.slice(-14, -7));
    if (prev7 <= 0) return null;
    return ((last7 - prev7) / prev7) * 100;
  }, [charts.revenueByDay]);

  const lowStockList = useMemo(() => {
    return (charts.lowStockProducts ?? []).slice(0, 4);
  }, [charts.lowStockProducts]);

  const activityItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    const orderItems = recentOrders
      .filter((order) => {
        if (!query) return true;
        const buyer = String(order.buyer_name ?? '').toLowerCase();
        const id = String(order.id ?? '').toLowerCase();
        return buyer.includes(query) || id.includes(query);
      })
      .slice(0, 6)
      .map((order) => {
        const status = getOrderStatus(order.status);
        return {
          key: order.id,
          title: `${status.label}: ${order.id}`,
          detail: `${order.buyer_name} · ${order.item_count} item(s) · ${currency(order.seller_subtotal)}`,
          time: order.created_at ? dateTime(order.created_at) : '',
          badgeColor: status.label === 'Completed' ? 'green' : 'blue',
          badgeLabel: status.label,
        };
      });

    const stockItems = lowStockList.map((item) => ({
      key: `stock-${item.label}`,
      title: `Low stock: ${item.label}`,
      detail: `${Math.max(0, Number(item.value) || 0)} left`,
      time: '',
      badgeColor: Number(item.value) <= 2 ? 'red' : 'yellow',
      badgeLabel: 'Stock',
    }));

    return [...stockItems, ...orderItems].slice(0, 8);
  }, [lowStockList, recentOrders, search]);

  if (loading) return (
    <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Spinner size="lg" />
    </div>
  );

  if (error) return (
    <div style={{
      borderRadius: 12, padding: 16,
      background: 'rgba(239,68,68,0.06)',
      border: '1px solid rgba(239,68,68,0.2)',
    }}>
      <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14 }}>{error}</p>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32, paddingBottom: 32 }}>
      <section style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 240 }}>
          <h1 className="seller-portal-page-title">{greeting}</h1>
          <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)', marginTop: 8 }}>
            Here’s what’s happening today.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ width: 260, maxWidth: '100%' }}>
            <input
              className="form-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search recent activity…"
              aria-label="Search recent activity"
            />
          </div>
          <Link to="/seller/analytics">
            <Button variant="secondary" icon={<ChartIcon />}>
              Analytics
            </Button>
          </Link>
        </div>
      </section>

      <section
        style={{
          display: 'grid',
          gap: 16,
          gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
          alignItems: 'stretch',
        }}
      >
        <Card style={{ gridColumn: 'span 12', padding: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--sv-text)' }}>Gross Revenue</p>
            <p
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 38,
                fontWeight: 900,
                lineHeight: 1.02,
                letterSpacing: '-0.03em',
                color: 'var(--sv-money)',
              }}
            >
              {currency(metrics?.grossRevenue ?? 0)}
            </p>
            <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)' }}>
              {revenueDelta === null
                ? 'Complete orders to start tracking month-over-month revenue changes.'
                : `${formatPercent(revenueDelta)} vs last 7 days`}
            </p>
          </div>
        </Card>

        <div style={{ gridColumn: 'span 12', display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
          <KpiMiniCard
            title="Active Orders"
            value={metrics?.activeOrders ?? 0}
            hint={metrics?.activeOrders ? 'Keep processing to maintain fast delivery.' : 'No orders are in progress right now.'}
            tone="primary"
          />
          <KpiMiniCard
            title="Low Stock Alerts"
            value={metrics?.lowStockProducts ?? 0}
            hint={metrics?.lowStockProducts ? 'Restock soon to avoid lost sales.' : 'Inventory looks healthy.'}
            tone="warn"
          />
          <KpiMiniCard
            title="Products"
            value={metrics?.activeProducts ?? 0}
            hint={`${metrics?.totalProducts ?? 0} total`}
          />
          <KpiMiniCard
            title="Completed"
            value={metrics?.completedOrders ?? 0}
            hint="Confirmed by buyers"
            tone="success"
          />
        </div>
      </section>

      <section style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <Card style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--sv-text)' }}>
              Recent Activity
            </h2>
            <Link to="/seller/orders">
              <Button size="sm" variant="ghost">View Orders →</Button>
            </Link>
          </div>

          {activityItems.length === 0 ? (
            <div style={{ padding: 8 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--sv-text)' }}>No recent activity yet.</p>
              <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)', marginTop: 8 }}>
                Publish listings and complete orders to start seeing activity here.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {activityItems.map((item) => (
                <div
                  key={item.key}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: 16,
                    borderRadius: 14,
                    border: '1px solid var(--sv-row-divider)',
                    background: 'var(--sv-bg-section)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--sv-text)', marginBottom: 4 }}>
                      {item.title}
                    </p>
                    <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)' }}>{item.detail}</p>
                    {item.time ? (
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)', marginTop: 8 }}>{item.time}</p>
                    ) : null}
                  </div>
                  <Badge color={item.badgeColor}>{item.badgeLabel}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card style={{ padding: 24 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--sv-text)' }}>
            Quick Actions
          </h2>
          <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)', marginTop: 8 }}>
            Jump into the work that keeps your store moving.
          </p>
          <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
            <Link to="/seller/products">
              <Button fullWidth icon={<BoxIcon />}>Add Product</Button>
            </Link>
            <Link to="/seller/orders">
              <Button fullWidth variant="secondary" icon={<OrderIcon />}>View Orders</Button>
            </Link>
            <Link to="/seller/inventory">
              <Button fullWidth variant="secondary" icon={<InventoryIcon />}>Update Stock</Button>
            </Link>
            <Link to="/seller/messages">
              <Button fullWidth variant="secondary" icon={<ChatIcon />}>Send Message</Button>
            </Link>
          </div>
        </Card>
      </section>
    </div>
  );
}

function BoxIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>; }
function OrderIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>; }
function ChatIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>; }
function ChartIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18" /><path strokeLinecap="round" strokeLinejoin="round" d="M7 14l3-3 4 4 6-8" /></svg>; }
function InventoryIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M5 7l1 14h12l1-14M9 7V4h6v3" /></svg>; }
