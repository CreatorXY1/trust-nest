import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../services/api';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import BrandLogo from '../../components/layout/BrandLogo';
import { ArrowRight, LockKeyhole, Mail, Phone, UserRound } from 'lucide-react';
import './buyer-registration.css';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

const ACCOUNT_TYPES = [
  { value: 'buyer', label: 'Buyer' },
];

function normalizeAccountType() {
  return 'buyer';
}

function fieldValue(value) {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

export default function RegisterPage({ sellerPortal = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { register, verifyOtp, resendOtp } = useAuth();
  const invitationToken = sellerPortal ? (searchParams.get('invite') ?? '') : '';
  const googleTicket = searchParams.get('googleTicket') ?? '';

  // Determine if the user should return to Store Hub registration after account creation.
  const redirectAfterRegister = location.state?.from === '/store-hub/register-business'
    || searchParams.get('redirect') === '/store-hub/register-business'
    ? '/store-hub/register-business'
    : null;

  const [form, setForm] = useState({
    accountType: sellerPortal ? 'business_seller' : normalizeAccountType(),
    firstName: '',
    middleName: '',
    lastName: '',
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [otpState, setOtpState] = useState({
    isOpen: false,
    otpSessionId: '',
    maskedEmail: '',
    expiresIn: OTP_EXPIRES_IN_SECONDS,
  });
  const [googleContextLoading, setGoogleContextLoading] = useState(Boolean(googleTicket));
  const [isGoogleVerified, setIsGoogleVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const isSeller = form.accountType === 'business_seller';
  const isInvitationRegistration = isSeller && Boolean(invitationToken);

  // Fetch Google registration context if googleTicket is present
  useEffect(() => {
    if (!googleTicket) return;

    let isMounted = true;
    authAPI.getGoogleRegistrationContext(googleTicket)
      .then((data) => {
        if (!isMounted) return;
        setIsGoogleVerified(true);
        setForm((prev) => {
          const nameParts = (data.name || '').trim().split(/\s+/);
          const firstName = nameParts[0] || '';
          const lastName = nameParts.slice(1).join(' ') || '';
          return {
            ...prev,
            email: data.email || prev.email,
            name: data.name || prev.name,
            firstName: prev.firstName || firstName,
            lastName: prev.lastName || lastName,
          };
        });
        setInfo('Verified Google Account connected. Please set a secure password to complete registration.');
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'The Google registration session has expired. Please sign in with Google again.');
      })
      .finally(() => {
        if (isMounted) setGoogleContextLoading(false);
      });

    return () => { isMounted = false; };
  }, [googleTicket]);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function changeAccountType(value) {
    const accountType = normalizeAccountType(value);
    setForm((previous) => ({ ...previous, accountType }));
    setError('');
    navigate(accountType === 'buyer' ? '/register?type=buyer' : '/register?type=business_seller', { replace: true });
  }

  // Password rules validation
  const pwd = form.password;
  const passwordRules = [
    { label: 'More than 8 characters (min. 9)', valid: pwd.length > 8 },
    { label: 'At least 1 uppercase letter (A-Z)', valid: /[A-Z]/.test(pwd) },
    { label: 'At least 1 lowercase letter (a-z)', valid: /[a-z]/.test(pwd) },
    { label: 'At least 1 number (0-9)', valid: /[0-9]/.test(pwd) },
    { label: 'At least 1 symbol or special character', valid: /[^A-Za-z0-9]/.test(pwd) },
  ];
  const isPasswordValid = passwordRules.every((r) => r.valid);

  function validate() {
    if (isSeller) {
      if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || !form.phone.trim()) {
        return 'First Name, Last Name, Email Address, and Phone Number are required.';
      }
    } else if (!form.name.trim() || !form.email.trim()) {
      return 'Name and email are required.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Please enter a valid email address.';
    if (!isPasswordValid) {
      return 'Password does not meet the security requirements. It must contain more than 8 characters, uppercase, lowercase, number, and symbol.';
    }
    if (form.password !== form.confirmPassword) return 'Password confirmation does not match.';
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!isSeller && !termsAccepted) {
      setError('Please accept the Terms and Conditions to continue.');
      return;
    }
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

      const res = await register({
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
        googleTicket: googleTicket || undefined,
      });

      if (res?.otpRequired) {
        setOtpState({
          isOpen: true,
          otpSessionId: res.otpSessionId,
          maskedEmail: res.maskedEmail,
          expiresIn: res.expiresIn || OTP_EXPIRES_IN_SECONDS,
        });
        return;
      }

      if (isSeller) {
        navigate(isInvitationRegistration ? '/seller/dashboard' : '/seller/onboarding?step=2', { replace: true });
      } else if (redirectAfterRegister) {
        navigate(redirectAfterRegister, { replace: true });
      } else {
        navigate('/buyer/dashboard', { replace: true });
      }
    } catch (submissionError) {
      setError(submissionError.message ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpVerify({ otpSessionId, code }) {
    await verifyOtp({ otpSessionId, code });
    setOtpState((prev) => ({ ...prev, isOpen: false }));

    if (isSeller) {
      navigate(isInvitationRegistration ? '/seller/dashboard' : '/seller/onboarding?step=2', { replace: true });
    } else if (redirectAfterRegister) {
      navigate(redirectAfterRegister, { replace: true });
    } else {
      navigate('/buyer/dashboard', { replace: true });
    }
  }

  const title = isSeller ? 'Create Seller Account' : 'Create Buyer Account';
  const subtitle = isSeller
    ? isInvitationRegistration
      ? 'Join your invited business team after your account is verified.'
      : 'Create your account first. Business identity, authority, compliance, and payout setup follow in four more steps.'
    : 'Minimal details required to start shopping on Home Essential & Tools Portal.';

  if (!isSeller) {
    return (
      <>
        <OtpVerificationModal
          isOpen={otpState.isOpen}
          onClose={() => setOtpState((prev) => ({ ...prev, isOpen: false }))}
          otpSessionId={otpState.otpSessionId}
          maskedEmail={otpState.maskedEmail}
          expiresIn={otpState.expiresIn}
          onVerify={handleOtpVerify}
          onResend={resendOtp}
          title="Verify Your Email to Complete Registration"
          subtitle="We sent a 6-digit verification code to your email. Enter it below to activate your account."
        />
        <div className="buyer-signup">
          <BrandLogo
            to="/"
            className="buyer-signup__brand"
            imageSrc="/trustnest-logo-icon.png"
            imageClassName="buyer-signup__brand-icon"
            imageStyle={{ background: '#fff8ee', border: '1px solid #fff0db', boxShadow: '0 3px 14px rgba(31, 21, 12, .26)' }}
            nameClassName="buyer-signup__brand-name"
            nameStyle={{}}
            subtitle="BUYER PORTAL"
            subtitleClassName="buyer-signup__brand-caption"
            logoAlt="Home Essential & Tools Portal"
          />

          <div className="buyer-signup__layout">
            <section className="buyer-signup__intro" aria-labelledby="buyer-signup-promo-title">
              <h2 id="buyer-signup-promo-title">Don’t Have An Account?</h2>
              <p>Register to access all the features of our service.<br className="buyer-signup__desktop-break" /> Manage your business in one place. It’s free!</p>
            </section>

            <section className="buyer-signup__card" aria-labelledby="buyer-signup-title">
              <h1 id="buyer-signup-title">Sign Up</h1>
              {isGoogleVerified && (
                <div className="buyer-signup__notice buyer-signup__notice--success" role="status">
                  Verified Google Account (<strong>{form.email}</strong>). Complete setup below.
                </div>
              )}
              {(error || info) && !isGoogleVerified && (
                <div className={`buyer-signup__notice ${error ? 'buyer-signup__notice--error' : 'buyer-signup__notice--info'}`} role={error ? 'alert' : 'status'}>
                  {error || info}
                </div>
              )}

              <form className="buyer-signup__form" onSubmit={handleSubmit} noValidate>
                <Input
                  label="Full Name"
                  required
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                  placeholder="Enter your full name"
                  prefix={<UserRound aria-hidden="true" />}
                />
                <Input
                  type="email"
                  label="Email Address"
                  required
                  autoComplete="email"
                  value={form.email}
                  disabled={Boolean(googleTicket)}
                  onChange={(event) => update('email', event.target.value)}
                  placeholder="Enter your email address"
                  prefix={<Mail aria-hidden="true" />}
                  helper={googleTicket ? 'Email is locked to the verified Google account.' : undefined}
                />
                <Input
                  label="Phone Number"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(event) => update('phone', event.target.value)}
                  placeholder="Enter your phone number"
                  prefix={<Phone aria-hidden="true" />}
                />
                <div className="buyer-signup__passwords">
                  <Input
                    type="password"
                    label="Password"
                    required
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(event) => update('password', event.target.value)}
                    placeholder="Create a password"
                    prefix={<LockKeyhole aria-hidden="true" />}
                  />
                  <Input
                    type="password"
                    label="Confirm Password"
                    required
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={(event) => update('confirmPassword', event.target.value)}
                    placeholder="Confirm your password"
                    prefix={<LockKeyhole aria-hidden="true" />}
                  />
                </div>

                <div className="buyer-signup__requirements" aria-live="polite">
                  <p>Password requirements</p>
                  <ul>
                    {passwordRules.map((rule) => (
                      <li key={rule.label} className={rule.valid ? 'is-valid' : ''}>
                        <span aria-hidden="true">{rule.valid ? '✓' : '○'}</span>{rule.label}
                      </li>
                    ))}
                  </ul>
                </div>

                <label className="buyer-signup__terms">
                  <input
                    type="checkbox"
                    required
                    checked={termsAccepted}
                    onChange={(event) => setTermsAccepted(event.target.checked)}
                  />
                  <span>I agree to the <a href="https://trustnest.me/terms-and-conditions" target="_blank" rel="noreferrer">Terms and Conditions</a> of service.</span>
                </label>

                <div className="buyer-signup__actions">
                  <Button type="submit" loading={submitting || googleContextLoading} disabled={!termsAccepted} className="buyer-signup__submit" aria-label="Create account — Sign Up">
                    Sign Up <ArrowRight aria-hidden="true" size={19} />
                  </Button>
                  <Link to="/login?portal=buyer" className="buyer-signup__login-link">Have An Account?</Link>
                </div>
              </form>

              <div className="buyer-signup__divider"><span>Or continue with</span></div>
              <GoogleSignInButton
                portal="buyer"
                disabled={submitting || googleContextLoading}
                fullWidth
                className="buyer-signup__google-button"
              />
            </section>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <OtpVerificationModal
        isOpen={otpState.isOpen}
        onClose={() => setOtpState((prev) => ({ ...prev, isOpen: false }))}
        otpSessionId={otpState.otpSessionId}
        maskedEmail={otpState.maskedEmail}
        expiresIn={otpState.expiresIn}
        onVerify={handleOtpVerify}
        onResend={resendOtp}
        title="Verify Your Email to Complete Registration"
        subtitle="We sent a 6-digit verification code to your email. Enter it below to activate your account."
      />

      <div className={`max-w-3xl mx-auto ${sellerPortal ? 'seller-auth-registration-page' : ''}`}>
        <article className={`glass rounded-2xl p-6 md:p-7 ${sellerPortal ? 'seller-auth-card seller-auth-card--wide' : ''}`}>
          {sellerPortal && <p className="seller-auth-card__eyebrow">Seller Portal</p>}
          <h1 className="text-3xl font-display font-bold mb-2">{title}</h1>
          <p className="text-slate-muted mb-6">{subtitle}</p>

          {isGoogleVerified && (
            <div className="flex items-center gap-2.5 p-3.5 mb-4 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-sm">
              <svg className="w-5 h-5 text-sky-600 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
              </svg>
              <span>Verified Google Account (<strong className="font-semibold">{form.email}</strong>). Complete setup below.</span>
            </div>
          )}

          {(error || info) && !isGoogleVerified && (
            <div className={`rounded-lg px-3 py-2 text-sm mb-4 border ${error ? 'border-red-200 bg-red-50 text-red-600' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
              {error || info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!sellerPortal && !googleTicket && (
              <Select label="Account Type" value={form.accountType} onChange={(event) => changeAccountType(event.target.value)}>
                {ACCOUNT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </Select>
            )}

            {isSeller && (
              <>
                <div className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                  <strong className="font-semibold text-inherit">Step 1 of 5 — Account Setup.</strong> Home Essential & Tools Portal currently supports verified businesses operating in Davao City, Philippines. Completion does not immediately approve selling.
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

            <Input
              type="email"
              label="Email Address"
              required
              autoComplete="email"
              value={form.email}
              disabled={Boolean(googleTicket)}
              onChange={(event) => update('email', event.target.value)}
              helper={googleTicket ? 'Email is locked to the verified Google account.' : undefined}
            />
            <Input label="Phone Number" required={isSeller} autoComplete="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} helper={isSeller ? 'Verification status is tracked separately until the phone is verified.' : undefined} />

            <div className="grid gap-3 md:grid-cols-2">
              <Input
                type="password"
                label="Password"
                required
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
              />
              <Input
                type="password"
                label="Confirm Password"
                required
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={(event) => update('confirmPassword', event.target.value)}
              />
            </div>

            {/* Live Password Requirements Checklist */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Password Requirements</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {passwordRules.map((rule, idx) => (
                  <div key={idx} className={`flex items-center gap-2 ${rule.valid ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                    <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold ${rule.valid ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600' : 'bg-slate-200 dark:bg-slate-800 text-slate-400'}`}>
                      {rule.valid ? '✓' : '○'}
                    </span>
                    <span>{rule.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {isSeller && <p className="text-xs text-slate-dim">After account creation, you will identify your business, prove your authority, submit evidence for review, and configure a verified PHP payout method.</p>}

            <Button type="submit" loading={submitting || googleContextLoading} fullWidth>
              {isSeller ? (isInvitationRegistration ? 'Join Business Team' : 'Create Account & Continue') : 'Create Account'}
            </Button>
          </form>

          <p className="text-sm text-slate-muted mt-5 text-center">
            Already have an account?{' '}
            <Link to={isSeller ? '/seller/login' : '/login'} className="text-gold-500 hover:text-gold-600">Sign in</Link>
          </p>
        </article>
      </div>
    </>
  );
}
