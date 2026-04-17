import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { SocketProvider } from './context/SocketContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';

import Layout, { BuyerProtectedLayout, ProtectedLayout } from './components/layout/Layout';

import HomePage from './pages/HomePage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';
import CartPage from './pages/cart/CartPage';
import CheckoutPage from './pages/checkout/CheckoutPage';
import { OrderListPage, OrderDetailPage } from './pages/orders/OrderPages';
import MessagesPage from './pages/messages/MessagesPage';
import ProfilePage from './pages/profile/ProfilePage';
import DisputesPage from './pages/disputes/DisputesPage';
import FeedbackPage from './pages/feedback/FeedbackPage';
import TradingMarketPage from './pages/trading/TradingMarketPage';
import TradingPostingPage from './pages/trading/TradingPostingPage';
import TradingPostDetailPage from './pages/trading/TradingPostDetailPage';
import TradingMyPostsPage from './pages/trading/TradingMyPostsPage';
import TradingChatPage from './pages/trading/TradingChatPage';
import ComingSoonPage from './pages/ComingSoonPage';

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
                    <Route
                      path="/products"
                      element={(
                        <ComingSoonPage
                          eyebrow="Buyer Marketplace"
                          title="Buyer product browsing is coming soon"
                          description="We have paused the buyer marketplace while we focus on improving the trading market experience."
                          note="Trade listings are live today. Buyer product discovery and shopping pages will return in a future release."
                          primaryAction={{ label: 'Open Trading Market', to: '/trading' }}
                          secondaryAction={{ label: 'Go Home', to: '/' }}
                        />
                      )}
                    />
                    <Route
                      path="/products/:id"
                      element={(
                        <ComingSoonPage
                          eyebrow="Buyer Marketplace"
                          title="This buyer product page is coming soon"
                          description="Direct product browsing is temporarily locked while TrustNest focuses on the trading market."
                          note="You can still explore active trade listings and connect with traders from the market feed."
                          primaryAction={{ label: 'Browse Trade Listings', to: '/trading' }}
                          secondaryAction={{ label: 'Go Home', to: '/' }}
                        />
                      )}
                    />
                    <Route path="/cart" element={<CartPage />} />
                    <Route path="/trading" element={<TradingMarketPage />} />
                    <Route path="/trading/post/:id" element={<TradingPostDetailPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                    <Route
                      path="/seller/*"
                      element={(
                        <ComingSoonPage
                          eyebrow="Seller Portal"
                          title="Seller access is coming soon"
                          description="Seller login, onboarding, and portal tools are temporarily unavailable while we focus on the trading market first."
                          note="Buyer access and trade listings remain available today."
                          primaryAction={{ label: 'Go to Buyer Login', to: '/login?portal=buyer' }}
                          secondaryAction={{ label: 'Open Trading Market', to: '/trading' }}
                        />
                      )}
                    />
                    <Route
                      path="/reseller/*"
                      element={(
                        <ComingSoonPage
                          eyebrow="Reseller Portal"
                          title="Reseller access is coming soon"
                          description="Reseller sign in, registration, and dashboard tools are on hold for now while TrustNest focuses on the trading market."
                          note="We will reopen reseller access once that workflow is ready."
                          primaryAction={{ label: 'Go to Buyer Login', to: '/login?portal=buyer' }}
                          secondaryAction={{ label: 'Open Trading Market', to: '/trading' }}
                        />
                      )}
                    />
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
                    <Route path="/trading/post/new" element={<TradingPostingPage />} />
                    <Route path="/trading/post/:id/edit" element={<TradingPostingPage />} />
                    <Route path="/trading/my-posts" element={<TradingMyPostsPage />} />
                    <Route path="/trading/chat/:conversationId" element={<TradingChatPage />} />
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
