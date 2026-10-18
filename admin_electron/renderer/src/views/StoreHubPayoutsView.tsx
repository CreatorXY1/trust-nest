import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { StoreHubPayoutDestinationRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface Props { api: AdminApi; onAuthError: () => void; onForbidden: (message?: string) => void }
const value = (row: StoreHubPayoutDestinationRecord, key: string) => row[key] == null ? '—' : String(row[key]);

export const StoreHubPayoutsView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [rows, setRows] = useState<StoreHubPayoutDestinationRecord[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!api.listStoreHubPayoutDestinations) throw new Error('Store Hub payout review is unavailable in this Admin build.');
      const result = await api.listStoreHubPayoutDestinations();
      setRows(result.destinations);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not load payout destinations.');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden]);
  useEffect(() => { void load(); }, [load]);

  async function review(destinationId: string, status: 'VERIFIED' | 'REJECTED') {
    if (status === 'REJECTED' && !reasons[destinationId]?.trim()) {
      setError('A reason is required to reject a payout destination.');
      return;
    }
    setPending(destinationId);
    setError(null);
    try {
      if (!api.reviewStoreHubPayoutDestination) throw new Error('Store Hub payout review is unavailable in this Admin build.');
      await api.reviewStoreHubPayoutDestination({ destinationId, status, reason: reasons[destinationId]?.trim() || undefined });
      await load();
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not review payout destination.');
    } finally { setPending(null); }
  }

  return <div className="view-container">
    <div className="view-header"><div><h2 className="view-title">Store Hub Payout Destinations</h2><p>Masked destination details. Reviews are separate from payment viewing and escrow actions.</p></div><button className="btn btn-secondary" type="button" onClick={() => void load()} disabled={loading}><i className="ti ti-refresh" aria-hidden="true" /> {loading ? 'Refreshing…' : 'Refresh'}</button></div>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    <div className="table-wrapper"><table className="data-table">
      <thead><tr><th>Business</th><th>Holder</th><th>Provider</th><th>Account</th><th>Submitted</th><th>Decision</th></tr></thead>
      <tbody>{rows.map((row) => {
        const id = value(row, 'id');
        return <tr key={id}><td>{value(row, 'business_name')}</td><td>{value(row, 'account_holder_name')}</td><td>{value(row, 'provider')}</td><td>•••• {value(row, 'account_identifier_last4')}</td><td>{value(row, 'created_at')}</td>
          <td><textarea aria-label={`Reason for ${id}`} className="form-textarea" rows={2} maxLength={500} value={reasons[id] ?? ''} onChange={(event) => setReasons((previous) => ({ ...previous, [id]: event.target.value }))} placeholder="Reason for rejection (required)" />
            <div className="modal-actions"><button className="btn btn-primary" type="button" disabled={pending === id} onClick={() => void review(id, 'VERIFIED')}>Verify</button><button className="btn btn-danger" type="button" disabled={pending === id || !reasons[id]?.trim()} onClick={() => void review(id, 'REJECTED')}>Reject</button></div></td>
        </tr>;
      })}{loading && rows.length === 0 && <tr><td colSpan={6} className="empty-cell">Loading payout destinations…</td></tr>}{!loading && rows.length === 0 && <tr><td colSpan={6} className="empty-cell">No submitted Store Hub payout destinations.</td></tr>}</tbody>
    </table></div>
  </div>;
};
