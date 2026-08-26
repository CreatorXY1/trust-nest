import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import { SELLER_COMPANIES, getSellerCompany, normalizeSellerCompany } from '../../constants/sellerCompanies';

const ACCOUNT_TYPES = [
  { value: 'buyer', label: 'Buyer' },
  { value: 'business_seller', label: 'Business Seller' },
];

const BUSINESS_STEPS = [
  'Core Account Information',
  'Business Details',
  'Verification & Compliance',
  'Payment & Payout Setup',
];

function normalizeAccountType(value) {
  const input = String(value ?? 'buyer').trim().toLowerCase();
  if (['seller', 'business', 'business_seller', 'business-seller'].includes(input)) return 'business_seller';
  return 'buyer';
}

export default function RegisterPage({ sellerPortal = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();

  const initialType = sellerPortal ? 'business_seller' : normalizeAccountType(searchParams.get('type'));
  const invitationToken = sellerPortal ? (searchParams.get('invite') ?? '') : '';
  const initialCompany = !sellerPortal && initialType === 'business_seller'
    ? normalizeSellerCompany(searchParams.get('company'))
    : '';

  const [form, setForm] = useState({
    accountType: initialType,
    companySlug: initialCompany,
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
    // TrustNest's seller onboarding defaults to PHP. Keep registration aligned
    // with that flow so a new seller has a valid payout currency immediately.
    preferredCurrency: 'PHP',
  });

  const [currentStep, setCurrentStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const steps = useMemo(
    () => BUSINESS_STEPS,
    []
  );

  const isBuyer = form.accountType === 'buyer';
  const isInvitationRegistration = sellerPortal && Boolean(invitationToken);
  const selectedCompany = sellerPortal ? null : getSellerCompany(form.companySlug);
  const totalSteps = isBuyer || isInvitationRegistration ? 1 : steps.length;

  function resetStepWhenTypeChanges(nextType) {
    const normalized = normalizeAccountType(nextType);
    setForm((prev) => ({
      ...prev,
      accountType: normalized,
      companySlug: normalized === 'buyer' ? '' : prev.companySlug,
    }));
    setCurrentStep(1);
    setError('');
    setInfo('');
    navigate(normalized === 'buyer' ? '/register?type=buyer' : '/register?type=business_seller', { replace: true });
  }

  function chooseCompany(companySlug) {
    setForm((prev) => ({ ...prev, accountType: 'business_seller', companySlug }));
    setCurrentStep(1);
    setError('');
    setInfo('');
    navigate(
      companySlug ? `/register?type=business_seller&company=${companySlug}` : '/register?type=business_seller',
      { replace: true }
    );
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

  function validateSellerStep(step) {
    if (step === 1) return validateCore();
    if (isInvitationRegistration) return '';
    if (step === 2) {
      if (!form.businessType.trim()) return 'Business type is required.';
      if (!form.storeName.trim()) return 'Store or brand name is required.';
      if (!form.businessAddress.trim()) return 'Business address is required.';
      if (!form.businessCity.trim()) return 'Business city is required.';
      if (!form.businessCountry.trim()) return 'Business country is required.';
      return '';
    }
    if (step === 3) {
      const hasVerificationNumber = [
        form.governmentIdNumber,
        form.businessRegistrationNumber,
        form.taxIdentificationNumber,
      ].some((value) => String(value ?? '').trim());

      if (!hasVerificationNumber) {
        return 'Provide at least one verification number to continue.';
      }
      return '';
    }
    if (step === 4) {
      if (!form.payoutMethod.trim()) return 'Payout method is required.';
      if (!form.payoutAccount.trim()) return 'Payout account details are required.';
      if (!form.preferredCurrency.trim()) return 'Preferred currency is required.';
    }
    return '';
  }

  function handleNextStep() {
    const stepError = isBuyer ? validateCore() : validateSellerStep(currentStep);
    if (stepError) {
      setError(stepError);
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

  async function handleSubmit(event) {
    event.preventDefault();

    if (isBuyer) {
      const coreError = validateCore();
      if (coreError) {
        setError(coreError);
        return;
      }
    } else {
      for (let step = 1; step <= totalSteps; step += 1) {
        const stepError = validateSellerStep(step);
        if (stepError) {
          setError(stepError);
          setCurrentStep(step);
          return;
        }
      }
    }

    if (!isBuyer && !sellerPortal && !selectedCompany) {
      setError('Please choose your company before creating a seller account.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setInfo('');

      const optionalValue = (value) => {
        const trimmed = String(value ?? '').trim();
        return trimmed || null;
      };

      const payload = {
        accountType: form.accountType,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,

        businessType: optionalValue(form.businessType),
        // A company seller's store identity must follow the confirmed company.
        // Keep the company fields in the request as well so the API does not
        // lose the company context when the registration flow changes.
        portal: sellerPortal ? 'seller' : undefined,
        sellerInvitationToken: invitationToken || undefined,
        storeName: optionalValue(selectedCompany?.name) ?? optionalValue(form.storeName),
        sellerCompanySlug: selectedCompany?.slug ?? null,
        sellerCompanyName: selectedCompany?.name ?? null,
        businessAddress: optionalValue(form.businessAddress),
        businessCity: optionalValue(form.businessCity),
        businessCountry: optionalValue(form.businessCountry),
        governmentIdNumber: optionalValue(form.governmentIdNumber),
        businessRegistrationNumber: optionalValue(form.businessRegistrationNumber),
        taxIdentificationNumber: optionalValue(form.taxIdentificationNumber),
        payoutMethod: optionalValue(form.payoutMethod),
        payoutAccount: optionalValue(form.payoutAccount),
        preferredCurrency: optionalValue(form.preferredCurrency)?.toUpperCase(),
      };

      await register(payload);

      if (form.accountType === 'buyer') {
        navigate('/buyer/dashboard', { replace: true });
        return;
      }
      navigate(isInvitationRegistration ? '/seller/dashboard' : '/seller/onboarding', { replace: true });
    } catch (err) {
      setError(err.message ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const title = isBuyer
    ? 'Create Buyer Account'
    : sellerPortal
      ? 'Create Seller Account'
      : selectedCompany
      ? `Register for ${selectedCompany.name}`
      : 'Register as Company Seller';

  const subtitle = isBuyer
    ? 'Minimal details required to start shopping on TrustNest.'
    : sellerPortal
      ? (invitationToken
        ? 'Join your invited company team after your company email is verified.'
        : 'Create a business seller account and manage your company from the Seller Portal.')
      : selectedCompany
      ? 'Use the same seller registration steps after confirming the company where you are employed.'
      : 'Choose the company where you are employed before creating a seller account.';
  const loginPortal = form.accountType === 'business_seller' ? 'seller' : 'buyer';
  const loginHref = sellerPortal
    ? '/seller/login'
    : selectedCompany
    ? `/login?portal=${loginPortal}&company=${selectedCompany.slug}`
    : `/login?portal=${loginPortal}`;

  if (!sellerPortal && !isBuyer && !selectedCompany) {
    return (
      <div className="max-w-4xl mx-auto">
        <article className="glass rounded-2xl p-6 md:p-7">
          <h1 className="text-3xl font-display font-bold mb-2">Choose Company</h1>
          <p className="text-slate-muted mb-6">
            Select the company you are employed with to continue seller registration.
          </p>

          <Select
            label="Account Type"
            value={form.accountType}
            onChange={(event) => resetStepWhenTypeChanges(event.target.value)}
            wrapClass="mb-5"
          >
            {ACCOUNT_TYPES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </Select>

          <div className="grid gap-3 md:grid-cols-3">
            {SELLER_COMPANIES.map((company) => (
              <div
                key={company.slug}
                className="flex h-full flex-col rounded-xl border border-gray-200 bg-gray-50 p-4 transition-colors">
                <p className="font-display font-semibold text-lg leading-snug md:min-h-[3.25rem]">{company.name}</p>
                <p className="text-xs uppercase tracking-wide text-slate-dim mb-3 md:min-h-[2rem]">{company.category}</p>
                <p className="text-sm text-slate-muted mb-5">{company.blurb}</p>

                <button
                  type="button"
                  onClick={() => chooseCompany(company.slug)}
                  className="mt-auto inline-flex w-fit items-center rounded-lg bg-orange-400 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500 transition-all"
                >
                  Continue
                </button>
              </div>
            ))}
          </div>

          <p className="text-sm text-slate-muted mt-5 text-center">
            Already have an account?{' '}
            <Link to="/seller/login" className="text-gold-500 hover:text-gold-600">
              Sign in
            </Link>
          </p>
        </article>
      </div>
    );
  }

  return (
    <div className={`max-w-3xl mx-auto ${sellerPortal ? 'seller-auth-registration-page' : ''}`}>
      <article className={`glass rounded-2xl p-6 md:p-7 ${sellerPortal ? 'seller-auth-card seller-auth-card--wide' : ''}`}>
        {sellerPortal && <p className="seller-auth-card__eyebrow">Seller Portal</p>}
        <h1 className="text-3xl font-display font-bold mb-2">{title}</h1>
        <p className="text-slate-muted mb-6">{subtitle}</p>

        {(error || info) && (
          <div
            className={`rounded-lg px-3 py-2 text-sm mb-4 border ${error
                ? 'border-red-200 bg-red-50 text-red-600'
                : 'border-blue-200 bg-blue-50 text-blue-700'
              }`}
          >
            {error || info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!sellerPortal ? (
            <>
              <Select
                label="Account Type"
                value={form.accountType}
                onChange={(event) => resetStepWhenTypeChanges(event.target.value)}
              >
                {ACCOUNT_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </Select>

              <p className="text-xs text-slate-dim -mt-2">
                Buyer and business seller registration are available now.
              </p>
            </>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Seller Portal registration creates your business workspace. Business verification is still required before listing products.
            </div>
          )}

          {selectedCompany && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-slate-dim">Confirmed company</p>
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="font-medium">{selectedCompany.name}</p>
                <button
                  type="button"
                  onClick={() => chooseCompany('')}
                  className="text-xs text-gold-500 hover:text-gold-600"
                >
                  Change company
                </button>
              </div>
            </div>
          )}

          {!isBuyer && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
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
                  required
                  value={form.businessType}
                  onChange={(event) => setForm((prev) => ({ ...prev, businessType: event.target.value }))}
                >
                  <option value="">Select business type</option>
                  <option value="individual">Individual</option>
                  <option value="company">Company</option>
                </Select>
                <Input
                  label="Store / Brand Name"
                  required
                  value={form.storeName}
                  onChange={(event) => setForm((prev) => ({ ...prev, storeName: event.target.value }))}
                />
              </div>
              <Input
                label="Business Address"
                required
                value={form.businessAddress}
                onChange={(event) => setForm((prev) => ({ ...prev, businessAddress: event.target.value }))}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label="Business City"
                  required
                  value={form.businessCity}
                  onChange={(event) => setForm((prev) => ({ ...prev, businessCity: event.target.value }))}
                />
                <Input
                  label="Business Country"
                  required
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
                  required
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
                  required
                  value={form.preferredCurrency}
                  onChange={(event) => setForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))}
                />
              </div>
              <Input
                label="Bank / Processor Account Details"
                required
                value={form.payoutAccount}
                onChange={(event) => setForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
              />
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

            {(isBuyer || currentStep === totalSteps) && (
              <Button type="submit" loading={submitting}>
                {isBuyer ? 'Create Buyer Account' : 'Create Seller Account'}
              </Button>
            )}
          </div>
        </form>

        <p className="text-sm text-slate-muted mt-5 text-center">
          Already have an account?{' '}
          <Link to={loginHref} className="text-gold-500 hover:text-gold-600">
            Sign in
          </Link>
        </p>
      </article>
    </div>
  );
}
