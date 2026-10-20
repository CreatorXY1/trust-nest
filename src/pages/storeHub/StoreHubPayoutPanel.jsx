import { useCallback, useEffect, useMemo, useState } from 'react';
import { authAPI } from '../../services/api';

const emptyDestination = { method: 'BANK_ACCOUNT', accountHolderName: '', provider: '', accountIdentifier: '' };

function label(value) {
  return String(value ?? 'UNKNOWN').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function DestinationCard({ destination, title, isSeller }) {
  if (!destination) return <p className={`mt-5 text-sm${isSeller ? ' store-hub-payout-copy' : ' text-slate-600'}`}>No payout destination has been submitted.</p>;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">{label(destination.status)}</span>
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">Method</dt><dd className="font-medium text-slate-900">{label(destination.method)}</dd></div>
        <div><dt className="text-slate-500">Provider</dt><dd className="font-medium text-slate-900">{destination.provider || '—'}</dd></div>
        <div><dt className="text-slate-500">Account holder</dt><dd className="font-medium text-slate-900">{destination.account_holder_name || '—'}</dd></div>
        <div><dt className="text-slate-500">Account</dt><dd className="font-medium text-slate-900">{destination.account_identifier_last4 ? `•••• ${destination.account_identifier_last4}` : 'Masked details unavailable'}</dd></div>
        <div><dt className="text-slate-500">Version</dt><dd className="font-medium text-slate-900">{destination.version ?? '—'}</dd></div>
        <div><dt className="text-slate-500">Currency</dt><dd className="font-medium text-slate-900">{destination.currency || 'PHP'}</dd></div>
      </dl>
      {destination.verification_reason && <p className="mt-3 text-sm text-slate-700">Review note: {destination.verification_reason}</p>}
      {destination.verified_at && <p className="mt-2 text-xs text-slate-500">Reviewed {dateLabel(destination.verified_at)}</p>}
    </div>
  );
}

export default function StoreHubPayoutPanel({ role }) {
  const isManager = role === 'MANAGER';
  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sellerReason, setSellerReason] = useState('');
  const [reviewReasons, setReviewReasons] = useState({});
  const [selectedRequestId, setSelectedRequestId] = useState('');
  const [destination, setDestination] = useState(emptyDestination);

  const refresh = useCallback(async () => {
    const [nextOverview, nextRequests] = await Promise.all([
      authAPI.storeHubPayoutOverview(),
      isManager ? authAPI.storeHubPayoutChangeRequests() : Promise.resolve([]),
    ]);
    setOverview(nextOverview);
    setRequests(Array.isArray(nextRequests) ? nextRequests : []);
  }, [isManager]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    refresh().catch((failure) => {
      if (mounted) setError(failure.message || 'Payout information could not be loaded.');
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [refresh]);

  const approvedRequests = useMemo(() => requests.filter((request) => request.status === 'APPROVED'), [requests]);

  async function runAction(action, successMessage) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      setMessage(successMessage);
      try {
        await refresh();
      } catch {
        setError('The action was accepted, but the payout status could not be refreshed. Reload before retrying.');
      }
    } catch (failure) {
      setError(failure.message || 'The payout action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  function submitChangeRequest(event) {
    event.preventDefault();
    runAction(async () => {
      await authAPI.requestStoreHubPayoutChange(sellerReason.trim());
      setSellerReason('');
    }, 'Payout change request sent to the business Manager.');
  }

  function reviewRequest(request, decision) {
    const reason = String(reviewReasons[request.id] ?? '').trim();
    if (decision === 'DECLINED' && reason.length < 10) {
      setError('Enter at least 10 characters explaining why the request is declined.');
      setMessage('');
      return;
    }
    runAction(() => authAPI.reviewStoreHubPayoutChange(request.id, decision, reason || undefined),
      decision === 'APPROVED' ? 'Request approved. The Manager may now submit the replacement destination.' : 'Request declined.');
  }

  function submitDestination(event) {
    event.preventDefault();
    if (!selectedRequestId) {
      setError('Select an approved Seller request before submitting a new destination.');
      return;
    }
    runAction(async () => {
      await authAPI.submitStoreHubPayoutDestination({ ...destination, requestId: selectedRequestId });
      setDestination(emptyDestination);
      setSelectedRequestId('');
    }, 'New destination submitted for TrustNest Admin/Finance verification. It is not active until verified.');
  }

  return (
    <section className={`mt-6 rounded-2xl border border-slate-200 p-5 shadow-sm${role === 'SELLER' ? ' store-hub-payout-panel--seller' : ' bg-white'}`} aria-labelledby="store-hub-payout-title">
      <p className={`text-sm font-semibold uppercase tracking-wide${role === 'SELLER' ? ' store-hub-payout-eyebrow' : ' text-emerald-700'}`}>Store Hub · {isManager ? 'Manager' : 'Seller'}</p>
      <h2 id="store-hub-payout-title" className="mt-1 text-xl font-bold text-slate-900">Business payout</h2>
      <p className={`mt-2 text-sm${role === 'SELLER' ? ' store-hub-payout-copy' : ' text-slate-600'}`}>Payout destination changes are reviewed and versioned. Only masked account details are shown here. This workspace does not provide escrow or payment controls.</p>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {message && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{message}</p>}
      {loading ? <p className="mt-5 text-sm text-slate-600" role="status">Loading payout status…</p> : overview && <div className="mt-5 grid gap-4">
        <DestinationCard destination={overview.currentDestination} title={overview.ready ? 'Verified current destination' : 'Current destination'} isSeller={role === 'SELLER'} />
        {overview.latestDestination && overview.latestDestination.id !== overview.currentDestination?.id && <DestinationCard destination={overview.latestDestination} title="Latest submitted destination" isSeller={role === 'SELLER'} />}
      </div>}

      {!loading && !overview && !error && <p className={`mt-5 text-sm${role === 'SELLER' ? ' store-hub-payout-copy' : ' text-slate-600'}`}>Payout status is unavailable.</p>}

      {!isManager && <form className="mt-5 grid gap-3 rounded-xl border border-slate-200 p-4" onSubmit={submitChangeRequest}>
        <div><h3 className="font-semibold text-slate-900">Request a destination change</h3><p className={`mt-1 text-sm${role === 'SELLER' ? ' store-hub-payout-copy' : ' text-slate-600'}`}>Explain why a change is needed. The Manager reviews the request and submits any new account details.</p></div>
        <label className={`grid gap-1 text-sm font-medium${role === 'SELLER' ? ' store-hub-payout-label' : ' text-slate-700'}`}>Reason
          <textarea required minLength={10} maxLength={500} rows={3} value={sellerReason} onChange={(event) => setSellerReason(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <button type="submit" disabled={busy || sellerReason.trim().length < 10} className="store-hub-payout-primary w-fit rounded-lg px-4 py-2 font-semibold disabled:cursor-not-allowed">{busy ? 'Sending…' : 'Send request to Manager'}</button>
      </form>}

      {isManager && <div className="mt-5 grid gap-5">
        <section aria-labelledby="payout-requests-title" className="rounded-xl border border-slate-200 p-4">
          <h3 id="payout-requests-title" className="font-semibold text-slate-900">Seller change requests</h3>
          {requests.length === 0 ? <p className="mt-2 text-sm text-slate-600">No payout change requests yet.</p> : <ul className="mt-3 grid gap-3">
            {requests.map((request) => <li key={request.id} className="rounded-lg bg-slate-50 p-3">
              <div className="flex flex-wrap justify-between gap-2"><p className="font-medium text-slate-900">{request.requested_by_name || 'Seller'} · {label(request.status)}</p><time className="text-xs text-slate-500">{dateLabel(request.created_at)}</time></div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{request.reason}</p>
              {request.review_reason && <p className="mt-2 text-sm text-slate-600">Manager note: {request.review_reason}</p>}
              {request.status === 'OPEN' && <div className="mt-3 grid gap-2">
                <label className="grid gap-1 text-sm font-medium text-slate-700">Decision note <span className="font-normal text-slate-500">Required to decline (10–500 characters); optional to approve.</span>
                  <textarea rows={2} maxLength={500} value={reviewReasons[request.id] ?? ''} onChange={(event) => setReviewReasons((current) => ({ ...current, [request.id]: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => reviewRequest(request, 'APPROVED')} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busy || String(reviewReasons[request.id] ?? '').trim().length < 10} onClick={() => reviewRequest(request, 'DECLINED')} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 disabled:opacity-50">Decline</button>
                </div>
              </div>}
            </li>)}
          </ul>}
        </section>

        <section aria-labelledby="payout-destination-submit-title" className="rounded-xl border border-slate-200 p-4">
          <h3 id="payout-destination-submit-title" className="font-semibold text-slate-900">Submit replacement destination</h3>
          <p className="mt-1 text-sm text-slate-600">Only an approved Seller request can authorize this submission. The account identifier is encrypted by the server and returned only in masked form.</p>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={submitDestination}>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Approved request
              <select required value={selectedRequestId} onChange={(event) => setSelectedRequestId(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
                <option value="">Select approved request</option>
                {approvedRequests.map((request) => <option key={request.id} value={request.id}>{dateLabel(request.created_at)} · {request.requested_by_name || 'Seller'} · {request.id.slice(0, 8)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Method
              <input value="Bank account" readOnly className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Account holder name
              <input required minLength={2} maxLength={120} autoComplete="off" value={destination.accountHolderName} onChange={(event) => setDestination((current) => ({ ...current, accountHolderName: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Bank or provider
              <input required minLength={2} maxLength={100} autoComplete="off" value={destination.provider} onChange={(event) => setDestination((current) => ({ ...current, provider: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Account identifier
              <input required minLength={6} maxLength={40} type="text" inputMode="text" autoComplete="off" spellCheck="false" value={destination.accountIdentifier} onChange={(event) => setDestination((current) => ({ ...current, accountIdentifier: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2" />
              <span className="font-normal text-slate-500">Enter 6–34 letters or digits (spaces and hyphens are ignored). Never enter a PIN, password, or OTP.</span>
            </label>
            <div className="sm:col-span-2"><button type="submit" disabled={busy || !selectedRequestId || approvedRequests.length === 0} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Submitting…' : 'Submit for Admin/Finance verification'}</button></div>
          </form>
          {approvedRequests.length === 0 && <p className="mt-2 text-sm text-slate-600">No approved Seller request is available to authorize a destination change.</p>}
        </section>
      </div>}
    </section>
  );
}
