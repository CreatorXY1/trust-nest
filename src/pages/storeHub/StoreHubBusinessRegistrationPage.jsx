import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { authAPI } from '../../services/api';
import BrandLogo from '../../components/layout/BrandLogo';

// ── Stepper definition ───────────────────────────────────────────────────────
const STEPS = [
  { number: 1, title: 'Manager Designation', short: 'Manager' },
  { number: 2, title: 'Business Identity', short: 'Business' },
  { number: 3, title: 'Ownership & Authorization', short: 'Ownership' },
  { number: 4, title: 'Verification & Compliance', short: 'Compliance' },
  { number: 5, title: 'Review & Submit', short: 'Review' },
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
  latitude: '',
  longitude: '',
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
  ownerEmail: '',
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

// ── Utility helpers ─────────────────────────────────────────────────────────

function mapApiError(err) {
  const status = err?.status;
  const msg = err?.message ?? 'An unexpected error occurred. Please try again.';
  const code = err?.payload?.code;
  if (status === 400) return `Validation error: ${msg}`;
  if (status === 403) return msg;
  if (status === 409) {
    return (msg.includes('relationship') || msg.includes('already'))
      ? 'This account already has an active Store Hub business relationship. You cannot register an additional business.'
      : `Registration conflict: ${msg}`;
  }
  if (status === 429) return 'Too many registration attempts. Please wait an hour before trying again.';
  if (status === 503 && code === 'FEATURE_NOT_READY') {
    return 'Store Hub business registration is temporarily unavailable while required services are being checked. Please try again shortly.';
  }
  if (status === 503 && code === 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE') {
    return 'Store Hub business registration is temporarily unavailable because secure document storage is not ready. Please try again shortly.';
  }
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
            The legal Owner submits business evidence and designates the employee who will operate Store Hub as Manager. Admin reviews the Owner and business information.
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

function FieldGroup({ label, hint, required, children, isDark, htmlFor }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label
        htmlFor={htmlFor}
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

// ── STEP 1: Owner-designated Manager details ─────────────────────────────────
function Step1AccountSetup({ accountForm, setAccountForm, onContinue, isDark }) {
  const [error,setError]=useState('');
  const update=(field,value)=>setAccountForm((current)=>({...current,[field]:value}));
  function submit(event) {
    event.preventDefault();
    const name=[accountForm.firstName,accountForm.middleName,accountForm.lastName].map((part)=>part.trim()).filter(Boolean).join(' ');
    if(name.length<2) return setError('Enter the full name of the Manager designated by the business Owner.');
    if(name.length>120) return setError('The Manager’s full name must be 120 characters or fewer.');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountForm.email.trim())) return setError('Enter the designated Manager email address.');
    if(accountForm.phone.trim().length<5) return setError('Enter the designated Manager contact phone.');
    setError('');
    onContinue();
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-6">
    <h2 className="text-lg font-extrabold">Step 1: Owner-designated Manager</h2>
    <p className="mt-2 text-sm text-slate-600">The business Owner submits these employee details to TrustNest Admin. The Owner does not create a Store Hub account. Admin provisions the Manager account after the business is verified.</p>
    <ErrorBanner message={error}/>
    <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
      <div className="sh-grid-2" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
        <FieldGroup label="Manager first name" required htmlFor="manager-first-name" isDark={isDark}><TextInput id="manager-first-name" placeholder="e.g. Maria" value={accountForm.firstName} onChange={(event)=>update('firstName',event.target.value)} maxLength={80} required isDark={isDark}/></FieldGroup>
        <FieldGroup label="Middle name" hint="optional" htmlFor="manager-middle-name" isDark={isDark}><TextInput id="manager-middle-name" placeholder="optional" value={accountForm.middleName} onChange={(event)=>update('middleName',event.target.value)} maxLength={80} isDark={isDark}/></FieldGroup>
      </div>
      <FieldGroup label="Manager last name" required htmlFor="manager-last-name" isDark={isDark}><TextInput id="manager-last-name" placeholder="e.g. Santos" value={accountForm.lastName} onChange={(event)=>update('lastName',event.target.value)} maxLength={80} required isDark={isDark}/></FieldGroup>
      <FieldGroup label="Manager email" hint="Contact and setup delivery; not the Store Hub sign-in ID" required htmlFor="manager-email" isDark={isDark}><TextInput id="manager-email" type="email" placeholder="maria.santos@example.com" value={accountForm.email} onChange={(event)=>update('email',event.target.value)} maxLength={254} required isDark={isDark}/></FieldGroup>
      <FieldGroup label="Manager contact phone" required htmlFor="manager-phone" isDark={isDark}><TextInput id="manager-phone" type="tel" placeholder="+63 917 123 4567" value={accountForm.phone} onChange={(event)=>update('phone',event.target.value)} maxLength={40} required isDark={isDark}/></FieldGroup>
      <div className="flex justify-end"><PrimaryButton type="submit">Continue to Business Identity →</PrimaryButton></div>
    </form>
  </section>;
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
  const [locationStatus, setLocationStatus] = useState('');

  const update = (field) => (e) => setBusinessForm((prev) => ({ ...prev, [field]: e.target.value }));

  function handleContinue(e) {
    e.preventDefault();
    if (!businessForm.storeBrandName.trim()) { setError('Store Brand Name is required.'); return; }
    if (!businessForm.legalBusinessName.trim()) { setError('Legal Business Name is required.'); return; }
    if (!businessForm.businessType) { setError('Business Entity Type is required.'); return; }
    if (!businessForm.businessAddress.trim()) { setError('Street Address is required.'); return; }
    if (!businessForm.barangay.trim()) { setError('Barangay is required.'); return; }
    const latitude = Number(businessForm.latitude);
    const longitude = Number(businessForm.longitude);
    if (!businessForm.latitude || !businessForm.longitude || !Number.isFinite(latitude) || !Number.isFinite(longitude)
        || latitude < 6.8 || latitude > 7.5 || longitude < 125.1 || longitude > 126.1) {
      setError('Add a valid shop map pin within the Davao City area. Use this device’s location while at the shop or enter coordinates manually.');
      return;
    }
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

        <div className="mt-4 rounded-xl border border-slate-300/40 p-4">
          <p className="text-sm font-semibold">Shop map pin</p>
          <p className="mt-1 text-xs opacity-75">Set the pin while at the shop. Coordinates are only published after TrustNest verifies the business.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <FieldGroup label="Latitude" hint="Required · Davao City: 6.8–7.5" required isDark={isDark}>
              <TextInput type="number" step="0.000001" min="6.8" max="7.5" value={businessForm.latitude} onChange={update('latitude')} placeholder="7.073100" required isDark={isDark} />
            </FieldGroup>
            <FieldGroup label="Longitude" hint="Required · Davao City: 125.1–126.1" required isDark={isDark}>
              <TextInput type="number" step="0.000001" min="125.1" max="126.1" value={businessForm.longitude} onChange={update('longitude')} placeholder="125.612800" required isDark={isDark} />
            </FieldGroup>
          </div>
          <button type="button" onClick={() => {
            if (!navigator.geolocation) { setLocationStatus('Location is unavailable in this browser. Enter coordinates manually.'); return; }
            setLocationStatus('Getting this device’s location…');
            navigator.geolocation.getCurrentPosition(({ coords }) => {
              setBusinessForm((current) => ({ ...current, latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) }));
              setLocationStatus('Location captured. Confirm that this device is at the business address.');
            }, () => setLocationStatus('Could not read location. Allow location access or enter coordinates manually.'), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
          }} className="mt-3 rounded-lg border px-3 py-2 text-sm font-semibold">Use this device’s location</button>
          {locationStatus && <p role="status" className="mt-2 text-xs">{locationStatus}</p>}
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
    if (!ownershipForm.isOwner) {
      setError('The legal business Owner must submit the Store Hub business application and Owner-designated Manager information.');
      return;
    }
    if (!ownershipForm.ownerRepresentativeName.trim()) {
      setError('Legal Owner full name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownershipForm.ownerEmail.trim())) {
      setError('A valid legal Owner email address is required for Admin verification and recovery contact.');
      return;
    }
    if (!ownershipForm.contactNumber.trim()) {
      setError('Contact number is required.');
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
          Record the legal Owner separately from the operational Manager. Admin uses the Owner information during business verification and recovery.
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
          is performed by the business <strong>Manager</strong>. A Seller is an operational worker
          who does not manage the business.
        </p>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleContinue} noValidate>
        <div style={{ marginBottom: 18 }}>
          <p style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#334155', margin: 0 }}>
            The legal business Owner must submit this application. The operational Manager is designated separately in Step 1.
          </p>
        </div>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <FieldGroup label="Your Role in the Business" required isDark={isDark}>
            <SelectInput
              value={ownershipForm.role}
              onChange={(e) => update('role', e.target.value)}
              required
              isDark={isDark}
            >
              <option value="OWNER">Legal Owner</option>
            </SelectInput>
          </FieldGroup>
          <FieldGroup label="Legal Owner Full Name" required isDark={isDark}>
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

        <FieldGroup label="Legal Owner Email" hint="Used by Admin for Owner contact, verification, and recovery; it is not the Manager's sign-in ID." required isDark={isDark}>
          <TextInput
            type="email"
            value={ownershipForm.ownerEmail}
            onChange={(e) => update('ownerEmail', e.target.value)}
            placeholder="owner@example.com"
            maxLength={254}
            required
            isDark={isDark}
          />
        </FieldGroup>

        <div className="sh-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14 }}>
          <FieldGroup label="Legal Owner Contact Phone" required isDark={isDark}>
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
    if (!complianceForm.registrationType || !complianceForm.registrationNumber.trim()) {
      setError('Business registration type and number are required.');
      return;
    }
    if (!files.GOVERNMENT_ID_FRONT || !files.PROOF_OF_ADDRESS || !files.BUSINESS_REGISTRATION) {
      setError('Upload the legal Owner ID front, proof of business address, and business registration document.');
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
        <SectionHead title="Legal Owner Identification Details" subtitle="Personal identity credentials of the legal business Owner" isDark={isDark} />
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
              <option value="LOCAL_BUSINESS_PERMIT">Local Mayor’s / Business Permit</option>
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

// ── STEP 5: Owner application review ────────────────────────────────────────
function Step5Payout({ acknowledged,setAcknowledged,onBack,onSubmit,busy,isDark }) {
  const [error,setError]=useState('');
  function submit(event) {
    event.preventDefault();
    if(!acknowledged) return setError('Confirm that you are the legal business Owner and that the Manager details are your designation.');
    setError('');onSubmit();
  }
  return <section
    style={{
      background: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
      border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
      borderRadius: 16,
      padding: 24,
    }}
  >
    <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', margin: 0 }}>
      Step 5: Review and submit the Owner application
    </h2>
    <p style={{ margin: '8px 0 0', fontSize: 14, color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.5 }}>
      Payout details are set up later by the provisioned Manager. This application records the legal Owner and the Owner-designated Manager for Admin review.
    </p>
    <ErrorBanner message={error}/>
    <form onSubmit={submit} style={{ display: 'grid', gap: 20, marginTop: 20 }}>
      <label
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 12,
          background: isDark ? 'rgba(255,255,255,0.08)' : '#f8fafc',
          border: isDark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
          borderRadius: 12,
          padding: 16,
          color: isDark ? '#f8fafc' : '#1e293b',
          fontSize: 14,
          lineHeight: 1.5,
          cursor: 'pointer',
        }}
      >
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(event)=>setAcknowledged(event.target.checked)}
          style={{ marginTop: 4, accentColor: '#10b981', flex: '0 0 auto' }}
        />
        <span>
          I am the legal business Owner submitting this application. The Owner information and the designated Manager employee information are accurate. I understand Admin reviews the Owner and business evidence, then provisions the Manager account after business verification. This submission does not create a Store Hub account for the Owner.
        </span>
      </label>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
        <SecondaryButton onClick={onBack} disabled={busy} isDark={isDark}>← Back to verification details</SecondaryButton>
        <PrimaryButton type="submit" id="register-business-submit" busy={busy}>{busy?'Submitting Owner application…':'Submit Owner application'}</PrimaryButton>
      </div>
    </form>
  </section>;
}

// ── REGISTRATION SUCCESS / PENDING STATE VIEW ───────────────────────────────

function RegistrationSuccess({ result }) {
  const [resending,setResending]=useState(false);
  const [resendMessage,setResendMessage]=useState('');
  async function resendVerification() {
    setResending(true);setResendMessage('');
    try {
      await authAPI.resendStoreHubPublicOwnerVerification(result.businessId,result.legalOwnerEmail);
      setResendMessage('If the application and email match, a fresh Owner verification link has been sent.');
    } catch { setResendMessage('A verification link could not be sent. Please retry later.'); }
    finally {setResending(false);}
  }
  return <section className="rounded-2xl border border-emerald-200 bg-white p-8 text-center">
    <div className="text-5xl">✅</div>
    <h2 className="mt-3 text-2xl font-extrabold">Owner application submitted</h2>
    <p className="mt-3 text-sm text-slate-600"><strong>{result.businessName}</strong> is awaiting Admin review. Verify the legal Owner email before Admin can approve the business. {result.emailVerificationSent?'A verification link was sent.':'The verification email was not confirmed as delivered.'}</p>
    {!result.ownerEmailVerified&&<div className="mt-4"><button type="button" onClick={resendVerification} disabled={resending} className="rounded-lg border border-emerald-800 px-4 py-2 text-sm font-semibold text-emerald-900 disabled:opacity-60">{resending?'Sending…':'Resend Owner verification link'}</button>{resendMessage&&<p role="status" className="mt-2 text-sm text-slate-600">{resendMessage}</p>}</div>}
    <dl className="mx-auto mt-5 grid max-w-xl gap-2 text-left text-sm">
      <div><dt className="font-semibold">Owner-designated Manager</dt><dd>{result.designatedManagerName} · {result.designatedManagerEmail}</dd></div>
      <div><dt className="font-semibold">Application reference</dt><dd className="break-all font-mono">{result.registrationId}</dd></div>
      <div><dt className="font-semibold">Business reference</dt><dd className="break-all font-mono">{result.businessId}</dd></div>
      <div><dt className="font-semibold">Status</dt><dd>{result.businessVerificationStatus}</dd></div>
    </dl>
    <p className="mt-5 text-xs text-slate-500">The Owner has no Store Hub account. Admin provisions the Manager account after business verification. The Manager receives a separate one-time setup code and Store Hub Employee ID.</p>
  </section>;
}

// ── EXISTING RELATIONSHIP NOTICE ─────────────────────────────────────────────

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
  const { user, storeHubContext, loading } = useAuth();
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
  const [files, setFiles] = useState({});
  const [acknowledged, setAcknowledged] = useState(false);

  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successResult, setSuccessResult] = useState(null);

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
        latitude: businessForm.latitude || undefined,
        longitude: businessForm.longitude || undefined,
        city: 'Davao City',
        region: 'Davao del Sur',
        postalCode: businessForm.postalCode.trim(),
        country: 'Philippines',
        businessContactNumber: businessForm.businessContactNumber.trim(),
        businessEmail: businessForm.businessEmail.trim() || undefined,
        websiteSocial: businessForm.websiteSocial.trim() || undefined,
        designatedManagerName: [accountForm.firstName,accountForm.middleName,accountForm.lastName].map((part)=>part.trim()).filter(Boolean).join(' '),
        designatedManagerEmail: accountForm.email.trim().toLowerCase(),
        designatedManagerPhone: accountForm.phone.trim(),
        legalOwnerName: ownershipForm.ownerRepresentativeName.trim(),
        legalOwnerEmail: ownershipForm.ownerEmail.trim().toLowerCase(),
        legalOwnerPhone: ownershipForm.contactNumber.trim() || businessForm.businessContactNumber.trim(),
        governmentIdType: complianceForm.governmentIdType,
        governmentIdNumber: complianceForm.governmentIdNumber.trim(),
        registrationType: complianceForm.registrationType,
        registrationNumber: complianceForm.registrationNumber.trim() || undefined,
        taxIdentificationNumber: complianceForm.taxIdentificationNumber.trim() || undefined,
        taxNotApplicable: complianceForm.taxNotApplicable,
        proofOfAddressType: complianceForm.proofOfAddressType,
      };
      const result = await authAPI.registerBusiness(payload,files,idempotencyKey);
      setSuccessResult({
        ...result,
        designatedManagerName: payload.designatedManagerName,
        designatedManagerEmail: payload.designatedManagerEmail,
        legalOwnerEmail: payload.legalOwnerEmail,
        ownerEmailVerified: false,
      });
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
      return <RegistrationSuccess result={successResult} isDark={isDark} />;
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
            accountForm={accountForm}
            setAccountForm={setAccountForm}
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
