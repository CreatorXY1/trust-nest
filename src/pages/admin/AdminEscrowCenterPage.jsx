import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { adminEscrowAPI } from '../../services/api';
import { currency, dateTime } from '../../utils/formatters';
import { isAdmin } from '../../utils/rbac';

const TABS = ['Overview', 'Ledger', 'Settlements', 'Monitoring', 'Audit'];
const REFUND_TYPES = ['FULL', 'PARTIAL'];
const ADJUSTMENT_DIRECTIONS = ['CREDIT', 'DEBIT'];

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
    HELD: 'border-blue-300 bg-blue-50 text-blue-700',
    PENDING_RELEASE: 'border-amber-300 bg-amber-50 text-amber-700',
    RELEASED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    REFUNDED: 'border-rose-300 bg-rose-50 text-rose-700',
    PARTIALLY_REFUNDED: 'border-purple-300 bg-purple-50 text-purple-700',
    FROZEN: 'border-slate-300 bg-slate-50 text-slate-700',
    COMPLETED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    FAILED: 'border-rose-300 bg-rose-50 text-rose-700',
    PENDING: 'border-amber-300 bg-amber-50 text-amber-700',
    PROCESSING: 'border-blue-300 bg-blue-50 text-blue-700',
  };
  const className = map[status] ?? 'border-gray-200 bg-gray-50 text-gray-600';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}>{status}</span>;
}

function FormField({ label, children }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold text-navy-950">{label}</span>
      {children}
    </label>
  );
}

function TextInput(props) {
  return (
    <input
      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
      {...props}
    />
  );
}

function SelectInput(props) {
  return (
    <select
      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
      {...props}
    />
  );
}

function TextArea(props) {
  return (
    <textarea
      className="min-h-[86px] w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20"
      {...props}
    />
  );
}

export default function AdminEscrowCenterPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('Overview');
  const [overview, setOverview] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [monitoring, setMonitoring] = useState(null);
  const [audit, setAudit] = useState([]);
  const [feePolicy, setFeePolicy] = useState(null);
  const [feeDraft, setFeeDraft] = useState('');
  const [canUpdateFeePolicy, setCanUpdateFeePolicy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [releaseForm, setReleaseForm] = useState({ orderId: '', sellerId: '' });
  const [refundForm, setRefundForm] = useState({ orderId: '', sellerId: '', amount: '', reason: '', type: 'FULL' });
  const [freezeForm, setFreezeForm] = useState({ orderId: '', sellerId: '', reason: '' });
  const [adjustmentForm, setAdjustmentForm] = useState({ orderId: '', sellerId: '', amount: '', direction: 'CREDIT', reason: '' });

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [overviewData, ledgerData, settlementsData, monitoringData, auditData, feePolicyData] = await Promise.all([
        adminEscrowAPI.overview(),
        adminEscrowAPI.ledger({ limit: 100 }),
        adminEscrowAPI.settlements({ limit: 100 }),
        adminEscrowAPI.monitoring(),
        adminEscrowAPI.audit(),
        adminEscrowAPI.feePolicy(),
      ]);
      setOverview(overviewData.overview);
      setLedger(ledgerData.ledger ?? []);
      setSettlements(settlementsData.settlements ?? []);
      setMonitoring(monitoringData.monitoring);
      setAudit(auditData.audit ?? []);
      setFeePolicy(feePolicyData.policy);
      setFeeDraft(String(feePolicyData.policy.fee_percent));
      setCanUpdateFeePolicy(feePolicyData.canUpdate === true);
    } catch (err) {
      setError(err.message ?? 'Failed to load escrow center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const canOpen = useMemo(() => isAdmin(user), [user]);

  async function submit(action, payload) {
    try {
      setActionLoading(true);
      setError('');
      setSuccess('');
      await action(payload);
      setSuccess('Escrow action completed.');
      await loadAll();
    } catch (err) {
      setError(err.message ?? 'Escrow action failed.');
    } finally {
      setActionLoading(false);
    }
  }

  async function saveFeePolicy(event) {
    event.preventDefault();
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      const result = await adminEscrowAPI.updateFeePolicy({ feePercent: Number(feeDraft) });
      setFeePolicy(result.policy);
      setFeeDraft(String(result.policy.fee_percent));
      setSuccess('Escrow fee rate updated for all Store Hub catalog products and linked Seller listings.');
    } catch (err) {
      setError(err.message ?? 'Escrow fee rate could not be updated.');
    } finally {
      setActionLoading(false);
    }
  }

  function resetForms() {
    setReleaseForm({ orderId: '', sellerId: '' });
    setRefundForm({ orderId: '', sellerId: '', amount: '', reason: '', type: 'FULL' });
    setFreezeForm({ orderId: '', sellerId: '', reason: '' });
    setAdjustmentForm({ orderId: '', sellerId: '', amount: '', direction: 'CREDIT', reason: '' });
  }

  if (!canOpen) {
    return (
      <div className="page-container py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
          Admin access is required to open the Escrow Center.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-display font-bold text-navy-950">Admin Escrow Center</h1>
          <p className="mt-1 text-sm text-slate-muted">Monitor, release, freeze, refund, adjust, and audit marketplace escrow funds.</p>
        </div>
        <button type="button" onClick={loadAll} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-gray-50">
          Refresh
        </button>
      </div>

      {loading && <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-slate-muted">Loading escrow center...</div>}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{success}</div>}

      {!loading && overview && (
        <>
          <div className="flex flex-wrap gap-2">
            {TABS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={`rounded-full px-4 py-2 text-sm font-semibold border ${tab === item ? 'border-gold-400 bg-gold-100 text-gold-700' : 'border-gray-200 bg-white text-gray-600'}`}
              >
                {item}
              </button>
            ))}
          </div>

          {tab === 'Overview' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-labelledby="escrow-fee-policy-title">
                <h2 id="escrow-fee-policy-title" className="text-lg font-display font-bold text-navy-950">Store Hub escrow fee rate</h2>
                <p className="mt-1 text-sm text-slate-muted">This platform-wide rate is applied to Store Hub catalog products and their linked Seller listings. Finance &amp; Escrow team leaders can change it.</p>
                {canUpdateFeePolicy ? (
                  <form onSubmit={saveFeePolicy} className="mt-4 flex flex-wrap items-end gap-3">
                    <FormField label="Escrow fee %">
                      <TextInput type="number" min="0" max="100" step="0.01" required value={feeDraft} onChange={(event) => setFeeDraft(event.target.value)} />
                    </FormField>
                    <button type="submit" disabled={actionLoading || feeDraft === '' || Number(feeDraft) === Number(feePolicy?.fee_percent)} className="rounded-xl bg-navy-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      {actionLoading ? 'Saving…' : 'Update Store Hub rate'}
                    </button>
                  </form>
                ) : (
                  <p className="mt-3 text-sm font-semibold text-navy-950">Current rate: {feePolicy?.fee_percent}% <span className="font-normal text-slate-muted">(read-only; Finance &amp; Escrow team leader access required to change)</span></p>
                )}
              </section>
              <div className="grid gap-4 md:grid-cols-4">
                <StatCard label="Total Held Funds" value={currency(overview.totalHeldFunds)} />
                <StatCard label="Total Released Funds" value={currency(overview.totalReleasedFunds)} />
                <StatCard label="Total Refunded Funds" value={currency(overview.totalRefundedFunds)} />
                <StatCard label="Pending Settlements" value={overview.pendingSettlements} sub={currency(overview.pendingSettlementAmount)} />
              </div>

              <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 text-lg font-display font-bold">Seller Wallet Breakdown</h2>
                  <div className="space-y-3">
                    {(overview.sellerBreakdown ?? []).slice(0, 10).map((seller) => (
                      <div key={seller.sellerId} className="rounded-xl border border-gray-100 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold">{seller.sellerName}</p>
                            <p className="text-xs text-slate-muted">{seller.email}</p>
                          </div>
                          <p className="font-display font-bold">{currency(seller.heldBalance)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 text-lg font-display font-bold">Management Actions</h2>
                  <div className="grid gap-4">
                    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                      <h3 className="font-semibold">Force Release</h3>
                      <div className="mt-3 grid gap-2">
                        <TextInput placeholder="Order ID" value={releaseForm.orderId} onChange={(e) => setReleaseForm({ ...releaseForm, orderId: e.target.value })} />
                        <TextInput placeholder="Seller ID" value={releaseForm.sellerId} onChange={(e) => setReleaseForm({ ...releaseForm, sellerId: e.target.value })} />
                        <button type="button" disabled={actionLoading || !releaseForm.orderId} onClick={() => submit(adminEscrowAPI.release, releaseForm)} className="rounded-xl bg-navy-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                          {actionLoading ? 'Processing...' : 'Force Release'}
                        </button>
                      </div>
                    </div>
                    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                      <h3 className="font-semibold">Freeze Escrow</h3>
                      <div className="mt-3 grid gap-2">
                        <TextInput placeholder="Order ID" value={freezeForm.orderId} onChange={(e) => setFreezeForm({ ...freezeForm, orderId: e.target.value })} />
                        <TextInput placeholder="Seller ID" value={freezeForm.sellerId} onChange={(e) => setFreezeForm({ ...freezeForm, sellerId: e.target.value })} />
                        <TextArea placeholder="Reason" value={freezeForm.reason} onChange={(e) => setFreezeForm({ ...freezeForm, reason: e.target.value })} />
                        <button type="button" disabled={actionLoading || !freezeForm.orderId || !freezeForm.sellerId} onClick={() => submit(adminEscrowAPI.freeze, freezeForm)} className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                          Freeze
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === 'Ledger' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-display font-bold">Escrow Ledger</h2>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-slate-muted">
                    <tr><th className="px-3 py-2">Created</th><th className="px-3 py-2">Order</th><th className="px-3 py-2">Seller</th><th className="px-3 py-2">Type</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">State</th><th className="px-3 py-2">Reference</th></tr>
                  </thead>
                  <tbody>
                    {ledger.length === 0 ? <tr><td colSpan="7" className="px-3 py-8 text-center text-slate-muted">No ledger entries.</td></tr> : ledger.map((entry) => (
                      <tr key={entry.id} className="border-t border-gray-100">
                        <td className="px-3 py-3 text-slate-muted">{dateTime(entry.createdAt)}</td>
                        <td className="px-3 py-3 font-semibold">{entry.orderId}</td>
                        <td className="px-3 py-3">{entry.performedByName ?? entry.sellerId}</td>
                        <td className="px-3 py-3">{entry.transactionType}</td>
                        <td className="px-3 py-3 text-right font-semibold">{currency(entry.amount)}</td>
                        <td className="px-3 py-3"><StatusPill status={entry.financialState} /></td>
                        <td className="px-3 py-3 text-xs">{entry.referenceId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'Settlements' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-display font-bold">Settlement Releases</h2>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-slate-muted">
                    <tr><th className="px-3 py-2">Released</th><th className="px-3 py-2">Order</th><th className="px-3 py-2">Seller</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Method</th><th className="px-3 py-2">Status</th></tr>
                  </thead>
                  <tbody>
                    {settlements.length === 0 ? <tr><td colSpan="6" className="px-3 py-8 text-center text-slate-muted">No settlements.</td></tr> : settlements.map((item) => (
                      <tr key={item.id} className="border-t border-gray-100">
                        <td className="px-3 py-3 text-slate-muted">{dateTime(item.releasedAt)}</td>
                        <td className="px-3 py-3 font-semibold">{item.orderId}</td>
                        <td className="px-3 py-3">{item.sellerName}</td>
                        <td className="px-3 py-3 text-right font-semibold">{currency(item.amount)}</td>
                        <td className="px-3 py-3">{item.releaseMethod}</td>
                        <td className="px-3 py-3"><StatusPill status={item.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'Monitoring' && monitoring && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">Large Transactions</h2>
                <div className="space-y-2">
                  {(monitoring.largeTransactions ?? []).slice(0, 10).map((item) => (
                    <div key={item.id} className="rounded-xl border border-gray-100 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div><p className="font-semibold">{item.orderId}</p><p className="text-xs text-slate-muted">{item.sellerName}</p></div>
                        <p className="font-display font-bold">{currency(item.amount)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">Suspicious Refund Rates</h2>
                <div className="space-y-2">
                  {(monitoring.refundRates ?? []).filter((item) => item.refundRate > 0.2).slice(0, 10).map((item) => (
                    <div key={item.sellerId} className="rounded-xl border border-gray-100 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div><p className="font-semibold">{item.sellerName}</p><p className="text-xs text-slate-muted">{currency(item.refundedAmount)} refunded</p></div>
                        <p className="font-display font-bold">{Math.round(item.refundRate * 100)}%</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">Repeated Seller Issues</h2>
                <div className="space-y-2">
                  {(monitoring.sellerIssues ?? []).slice(0, 10).map((item) => (
                    <div key={item.id} className="rounded-xl border border-gray-100 p-3">
                      <p className="font-semibold">{item.sellerName}</p>
                      <p className="text-sm text-slate-muted">{item.flagType}</p>
                      <StatusPill status={item.severity} />
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">High Risk Accounts</h2>
                <div className="space-y-2">
                  {(monitoring.highRiskAccounts ?? []).slice(0, 10).map((item) => (
                    <div key={item.userId} className="rounded-xl border border-gray-100 p-3">
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-sm text-slate-muted">{item.email}</p>
                      <StatusPill status={item.trustCategory} />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'Audit' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-display font-bold">Audit Trail</h2>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-slate-muted">
                    <tr><th className="px-3 py-2">Timestamp</th><th className="px-3 py-2">User</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Order</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">IP</th></tr>
                  </thead>
                  <tbody>
                    {audit.length === 0 ? <tr><td colSpan="6" className="px-3 py-8 text-center text-slate-muted">No audit records.</td></tr> : audit.map((item) => (
                      <tr key={item.id} className="border-t border-gray-100">
                        <td className="px-3 py-3 text-slate-muted">{dateTime(item.createdAt)}</td>
                        <td className="px-3 py-3">{item.userName ?? item.userId}</td>
                        <td className="px-3 py-3 font-semibold">{item.action}</td>
                        <td className="px-3 py-3">{item.orderId}</td>
                        <td className="px-3 py-3 text-right">{item.amount ? currency(item.amount) : '—'}</td>
                        <td className="px-3 py-3 text-xs">{item.ipAddress ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {(tab === 'Overview' || tab === 'Settlements') && (
            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">Issue Refund</h2>
                <div className="grid gap-2">
                  <div className="grid gap-2 md:grid-cols-2">
                    <TextInput placeholder="Order ID" value={refundForm.orderId} onChange={(e) => setRefundForm({ ...refundForm, orderId: e.target.value })} />
                    <TextInput placeholder="Seller ID" value={refundForm.sellerId} onChange={(e) => setRefundForm({ ...refundForm, sellerId: e.target.value })} />
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <SelectInput value={refundForm.type} onChange={(e) => setRefundForm({ ...refundForm, type: e.target.value })}>
                      {REFUND_TYPES.map((type) => <option key={type}>{type}</option>)}
                    </SelectInput>
                    <TextInput placeholder="Amount" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} />
                  </div>
                  <TextArea placeholder="Reason" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} />
                  <div className="flex gap-2">
                    <button type="button" disabled={actionLoading || !refundForm.orderId || !refundForm.sellerId} onClick={() => submit(refundForm.type === 'PARTIAL' ? adminEscrowAPI.partialRefund : adminEscrowAPI.refund, refundForm)} className="flex-1 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      Issue Refund
                    </button>
                    <button type="button" onClick={resetForms} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold">Reset</button>
                  </div>
                </div>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-display font-bold">Create Adjustment</h2>
                <div className="grid gap-2">
                  <div className="grid gap-2 md:grid-cols-2">
                    <TextInput placeholder="Order ID" value={adjustmentForm.orderId} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, orderId: e.target.value })} />
                    <TextInput placeholder="Seller ID" value={adjustmentForm.sellerId} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, sellerId: e.target.value })} />
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <SelectInput value={adjustmentForm.direction} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, direction: e.target.value })}>
                      {ADJUSTMENT_DIRECTIONS.map((direction) => <option key={direction}>{direction}</option>)}
                    </SelectInput>
                    <TextInput placeholder="Amount" value={adjustmentForm.amount} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, amount: e.target.value })} />
                  </div>
                  <TextArea placeholder="Reason" value={adjustmentForm.reason} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, reason: e.target.value })} />
                  <button type="button" disabled={actionLoading || !adjustmentForm.orderId || !adjustmentForm.sellerId || !adjustmentForm.amount} onClick={() => submit(adminEscrowAPI.adjustment, adjustmentForm)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    Create Adjustment
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
