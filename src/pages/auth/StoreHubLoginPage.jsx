import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';
import AuthExperienceShell from '../../components/auth/AuthExperienceShell';
import Button from '../../components/ui/Button';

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
        className="store-hub-otp-modal"
      />
      <AuthExperienceShell experience="storeHub">
        <section className="tn-auth-card tn-auth-card--store-hub" aria-labelledby="store-hub-login-title">
          <p className="tn-auth-card__eyebrow">Store Hub team</p>
          <h1 id="store-hub-login-title">Sign in to Store Hub</h1>
          <p className="tn-auth-card__description">Use the Employee ID assigned to you and your password. Email remains available for contact, verification, and account recovery.</p>
          <div className="tn-auth-switch" role="group" aria-label="Choose sign-in experience">
            <button
              type="button"
              onClick={() => navigate('/login', { replace: true, state: location.state })}
              aria-pressed="false"
              className="tn-auth-switch__option"
            >
              <i className="ti ti-user" aria-hidden="true" /> Customer Account
            </button>
            <button
              type="button"
              aria-pressed="true"
              className="tn-auth-switch__option is-active"
            >
              <i className="ti ti-building-store" aria-hidden="true" /> Store Hub Team
            </button>
          </div>
          {error && <div role="alert" className="tn-auth-error">{error}</div>}
          <form className="tn-auth-form" onSubmit={handleSubmit}>
            <label className="tn-auth-field" htmlFor="store-hub-employee-id">Employee ID
              <input id="store-hub-employee-id" name="employeeId" autoComplete="username" type="text" required maxLength={12} placeholder="SH-000000001" value={form.employeeId}
                onChange={(event) => setForm((current) => ({ ...current, employeeId: event.target.value.toUpperCase() }))}
                className="form-input tn-auth-input" />
            </label>
            <label className="tn-auth-field" htmlFor="store-hub-password">Password
              <span className="tn-auth-password-wrap">
                <input id="store-hub-password" name="password" autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={form.password}
                  onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                  className="form-input tn-auth-input" />
                <button type="button" onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="password-toggle">
                  <i className={`ti ${showPassword ? 'ti-eye-off' : 'ti-eye'}`} aria-hidden="true" />
                </button>
              </span>
            </label>
            <div className="tn-auth-utility-row">
              <label className="tn-auth-remember">
              <input type="checkbox" checked={form.rememberMe}
                onChange={(event) => setForm((current) => ({ ...current, rememberMe: event.target.checked }))}
                className="tn-auth-checkbox" />
              <span>Remember me</span>
            </label>
            <Link to="/store-hub/forgot-password" className="tn-auth-link">Forgot password?</Link>
          </div>
            <Button type="submit" fullWidth loading={busy} className="tn-auth-primary">Sign in <i className="ti ti-arrow-right" aria-hidden="true" /></Button>
          </form>
          <nav className="tn-auth-pathways" aria-label="Other Store Hub access options">
            <p className="tn-auth-pathways__heading">Need a different kind of access?</p>
            <Link to="/store-hub/register-business" className="tn-auth-pathway"><i className="ti ti-building-store" aria-hidden="true" /><span><strong>Start Business Shop Registration</strong><small>Register a business for Home Essential & Tools Portal.</small></span><i className="ti ti-arrow-up-right" aria-hidden="true" /></Link>
            <Link to="/store-hub/setup-account" className="tn-auth-pathway"><i className="ti ti-mail-check" aria-hidden="true" /><span><strong>Set up an invited account</strong><small>For Seller or Delivery team invitations.</small></span><i className="ti ti-arrow-up-right" aria-hidden="true" /></Link>
            <Link to="/store-hub/manager-recovery" className="tn-auth-pathway"><i className="ti ti-key" aria-hidden="true" /><span><strong>Recover Manager access</strong><small>Request owner-authorized Admin review.</small></span><i className="ti ti-arrow-up-right" aria-hidden="true" /></Link>
          </nav>
        </section>
      </AuthExperienceShell>
    </>
  );
}
