import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authAPI } from '../../services/api';

export default function StoreHubOwnerEmailConfirmationPage() {
  const [params]=useSearchParams();
  const [state,setState]=useState({busy:false,message:'Open this link to verify the legal Owner email for the business registration.',success:false});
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
  return <main className="mx-auto my-16 max-w-xl rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
    <h1 className="text-2xl font-bold text-slate-950">Store Hub Owner email verification</h1>
    <p role={state.success?'status':'alert'} className={`mt-4 rounded-lg p-4 ${state.success?'bg-emerald-50 text-emerald-900':'bg-slate-50 text-slate-700'}`}>{state.message}</p>
    {!state.success&&<button type="button" onClick={verify} disabled={state.busy} className="mt-5 rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60">{state.busy?'Verifying…':'Verify legal Owner email'}</button>}
    {state.success&&<Link className="mt-5 inline-block font-semibold text-emerald-800 underline" to="/store-hub/login">Return to Store Hub</Link>}
  </main>;
}
