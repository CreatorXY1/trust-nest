import { useEffect, useMemo, useState } from 'react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { resellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const STATUS_OPTIONS = [
  'CONFIRMED', 'PROCESSING', 'SHIPPED',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED',
];

function statusBadgeColor(status) {
  switch (status) {
    case 'COMPLETED': return 'green';
    case 'DISPUTED': return 'red';
    case 'DELIVERED': return 'teal';
    case 'OUT_FOR_DELIVERY': return 'orange';
    default: return 'blue';
  }
}

function statusDotColor(status) {
  switch (status) {
    case 'COMPLETED': return '#22c55e';
    case 'DISPUTED': return '#f87171';
    case 'DELIVERED': return '#2dd4bf';
    case 'OUT_FOR_DELIVERY': return '#fb923c';
    case 'SHIPPED': return '#60a5fa';
    case 'CANCELLED': return '#6b7280';
    default: return '#a78bfa';
  }
}

export default function ResellerOrdersPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [statusDrafts, setStatusDrafts] = useState({});
  const [savingOrderId, setSavingOrderId] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadOrders() {
      try {
        setLoading(true); setError('');
        const data = await resellerAPI.listOrders();
        if (ignore) return;
        const nextOrders = data.orders ?? [];
        setOrders(nextOrders);
        setStatusDrafts(
          Object.fromEntries(nextOrders.map((o) => [o.id, { status: o.status, note: '' }]))
        );
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load reseller orders.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadOrders();
    return () => { ignore = true; };
  }, []);

  const statusTabs = useMemo(
    () => ['ALL', ...Array.from(new Set(orders.map((o) => o.status).filter(Boolean)))],
    [orders]
  );

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  function updateDraft(orderId, patch) {
    setStatusDrafts((prev) => ({
      ...prev,
      [orderId]: { status: prev[orderId]?.status ?? '', note: prev[orderId]?.note ?? '', ...patch },
    }));
  }

  async function handleUpdateStatus(orderId) {
    const draft = statusDrafts[orderId];
    if (!draft?.status) return;
    try {
      setSavingOrderId(orderId); setError(''); setSuccess('');
      const data = await resellerAPI.updateOrderStatus(orderId, { status: draft.status, note: draft.note });
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: data.status } : o));
      setSuccess(`Order ${orderId} updated to ${getOrderStatus(data.status).label}.`);
    } catch (err) {
      setError(err.message ?? 'Failed to update order status.');
    } finally {
      setSavingOrderId('');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>

      {/* Header */}
      <div>
        <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: 'clamp(1.35rem, 5.5vw, 1.75rem)', fontWeight: 800, color: '#f0ecff', letterSpacing: '-0.02em', marginBottom: 4 }}>
          Reseller Orders
        </h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)' }}>Track buyer orders and update fulfillment status.</p>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: error ? 'rgba(239,68,68,0.08)' : 'rgba(34,197,94,0.08)',
          border: `1px solid ${error ? 'rgba(239,68,68,0.25)' : 'rgba(34,197,94,0.25)'}`,
          color: error ? '#f87171' : '#4ade80',
        }}>
          {error || success}
        </div>
      )}

      {/* Status tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {statusTabs.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`seller-tab${statusFilter === status ? ' active' : ''}`}
          >
            {status === 'ALL' ? 'All Orders' : getOrderStatus(status).label}
          </button>
        ))}
      </div>

      {/* Orders list */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {loading ? (
          <div style={{ minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spinner size="lg" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{
            borderRadius: 16, padding: '28px 20px', textAlign: 'center',
            background: 'rgba(14,9,28,0.6)', border: '1px solid var(--sv-border)',
            fontSize: 14, color: 'var(--sv-muted)',
          }}>
            No orders found for this status filter.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const draft = statusDrafts[order.id] ?? { status: order.status, note: '' };
            const dotColor = statusDotColor(order.status);
            return (
              <article key={order.id} className="seller-order-card" style={{ padding: '20px 22px' }}>

                {/* Order top row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    {/* Status dot + order id */}
                    <div style={{
                      width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                      background: 'rgba(124,58,237,0.1)', border: '1px solid rgba(124,58,237,0.2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      position: 'relative',
                    }}>
                      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" style={{ color: '#a78bfa' }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                      <span style={{
                        position: 'absolute', bottom: -3, right: -3,
                        width: 10, height: 10, borderRadius: '50%',
                        background: dotColor,
                        border: '2px solid var(--sv-bg-card)',
                        boxShadow: `0 0 6px ${dotColor}`,
                      }} />
                    </div>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 600, color: '#f0ecff', marginBottom: 3, fontFamily: 'Syne, sans-serif' }}>
                        {order.id}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>
                        {order.buyer_name} · {order.buyer_email || 'No email'}
                      </p>
                      <p style={{ fontSize: 11.5, color: 'var(--sv-dim)', marginTop: 1 }}>
                        Created {dateTime(order.created_at)}
                      </p>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <Badge color={statusBadgeColor(order.status)} className="seller-badge">
                      {getOrderStatus(order.status).label}
                    </Badge>
                    <p style={{ fontSize: 16, color: 'var(--sv-money)', fontWeight: 700, marginTop: 6, fontFamily: 'Syne, sans-serif' }}>
                      {currency(order.seller_subtotal ?? 0)}
                    </p>
                  </div>
                </div>

                {/* Items */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginBottom: 18 }}>
                  {(order.items ?? []).map((item) => (
                    <div key={item.id} style={{
                      borderRadius: 10, padding: '10px 14px',
                      background: 'rgba(20,14,40,0.7)',
                      border: '1px solid rgba(100,72,200,0.14)',
                    }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: '#e0d9f7', marginBottom: 2 }}>{item.name}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>
                        Qty {item.quantity} × {currency(item.price)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Update row */}
                <div style={{
                  display: 'grid', gap: 10,
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  alignItems: 'end',
                  paddingTop: 16,
                  borderTop: '1px solid rgba(100,72,200,0.12)',
                }}>
                  <label style={{ fontSize: 12.5, color: 'var(--sv-muted)' }}>
                    Next Status
                    <select
                      className="form-input"
                      value={draft.status}
                      onChange={(e) => updateDraft(order.id, { status: e.target.value })}
                      style={{ marginTop: 6 }}
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>{getOrderStatus(s).label}</option>
                      ))}
                    </select>
                  </label>
                  <Input
                    label="Tracking Note (Optional)"
                    placeholder="e.g., Package dispatched with rider #123"
                    value={draft.note}
                    onChange={(e) => updateDraft(order.id, { note: e.target.value })}
                  />
                  <Button
                    type="button"
                    className="seller-btn-primary w-full sm:w-auto"
                    fullWidth
                    loading={savingOrderId === order.id}
                    onClick={() => handleUpdateStatus(order.id)}
                  >
                    Update
                  </Button>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
