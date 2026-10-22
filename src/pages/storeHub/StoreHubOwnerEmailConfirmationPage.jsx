import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authAPI } from '../../services/api';
import BrandLogo from '../../components/layout/BrandLogo';
import './store-hub-setup-account.css';

export default function StoreHubOwnerEmailConfirmationPage() {
  const [params]=useSearchParams();
  const verified = params.get('verified') === '1';
  const [state,setState]=useState({
    busy:false,
    message: verified
      ? 'The legal Owner email is verified. You can close this page.'
      : 'Open this link to verify the legal Owner email for the business registration.',
    success:verified,
  });
  async function verify() {
    setState({busy:true,message:'Verifying this link…',success:false});
    try {
      await authAPI.confirmStoreHubOwnerEmail(params.get('token')??'');
      window.history.replaceState(window.history.state,'',`${window.location.pathname}?verified=1`);
      setState({busy:false,message:'The legal Owner email is verified. You can close this page.',success:true});
    } catch(error) {
      setState({busy:false,message:error.message??'This link is invalid or expired.',success:false});
    }
  }
  return <div className="store-hub-setup store-hub-owner-verification">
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
        <section className="store-hub-setup__intro" aria-labelledby="store-hub-owner-verification-title">
          <p className="store-hub-setup__eyebrow">Store Hub owner verification</p>
          <h1 id="store-hub-owner-verification-title">Confirm your business ownership</h1>
          <p className="store-hub-setup__lede">This secure link confirms the legal Owner email recorded for your business registration. Once verified, you can return to Store Hub or close this page.</p>
          <div className="store-hub-setup__guide" aria-label="Owner verification steps">
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">1</span><span><strong>Open the Owner link</strong>Use the one-time verification link sent to the legal Owner email.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">2</span><span><strong>Confirm the business email</strong>Home Essential & Tools Portal records the verification before registration continues.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">3</span><span><strong>Continue in Store Hub</strong>Return to Store Hub after the confirmation is complete.</span></div>
          </div>
        </section>
        <section className="store-hub-setup__card" aria-labelledby="store-hub-owner-verification-card-title">
          <h2 id="store-hub-owner-verification-card-title" className="store-hub-setup__card-heading"><i className="ti ti-mail-check" aria-hidden="true" /> Owner email verification</h2>
          <p role={state.success ? 'status' : 'alert'} className={state.success ? 'store-hub-setup__success store-hub-setup__success--blue' : 'store-hub-setup__notice'}>{state.message}</p>
          {!state.success && <button type="button" onClick={verify} disabled={state.busy} className="store-hub-setup__submit">{state.busy ? 'Verifying…' : 'Verify legal Owner email'} <i className="ti ti-arrow-up-right" aria-hidden="true" /></button>}
          {state.success && <Link className="store-hub-setup__submit store-hub-owner-verification__return" to="/store-hub/login">Return to Store Hub <i className="ti ti-arrow-up-right" aria-hidden="true" /></Link>}
          <p className="store-hub-setup__footnote">This page does not create an account or grant Store Hub access. It only records the Owner email verification for the business registration.</p>
        </section>
      </div>
    </main>
  </div>;
}
