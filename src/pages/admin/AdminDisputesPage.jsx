import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { adminDisputesAPI } from '../../services/api';
import { dateTime } from '../../utils/formatters';

const TABS = ['Dashboard', 'Disputes', 'Appeals'];

function StatCard({ label, value, sub }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-muted">{label}</p>
      <p className="mt-2 text-2xl font-display font-bold text-navy-950">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-dim">{sub}</p>}
    </div>
  );
}

function StatusPill({ status }) {
  const map = {
    OPEN: 'border-blue-300 bg-blue-50 text-blue-700',
    UNDER_REVIEW: 'border-amber-300 bg-amber-50 text-amber-700',
    WAITING_FOR_SELLER_RESPONSE: 'border-purple-300 bg-purple-50 text-purple-700',
    INVESTIGATION: 'border-amber-300 bg-amber-50 text-amber-700',
    RESOLUTION_PENDING: 'border-indigo-300 bg-indigo-50 text-indigo-700',
    RESOLVED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    CLOSED: 'border-slate-300 bg-slate-50 text-slate-700',
    APPEALED: 'border-rose-300 bg-rose-50 text-rose-700',
  };
  const className = map[status] ?? 'border-gray-200 bg-gray-50 text-gray-600';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}>{status}</span>;
}

export default function AdminDisputesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('Dashboard');
  const [analytics, setAnalytics] = useState(null);
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const [resolveForm, setResolveForm] = useState({ id: '', resolutionType: 'BUYER_WINS', decisionSummary: '', correctionReason: '', refundAmount: '' });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [analyticsData, disputesData] = await Promise.all([
        adminDisputesAPI.analytics(),
        adminDisputesAPI.list({ limit: 100 }),
      ]);
      setAnalytics(analyticsData);
      setDisputes(disputesData.disputes || []);
    } catch (err) {
      setError(err.message || 'Failed to load dispute data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResolve = async (e) => {
    e.preventDefault();
    if (!resolveForm.id || !resolveForm.decisionSummary) return;
    try {
      setActionLoading(true);
      setError('');
      setSuccess('');
      await adminDisputesAPI.resolve(resolveForm.id, {
        resolutionType: resolveForm.resolutionType,
        decisionSummary: resolveForm.decisionSummary,
        correctionReason: resolveForm.correctionReason,
        refundAmount: parseFloat(resolveForm.refundAmount) || 0
      });
      setSuccess(`Dispute ${resolveForm.id} resolved successfully.`);
      setResolveForm({ id: '', resolutionType: 'BUYER_WINS', decisionSummary: '', correctionReason: '', refundAmount: '' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to resolve dispute.');
    } finally {
      setActionLoading(false);
    }
  };

  if (!user || user.role !== 'admin') {
    return <div className="p-8 text-center text-rose-600">Access Denied</div>;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-navy-950">Investigation Center</h1>
          <p className="mt-2 text-slate-muted">Manage marketplace disputes, evidence, and appeals.</p>
        </div>
      </div>

      {error && <div className="mb-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {success && <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">{success}</div>}

      <div className="mb-6 flex gap-2 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-semibold transition-colors ${tab === t ? 'border-b-2 border-gold-500 text-navy-950' : 'text-slate-muted hover:text-navy-900'
              }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-32 items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-gold-500 border-t-transparent"></div>
        </div>
      ) : (
        <div className="space-y-8">
          {tab === 'Dashboard' && analytics && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Disputes" value={analytics.totalDisputes} />
              <StatCard label="Open Cases" value={analytics.openCases} />
              <StatCard label="Resolved Cases" value={analytics.resolvedCases} />
              <StatCard label="Appealed Cases" value={analytics.appealedCases} />
              <StatCard label="Buyer Win Rate" value={`${Math.round(analytics.buyerWinRate)}%`} />
              <StatCard label="Seller Win Rate" value={`${Math.round(analytics.sellerWinRate)}%`} />
              <StatCard label="Avg Resolution Time" value={`${Math.round(analytics.avgResolutionTimeSeconds / 3600)} hrs`} />
              <StatCard label="Fraud Cases Detected" value={analytics.fraudCases} />
            </div>
          )}

          {tab === 'Disputes' && (
            <div className="grid gap-8 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-4">
                <h2 className="text-xl font-display font-bold text-navy-950">Active Disputes</h2>
                {disputes.length === 0 ? (
                  <p className="text-sm text-slate-muted">No disputes found.</p>
                ) : (
                  disputes.map((d) => (
                    <div key={d.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                      <div className="mb-4 flex items-start justify-between">
                        <div>
                          <p className="text-xs font-mono text-slate-400">ID: {d.id}</p>
                          <p className="font-semibold text-navy-950">Order: {d.orderId}</p>
                        </div>
                        <StatusPill status={d.status} />
                      </div>
                      <p className="mb-2 text-sm text-slate-700">{d.description}</p>
                      <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
                        <span>Buyer: {d.buyerName}</span>
                        <span>Seller: {d.sellerNames}</span>
                        <span>Created: {dateTime(d.createdAt)}</span>
                      </div>
                      <div className="mt-4 flex gap-2">
                        <button
                          onClick={() => setResolveForm({ ...resolveForm, id: d.id })}
                          className="rounded-lg bg-gold-100 px-3 py-1.5 text-xs font-semibold text-gold-800 hover:bg-gold-200"
                        >
                          Resolve Case
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm h-fit">
                <h3 className="mb-4 font-display text-lg font-bold text-navy-950">Resolve Dispute</h3>
                <form onSubmit={handleResolve} className="space-y-4">
                  <label className="block text-sm">
                    <span className="mb-1 block font-semibold text-navy-950">Dispute ID</span>
                    <input
                      required
                      value={resolveForm.id}
                      onChange={(e) => setResolveForm({ ...resolveForm, id: e.target.value })}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-semibold text-navy-950">Resolution Type</span>
                    <select
                      value={resolveForm.resolutionType}
                      onChange={(e) => setResolveForm({ ...resolveForm, resolutionType: e.target.value })}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
                    >
                      <option value="BUYER_WINS">Buyer Wins</option>
                      <option value="SELLER_WINS">Seller Wins</option>
                      <option value="PARTIAL_SETTLEMENT">Partial Settlement</option>
                      <option value="REPLACEMENT_APPROVED">Replacement Approved</option>
                      <option value="MUTUAL_AGREEMENT">Mutual Agreement</option>
                      <option value="ADMINISTRATIVE_OVERRIDE">Administrative Override</option>
                    </select>
                  </label>
                  {(resolveForm.resolutionType === 'BUYER_WINS' || resolveForm.resolutionType === 'PARTIAL_SETTLEMENT') && (
                    <label className="block text-sm">
                      <span className="mb-1 block font-semibold text-navy-950">Refund Amount</span>
                      <input
                        type="number"
                        step="0.01"
                        value={resolveForm.refundAmount}
                        onChange={(e) => setResolveForm({ ...resolveForm, refundAmount: e.target.value })}
                        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
                      />
                    </label>
                  )}
                  <label className="block text-sm">
                    <span className="mb-1 block font-semibold text-navy-950">Decision Summary</span>
                    <textarea
                      required
                      value={resolveForm.decisionSummary}
                      onChange={(e) => setResolveForm({ ...resolveForm, decisionSummary: e.target.value })}
                      className="min-h-[80px] w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
                    />
                  </label>
                  {resolveForm.resolutionType === 'SELLER_WINS' && (
                    <label className="block text-sm">
                      <span className="mb-1 block font-semibold text-navy-950">DELIVERED Correction Reason</span>
                      <textarea
                        required
                        maxLength={1024}
                        value={resolveForm.correctionReason}
                        onChange={(e) => setResolveForm({ ...resolveForm, correctionReason: e.target.value })}
                        className="min-h-[80px] w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
                      />
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={actionLoading || !resolveForm.id || !resolveForm.decisionSummary || (resolveForm.resolutionType === 'SELLER_WINS' && !resolveForm.correctionReason.trim())}
                    className="w-full rounded-xl bg-navy-900 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
                  >
                    {actionLoading ? 'Processing...' : 'Finalize Resolution'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {tab === 'Appeals' && (
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-display font-bold text-navy-950 mb-4">Appeals Queue</h2>
              <p className="text-sm text-slate-muted">Appeals require manual review by administrators.</p>
              {/* Future: Render appeals list */}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
