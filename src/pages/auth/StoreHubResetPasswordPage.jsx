import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authAPI } from '../../services/api';
import { clearAllDeviceTokens } from '../../utils/authSession';

/**
 * StoreHubResetPasswordPage — business-account password completion step.
 *
 * Consumes the single-use, 10-minute token issued by the Store Hub forgot
 * password flow. Reset is portal-scoped on the request side; the token itself
 * resolves to exactly one user, and completing the reset revokes every trusted
 * device server-side, so this page also sweeps local device tokens to mirror
 * that revocation. No session token is created here — the user signs in again.
 */
export default function StoreHubResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const token = useMemo(() => searchParams.get('token') ?? '', [searchParams]);

  const [form, setForm] = useState({ newPassword: '', confirmPassword: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();

    if (!token) {
      setError('Missing reset token. Request a new password reset link.');
      return;
    }
    if (!form.newPassword || !form.confirmPassword) {
      setError('Please complete all password fields.');
      return;
    }
    if (form.newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSuccess('');

      await authAPI.resetPassword({ token, newPassword: form.newPassword });

      // The backend already revoked all trusted devices for this account.
      // Mirror that locally so no stale device trust survives in this browser.
      clearAllDeviceTokens();

      setSuccess('Password reset successful. Redirecting to Store Hub sign in…');
      setTimeout(() => navigate('/store-hub/login', { replace: true }), 1200);
    } catch (err) {
      setError(err.message ?? 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="seller-auth-card" aria-labelledby="store-hub-reset-password-title">
      <p className="seller-auth-card__eyebrow">Store Hub</p>
      <h1 id="store-hub-reset-password-title">Set a new business account password</h1>
      <p className="seller-auth-card__description">
        Choose a new password for your Store Hub account (Manager, Seller, or Delivery Worker).
      </p>

      <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700">
        Security reminder: this reset link expires in 10 minutes and can only be used once.
      </div>

      {!token && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          Invalid reset link. Please request a new one.
        </div>
      )}

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          New password
          <input
            type="password"
            name="newPassword"
            required
            autoComplete="new-password"
            value={form.newPassword}
            onChange={(event) => setForm((prev) => ({ ...prev, newPassword: event.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        <label className="grid gap-2 text-sm font-medium text-slate-700">
          Confirm new password
          <input
            type="password"
            name="confirmPassword"
            required
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={(event) => setForm((prev) => ({ ...prev, confirmPassword: event.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        <button
          type="submit"
          disabled={loading || !token}
          className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? 'Resetting…' : 'Reset Password'}
        </button>
      </form>

      <p className="mt-5 text-sm text-slate-600">
        <Link to="/store-hub/login" className="font-semibold text-emerald-800 hover:underline">
          Back to Store Hub sign in
        </Link>
      </p>
    </section>
  );
}
