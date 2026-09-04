import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';
import BuyerSellerTransitionGuard, { useBuyerSellerTransition } from '../../components/auth/BuyerSellerTransitionGuard';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

function getRedirectPath(location, onboarding) {
  const from = location.state?.from;
  if (typeof from === 'string' && from.startsWith('/seller') && from !== '/seller/dashboard') return from;
  if (onboarding && !onboarding.completed && !onboarding.canSell) {
    const step = Math.min(5, Math.max(2, Number(onboarding.step) || 2));
    return `/seller/onboarding?step=${step}`;
  }
  return typeof from === 'string' && from.startsWith('/seller') ? from : '/seller/dashboard';
}

export default function SellerLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login, verifyOtp, resendOtp, selectSellerBusiness, loading, isAuthenticated, user, sellerContext } = useAuth();
  const [form, setForm] = useState({ email: '', password: '', rememberMe: false });
  const [otpState, setOtpState] = useState({
    isOpen: false,
    otpSessionId: '',
    maskedEmail: '',
    expiresIn: OTP_EXPIRES_IN_SECONDS,
  });
  const [selection, setSelection] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(() => searchParams.get('error') ?? '');
  const { isAuthenticatedBuyer, requestTransition, dialog } = useBuyerSellerTransition('/seller/login');

  const memberships = useMemo(
    () => selection?.memberships ?? sellerContext?.memberships ?? [],
    [selection, sellerContext]
  );

  useEffect(() => {
    if (sellerContext?.requiresBusinessSelection) setSelection(sellerContext);
  }, [sellerContext]);

  useEffect(() => {
    if (!loading && isAuthenticatedBuyer) requestTransition();
  }, [loading, isAuthenticatedBuyer, requestTransition]);

  if (loading) return null;
  if (isAuthenticatedBuyer) {
    return (
      <section className="seller-auth-transition-state seller-auth-card" aria-labelledby="seller-transition-title">
        <p className="seller-auth-card__eyebrow">Seller Portal</p>
        <h1 id="seller-transition-title">Seller sign in is a separate workspace.</h1>
        <p className="seller-auth-card__description">Log out of the buyer account to continue with company seller sign in.</p>
        {dialog}
      </section>
    );
  }
  if (isAuthenticated && user?.role === 'seller' && !selection && !sellerContext?.requiresBusinessSelection) {
    return <Navigate to={getRedirectPath(location, { step: user.seller_onboarding_step, completed: user.seller_onboarding_completed, canSell: user.seller_can_sell })} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError('Company email and password are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const data = await login({
        portal: 'seller',
        email: form.email.trim(),
        password: form.password,
        rememberMe: form.rememberMe,
      });

      if (data?.otpRequired) {
        setOtpState({
          isOpen: true,
          otpSessionId: data.otpSessionId,
          maskedEmail: data.maskedEmail,
          expiresIn: data.expiresIn || OTP_EXPIRES_IN_SECONDS,
        });
        return;
      }

      if (data.sellerContext?.requiresBusinessSelection) {
        setSelection(data.sellerContext);
        return;
      }
      navigate(getRedirectPath(location, data.onboarding), { replace: true });
    } catch (err) {
      setError(err.message ?? 'Seller sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpVerify({ otpSessionId, code }) {
    const data = await verifyOtp({ otpSessionId, code });
    setOtpState((prev) => ({ ...prev, isOpen: false }));

    if (data.sellerContext?.requiresBusinessSelection) {
      setSelection(data.sellerContext);
      return;
    }
    navigate(getRedirectPath(location, data.onboarding), { replace: true });
  }

  async function handleSelectBusiness(businessId) {
    try {
      setSubmitting(true);
      setError('');
      const data = await selectSellerBusiness(businessId);
      navigate(getRedirectPath(location, data.onboarding), { replace: true });
    } catch (err) {
      setError(err.message ?? 'Business selection failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (selection) {
    return (
      <section className="seller-auth-card seller-auth-card--wide">
        <p className="seller-auth-card__eyebrow">Seller Portal</p>
        <h1>Choose a business</h1>
        <p className="seller-auth-card__description">Your account is authorized for more than one business. Select the workspace you want to open.</p>
        {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="mt-6 grid gap-3">
          {memberships.map((membership) => (
            <button
              key={membership.businessId}
              type="button"
              disabled={submitting}
              onClick={() => handleSelectBusiness(membership.businessId)}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
            >
              <span>
                <span className="block font-semibold text-slate-900">{membership.business?.displayName ?? 'TrustNest business'}</span>
                <span className="mt-1 block text-xs uppercase tracking-wide text-slate-500">{membership.role ?? 'Staff'}</span>
              </span>
              <span className="text-sm font-semibold text-emerald-700">Open workspace →</span>
            </button>
          ))}
        </div>
      </section>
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
        title="Seller Sign In Verification"
        subtitle="For your security, enter the 6-digit verification code sent to your company email."
      />

      <section className="seller-auth-card" aria-labelledby="seller-login-title">
        <p className="seller-auth-card__eyebrow">Seller Portal</p>
        <h1 id="seller-login-title">Company Seller Sign In</h1>
        <p className="seller-auth-card__description">Use the company email assigned to you by your business administrator.</p>

        {(error || searchParams.get('error')) && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error || searchParams.get('error')}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Input
            type="email"
            label="Company Email"
            required
            autoComplete="email"
            value={form.email}
            onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
          />
          <Input
            type="password"
            label="Password"
            required
            autoComplete="current-password"
            value={form.password}
            onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
          />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 dark:text-slate-300 select-none">
              <input
                type="checkbox"
                checked={form.rememberMe}
                onChange={(e) => setForm((prev) => ({ ...prev, rememberMe: e.target.checked }))}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
              />
              <span>Remember me</span>
            </label>
            <Link to="/seller/forgot-password" className="seller-auth-card__footer-link text-sm">Forgot password?</Link>
          </div>
          <Button type="submit" fullWidth loading={submitting}>Sign in to Seller Portal</Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          or
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <GoogleSignInButton portal="seller" companyEmail={form.email} fullWidth />

        <p className="mt-6 text-center text-sm text-slate-600">
          Need a seller account?{' '}
          <BuyerSellerTransitionGuard destination="/seller/register">
            {(requestTransition) => (
              <Link to="/seller/register" onClick={requestTransition} className="seller-auth-card__footer-link">
                Register my business shop
              </Link>
            )}
          </BuyerSellerTransitionGuard>
        </p>
      </section>
    </>
  );
}
