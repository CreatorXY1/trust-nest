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

  // Presentation-only derived value: how far along the connector line should fill.
  const progressPct = ((wizardStep - 1) / (STEP_TITLES.length - 1)) * 100;

  return (
    <div className="seller-onboarding max-w-3xl mx-auto space-y-6">
      {/* Wizard Progress Stepper */}
      <nav aria-label="Onboarding Progress" className="glass rounded-2xl p-5" style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', boxShadow: '0 1px 8px rgba(15,23,42,0.05)' }}>
        <div className="flex items-center justify-between relative">
          {STEP_TITLES.map((title, i) => {
            const stepNum = i + 1;
            const isActive = wizardStep === stepNum;
            const isCompleted = wizardStep > stepNum || (stepNum === 5 && canSell);
            const isClickable = stepNum <= Number(onboarding?.step ?? 1) || isCompleted;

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
                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold border ${
                    isActive
                      ? 'bg-gold-500 text-white border-gold-500'
                      : isCompleted
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : 'bg-gray-100 text-gray-400 border-gray-200'
                  }`}
                  style={{
                    backgroundColor: isActive ? 'var(--sv-accent)' : isCompleted ? 'var(--sv-success)' : 'var(--sv-surface-soft)',
                    borderColor: isActive ? 'var(--sv-accent)' : isCompleted ? 'var(--sv-success)' : 'var(--sv-border-dim)',
                    color: (isActive || isCompleted) ? '#000' : 'var(--sv-muted)',
                    cursor: isClickable ? 'pointer' : 'not-allowed',
                    fontSize: 13.5,
                    boxShadow: isActive
                      ? '0 0 0 4px var(--sv-accent-pale), 0 2px 6px rgba(0,0,0,.12)'
                      : isCompleted
                        ? '0 1px 4px rgba(0,0,0,.08)'
                        : 'none',
                    transition: 'background-color .22s ease, border-color .22s ease, box-shadow .22s ease, transform .15s ease',
                    transform: isActive ? 'scale(1.06)' : 'scale(1)',
                  }}
                >
                  {isCompleted ? <i className="ti ti-check" style={{ fontSize: 16 }} /> : stepNum}
                </button>
                <span
                  className="text-[11px] font-bold mt-2 text-center hidden md:block"
                  style={{
                    color: isActive ? 'var(--sv-accent)' : isCompleted ? 'var(--sv-success)' : 'var(--sv-muted)',
                    transition: 'color .22s ease',
                    letterSpacing: '.01em',
                  }}
                >
                  {title}
                </span>
              </div>
            );
          })}
          {/* Connector Line */}
          <div className="absolute top-4.5 left-0 right-0 h-[2px] -z-10" style={{ backgroundColor: 'var(--sv-border-dim)', borderRadius: 999 }}>
            <div
              style={{
                height: '100%',
                width: `${progressPct}%`,
                background: 'var(--sv-accent)',
                borderRadius: 999,
                transition: 'width .35s ease',
              }}
            />
          </div>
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
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--sv-accent)', margin: '0 0 4px' }}>
              Step {wizardStep} of {STEP_TITLES.length}
            </p>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>
              {STEP_TITLES[wizardStep - 1]}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--sv-text-secondary)', marginTop: 4 }}>
              {wizardStep === 5
                ? 'Review your application details and check verification status.'
                : 'Please fill out the required information to unlock seller status.'}
            </p>
          </div>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '5px 12px', borderRadius: 99,
            display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
            backgroundColor: canSell ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
            color: canSell ? 'var(--sv-success)' : 'var(--sv-danger)',
            border: `1px solid ${canSell ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'}`
          }}>
            <i className={canSell ? 'ti ti-shield-check' : 'ti ti-clock-hour-4'} style={{ fontSize: 13 }} />
            {canSell ? 'QUALIFIED TO SELL' : 'ONBOARDING REQUIRED'}
          </span>
        </div>

        {!isBusinessSeller && (
          <div className="mb-4" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, borderRadius: 10, border: '1px solid var(--sv-warn-border)', background: 'var(--sv-warn-bg)', padding: '10px 14px', fontSize: 13, color: 'var(--sv-warn-text)' }}>
            <i className="ti ti-info-circle" style={{ fontSize: 15, marginTop: 1, flexShrink: 0 }} />
            <span>Your account is currently not configured as a Business Seller. Saving progress will switch your account to Business Seller.</span>
          </div>
        )}

        {(error || success) && (
          <div style={{
            marginBottom: 20, borderRadius: 10, padding: '10px 14px', fontSize: 13.5,
            display: 'flex', alignItems: 'center', gap: 8,
            border: error ? '1px solid rgba(239,68,68,0.2)' : '1px solid rgba(21,128,61,0.2)',
            background: error ? 'rgba(239,68,68,0.05)' : 'rgba(21,128,61,0.05)',
            color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
          }}>
            <i className={error ? 'ti ti-alert-circle' : 'ti ti-circle-check'} style={{ fontSize: 15, flexShrink: 0 }} />
            {error || success}
          </div>
        )}

        {/* Wizard Form Sections */}
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">

          {/* STEP 1: Business Information */}
          {wizardStep === 1 && (
            <div className="space-y-4 sv-step-fade">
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
            <div className="space-y-4 sv-step-fade">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, borderRadius: 10, background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)', padding: '12px 14px', fontSize: 13, color: 'var(--sv-muted)' }}>
                <i className="ti ti-id-badge-2" style={{ fontSize: 16, marginTop: 1, flexShrink: 0, color: 'var(--sv-accent)' }} />
                <span>Please provide at least one verification ID number below:</span>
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
            <div className="space-y-4 sv-step-fade">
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
            <div className="space-y-4 sv-step-fade">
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
            <div className="space-y-5 sv-step-fade">
              <div style={{ borderRadius: 12, border: '1px solid var(--sv-border-dim)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,.03)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                  <tbody>
                    <tr className="sv-review-row" style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '11px 14px', fontWeight: 600, color: 'var(--sv-muted)', width: '35%' }}>Business Type</td>
                      <td style={{ padding: '11px 14px', color: 'var(--sv-text)', textTransform: 'capitalize' }}>{form.businessType || '—'}</td>
                    </tr>
                    <tr className="sv-review-row" style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '11px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Store Name</td>
                      <td style={{ padding: '11px 14px', color: 'var(--sv-text)', fontWeight: 700 }}>{form.storeName || '—'}</td>
                    </tr>
                    <tr className="sv-review-row" style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '11px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Business Address</td>
                      <td style={{ padding: '11px 14px', color: 'var(--sv-text)' }}>{`${form.businessAddress}, ${form.businessCity}, ${form.businessCountry}`}</td>
                    </tr>
                    <tr className="sv-review-row" style={{ borderBottom: '1px solid var(--sv-border-dim)' }}>
                      <td style={{ padding: '11px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>ID / Verification</td>
                      <td style={{ padding: '11px 14px', color: 'var(--sv-text)' }}>
                        {[
                          form.governmentIdNumber && `ID: ${form.governmentIdNumber}`,
                          form.businessRegistrationNumber && `Reg: ${form.businessRegistrationNumber}`,
                          form.taxIdentificationNumber && `TIN: ${form.taxIdentificationNumber}`
                        ].filter(Boolean).join(' | ') || 'None provided'}
                      </td>
                    </tr>
                    <tr className="sv-review-row">
                      <td style={{ padding: '11px 14px', fontWeight: 600, color: 'var(--sv-muted)' }}>Payout Setup</td>
                      <td style={{ padding: '11px 14px', color: 'var(--sv-text)' }}>{`${form.payoutMethod} (${form.payoutAccount}) — [${form.preferredCurrency}]`}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {canSell ? (
                <div style={{ display: 'flex', gap: 12, borderRadius: 12, border: '1px solid rgba(16,185,129,0.2)', background: 'rgba(16,185,129,0.05)', padding: '16px', color: 'var(--sv-success)' }}>
                  <i className="ti ti-rosette-discount-check" style={{ fontSize: 22, flexShrink: 0 }} />
                  <div>
                    <h3 style={{ margin: '0 0 6px', fontWeight: 700, fontSize: 14.5 }}>Onboarding Complete & Verified</h3>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)' }}>Your credentials have been validated successfully. You can now list and sell products on the marketplace.</p>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 12, borderRadius: 12, border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)', padding: '16px', color: 'var(--sv-danger)' }}>
                  <i className="ti ti-hourglass-low" style={{ fontSize: 22, flexShrink: 0 }} />
                  <div>
                    <h3 style={{ margin: '0 0 6px', fontWeight: 700, fontSize: 14.5 }}>Awaiting Verification</h3>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)' }}>Complete all details in Steps 1 through 4 to unlock sales verification.</p>
                  </div>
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

      <style>{`
        @keyframes sv-step-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .sv-step-fade { animation: sv-step-fade-in .25s ease; }
        .sv-review-row:hover { background: var(--sv-surface-soft); }
      `}</style>
    </div>
  );
}