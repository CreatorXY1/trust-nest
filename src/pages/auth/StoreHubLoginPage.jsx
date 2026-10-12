import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

function pathForContext(context) {
  if (context?.accessMode !== 'OPERATIONAL' && context?.relationshipType !== 'MANAGER') {
    return '/store-hub/status';
  }
  switch (context?.interface) {
    case 'manager': return '/manager';
    case 'seller': return '/seller/dashboard';
    case 'delivery': return '/delivery';
    default: return '/store-hub/status';
  }
}

export default function StoreHubLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, verifyOtp, resendOtp, storeHubContext, isAuthenticated } = useAuth();
  const [form, setForm] = useState(() => ({
    employeeId: new URLSearchParams(location.search).get('employeeId') ?? '',
    password: '',
    rememberMe: false,
  }));
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState({ open: false, sessionId: '', maskedEmail: '', expiresIn: OTP_EXPIRES_IN_SECONDS });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const continueToInterface = useCallback((context) => {
    const from = location.state?.from;
    // Always honour an explicit return to the business registration page,
    // regardless of the user's portal interface — a newly signed-in user
    // should land back on the page they came from.
    if (typeof from === 'string' && from === '/store-hub/register-business') {
      navigate(from, { replace: true });
      return;
    }
    const rolePath = pathForContext(context);
    const allowedPrefix = context?.interface === 'seller' ? '/seller/'
      : context?.interface === 'delivery' ? '/delivery'
        : context?.interface === 'manager' ? '/manager' : '/store-hub/status';
    navigate(typeof from === 'string' && from.startsWith(allowedPrefix) ? from : rolePath, { replace: true });
  }, [location.state, navigate]);

  useEffect(() => {
    if (isAuthenticated && storeHubContext) continueToInterface(storeHubContext);
  }, [continueToInterface, isAuthenticated, storeHubContext]);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login({
        portal: 'store_hub',
        employeeId: form.employeeId.trim().toUpperCase(),
        password: form.password,
        rememberMe: form.rememberMe,
      });
      if (result?.otpRequired) {
        setOtp({ open: true, sessionId: result.otpSessionId, maskedEmail: result.maskedEmail,
          expiresIn: result.expiresIn || OTP_EXPIRES_IN_SECONDS });
        return;
      }
      if (result.storeHubSetupRequired) {
        navigate('/store-hub/register-business', { replace: true });
      } else {
        continueToInterface(result.storeHubContext);
      }
    } catch (loginError) {
      setError(loginError?.message || 'Sign in could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleOtpVerify({ otpSessionId, code }) {
    try {
      const result = await verifyOtp({ otpSessionId, code });
      setOtp((current) => ({ ...current, open: false }));
      if (result.storeHubSetupRequired) {
        navigate('/store-hub/register-business', { replace: true });
      } else {
        continueToInterface(result.storeHubContext);
      }
      return result;
    } catch (verifyError) {
      setError(verifyError?.message || 'The verification code could not be confirmed.');
      throw verifyError;
    }
  }

  return (
    <>
      <OtpVerificationModal
        isOpen={otp.open}
        onClose={() => setOtp((current) => ({ ...current, open: false }))}
        otpSessionId={otp.sessionId}
        maskedEmail={otp.maskedEmail}
        expiresIn={otp.expiresIn}
        onVerify={handleOtpVerify}
        onResend={resendOtp}
        title="Store Hub sign-in verification"
        subtitle="Enter the verification code sent to your account email."
      />
      <section className="seller-auth-card" aria-labelledby="store-hub-login-title">
        <p className="seller-auth-card__eyebrow">Store Hub</p>
        <h1 id="store-hub-login-title">Sign in to Store Hub</h1>
        <p className="seller-auth-card__description">Sign in with the Employee ID assigned to you and your password. Email is used for contact, verification, and account recovery.</p>
        {error && <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Employee ID
            <input autoComplete="username" type="text" required maxLength={12} placeholder="SH-000000001" value={form.employeeId}
              onChange={(event) => setForm((current) => ({ ...current, employeeId: event.target.value.toUpperCase() }))}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
          </label>
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Password
            <div className="relative flex items-center">
              <input autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={form.password}
                onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-12 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              <button type="button" onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="password-toggle" tabIndex={-1}>
                <i className={`ti ${showPassword ? 'ti-eye-off' : 'ti-eye'}`} aria-hidden="true" />
              </button>
            </div>
          </label>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none text-sm text-slate-600">
              <input type="checkbox" checked={form.rememberMe}
                onChange={(event) => setForm((current) => ({ ...current, rememberMe: event.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-500/30" />
              <span>Remember me</span>
            </label>
            <Link to="/store-hub/forgot-password" className="text-sm font-semibold text-emerald-800 hover:underline">Forgot password?</Link>
          </div>
          <button type="submit" disabled={busy}
            className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-5 text-sm text-slate-600">
          Registering a new business? <Link to="/store-hub/register-business" className="font-semibold text-emerald-800 hover:underline">Start Business Shop Registration</Link>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Invited to a business? <Link to="/store-hub/setup-account" className="font-semibold text-emerald-800 hover:underline">Set up your Seller or Delivery account</Link>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Lost Manager access? <Link to="/store-hub/manager-recovery" className="font-semibold text-emerald-800 hover:underline">Request Owner-authorized Admin review</Link>
        </p>
      </section>
    </>
  );
}
