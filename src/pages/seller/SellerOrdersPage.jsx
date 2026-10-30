import { useEffect, useMemo, useState } from 'react';
import { Truck } from 'lucide-react';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';
import ConfirmationDialog from '../../components/ui/ConfirmationDialog';
import SellerDeliveryAssignmentPanel from './DeliveryWorkspacePage';

const NEXT_STATUS = 'CONFIRMED';
const CONFIRMABLE = new Set(['PENDING', 'PAYMENT_HELD']);

function canConfirm(status) { return CONFIRMABLE.has(String(status ?? '').toUpperCase()); }
function canStartDelivery(status) { return ['CONFIRMED', 'PROCESSING'].includes(String(status ?? '').toUpperCase()); }

/* ── Themed primitives ── */
const T = {
  input: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '9px 13px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', transition: 'border-color .18s, background .25s' },
  select: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '9px 34px 9px 13px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', appearance: 'none', WebkitAppearance: 'none', backgroundImage: 'var(--sv-select-arrow)', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 11px center', cursor: 'pointer', transition: 'border-color .18s, background .25s' },
};

function StatusPill({ status }) {
  const s = String(status ?? '').toUpperCase();
  const map = {
    COMPLETED: { bg: 'var(--status-success-bg)', border: 'var(--status-success-border)', color: 'var(--status-success)' },
    DISPUTED: { bg: 'var(--status-danger-bg)', border: 'var(--status-danger-border)', color: 'var(--status-danger)' },
    CANCELLED: { bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)', color: 'var(--status-neutral)' },
    DELIVERED: { bg: 'var(--status-success-bg)', border: 'var(--status-success-border)', color: 'var(--status-success)' },
    OUT_FOR_DELIVERY: { bg: 'var(--status-warning-bg)', border: 'var(--status-warning-border)', color: 'var(--status-warning)' },
    SHIPPED: { bg: 'var(--status-info-bg)', border: 'var(--status-info-border)', color: 'var(--status-info)' },
    PAYMENT_HELD: { bg: 'var(--sv-accent-pale)', border: 'var(--sv-border-bright)', color: 'var(--sv-accent)' },
    CONFIRMED: { bg: 'var(--sv-accent-pale)', border: 'var(--sv-border-bright)', color: 'var(--sv-accent)' },
  };
  const c = map[s] ?? { bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)', color: 'var(--status-neutral)' };
  return (
    <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 9999, fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', background: c.bg, border: `1px solid ${c.border}`, color: c.color }}>
      {getOrderStatus(status).label}
    </span>
  );
}

function Dot({ status }) {
  const map = { COMPLETED: 'var(--status-success)', DISPUTED: 'var(--status-danger)', CANCELLED: 'var(--status-neutral)', DELIVERED: 'var(--status-success)', OUT_FOR_DELIVERY: 'var(--status-warning)', SHIPPED: 'var(--status-info)', PAYMENT_HELD: 'var(--sv-accent)', CONFIRMED: 'var(--sv-accent)' };
  return <span style={{ position: 'absolute', bottom: -3, right: -3, width: 10, height: 10, borderRadius: '50%', background: map[String(status ?? '').toUpperCase()] ?? 'var(--status-neutral)', border: '2px solid var(--card)' }} />;
}

function Btn({ children, onClick, loading, disabled, variant = 'secondary', fullWidth }) {
  const styles = {
    primary: { background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', border: 'none', boxShadow: 'var(--md-shadow-btn-cyan)' },
    secondary: { background: 'var(--sv-btn-secondary-bg)', color: 'var(--sv-btn-secondary-text)', border: '1px solid var(--sv-btn-secondary-border)' },
    ghost: { background: 'transparent', color: 'var(--sv-btn-ghost-text)', border: '1px solid var(--sv-border-dim)' },
  };
  return (
    <button type="button" onClick={onClick} disabled={disabled || loading}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: disabled || loading ? 'not-allowed' : 'pointer', opacity: disabled || loading ? .55 : 1, transition: 'all .15s', width: fullWidth ? '100%' : undefined, ...styles[variant] }}>
      {loading ? <><i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite' }} /> Saving…</> : children}
    </button>
  );
}

export default function SellerOrdersPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [startDeliveryModalOrder, setStartDeliveryModalOrder] = useState(null);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        setLoading(true); setError('');
        const d = await sellerAPI.listOrders();
        if (ignore) return;
        const os = d.orders ?? [];
        setOrders(os);
        setDrafts(Object.fromEntries(os.map((o) => [o.id, { note: '' }])));
      } catch (e) { if (!ignore) setError(e.message ?? 'Failed to load orders.'); }
      finally { if (!ignore) setLoading(false); }
    })();
    return () => { ignore = true; };
  }, []);

  const tabs = useMemo(() => ['ALL', ...Array.from(new Set(orders.map((o) => o.status).filter(Boolean)))], [orders]);
  const filtered = useMemo(() => filter === 'ALL' ? orders : orders.filter((o) => o.status === filter), [orders, filter]);

  function setNote(id, note) { setDrafts((p) => ({ ...p, [id]: { ...p[id], note } })); }

  async function handleConfirm(orderId) {
    try {
      setSavingId(orderId); setError(''); setSuccess('');
      const d = await sellerAPI.updateOrderStatus(orderId, { status: NEXT_STATUS, note: drafts[orderId]?.note });
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: d.status } : o));
      setSuccess(`Order ${orderId} confirmed.`);
    } catch (e) { setError(e.message ?? 'Failed to confirm order.'); }
    finally { setSavingId(''); }
  }

  async function handleStartDelivery(orderId) {
    try {
      setSavingId(orderId); setError(''); setSuccess('');
      const d = await sellerAPI.startOrderDelivery(orderId);
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: d.status } : o));
      setSuccess(`Delivery started for order ${orderId}. Assign a delivery worker below.`);
      return { ok: true };
    } catch (e) {
      const msg = e.message ?? 'Failed to start delivery.';
      setError(msg);
      return { ok: false, error: msg };
    }
    finally { setSavingId(''); }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      {/* Header */}
      <div>
        <h1 className="seller-portal-page-title">Seller Orders</h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>Confirm buyer orders and start delivery when they are ready for handoff.</p>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div style={{ padding: '12px 16px', borderRadius: 12, fontSize: 13.5, background: error ? 'var(--status-danger-bg)' : 'var(--status-success-bg)', border: `1px solid ${error ? 'var(--status-danger-border)' : 'var(--status-success-border)'}`, color: error ? 'var(--status-danger)' : 'var(--status-success)' }}>
          {error || success}
        </div>
      )}

      {/* Status tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map((s) => (
          <button key={s} type="button" onClick={() => setFilter(s)}
            className={`seller-tab${filter === s ? ' active' : ''}`}>
            {s === 'ALL' ? 'All Orders' : getOrderStatus(s).label}
          </button>
        ))}
      </div>

      {/* List */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {loading ? (
          <div style={{ minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <i className="ti ti-loader-2" style={{ fontSize: 32, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ borderRadius: 14, padding: '28px 20px', textAlign: 'center', background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', fontSize: 14, color: 'var(--sv-muted)', boxShadow: 'var(--md-shadow-card)' }}>
            No orders found for this status.
          </div>
        ) : (
          filtered.map((order) => {
            const note = drafts[order.id]?.note ?? '';
            const confirmable = canConfirm(order.status);
            const deliveryStartable = canStartDelivery(order.status) && Number(order.seller_count ?? 1) === 1;
            const multipleBusinesses = Number(order.seller_count ?? 1) > 1;
            return (
              <article key={order.id} style={{ padding: '20px 22px', background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 14, boxShadow: 'var(--md-shadow-card)', transition: 'box-shadow .18s, background .25s, border-color .25s' }}>
                {/* Top row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <div style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, background: 'var(--sv-order-icon-bg)', border: '1px solid var(--sv-order-icon-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                      <i className="ti ti-shopping-cart" style={{ fontSize: 18, color: 'var(--sv-order-icon-color)' }} />
                      <Dot status={order.status} />
                    </div>
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 3px', fontFamily: 'var(--md-font-display)' }}>{order.id}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: '0 0 2px' }}>{order.buyer_name} · {order.buyer_email || '—'}</p>
                      <p style={{ fontSize: 11.5, color: 'var(--sv-dim)', margin: 0 }}>Created {dateTime(order.created_at)}</p>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <StatusPill status={order.status} />
                    <p style={{ fontSize: 17, color: 'var(--sv-card-money)', fontWeight: 700, margin: '6px 0 0', fontFamily: 'var(--md-font-display)' }}>
                      {currency(order.seller_subtotal ?? 0)}
                    </p>
                  </div>
                </div>

                {/* Items */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginBottom: 18 }}>
                  {(order.items ?? []).map((item) => (
                    <div key={item.id} style={{ borderRadius: 10, padding: '10px 14px', background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)' }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 2px' }}>{item.name}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>Qty {item.quantity} × {currency(item.price)}</p>
                    </div>
                  ))}
                </div>

                {/* Update row — only shown for confirmable orders */}
                {confirmable ? (
                  <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', alignItems: 'end', paddingTop: 16, borderTop: '1px solid var(--sv-row-divider)' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--sv-label-color)' }}>Tracking Note (optional)</span>
                      <input style={T.input} placeholder="e.g., Order verified and accepted" value={note} onChange={(e) => setNote(order.id, e.target.value)} />
                    </label>
                    <Btn onClick={() => handleConfirm(order.id)} loading={savingId === order.id} variant="primary" fullWidth>
                      Confirm Order
                    </Btn>
                    {deliveryStartable && <Btn onClick={() => setStartDeliveryModalOrder(order)} loading={savingId === order.id} variant="secondary" fullWidth>
                      Start Delivery
                    </Btn>}
                  </div>
                ) : deliveryStartable ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', paddingTop: 16, borderTop: '1px solid var(--sv-row-divider)' }}>
                    <span style={{ flex: '1 1 240px', fontSize: 12.5, color: 'var(--sv-muted)' }}>When the order is ready, start its delivery task. You can assign a delivery worker in this Orders page.</span>
                    <Btn onClick={() => setStartDeliveryModalOrder(order)} loading={savingId === order.id} variant="primary">
                      Start Delivery
                    </Btn>
                  </div>
                ) : (
                  <div style={{ paddingTop: 12, borderTop: '1px solid var(--sv-row-divider)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="ti ti-info-circle" style={{ fontSize: 15, color: 'var(--sv-dim)', flexShrink: 0 }} />
                    <span style={{ fontSize: 12.5, color: 'var(--sv-muted)' }}>
                      This order cannot start a delivery handoff from its current status.
                    </span>
                  </div>
                )}
                {multipleBusinesses && canStartDelivery(order.status) && (
                  <p role="note" style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--sv-muted)' }}>
                    This order contains items from multiple businesses. Delivery must be arranged separately for each business order.
                  </p>
                )}
              </article>
            );
          })
        )}
      </section>

      <SellerDeliveryAssignmentPanel />

      {/* Action 1: Seller Portal — Start Delivery Confirmation Modal */}
      <ConfirmationDialog
        isOpen={Boolean(startDeliveryModalOrder)}
        onClose={() => setStartDeliveryModalOrder(null)}
        onConfirm={async () => {
          if (!startDeliveryModalOrder) return;
          const res = await handleStartDelivery(startDeliveryModalOrder.id);
          if (res?.ok) {
            setStartDeliveryModalOrder(null);
          }
          return res;
        }}
        title="Start Delivery Task?"
        description="Are you ready to initiate delivery for this buyer's order?"
        variant="primary"
        icon={<Truck size={20} />}
        details={startDeliveryModalOrder ? [
          { label: 'Order ID', value: startDeliveryModalOrder.id },
          { label: 'Customer name', value: startDeliveryModalOrder.buyer_name || '—' },
          { label: 'Product name', value: startDeliveryModalOrder.items?.map((item) => item.name).join(', ') || '—' },
          { label: 'Quantity', value: startDeliveryModalOrder.items?.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0) || (startDeliveryModalOrder.items?.length ?? 1) },
          { label: 'Order total', value: currency(startDeliveryModalOrder.seller_subtotal ?? 0) },
        ] : []}
        explanation="A delivery task will be created for this order. You can proceed to review and assign an available delivery worker."
        cancelLabel="Cancel"
        confirmLabel="Start Delivery"
        loading={savingId === startDeliveryModalOrder?.id}
      />

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
