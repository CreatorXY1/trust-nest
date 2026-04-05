import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { authAPI } from '../../services/api';

const STEP_TITLES = [
  'Core Account Information',
  'Business Details',
  'Verification & Compliance',
  'Payment & Payout Setup',
];

export default function SellerOnboardingPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [onboarding, setOnboarding] = useState(null);
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({
    businessType: '',
    storeName: '',
    businessAddress: '',
    businessCity: '',
    businessCountry: '',
    governmentIdNumber: '',
    businessRegistrationNumber: '',
    taxIdentificationNumber: '',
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
          businessType: data.user?.business_type ?? '',
          storeName: data.user?.store_name ?? '',
          businessAddress: data.user?.business_address ?? '',
          businessCity: data.user?.business_city ?? '',
          businessCountry: data.user?.business_country ?? '',
          governmentIdNumber: data.user?.government_id_number ?? '',
          businessRegistrationNumber: data.user?.business_registration_number ?? '',
          taxIdentificationNumber: data.user?.tax_identification_number ?? '',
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

  const currentStep = useMemo(() => {
    const step = Number(onboarding?.step ?? 2);
    if (!Number.isFinite(step) || step < 1) return 1;
    if (step > 4) return 4;
    return step;
  }, [onboarding]);

  async function handleSave() {
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const data = await authAPI.updateSellerOnboarding({
        accountType: 'business_seller',
        businessType: form.businessType,
        storeName: form.storeName,
        businessAddress: form.businessAddress,
        businessCity: form.businessCity,
        businessCountry: form.businessCountry,
        governmentIdNumber: form.governmentIdNumber,
        businessRegistrationNumber: form.businessRegistrationNumber,
        taxIdentificationNumber: form.taxIdentificationNumber,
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
        ? 'All qualifications completed. You can now list products.'
        : 'Saved. You can continue later, but selling remains locked until complete.');
    } catch (err) {
      setError(err.message ?? 'Failed to save onboarding details.');
    } finally {
      setSaving(false);
    }
  }

  function goToDashboard() {
    window.location.href = '/seller/dashboard';
  }

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const canSell = Boolean(onboarding?.canSell);
  const isBusinessSeller = String(user?.seller_type ?? '') === 'business';

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-8">
        <h1 className="text-3xl font-display font-bold mb-2">Business Seller Qualification</h1>
        <p className="text-slate-muted">
          Complete all onboarding steps to unlock selling. You may save partial details and continue later.
        </p>

        {!isBusinessSeller && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            Your account is currently not set as Business Seller. Saving this form will switch it to Business Seller.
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
          <p className="text-xs uppercase tracking-wide text-slate-dim">Current Step</p>
          <p className="font-semibold mt-1">Step {currentStep}: {STEP_TITLES[currentStep - 1]}</p>
          <p className="text-xs text-slate-muted mt-1">
            Selling status: {canSell ? 'Qualified to sell' : 'Locked until all required fields are completed'}
          </p>
        </div>

        <div className="mt-5 space-y-4">
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Step 2: Business Details</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                label="Business Type"
                value={form.businessType}
                onChange={(event) => setForm((prev) => ({ ...prev, businessType: event.target.value }))}
              >
                <option value="">Select</option>
                <option value="individual">Individual</option>
                <option value="company">Company</option>
              </Select>
              <Input
                label="Store / Brand Name"
                value={form.storeName}
                onChange={(event) => setForm((prev) => ({ ...prev, storeName: event.target.value }))}
              />
            </div>
            <Input
              label="Business Address"
              value={form.businessAddress}
              onChange={(event) => setForm((prev) => ({ ...prev, businessAddress: event.target.value }))}
            />
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                label="Business City"
                value={form.businessCity}
                onChange={(event) => setForm((prev) => ({ ...prev, businessCity: event.target.value }))}
              />
              <Input
                label="Business Country"
                value={form.businessCountry}
                onChange={(event) => setForm((prev) => ({ ...prev, businessCountry: event.target.value }))}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Step 3: Verification & Compliance</h2>
            <Input
              label="Government-issued ID Number"
              value={form.governmentIdNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, governmentIdNumber: event.target.value }))}
            />
            <Input
              label="Business Registration Number"
              value={form.businessRegistrationNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, businessRegistrationNumber: event.target.value }))}
            />
            <Input
              label="Tax Identification Number (TIN)"
              helper="If applicable in your region."
              value={form.taxIdentificationNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, taxIdentificationNumber: event.target.value }))}
            />
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Step 4: Payment & Payout Setup</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                label="Payout Method"
                value={form.payoutMethod}
                onChange={(event) => setForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
              >
                <option value="">Select method</option>
                <option value="Bank">Bank Account</option>
                <option value="PayPal">PayPal</option>
                <option value="Stripe">Stripe</option>
                <option value="E-wallet">E-wallet</option>
              </Select>
              <Input
                label="Preferred Currency"
                value={form.preferredCurrency}
                onChange={(event) => setForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))}
              />
            </div>
            <Input
              label="Payout Account Details"
              value={form.payoutAccount}
              onChange={(event) => setForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
            />
          </section>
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
