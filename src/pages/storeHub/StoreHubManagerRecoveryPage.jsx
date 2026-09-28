import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../services/api';

export default function StoreHubManagerRecoveryPage() {
  const [form,setForm]=useState({businessId:'',requestedManagerEmail:'',code:''});
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');setResult(null);
    try {
      const response=await authAPI.requestStoreHubManagerRecovery(form.businessId.trim(),form.requestedManagerEmail.trim(),form.code.trim());
      setResult(response);
      setForm((current)=>({...current,code:''}));
    } catch (requestError) { setError(requestError.message??'The recovery request could not be accepted.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto my-10 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
    <Link to="/store-hub/login" className="text-sm font-medium text-emerald-800 hover:underline">← Store Hub sign in</Link>
    <p className="mt-6 text-sm font-semibold uppercase tracking-wide text-emerald-700">Manager account recovery</p>
    <h1 className="mt-2 text-2xl font-bold text-slate-950">Request an Admin-reviewed Manager transfer</h1>
    <p className="mt-3 text-sm text-slate-600">Use the one-time recovery code delivered to the verified legal Owner. It only opens a TrustNest Admin review case. It cannot sign in or transfer Manager access by itself. The replacement must have a verified TrustNest account and no active Store Hub relationship.</p>
    {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {result&&<p role="status" className="mt-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">The request was accepted for Admin review. Case ID: <strong>{result.caseId}</strong>. Manager access changes only after Admin approval.</p>}
    <form className="mt-6 grid gap-4" onSubmit={submit}>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">Business ID
        <input required value={form.businessId} onChange={(e)=>setForm((value)=>({...value,businessId:e.target.value}))} autoComplete="off" className="rounded-lg border border-slate-300 px-3 py-2.5" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">Replacement Manager TrustNest email
        <input required type="email" value={form.requestedManagerEmail} onChange={(e)=>setForm((value)=>({...value,requestedManagerEmail:e.target.value}))} autoComplete="email" className="rounded-lg border border-slate-300 px-3 py-2.5" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">One-time Owner recovery code
        <input required type="password" autoComplete="off" value={form.code} onChange={(e)=>setForm((value)=>({...value,code:e.target.value}))} maxLength={128} className="rounded-lg border border-slate-300 px-3 py-2.5" />
      </label>
      <button disabled={busy} className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-60">{busy?'Submitting…':'Submit for Admin review'}</button>
    </form>
  </main>;
}
