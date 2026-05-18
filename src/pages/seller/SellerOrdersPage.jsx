import { useEffect, useMemo, useState } from 'react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const SELLER_NEXT_STATUS = 'CONFIRMED';
const SELLER_CONFIRMABLE_STATUSES = new Set(['PENDING', 'PAYMENT_HELD']);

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
    case 'COMPLETED': return '#16a34a';
    case 'DISPUTED': return '#dc2626';
    case 'DELIVERED': return '#0d9488';
    case 'OUT_FOR_DELIVERY': return '#ea580c';
    case 'SHIPPED': return '#2563eb';
    case 'CANCELLED': return '#9ca3af';
    default: return '#1d4ed8';
  }
}

function canSellerConfirm(status) {
  return SELLER_CONFIRMABLE_STATUSES.has(String(status ?? '').toUpperCase());
}

export default function SellerOrdersPage() {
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
        const data = await sellerAPI.listOrders();
        if (ignore) return;
        const nextOrders = data.orders ?? [];
        setOrders(nextOrders);
        setStatusDrafts(
          Object.fromEntries(nextOrders.map((o) => [o.id, { status: SELLER_NEXT_STATUS, note: '' }]))
        );
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load seller orders.');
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
    if (draft?.status !== SELLER_NEXT_STATUS) return;
    try {
      setSavingOrderId(orderId); setError(''); setSuccess('');
      const data = await sellerAPI.updateOrderStatus(orderId, { status: draft.status, note: draft.note });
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
        <h1 className="seller-portal-page-title">
          Seller Orders
        </h1>
        <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)' }}>Track buyer orders and update fulfillment status.</p>
        <p style={{ fontSize: 12.5, color: 'var(--sv-text-secondary)', marginTop: 4 }}>
          Sellers can only confirm orders. Logistics & Fulfillment handles processing, shipping, delivery, and cancellations.
        </p>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: error ? 'rgba(239,68,68,0.06)' : 'rgba(21,128,61,0.06)',
          border: `1px solid ${error ? 'rgba(239,68,68,0.2)' : 'rgba(21,128,61,0.2)'}`,
          color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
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
            borderRadius: 14, padding: '28px 20px', textAlign: 'center',
            background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)',
            fontSize: 14, color: 'var(--sv-text-secondary)',
            boxShadow: '0 1px 4px rgba(15,23,42,0.04)',
          }}>
            No orders found for this status filter.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const draft = statusDrafts[order.id] ?? { status: order.status, note: '' };
            const dotColor = statusDotColor(order.status);
            const confirmable = canSellerConfirm(order.status);
            return (
              <article key={order.id} className="seller-order-card" style={{ padding: '20px 22px', background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', borderRadius: 14, boxShadow: '0 1px 4px rgba(15,23,42,0.05)' }}>

                {/* Order top row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                      background: 'var(--sv-order-icon-bg)', border: '1px solid var(--sv-order-icon-border)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      position: 'relative',
                    }}>
                      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" style={{ color: 'var(--sv-order-icon-color)' }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                      <span style={{
                        position: 'absolute', bottom: -3, right: -3,
                        width: 10, height: 10, borderRadius: '50%',
                        background: dotColor,
                        border: '2px solid var(--sv-bg-card)',
                        boxShadow: `0 0 5px ${dotColor}60`,
                      }} />
                    </div>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--sv-text)', marginBottom: 3, fontFamily: 'Syne, sans-serif' }}>
                        {order.id}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--sv-text-secondary)' }}>
                        {order.buyer_name} · {order.buyer_email || 'No email'}
                      </p>
                      <p style={{ fontSize: 11.5, color: 'var(--sv-text-secondary)', marginTop: 1 }}>
                        Created {dateTime(order.created_at)}
                      </p>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <Badge color={statusBadgeColor(order.status)} className="seller-badge">
                      {getOrderStatus(order.status).label}
                    </Badge>
                    <p style={{ fontSize: 16, color: 'var(--sv-card-money)', fontWeight: 700, marginTop: 6, fontFamily: 'Syne, sans-serif' }}>
                      {currency(order.seller_subtotal ?? 0)}
                    </p>
                  </div>
                </div>

                {/* Items */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginBottom: 18 }}>
                  {(order.items ?? []).map((item) => (
                    <div key={item.id} style={{
                      borderRadius: 10, padding: '10px 14px',
                      background: 'var(--sv-bg-section)',
                      border: '1px solid var(--sv-border-light)',
                    }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--sv-text)', marginBottom: 2 }}>{item.name}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-text-secondary)' }}>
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
                  borderTop: '1px solid var(--sv-row-divider)',
                }}>
                  <label style={{ fontSize: 12.5, color: 'var(--sv-text-secondary)' }}>
                    Next Status
                    <select
                      className="form-input"
                      value={SELLER_NEXT_STATUS}
                      onChange={(e) => updateDraft(order.id, { status: e.target.value })}
                      style={{ marginTop: 6 }}
                      disabled={!confirmable}
                    >
                      <option value={SELLER_NEXT_STATUS}>{getOrderStatus(SELLER_NEXT_STATUS).label}</option>
                    </select>
                    <span style={{ display: 'block', marginTop: 5, fontSize: 11.5, color: 'var(--sv-text-secondary)' }}>
                      {confirmable ? 'Only confirmation is available from the seller portal.' : 'This order has already moved beyond seller confirmation.'}
                    </span>
                  </label>
                  <Input
                    label="Tracking Note (Optional)"
                    placeholder="e.g., Order details verified and accepted"
                    value={draft.note}
                    onChange={(e) => updateDraft(order.id, { note: e.target.value })}
                  />
                  <Button
                    type="button"
                    className="seller-btn-primary w-full sm:w-auto"
                    fullWidth
                    loading={savingOrderId === order.id}
                    disabled={!confirmable}
                    onClick={() => handleUpdateStatus(order.id)}
                  >
                    Confirm Order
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
