import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SocketProvider } from './context/SocketContext';
import { NotificationProvider } from './context/NotificationContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';

import Layout, { BuyerProtectedLayout, ProtectedLayout } from './components/layout/Layout';
import { SellerLayout, SellerProtectedLayout } from './components/layout/SellerLayout';
import SellerAuthLayout from './components/layout/SellerAuthLayout';
import Chatbot from './components/Chatbot';

import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';
import SellerLoginPage from './pages/seller/SellerLoginPage';
import SellerRegistrationPage from './pages/seller/SellerRegistrationPage';
import SellerRegistrationGuidePage from './pages/seller/SellerRegistrationGuidePage';
import ProductListPage from './pages/products/ProductListPage';
import ProductDetailPage from './pages/products/ProductDetailPage';
import StoreSearchPage from './pages/stores/StoreSearchPage';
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
import DeliveryWorkspacePage from './pages/seller/DeliveryWorkspacePage';
import AdminEscrowCenterPage from './pages/admin/AdminEscrowCenterPage';
import AdminDisputesPage from './pages/admin/AdminDisputesPage';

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

export default function App() {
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
                      <Route path="/" element={<HomePage />} />
                      <Route path="/about" element={<AboutPage />} />
                      <Route path="/products" element={<ProductListPage />} />
                      <Route path="/products/:id" element={<ProductDetailPage />} />
                      <Route path="/stores" element={<StoreSearchPage />} />
                      <Route path="/cart" element={<CartPage />} />
                      <Route path="/login" element={<LoginPage />} />
                      <Route path="/register" element={<RegisterPage />} />
                      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                      <Route path="/reset-password" element={<ResetPasswordPage />} />
                      <Route path="/verify-email" element={<VerifyEmailPage />} />
                      <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                      <Route path="*" element={<NotFound />} />
                    </Route>

                    {/* ── Dedicated Seller Portal authentication ── */}
                    <Route element={<SellerAuthLayout />}>
                      <Route path="/seller/login" element={<SellerLoginPage />} />
                      <Route path="/seller/register" element={<SellerRegistrationPage />} />
                      <Route path="/seller/forgot-password" element={<ForgotPasswordPage portal="seller" />} />
                      <Route path="/seller/reset-password" element={<ResetPasswordPage portal="seller" />} />
                      <Route path="/seller/auth/callback" element={<OAuthCallbackPage />} />
                    </Route>

                    {/* Public seller information stays in the buyer-facing shell so it is
                      available to buyers without changing account context. */}
                    <Route element={<Layout />}>
                      <Route path="/seller/register-guide" element={<SellerRegistrationGuidePage />} />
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
                      <Route path="/admin/escrow" element={<AdminEscrowCenterPage />} />
                      <Route path="/admin/disputes" element={<AdminDisputesPage />} />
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
                      <Route path="/seller/delivery" element={<DeliveryWorkspacePage />} />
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
                  </Routes>

                  <Chatbot />
                </NotificationProvider>
              </SocketProvider>
            </CartProvider>
          </CurrencyProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
