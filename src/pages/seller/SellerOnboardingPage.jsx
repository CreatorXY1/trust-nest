import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { authAPI } from '../../services/api';
import { setAuthToken } from '../../utils/authSession';

const STEP_TITLES = [
  'Business Information',
  'Government ID',
  'Store Information',
  'Bank / GCash Information',
  'Verification',
];

export default function SellerOnboardingPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [onboarding, setOnboarding] = useState(null);
  const [user, setUser] = useState(null);

  // Active step in the frontend wizard (1 to 5)
  const [wizardStep, setWizardStep] = useState(1);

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
    preferredCurrency: 'PHP',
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

        const currentDbStep = Number(data.onboarding?.step ?? 1);
        setWizardStep(currentDbStep > 5 ? 5 : currentDbStep);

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
          preferredCurrency: data.user?.preferred_currency ?? 'PHP',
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

  // Check validation for the current step
  const isStepValid = useMemo(() => {
    if (wizardStep === 1) {
      return (
        form.businessType.trim() !== '' &&
        form.businessAddress.trim() !== '' &&
        form.businessCity.trim() !== '' &&
        form.businessCountry.trim() !== ''
      );
    }
    if (wizardStep === 2) {
      return (
        form.governmentIdNumber.trim() !== '' ||
        form.businessRegistrationNumber.trim() !== '' ||
        form.taxIdentificationNumber.trim() !== ''
      );
    }
    if (wizardStep === 3) {
      return form.storeName.trim() !== '';
    }
    if (wizardStep === 4) {
      return (
        form.payoutMethod.trim() !== '' &&
        form.payoutAccount.trim() !== '' &&
        form.preferredCurrency.trim() !== ''
      );
    }
    return true; // Step 5 is review
  }, [wizardStep, form]);

  async function handleSaveStep(nextStepAfterSave = null) {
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

      if (nextStepAfterSave) {
        setWizardStep(nextStepAfterSave);
      } else {
        setSuccess(data.onboarding?.canSell
          ? 'Onboarding completed! You are now verified to sell.'
          : 'Progress saved successfully.');
      }
    } catch (err) {
      setError(err.message ?? 'Failed to save onboarding details.');
    } finally {
      setSaving(false);
    }
  }

  function handleNext() {
    if (!isStepValid) return;
    const next = wizardStep + 1;
    handleSaveStep(next);
  }

  function handleBack() {
    if (wizardStep > 1) {
      setWizardStep(wizardStep - 1);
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
    <div className="seller-onboarding max-w-3xl mx-auto space-y-6">
      {/* Wizard Progress Stepper */}
      <nav aria-label="Onboarding Progress" className="glass rounded-2xl p-5" style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)' }}>
        <div className="flex items-center justify-between relative">
          {STEP_TITLES.map((title, i) => {
            const stepNum = i + 1;
            const isActive = wizardStep === stepNum;
            const isCompleted = wizardStep > stepNum || (stepNum === 5 && canSell);

            return (
              <div key={title} className="flex flex-col items-center flex-1 relative z-10">
                <button
                  type="button"
                  onClick={() => {
                    // Only allow clicking steps the user has unlocked/completed
                    const dbStep = Number(onboarding?.step ?? 1);
                    if (stepNum <= dbStep || isCompleted) {
                      setWizardStep(stepNum);
                    }
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold transition-all border ${
                    isActive
                      ? 'bg-gold-500 text-white border-gold-500 shadow-md'
                      : isCompleted
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : 'bg-gray-100 text-gray-400 border-gray-200'
                  }`}
                  style={{
                    backgroundColor: isActive ? 'var(--sv-accent)' : isCompleted ? 'var(--sv-success)' : '',
                    borderColor: isActive ? 'var(--sv-accent)' : isCompleted ? 'var(--sv-success)' : '',
                    color: (isActive || isCompleted) ? '#000' : 'var(--sv-muted)',
                    cursor: (stepNum <= Number(onboarding?.step ?? 1) || isCompleted) ? 'pointer' : 'not-allowed'
                  }}
                >
                  {isCompleted ? '✓' : stepNum}
                </button>
                <span className="text-[11px] font-bold mt-2 text-center hidden md:block" style={{ color: isActive ? 'var(--sv-accent)' : 'var(--sv-muted)' }}>
                  {title}
                </span>
              </div>
            );
          })}
          {/* Connector Line */}
          <div className="absolute top-4.5 left-0 right-0 h-[2px] bg-gray-200 -z-10" style={{ backgroundColor: 'var(--sv-border-dim)' }} />
        </div>
      </nav>

      {/* Form Content Card */}
      <article className="seller-onboarding-card" style={{
        background: 'var(--sv-bg-card)',
        borderRadius: 16,
        border: '1px solid var(--sv-border-light)',
        padding: '28px 32px',
        boxShadow: '0 1px 6px rgba(15,23,42,0.07)',
      }}>
        <div className="flex items-center justify-between border-b pb-4 mb-5" style={{ borderColor: 'var(--sv-border-dim)' }}>
          <div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>
              Step {wizardStep}: {STEP_TITLES[wizardStep - 1]}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)', marginTop: 2 }}>
              {wizardStep === 5
                ? 'Review your application details and check verification status.'
                : 'Please fill out the required information to unlock seller status.'}
            </p>
          </div>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 99,
            backgroundColor: canSell ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
            color: canSell ? 'var(--sv-success)' : 'var(--sv-danger)',
            border: `1px solid ${canSell ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'}`
          }}>
            {canSell ? 'QUALIFIED TO SELL' : 'ONBOARDING REQUIRED'}
          </span>
        </div>

        {!isBusinessSeller && (
          <div className="mb-4" style={{ borderRadius: 10, border: '1px solid var(--sv-warn-border)', background: 'var(--sv-warn-bg)', padding: '10px 14px', fontSize: 13, color: 'var(--sv-warn-text)' }}>
            Your account is currently not configured as a Business Seller. Saving progress will switch your account to Business Seller.
          </div>
        )}

        {(error || success) && (
          <div style={{
            marginBottom: 20, borderRadius: 10, padding: '10px 14px', fontSize: 13.5,
            border: error ? '1px solid rgba(239,68,68,0.2)' : '1px solid rgba(21,128,61,0.2)',
            background: error ? 'rgba(239,68,68,0.05)' : 'rgba(21,128,61,0.05)',
            color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
          }}>
            {error || success}
          </div>
        )}

        {/* Wizard Form Sections */}
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
          
          {/* STEP 1: Business Information */}
          {wizardStep === 1 && (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <Select
                  label="Business Type *"
                  value={form.businessType}
                  onChange={(e) => setForm((prev) => ({ ...prev, businessType: e.target.value }))}
                >
                  <option value="">Select Business Type</option>
                  <option value="individual">Individual / Sole Proprietorship</option>
                  <option value="company">Corporation / Partnership</option>
                </Select>
                <Input
                  label="Business Country *"
                  value={form.businessCountry}
                  onChange={(e) => setForm((prev) => ({ ...prev, businessCountry: e.target.value }))}
                />
              </div>
              <Input
                label="Business Street Address *"
                value={form.businessAddress}
                onChange={(e) => setForm((prev) => ({ ...prev, businessAddress: e.target.value }))}
              />
              <Input
                label="Business City *"
                value={form.businessCity}
                onChange={(e) => setForm((prev) => ({ ...prev, businessCity: e.target.value }))}
              />
            </div>
          )}

          {/* STEP 2: Government ID */}
          {wizardStep === 2 && (
            <div className="space-y-4">
              <div style={{ borderRadius: 10, background: 'var(--sv-surface-soft)', padding: '12px 14px', fontSize: 13, color: 'var(--sv-muted)' }}>
                Please provide at least one verification ID number below:
              </div>
              <Input
                label="Government-Issued ID Number *"
                placeholder="Passport, Driver's License, UMID, etc."
                value={form.governmentIdNumber}
                onChange={(e) => setForm((prev) => ({ ...prev, governmentIdNumber: e.target.value }))}
              />
              <Input
                label="Business Registration Number"
                placeholder="SEC, DTI, or local equivalent"
                value={form.businessRegistrationNumber}
                onChange={(e) => setForm((prev) => ({ ...prev, businessRegistrationNumber: e.target.value }))}
              />
              <Input
                label="Tax Identification Number (TIN)"
                placeholder="TIN Number"
                value={form.taxIdentificationNumber}
                onChange={(e) => setForm((prev) => ({ ...prev, taxIdentificationNumber: e.target.value }))}
              />
            </div>
          )}

          {/* STEP 3: Store Information */}
          {wizardStep === 3 && (
            <div className="space-y-4">
              <Input
                label="Store / Brand Name *"
                placeholder="This name will be displayed to buyers in the marketplace"
                value={form.storeName}
                onChange={(e) => setForm((prev) => ({ ...prev, storeName: e.target.value }))}
              />
            </div>
          )}

          {/* STEP 4: Bank / GCash Information */}
          {wizardStep === 4 && (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <Select
                  label="Payout Method *"
                  value={form.payoutMethod}
                  onChange={(e) => setForm((prev) => ({ ...prev, payoutMethod: e.target.value }))}
                >
                  <option value="">Select Method</option>
                  <option value="GCash">GCash E-Wallet</option>
                  <option value="Bank">Bank Account</option>
                  <option value="PayPal">PayPal</option>
                  <option value="Stripe">Stripe Payout</option>
                </Select>
                <Input
                  label="Preferred Currency *"
                  value={form.preferredCurrency}
                  onChange={(e) => setForm((prev) => ({ ...prev, preferredCurrency: e.target.value.toUpperCase() }))}
                />
              </div>
              <Input
                label="Payout Account / GCash Mobile Number *"
                placeholder={form.payoutMethod === 'GCash' ? 'Enter GCash mobile number (e.g. 0917XXXXXXX)' : 'Enter Account Number / Details'}
                value={form.payoutAccount}
                onChange={(e) => setForm((prev) => ({ ...prev, payoutAccount: e.target.value }))}
              />
            </div>
          )}

          {/* STEP 5: Verification (Review details & complete status) */}
          {wizardStep === 5 && (
            <div className="space-y-5">
              <div style={{ borderRadius: 12, border: '1px solid var(--sv-border-dim)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--sv-muted)', width: '35%' }}>Business Type</td>
                      <td style={{ padding: '10px 14px', color: 'var(--sv-text)', textTransform: 'capitalize' }}>{form.businessType || '—'}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Store Name</td>
                      <td style={{ padding: '10px 14px', color: 'var(--sv-text)' }}>{form.storeName || '—'}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Business Address</td>
                      <td style={{ padding: '10px 14px', color: 'var(--sv-text)' }}>{`${form.businessAddress}, ${form.businessCity}, ${form.businessCountry}`}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>ID / Verification</td>
                      <td style={{ padding: '10px 14px', color: 'var(--sv-text)' }}>
                        {[
                          form.governmentIdNumber && `ID: ${form.governmentIdNumber}`,
                          form.businessRegistrationNumber && `Reg: ${form.businessRegistrationNumber}`,
                          form.taxIdentificationNumber && `TIN: ${form.taxIdentificationNumber}`
                        ].filter(Boolean).join(' | ') || 'None provided'}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Payout Setup</td>
                      <td style={{ padding: '10px 14px', color: 'var(--sv-text)' }}>{`${form.payoutMethod} (${form.payoutAccount}) — [${form.preferredCurrency}]`}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {canSell ? (
                <div style={{ borderRadius: 12, border: '1px solid rgba(16,185,129,0.2)', bg: 'rgba(16,185,129,0.05)', padding: '16px', color: 'var(--sv-success)' }}>
                  <h3 style={{ margin: '0 0 6px', fontWeight: 700, fontSize: 14.5 }}>Onboarding Complete & Verified</h3>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)' }}>Your credentials have been validated successfully. You can now list and sell products on the marketplace.</p>
                </div>
              ) : (
                <div style={{ borderRadius: 12, border: '1px solid rgba(239,68,68,0.2)', bg: 'rgba(239,68,68,0.05)', padding: '16px', color: 'var(--sv-danger)' }}>
                  <h3 style={{ margin: '0 0 6px', fontWeight: 700, fontSize: 14.5 }}>Awaiting Verification</h3>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)' }}>Complete all details in Steps 1 through 4 to unlock sales verification.</p>
                </div>
              )}
            </div>
          )}

          {/* Stepper Buttons */}
          <div className="flex items-center justify-between pt-6 border-t" style={{ borderColor: 'var(--sv-border-dim)' }}>
            <div>
              {wizardStep > 1 && (
                <Button type="button" variant="ghost" onClick={handleBack}>
                  Back
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" loading={saving} onClick={() => handleSaveStep(null)}>
                Save Progress
              </Button>
              {wizardStep < 5 ? (
                <Button type="button" variant="primary" disabled={!isStepValid} onClick={handleNext}>
                  Next Step
                </Button>
              ) : (
                <Button type="button" variant="primary" onClick={goToDashboard}>
                  Go to Dashboard
                </Button>
              )}
            </div>
          </div>

        </form>
      </article>
    </div>
  );
}
