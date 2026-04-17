import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SocketProvider } from './context/SocketContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';

import Layout, { BuyerProtectedLayout, ProtectedLayout } from './components/layout/Layout';
import { SellerLayout, SellerProtectedLayout } from './components/layout/SellerLayout';
import { ResellerLayout, ResellerProtectedLayout } from './components/layout/ResellerLayout';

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
import ResellerOnboardingPage from './pages/reseller/ResellerOnboardingPage';
import TradingMarketPage from './pages/trading/TradingMarketPage';
import TradingPostingPage from './pages/trading/TradingPostingPage';
import TradingPostDetailPage from './pages/trading/TradingPostDetailPage';
import TradingMyPostsPage from './pages/trading/TradingMyPostsPage';
import TradingChatPage from './pages/trading/TradingChatPage';
import ResellerDashboardPage from './pages/reseller/ResellerDashboardPage';
import ResellerProductsPage from './pages/reseller/ResellerProductsPage';
import ResellerListingsPage from './pages/reseller/ResellerListingsPage';
import ResellerOrdersPage from './pages/reseller/ResellerOrdersPage';
import ResellerMessagesPage from './pages/reseller/ResellerMessagesPage';
import ResellerProfilePage from './pages/reseller/ResellerProfilePage';

function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
      <div className="text-8xl font-bold font-display gradient-gold mb-4">404</div>
      <h2 className="text-2xl font-bold font-display mb-3">Page not found</h2>
      <p className="text-slate-muted mb-8">The page you're looking for doesn't exist or has been moved.</p>
      <a href="/" className="px-6 py-3 bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 font-semibold rounded-xl hover:brightness-110 transition-all">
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
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/disputes" element={<DisputesPage />} />
                  </Route>

                  {/* Protected routes (require auth) */}
                  <Route element={<ProtectedLayout />}>
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/feedback" element={<FeedbackPage />} />
                    {/* Trading Market routes */}
                    <Route path="/trading" element={<TradingMarketPage />} />
                    <Route path="/trading/post/new" element={<TradingPostingPage />} />
                    <Route path="/trading/post/:id" element={<TradingPostDetailPage />} />
                    <Route path="/trading/post/:id/edit" element={<TradingPostingPage />} />
                    <Route path="/trading/my-posts" element={<TradingMyPostsPage />} />
                    <Route path="/trading/chat/:conversationId" element={<TradingChatPage />} />
                  </Route>

                  {/* Seller onboarding (auth required) */}
                  <Route element={<SellerLayout />}>
                    <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
                  </Route>

                  {/* Seller portal (business seller/admin role required) */}
                  <Route element={<SellerProtectedLayout />}>
                    <Route path="/seller" element={<Navigate to="/seller/dashboard" replace />} />
                    <Route path="/seller/dashboard" element={<SellerDashboardPage />} />
                    <Route path="/seller/products" element={<SellerProductsPage />} />
                    <Route path="/seller/listings" element={<SellerListingsPage />} />
                    <Route path="/seller/orders" element={<SellerOrdersPage />} />
                    <Route path="/seller/messages" element={<SellerMessagesPage />} />
                    <Route path="/seller/profile" element={<SellerProfilePage />} />
                    <Route path="/seller/feedback" element={<FeedbackPage />} />
                  </Route>

                  {/* Reseller onboarding (auth required) */}
                  <Route element={<ResellerLayout />}>
                    <Route path="/reseller/onboarding" element={<ResellerOnboardingPage />} />
                  </Route>

                  {/* Reseller portal (reseller/admin role required) */}
                  <Route element={<ResellerProtectedLayout />}>
                    <Route path="/reseller" element={<Navigate to="/reseller/dashboard" replace />} />
                    <Route path="/reseller/dashboard" element={<ResellerDashboardPage />} />
                    <Route path="/reseller/products" element={<ResellerProductsPage />} />
                    <Route path="/reseller/listings" element={<ResellerListingsPage />} />
                    <Route path="/reseller/orders" element={<ResellerOrdersPage />} />
                    <Route path="/reseller/messages" element={<ResellerMessagesPage />} />
                    <Route path="/reseller/profile" element={<ResellerProfilePage />} />
                    <Route path="/reseller/feedback" element={<FeedbackPage />} />
                  </Route>
                </Routes>
              </SocketProvider>
            </CartProvider>
          </CurrencyProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
