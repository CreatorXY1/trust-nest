import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../services/api';
import BrandLogo from '../../components/layout/BrandLogo';
import './store-hub-setup-account.css';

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

  return <div className="store-hub-setup">
    <header className="store-hub-setup__header">
      <BrandLogo
        to="/store-hub/login"
        aria-label="Home Essential & Tools Portal Store Hub"
        className="store-hub-setup__brand inline-flex items-center gap-3"
        imageClassName="store-hub-setup__brand-mark"
        nameClassName="store-hub-setup__brand-name"
      />
      <Link className="store-hub-setup__back" to="/store-hub/login">
        <i className="ti ti-arrow-left" aria-hidden="true" />
        <span>Back to Store Hub</span>
      </Link>
    </header>
    <main className="store-hub-setup__main">
      <div className="store-hub-setup__grid">
        <section className="store-hub-setup__intro" aria-labelledby="store-hub-setup-title">
          <p className="store-hub-setup__eyebrow">Store Hub account setup</p>
          <h1 id="store-hub-setup-title">Accept your business invitation</h1>
          <p className="store-hub-setup__lede">Use the one-time setup code and the contact email recorded for your account. Your Employee ID is your sign-in identifier; email is used for contact and recovery.</p>
          <div className="store-hub-setup__guide" aria-label="Account setup steps">
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">1</span><span><strong>Confirm your invitation</strong>Enter the code and email supplied by your business Manager.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">2</span><span><strong>Create your password</strong>Choose a password you can use with your assigned Employee ID.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">3</span><span><strong>Open your workspace</strong>Your business relationship opens the right Manager, Seller, or Delivery interface.</span></div>
          </div>
        </section>
        <section className="store-hub-setup__card" aria-labelledby="store-hub-setup-form-title">
          <h2 id="store-hub-setup-form-title" className="store-hub-setup__card-heading"><i className="ti ti-user-plus" aria-hidden="true" /> Set up your account</h2>
          {error&&<p className="store-hub-setup__alert" role="alert">{error}</p>}
          {message&&<div className="store-hub-setup__success" role="status"><p>{message}</p><Link to="/store-hub/login">Go to Store Hub sign in</Link></div>}
          {!message&&<form className="store-hub-setup__form" onSubmit={submit}>
            <label className="store-hub-setup__field" htmlFor="store-hub-setup-code"><span className="store-hub-setup__label"><i className="ti ti-key" aria-hidden="true" />One-time setup code</span>
              <input id="store-hub-setup-code" required autoComplete="one-time-code" value={form.setupCode} onChange={(event)=>setForm((old)=>({...old,setupCode:event.target.value}))} />
            </label>
            {isAuthenticated?<p className="store-hub-setup__notice">This setup process creates a new Store Hub employee account. Existing Home Essential & Tools Portal accounts cannot be attached to a Manager, Seller, or Delivery role through a setup code. Contact the person who issued your code to confirm the account details.</p>:<>
              <label className="store-hub-setup__field" htmlFor="store-hub-invited-email"><span className="store-hub-setup__label"><i className="ti ti-mail" aria-hidden="true" />Invited email</span>
                <input id="store-hub-invited-email" required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event)=>setForm((old)=>({...old,email:event.target.value}))} />
              </label>
              <label className="store-hub-setup__field" htmlFor="store-hub-account-name"><span className="store-hub-setup__label"><i className="ti ti-user" aria-hidden="true" />Your name as recorded by your Manager</span>
                <input id="store-hub-account-name" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={(event)=>setForm((old)=>({...old,name:event.target.value}))} />
                <span className="store-hub-setup__helper">Your account name and Employee ID are set by the Manager. If this name is incorrect, contact the Manager before completing setup.</span>
              </label>
              <label className="store-hub-setup__field" htmlFor="store-hub-new-password"><span className="store-hub-setup__label"><i className="ti ti-lock" aria-hidden="true" />Create a password</span>
                <span className="store-hub-setup__password">
                  <input id="store-hub-new-password" required type={showPassword?'text':'password'} minLength={9} maxLength={128} autoComplete="new-password" value={form.password} onChange={(event)=>setForm((old)=>({...old,password:event.target.value}))} />
                  <button type="button" onClick={()=>setShowPassword((current)=>!current)} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} className="store-hub-setup__password-toggle">
                    <i className={`ti ${showPassword?'ti-eye-off':'ti-eye'}`} aria-hidden="true" />
                  </button>
                </span>
                <span className="store-hub-setup__helper">Use more than 8 characters with uppercase, lowercase, a number, and a symbol.</span>
              </label>
            </>}
            {!isAuthenticated&&<button type="submit" disabled={busy} className="store-hub-setup__submit">{busy?'Checking setup code…':'Set up new account'} <i className="ti ti-arrow-up-right" aria-hidden="true" /></button>}
          </form>}
          {!isAuthenticated&&<p className="store-hub-setup__footnote">Email is retained for account contact and recovery. Store Hub sign-in uses the Employee ID assigned by your business Manager.</p>}
        </section>
      </div>
    </main>
  </div>;
}
