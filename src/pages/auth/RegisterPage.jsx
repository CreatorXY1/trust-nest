import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import ComingSoonPanel from '../../components/ui/ComingSoonPanel';

const ACCOUNT_TYPES = [
  { value: 'buyer', label: 'Buyer', available: true },
  { value: 'business_seller', label: 'Business Seller', available: false },
  { value: 'reseller', label: 'Reseller (Used Items)', available: false },
];

const BUSINESS_STEPS = [
  'Core Account Information',
  'Business Details',
  'Verification & Compliance',
  'Payment & Payout Setup',
];

const RESELLER_STEPS = [
  'Core Account Information',
  'Reseller Requirements',
];

function normalizeAccountType(value) {
  const input = String(value ?? 'buyer').trim().toLowerCase();
  if (input === 'reseller') return 'reseller';
  if (['seller', 'business', 'business_seller', 'business-seller'].includes(input)) return 'business_seller';
  return 'buyer';
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();

  const initialType = normalizeAccountType(searchParams.get('type'));

  const [form, setForm] = useState({
    accountType: initialType,
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',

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

    resellerType: 'Used / Pre-owned',
    resellerAddress: '',
    resellerCity: '',
    resellerCountry: '',
  });

  const [currentStep, setCurrentStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const selectedAccountType = ACCOUNT_TYPES.find((item) => item.value === form.accountType);
  const accountTypeLocked = selectedAccountType && !selectedAccountType.available;

  const steps = useMemo(
    () => (form.accountType === 'business_seller' ? BUSINESS_STEPS : RESELLER_STEPS),
    [form.accountType]
  );

  const isBuyer = form.accountType === 'buyer';
  const totalSteps = isBuyer ? 1 : steps.length;

  function resetStepWhenTypeChanges(nextType) {
    const normalized = normalizeAccountType(nextType);
    setForm((prev) => ({ ...prev, accountType: normalized }));
    setCurrentStep(1);
    setError('');
    setInfo('');
  }

  function validateCore() {
    if (!form.name.trim() || !form.email.trim() || !form.password) {
      return 'Name, email, and password are required.';
    }
    if (form.password.length < 8) {
      return 'Password must be at least 8 characters.';
    }
    if (form.password !== form.confirmPassword) {
      return 'Password confirmation does not match.';
    }
    return '';
  }

  function handleNextStep() {
    const coreError = validateCore();
    if (currentStep === 1 && coreError) {
      setError(coreError);
      return;
    }
    setError('');
    setInfo('');
    setCurrentStep((prev) => Math.min(totalSteps, prev + 1));
  }

  function handlePreviousStep() {
    setError('');
    setInfo('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
  }

  function handleSkipStep() {
    if (currentStep >= totalSteps) return;
    setInfo(`Step ${currentStep} skipped for now. You can complete it later in onboarding.`);
    setError('');
    setCurrentStep((prev) => Math.min(totalSteps, prev + 1));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const coreError = validateCore();
    if (coreError) {
      setError(coreError);
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setInfo('');

      const payload = {
        accountType: form.accountType,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,

        businessType: form.businessType || null,
        storeName: form.storeName || null,
        businessAddress: form.businessAddress || null,
        businessCity: form.businessCity || null,
        businessCountry: form.businessCountry || null,
        governmentIdNumber: form.governmentIdNumber || null,
        businessRegistrationNumber: form.businessRegistrationNumber || null,
        taxIdentificationNumber: form.taxIdentificationNumber || null,
        payoutMethod: form.payoutMethod || null,
        payoutAccount: form.payoutAccount || null,
        preferredCurrency: form.preferredCurrency || null,
        resellerType: form.resellerType || null,
        resellerAddress: form.resellerAddress || null,
        resellerCity: form.resellerCity || null,
        resellerCountry: form.resellerCountry || null,
      };

      await register(payload);

      if (form.accountType === 'buyer') {
        navigate('/', { replace: true });
        return;
      }
      if (form.accountType === 'reseller') {
        navigate('/reseller/onboarding', { replace: true });
        return;
      }
      navigate('/seller/onboarding', { replace: true });
    } catch (err) {
      setError(err.message ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const title = isBuyer
    ? 'Create Buyer Account'
    : (form.accountType === 'reseller' ? 'Register as Reseller' : 'Register as Business Seller');

  const subtitle = isBuyer
    ? 'Minimal details required to start shopping on TrustNest.'
    : 'You can skip later steps for now, but selling remains locked until all required qualifications are completed.';

  if (accountTypeLocked) {
    return (
      <div className="max-w-3xl mx-auto">
        <ComingSoonPanel
          eyebrow={selectedAccountType.label}
          title={`${selectedAccountType.label} registration is coming soon`}
          description="Seller and reseller sign-up is temporarily unavailable while TrustNest focuses on the trading market."
          note="Buyer accounts are still open today if you want to join the market feed, comment on listings, or chat with traders."
          primaryAction={{ label: 'Continue as Buyer', onClick: () => resetStepWhenTypeChanges('buyer') }}
          secondaryAction={{ label: 'Go to Buyer Login', to: '/login?portal=buyer' }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-7">
        <h1 className="text-3xl font-display font-bold mb-2">{title}</h1>
        <p className="text-slate-muted mb-6">{subtitle}</p>

        {(error || info) && (
          <div
            className={`rounded-lg px-3 py-2 text-sm mb-4 border ${
              error
                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                : 'border-blue-500/30 bg-blue-500/10 text-blue-200'
            }`}
          >
            {error || info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Account Type"
            value={form.accountType}
            onChange={(event) => resetStepWhenTypeChanges(event.target.value)}
          >
            {ACCOUNT_TYPES.map((item) => (
              <option key={item.value} value={item.value} disabled={!item.available}>
                {item.available ? item.label : `${item.label} (Coming Soon)`}
              </option>
            ))}
          </Select>

          <p className="text-xs text-slate-dim -mt-2">
            Buyer registration is available now. Seller and reseller registration will open later.
          </p>

          {!isBuyer && (
            <div className="rounded-xl border border-navy-400/30 bg-navy-800/50 px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-slate-dim">Step {currentStep} of {totalSteps}</p>
              <p className="font-medium mt-1">{steps[currentStep - 1]}</p>
            </div>
          )}

          {(isBuyer || currentStep === 1) && (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label={form.accountType === 'business_seller' ? 'Full Name / Business Name' : 'Full Name'}
                  required
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                />
                <Input
                  type="email"
                  label="Email Address"
                  required
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label="Phone Number"
                  value={form.phone}
                  onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
                />
                <Input
                  type="password"
                  label="Password"
                  required
                  autoComplete="new-password"
                  helper="Minimum 8 characters."
                  value={form.password}
                  onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                />
              </div>
              <Input
                type="password"
                label="Confirm Password"
                required
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={(event) => setForm((prev) => ({ ...prev, confirmPassword: event.target.value }))}
              />
            </div>
          )}

          {!isBuyer && form.accountType === 'business_seller' && currentStep === 2 && (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Select
                  label="Business Type"
                  value={form.businessType}
                  onChange={(event) => setForm((prev) => ({ ...prev, businessType: event.target.value }))}
                >
                  <option value="">Select type (optional now)</option>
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
            </div>
          )}

          {!isBuyer && form.accountType === 'business_seller' && currentStep === 3 && (
            <div className="space-y-3">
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
            </div>
          )}

          {!isBuyer && form.accountType === 'business_seller' && currentStep === 4 && (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Select
                  label="Payout Method"
                  value={form.payoutMethod}
                  onChange={(event) => setForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
                >
                  <option value="">Select payout method</option>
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
                label="Bank / Processor Account Details"
                value={form.payoutAccount}
                onChange={(event) => setForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
              />
            </div>
          )}

          {!isBuyer && form.accountType === 'reseller' && currentStep === 2 && (
            <div className="space-y-3">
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
                <Select
                  label="Preferred Payout Method"
                  value={form.payoutMethod}
                  onChange={(event) => setForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
                >
                  <option value="">Select payout method</option>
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
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            {!isBuyer && currentStep > 1 && (
              <Button type="button" variant="ghost" onClick={handlePreviousStep}>
                Back
              </Button>
            )}

            {!isBuyer && currentStep < totalSteps && (
              <Button type="button" variant="secondary" onClick={handleNextStep}>
                Next Step
              </Button>
            )}

            {!isBuyer && currentStep > 1 && currentStep < totalSteps && (
              <Button type="button" variant="ghost" onClick={handleSkipStep}>
                Skip For Now
              </Button>
            )}

            {(isBuyer || currentStep === totalSteps) && (
              <Button type="submit" loading={submitting}>
                {isBuyer ? 'Create Buyer Account' : `Create ${form.accountType === 'reseller' ? 'Reseller' : 'Seller'} Account`}
              </Button>
            )}
          </div>
        </form>

        <p className="text-sm text-slate-muted mt-5 text-center">
          Already have an account?{' '}
          <Link to="/login?portal=buyer" className="text-gold-300 hover:text-gold-200">
            Sign in
          </Link>
        </p>
      </article>
    </div>
  );
}
