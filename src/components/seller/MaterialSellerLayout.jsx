import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import SellerHeader from './SellerHeader';
import SellerSidebar from './SellerSidebar';
import SellerFooter from './SellerFooter';
import '../../pages/seller/styles/material-dark.css';

function MaterialSellerShell({ children }) {
  return (
    <div className="md-shell">
      <SellerHeader />
      <div className="md-body">
        <SellerSidebar />
        <main className="md-main">
          <div className="md-content">{children}</div>
          <SellerFooter />
        </main>
      </div>
    </div>
  );
}

export default function MaterialSellerLayout() {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role === 'admin') {
    return (
      <MaterialSellerShell>
        <Outlet />
      </MaterialSellerShell>
    );
  }

  if (role !== 'seller' || sellerType !== 'business') {
    return <Navigate to="/seller/onboarding" replace />;
  }

  return (
    <MaterialSellerShell>
      <Outlet />
    </MaterialSellerShell>
  );
}
