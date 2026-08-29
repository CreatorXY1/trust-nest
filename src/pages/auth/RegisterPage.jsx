import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';

const ACCOUNT_TYPES = [
  { value: 'buyer', label: 'Buyer' },
  { value: 'business_seller', label: 'Business Seller' },
];

function normalizeAccountType(value) {
  return ['seller', 'business', 'business_seller', 'business-seller'].includes(String(value ?? '').trim().toLowerCase())
    ? 'business_seller'
    : 'buyer';
}

function fieldValue(value) {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

export default function RegisterPage({ sellerPortal = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();
  const invitationToken = sellerPortal ? (searchParams.get('invite') ?? '') : '';
  const [form, setForm] = useState({
    accountType: sellerPortal ? 'business_seller' : normalizeAccountType(searchParams.get('type')),
    firstName: '',
    middleName: '',
    lastName: '',
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const isSeller = form.accountType === 'business_seller';
  const isInvitationRegistration = isSeller && Boolean(invitationToken);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function changeAccountType(value) {
    const accountType = normalizeAccountType(value);
    setForm((previous) => ({ ...previous, accountType }));
    setError('');
    navigate(accountType === 'buyer' ? '/register?type=buyer' : '/register?type=business_seller', { replace: true });
  }

  function validate() {
    if (isSeller) {
      if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || !form.phone.trim()) {
        return 'First Name, Last Name, Email Address, and Phone Number are required.';
      }
    } else if (!form.name.trim() || !form.email.trim()) {
      return 'Name and email are required.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Please enter a valid email address.';
    if (form.password.length < 8 || (isSeller && (!/[a-z]/.test(form.password) || !/[A-Z]/.test(form.password) || !/[0-9]/.test(form.password) || !/[^A-Za-z0-9]/.test(form.password)))) {
      return isSeller
        ? 'Password must contain at least 8 characters with upper-case, lower-case, symbol, and number.'
        : 'Password must be at least 8 characters.';
    }
    if (form.password !== form.confirmPassword) return 'Password confirmation does not match.';
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setInfo('');
      const accountName = isSeller
        ? [form.firstName, form.middleName, form.lastName].map(fieldValue).filter(Boolean).join(' ')
        : form.name.trim();
      await register({
        accountType: form.accountType,
        name: accountName,
        firstName: fieldValue(form.firstName),
        middleName: fieldValue(form.middleName),
        lastName: fieldValue(form.lastName),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
        portal: isSeller ? 'seller' : undefined,
        sellerInvitationToken: invitationToken || undefined,
      });
      if (isSeller) {
        navigate(isInvitationRegistration ? '/seller/dashboard' : '/seller/onboarding?step=2', { replace: true });
      } else {
        navigate('/buyer/dashboard', { replace: true });
      }
    } catch (submissionError) {
      setError(submissionError.message ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const title = isSeller ? 'Create Seller Account' : 'Create Buyer Account';
  const subtitle = isSeller
    ? isInvitationRegistration
      ? 'Join your invited business team after your account is verified.'
      : 'Create your account first. Business identity, authority, compliance, and payout setup follow in four more steps.'
    : 'Minimal details required to start shopping on TrustNest.';

  return (
    <div className={`max-w-3xl mx-auto ${sellerPortal ? 'seller-auth-registration-page' : ''}`}>
      <article className={`glass rounded-2xl p-6 md:p-7 ${sellerPortal ? 'seller-auth-card seller-auth-card--wide' : ''}`}>
        {sellerPortal && <p className="seller-auth-card__eyebrow">Seller Portal</p>}
        <h1 className="text-3xl font-display font-bold mb-2">{title}</h1>
        <p className="text-slate-muted mb-6">{subtitle}</p>

        {(error || info) && (
          <div className={`rounded-lg px-3 py-2 text-sm mb-4 border ${error ? 'border-red-200 bg-red-50 text-red-600' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
            {error || info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!sellerPortal && (
            <Select label="Account Type" value={form.accountType} onChange={(event) => changeAccountType(event.target.value)}>
              {ACCOUNT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          )}

          {isSeller && (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                <strong className="font-semibold text-inherit">Step 1 of 5 — Account Setup.</strong> TrustNest currently supports verified businesses operating in Davao City, Philippines. Completion does not immediately approve selling.
              </div>
              <div className="grid grid-cols-5 gap-1" aria-label="Seller registration progress">
                {[
                  { label: 'Account', color: 'bg-red-600' },
                  { label: 'Business', color: 'bg-red-400' },
                  { label: 'Authority', color: 'bg-red-300' },
                  { label: 'Verify', color: 'bg-red-200' },
                  { label: 'Payout', color: 'bg-red-100' },
                ].map((step, index) => {
                  const currentStep = 1;
                  const isCompleted = index < currentStep;

                  return (
                    <div
                      key={step.label}
                      className={`h-2 rounded-sm ${isCompleted ? step.color : 'bg-slate-200'}`}
                      title={`Step ${index + 1} of 5: ${step.label}`}
                    />
                  );
                })}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Input label="First Name" required autoComplete="given-name" value={form.firstName} onChange={(event) => update('firstName', event.target.value)} />
                <Input label="Middle Name" helper="Optional" autoComplete="additional-name" value={form.middleName} onChange={(event) => update('middleName', event.target.value)} />
                <Input label="Last Name" required autoComplete="family-name" value={form.lastName} onChange={(event) => update('lastName', event.target.value)} />
              </div>
            </>
          )}

          {!isSeller && (
            <Input label="Full Name" required autoComplete="name" value={form.name} onChange={(event) => update('name', event.target.value)} />
          )}

          <Input type="email" label="Email Address" required autoComplete="email" value={form.email} onChange={(event) => update('email', event.target.value)} />
          <Input label="Phone Number" required={isSeller} autoComplete="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} helper={isSeller ? 'Verification status is tracked separately until the phone is verified.' : undefined} />
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              type="password"
              label="Password"
              required
              autoComplete="new-password"
              helper={isSeller ? 'The password must contain at least 8 characters with upper-case, lower-case, symbol, and number.' : 'Minimum 8 characters.'}
              helperClassName={isSeller ? 'text-emerald-600' : ''}
              value={form.password}
              onChange={(event) => update('password', event.target.value)}
            />
            <Input type="password" label="Confirm Password" required autoComplete="new-password" value={form.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} />
          </div>

          {isSeller && <p className="text-xs text-slate-dim">After account creation, you will identify your business, prove your authority, submit evidence for review, and configure a verified PHP payout method.</p>}

          <Button type="submit" loading={submitting} fullWidth>
            {isSeller ? (isInvitationRegistration ? 'Join Business Team' : 'Create Account & Continue') : 'Create Account'}
          </Button>
        </form>

        <p className="text-sm text-slate-muted mt-5 text-center">
          Already have an account?{' '}
          <Link to={isSeller ? '/seller/login' : '/login'} className="text-gold-500 hover:text-gold-600">Sign in</Link>
        </p>
      </article>
    </div>
  );
}
