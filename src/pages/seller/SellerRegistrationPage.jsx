import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useBuyerSellerTransition } from '../../components/auth/BuyerSellerTransitionGuard';
import RegisterPage from '../auth/RegisterPage';

export default function SellerRegistrationPage() {
  const { loading } = useAuth();
  const { isAuthenticatedBuyer, requestTransition, dialog } = useBuyerSellerTransition('/seller/register');

  useEffect(() => {
    if (!loading && isAuthenticatedBuyer) requestTransition();
  }, [loading, isAuthenticatedBuyer, requestTransition]);

  if (loading) return null;
  if (isAuthenticatedBuyer) {
    return (
      <section className="seller-auth-transition-state seller-auth-card" aria-labelledby="seller-registration-transition-title">
        <p className="seller-auth-card__eyebrow">Seller Portal</p>
        <h1 id="seller-registration-transition-title">Log out before creating a seller account.</h1>
        <p className="seller-auth-card__description">Seller registration is a separate account context. Your buyer session must be closed before the registration form opens.</p>
        {dialog}
      </section>
    );
  }

  return <RegisterPage sellerPortal />;
}
