import { useEffect, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { authAPI } from '../../services/api';
import { setAuthToken } from '../../utils/authSession';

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
        setAuthToken(data.token);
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
      <article style={{
        background: 'var(--sv-bg-card)',
        borderRadius: 16,
        border: '1px solid var(--sv-border-light)',
        padding: '28px 32px',
        boxShadow: '0 1px 6px rgba(15,23,42,0.07)',
      }}>
        <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: 'var(--sv-text)', marginBottom: 6, letterSpacing: '-0.02em' }}>
          Reseller Qualification
        </h1>
        <p style={{ fontSize: 14, color: 'var(--sv-text-secondary)' }}>
          Complete reseller requirements to unlock selling used and pre-owned products.
        </p>

        {!isReseller && (
          <div style={{ marginTop: 16, borderRadius: 10, border: '1px solid var(--sv-warn-border)', background: 'var(--sv-warn-bg)', padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-warn-text)' }}>
            Your account is currently not set as Reseller. Saving this form will switch it to Reseller.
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
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--sv-text-secondary)', textTransform: 'uppercase', marginBottom: 4 }}>Current Status</p>
          <p style={{ fontWeight: 600, color: 'var(--sv-text)', fontSize: 14 }}>
            {canSell ? 'Qualified to sell used products' : 'Selling locked until requirements are complete'}
          </p>
        </div>

        <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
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
