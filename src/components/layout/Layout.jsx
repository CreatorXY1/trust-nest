import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import AnnouncementBar from './AnnouncementBar';
import { PageLoader } from '../ui/Spinner';
import { useAuth } from '../../context/AuthContext';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

function Shell({ children }) {
  return (
    <div className="buyer-shell min-h-screen flex flex-col bg-white">
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1 pt-6 pb-16">
        <div className="page-container">{children}</div>
      </main>
      <Footer />
    </div>
  );
}

export default function Layout() {
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export function ProtectedLayout() {
  const { loading, isAuthenticated } = useAuth();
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

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export function BuyerProtectedLayout() {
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
  if (!isBuyerUser(user)) {
    return <Navigate to={getPortalHome(user)} replace />;
  }

  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
