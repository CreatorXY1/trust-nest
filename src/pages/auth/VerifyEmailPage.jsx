import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import { authAPI } from '../../services/api';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const { user, refreshUser } = useAuth();
  const attemptedToken = useRef('');
  const [state, setState] = useState({ loading: true, success: false, message: '' });

  useEffect(() => {
    if (!token) {
      setState({ loading: false, success: false, message: 'This email verification link is missing its token.' });
      return undefined;
    }
    if (attemptedToken.current === token) return undefined;
    attemptedToken.current = token;
    let mounted = true;
    authAPI.verifyEmail(token)
      .then(async (result) => {
        if (user) await refreshUser().catch(() => {});
        if (mounted) setState({ loading: false, success: true, message: result.message });
      })
      .catch((error) => { if (mounted) setState({ loading: false, success: false, message: error.message ?? 'This email verification link is invalid or expired.' }); });
    return () => { mounted = false; };
  }, [token, refreshUser, user]);

  return (
    <div className="mx-auto max-w-xl">
      <article className="glass rounded-2xl p-6 md:p-8 text-center">
        <p className="seller-auth-card__eyebrow">Home Essential & Tools Portal Account Security</p>
        <h1 className="text-3xl font-display font-bold">Email verification</h1>
        <p className={`mt-4 rounded-xl border px-4 py-3 text-sm ${state.loading ? 'border-blue-200 bg-blue-50 text-blue-700' : state.success ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {state.loading ? 'Verifying your email address…' : state.message}
        </p>
        {!state.loading && <Link to={state.success ? (user?.role === 'seller' ? '/seller/onboarding?step=2' : '/login') : '/seller/login'} className="mt-5 inline-block"><Button type="button">{state.success ? (user?.role === 'seller' ? 'Continue to Seller Onboarding' : 'Return to Sign In') : 'Return to Seller Sign In'}</Button></Link>}
      </article>
    </div>
  );
}
