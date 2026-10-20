import { useCallback, useEffect, useMemo, useState } from 'react';
import { sellerAPI } from '../../services/api';
import { currency, dateTime } from '../../utils/formatters';

const ACTIVITY_FILTERS = [
  { value: 'ALL',            label: 'All' },
  { value: 'HELD',           label: 'Held' },
  { value: 'RELEASED',       label: 'Released' },
  { value: 'REFUNDED',       label: 'Refunded' },
  { value: 'PARTIAL_REFUND', label: 'Partial Refund' },
];

/* ── Stat card — uses --sv-* tokens ── */
function StatCard({ label, value }) {
  return (
    <div style={{
      background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 14,
      padding: '16px 18px', boxShadow: 'var(--md-shadow-card)', position: 'relative', overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'var(--sv-text)', borderRadius: '14px 14px 0 0' }} />
      <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700, color: 'var(--sv-muted)', letterSpacing: '.03em' }}>{label}</p>
      <p style={{ margin: 0, fontFamily: 'var(--md-font-display)', fontSize: 22, fontWeight: 900, color: 'var(--sv-text)' }}>{value}</p>
    </div>
  );
}

/* ── Status pill — uses --sv-* tokens ── */
const STATUS_COLOR = {
  HELD:               { color: 'var(--status-info)', bg: 'var(--status-info-bg)', border: 'var(--status-info-border)' },
  PAYMENT_HELD:       { color: 'var(--status-info)', bg: 'var(--status-info-bg)', border: 'var(--status-info-border)' },
  PENDING_RELEASE:    { color: 'var(--status-warning)', bg: 'var(--status-warning-bg)', border: 'var(--status-warning-border)' },
  RELEASED:           { color: 'var(--status-success)', bg: 'var(--status-success-bg)', border: 'var(--status-success-border)' },
  REFUNDED:           { color: 'var(--status-danger)', bg: 'var(--status-danger-bg)', border: 'var(--status-danger-border)' },
  PARTIALLY_REFUNDED: { color: 'var(--primary)', bg: 'var(--sv-accent-pale)', border: 'var(--sv-border-bright)' },
  FROZEN:             { color: 'var(--status-neutral)', bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)' },
  COMPLETED:          { color: 'var(--status-success)', bg: 'var(--status-success-bg)', border: 'var(--status-success-border)' },
  PROCESSING:         { color: 'var(--status-info)', bg: 'var(--status-info-bg)', border: 'var(--status-info-border)' },
  FAILED:             { color: 'var(--status-danger)', bg: 'var(--status-danger-bg)', border: 'var(--status-danger-border)' },
  PENDING:            { color: 'var(--status-warning)', bg: 'var(--status-warning-bg)', border: 'var(--status-warning-border)' },
};

function StatusPill({ status }) {
  const s = String(status ?? '').toUpperCase();
  const c = STATUS_COLOR[s] ?? { color: 'var(--status-neutral)', bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)' };
  return (
    <span style={{
      display: 'inline-block', padding: '2px 10px', borderRadius: 9999,
      fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase',
      color: c.color, background: c.bg, border: `1px solid ${c.border}`,
    }}>
      {s.replace(/_/g, ' ')}
    </span>
  );
}

export default function SellerEscrowPage() {
  const [wallet, setWallet] = useState(null);
  const [pendingSettlements, setPendingSettlements] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Filter is client-side only; we fetch all transactions once and filter locally
  const [filter, setFilter] = useState('ALL');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      // Fetch all transactions without a type filter (client-side filter below avoids double-filtering)
      const [walletData, escrowData, transactions] = await Promise.all([
        sellerAPI.wallet(),
        sellerAPI.escrow(),
        sellerAPI.escrowTransactions({ limit: 200 }),
      ]);
      setWallet(walletData.wallet);
      setPendingSettlements(escrowData.pendingSettlements ?? []);
      setActivity(transactions.transactions ?? escrowData.recentActivity ?? []);
    } catch (err) {
      setError(err.message ?? 'Failed to load escrow data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pendingAmount = useMemo(
    () => pendingSettlements.reduce((sum, item) => sum + Number(item.amount ?? 0), 0),
    [pendingSettlements],
  );

  // Client-side filter only — map tab values to backend transactionType strings
  const TYPE_MAP = { HELD: 'PAYMENT_HELD', RELEASED: 'RELEASE', REFUNDED: 'REFUND', PARTIAL_REFUND: 'PARTIAL_REFUND' };
  const filteredActivity = useMemo(() => {
    if (filter === 'ALL') return activity;
    const targetType = TYPE_MAP[filter];
    return activity.filter((entry) => String(entry.transactionType ?? '').toUpperCase() === targetType);
  }, [activity, filter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 className="seller-portal-page-title">Escrow</h1>
          <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
            Review held funds, pending settlements, releases, refunds, and fund movements.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: loading ? 'not-allowed' : 'pointer', background: 'var(--sv-btn-secondary-bg)', color: 'var(--sv-btn-secondary-text)', border: '1px solid var(--sv-btn-secondary-border)', opacity: loading ? .65 : 1, transition: 'all .15s' }}
        >
          <i className="ti ti-refresh" /> Refresh
        </button>
      </div>

      {/* Loading */}
      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
          <i className="ti ti-loader-2" style={{ fontSize: 28, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div style={{ padding: '12px 16px', borderRadius: 12, fontSize: 13.5, background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)', color: 'var(--status-danger)' }}>
          {error}
        </div>
      )}

      {!loading && wallet && (
        <>
          {/* Stats row */}
          <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
            <StatCard label="Available Balance"  value={currency(wallet.available_balance  ?? wallet.availableBalance  ?? 0)} />
            <StatCard label="Held Balance"        value={currency(wallet.held_balance        ?? wallet.heldBalance        ?? 0)} />
            <StatCard label="Released Balance"    value={currency(wallet.released_balance    ?? wallet.releasedBalance    ?? 0)} />
            <StatCard label="Refunded Balance"    value={currency(wallet.refunded_balance    ?? wallet.refundedBalance    ?? 0)} />
            <StatCard label="Pending Releases"    value={currency(pendingAmount)} />
          </div>

          {/* Body grid */}
          <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
            {/* Escrow Activity */}
            <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)' }}>
              <div style={{ padding: '14px 20px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 15, fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>Escrow Activity</h2>
                  <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>Immutable ledger entries for every fund movement.</p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {ACTIVITY_FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFilter(item.value)}
                      style={{
                        padding: '4px 12px', borderRadius: 9999, fontSize: 12, fontWeight: 700, cursor: 'pointer', transition: 'all .15s',
                        color:      filter === item.value ? 'var(--sv-btn-primary-text)' : 'var(--sv-muted)',
                        background: filter === item.value ? 'var(--sv-btn-primary-bg)'   : 'transparent',
                        border:     filter === item.value ? 'none'                        : '1px solid var(--sv-border-dim)',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--sv-surface-soft)' }}>
                      {['Date', 'Order', 'Type', 'Amount', 'Status'].map((h, i) => (
                        <th key={h} style={{ padding: '10px 12px', textAlign: i === 3 ? 'right' : 'left', fontSize: 11, fontWeight: 800, color: 'var(--sv-muted)', letterSpacing: '.06em', textTransform: 'uppercase', borderBottom: '1px solid var(--sv-border-dim)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivity.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--sv-muted)', fontSize: 13 }}>
                          No activity found.
                        </td>
                      </tr>
                    ) : filteredActivity.map((entry) => (
                      <tr key={entry.id} style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                        <td style={{ padding: '11px 12px', color: 'var(--sv-muted)', fontSize: 12 }}>{dateTime(entry.createdAt)}</td>
                        <td style={{ padding: '11px 12px', fontWeight: 700, color: 'var(--sv-text)', fontSize: 12 }}>{entry.orderId}</td>
                        <td style={{ padding: '11px 12px', color: 'var(--sv-muted)', fontSize: 12 }}>{String(entry.transactionType ?? '').replace(/_/g, ' ')}</td>
                        <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, color: 'var(--sv-money, var(--sv-text))' }}>{currency(entry.amount)}</td>
                        <td style={{ padding: '11px 12px' }}><StatusPill status={entry.financialState ?? entry.settlementStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pending Settlements */}
            <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)' }}>
              <div style={{ padding: '14px 20px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)' }}>
                <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 15, fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>Pending Settlements</h2>
                <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>Funds remain held until Finance & Escrow releases them.</p>
              </div>
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {pendingSettlements.length === 0 ? (
                  <div style={{ padding: '28px 16px', textAlign: 'center', border: '1px dashed var(--sv-border)', borderRadius: 12, background: 'var(--sv-surface-soft)' }}>
                    <i className="ti ti-check" style={{ fontSize: 24, color: 'var(--sv-dim)', display: 'block', marginBottom: 8 }} />
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)' }}>No pending settlements.</p>
                  </div>
                ) : pendingSettlements.map((item) => (
                  <div key={`${item.orderId}-${item.sellerId}`} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <p style={{ margin: '0 0 3px', fontWeight: 700, fontSize: 13.5, color: 'var(--sv-text)' }}>{item.orderId}</p>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--sv-muted)' }}>
                          {item.orderStatus === 'HANDOVER_VERIFIED'
                            ? 'Verified; awaiting Finance & Escrow release'
                            : 'Finance review window begins after delivery; review expected ' + dateTime(item.expectedFinanceReviewAt)}
                        </p>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ margin: '0 0 4px', fontFamily: 'var(--md-font-display)', fontWeight: 900, fontSize: 15, color: 'var(--sv-money, var(--sv-text))' }}>{currency(item.amount)}</p>
                        <StatusPill status={item.status} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
