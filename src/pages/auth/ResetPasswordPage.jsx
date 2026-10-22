import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { authAPI } from '../../services/api';

export default function ResetPasswordPage({ portal = 'buyer' }) {
  const isSellerPortal = portal === 'seller';
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const token = useMemo(() => searchParams.get('token') ?? '', [searchParams]);

  const [form, setForm] = useState({
    newPassword: '',
    confirmPassword: '',
  });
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

      await authAPI.resetPassword({
        token,
        newPassword: form.newPassword,
      });

      setSuccess('Password reset successful. Redirecting to sign in...');
      setTimeout(() => navigate(isSellerPortal ? '/seller/login' : '/login', { replace: true }), 1200);
    } catch (err) {
      setError(err.message ?? 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto">
      <article className="glass rounded-2xl p-6 md:p-7">
        <h1 className="text-3xl font-display font-bold mb-2">{isSellerPortal ? 'Reset Seller Portal password' : 'Reset Password'}</h1>
        <p className="text-slate-muted mb-6">
          Set a new password for your {isSellerPortal ? 'Seller Portal ' : 'Home Essential & Tools Portal '}account.
        </p>

        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700 mb-4">
          Security reminder: this reset link expires in 10 minutes and can only be used once.
        </div>

        {!token && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 mb-4">
            Invalid reset link. Please request a new one.
          </div>
        )}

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
            type="password"
            label="New Password"
            required
            autoComplete="new-password"
            value={form.newPassword}
            onChange={(event) => setForm((prev) => ({ ...prev, newPassword: event.target.value }))}
          />
          <Input
            type="password"
            label="Confirm Password"
            required
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={(event) => setForm((prev) => ({ ...prev, confirmPassword: event.target.value }))}
          />
          <Button type="submit" fullWidth loading={loading} disabled={!token}>
            Reset Password
          </Button>
        </form>

        <p className="text-sm text-slate-muted mt-5 text-center">
          <Link to={isSellerPortal ? '/seller/login' : '/login'} className="text-gold-500 hover:text-gold-600">
            Back to sign in
          </Link>
        </p>
      </article>
    </div>
  );
}
