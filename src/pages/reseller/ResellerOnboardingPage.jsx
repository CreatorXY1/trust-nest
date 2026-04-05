import { useEffect, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { authAPI } from '../../services/api';

export default function ResellerOnboardingPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [onboarding, setOnboarding] = useState(null);
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({
    resellerType: 'Used / Pre-owned',
    resellerAddress: '',
    resellerCity: '',
    resellerCountry: '',
    governmentIdNumber: '',
    payoutMethod: '',
    payoutAccount: '',
    preferredCurrency: 'USD',
  });

  useEffect(() => {
    let ignore = false;

    async function loadData() {
      try {
        setLoading(true);
        const data = await authAPI.getSellerOnboarding();
        if (ignore) return;
        setUser(data.user);
        setOnboarding(data.onboarding);
        setForm({
          resellerType: data.user?.reseller_type ?? 'Used / Pre-owned',
          resellerAddress: data.user?.reseller_address ?? '',
          resellerCity: data.user?.reseller_city ?? '',
          resellerCountry: data.user?.reseller_country ?? '',
          governmentIdNumber: data.user?.government_id_number ?? '',
          payoutMethod: data.user?.payout_method ?? '',
          payoutAccount: data.user?.payout_account ?? '',
          preferredCurrency: data.user?.preferred_currency ?? 'USD',
        });
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load onboarding data.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadData();
    return () => { ignore = true; };
  }, []);

  async function handleSave() {
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const data = await authAPI.updateSellerOnboarding({
        accountType: 'reseller',
        resellerType: form.resellerType,
        resellerAddress: form.resellerAddress,
        resellerCity: form.resellerCity,
        resellerCountry: form.resellerCountry,
        governmentIdNumber: form.governmentIdNumber,
        payoutMethod: form.payoutMethod,
        payoutAccount: form.payoutAccount,
        preferredCurrency: form.preferredCurrency,
      });

      if (data?.token) {
        localStorage.setItem('tn_token', data.token);
      }
      setUser(data.user);
      setOnboarding(data.onboarding);
      setSuccess(data.onboarding?.canSell
        ? 'All qualifications completed. You can now list used products.'
        : 'Saved. You can continue later, but selling remains locked until complete.');
    } catch (err) {
      setError(err.message ?? 'Failed to save onboarding details.');
    } finally {
      setSaving(false);
    }
  }

  function goToDashboard() {
    window.location.href = '/reseller/dashboard';
  }

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const canSell = Boolean(onboarding?.canSell);
  const isReseller = String(user?.seller_type ?? '') === 'reseller';

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-8">
        <h1 className="text-3xl font-display font-bold mb-2">Reseller Qualification</h1>
        <p className="text-slate-muted">
          Complete reseller requirements to unlock selling used and pre-owned products.
        </p>

        {!isReseller && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            Your account is currently not set as Reseller. Saving this form will switch it to Reseller.
          </div>
        )}

        {(error || success) && (
          <div
            className={`mt-4 rounded-lg px-3 py-2 text-sm border ${
              error
                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {error || success}
          </div>
        )}

        <div className="mt-5 rounded-xl border border-navy-400/30 bg-navy-800/50 p-4">
          <p className="text-xs uppercase tracking-wide text-slate-dim">Current Status</p>
          <p className="font-semibold mt-1">
            {canSell ? 'Qualified to sell used products' : 'Selling locked until requirements are complete'}
          </p>
        </div>

        <div className="mt-5 space-y-3">
          <Input
            label="Reseller Type"
            helper="Example: Used / Pre-owned / Personal items."
            value={form.resellerType}
            onChange={(event) => setForm((prev) => ({ ...prev, resellerType: event.target.value }))}
          />
          <Input
            label="Location / Address"
            value={form.resellerAddress}
            onChange={(event) => setForm((prev) => ({ ...prev, resellerAddress: event.target.value }))}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label="City"
              value={form.resellerCity}
              onChange={(event) => setForm((prev) => ({ ...prev, resellerCity: event.target.value }))}
            />
            <Input
              label="Country"
              value={form.resellerCountry}
              onChange={(event) => setForm((prev) => ({ ...prev, resellerCountry: event.target.value }))}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label="Government ID Number"
              value={form.governmentIdNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, governmentIdNumber: event.target.value }))}
            />
            <Input
              label="Preferred Currency"
              value={form.preferredCurrency}
              onChange={(event) => setForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Select
              label="Preferred Payout Method"
              value={form.payoutMethod}
              onChange={(event) => setForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
            >
              <option value="">Select method</option>
              <option value="Bank">Bank Account</option>
              <option value="E-wallet">E-wallet</option>
              <option value="PayPal">PayPal</option>
            </Select>
            <Input
              label="Payout Account Details"
              value={form.payoutAccount}
              onChange={(event) => setForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
            />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button type="button" loading={saving} onClick={handleSave}>
            Save Qualification
          </Button>
          <Button type="button" variant="ghost" onClick={goToDashboard}>
            Go to Dashboard
          </Button>
        </div>
      </article>
    </div>
  );
}
