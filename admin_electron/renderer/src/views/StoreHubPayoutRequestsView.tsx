import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import { AppError } from '../../../shared/ipc-contracts';

interface Props { api: AdminApi; onAuthError: () => void; onForbidden: (message?: string) => void }
type Row = Record<string, unknown>;
const value = (row: Row, key: string) => row[key] == null ? '—' : String(row[key]);

export const StoreHubPayoutRequestsView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [rows, setRows] = useState<Row[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [references, setReferences] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleFailure = (caught: unknown) => {
    if (caught instanceof AppError) {
      if (caught.code === 'AUTH_ERROR') { onAuthError(); return true; }
      if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return true; }
    }
    return false;
  };

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      if (!api.listStoreHubPayoutRequests) throw new Error('Store Hub payout request review is unavailable in this Admin build.');
      const result = await api.listStoreHubPayoutRequests();
      setRows(result.requests as Row[]);
    } catch (caught) {
      if (!handleFailure(caught)) setError(caught instanceof Error ? caught.message : 'Could not load payout requests.');
    } finally { setLoading(false); }
  }, [api, onAuthError, onForbidden]);
  useEffect(() => { void load(); }, [load]);

  async function review(payoutRequestId: string, decision: 'APPROVED' | 'REJECTED') {
    if (decision === 'REJECTED' && !reasons[payoutRequestId]?.trim()) { setError('A reason is required to reject a payout request.'); return; }
    setPending(payoutRequestId); setError(null);
    try {
      if (!api.reviewStoreHubPayoutRequest) throw new Error('Store Hub payout request review is unavailable in this Admin build.');
      await api.reviewStoreHubPayoutRequest({ payoutRequestId, decision, reason: reasons[payoutRequestId]?.trim() || undefined });
      await load();
    } catch (caught) { if (!handleFailure(caught)) setError(caught instanceof Error ? caught.message : 'Could not review payout request.'); }
    finally { setPending(null); }
  }

  async function execute(payoutRequestId: string, status: 'PAID' | 'FAILED') {
    if (status === 'PAID' && !references[payoutRequestId]?.trim()) { setError('An external payout reference is required when marking a request paid.'); return; }
    if (status === 'FAILED' && !reasons[payoutRequestId]?.trim()) { setError('A reason is required when marking a payout failed.'); return; }
    setPending(payoutRequestId); setError(null);
    try {
      if (!api.executeStoreHubPayoutRequest) throw new Error('Store Hub payout execution is unavailable in this Admin build.');
      await api.executeStoreHubPayoutRequest({ payoutRequestId, status, externalReference: references[payoutRequestId]?.trim() || undefined, reason: reasons[payoutRequestId]?.trim() || undefined });
      await load();
    } catch (caught) { if (!handleFailure(caught)) setError(caught instanceof Error ? caught.message : 'Could not execute payout request.'); }
    finally { setPending(null); }
  }

  return <div className="view-container">
    <div className="view-header"><div><h2 className="view-title">Business Payout Requests</h2><p>Finance reviews Manager-submitted amounts and records the external payout reference. Destination identifiers remain masked.</p></div><button className="btn btn-secondary" type="button" onClick={() => void load()} disabled={loading}><i className="ti ti-refresh" aria-hidden="true" /> {loading ? 'Refreshing…' : 'Refresh'}</button></div>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    <div className="table-wrapper"><table className="data-table"><thead><tr><th>Business</th><th>Amount</th><th>Destination</th><th>Status</th><th>Review / execution</th></tr></thead><tbody>
      {rows.map((row) => { const id = value(row, 'id'); const status = value(row, 'status'); return <tr key={id}><td>{value(row, 'business_name')}</td><td>PHP {Number(row.amount ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td><td>{value(row, 'provider')} · •••• {value(row, 'account_identifier_last4')}</td><td>{status}</td><td>
        <textarea aria-label={`Reason for ${id}`} className="form-textarea" rows={2} maxLength={500} value={reasons[id] ?? ''} onChange={(event) => setReasons((previous) => ({ ...previous, [id]: event.target.value }))} placeholder="Review or failure reason" />
        {['SUBMITTED', 'UNDER_REVIEW'].includes(status) && <div className="modal-actions"><button className="btn btn-primary" type="button" disabled={pending === id} onClick={() => void review(id, 'APPROVED')}>Approve</button><button className="btn btn-danger" type="button" disabled={pending === id || !reasons[id]?.trim()} onClick={() => void review(id, 'REJECTED')}>Reject</button></div>}
        {status === 'APPROVED' && <div className="modal-actions"><input aria-label={`External reference for ${id}`} className="form-input" value={references[id] ?? ''} onChange={(event) => setReferences((previous) => ({ ...previous, [id]: event.target.value }))} placeholder="External reference" /><button className="btn btn-primary" type="button" disabled={pending === id} onClick={() => void execute(id, 'PAID')}>Mark paid</button><button className="btn btn-danger" type="button" disabled={pending === id || !reasons[id]?.trim()} onClick={() => void execute(id, 'FAILED')}>Failed</button></div>}
      </td></tr>; })}
      {loading && rows.length === 0 && <tr><td colSpan={5} className="empty-cell">Loading payout requests…</td></tr>}{!loading && rows.length === 0 && <tr><td colSpan={5} className="empty-cell">No Store Hub payout requests.</td></tr>}
    </tbody></table></div>
  </div>;
};
