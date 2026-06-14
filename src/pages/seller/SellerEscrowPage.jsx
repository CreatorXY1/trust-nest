import { useCallback, useEffect, useMemo, useState } from 'react';
import { sellerAPI } from '../../services/api';
import { currency, dateTime } from '../../utils/formatters';

const ACTIVITY_FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'HELD', label: 'Held' },
  { value: 'RELEASED', label: 'Released' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'PARTIAL_REFUND', label: 'Partial Refund' },
];

function StatCard({ label, value, tone = 'navy' }) {
  const tones = {
    navy: 'from-navy-950 to-navy-800',
    gold: 'from-gold-500 to-gold-400',
    emerald: 'from-emerald-600 to-emerald-500',
    blue: 'from-blue-600 to-blue-500',
    rose: 'from-rose-600 to-rose-500',
  };

  return (
    <div className={`rounded-2xl p-5 text-white shadow-lg bg-gradient-to-br ${tones[tone]}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="mt-2 text-2xl font-display font-bold">{value}</p>
    </div>
  );
}

function StatusPill({ status }) {
  const map = {
    HELD: 'border-blue-300 bg-blue-50 text-blue-700',
    PENDING_RELEASE: 'border-amber-300 bg-amber-50 text-amber-700',
    RELEASED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    REFUNDED: 'border-rose-300 bg-rose-50 text-rose-700',
    PARTIALLY_REFUNDED: 'border-purple-300 bg-purple-50 text-purple-700',
    FROZEN: 'border-slate-300 bg-slate-50 text-slate-700',
    COMPLETED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    PROCESSING: 'border-blue-300 bg-blue-50 text-blue-700',
    FAILED: 'border-rose-300 bg-rose-50 text-rose-700',
    PENDING: 'border-amber-300 bg-amber-50 text-amber-700',
  };
  const className = map[status] ?? 'border-gray-200 bg-gray-50 text-gray-600';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}>{status}</span>;
}

export default function SellerEscrowPage() {
  const [wallet, setWallet] = useState(null);
  const [pendingSettlements, setPendingSettlements] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [walletData, escrowData, transactions] = await Promise.all([
        sellerAPI.wallet(),
        sellerAPI.escrow(),
        sellerAPI.escrowTransactions({ type: filter, limit: 100 }),
      ]);
      setWallet(walletData.wallet);
      setPendingSettlements(escrowData.pendingSettlements ?? []);
      setActivity(transactions.transactions ?? escrowData.recentActivity ?? []);
    } catch (err) {
      setError(err.message ?? 'Failed to load escrow data.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const pendingAmount = useMemo(
    () => pendingSettlements.reduce((sum, item) => sum + Number(item.amount ?? 0), 0),
    [pendingSettlements]
  );

  const filteredActivity = useMemo(() => {
    if (filter === 'ALL') return activity;
    const map = { HELD: 'PAYMENT_HELD', RELEASED: 'RELEASE', REFUNDED: 'REFUND', PARTIAL_REFUND: 'PARTIAL_REFUND' };
    return activity.filter((entry) => entry.transactionType === map[filter]);
  }, [activity, filter]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="seller-portal-page-title">Escrow</h1>
          <p className="mt-1 text-sm text-slate-muted">Review held funds, pending settlements, releases, refunds, and audit activity.</p>
        </div>
        <button type="button" onClick={load} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-gray-50">
          Refresh
        </button>
      </div>

      {loading && <div className="min-h-[35vh] rounded-2xl border border-gray-200 bg-white p-8 text-center text-slate-muted">Loading escrow records...</div>}
      {!loading && error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}

      {!loading && wallet && (
        <>
          <div className="grid gap-4 md:grid-cols-5">
            <StatCard label="Available Balance" value={currency(wallet.available_balance ?? wallet.availableBalance ?? 0)} tone="emerald" />
            <StatCard label="Held Balance" value={currency(wallet.held_balance ?? wallet.heldBalance ?? 0)} tone="blue" />
            <StatCard label="Released Balance" value={currency(wallet.released_balance ?? wallet.releasedBalance ?? 0)} tone="gold" />
            <StatCard label="Refunded Balance" value={currency(wallet.refunded_balance ?? wallet.refundedBalance ?? 0)} tone="rose" />
            <StatCard label="Pending Releases" value={currency(pendingAmount)} tone="navy" />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-display font-bold">Escrow Activity</h2>
                  <p className="text-xs text-slate-muted">Immutable ledger entries for every fund movement.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ACTIVITY_FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFilter(item.value)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${filter === item.value ? 'border-gold-400 bg-gold-100 text-gold-700' : 'border-gray-200 bg-gray-50 text-gray-600'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-slate-muted">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Order</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivity.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-3 py-8 text-center text-slate-muted">No activity found.</td>
                      </tr>
                    ) : filteredActivity.map((entry) => (
                      <tr key={entry.id} className="border-t border-gray-100">
                        <td className="px-3 py-3 text-slate-muted">{dateTime(entry.createdAt)}</td>
                        <td className="px-3 py-3 font-semibold">{entry.orderId}</td>
                        <td className="px-3 py-3">{entry.transactionType}</td>
                        <td className="px-3 py-3 text-right font-semibold">{currency(entry.amount)}</td>
                        <td className="px-3 py-3"><StatusPill status={entry.financialState ?? entry.settlementStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="mb-4">
                <h2 className="text-lg font-display font-bold">Pending Settlements</h2>
                <p className="text-xs text-slate-muted">Orders awaiting automatic or manual release.</p>
              </div>
              <div className="space-y-3">
                {pendingSettlements.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-5 text-center text-sm text-slate-muted">
                    No pending settlements.
                  </div>
                ) : pendingSettlements.map((item) => (
                  <div key={`${item.orderId}-${item.sellerId}`} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{item.orderId}</p>
                        <p className="text-xs text-slate-muted mt-1">Expected release {dateTime(item.expectedReleaseDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-display font-bold">{currency(item.amount)}</p>
                        <StatusPill status={item.status} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
