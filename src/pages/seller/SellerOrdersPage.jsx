import { useEffect, useMemo, useState } from 'react';
import { sellerAPI } from '../../services/api';
import { currency, dateTime, getOrderStatus } from '../../utils/formatters';

const NEXT_STATUS = 'CONFIRMED';
const CONFIRMABLE = new Set(['PENDING', 'PAYMENT_HELD']);

function canConfirm(status) { return CONFIRMABLE.has(String(status ?? '').toUpperCase()); }

function statusModifier(status) {
  return String(status ?? '').toLowerCase().replace(/_/g, '-') || 'default';
}

/* ============================================================
   Styles — built from the Ledger tokens defined in SellerShell
   (--ink, --paper, --surface, --brand, --accent, --radius-*,
   --shadow-*, --font-*). Status hues beyond what the design
   system defines (delivered/shipped/out-for-delivery) reuse the
   same extension palette as the analytics page for consistency.
   ============================================================ */
const ORDERS_STYLES = `
.md-orders-page { display: flex; flex-direction: column; gap: 22px; padding-bottom: 32px; }
.md-orders-page__title { font-family: var(--font-display); font-size: clamp(1.6rem, 2.4vw, 2.1rem); font-weight: 700; color: var(--ink); margin: 0; letter-spacing: -0.01em; }
.md-orders-page__subtitle { font-size: 14px; color: var(--ink-soft); margin: 4px 0 0; }
.md-orders-page__note { font-size: 12.5px; color: var(--ink-faint); margin: 3px 0 0; }

.md-alert { padding: 12px 16px; border-radius: var(--radius-md); font-size: 13.5px; }
.md-alert--danger { background: rgba(193,68,59,0.08); border: 1px solid rgba(193,68,59,0.25); color: var(--danger); }
.md-alert--success { background: rgba(47,158,100,0.08); border: 1px solid rgba(47,158,100,0.25); color: var(--success); }

.md-order-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.md-order-tab {
  border: 1px solid var(--border); background: var(--surface); color: var(--ink-soft); padding: 7px 15px;
  border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer; font-family: var(--font-body);
  transition: background 0.15s var(--ease), color 0.15s var(--ease), border-color 0.15s var(--ease);
}
.md-order-tab:hover { color: var(--ink); border-color: var(--brand); }
.md-order-tab--active { background: var(--brand); border-color: var(--brand); color: #fff; }

.md-order-list { display: flex; flex-direction: column; gap: 14px; }
.md-order-loading { min-height: 40vh; display: flex; align-items: center; justify-content: center; }
.md-order-loading i { font-size: 32px; color: var(--brand); }
.md-order-empty { border-radius: var(--radius-lg); padding: 28px 20px; text-align: center; background: var(--surface); border: 1px solid var(--border); font-size: 14px; color: var(--ink-soft); box-shadow: var(--shadow-sm); }

.md-order-card { padding: 20px 22px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); transition: box-shadow 0.18s var(--ease), border-color 0.18s var(--ease); }
.md-order-card:hover { box-shadow: var(--shadow-md); }
.md-order-card__top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.md-order-card__id-group { display: flex; gap: 12px; align-items: flex-start; }
.md-order-card__icon {
  width: 40px; height: 40px; border-radius: var(--radius-md); flex-shrink: 0; position: relative;
  background: var(--surface-sunken); border: 1px solid var(--border); color: var(--brand);
  display: flex; align-items: center; justify-content: center; font-size: 18px;
}
.md-order-card__id { font-size: 14px; font-weight: 700; color: var(--ink); margin: 0 0 3px; font-family: var(--font-display); }
.md-order-card__buyer { font-size: 12px; color: var(--ink-soft); margin: 0 0 2px; }
.md-order-card__created { font-size: 11.5px; color: var(--ink-faint); margin: 0; }
.md-order-card__amount-group { text-align: right; }
.md-order-card__money { font-size: 17px; color: var(--ink); font-weight: 700; margin: 6px 0 0; font-family: var(--font-mono); }

.md-order-items-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; margin-bottom: 18px; }
.md-order-item { border-radius: var(--radius-sm); padding: 10px 14px; background: var(--surface-sunken); border: 1px solid var(--border); }
.md-order-item__name { font-size: 13px; font-weight: 700; color: var(--ink); margin: 0 0 2px; }
.md-order-item__meta { font-size: 12px; color: var(--ink-soft); margin: 0; }

.md-order-update-row { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); align-items: end; padding-top: 16px; border-top: 1px solid var(--border); }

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

/* status dot on the order icon */
.md-order-dot { position: absolute; bottom: -3px; right: -3px; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--surface); }
.md-order-dot--completed { background: var(--success); box-shadow: 0 0 5px rgba(47,158,100,0.5); }
.md-order-dot--disputed { background: var(--danger); box-shadow: 0 0 5px rgba(193,68,59,0.5); }
.md-order-dot--cancelled { background: var(--ink-faint); }
.md-order-dot--delivered { background: #1D7A8C; box-shadow: 0 0 5px rgba(29,122,140,0.5); }
.md-order-dot--out-for-delivery { background: #D97B29; box-shadow: 0 0 5px rgba(217,123,41,0.5); }
.md-order-dot--shipped { background: #3E6FA6; box-shadow: 0 0 5px rgba(62,111,166,0.5); }
.md-order-dot--payment-held, .md-order-dot--confirmed { background: var(--accent); box-shadow: 0 0 5px rgba(227,160,8,0.5); }
.md-order-dot--pending, .md-order-dot--default { background: var(--ink-faint); }

/* buttons */
.md-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 16px;
  border-radius: var(--radius-md); font-size: 13px; font-weight: 700; font-family: var(--font-display);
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
.md-form-label__text { font-size: 12px; font-weight: 600; color: var(--ink-soft); }
.md-form-hint { font-size: 11px; color: var(--ink-faint); }
.md-form-input, .md-form-select {
  width: 100%; background: var(--paper); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 9px 13px; font-size: 13.5px; color: var(--ink); font-family: var(--font-body); outline: none;
  transition: border-color 0.18s var(--ease), background 0.2s var(--ease);
}
.md-form-input::placeholder { color: var(--ink-faint); }
.md-form-input:focus, .md-form-select:focus { border-color: var(--brand); box-shadow: 0 0 0 3px rgba(20,92,75,0.12); }
.md-form-select {
  padding-right: 34px; appearance: none; -webkit-appearance: none; cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6' fill='none'%3E%3Cpath d='M1 1L5 5L9 1' stroke='%238A978F' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 12px center;
}
.md-form-select:disabled { cursor: not-allowed; opacity: 0.7; }

@keyframes md-orders-spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .md-order-card__top { flex-direction: column; }
  .md-order-card__amount-group { text-align: left; }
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

function Dot({ status }) {
  return <span className={`md-order-dot md-order-dot--${statusModifier(status)}`} />;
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
      <div>
        <h1 className="md-orders-page__title">Seller Orders</h1>
        <p className="md-orders-page__subtitle">Track buyer orders and confirm fulfilment.</p>
        <p className="md-orders-page__note">
          Sellers can only confirm orders. Logistics &amp; Fulfilment handles subsequent status updates.
        </p>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div className={`md-alert ${error ? 'md-alert--danger' : 'md-alert--success'}`}>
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
          <div className="md-order-empty">No orders found for this status.</div>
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
                      <Dot status={order.status} />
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

                {/* Update row */}
                <div className="md-order-update-row">
                  <label className="md-form-label">
                    <span className="md-form-label__text">Next Status</span>
                    <select className="md-form-select" disabled defaultValue={NEXT_STATUS}>
                      <option value={NEXT_STATUS}>{getOrderStatus(NEXT_STATUS).label}</option>
                    </select>
                    <span className="md-form-hint">
                      {confirmable ? 'Only confirmation is available here.' : 'Already beyond seller confirmation.'}
                    </span>
                  </label>
                  <label className="md-form-label">
                    <span className="md-form-label__text">Tracking Note (optional)</span>
                    <input
                      className="md-form-input"
                      placeholder="e.g., Order verified and accepted"
                      value={note}
                      onChange={(e) => setNote(order.id, e.target.value)}
                    />
                  </label>
                  <Btn onClick={() => handleConfirm(order.id)} loading={savingId === order.id} disabled={!confirmable} variant="primary" fullWidth>
                    Confirm Order
                  </Btn>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}