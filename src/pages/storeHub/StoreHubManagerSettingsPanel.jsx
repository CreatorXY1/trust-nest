import { useEffect, useState } from 'react';
import { authAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const emptyBusiness = {
  display_name: '', business_address: '', barangay: '',
  business_contact_number: '', business_email: '', website_social: '', legal_name: '', business_type: '',
};

export default function StoreHubManagerSettingsPanel() {
  const { user, updateUser } = useAuth();
  const [business, setBusiness] = useState(emptyBusiness);
  const [personal, setPersonal] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' });
  const [loading, setLoading] = useState(true);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    authAPI.storeHubSettings()
      .then((value) => { if (active) setBusiness({ ...emptyBusiness, ...value }); })
      .catch((loadError) => { if (active) setError(loadError.message ?? 'Could not load Manager settings.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function savePersonal(event) {
    event.preventDefault();
    setSavingPersonal(true);
    setError('');
    setMessage('');
    try {
      await updateUser({ name: personal.name, phone: personal.phone });
      setMessage('Your personal contact details were updated.');
    } catch (saveError) {
      setError(saveError.message ?? 'Could not update your personal details.');
    } finally { setSavingPersonal(false); }
  }

  async function saveBusiness(event) {
    event.preventDefault();
    setSavingBusiness(true);
    setError('');
    setMessage('');
    try {
      const saved = await authAPI.updateStoreHubSettings({
        displayName: business.display_name,
        address: business.business_address,
        barangay: business.barangay,
        contactNumber: business.business_contact_number,
        email: business.business_email,
        website: business.website_social,
      });
      setBusiness({ ...emptyBusiness, ...saved });
      setMessage('Business information was updated.');
    } catch (saveError) {
      setError(saveError.message ?? 'Could not update business information.');
    } finally { setSavingBusiness(false); }
  }

  const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';

  if (loading) return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">Loading Manager settings…</section>;

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-bold text-slate-900">Manager Settings</h2>
      <p className="mt-1 text-sm text-slate-600">Update your contact details and the information customers use to identify and locate this business.</p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      <form onSubmit={savePersonal} className="mt-6 border-b border-slate-200 pb-6">
        <h3 className="text-lg font-semibold text-slate-900">Your Personal Information</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Full name
            <input className={inputClass} required maxLength={180} value={personal.name} onChange={(event) => setPersonal((value) => ({ ...value, name: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Phone number
            <input className={inputClass} type="tel" maxLength={40} value={personal.phone} onChange={(event) => setPersonal((value) => ({ ...value, phone: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Account email
            <input className={`${inputClass} bg-slate-100`} type="email" value={user?.email ?? ''} readOnly aria-describedby="manager-email-note" />
            <span id="manager-email-note" className="mt-1 block text-xs font-normal text-slate-500">Login email changes use the account verification process.</span>
          </label>
        </div>
        <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60" disabled={savingPersonal}>{savingPersonal ? 'Saving…' : 'Save Personal Information'}</button>
      </form>

      <form onSubmit={saveBusiness} className="mt-6">
        <h3 className="text-lg font-semibold text-slate-900">Business Information</h3>
        <p className="mt-1 text-sm text-slate-600">Verified legal identity and registration details are read-only here. Address text is kept private.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Public business name
            <input className={inputClass} required maxLength={180} value={business.display_name} onChange={(event) => setBusiness((value) => ({ ...value, display_name: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Legal business name (verified)
            <input className={`${inputClass} bg-slate-100`} value={business.legal_name ?? ''} readOnly />
          </label>
          <label className="text-sm font-medium text-slate-700">Business address
            <input className={inputClass} required maxLength={240} value={business.business_address} onChange={(event) => setBusiness((value) => ({ ...value, business_address: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Barangay
            <input className={inputClass} required maxLength={120} value={business.barangay} onChange={(event) => setBusiness((value) => ({ ...value, barangay: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Business phone
            <input className={inputClass} required type="tel" maxLength={40} value={business.business_contact_number ?? ''} onChange={(event) => setBusiness((value) => ({ ...value, business_contact_number: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700">Business email
            <input className={inputClass} type="email" maxLength={254} value={business.business_email ?? ''} onChange={(event) => setBusiness((value) => ({ ...value, business_email: event.target.value }))} />
          </label>
          <label className="text-sm font-medium text-slate-700 md:col-span-2">Website or social page
            <input className={inputClass} type="url" maxLength={240} placeholder="https://…" value={business.website_social ?? ''} onChange={(event) => setBusiness((value) => ({ ...value, website_social: event.target.value }))} />
          </label>
        </div>
        <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60" disabled={savingBusiness}>{savingBusiness ? 'Saving…' : 'Save Business Information'}</button>
      </form>
    </section>
  );
}
