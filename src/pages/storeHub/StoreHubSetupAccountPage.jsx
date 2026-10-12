import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../services/api';

export default function StoreHubSetupAccountPage() {
  const [params]=useSearchParams();
  const {isAuthenticated}=useAuth();
  const [form,setForm]=useState({setupCode:params.get('code')??'',email:'',name:'',password:''});
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [showPassword,setShowPassword]=useState(false);

  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const result=await authAPI.redeemStoreHubSetupCode(form);
      setMessage(`${result.message||'Account setup is complete.'} Your Store Hub Employee ID is ${result.employeeId}. Use it with your password to sign in.`);
      setForm((old)=>({...old,password:''}));
    } catch(failure) {
      if(failure.code==='EXISTING_ACCOUNT_REQUIRES_LOGIN'||failure.payload?.code==='EXISTING_ACCOUNT_REQUIRES_LOGIN') setError(`${failure.message} If you are already signed in, reload this page and accept the code again.`);
      else setError(failure.message||'Account setup could not be completed.');
    } finally {setBusy(false);}
  }

  return <main className="mx-auto max-w-xl px-5 py-14">
    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Store Hub account setup</p>
    <h1 className="mt-2 text-3xl font-bold text-slate-900">Accept your business invitation</h1>
    <p className="mt-3 text-slate-600">Use the one-time setup code and the contact email recorded for your account. Your Employee ID is your sign-in identifier; email is used for contact and recovery. Your business relationship determines whether Store Hub opens the Manager, Seller, or Delivery interface.</p>
    {error&&<p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {message&&<div className="mt-5 rounded-lg bg-emerald-50 p-4 text-emerald-900" role="status"><p>{message}</p><Link className="mt-2 inline-block font-semibold underline" to="/store-hub/login">Go to Store Hub sign in</Link></div>}
    {!message&&<form className="mt-6 grid gap-4" onSubmit={submit}>
      <label className="grid gap-2 text-sm font-medium text-slate-700">One-time setup code
        <input required autoComplete="one-time-code" value={form.setupCode} onChange={(event)=>setForm((old)=>({...old,setupCode:event.target.value}))} className="rounded-xl border border-slate-300 px-4 py-3 font-mono" />
      </label>
      {isAuthenticated?<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This setup process creates a new Store Hub employee account. Existing TrustNest accounts cannot be attached to a Manager, Seller, or Delivery role through a setup code. Contact the person who issued your code to confirm the account details.</p>:<>
        <label className="grid gap-2 text-sm font-medium text-slate-700">Invited email
          <input required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event)=>setForm((old)=>({...old,email:event.target.value}))} className="rounded-xl border border-slate-300 px-4 py-3" />
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">Your name as recorded by your Manager
          <input required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={(event)=>setForm((old)=>({...old,name:event.target.value}))} className="rounded-xl border border-slate-300 px-4 py-3" />
          <span className="text-xs font-normal text-slate-500">Your account name and Employee ID are set by the Manager. If this name is incorrect, contact the Manager before completing setup.</span>
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">Create a password
          <div className="relative flex items-center">
            <input required type={showPassword?'text':'password'} minLength={9} maxLength={128} autoComplete="new-password" value={form.password} onChange={(event)=>setForm((old)=>({...old,password:event.target.value}))} className="w-full rounded-xl border border-slate-300 px-4 py-3 pr-12" />
            <button type="button" onClick={()=>setShowPassword((current)=>!current)} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} className="password-toggle" tabIndex={-1}>
              <i className={`ti ${showPassword?'ti-eye-off':'ti-eye'}`} aria-hidden="true" />
            </button>
          </div>
          <span className="text-xs font-normal text-slate-500">Use more than 8 characters with uppercase, lowercase, a number, and a symbol.</span>
        </label>
      </>}
      {!isAuthenticated&&<button type="submit" disabled={busy} className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-60">{busy?'Checking setup code…':'Set up new account'}</button>}
    </form>}
    {!isAuthenticated&&<p className="mt-5 text-sm text-slate-600">Email is retained for account contact and recovery. Store Hub sign-in uses the Employee ID assigned by your business Manager.</p>}
  </main>;
}
