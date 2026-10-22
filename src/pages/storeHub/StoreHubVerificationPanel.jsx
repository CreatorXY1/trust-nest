import { useCallback, useEffect, useState } from 'react';
import { authAPI } from '../../services/api';

const initial = {
  legalOwnerName:'',legalOwnerEmail:'',legalOwnerPhone:'',governmentIdType:'',governmentIdNumber:'',
  registrationType:'',registrationNumber:'',taxIdentificationNumber:'',taxNotApplicable:false,proofOfAddressType:'',
};
const documentTypes = [
  ['GOVERNMENT_ID_FRONT','Government ID (front)'],['GOVERNMENT_ID_BACK','Government ID (back)'],
  ['PROOF_OF_ADDRESS','Proof of business address'],['BUSINESS_REGISTRATION','Business registration document'],
  ['TAX_DOCUMENT','Tax document'],['SELFIE_LIVENESS','Owner selfie / liveness'],
  ['AUTHORIZATION_DOCUMENT','Authorization document'],['ADDITIONAL_COMPLIANCE','Additional evidence'],
];

export default function StoreHubVerificationPanel({ businessId }) {
  const [form,setForm]=useState(initial);
  const [docs,setDocs]=useState([]);
  const [status,setStatus]=useState('Loading registration…');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  const refresh=useCallback(async()=>{
    if (!businessId) { setStatus('Store Hub business context is unavailable.'); return; }
    try {
      const data=await authAPI.storeHubManagerRegistration(businessId);
      const row=data.registration??{};
      setForm((current)=>({...current,legalOwnerName:row.legal_owner_name??current.legalOwnerName,
        legalOwnerEmail:row.legal_owner_email??current.legalOwnerEmail,legalOwnerPhone:row.legal_owner_phone??current.legalOwnerPhone,
        governmentIdType:row.government_id_type??current.governmentIdType,registrationType:row.registration_type??current.registrationType,
        taxNotApplicable:row.tax_not_applicable??current.taxNotApplicable,proofOfAddressType:row.proof_of_address_type??current.proofOfAddressType}));
      setDocs(data.documents??[]);
      setStatus(data.registration?.status??'PENDING');
    } catch (e) { setError(e.message); setStatus('Registration could not be loaded.'); }
  },[businessId]);
  useEffect(()=>{ refresh(); },[refresh]);

  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await authAPI.saveStoreHubLegalDetails(businessId,form); setStatus('PENDING'); await refresh(); }
    catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function upload(event) {
    const input=event.currentTarget; const file=input.files?.[0]; if(!file) return;
    setBusy(true); setError('');
    try { await authAPI.uploadStoreHubVerificationDocument(businessId,file,input.dataset.documentType); await refresh(); }
    catch(e) { setError(e.message); }
    finally { input.value=''; setBusy(false); }
  }
  async function sendOwnerLink() {
    setBusy(true); setError('');
    try { const result=await authAPI.sendStoreHubOwnerVerification(businessId); setStatus(`Verification email sent. Link expires in ${Math.floor(result.expiresInSeconds/3600)} hours.`); }
    catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function submitReview() {
    setBusy(true); setError('');
    try { const result=await authAPI.submitStoreHubRegistration(businessId); setStatus(result.status); await refresh(); }
    catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const fields=[
    ['legalOwnerName','Legal Owner full name','text'],['legalOwnerEmail','Legal Owner email','email'],
    ['legalOwnerPhone','Legal Owner phone','tel'],['governmentIdType','Government ID type','text'],
    ['governmentIdNumber','Government ID number','text'],
    ['registrationNumber','Business registration number','text'],['taxIdentificationNumber','Tax identification number','text'],
    ['proofOfAddressType','Proof of address type','text'],
  ];
  const editable=['PENDING','NEEDS_RESUBMISSION'].includes(status);
  return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-slate-900">Business verification</h2>
        <p className="mt-1 text-sm text-slate-600">Status: <strong>{status}</strong>. Keep legal identity and evidence current; only Home Essential & Tools Portal Admin can approve the shop.</p></div>
      <button type="button" onClick={refresh} disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold">Refresh</button>
    </div>
    {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {editable&&<>
      <form onSubmit={save} className="mt-5 grid gap-3 sm:grid-cols-2">
        {fields.map(([key,label,type])=><label key={key} className="grid gap-1 text-sm font-medium text-slate-700">{label}
          <input type={type} value={form[key]??''} onChange={(e)=>setForm((current)=>({...current,[key]:e.target.value}))}
            required={!['registrationNumber','taxIdentificationNumber'].includes(key)} maxLength={key==='legalOwnerEmail'?254:180}
            className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900" />
        </label>)}
        <label className="grid gap-1 text-sm font-medium text-slate-700">Business registration type
          <select value={form.registrationType} onChange={(e)=>setForm((current)=>({...current,registrationType:e.target.value}))} required className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900">
            <option value="">Select type</option><option value="SOLE_PROPRIETOR">Sole proprietor</option><option value="PARTNERSHIP">Partnership</option><option value="CORPORATION">Corporation</option><option value="COOPERATIVE">Cooperative</option><option value="OTHER">Other</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" checked={form.taxNotApplicable} onChange={(e)=>setForm((current)=>({...current,taxNotApplicable:e.target.checked}))}/>Tax ID is not applicable</label>
        <button disabled={busy} className="justify-self-start rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60">Save legal details</button>
      </form>
      <div className="mt-5 flex flex-wrap items-center gap-3"><button type="button" onClick={sendOwnerLink} disabled={busy||!form.legalOwnerEmail} className="rounded-lg border border-emerald-700 px-4 py-2 font-semibold text-emerald-800">Send verification link to Legal Owner</button>
        <button type="button" onClick={submitReview} disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">Submit for Admin review</button></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">{documentTypes.map(([type,label])=><label key={type} className="grid gap-1 rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700">{label}
        <input type="file" data-document-type={type} accept="application/pdf,image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} className="text-xs" />
        <span className="text-xs font-normal text-slate-500">PDF/JPEG/PNG/WebP, maximum 12 MiB.</span>
      </label>)}</div>
    </>}
    <div className="mt-6"><h3 className="font-semibold text-slate-900">Submitted evidence</h3>
      {docs.length===0?<p className="mt-2 text-sm text-slate-500">No documents uploaded yet.</p>:<ul className="mt-2 divide-y divide-slate-100">{docs.map((doc)=><li key={doc.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{doc.document_type.replaceAll('_',' ')} · {doc.file_name}</span><span className="text-slate-500">{doc.status}</span></li>)}</ul>}
    </div>
  </section>;
}
