import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { authAPI } from '../../services/api';
import BrandLogo from '../../components/layout/BrandLogo';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

// ── Stepper definition ───────────────────────────────────────────────────────
const STEPS = [
  { number: 1, title: 'Account Setup', short: 'Account' },
  { number: 2, title: 'Business Identity', short: 'Business' },
  { number: 3, title: 'Ownership & Authorization', short: 'Ownership' },
  { number: 4, title: 'Verification & Compliance', short: 'Compliance' },
  { number: 5, title: 'Payout Setup', short: 'Payout' },
];

// ── Initial form states ─────────────────────────────────────────────────────
const initialAccountForm = {
  firstName: '',
  middleName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
};

const initialBusinessForm = {
  storeBrandName: '',
  legalBusinessName: '',
  businessType: '',
  businessAddress: '',
  barangay: '',
  city: 'Davao City',
  region: 'Davao del Sur',
  postalCode: '',
  country: 'Philippines',
  businessContactNumber: '',
  businessEmail: '',
  websiteSocial: '',
};

const initialOwnershipForm = {
  isOwner: true,
  role: 'OWNER',
  ownerRepresentativeName: '',
  ownerIdNumber: '',
  contactNumber: '',
  authorizationType: '',
  beneficialOwners: [],
};

const initialComplianceForm = {
  governmentIdType: 'Philippine Passport',
  governmentIdNumber: '',
  registrationType: 'DTI',
  registrationNumber: '',
  taxIdentificationNumber: '',
  taxNotApplicable: false,
  proofOfAddressType: 'Utility Bill',
};

const initialPayoutForm = {
  method: 'BANK_ACCOUNT',
  currency: 'PHP',
  accountHolderName: '',
  provider: '',
  accountIdentifier: '',
};

// ── Utility helpers ─────────────────────────────────────────────────────────

function isEmailVerified(user) {
  if (!user) return false;
  return Boolean(user.email_verified_at) || user.email_verification_status === 'VERIFIED';
}

function mapApiError(err) {
  const status = err?.status;
  const msg = err?.message ?? 'An unexpected error occurred. Please try again.';
  if (status === 400) return `Validation error: ${msg}`;
  if (status === 403) return 'Your TrustNest account email must be verified before registering a business. Please verify your email and try again.';
  if (status === 409) {
    return (msg.includes('relationship') || msg.includes('already'))
      ? 'This account already has an active Store Hub business relationship. You cannot register an additional business.'
      : `Registration conflict: ${msg}`;
  }
  if (status === 429) return 'Too many registration attempts. Please wait an hour before trying again.';
  if (status === 503) return 'Store Hub business registration is temporarily undergoing maintenance. Please try again shortly.';
  return msg;
}

function workspacePathForContext(ctx) {
  if (ctx?.interface === 'manager') return '/manager';
  if (ctx?.interface === 'seller') return '/seller/dashboard';
  if (ctx?.interface === 'delivery') return '/delivery';
  return '/store-hub/status';
}

function roleLabel(ctx) {
  if (ctx?.interface === 'manager') return 'Manager';
  if (ctx?.interface === 'seller') return 'Seller';
  if (ctx?.interface === 'delivery') return 'Delivery Worker';
  return 'member';
}

// ── Page Shell Component ────────────────────────────────────────────────────

function PageShell({ children, isDark }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: isDark
          ? 'linear-gradient(145deg, #090e17 0%, #0f172a 45%, #0d2822 100%)'
          : 'linear-gradient(145deg, #f8fafc 0%, #f1f5f9 50%, #ecfdf5 100%)',
        color: isDark ? '#f8fafc' : '#0f172a',
        transition: 'background 0.2s, color 0.2s',
      }}
    >
      <style>{`
        @keyframes sh-spin { to { transform: rotate(360deg); } }
        .sh-input:focus { border-color: #10b981 !important; box-shadow: 0 0 0 2px rgba(16,185,129,0.2) !important; }
        @media (max-width: 640px) {
          .sh-stepper-item span.sh-step-title { display: none; }
          .sh-grid-2 { grid-template-columns: 1fr !important; }
          .sh-grid-3 { grid-template-columns: 1fr !important; }
          .sh-grid-4 { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <header
        style={{
          borderBottom: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
          padding: '0 24px',
          background: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div
          style={{
            maxWidth: 960,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: 64,
          }}
        >
          <BrandLogo
            to="/"
            subtitle="Store Hub"
            imageClassName="h-9 w-9 rounded-xl"
            nameClassName="font-display font-bold text-lg"
            nameStyle={{ color: isDark ? '#f8fafc' : '#0f172a' }}
            subtitleClassName="text-xs font-semibold tracking-wider uppercase"
            subtitleStyle={{ color: '#10b981' }}
            textWrapperClassName="leading-tight"
          />
          <Link
            to="/store-hub/login"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: isDark ? '#94a3b8' : '#475569',
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: 8,
              border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1',
            }}
          >
            Already registered? <span style={{ color: '#10b981', fontWeight: 700 }}>Sign in →</span>
          </Link>
        </div>
      </header>

      <main style={{ maxWidth: 860, margin: '0 auto', padding: '32px 20px 80px' }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <p
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#10b981',
              marginBottom: 6,
            }}
          >
            STORE HUB · BUSINESS SHOP REGISTRATION
          </p>
          <h1
            style={{
              fontSize: 'clamp(24px, 4vw, 32px)',
              fontWeight: 800,
              color: isDark ? '#f8fafc' : '#0f172a',
              marginBottom: 8,
              lineHeight: 1.25,
            }}
          >
            Register Your Business Shop with TrustNest
          </h1>
          <p
            style={{
              fontSize: 14,
              color: isDark ? '#94a3b8' : '#475569',
              maxWidth: 640,
              margin: '0 auto',
              lineHeight: 1.5,
            }}
          >
            Complete the 5-step registration to establish your business shop in Davao City.
            The registrant becomes the business’s sole initial <strong>Manager</strong>.
          </p>
        </div>

        {children}
      </main>

      <footer
        style={{
          borderTop: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
          padding: '20px 24px',
          textAlign: 'center',
        }}
      >
        <p style={{ fontSize: 12, color: isDark ? '#64748b' : '#94a3b8' }}>
          TrustNest Store Hub · Business Registration Portal · Davao City, Davao del Sur, Philippines
        </p>
      </footer>
    </div>
  );
}

// ── Stepper Component ───────────────────────────────────────────────────────

function Stepper({ activeStep, onStepClick, completedSteps, isDark }) {
  return (
    <nav aria-label="Business registration steps" style={{ marginBottom: 28 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 8,
          background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
          padding: 12,
          borderRadius: 16,
          border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
        }}
      >
        {STEPS.map((step) => {
          const isDone = completedSteps.has(step.number);
          const isActive = activeStep === step.number;
          const isClickable = isDone || isActive;

          return (
            <button
              key={step.number}
              type="button"
              disabled={!isClickable}
              onClick={() => onStepClick(step.number)}
              className="sh-stepper-item"
              style={{
                background: isActive
                  ? (isDark ? 'rgba(16,185,129,0.15)' : '#ecfdf5')
                  : isDone
                    ? (isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc')
                    : 'transparent',
                border: isActive
                  ? '2px solid #10b981'
                  : isDone
                    ? (isDark ? '1px solid rgba(16,185,129,0.4)' : '1px solid #a7f3d0')
                    : (isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0'),
                borderRadius: 10,
                padding: '8px 10px',
                textAlign: 'left',
                cursor: isClickable ? 'pointer' : 'not-allowed',
                opacity: isClickable ? 1 : 0.45,
                transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    fontSize: 11,
                    fontWeight: 800,
                    background: isDone
                      ? '#10b981'
                      : isActive
                        ? '#059669'
                        : (isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'),
                    color: isDone || isActive ? '#ffffff' : (isDark ? '#94a3b8' : '#64748b'),
                  }}
                >
                  {isDone ? '✓' : step.number}
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: isActive
                      ? (isDark ? '#34d399' : '#059669')
                      : isDone
                        ? (isDark ? '#a7f3d0' : '#10b981')
                        : (isDark ? '#64748b' : '#94a3b8'),
                  }}
                >
                  Step {step.number}
                </span>
              </div>
              <div
                className="sh-step-title"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: isActive
                    ? (isDark ? '#f8fafc' : '#0f172a')
                    : isDone
                      ? (isDark ? '#cbd5e1' : '#334155')
                      : (isDark ? '#64748b' : '#94a3b8'),
                  marginTop: 3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {step.short}
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// ── Shared UI Primitives ────────────────────────────────────────────────────

function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        background: '#450a0a',
        border: '1px solid #b91c1c',
        borderRadius: 12,
        padding: '12px 16px',
        color: '#fca5a5',
        fontSize: 13,
        marginBottom: 20,
        lineHeight: 1.5,
      }}
    >
      ⚠️ {message}
    </div>
  );
}

function FieldGroup({ label, hint, required, children, isDark }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label
        style={{
          display: 'block',
          fontSize: 12,
          fontWeight: 700,
          color: isDark ? '#e2e8f0' : '#1e293b',
          marginBottom: 6,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
        }}
      >
        {label} {required && <span style={{ color: '#ef4444' }}>*</span>}
        {hint && (
          <span
            style={{
              fontWeight: 400,
              textTransform: 'none',
              letterSpacing: 0,
              marginLeft: 6,
              color: isDark ? '#94a3b8' : '#64748b',
            }}
          >
            ({hint})
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

function TextInput({ value, onChange, placeholder, maxLength, type = 'text', required, readOnly, disabled, isDark, id, autoComplete }) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const input = (
    <input
      id={id}
      type={isPassword && showPassword ? 'text' : type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      maxLength={maxLength}
      required={required}
      readOnly={readOnly}
      disabled={disabled}
      autoComplete={autoComplete}
      className="sh-input"
      style={{
        width: '100%',
        background: readOnly || disabled
          ? (isDark ? 'rgba(255,255,255,0.03)' : '#f1f5f9')
          : (isDark ? 'rgba(255,255,255,0.08)' : '#ffffff'),
        border: isDark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
        borderRadius: 10,
        padding: '10px 14px',
        paddingRight: isPassword ? 44 : 14,
        color: isDark ? '#f8fafc' : '#0f172a',
        fontSize: 14,
        outline: 'none',
        boxSizing: 'border-box',
        cursor: readOnly || disabled ? 'not-allowed' : 'text',
      }}
    />
  );

  if (!isPassword) return input;

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      {input}
      <button
        type="button"
        onClick={() => setShowPassword((current) => !current)}
        aria-label={showPassword ? 'Hide password' : 'Show password'}
        aria-pressed={showPassword}
        className="password-toggle"
        tabIndex={-1}
        style={{ color: isDark ? '#cbd5e1' : '#64748b' }}
      >
        <i className={`ti ${showPassword ? 'ti-eye-off' : 'ti-eye'}`} aria-hidden="true" />
      </button>
    </div>
  );
}

function SelectInput({ value, onChange, children, required, isDark, id }) {
  return (
    <select
      id={id}
      value={value}
      onChange={onChange}
      required={required}
      className="sh-input"
      style={{
        width: '100%',
        background: isDark ? '#1e293b' : '#ffffff',
        border: isDark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
        borderRadius: 10,
        padding: '10px 14px',
        color: isDark ? '#f8fafc' : '#0f172a',
        fontSize: 14,
        outline: 'none',
        boxSizing: 'border-box',
        cursor: 'pointer',
      }}
    >
      {children}
    </select>
  );
}

function SectionHead({ title, subtitle, isDark }) {
  return (
    <div
      style={{
        marginBottom: 16,
        paddingBottom: 8,
        borderBottom: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
      }}
    >
      <h3 style={{ fontSize: 14, fontWeight: 800, color: '#10b981', marginBottom: 2 }}>{title}</h3>
      {subtitle && <p style={{ fontSize: 12, color: isDark ? '#94a3b8' : '#64748b', margin: 0 }}>{subtitle}</p>}
    </div>
  );
}

function PrimaryButton({ onClick, type = 'button', disabled, busy, children, id }) {
  return (
    <button
      type={type}
      id={id}
      onClick={onClick}
      disabled={disabled || busy}
      style={{
        padding: '12px 24px',
        borderRadius: 12,
        background: (disabled || busy) ? '#064e3b' : '#059669',
        color: '#ffffff',
        fontSize: 14,
        fontWeight: 800,
        cursor: (disabled || busy) ? 'wait' : 'pointer',
        border: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        transition: 'all 0.15s',
        opacity: (disabled || busy) ? 0.7 : 1,
      }}
    >
      {busy && (
        <span
          style={{
            width: 14,
            height: 14,
            border: '2px solid rgba(255,255,255,0.3)',
            borderTopColor: '#fff',
            borderRadius: '50%',
            animation: 'sh-spin 0.7s linear infinite',
            display: 'inline-block',
          }}
        />
      )}
      {children}
    </button>
  );
}

function SecondaryButton({ onClick, type = 'button', disabled, children, id, isDark }) {
  return (
    <button
      type={type}
      id={id}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '12px 20px',
        borderRadius: 12,
        background: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
        color: isDark ? '#e2e8f0' : '#334155',
        fontSize: 14,
        fontWeight: 700,
        cursor: disabled ? 'not-allowed' : 'pointer',
        border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
      }}
    >
      {children}
    </button>
  );
}

// ── STEP 1: Account Setup ───────────────────────────────────────────────────

function Step1AccountSetup({
  isAuthenticated,
  user,
  accountForm,
  setAccountForm,
  onAccountCreated,
  onContinue,
  isDark,
}) {
  const { register, verifyOtp, resendOtp, refreshUser } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [otpState, setOtpState] = useState({
    isOpen: false,
    otpSessionId: '',
    maskedEmail: '',
    expiresIn: OTP_EXPIRES_IN_SECONDS,
  });

  const pwd = accountForm.password;
  const passwordRules = [
    { label: 'More than 8 characters (min. 9)', valid: pwd.length > 8 },
    { label: 'At least 1 uppercase letter (A-Z)', valid: /[A-Z]/.test(pwd) },
    { label: 'At least 1 lowercase letter (a-z)', valid: /[a-z]/.test(pwd) },
    { label: 'At least 1 number (0-9)', valid: /[0-9]/.test(pwd) },
    { label: 'At least 1 symbol / special character', valid: /[^A-Za-z0-9]/.test(pwd) },
  ];
  const isPasswordValid = passwordRules.every((r) => r.valid);

  function update(field, val) {
    setAccountForm((prev) => ({ ...prev, [field]: val }));
  }

  async function handleRegister(e) {
    e.preventDefault();
    if (!accountForm.firstName.trim() || !accountForm.lastName.trim()) {
      setError('First Name and Last Name are required.');
      return;
    }
    if (!accountForm.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountForm.email.trim())) {
      setError('A valid email address is required.');
      return;
    }
    if (!accountForm.phone.trim()) {
      setError('Contact Phone Number is required.');
      return;
    }
    if (!isPasswordValid) {
      setError('Password does not satisfy the security policy requirements.');
      return;
    }
    if (accountForm.password !== accountForm.confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const fullName = [accountForm.firstName, accountForm.middleName, accountForm.lastName]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ');

      const res = await register({
        accountType: 'buyer',
        portal: 'store_hub',
        name: fullName,
        firstName: accountForm.firstName.trim(),
        middleName: accountForm.middleName.trim() || null,
        lastName: accountForm.lastName.trim(),
        email: accountForm.email.trim().toLowerCase(),
        phone: accountForm.phone.trim(),
        password: accountForm.password,
        confirmPassword: accountForm.confirmPassword,
      });

      if (res?.otpRequired) {
        setOtpState({
          isOpen: true,
          otpSessionId: res.otpSessionId,
          maskedEmail: res.maskedEmail || accountForm.email,
          expiresIn: res.expiresIn || OTP_EXPIRES_IN_SECONDS,
        });
        return;
      }

      onAccountCreated();
    } catch (err) {
      setError(err?.message || 'Account registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpVerify({ otpSessionId, code }) {
    await verifyOtp({ otpSessionId, code });
    setOtpState((prev) => ({ ...prev, isOpen: false }));
    onAccountCreated();
  }

  async function handleResendEmail() {
    setResendingEmail(true);
    setError('');
    setEmailSent(false);
    try {
      await authAPI.requestEmailVerification();
      setEmailSent(true);
    } catch (err) {
      setError(err?.message || 'Could not send verification email.');
    } finally {
      setResendingEmail(false);
    }
  }

  async function handleRefreshUser() {
    setRefreshing(true);
    setError('');
    try {
      const updated = await refreshUser();
      if (!isEmailVerified(updated)) {
        setError('Email is still unverified. Please check your inbox and verify, then refresh again.');
      }
    } catch (err) {
      setError(err?.message || 'Could not refresh account status.');
    } finally {
      setRefreshing(false);
    }
  }

  // Case A: User is already authenticated
  if (isAuthenticated && user) {
    const verified = isEmailVerified(user);

    return (
      <div
        style={{
          background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
          borderRadius: 20,
          border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
          padding: '28px 24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <span style={{ fontSize: 28 }}>👤</span>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
              Step 1: Account Setup — Manager Identity
            </h2>
            <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
              Your authenticated identity will be bound as the prospective business’s sole initial Manager.
            </p>
          </div>
        </div>

        <ErrorBanner message={error} />

        <div
          style={{
            background: verified
              ? (isDark ? 'rgba(16,185,129,0.08)' : '#ecfdf5')
              : (isDark ? 'rgba(245,158,11,0.08)' : '#fffbeb'),
            border: verified
              ? (isDark ? '1px solid rgba(16,185,129,0.3)' : '1px solid #a7f3d0')
              : (isDark ? '1px solid rgba(245,158,11,0.3)' : '1px solid #fde68a'),
            borderRadius: 14,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: verified ? '#10b981' : '#f59e0b', margin: 0 }}>
                {verified ? '✓ Verified TrustNest Identity' : '⏳ Email Verification Pending'}
              </p>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: '4px 0 2px' }}>
                {user.name}
              </h3>
              <p style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#475569', margin: 0 }}>
                {user.email} {user.phone && `· ${user.phone}`}
              </p>
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: 20,
                background: verified ? '#059669' : '#d97706',
                color: '#ffffff',
              }}
            >
              {verified ? 'VERIFIED' : 'UNVERIFIED'}
            </span>
          </div>

          {!verified && (
            <div style={{ marginTop: 16, borderTop: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #fde68a', paddingTop: 14 }}>
              <p style={{ fontSize: 13, color: isDark ? '#fde68a' : '#92400e', marginBottom: 12 }}>
                Email verification is required before continuing. Please verify <strong>{user.email}</strong>.
              </p>
              {emailSent && (
                <div style={{ background: '#052e16', border: '1px solid #166534', borderRadius: 8, padding: '8px 12px', color: '#86efac', fontSize: 12, marginBottom: 12 }}>
                  ✓ Verification link sent! Check your email inbox.
                </div>
              )}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <SecondaryButton onClick={handleResendEmail} disabled={resendingEmail} isDark={isDark}>
                  {resendingEmail ? 'Sending…' : '📩 Resend Verification Email'}
                </SecondaryButton>
                <SecondaryButton onClick={handleRefreshUser} disabled={refreshing} isDark={isDark}>
                  {refreshing ? 'Checking…' : '🔄 Refresh Status'}
                </SecondaryButton>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <PrimaryButton onClick={onContinue} disabled={!verified}>
            Continue to Step 2: Business Identity →
          </PrimaryButton>
        </div>
      </div>
    );
  }

  // Case B: Unauthenticated applicant creating their account
  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
        padding: '28px 24px',
      }}
    >
      <OtpVerificationModal
        isOpen={otpState.isOpen}
        onClose={() => setOtpState((prev) => ({ ...prev, isOpen: false }))}
        otpSessionId={otpState.otpSessionId}
        maskedEmail={otpState.maskedEmail}
        expiresIn={otpState.expiresIn}
        onVerify={handleOtpVerify}
        onResend={resendOtp}
        title="Verify Your Email for Business Registration"
        subtitle="We sent a 6-digit verification code to your email. Enter it to activate your manager identity."
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
            Step 1: Account Setup — Manager Identity
          </h2>
          <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
            Set up the account for the person who will be bound as the sole initial Manager.
          </p>
        </div>
        <Link
          to="/store-hub/login"
          state={{ from: '/store-hub/register-business' }}
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: '#10b981',
            textDecoration: 'none',
          }}
        >
          Already have an account? Sign in here →
        </Link>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleRegister} noValidate>
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="First Name" required isDark={isDark}>
            <TextInput
              value={accountForm.firstName}
              onChange={(e) => update('firstName', e.target.value)}
              placeholder="e.g. Maria"
              maxLength={80}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Middle Name" hint="optional" isDark={isDark}>
            <TextInput
              value={accountForm.middleName}
              onChange={(e) => update('middleName', e.target.value)}
              placeholder="e.g. Clara"
              maxLength={80}
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Last Name" required isDark={isDark}>
            <TextInput
              value={accountForm.lastName}
              onChange={(e) => update('lastName', e.target.value)}
              placeholder="e.g. Santos"
              maxLength={80}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Contact Phone Number" hint="e.g. +63 9XX XXX XXXX" required isDark={isDark}>
            <TextInput
              type="tel"
              value={accountForm.phone}
              onChange={(e) => update('phone', e.target.value)}
              placeholder="+63 917 123 4567"
              maxLength={30}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <FieldGroup label="Email Address" hint="Used for Manager login and legal verification" required isDark={isDark}>
          <TextInput
            type="email"
            value={accountForm.email}
            onChange={(e) => update('email', e.target.value)}
            placeholder="maria.santos@example.com"
            maxLength={254}
            required
            autoComplete="email"
            isDark={isDark}
          />
        </FieldGroup>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Account Password" required isDark={isDark}>
            <TextInput
              type="password"
              value={accountForm.password}
              onChange={(e) => update('password', e.target.value)}
              placeholder="••••••••••••"
              maxLength={128}
              required
              autoComplete="new-password"
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Confirm Password" required isDark={isDark}>
            <TextInput
              type="password"
              value={accountForm.confirmPassword}
              onChange={(e) => update('confirmPassword', e.target.value)}
              placeholder="••••••••••••"
              maxLength={128}
              required
              autoComplete="new-password"
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        {/* Password Policy Indicator */}
        <div
          style={{
            background: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
            border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
            borderRadius: 12,
            padding: '12px 16px',
            marginBottom: 20,
          }}
        >
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: isDark ? '#94a3b8' : '#64748b', marginBottom: 8 }}>
            Password Security Requirements:
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 6 }}>
            {passwordRules.map((rule, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: rule.valid ? '#10b981' : (isDark ? '#64748b' : '#94a3b8') }}>
                <span>{rule.valid ? '✓' : '○'}</span>
                <span>{rule.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <PrimaryButton type="submit" busy={submitting} id="step1-register-btn">
            {submitting ? 'Setting Up Account…' : 'Create Account & Continue to Business Identity →'}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

// ── STEP 2: Business Identity ───────────────────────────────────────────────

function Step2BusinessIdentity({
  businessForm,
  setBusinessForm,
  onBack,
  onNext,
  isDark,
}) {
  const [error, setError] = useState('');

  const update = (field) => (e) => setBusinessForm((prev) => ({ ...prev, [field]: e.target.value }));

  function handleContinue(e) {
    e.preventDefault();
    if (!businessForm.storeBrandName.trim()) { setError('Store Brand Name is required.'); return; }
    if (!businessForm.legalBusinessName.trim()) { setError('Legal Business Name is required.'); return; }
    if (!businessForm.businessType) { setError('Business Entity Type is required.'); return; }
    if (!businessForm.businessAddress.trim()) { setError('Street Address is required.'); return; }
    if (!businessForm.barangay.trim()) { setError('Barangay is required.'); return; }
    if (!businessForm.postalCode.trim()) { setError('Postal Code is required.'); return; }
    if (!businessForm.businessContactNumber.trim()) { setError('Business Contact Number is required.'); return; }
    if (businessForm.businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(businessForm.businessEmail.trim())) {
      setError('Please provide a valid business email.');
      return;
    }
    setError('');
    onNext();
  }

  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
        padding: '28px 24px',
      }}
    >
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
          Step 2: Business Identity
        </h2>
        <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
          Identify your business shop and Davao City physical location. Legal identity is stored at the organization layer.
        </p>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleContinue} noValidate>
        <SectionHead title="Public Brand Identity" subtitle="Customer-facing store name displayed on TrustNest Marketplace" isDark={isDark} />
        <FieldGroup label="Store / Brand Name" hint="required · max 180" required isDark={isDark}>
          <TextInput
            value={businessForm.storeBrandName}
            onChange={update('storeBrandName')}
            placeholder="e.g. Maria's Fresh Bakeshop"
            maxLength={180}
            required
            isDark={isDark}
          />
        </FieldGroup>
        <FieldGroup label="Website or Social Media Page" hint="optional URL" isDark={isDark}>
          <TextInput
            type="url"
            value={businessForm.websiteSocial}
            onChange={update('websiteSocial')}
            placeholder="https://facebook.com/yourbusiness"
            maxLength={240}
            isDark={isDark}
          />
        </FieldGroup>

        <SectionHead title="Legal Business Identity" subtitle="As officially registered with DTI, SEC, CDA, or local government" isDark={isDark} />
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Legal Business Name" hint="required · max 180" required isDark={isDark}>
            <TextInput
              value={businessForm.legalBusinessName}
              onChange={update('legalBusinessName')}
              placeholder="e.g. Maria Santos Enterprises"
              maxLength={180}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Business Entity Type" required isDark={isDark}>
            <SelectInput value={businessForm.businessType} onChange={update('businessType')} required isDark={isDark}>
              <option value="">Select entity type</option>
              <option value="SOLE_PROPRIETOR">Sole Proprietorship / Individual</option>
              <option value="PARTNERSHIP">Partnership</option>
              <option value="CORPORATION">Corporation / Company</option>
              <option value="COOPERATIVE">Cooperative</option>
              <option value="OTHER">Other</option>
            </SelectInput>
          </FieldGroup>
        </div>

        <SectionHead title="Davao City Location" subtitle="TrustNest Store Hub is currently localized to Davao City, Philippines" isDark={isDark} />
        <FieldGroup label="Street Address" hint="required · max 240" required isDark={isDark}>
          <TextInput
            value={businessForm.businessAddress}
            onChange={update('businessAddress')}
            placeholder="e.g. 123 Roxas Ave., Poblacion"
            maxLength={240}
            required
            isDark={isDark}
          />
        </FieldGroup>

        <div className="sh-grid-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
          <FieldGroup label="Barangay" required isDark={isDark}>
            <TextInput
              value={businessForm.barangay}
              onChange={update('barangay')}
              placeholder="e.g. Barangay 1-A"
              maxLength={120}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="City / Municipality" isDark={isDark}>
            <div style={{ position: 'relative' }}>
              <TextInput value="Davao City" readOnly isDark={isDark} />
              <span style={{ position: 'absolute', right: 8, top: 10, fontSize: 10, background: '#059669', color: '#fff', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                Fixed
              </span>
            </div>
          </FieldGroup>
          <FieldGroup label="Postal Code" required isDark={isDark}>
            <TextInput
              value={businessForm.postalCode}
              onChange={update('postalCode')}
              placeholder="8000"
              maxLength={20}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Province / Region" isDark={isDark}>
            <TextInput value="Davao del Sur" readOnly isDark={isDark} />
          </FieldGroup>
          <FieldGroup label="Country" isDark={isDark}>
            <TextInput value="Philippines" readOnly isDark={isDark} />
          </FieldGroup>
        </div>

        <SectionHead title="Business Contact Information" subtitle="Direct contact details for business communications" isDark={isDark} />
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Business Contact Phone" required isDark={isDark}>
            <TextInput
              type="tel"
              value={businessForm.businessContactNumber}
              onChange={update('businessContactNumber')}
              placeholder="+63 82 123 4567"
              maxLength={40}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Business Email" hint="optional" isDark={isDark}>
            <TextInput
              type="email"
              value={businessForm.businessEmail}
              onChange={update('businessEmail')}
              placeholder="contact@yourbusiness.com"
              maxLength={254}
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 }}>
          <SecondaryButton onClick={onBack} isDark={isDark}>
            ← Back to Account Setup
          </SecondaryButton>
          <PrimaryButton type="submit" id="step2-continue-btn">
            Continue to Step 3: Ownership &amp; Authorization →
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

// ── STEP 3: Ownership & Authorization ───────────────────────────────────────

function Step3Ownership({
  ownershipForm,
  setOwnershipForm,
  onBack,
  onNext,
  isDark,
}) {
  const [error, setError] = useState('');

  const update = (field, val) => setOwnershipForm((prev) => ({ ...prev, [field]: val }));

  function addBeneficialOwner() {
    setOwnershipForm((prev) => ({
      ...prev,
      beneficialOwners: [...prev.beneficialOwners, { fullName: '', ownershipPercentage: '' }],
    }));
  }

  function updateBeneficialOwner(idx, field, val) {
    setOwnershipForm((prev) => {
      const list = [...prev.beneficialOwners];
      list[idx] = { ...list[idx], [field]: val };
      return { ...prev, beneficialOwners: list };
    });
  }

  function removeBeneficialOwner(idx) {
    setOwnershipForm((prev) => ({
      ...prev,
      beneficialOwners: prev.beneficialOwners.filter((_, i) => i !== idx),
    }));
  }

  function handleContinue(e) {
    e.preventDefault();
    if (!ownershipForm.ownerRepresentativeName.trim()) {
      setError('Owner or representative full name is required.');
      return;
    }
    if (!ownershipForm.ownerIdNumber.trim()) {
      setError('Government ID number is required.');
      return;
    }
    if (!ownershipForm.contactNumber.trim()) {
      setError('Contact number is required.');
      return;
    }
    if (!ownershipForm.isOwner && !ownershipForm.authorizationType.trim()) {
      setError('Non-owner registrants must specify authorization type.');
      return;
    }
    setError('');
    onNext();
  }

  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
        padding: '28px 24px',
      }}
    >
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
          Step 3: Ownership &amp; Authorization
        </h2>
        <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
          Record legal ownership for verification and recovery. The registrant is bound as the initial Manager.
        </p>
      </div>

      {/* Architectural Notice */}
      <div
        style={{
          background: isDark ? 'rgba(16,185,129,0.08)' : '#ecfdf5',
          border: isDark ? '1px solid rgba(16,185,129,0.25)' : '1px solid #a7f3d0',
          borderRadius: 14,
          padding: 16,
          marginBottom: 24,
        }}
      >
        <p style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#34d399' : '#059669', marginBottom: 4 }}>
          ⚖️ Legal Owner vs. Operational Manager
        </p>
        <p style={{ fontSize: 12, color: isDark ? '#cbd5e1' : '#334155', margin: 0, lineHeight: 1.6 }}>
          Legal ownership exists for business registration review and account recovery. Daily Store Hub management
          is performed by the initial <strong>Manager</strong> (the registrant). A Seller is an operational worker
          who does not manage the business.
        </p>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleContinue} noValidate>
        <div style={{ marginBottom: 18 }}>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: isDark ? '#e2e8f0' : '#1e293b', marginBottom: 8, textTransform: 'uppercase' }}>
            Are you the legal owner of the business? <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <div style={{ display: 'flex', gap: 20 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14 }}>
              <input
                type="radio"
                name="isOwner"
                checked={ownershipForm.isOwner === true}
                onChange={() => update('isOwner', true)}
                style={{ accentColor: '#10b981' }}
              />
              <span>Yes, I am the legal owner</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14 }}>
              <input
                type="radio"
                name="isOwner"
                checked={ownershipForm.isOwner === false}
                onChange={() => update('isOwner', false)}
                style={{ accentColor: '#10b981' }}
              />
              <span>No, I am an authorized representative</span>
            </label>
          </div>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Your Role in the Business" required isDark={isDark}>
            <SelectInput
              value={ownershipForm.role}
              onChange={(e) => update('role', e.target.value)}
              required
              isDark={isDark}
            >
              <option value="OWNER">Owner</option>
              <option value="AUTHORIZED_REPRESENTATIVE">Authorized Representative</option>
              <option value="MANAGER">Manager</option>
              <option value="PARTNER">Partner</option>
              <option value="OTHER">Other</option>
            </SelectInput>
          </FieldGroup>
          <FieldGroup label="Owner / Representative Full Name" required isDark={isDark}>
            <TextInput
              value={ownershipForm.ownerRepresentativeName}
              onChange={(e) => update('ownerRepresentativeName', e.target.value)}
              placeholder="e.g. Maria Santos"
              maxLength={180}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Owner / Representative Government ID Number" hint="encrypted at rest" required isDark={isDark}>
            <TextInput
              value={ownershipForm.ownerIdNumber}
              onChange={(e) => update('ownerIdNumber', e.target.value)}
              placeholder="e.g. P1234567A / DL-XXX"
              maxLength={100}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Owner / Representative Contact Phone" required isDark={isDark}>
            <TextInput
              type="tel"
              value={ownershipForm.contactNumber}
              onChange={(e) => update('contactNumber', e.target.value)}
              placeholder="+63 917 123 4567"
              maxLength={40}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        {!ownershipForm.isOwner && (
          <div style={{ background: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc', padding: 16, borderRadius: 12, border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', marginBottom: 18 }}>
            <SectionHead title="Representative Authorization" subtitle="Required when registrant is not the registered owner" isDark={isDark} />
            <FieldGroup label="Authorization Document Type" hint="e.g. Board Resolution, Power of Attorney" required isDark={isDark}>
              <TextInput
                value={ownershipForm.authorizationType}
                onChange={(e) => update('authorizationType', e.target.value)}
                placeholder="Special Power of Attorney / Board Resolution"
                maxLength={120}
                required
                isDark={isDark}
              />
            </FieldGroup>
          </div>
        )}

        {/* Beneficial Owners */}
        <div style={{ marginTop: 10, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <h4 style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#e2e8f0' : '#1e293b', margin: 0 }}>
                Ultimate Beneficial Owners
              </h4>
              <p style={{ fontSize: 11, color: isDark ? '#94a3b8' : '#64748b', margin: '2px 0 0' }}>
                Required for corporations, partnerships, and cooperative entities.
              </p>
            </div>
            <SecondaryButton onClick={addBeneficialOwner} isDark={isDark}>
              + Add Beneficial Owner
            </SecondaryButton>
          </div>

          {ownershipForm.beneficialOwners.map((owner, idx) => (
            <div
              key={idx}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 140px auto',
                gap: 10,
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <TextInput
                value={owner.fullName}
                onChange={(e) => updateBeneficialOwner(idx, 'fullName', e.target.value)}
                placeholder="Owner full name"
                isDark={isDark}
              />
              <TextInput
                type="number"
                value={owner.ownershipPercentage}
                onChange={(e) => updateBeneficialOwner(idx, 'ownershipPercentage', e.target.value)}
                placeholder="Share %"
                isDark={isDark}
              />
              <button
                type="button"
                onClick={() => removeBeneficialOwner(idx)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#ef4444',
                  fontSize: 13,
                  cursor: 'pointer',
                  padding: 8,
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 }}>
          <SecondaryButton onClick={onBack} isDark={isDark}>
            ← Back to Business Identity
          </SecondaryButton>
          <PrimaryButton type="submit" id="step3-continue-btn">
            Continue to Step 4: Verification &amp; Compliance →
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

// ── STEP 4: Verification & Compliance ───────────────────────────────────────

function Step4Compliance({
  complianceForm,
  setComplianceForm,
  files,
  setFiles,
  onBack,
  onNext,
  isDark,
}) {
  const [error, setError] = useState('');

  const update = (field, val) => setComplianceForm((prev) => ({ ...prev, [field]: val }));

  function handleFileChange(type, e) {
    const file = e.target.files?.[0] || null;
    setFiles((prev) => ({ ...prev, [type]: file }));
  }

  function handleContinue(e) {
    e.preventDefault();
    if (!complianceForm.governmentIdNumber.trim()) {
      setError('Government ID number is required.');
      return;
    }
    if (!complianceForm.registrationNumber.trim()) {
      setError('Business registration number is required.');
      return;
    }
    if (!complianceForm.taxNotApplicable && !complianceForm.taxIdentificationNumber.trim()) {
      setError('Provide a TIN or check Tax Not Applicable.');
      return;
    }
    setError('');
    onNext();
  }

  const fileCards = [
    { type: 'GOVERNMENT_ID_FRONT', label: 'Government ID — Front', required: true, hint: 'Passport, Driver’s License, UMID, National ID' },
    { type: 'GOVERNMENT_ID_BACK', label: 'Government ID — Back', required: false, hint: 'Required when ID has a back side' },
    { type: 'BUSINESS_REGISTRATION', label: 'Business Registration Document', required: true, hint: 'DTI Certificate, SEC Certificate, or Mayor’s Permit' },
    { type: 'PROOF_OF_ADDRESS', label: 'Proof of Business Address', required: true, hint: 'Utility bill, lease contract, or permit' },
    { type: 'TAX_DOCUMENT', label: 'BIR / Tax Document', required: false, hint: 'BIR Form 2303 when applicable' },
    { type: 'SELFIE_LIVENESS', label: 'Selfie / Liveness Photo', required: false, hint: 'Clear portrait photo holding your ID' },
  ];

  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
        padding: '28px 24px',
      }}
    >
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
          Step 4: Verification &amp; Compliance
        </h2>
        <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
          Provide official registration credentials and upload evidence documents for administrative review.
        </p>
      </div>

      {/* Compliance Notice */}
      <div
        style={{
          background: isDark ? 'rgba(59,130,246,0.08)' : '#eff6ff',
          border: isDark ? '1px solid rgba(59,130,246,0.25)' : '1px solid #bfdbfe',
          borderRadius: 14,
          padding: 16,
          marginBottom: 24,
        }}
      >
        <p style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#60a5fa' : '#1d4ed8', marginBottom: 4 }}>
          📋 Verification States: NOT_STARTED → SUBMITTED → UNDER_REVIEW → VERIFIED
        </p>
        <p style={{ fontSize: 12, color: isDark ? '#cbd5e1' : '#334155', margin: 0, lineHeight: 1.6 }}>
          Document submission places the business in administrative review. Submitting documents does not grant immediate
          selling access. Storefront selling and workforce delivery remain locked until review approval.
        </p>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleContinue} noValidate>
        <SectionHead title="Government Identification Details" subtitle="Personal identity credentials of the registrant / initial Manager" isDark={isDark} />
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Government ID Type" required isDark={isDark}>
            <SelectInput
              value={complianceForm.governmentIdType}
              onChange={(e) => update('governmentIdType', e.target.value)}
              required
              isDark={isDark}
            >
              <option value="Philippine Passport">Philippine Passport</option>
              <option value="Driver's License">Driver’s License</option>
              <option value="UMID">UMID</option>
              <option value="National ID">National ID (PhilSys)</option>
              <option value="Other Government ID">Other Government ID</option>
            </SelectInput>
          </FieldGroup>
          <FieldGroup label="Government ID Number" required isDark={isDark}>
            <TextInput
              value={complianceForm.governmentIdNumber}
              onChange={(e) => update('governmentIdNumber', e.target.value)}
              placeholder="e.g. 1234-5678-9012"
              maxLength={100}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <SectionHead title="Official Business Registration &amp; Tax" subtitle="Entity registration numbers with national/local authorities" isDark={isDark} />
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Business Registration Type" required isDark={isDark}>
            <SelectInput
              value={complianceForm.registrationType}
              onChange={(e) => update('registrationType', e.target.value)}
              required
              isDark={isDark}
            >
              <option value="DTI">DTI (Department of Trade &amp; Industry)</option>
              <option value="SEC">SEC (Securities and Exchange Commission)</option>
              <option value="CDA">CDA (Cooperative Development Authority)</option>
              <option value="Local Business Permit">Local Mayor’s / Business Permit</option>
              <option value="Other">Other</option>
            </SelectInput>
          </FieldGroup>
          <FieldGroup label="Business Registration Number" required isDark={isDark}>
            <TextInput
              value={complianceForm.registrationNumber}
              onChange={(e) => update('registrationNumber', e.target.value)}
              placeholder="e.g. DTI-2026-XXXXX"
              maxLength={100}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Tax Identification Number (TIN)" hint={complianceForm.taxNotApplicable ? 'Not applicable' : 'Required unless exempt'} isDark={isDark}>
            <TextInput
              value={complianceForm.taxIdentificationNumber}
              onChange={(e) => update('taxIdentificationNumber', e.target.value)}
              placeholder="e.g. 123-456-789-000"
              maxLength={60}
              disabled={complianceForm.taxNotApplicable}
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Proof of Business Address Type" required isDark={isDark}>
            <SelectInput
              value={complianceForm.proofOfAddressType}
              onChange={(e) => update('proofOfAddressType', e.target.value)}
              required
              isDark={isDark}
            >
              <option value="Utility Bill">Utility Bill (Electric / Water / Telecom)</option>
              <option value="Business Permit">Business / Mayor’s Permit</option>
              <option value="Lease Document">Commercial Lease Contract</option>
              <option value="Other Approved Proof">Other Approved Proof</option>
            </SelectInput>
          </FieldGroup>
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={complianceForm.taxNotApplicable}
              onChange={(e) => update('taxNotApplicable', e.target.checked)}
              style={{ accentColor: '#10b981' }}
            />
            <span>Tax Identification Number (TIN) is not applicable or exempt for this entity</span>
          </label>
        </div>

        <SectionHead title="Upload Verification Documents" subtitle="PDF, JPEG, PNG, or WebP format up to 12 MB per file" isDark={isDark} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginBottom: 24 }}>
          {fileCards.map((card) => {
            const hasFile = Boolean(files[card.type]);
            return (
              <div
                key={card.type}
                style={{
                  background: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                  border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                  <label htmlFor={`file-${card.type}`} style={{ fontSize: 12, fontWeight: 700, color: isDark ? '#e2e8f0' : '#1e293b' }}>
                    {card.label} {card.required && <span style={{ color: '#ef4444' }}>*</span>}
                  </label>
                  {hasFile && (
                    <span style={{ fontSize: 10, background: '#10b981', color: '#fff', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                      Selected
                    </span>
                  )}
                </div>
                <p style={{ fontSize: 11, color: isDark ? '#94a3b8' : '#64748b', margin: '0 0 8px' }}>{card.hint}</p>
                <input
                  id={`file-${card.type}`}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(card.type, e)}
                  style={{ fontSize: 12, color: isDark ? '#cbd5e1' : '#334155' }}
                />
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 }}>
          <SecondaryButton onClick={onBack} isDark={isDark}>
            ← Back to Ownership
          </SecondaryButton>
          <PrimaryButton type="submit" id="step4-continue-btn">
            Continue to Step 5: Payout Setup →
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

// ── STEP 5: Payout Setup & Submission ───────────────────────────────────────

function Step5Payout({
  payoutForm,
  setPayoutForm,
  acknowledged,
  setAcknowledged,
  onBack,
  onSubmit,
  busy,
  isDark,
}) {
  const [error, setError] = useState('');

  const update = (field, val) => setPayoutForm((prev) => ({ ...prev, [field]: val }));

  function handleSubmit(e) {
    e.preventDefault();
    if (!payoutForm.accountHolderName.trim()) {
      setError('Account holder name is required.');
      return;
    }
    if (!payoutForm.provider.trim()) {
      setError('Bank name / financial institution is required.');
      return;
    }
    if (!payoutForm.accountIdentifier.trim()) {
      setError('Bank account number is required.');
      return;
    }
    if (!acknowledged) {
      setError('You must acknowledge the initial Manager binding and pending legal verification terms.');
      return;
    }
    setError('');
    onSubmit();
  }

  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
        padding: '28px 24px',
      }}
    >
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
          Step 5: Payout Setup &amp; Registration
        </h2>
        <p style={{ fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', margin: '3px 0 0' }}>
          Configure the business payout destination. The Manager is the business-level administrator for payout destinations.
        </p>
      </div>

      {/* Payout Governance Notice */}
      <div
        style={{
          background: isDark ? 'rgba(168,85,247,0.08)' : '#faf5ff',
          border: isDark ? '1px solid rgba(168,85,247,0.25)' : '1px solid #e9d5ff',
          borderRadius: 14,
          padding: 16,
          marginBottom: 24,
        }}
      >
        <p style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#c084fc' : '#7e22ce', marginBottom: 4 }}>
          🏦 Business Payout Authority &amp; Security Policy
        </p>
        <ul style={{ fontSize: 12, color: isDark ? '#cbd5e1' : '#334155', margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
          <li>Currency is fixed to <strong>PHP (Philippine Peso)</strong> by server policy. No currency selector is provided.</li>
          <li>Payout destination credentials are encrypted and governed by TrustNest Finance/Admin review.</li>
          <li>The business payout destination belongs to the business entity, not to an individual Seller employee.</li>
          <li>Store Hub does NOT grant escrow release, transfer, or freeze authority. Escrow remains under Finance governance.</li>
        </ul>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleSubmit} noValidate>
        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Payout Method" required isDark={isDark}>
            <SelectInput value={payoutForm.method} onChange={(e) => update('method', e.target.value)} required isDark={isDark}>
              <option value="BANK_ACCOUNT">Bank Account (Philippine Commercial Bank)</option>
            </SelectInput>
          </FieldGroup>
          <FieldGroup label="Payout Currency" isDark={isDark}>
            <div style={{ position: 'relative' }}>
              <TextInput value="PHP (Philippine Peso)" readOnly isDark={isDark} />
              <span style={{ position: 'absolute', right: 8, top: 10, fontSize: 10, background: '#7e22ce', color: '#fff', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                Server-Enforced
              </span>
            </div>
          </FieldGroup>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Account Holder Name" hint="As registered with the bank" required isDark={isDark}>
            <TextInput
              value={payoutForm.accountHolderName}
              onChange={(e) => update('accountHolderName', e.target.value)}
              placeholder="e.g. Maria Santos Enterprises"
              maxLength={120}
              required
              isDark={isDark}
            />
          </FieldGroup>
          <FieldGroup label="Bank Name / Provider" required isDark={isDark}>
            <TextInput
              value={payoutForm.provider}
              onChange={(e) => update('provider', e.target.value)}
              placeholder="e.g. BDO, BPI, Metrobank, UnionBank"
              maxLength={100}
              required
              isDark={isDark}
            />
          </FieldGroup>
        </div>

        <FieldGroup label="Bank Account Number" hint="Encrypted at rest; masked after verification" required isDark={isDark}>
          <TextInput
            type="text"
            value={payoutForm.accountIdentifier}
            onChange={(e) => update('accountIdentifier', e.target.value)}
            placeholder="e.g. 001234567890"
            maxLength={34}
            required
            isDark={isDark}
          />
        </FieldGroup>

        {/* Manager Acknowledgment Box */}
        <label
          id="manager-acknowledgment-label"
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'flex-start',
            cursor: 'pointer',
            background: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
            borderRadius: 14,
            padding: 16,
            border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1',
            marginBottom: 24,
            marginTop: 12,
          }}
        >
          <input
            id="manager-acknowledgment"
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            style={{ marginTop: 3, accentColor: '#10b981', width: 16, height: 16, flexShrink: 0 }}
          />
          <span style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#334155', lineHeight: 1.6 }}>
            I acknowledge and confirm that:
            <br />
            <strong>1.</strong> As the applicant submitting this Business Shop Registration, I will be bound as the business’s sole initial <strong>MANAGER</strong> upon registration.
            <br />
            <strong>2.</strong> The business will be created in <strong>PENDING LEGAL VERIFICATION</strong> state. Storefront selling and delivery execution remain locked until verification is approved.
            <br />
            <strong>3.</strong> Sellers and Delivery Workers do not manage the business and will be provisioned later from the Store Hub Manager workspace.
            <br />
            <strong>4.</strong> Business payout destination verification is governed by TrustNest Finance/Admin review.
          </span>
        </label>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 }}>
          <SecondaryButton onClick={onBack} disabled={busy} isDark={isDark}>
            ← Back to Verification &amp; Compliance
          </SecondaryButton>
          <PrimaryButton type="submit" id="register-business-submit" busy={busy}>
            {busy ? 'Registering Business Shop…' : '🏪 Register Business Shop'}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

// ── REGISTRATION SUCCESS / PENDING STATE VIEW ───────────────────────────────

function RegistrationSuccess({ result, user, isDark }) {
  const navigate = useNavigate();
  const { logout } = useAuth();

  async function goToStoreHubLogin() {
    await logout();
    const params = user?.email ? `?email=${encodeURIComponent(user.email)}` : '';
    navigate(`/store-hub/login${params}`, { replace: true });
  }

  return (
    <div>
      <div
        style={{
          background: isDark ? 'rgba(16,185,129,0.08)' : '#ecfdf5',
          borderRadius: 20,
          border: isDark ? '1px solid rgba(16,185,129,0.3)' : '1px solid #a7f3d0',
          padding: 28,
          marginBottom: 20,
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 52, marginBottom: 12 }}>✅</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', marginBottom: 6 }}>
          Your Business Shop is Registered!
        </h2>
        <p style={{ fontSize: 15, color: isDark ? '#94a3b8' : '#475569', margin: 0 }}>
          <strong style={{ color: '#10b981' }}>{result.businessName}</strong> has been successfully created on TrustNest Store Hub.
        </p>
      </div>

      <div
        style={{
          background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
          borderRadius: 16,
          border: isDark ? '1px solid rgba(245,158,11,0.3)' : '1px solid #fde68a',
          padding: 20,
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span
            style={{
              background: '#78350f',
              color: '#fde68a',
              fontSize: 11,
              fontWeight: 800,
              padding: '4px 12px',
              borderRadius: 20,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            ⏳ Pending Business Verification
          </span>
          <span
            style={{
              background: isDark ? 'rgba(255,255,255,0.1)' : '#f1f5f9',
              color: isDark ? '#94a3b8' : '#64748b',
              fontSize: 11,
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 20,
            }}
          >
            SETUP_ONLY
          </span>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13 }}>
          <div>
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Initial Manager:</span>
            <br />
            <strong style={{ color: isDark ? '#f8fafc' : '#0f172a' }}>{user?.name}</strong>
            <br />
            <span style={{ color: isDark ? '#cbd5e1' : '#475569', fontSize: 12 }}>{user?.email}</span>
          </div>
          <div>
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Registration Ref:</span>
            <br />
            <code style={{ color: '#a78bfa', fontSize: 12, wordBreak: 'break-all' }}>{result.registrationId}</code>
          </div>
          <div>
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Business Ref ID:</span>
            <br />
            <code style={{ color: '#a78bfa', fontSize: 12, wordBreak: 'break-all' }}>{result.businessId}</code>
          </div>
          <div>
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Status:</span>
            <br />
            <strong style={{ color: '#fbbf24' }}>PENDING</strong>
          </div>
        </div>
      </div>

      <div
        style={{
          background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
          borderRadius: 16,
          border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
          padding: 20,
          marginBottom: 24,
        }}
      >
        <h3 style={{ fontSize: 14, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', marginBottom: 10 }}>
          📋 Next Steps &amp; Operational Gates
        </h3>
        <p style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#475569', marginBottom: 12, lineHeight: 1.6 }}>
          All new Store Hub businesses start in pending legal review to protect marketplace security.
          Storefront selling and delivery workforce execution are locked until verification succeeds.
        </p>
        <p style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a', marginBottom: 6 }}>
          What you can do right now in Setup Mode:
        </p>
        <ul style={{ paddingLeft: 20, fontSize: 13, color: isDark ? '#94a3b8' : '#64748b', lineHeight: 1.8, margin: 0 }}>
          <li>Monitor compliance verification status in the Manager workspace.</li>
          <li>Provision workforce accounts for Sellers and Delivery Workers (they do not self-register).</li>
          <li>Review business settings and payout destination details.</li>
        </ul>
      </div>

      <div
        style={{
          background: isDark ? 'rgba(16,185,129,0.06)' : '#ecfdf5',
          borderRadius: 16,
          border: isDark ? '1px solid rgba(16,185,129,0.25)' : '1px solid #a7f3d0',
          padding: 20,
          textAlign: 'center',
        }}
      >
        <p style={{ fontSize: 14, color: isDark ? '#94a3b8' : '#475569', marginBottom: 16, lineHeight: 1.6 }}>
          To enter your workspace, sign in to the common Store Hub login portal.
          The system will automatically recognize your <strong style={{ color: '#10b981' }}>Manager</strong> role.
        </p>
        <PrimaryButton id="go-to-store-hub-login" onClick={goToStoreHubLogin}>
          🏪 Sign In to Store Hub Manager Workspace →
        </PrimaryButton>
      </div>
    </div>
  );
}

// ── EXISTING RELATIONSHIP NOTICE ────────────────────────────────────────────

function ExistingRelationshipNotice({ user, storeHubContext, isDark }) {
  const navigate = useNavigate();
  const workspacePath = workspacePathForContext(storeHubContext);
  const role = roleLabel(storeHubContext);
  const businessName = storeHubContext?.businessName ?? 'your registered business';

  return (
    <div
      style={{
        background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
        borderRadius: 20,
        border: isDark ? '1px solid rgba(99,102,241,0.3)' : '1px solid #c7d2fe',
        padding: 28,
      }}
    >
      <div style={{ fontSize: 36, marginBottom: 12 }}>🔒</div>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', marginBottom: 8 }}>
        Active Store Hub Account Detected
      </h2>
      <p style={{ fontSize: 14, color: isDark ? '#94a3b8' : '#475569', lineHeight: 1.7, marginBottom: 8 }}>
        The TrustNest account <strong style={{ color: '#a5b4fc' }}>{user?.email}</strong> is already registered as a{' '}
        <strong style={{ color: isDark ? '#f8fafc' : '#0f172a' }}>{role}</strong> for{' '}
        <strong style={{ color: isDark ? '#f8fafc' : '#0f172a' }}>{businessName}</strong>.
      </p>
      <p style={{ fontSize: 14, color: isDark ? '#94a3b8' : '#475569', lineHeight: 1.7, marginBottom: 24 }}>
        Each TrustNest account is bound to a single Store Hub business. To register a different business, please use a separate TrustNest account.
      </p>
      <button
        type="button"
        id="go-to-workspace-btn"
        onClick={() => navigate(workspacePath, { replace: true })}
        style={{
          padding: '11px 24px',
          borderRadius: 10,
          background: '#4338ca',
          color: '#eef2ff',
          fontSize: 14,
          fontWeight: 700,
          cursor: 'pointer',
          border: 'none',
        }}
      >
        Go to Store Hub {role} Workspace →
      </button>
    </div>
  );
}

// ── MAIN COMPONENT ──────────────────────────────────────────────────────────

function useSafeTheme() {
  try {
    const ctx = useTheme();
    return ctx?.theme ?? 'light';
  } catch {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') || 'light';
    }
    return 'light';
  }
}

export default function StoreHubBusinessRegistrationPage() {
  const { isAuthenticated, user, storeHubContext, loading } = useAuth();
  const theme = useSafeTheme();
  const isDark = theme === 'dark';

  const [activeStep, setActiveStep] = useState(1);
  const [completedSteps, setCompletedSteps] = useState(new Set());
  const [idempotencyKey] = useState(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sh-reg-${Date.now()}`));

  // Step form states
  const [accountForm, setAccountForm] = useState(initialAccountForm);
  const [businessForm, setBusinessForm] = useState(initialBusinessForm);
  const [ownershipForm, setOwnershipForm] = useState(initialOwnershipForm);
  const [complianceForm, setComplianceForm] = useState(initialComplianceForm);
  const [payoutForm, setPayoutForm] = useState(initialPayoutForm);
  const [files, setFiles] = useState({});
  const [acknowledged, setAcknowledged] = useState(false);

  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successResult, setSuccessResult] = useState(null);

  // Automatically advance Step 1 when user is already verified
  useEffect(() => {
    if (isAuthenticated && user && isEmailVerified(user)) {
      setCompletedSteps((prev) => new Set([...prev, 1]));
      if (activeStep === 1) {
        setActiveStep(2);
      }
    }
  }, [isAuthenticated, user, activeStep]);

  function handleAccountCreated() {
    setCompletedSteps((prev) => new Set([...prev, 1]));
    setActiveStep(2);
  }

  function handleStepClick(stepNumber) {
    setActiveStep(stepNumber);
  }

  async function handleFinalSubmit() {
    setBusy(true);
    setSubmitError('');
    try {
      const payload = {
        storeBrandName: businessForm.storeBrandName.trim(),
        legalBusinessName: businessForm.legalBusinessName.trim(),
        businessType: businessForm.businessType,
        businessAddress: businessForm.businessAddress.trim(),
        barangay: businessForm.barangay.trim(),
        city: 'Davao City',
        region: 'Davao del Sur',
        postalCode: businessForm.postalCode.trim(),
        country: 'Philippines',
        businessContactNumber: businessForm.businessContactNumber.trim(),
        businessEmail: businessForm.businessEmail.trim() || undefined,
        websiteSocial: businessForm.websiteSocial.trim() || undefined,
      };

      const result = await authAPI.registerBusiness(payload, idempotencyKey);

      // Save additional legal details if businessId was provisioned
      const businessId = result.businessId;
      if (businessId && authAPI.saveStoreHubLegalDetails) {
        try {
          await authAPI.saveStoreHubLegalDetails(businessId, {
            legalOwnerName: ownershipForm.ownerRepresentativeName.trim() || user?.name,
            legalOwnerEmail: user?.email,
            legalOwnerPhone: ownershipForm.contactNumber.trim() || businessForm.businessContactNumber.trim(),
            governmentIdType: complianceForm.governmentIdType,
            governmentIdNumber: complianceForm.governmentIdNumber.trim() || ownershipForm.ownerIdNumber.trim(),
            registrationType: complianceForm.registrationType,
            registrationNumber: complianceForm.registrationNumber.trim() || 'N/A',
            taxIdentificationNumber: complianceForm.taxIdentificationNumber.trim() || undefined,
            taxNotApplicable: complianceForm.taxNotApplicable,
            proofOfAddressType: complianceForm.proofOfAddressType,
          });
        } catch {
          // Non-blocking in registration flow
        }
      }

      setSuccessResult(result);
    } catch (err) {
      setSubmitError(mapApiError(err));
    } finally {
      setBusy(false);
    }
  }

  function renderContent() {
    if (loading) {
      return (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <div
            style={{
              width: 36,
              height: 36,
              border: '3px solid rgba(16,185,129,0.2)',
              borderTopColor: '#10b981',
              borderRadius: '50%',
              animation: 'sh-spin 0.7s linear infinite',
              margin: '0 auto 16px',
            }}
          />
          <p style={{ color: isDark ? '#94a3b8' : '#64748b', fontSize: 14 }}>Loading registration status…</p>
        </div>
      );
    }

    if (successResult) {
      return <RegistrationSuccess result={successResult} user={user} isDark={isDark} />;
    }

    if (storeHubContext) {
      return <ExistingRelationshipNotice user={user} storeHubContext={storeHubContext} isDark={isDark} />;
    }

    return (
      <div>
        <Stepper
          activeStep={activeStep}
          onStepClick={handleStepClick}
          completedSteps={completedSteps}
          isDark={isDark}
        />

        <ErrorBanner message={submitError} />

        {activeStep === 1 && (
          <Step1AccountSetup
            isAuthenticated={isAuthenticated}
            user={user}
            accountForm={accountForm}
            setAccountForm={setAccountForm}
            onAccountCreated={handleAccountCreated}
            onContinue={() => {
              setCompletedSteps((prev) => new Set([...prev, 1]));
              setActiveStep(2);
            }}
            isDark={isDark}
          />
        )}

        {activeStep === 2 && (
          <Step2BusinessIdentity
            businessForm={businessForm}
            setBusinessForm={setBusinessForm}
            onBack={() => setActiveStep(1)}
            onNext={() => {
              setCompletedSteps((prev) => new Set([...prev, 2]));
              setActiveStep(3);
            }}
            isDark={isDark}
          />
        )}

        {activeStep === 3 && (
          <Step3Ownership
            ownershipForm={ownershipForm}
            setOwnershipForm={setOwnershipForm}
            onBack={() => setActiveStep(2)}
            onNext={() => {
              setCompletedSteps((prev) => new Set([...prev, 3]));
              setActiveStep(4);
            }}
            isDark={isDark}
          />
        )}

        {activeStep === 4 && (
          <Step4Compliance
            complianceForm={complianceForm}
            setComplianceForm={setComplianceForm}
            files={files}
            setFiles={setFiles}
            onBack={() => setActiveStep(3)}
            onNext={() => {
              setCompletedSteps((prev) => new Set([...prev, 4]));
              setActiveStep(5);
            }}
            isDark={isDark}
          />
        )}

        {activeStep === 5 && (
          <Step5Payout
            payoutForm={payoutForm}
            setPayoutForm={setPayoutForm}
            acknowledged={acknowledged}
            setAcknowledged={setAcknowledged}
            onBack={() => setActiveStep(4)}
            onSubmit={handleFinalSubmit}
            busy={busy}
            isDark={isDark}
          />
        )}
      </div>
    );
  }

  return <PageShell isDark={isDark}>{renderContent()}</PageShell>;
}
