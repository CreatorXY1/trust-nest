import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../services/api';

/**
 * StoreHubForgotPasswordPage — business-account (Manager / Seller / Delivery
 * Worker) password-reset request.
 *
 * This is a Store Hub entry point, not a restyled copy of the buyer flow: it
 * posts `portal: 'store_hub'` so the backend only issues a reset link to an
 * account that holds an active Store Hub relationship, and the generated link
 * returns to the Store Hub reset route. Buyer `/forgot-password` behaviour is
 * untouched.
 */
export default function StoreHubForgotPasswordPage() {
  const isDevEnv = import.meta.env.VITE_APP_ENV !== 'production';
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [devResetUrl, setDevResetUrl] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Company email is required.');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSuccess('');
      setDevResetUrl('');

      const data = await authAPI.forgotPassword({ email: email.trim(), portal: 'store_hub' });
      setSuccess(data.message ?? 'If an account exists, a reset link was generated.');

      if (data.resetUrl) {
        setDevResetUrl(data.resetUrl);
      }
    } catch (err) {
      setError(err.message ?? 'Failed to process password reset request.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="seller-auth-card" aria-labelledby="store-hub-forgot-password-title">
      <p className="seller-auth-card__eyebrow">Store Hub</p>
      <h1 id="store-hub-forgot-password-title">Business account password reset</h1>
      <p className="seller-auth-card__description">
        Enter your company email and we will generate a password reset link for your
        Store Hub account (Manager, Seller, or Delivery Worker).
      </p>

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
          Company email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? 'Sending…' : 'Send Reset Link'}
        </button>
      </form>

      <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
        Reset link reminder: you have <strong>10 minutes</strong> to reset your
        password, and the link can be used <strong>only once</strong>.
      </div>

      {devResetUrl && isDevEnv && (
        <div className="mt-4 rounded-lg border border-gold-400/30 bg-gold-100 p-3">
          <p className="text-xs text-gold-600 mb-1">Development reset link</p>
          <a href={devResetUrl} className="text-sm text-gold-500 hover:text-gold-600 break-all">
            {devResetUrl}
          </a>
        </div>
      )}

      <p className="mt-5 text-sm text-slate-600">
        Remembered your password?{' '}
        <Link to="/store-hub/login" className="font-semibold text-emerald-800 hover:underline">
          Back to Store Hub sign in
        </Link>
      </p>
    </section>
  );
}
