import { useCallback, useEffect, useState } from 'react';
import { authAPI } from '../../services/api';

function label(value) {
  return String(value ?? 'UNKNOWN').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function money(value) {
  return `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function DestinationCard({ destination }) {
  if (!destination) return <p className="mt-5 text-sm store-hub-payout-copy">No verified business payout destination is available yet.</p>;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900">Verified business destination</h3>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">{label(destination.status)}</span>
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">Method</dt><dd className="font-medium text-slate-900">{label(destination.method)}</dd></div>
        <div><dt className="text-slate-500">Provider</dt><dd className="font-medium text-slate-900">{destination.provider || '—'}</dd></div>
        <div><dt className="text-slate-500">Account holder</dt><dd className="font-medium text-slate-900">{destination.account_holder_name || '—'}</dd></div>
        <div><dt className="text-slate-500">Account</dt><dd className="font-medium text-slate-900">{destination.account_identifier_last4 ? `•••• ${destination.account_identifier_last4}` : 'Masked details unavailable'}</dd></div>
      </dl>
    </div>
  );
}

export default function StoreHubPayoutPanel({ role }) {
  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const [nextOverview, nextRequests] = await Promise.all([
      authAPI.storeHubPayoutOverview(),
      authAPI.storeHubPayoutRequests(),
    ]);
    setOverview(nextOverview);
    setRequests(Array.isArray(nextRequests) ? nextRequests : []);
  }, []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    refresh().catch((failure) => {
      if (mounted) setError(failure.message || 'Payout information could not be loaded.');
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [refresh]);

  return (
    <section className="store-hub-payout-panel--seller mt-6 rounded-2xl border border-slate-200 p-5 shadow-sm" aria-labelledby="store-hub-payout-title">
      <p className="store-hub-payout-eyebrow text-sm font-semibold uppercase tracking-wide">Store Hub · {role === 'SELLER' ? 'Seller' : role}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h2 id="store-hub-payout-title" className="text-xl font-bold text-slate-900">Business revenue &amp; payout status</h2>
        <button type="button" onClick={() => { setLoading(true); setError(''); refresh().catch((failure) => setError(failure.message || 'Payout information could not be loaded.')).finally(() => setLoading(false)); }} disabled={loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Refresh status</button>
      </div>
      <p className="store-hub-payout-copy mt-2 text-sm">Revenue is managed by your business Manager. This Seller view is read-only; it does not collect payout destination details or submit payout requests.</p>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {loading ? <p className="mt-5 text-sm text-slate-600" role="status">Loading payout status…</p> : overview && <>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Released revenue</p><p className="mt-2 text-2xl font-bold text-slate-900">{money(overview.releasedBalance)}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reserved for payout</p><p className="mt-2 text-2xl font-bold text-slate-900">{money(overview.reservedBalance)}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Eligible balance</p><p className="mt-2 text-2xl font-bold text-emerald-700">{money(overview.availableBalance)}</p></div>
        </div>
        <div className="mt-4"><DestinationCard destination={overview.currentDestination} /></div>
      </>}
      <section aria-labelledby="seller-payout-requests-title" className="mt-5 grid gap-3 rounded-xl border border-slate-200 p-4">
        <div><h3 id="seller-payout-requests-title" className="font-semibold text-slate-900">Business payout requests</h3><p className="mt-1 text-sm text-slate-600">Track Manager submissions and Finance/Admin decisions.</p></div>
        {requests.length === 0 ? <p className="text-sm text-slate-600">No business payout requests yet.</p> : <ul className="grid gap-2">
          {requests.map((request) => <li key={request.id} className="rounded-lg bg-slate-50 p-3">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-medium text-slate-900">{money(request.amount)} · {label(request.status)}</span><time className="text-xs text-slate-500">{dateLabel(request.created_at)}</time></div>
            <p className="mt-1 text-sm text-slate-700">Destination: {request.provider || 'Verified business destination'} {request.account_identifier_last4 ? `•••• ${request.account_identifier_last4}` : ''}</p>
            {request.review_reason && <p className="mt-1 text-sm text-slate-600">Finance review: {request.review_reason}</p>}
            {request.execution_note && <p className="mt-1 text-sm text-slate-600">Execution note: {request.execution_note}</p>}
          </li>)}
        </ul>}
      </section>
    </section>
  );
}
