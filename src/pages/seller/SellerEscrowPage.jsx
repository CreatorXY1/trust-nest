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

/* Same card family as the Disputes page (white, slate border,
   rounded-xl, shadow-sm) instead of the old full-bleed navy/gold
   gradients — a small colored icon chip carries the "tone" now,
   rather than the whole card being a solid color block. */
const STAT_TONES = {
  emerald: { chip: 'bg-emerald-50 text-emerald-600', icon: 'ti-wallet' },
  blue: { chip: 'bg-blue-50 text-blue-600', icon: 'ti-lock' },
  amber: { chip: 'bg-amber-50 text-amber-600', icon: 'ti-clock' },
  rose: { chip: 'bg-rose-50 text-rose-600', icon: 'ti-rotate-2' },
  primary: { chip: 'bg-primary-50 text-primary-600', icon: 'ti-hourglass' },
};

function StatCard({ label, value, tone = 'primary' }) {
  const t = STAT_TONES[tone] ?? STAT_TONES.primary;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${t.chip} mb-3`}>
        <i className={`ti ${t.icon} text-base`} />
      </div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
    </div>
  );
}

function StatusPill({ status }) {
  const map = {
    HELD: 'border-blue-200 bg-blue-50 text-blue-600',
    PENDING_RELEASE: 'border-amber-200 bg-amber-50 text-amber-600',
    RELEASED: 'border-emerald-200 bg-emerald-50 text-emerald-600',
    REFUNDED: 'border-rose-200 bg-rose-50 text-rose-600',
    PARTIALLY_REFUNDED: 'border-purple-200 bg-purple-50 text-purple-600',
    FROZEN: 'border-slate-200 bg-slate-100 text-slate-500',
    COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-600',
    PROCESSING: 'border-blue-200 bg-blue-50 text-blue-600',
    FAILED: 'border-rose-200 bg-rose-50 text-rose-600',
    PENDING: 'border-amber-200 bg-amber-50 text-amber-600',
  };
  const className = map[status] ?? 'border-slate-200 bg-slate-50 text-slate-500';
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
          <h1 className="text-2xl font-bold text-slate-800">Escrow</h1>
          <p className="mt-1 text-sm text-slate-500">Review held funds, pending settlements, releases, refunds, and audit activity.</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <i className="ti ti-refresh text-base" /> Refresh
        </button>
      </div>

      {loading && (
        <div className="min-h-[35vh] flex items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
          Loading escrow records...
        </div>
      )}
      {!loading && error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</div>
      )}

      {!loading && wallet && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Available Balance" value={currency(wallet.available_balance ?? wallet.availableBalance ?? 0)} tone="emerald" />
            <StatCard label="Held Balance" value={currency(wallet.held_balance ?? wallet.heldBalance ?? 0)} tone="blue" />
            <StatCard label="Released Balance" value={currency(wallet.released_balance ?? wallet.releasedBalance ?? 0)} tone="amber" />
            <StatCard label="Refunded Balance" value={currency(wallet.refunded_balance ?? wallet.refundedBalance ?? 0)} tone="rose" />
            <StatCard label="Pending Releases" value={currency(pendingAmount)} tone="primary" />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] items-start">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-800">Escrow Activity</h2>
                  <p className="text-xs text-slate-500">Immutable ledger entries for every fund movement.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ACTIVITY_FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFilter(item.value)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${filter === item.value ? 'border-primary-300 bg-primary-50 text-primary-700' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-primary-200'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 rounded-l-lg">Date</th>
                      <th className="px-3 py-2">Order</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 rounded-r-lg">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivity.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-3 py-10 text-center text-slate-400">No activity found.</td>
                      </tr>
                    ) : filteredActivity.map((entry) => (
                      <tr key={entry.id} className="border-t border-slate-100">
                        <td className="px-3 py-3 text-slate-500">{dateTime(entry.createdAt)}</td>
                        <td className="px-3 py-3 font-semibold text-slate-800">{entry.orderId}</td>
                        <td className="px-3 py-3 text-slate-600">{entry.transactionType}</td>
                        <td className="px-3 py-3 text-right font-semibold text-slate-800">{currency(entry.amount)}</td>
                        <td className="px-3 py-3"><StatusPill status={entry.financialState ?? entry.settlementStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-slate-800">Pending Settlements</h2>
                <p className="text-xs text-slate-500">Orders awaiting automatic or manual release.</p>
              </div>
              <div className="space-y-3">
                {pendingSettlements.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    No pending settlements.
                  </div>
                ) : pendingSettlements.map((item) => (
                  <div key={`${item.orderId}-${item.sellerId}`} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-800">{item.orderId}</p>
                        <p className="text-xs text-slate-500 mt-1">Expected release {dateTime(item.expectedReleaseDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-800">{currency(item.amount)}</p>
                        <div className="mt-1"><StatusPill status={item.status} /></div>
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