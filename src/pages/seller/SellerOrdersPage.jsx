import { useEffect, useMemo, useState } from 'react';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const NEXT_STATUS = 'CONFIRMED';
const CONFIRMABLE = new Set(['PENDING', 'PAYMENT_HELD']);
const FLOW = ['PENDING', 'CONFIRMED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'];
const BREAKOUT = new Set(['DISPUTED', 'CANCELLED']);

function canConfirm(status) { return CONFIRMABLE.has(String(status ?? '').toUpperCase()); }

function statusModifier(status) {
  return String(status ?? '').toLowerCase().replace(/_/g, '-') || 'default';
}

function flowIndex(status) {
  const s = String(status ?? '').toUpperCase();
  const norm = s === 'PAYMENT_HELD' ? 'PENDING' : s;
  const i = FLOW.indexOf(norm);
  return i === -1 ? 0 : i;
}

/* ============================================================
   Styles — built from the Ledger tokens defined in SellerShell
   (--ink, --paper, --surface, --brand, --accent, --radius-*,
   --shadow-*, --font-*). Status hues beyond what the design
   system defines (delivered/shipped/out-for-delivery) reuse the
   same extension palette as the analytics page for consistency.

   Added for this pass: the status rail (.md-order-rail*) and the
   dispute/cancel breakout row (.md-order-breakout*), plus a small
   header stat chip (.md-orders-stat) — all built from the same
   tokens above, nothing hardcoded outside that palette.
   ============================================================ */
const ORDERS_STYLES = `
.md-orders-page { display: flex; flex-direction: column; gap: 22px; padding-bottom: 32px; }
.md-orders-page__header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 14px; align-items: flex-end; }
.md-orders-page__title { font-family: var(--font-display); font-size: clamp(1.6rem, 2.4vw, 2.1rem); font-weight: 700; color: var(--ink); margin: 0; letter-spacing: -0.01em; }
.md-orders-page__subtitle { font-size: 14px; color: var(--ink-soft); margin: 4px 0 0; }
.md-orders-page__note { font-size: 12.5px; color: var(--ink-faint); margin: 3px 0 0; }

.md-orders-stat { background: var(--accent-soft); border: 1px solid rgba(227,160,8,0.35); border-radius: var(--radius-md); padding: 8px 16px; text-align: center; }
.md-orders-stat__value { margin: 0; font-size: 18px; font-weight: 700; color: var(--accent-dark); font-family: var(--font-display); }
.md-orders-stat__label { margin: 0; font-size: 10.5px; color: var(--accent-dark); opacity: 0.8; letter-spacing: 0.04em; }

.md-alert { padding: 12px 16px; border-radius: var(--radius-md); font-size: 13.5px; display: flex; align-items: center; gap: 8px; }
.md-alert--danger { background: rgba(193,68,59,0.08); border: 1px solid rgba(193,68,59,0.25); color: var(--danger); }
.md-alert--success { background: rgba(47,158,100,0.08); border: 1px solid rgba(47,158,100,0.25); color: var(--success); }

.md-order-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.md-order-tab {
  display: inline-flex; align-items: center; gap: 6px;
  border: 1px solid var(--border); background: var(--surface); color: var(--ink-soft); padding: 7px 15px;
  border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer; font-family: var(--font-body);
  transition: background 0.15s var(--ease), color 0.15s var(--ease), border-color 0.15s var(--ease);
}
.md-order-tab:hover { color: var(--ink); border-color: var(--brand); }
.md-order-tab--active { background: var(--brand); border-color: var(--brand); color: #fff; }
.md-order-tab__count { font-size: 10.5px; background: rgba(0,0,0,0.08); padding: 1px 6px; border-radius: 999px; }
.md-order-tab--active .md-order-tab__count { background: rgba(255,255,255,0.22); }

.md-order-list { display: flex; flex-direction: column; gap: 14px; }
.md-order-loading { min-height: 30vh; display: flex; align-items: center; justify-content: center; }
.md-order-loading i { font-size: 28px; color: var(--brand); }
.md-order-empty { border-radius: var(--radius-lg); padding: 40px 20px; text-align: center; background: var(--surface); border: 1px solid var(--border); font-size: 13.5px; color: var(--ink-soft); box-shadow: var(--shadow-sm); }
.md-order-empty i { font-size: 26px; color: var(--ink-faint); display: block; margin-bottom: 10px; }

.md-order-card { padding: 18px 20px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); transition: box-shadow 0.18s var(--ease), border-color 0.18s var(--ease); }
.md-order-card:hover { box-shadow: var(--shadow-md); }
.md-order-card__top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.md-order-card__id-group { display: flex; gap: 12px; align-items: flex-start; }
.md-order-card__icon {
  width: 38px; height: 38px; border-radius: var(--radius-md); flex-shrink: 0; position: relative;
  background: var(--surface-sunken); border: 1px solid var(--border); color: var(--brand);
  display: flex; align-items: center; justify-content: center; font-size: 17px;
}
.md-order-card__id { font-size: 13.5px; font-weight: 700; color: var(--ink); margin: 0 0 3px; font-family: var(--font-display); }
.md-order-card__buyer { font-size: 12px; color: var(--ink-soft); margin: 0 0 2px; }
.md-order-card__created { font-size: 11px; color: var(--ink-faint); margin: 0; }
.md-order-card__amount-group { text-align: right; }
.md-order-card__money { font-size: 17px; color: var(--ink); font-weight: 700; margin: 6px 0 0; font-family: var(--font-mono); }

.md-order-items-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; margin-bottom: 18px; }
.md-order-item { border-radius: var(--radius-sm); padding: 9px 13px; background: var(--surface-sunken); border: 1px solid var(--border); }
.md-order-item__name { font-size: 12.5px; font-weight: 700; color: var(--ink); margin: 0 0 2px; }
.md-order-item__meta { font-size: 11.5px; color: var(--ink-soft); margin: 0; }

/* status progress rail — replaces the old disabled "Next Status"
   dropdown. Orders are a real fixed sequence, so a step indicator
   earns its place here (unlike a generic list). */
.md-order-rail { display: flex; align-items: center; width: 100%; padding: 14px 4px 2px; border-top: 1px solid var(--border); }
.md-order-rail__step { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
.md-order-rail__dot { width: 9px; height: 9px; border-radius: 50%; background: var(--border); }
.md-order-rail__dot--done { background: var(--brand); }
.md-order-rail__dot--current { background: var(--brand); box-shadow: 0 0 0 4px var(--accent-soft); }
.md-order-rail__label { font-size: 10px; color: var(--ink-faint); font-weight: 500; text-align: center; white-space: nowrap; }
.md-order-rail__label--active { color: var(--ink-soft); font-weight: 700; }
.md-order-rail__line { height: 2px; flex: 1; margin: 0 4px 14px; background: var(--border); }
.md-order-rail__line--done { background: var(--brand); }

.md-order-breakout { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: var(--radius-md); font-size: 12.5px; margin-top: 14px; }
.md-order-breakout--disputed { background: rgba(193,68,59,0.06); border: 1px solid rgba(193,68,59,0.2); color: var(--danger); }
.md-order-breakout--cancelled { background: var(--surface-sunken); border: 1px solid var(--border); color: var(--ink-faint); }

.md-order-update-row { display: grid; gap: 10px; grid-template-columns: minmax(0,1fr) auto; align-items: end; margin-top: 14px; }

/* status pill */
.md-order-status-pill { display: inline-block; padding: 3px 11px; border-radius: 999px; font-size: 10.5px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; border: 1px solid transparent; }
.md-order-status-pill--completed { background: rgba(47,158,100,0.12); border-color: rgba(47,158,100,0.3); color: var(--success); }
.md-order-status-pill--disputed { background: rgba(193,68,59,0.1); border-color: rgba(193,68,59,0.3); color: var(--danger); }
.md-order-status-pill--cancelled { background: var(--surface-sunken); border-color: var(--border); color: var(--ink-faint); }
.md-order-status-pill--delivered { background: rgba(29,122,140,0.12); border-color: rgba(29,122,140,0.3); color: #1D7A8C; }
.md-order-status-pill--out-for-delivery { background: rgba(217,123,41,0.12); border-color: rgba(217,123,41,0.3); color: #D97B29; }
.md-order-status-pill--shipped { background: rgba(62,111,166,0.12); border-color: rgba(62,111,166,0.3); color: #3E6FA6; }
.md-order-status-pill--payment-held, .md-order-status-pill--confirmed { background: var(--accent-soft); border-color: rgba(227,160,8,0.35); color: var(--accent-dark); }
.md-order-status-pill--pending, .md-order-status-pill--default { background: var(--surface-sunken); border-color: var(--border); color: var(--ink-soft); }

/* buttons */
.md-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 9px 16px;
  border-radius: var(--radius-md); font-size: 12.5px; font-weight: 700; font-family: var(--font-display);
  cursor: pointer; border: none; transition: background 0.15s var(--ease), border-color 0.15s var(--ease), opacity 0.15s var(--ease);
}
.md-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.md-btn--primary { background: var(--accent); color: #241a02; box-shadow: var(--shadow-sm); }
.md-btn--primary:hover:not(:disabled) { background: var(--accent-dark); }
.md-btn--secondary { background: var(--paper); color: var(--ink); border: 1px solid var(--border); }
.md-btn--secondary:hover:not(:disabled) { border-color: var(--brand); }
.md-btn--ghost { background: transparent; color: var(--ink-soft); border: 1px solid var(--border); }
.md-btn--ghost:hover:not(:disabled) { color: var(--ink); }
.md-btn--full { width: 100%; }
.md-btn i.ti-loader-2 { animation: md-orders-spin 1s linear infinite; }

/* form controls */
.md-form-label { display: flex; flex-direction: column; gap: 4px; }
.md-form-label__text { font-size: 11.5px; font-weight: 600; color: var(--ink-soft); }
.md-form-input {
  width: 100%; background: var(--paper); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 9px 13px; font-size: 13.5px; color: var(--ink); font-family: var(--font-body); outline: none;
  transition: border-color 0.18s var(--ease), background 0.2s var(--ease);
}
.md-form-input::placeholder { color: var(--ink-faint); }
.md-form-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px rgba(20,92,75,0.12); }

@keyframes md-orders-spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .md-order-card__top { flex-direction: column; }
  .md-order-card__amount-group { text-align: left; }
  .md-order-rail__label { display: none; }
}
`;

function OrdersPageStyles() {
  return <style dangerouslySetInnerHTML={{ __html: ORDERS_STYLES }} />;
}

/* ── Themed primitives ── */
function StatusPill({ status }) {
  return (
    <span className={`md-order-status-pill md-order-status-pill--${statusModifier(status)}`}>
      {getOrderStatus(status).label}
    </span>
  );
}

function StatusRail({ status }) {
  const s = String(status ?? '').toUpperCase();
  if (BREAKOUT.has(s)) {
    return (
      <div className={`md-order-breakout md-order-breakout--${s === 'DISPUTED' ? 'disputed' : 'cancelled'}`}>
        <i className={`ti ${s === 'DISPUTED' ? 'ti-alert-triangle' : 'ti-ban'}`} />
        {s === 'DISPUTED' ? 'This order is under dispute review.' : 'This order was cancelled.'}
      </div>
    );
  }
  const idx = flowIndex(s);
  return (
    <div className="md-order-rail">
      {FLOW.map((step, i) => (
        <div key={step} style={{ display: 'flex', alignItems: 'center', flex: i < FLOW.length - 1 ? 1 : 'none' }}>
          <div className="md-order-rail__step">
            <span className={`md-order-rail__dot${i < idx ? ' md-order-rail__dot--done' : ''}${i === idx ? ' md-order-rail__dot--current' : ''}`} />
            <span className={`md-order-rail__label${i === idx ? ' md-order-rail__label--active' : ''}`}>{getOrderStatus(step).label}</span>
          </div>
          {i < FLOW.length - 1 && <span className={`md-order-rail__line${i < idx ? ' md-order-rail__line--done' : ''}`} />}
        </div>
      ))}
    </div>
  );
}

function Btn({ children, onClick, loading, disabled, variant = 'secondary', fullWidth }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`md-btn md-btn--${variant}${fullWidth ? ' md-btn--full' : ''}`}
    >
      {loading ? <><i className="ti ti-loader-2" /> Saving…</> : children}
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
  const awaitingCount = useMemo(() => orders.filter((o) => canConfirm(o.status)).length, [orders]);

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

  return (
    <div className="md-orders-page">
      <OrdersPageStyles />

      {/* Header */}
      <div className="md-orders-page__header">
        <div>
          <h1 className="md-orders-page__title">Seller Orders</h1>
          <p className="md-orders-page__subtitle">Track buyer orders and confirm fulfilment.</p>
          <p className="md-orders-page__note">
            Sellers can only confirm orders. Logistics &amp; Fulfilment handles subsequent status updates.
          </p>
        </div>
        {awaitingCount > 0 && (
          <div className="md-orders-stat">
            <p className="md-orders-stat__value">{awaitingCount}</p>
            <p className="md-orders-stat__label">AWAITING CONFIRMATION</p>
          </div>
        )}
      </div>

      {/* Alert */}
      {(error || success) && (
        <div className={`md-alert ${error ? 'md-alert--danger' : 'md-alert--success'}`}>
          <i className={`ti ${error ? 'ti-alert-circle' : 'ti-circle-check'}`} />
          {error || success}
        </div>
      )}

      {/* Status tabs */}
      <div className="md-order-tabs">
        {tabs.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={`md-order-tab${filter === s ? ' md-order-tab--active' : ''}`}
          >
            {s === 'ALL' ? 'All Orders' : getOrderStatus(s).label}
            <span className="md-order-tab__count">{s === 'ALL' ? orders.length : orders.filter((o) => o.status === s).length}</span>
          </button>
        ))}
      </div>

      {/* List */}
      <section className="md-order-list">
        {loading ? (
          <div className="md-order-loading">
            <i className="ti ti-loader-2" style={{ animation: 'md-orders-spin 1s linear infinite' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="md-order-empty">
            <i className="ti ti-shopping-cart-off" />
            No orders found for this status.
          </div>
        ) : (
          filtered.map((order) => {
            const note = drafts[order.id]?.note ?? '';
            const confirmable = canConfirm(order.status);
            return (
              <article key={order.id} className="md-order-card">
                {/* Top row */}
                <div className="md-order-card__top">
                  <div className="md-order-card__id-group">
                    <div className="md-order-card__icon">
                      <i className="ti ti-shopping-cart" />
                    </div>
                    <div>
                      <p className="md-order-card__id">{order.id}</p>
                      <p className="md-order-card__buyer">{order.buyer_name} · {order.buyer_email || '—'}</p>
                      <p className="md-order-card__created">Created {dateTime(order.created_at)}</p>
                    </div>
                  </div>
                  <div className="md-order-card__amount-group">
                    <StatusPill status={order.status} />
                    <p className="md-order-card__money">{currency(order.seller_subtotal ?? 0)}</p>
                  </div>
                </div>

                {/* Items */}
                <div className="md-order-items-grid">
                  {(order.items ?? []).map((item) => (
                    <div key={item.id} className="md-order-item">
                      <p className="md-order-item__name">{item.name}</p>
                      <p className="md-order-item__meta">Qty {item.quantity} × {currency(item.price)}</p>
                    </div>
                  ))}
                </div>

                {/* Lifecycle rail (or dispute/cancel breakout) */}
                <StatusRail status={order.status} />

                {/* Confirm row — only shown while it's actually actionable */}
                {confirmable && (
                  <div className="md-order-update-row">
                    <label className="md-form-label">
                      <span className="md-form-label__text">Note for this confirmation (optional)</span>
                      <input
                        className="md-form-input"
                        placeholder="e.g., Order verified and accepted"
                        value={note}
                        onChange={(e) => setNote(order.id, e.target.value)}
                      />
                    </label>
                    <Btn onClick={() => handleConfirm(order.id)} loading={savingId === order.id} variant="primary">
                      <i className="ti ti-check" /> Confirm Order
                    </Btn>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}