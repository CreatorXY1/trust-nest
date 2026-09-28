import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../../services/api';

const initialForm = {
  storeBrandName: '', legalBusinessName: '', businessType: '', businessAddress: '',
  barangay: '', city: 'Davao City', region: 'Davao del Sur', postalCode: '',
  country: 'Philippines', businessContactNumber: '', businessEmail: '', websiteSocial: '',
};

export default function StoreHubBusinessRegistrationPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const registration = await authAPI.registerBusiness(form, idempotencyKey);
      setResult(registration);
    } catch (requestError) {
      setError(requestError?.message || 'The business registration could not be submitted.');
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <main className="mx-auto my-10 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Store Hub registration</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Your shop is registered</h1>
        <p className="mt-3 text-slate-600">{result.businessName} is waiting for TrustNest business verification. Your Manager access is setup-only until the business is verified.</p>
        <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Next: sign in to Store Hub</p>
          <p className="mt-1">Use this same TrustNest account. The system will recognize your Manager access automatically.</p>
        </div>
        <button type="button" onClick={() => navigate('/store-hub/login', { replace: true })}
          className="mt-6 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800">
          Go to Store Hub sign in
        </button>
      </main>
    );
  }

  const fields = [
    ['storeBrandName', 'Shop name', 'text'], ['legalBusinessName', 'Legal business name', 'text'],
    ['businessAddress', 'Street address', 'text'], ['barangay', 'Barangay', 'text'],
    ['city', 'City', 'text'], ['region', 'Province / region', 'text'],
    ['postalCode', 'Postal code', 'text'], ['country', 'Country', 'text'],
    ['businessContactNumber', 'Business contact number', 'tel'],
    ['businessEmail', 'Business email (optional)', 'email'], ['websiteSocial', 'Website or social page (optional)', 'url'],
  ];

  return (
    <main className="mx-auto my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
      <Link to="/store-hub/login" className="text-sm font-medium text-emerald-800 hover:underline">← Store Hub sign in</Link>
      <p className="mt-6 text-sm font-semibold uppercase tracking-wide text-emerald-700">Business Shop Registration</p>
      <h1 className="mt-2 text-2xl font-bold text-slate-950">Register your business for Store Hub</h1>
      <p className="mt-2 text-slate-600">You must sign in with a verified TrustNest account. The account submitting this form becomes the shop’s one Manager. Shop operations stay unavailable while verification is pending.</p>
      {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
        {fields.map(([field, label, type]) => (
          <label key={field} className="grid gap-1.5 text-sm font-medium text-slate-700">
            {label}
            <input type={type} required={!label.includes('optional')} value={form[field]}
              onChange={(event) => update(field, event.target.value)}
              maxLength={field === 'businessEmail' ? 254 : 240}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" />
          </label>
        ))}
        <label className="grid gap-1.5 text-sm font-medium text-slate-700">
          Business type
          <select required value={form.businessType} onChange={(event) => update('businessType', event.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100">
            <option value="">Select business type</option>
            <option value="SOLE_PROPRIETOR">Sole proprietor</option>
            <option value="PARTNERSHIP">Partnership</option>
            <option value="CORPORATION">Corporation</option>
            <option value="COOPERATIVE">Cooperative</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <div className="flex items-end gap-3 sm:col-span-2">
          <button type="submit" disabled={busy}
            className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Submitting…' : 'Submit business registration'}
          </button>
        </div>
      </form>
    </main>
  );
}
