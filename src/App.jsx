import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SocketProvider } from './context/SocketContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';

import Layout, { BuyerProtectedLayout, ProtectedLayout } from './components/layout/Layout';
import { SellerLayout, SellerProtectedLayout } from './components/layout/SellerLayout';
import MaterialSellerLayout from './pages/seller/components/MaterialSellerLayout';
import Chatbot from './components/Chatbot';

import HomePage from './pages/HomePage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';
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
import SellerListingsPage from './pages/seller/SellerListingsPage';
import SellerOrdersPage from './pages/seller/SellerOrdersPage';
import SellerMessagesPage from './pages/seller/SellerMessagesPage';
import SellerProfilePage from './pages/seller/SellerProfilePage';
import SellerAnalyticsPage from './pages/seller/SellerAnalyticsPage';
import SellerInventoryPage from './pages/seller/SellerInventoryPage';
import SellerSettingsPage from './pages/seller/SellerSettingsPage';

function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
      <div className="text-8xl font-bold font-display gradient-gold mb-4">404</div>
      <h2 className="text-2xl font-bold font-display mb-3">Page not found</h2>
      <p className="text-slate-muted mb-8">The page you're looking for doesn't exist or has been moved.</p>
      <a href="/" className="px-6 py-3 bg-gold-400 text-white font-semibold rounded-xl hover:bg-gold-500 transition-all">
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
                <Routes>
                  {/* Public routes */}
                  <Route element={<Layout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/products" element={<ProductListPage />} />
                    <Route path="/products/:id" element={<ProductDetailPage />} />
                    <Route path="/cart" element={<CartPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>

                  {/* Buyer routes (buyer account required) */}
                  <Route element={<BuyerProtectedLayout />}>
                    <Route path="/checkout" element={<CheckoutPage />} />
                    <Route path="/orders" element={<OrderListPage />} />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                    <Route path="/disputes" element={<DisputesPage />} />
                  </Route>

                  {/* Protected routes (require auth) */}
                  <Route element={<ProtectedLayout />}>
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/feedback" element={<FeedbackPage />} />
                  </Route>

                  {/* Seller onboarding (auth required) */}
                  <Route element={<SellerLayout />}>
                    <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
                  </Route>

                  {/* Seller portal — Material Dark pages */}
                  <Route element={<MaterialSellerLayout />}>
                    <Route path="/seller" element={<Navigate to="/seller/dashboard" replace />} />
                    <Route path="/seller/dashboard" element={<SellerDashboardPage />} />
                    <Route path="/seller/analytics" element={<SellerAnalyticsPage />} />
                  </Route>

                  {/* Seller portal — remaining pages (original layout) */}
                  <Route element={<SellerProtectedLayout />}>
                    <Route path="/seller/products" element={<SellerProductsPage />} />
                    <Route path="/seller/listings" element={<SellerListingsPage />} />
                    <Route path="/seller/orders" element={<SellerOrdersPage />} />
                    <Route path="/seller/inventory" element={<SellerInventoryPage />} />
                    <Route path="/seller/messages" element={<SellerMessagesPage />} />
                    <Route path="/seller/profile" element={<SellerProfilePage />} />
                    <Route path="/seller/settings" element={<SellerSettingsPage />} />
                    <Route path="/seller/feedback" element={<FeedbackPage />} />
                  </Route>
                </Routes>
                <Chatbot />
              </SocketProvider>
            </CartProvider>
          </CurrencyProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
