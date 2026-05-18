import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { authAPI } from '../../services/api';
import { setAuthToken } from '../../utils/authSession';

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
        setAuthToken(data.token);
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
    <div className="seller-onboarding max-w-4xl mx-auto space-y-5">
      <article className="seller-onboarding-card" style={{
        background: 'var(--sv-bg-card)',
        borderRadius: 16,
        border: '1px solid var(--sv-border-light)',
        padding: '28px 32px',
        boxShadow: '0 1px 6px rgba(15,23,42,0.07)',
      }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', fontWeight: 800, color: 'var(--sv-text)', marginBottom: 6, letterSpacing: 0 }}>
          Business Seller Qualification
        </h1>
        <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)' }}>
          Complete all onboarding steps to unlock selling. You may save partial details and continue later.
        </p>

        {!isBusinessSeller && (
          <div style={{ marginTop: 16, borderRadius: 10, border: '1px solid var(--sv-warn-border)', background: 'var(--sv-warn-bg)', padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-warn-text)' }}>
            Your account is currently not set as Business Seller. Saving this form will switch it to Business Seller.
          </div>
        )}

        {(error || success) && (
          <div style={{
            marginTop: 16, borderRadius: 10, padding: '10px 14px', fontSize: 13.5,
            border: error ? '1px solid rgba(239,68,68,0.2)' : '1px solid rgba(21,128,61,0.2)',
            background: error ? 'rgba(239,68,68,0.05)' : 'rgba(21,128,61,0.05)',
            color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
          }}>
            {error || success}
          </div>
        )}

        <div style={{ marginTop: 18, borderRadius: 12, border: '1px solid var(--sv-border-light)', background: 'var(--sv-bg-section)', padding: '14px 18px' }}>
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--sv-text-secondary)', textTransform: 'uppercase', marginBottom: 4 }}>Current Step</p>
          <p style={{ fontWeight: 600, color: 'var(--sv-text)', fontSize: 14 }}>Step {currentStep}: {STEP_TITLES[currentStep - 1]}</p>
          <p style={{ fontSize: 12, color: 'var(--sv-text-secondary)', marginTop: 3 }}>
            Selling status: {canSell ? 'Qualified to sell' : 'Locked until all required fields are completed'}
          </p>
        </div>

        <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 700, color: 'var(--sv-heading-section)', paddingBottom: 8, borderBottom: '1px solid var(--sv-border-light)', letterSpacing: 0 }}>
              Step 2: Business Details
            </h2>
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

          <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 700, color: 'var(--sv-heading-section)', paddingBottom: 8, borderBottom: '1px solid var(--sv-border-light)', letterSpacing: 0 }}>
              Step 3: Verification & Compliance
            </h2>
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

          <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 700, color: 'var(--sv-heading-section)', paddingBottom: 8, borderBottom: '1px solid var(--sv-border-light)', letterSpacing: 0 }}>
              Step 4: Payment & Payout Setup
            </h2>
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

        <div style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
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
