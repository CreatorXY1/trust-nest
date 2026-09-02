import { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { authAPI } from '../../services/api';

export default function ForgotPasswordPage({ portal = 'buyer' }) {
  const isSellerPortal = portal === 'seller';
  const isDevEnv = import.meta.env.VITE_APP_ENV !== 'production';
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [devResetUrl, setDevResetUrl] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Email is required.');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSuccess('');
      setDevResetUrl('');

      const data = await authAPI.forgotPassword({ email: email.trim(), portal });
      setSuccess(data.message ?? 'If your account exists, a reset link was generated.');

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
    <div className="max-w-md mx-auto">
      <article className="glass rounded-2xl p-6 md:p-7">
        <h1 className="text-3xl font-display font-bold mb-2">{isSellerPortal ? 'Seller Portal password reset' : 'Forgot Password'}</h1>
        <p className="text-slate-muted mb-6">
          Enter your {isSellerPortal ? 'company ' : ''}email and we will generate a password reset link.
        </p>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 mb-4">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 mb-4">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <Input
            type="email"
            label={isSellerPortal ? 'Company Email' : 'Email'}
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Button type="submit" fullWidth loading={loading}>
            Send Reset Link
          </Button>
        </form>

        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
          Reset link reminder: you have <strong>10 minutes</strong> to reset your password, and the link can be used <strong>only once</strong>.
        </div>

        {devResetUrl && isDevEnv && (
          <div className="mt-4 rounded-lg border border-gold-400/30 bg-gold-100 p-3">
            <p className="text-xs text-gold-600 mb-1">Development reset link</p>
            <a
              href={devResetUrl}
              className="text-sm text-gold-500 hover:text-gold-600 break-all"
            >
              {devResetUrl}
            </a>
          </div>
        )}

        <p className="text-sm text-slate-muted mt-5 text-center">
          Remembered your password?{' '}
          <Link to={isSellerPortal ? '/seller/login' : '/login'} className="text-gold-500 hover:text-gold-600">
            Back to sign in
          </Link>
        </p>
      </article>
    </div>
  );
}
