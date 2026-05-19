import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { PageLoader } from '../../../components/ui/Spinner';
import SellerHeader from './SellerHeader';
import SellerSidebar from './SellerSidebar';
import SellerFooter from './SellerFooter';
import '../styles/material-dark.css';

/**
 * Material Dark layout shell for the seller portal.
 * Provides auth protection + the full dark-themed chrome
 * (header, sidebar, content area, footer).
 */
export default function MaterialSellerLayout() {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role !== 'admin') {
    if (role !== 'seller') return <Navigate to="/seller/onboarding" replace />;
    if (sellerType !== 'business') return <Navigate to="/seller/onboarding" replace />;
  }

  return (
    <div className="md-shell">
      <SellerHeader />

      <div className="md-body">
        <SellerSidebar />

        <main className="md-main">
          <div className="md-content">
            <Outlet />
          </div>

          <SellerFooter />
        </main>
      </div>
    </div>
  );
}
