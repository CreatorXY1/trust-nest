import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SocketProvider } from './context/SocketContext';
import { NotificationProvider } from './context/NotificationContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';

import Layout, { BuyerProtectedLayout, ProtectedLayout } from './components/layout/Layout';
import { SellerLayout, SellerProtectedLayout } from './components/layout/SellerLayout';
import SellerAuthLayout from './components/layout/SellerAuthLayout';
import { DeliveryPortalProtectedLayout } from './components/layout/DeliveryPortalLayout';
import { ManagerPortalPage, StoreHubAuthenticatedLayout, StoreHubGuestLayout, StoreHubRoleLayout, StoreHubStatusPage } from './components/layout/StoreHubRoleLayout';
import Chatbot from './components/Chatbot';

import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import StoreHubForgotPasswordPage from './pages/auth/StoreHubForgotPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import StoreHubResetPasswordPage from './pages/auth/StoreHubResetPasswordPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';
import SellerRegistrationGuidePage from './pages/seller/SellerRegistrationGuidePage';
import ProductListPage from './pages/products/ProductListPage';
import ProductDetailPage from './pages/products/ProductDetailPage';
import CartPage from './pages/cart/CartPage';
import CheckoutPage from './pages/checkout/CheckoutPage';
import { OrderListPage, OrderDetailPage } from './pages/orders/OrderPages';
import MessagesPage from './pages/messages/MessagesPage';
import ProfilePage from './pages/profile/ProfilePage';
import DisputesPage from './pages/disputes/DisputesPage';
import FeedbackPage from './pages/feedback/FeedbackPage';
import SellerOnboardingPage from './pages/seller/SellerOnboardingPage';
import SellerDashboardPage from './pages/seller/SellerDashboardPage';
import SellerProductsPage from './pages/seller/SellerProductsPage';
import SellerOrdersPage from './pages/seller/SellerOrdersPage';
import SellerMessagesPage from './pages/seller/SellerMessagesPage';
import SellerAnalyticsPage from './pages/seller/SellerAnalyticsPage';
import SellerCustomersPage from './pages/seller/SellerCustomersPage';
import SellerSettingsPage from './pages/seller/SellerSettingsPage';
import SellerFeedbackPage from './pages/seller/SellerFeedbackPage';
import SellerEscrowPage from './pages/seller/SellerEscrowPage';
import SellerDisputesPage from './pages/seller/SellerDisputesPage';
import StoreHubLoginPage from './pages/auth/StoreHubLoginPage';
import StoreHubBusinessRegistrationPage from './pages/storeHub/StoreHubBusinessRegistrationPage';
import StoreHubOwnerEmailConfirmationPage from './pages/storeHub/StoreHubOwnerEmailConfirmationPage';
import StoreHubManagerRecoveryPage from './pages/storeHub/StoreHubManagerRecoveryPage';
import StoreHubSetupAccountPage from './pages/storeHub/StoreHubSetupAccountPage';
import DeliveryWorkerPortalPage from './pages/delivery/DeliveryWorkerPortalPage';

function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
      <div className="text-8xl font-bold font-display gradient-gold mb-4">404</div>
      <h2 className="text-2xl font-bold font-display mb-3">Page not found</h2>
      <p className="text-slate-muted mb-8">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <a
        href="/"
        className="px-6 py-3 bg-gold-400 text-white font-semibold rounded-xl hover:bg-gold-500 transition-all"
      >
        Go Home
      </a>
    </div>
  );
}

function PortalAwareChrome({ isDeliveryHost }) {
  const location = useLocation();
  const isDeliveryPortal = isDeliveryHost || location.pathname.startsWith('/delivery');
  const isLoginPage = ['/login', '/register', '/store-hub/login'].includes(location.pathname);
  const isStoreHubStandalone = ['/store-hub/setup-account', '/store-hub/manager-recovery'].includes(location.pathname);
  const isStoreHubManager = location.pathname === '/manager';

  useEffect(() => {
    document.title = isDeliveryPortal ? 'Home Essential & Tools Portal Delivery Portal' : 'Home Essential & Tools Portal — Shop with Confidence';
    document.body.classList.toggle('storehub-manager-active', isStoreHubManager);
    return () => document.body.classList.remove('storehub-manager-active');
  }, [isDeliveryPortal, isStoreHubManager]);

  return isDeliveryPortal || isLoginPage || isStoreHubStandalone ? null : <Chatbot storeHubManager={isStoreHubManager} />;
}

export default function App() {
  const isDeliveryHost = typeof window !== 'undefined'
    && ['delivery.trustnest.me', 'delivery.localhost'].includes(window.location.hostname.toLowerCase());

  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <CurrencyProvider>
            <CartProvider>
              <SocketProvider>
                <NotificationProvider>
                  <Routes>
                    {/* ── Public routes ── */}
                    <Route element={<Layout />}>
                      <Route path="/" element={isDeliveryHost ? <Navigate to="/delivery" replace /> : <HomePage />} />
                      <Route path="/about" element={<AboutPage />} />
                      <Route path="/products" element={<ProductListPage />} />
                      <Route path="/products/:id" element={<ProductDetailPage />} />
                      <Route path="/stores" element={<Navigate to="/products" replace />} />
                      <Route path="/cart" element={<CartPage />} />
                      {/* On the delivery host /login IS the Store Hub login.
                          Buyer sessions are bounced by the Store Hub guest
                          guard; on the marketplace host /login stays the
                          buyer login and must never be guarded. */}
                      {isDeliveryHost ? (
                        <Route element={<StoreHubGuestLayout />}>
                          <Route path="/login" element={<StoreHubLoginPage />} />
                        </Route>
                      ) : (
                        <Route path="/login" element={<LoginPage />} />
                      )}
                      {/* Store Hub entry pages: anonymous visitors and Store
                          Hub staff only. An authenticated buyer session is
                          redirected to /?portal_conflict=store_hub by
                          StoreHubGuestLayout — buyers reach the Store Hub by
                          signing out (or signing in with a business account),
                          never by editing the URL. */}
                      <Route element={<StoreHubGuestLayout />}>
                        <Route path="/store-hub/login" element={<StoreHubLoginPage />} />
                        {/* Store Hub (business) password recovery. Manager, Seller,
                            and Delivery Worker accounts use these routes — never the
                            buyer-facing pages above. */}
                        <Route path="/store-hub/forgot-password" element={<StoreHubForgotPasswordPage />} />
                        <Route path="/store-hub/reset-password" element={<StoreHubResetPasswordPage />} />
                      </Route>
                      {/* The separate Seller and Delivery login portals have been
                          removed. Every Manager, Seller, and Delivery Worker now
                          signs in through the single Store Hub login page; the
                          legacy paths redirect there so no link ever dead-ends. */}
                      <Route path="/seller/login" element={<Navigate to="/store-hub/login" replace />} />
                      <Route path="/delivery/login" element={<Navigate to="/store-hub/login" replace />} />
                      <Route path="/register" element={<RegisterPage />} />
                      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                      <Route path="/reset-password" element={<ResetPasswordPage />} />
                      <Route path="/verify-email" element={<VerifyEmailPage />} />
                      <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                      <Route path="*" element={<NotFound />} />
                    </Route>

                    {/* ── Dedicated Seller Portal authentication ── */}
                    <Route element={<SellerAuthLayout />}>
                      <Route path="/seller/register" element={<Navigate to="/store-hub/register-business" replace />} />
                      <Route path="/seller/register-business" element={<Navigate to="/store-hub/register-business" replace />} />
                      <Route path="/seller/forgot-password" element={<ForgotPasswordPage portal="seller" />} />
                      <Route path="/seller/reset-password" element={<ResetPasswordPage portal="seller" />} />
                      <Route path="/seller/auth/callback" element={<OAuthCallbackPage />} />
                    </Route>

                    {/* Business registration accepts verified buyer identities as
                        prospective managers before a Store Hub relationship exists. */}
                    <Route element={<StoreHubGuestLayout allowBuyerRegistration />}>
                      <Route path="/store-hub/register-business" element={<StoreHubBusinessRegistrationPage />} />
                    </Route>

                    {/* Public seller information stays in the buyer-facing shell so it is
                      available to buyers without changing account context. */}
                    <Route element={<Layout />}>
                      <Route path="/seller/register-guide" element={<SellerRegistrationGuidePage />} />
                    </Route>

                    {/* Owner verification owns the same standalone Store Hub shell as
                        invitation setup and Manager recovery. */}
                    <Route element={<StoreHubGuestLayout />}>
                      <Route path="/store-hub/verify-owner" element={<StoreHubOwnerEmailConfirmationPage />} />
                    </Route>

                    {/* Invitation redemption owns its own shell so the buyer
                        marketplace navigation cannot appear during account setup. */}
                    <Route element={<StoreHubGuestLayout />}>
                      <Route path="/store-hub/setup-account" element={<StoreHubSetupAccountPage />} />
                      <Route path="/store-hub/manager-recovery" element={<StoreHubManagerRecoveryPage />} />
                    </Route>

                    {/* ── Buyer-only routes ── */}
                    <Route element={<BuyerProtectedLayout />}>
                      <Route path="/buyer" element={<Navigate to="/buyer/dashboard" replace />} />
                      <Route path="/buyer/dashboard" element={<HomePage />} />
                      <Route path="/checkout" element={<CheckoutPage />} />
                      <Route path="/orders" element={<OrderListPage />} />
                      <Route path="/orders/:id" element={<OrderDetailPage />} />
                      <Route path="/disputes" element={<DisputesPage />} />
                    </Route>

                    {/* ── Auth-required routes ── */}
                    <Route element={<ProtectedLayout />}>
                      <Route path="/messages" element={<MessagesPage />} />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="/feedback" element={<FeedbackPage />} />
                    </Route>

                    {/* ── Seller onboarding (seller portal only) ── */}
                    <Route element={<SellerLayout />}>
                      <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
                    </Route>

                    {/* ── Seller portal ── */}
                    <Route element={<SellerProtectedLayout />}>
                      <Route path="/seller" element={<Navigate to="/seller/dashboard" replace />} />
                      <Route path="/seller/dashboard" element={<SellerDashboardPage />} />
                      <Route path="/seller/analytics" element={<SellerAnalyticsPage />} />
                      <Route path="/seller/products" element={<SellerProductsPage />} />
                      <Route path="/seller/orders" element={<SellerOrdersPage />} />
                      <Route path="/seller/customers" element={<SellerCustomersPage />} />
                      <Route path="/seller/messages" element={<SellerMessagesPage />} />
                      <Route path="/seller/escrow" element={<SellerEscrowPage />} />
                      <Route path="/seller/disputes" element={<SellerDisputesPage />} />
                      <Route path="/seller/settings" element={<SellerSettingsPage />} />
                      <Route path="/seller/feedback" element={<SellerFeedbackPage />} />
                      {/* Redirect legacy links for listings, inventory, profile and appearance */}
                      <Route path="/seller/listings" element={<Navigate to="/seller/products?tab=listings" replace />} />
                      <Route path="/seller/inventory" element={<Navigate to="/seller/products?tab=inventory" replace />} />
                      <Route path="/seller/appearance" element={<Navigate to="/seller/settings?tab=appearance" replace />} />
                      <Route path="/seller/profile" element={<Navigate to="/seller/settings?tab=profile" replace />} />
                    </Route>
                    <Route element={<DeliveryPortalProtectedLayout />}>
                      <Route path="/delivery" element={<DeliveryWorkerPortalPage />} />
                    </Route>
                    <Route element={<StoreHubRoleLayout role="manager" />}>
                      <Route path="/manager" element={<ManagerPortalPage />} />
                    </Route>
                    <Route element={<StoreHubAuthenticatedLayout />}>
                      <Route path="/store-hub/status" element={<StoreHubStatusPage />} />
                    </Route>
                  </Routes>

                  <PortalAwareChrome isDeliveryHost={isDeliveryHost} />
                </NotificationProvider>
              </SocketProvider>
            </CartProvider>
          </CurrencyProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
