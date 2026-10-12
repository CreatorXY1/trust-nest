import { useCallback, useEffect, useState } from 'react';
import { authAPI } from '../../services/api';

const initialForm={accountType:'SELLER',employeeName:'',email:'',contactPhone:''};

export default function ManagerWorkforcePanel({businessId}) {
  const [form,setForm]=useState(initialForm);
  const [workforce,setWorkforce]=useState([]);
  const [setupCode,setSetupCode]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  const refresh=useCallback(async()=>{
    if(!businessId)return;
    const result=await authAPI.storeHubWorkforce();
    setWorkforce(result.workforce??[]);
  },[businessId]);

  useEffect(()=>{refresh().catch((failure)=>setError(failure.message||'Workforce could not be loaded.'));},[refresh]);

  async function invite(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage(''); setSetupCode('');
    try {
      const result=await authAPI.inviteStoreHubWorker(form);
      setSetupCode(result.setupCode);
      setMessage(`${form.employeeName} (${form.email}) can use Employee ID ${result.employeeId} and this one-time code to complete account setup. It expires ${new Date(result.invitation.expires_at).toLocaleString()}.`);
      setForm(initialForm);
      await refresh();
    } catch(failure) { setError(failure.message||'The invitation could not be created.'); }
    finally { setBusy(false); }
  }

  async function revoke(row) {
    const label=row.name||row.email;
    if(!window.confirm(`Revoke ${row.account_type.replace('_',' ')} access for ${label}?`))return;
    setError(''); setMessage('');
    try { await authAPI.revokeStoreHubWorkforce(row.relationship_id); setMessage('Invitation or workforce access revoked.'); await refresh(); }
    catch(failure) { setError(failure.message||'Access could not be revoked.'); }
  }

  async function changeStatus(row) {
    const nextStatus=row.status==='SUSPENDED'?'ACTIVE':'SUSPENDED';
    if(!window.confirm(`${nextStatus==='ACTIVE'?'Activate':'Suspend'} Store Hub access for ${row.name||row.employee_id}?`))return;
    setError('');setMessage('');
    try {
      await authAPI.setStoreHubWorkforceStatus(row.relationship_id,nextStatus);
      setMessage(`Employee ${row.employee_id} is now ${nextStatus.toLowerCase()}.`);
      await refresh();
    } catch(failure) { setError(failure.message||'Employee status could not be changed.'); }
  }

  async function copyCode() {
    try {
      if(!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(setupCode);
      setMessage('Setup code copied. Store Hub will not show it again after you leave this page.');
    } catch { setError('Clipboard access is unavailable; copy the code manually.'); }
  }

  return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="manager-workforce-title">
    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Manager controls</p>
    <h2 id="manager-workforce-title" className="mt-1 text-xl font-bold text-slate-900">Business workforce</h2>
    <p className="mt-2 text-sm text-slate-600">Create one new Seller or Delivery Worker account for this business. The system assigns a unique Employee ID. The employee sets their own password at <code>/store-hub/setup-account</code>. Give the Employee ID and one-time setup code directly to that employee. Email is for contact and recovery, not sign-in.</p>
    {error&&<p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {message&&<p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{message}</p>}
    {setupCode&&<div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-950">One-time account setup code</p>
      <code className="mt-2 block break-all rounded-lg bg-white p-3 font-mono text-sm text-slate-900">{setupCode}</code>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" onClick={copyCode} className="rounded-lg bg-amber-900 px-3 py-2 text-sm font-semibold text-white">Copy code</button>
        <button type="button" onClick={()=>setSetupCode('')} className="rounded-lg border border-amber-800 px-3 py-2 text-sm font-semibold text-amber-950">Hide code</button>
      </div>
    </div>}
    <form className="mt-5 grid gap-3 md:grid-cols-4" onSubmit={invite}>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Account type
        <select value={form.accountType} onChange={(event)=>setForm((old)=>({...old,accountType:event.target.value}))} className="rounded-lg border border-slate-300 px-3 py-2">
          <option value="SELLER">Seller</option><option value="DELIVERY_WORKER">Delivery Worker</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Employee full name
        <input type="text" required minLength={2} maxLength={120} autoComplete="off" value={form.employeeName} onChange={(event)=>setForm((old)=>({...old,employeeName:event.target.value}))} className="rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Contact and recovery email
        <input type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={(event)=>setForm((old)=>({...old,email:event.target.value}))} className="rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      {form.accountType==='DELIVERY_WORKER'&&<label className="grid gap-1 text-sm font-medium text-slate-700">Worker contact phone
        <input type="tel" required minLength={5} maxLength={40} autoComplete="tel" value={form.contactPhone} onChange={(event)=>setForm((old)=>({...old,contactPhone:event.target.value}))} className="rounded-lg border border-slate-300 px-3 py-2" />
      </label>}
      <div className="md:col-span-4"><button type="submit" disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-60">{busy?'Creating…':'Create setup invitation'}</button></div>
    </form>
    <div className="mt-7">
      <h3 className="font-semibold text-slate-900">People and pending invitations</h3>
      {workforce.length===0?<p className="mt-2 text-sm text-slate-500">No Sellers, Delivery Workers, or pending invitations yet.</p>:<ul className="mt-3 divide-y divide-slate-200">
        {workforce.map((row)=><li key={`${row.account_type}:${row.relationship_id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="font-medium text-slate-900">{row.name||row.email}</p><p className="text-sm font-semibold text-slate-700">Employee ID: {row.employee_id||'Assigned at account setup'}</p><p className="text-sm text-slate-600">{row.account_type.replace('_',' ')} · Contact: {row.email} · {row.status}</p>{row.account_type==='DELIVERY_WORKER'&&row.phone&&<p className="text-sm text-slate-500">{row.phone}</p>}</div>
          <div className="flex flex-wrap gap-2">{row.status!=='PENDING'&&<button type="button" onClick={()=>changeStatus(row)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800">{row.status==='SUSPENDED'?'Activate':'Suspend'}</button>}<button type="button" onClick={()=>revoke(row)} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800">{row.status==='PENDING'?'Revoke setup':'Revoke access'}</button></div>
        </li>)}
      </ul>}
    </div>
  </section>;
}
