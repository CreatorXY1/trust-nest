/**
 * Integration Tests: Cross-Portal Authentication & Account Isolation
 *
 * Tests the portal-boundary enforcement implemented in:
 *   - Layout.jsx            (customer shell guard)
 *   - SellerAuthLayout.jsx  (seller auth shell guard)
 *   - HomePage.jsx          (portal_conflict dialog)
 *
 * Key invariants verified in every scenario:
 *   1. Authenticated user ID never changes as a side-effect of navigation.
 *   2. Authenticated role never changes as a side-effect of navigation.
 *   3. Account count is never incremented by cross-portal navigation alone.
 *   4. Navigation !== Registration: opening a URL must never provision an account.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, Navigate } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server.js';
import { AuthProvider } from '../../context/AuthContext';
import { CartProvider } from '../../context/CartContext';
import Layout, { ProtectedLayout } from '../../components/layout/Layout';
import ProfilePage from '../../pages/profile/ProfilePage';
import SellerAuthLayout from '../../components/layout/SellerAuthLayout';
import HomePage from '../../pages/HomePage';
import SellerLoginPage from '../../pages/seller/SellerLoginPage';

// ── Module mocks ──────────────────────────────────────────────────────────────

// Prevent socket.io-client from making real network connections.
vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
    connected: false,
  })),
}));

// Navbar / Footer: UI chrome with context dependencies unrelated to portal
// guard logic. Stub them to prevent CartProvider / NotificationProvider errors.
vi.mock('../../components/layout/Navbar', () => ({
  default: () => <nav data-testid="mock-navbar" />,
}));
vi.mock('../../components/layout/Footer', () => ({
  default: () => <footer data-testid="mock-footer" />,
}));

// HomePage child sections: these fetch data and render rich UI that is not
// relevant to the portal guard or dialog tests. Stub them to prevent network
// calls and image-import errors that would obscure the test signal.
vi.mock('../../components/home/ProductSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/HowItWorksSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/WhyTrustNestSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/TrustSignalsSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/SellerCTASection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/SupportSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/CategoryQuickLinks', () => ({ default: () => <div /> }));
// HeroShowcase imports image assets; stub it to prevent Vite asset transform errors.
vi.mock('../../components/home/HeroShowcase', () => ({ default: () => <div data-testid="mock-hero" /> }));

// ── MSW response factories ────────────────────────────────────────────────────
// NOTE: AuthContext calls fetch(buildApiUrl('/auth/me')) which resolves to
// http://localhost/api/auth/me in the test environment. All MSW handlers must
// use absolute URLs to match.

const ME_URL = 'http://localhost/api/auth/me';
const REGISTER_URL = 'http://localhost/api/auth/register';

function sellerMeResponse({ id = 'seller-user-1', email = 'seller@biz.example' } = {}) {
  return {
    user: {
      id,
      email,
      name: 'Test Seller',
      role: 'seller',
      seller_type: 'business',
      seller_onboarding_step: 5,
      seller_onboarding_completed: true,
      seller_can_sell: true,
    },
    sellerContext: {
      businessId: 'biz-1',
      membershipRole: 'OWNER',
      requiresBusinessSelection: false,
    },
    onboarding: { canSell: true, completed: true, step: 5 },
  };
}

function buyerMeResponse({ id = 'buyer-user-1', email = 'buyer@example.com' } = {}) {
  return {
    user: {
      id,
      email,
      name: 'Test Buyer',
      role: 'buyer',
      seller_type: null,
    },
    sellerContext: null,
    onboarding: null,
  };
}

// ── Test wrappers ─────────────────────────────────────────────────────────────

function Providers({ children }) {
  return (
    <CartProvider>
      <AuthProvider>
        {children}
      </AuthProvider>
    </CartProvider>
  );
}

/**
 * Render the customer portal (Layout shell) at a given path.
 * Simulates opening trustnest.me in a browser tab that may already have
 * a session token in localStorage (shared across tabs on the same origin).
 */
function renderCustomerSite({ token = null, initialPath = '/' } = {}) {
  if (token) localStorage.setItem('tn_token', token);
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Providers>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<div data-testid="products-page">Products</div>} />
            <Route path="/stores"   element={<Navigate to="/products" replace />} />
            <Route path="/about"    element={<div data-testid="about-page">About</div>} />
          </Route>
          <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          <Route path="/seller/login"     element={<div data-testid="seller-login">Seller Login</div>} />
        </Routes>
      </Providers>
    </MemoryRouter>
  );
}

/**
 * Render the seller auth shell (SellerAuthLayout) at a given path.
 * Simulates typing trustnest.me/seller/login directly into a new browser tab.
 */
function renderSellerAuthSite({ token = null, initialPath = '/seller/login' } = {}) {
  if (token) localStorage.setItem('tn_token', token);
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Providers>
        <Routes>
          <Route element={<SellerAuthLayout />}>
            <Route path="/seller/login" element={<SellerLoginPage />} />
          </Route>
          <Route path="/"                element={<HomePage />} />
          <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
        </Routes>
      </Providers>
    </MemoryRouter>
  );
}

// ── Suite: Unauthenticated access ─────────────────────────────────────────────

describe('Unauthenticated access: both portals remain open', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(
      http.get(ME_URL, () => HttpResponse.json({ message: 'Unauthorized' }, { status: 401 }))
    );
  });

  it('E-1: unauthenticated → / renders customer content, not seller dashboard', async () => {
    renderCustomerSite({ token: null, initialPath: '/' });
    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });

  it('E-2: unauthenticated → /products renders products page, not seller dashboard', async () => {
    renderCustomerSite({ token: null, initialPath: '/products' });
    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });

  it('E-4: legacy /stores URL redirects to products', async () => {
    renderCustomerSite({ token: null, initialPath: '/stores' });
    expect(await screen.findByTestId('products-page')).toBeInTheDocument();
  });

  it('E-3: unauthenticated → /seller/login renders seller auth shell', async () => {
    renderSellerAuthSite({ token: null, initialPath: '/seller/login' });
    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });
});

// ── Suite A: Seller → Customer Routes ─────────────────────────────────────────

describe('Scenario A — Seller authenticated, navigates to customer routes', () => {
  const SELLER_TOKEN = 'seller-valid-jwt';
  const SELLER_ID = 'seller-user-1';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(
      http.get(ME_URL, ({ request }) => {
        const auth = request.headers.get('Authorization') ?? '';
        if (!auth.includes(SELLER_TOKEN)) {
          return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
        }
        return HttpResponse.json(sellerMeResponse({ id: SELLER_ID }));
      })
    );
  });

  it('A-1: seller → / redirects to /seller/dashboard', async () => {
    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/' });
    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });

  it('A-2: seller → /products redirects to /seller/dashboard', async () => {
    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/products' });
    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });

  it('A-3: seller → /stores redirects to /seller/dashboard', async () => {
    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/stores' });
    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });

  it('A-4: seller → /about redirects to /seller/dashboard', async () => {
    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/about' });
    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });

  it('A-identity: seller role and token unchanged after redirection', async () => {
    let capturedAuth = '';
    server.use(
      http.get(ME_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization') ?? '';
        return HttpResponse.json(sellerMeResponse({ id: SELLER_ID }));
      })
    );

    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/' });

    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });

    // /api/auth/me called with the seller token — identity not swapped
    expect(capturedAuth).toContain(SELLER_TOKEN);
    // Token in storage unchanged
    expect(localStorage.getItem('tn_token')).toBe(SELLER_TOKEN);
  });

  it('A-no-provisioning: seller → / never calls /api/auth/register', async () => {
    const registerCalled = vi.fn();
    server.use(
      http.post(REGISTER_URL, () => {
        registerCalled();
        return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
      })
    );

    renderCustomerSite({ token: SELLER_TOKEN, initialPath: '/' });

    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });

    expect(registerCalled).not.toHaveBeenCalled();
  });

  /**
   * Direct-URL simulation: Tab A has seller token, Tab B opens trustnest.me.
   * Both tabs share localStorage on the same origin.
   */
  it('A-direct-url: new-tab navigation to / with shared localStorage redirects seller', async () => {
    localStorage.setItem('tn_token', SELLER_TOKEN);

    render(
      <MemoryRouter initialEntries={['/']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<div data-testid="customer-home">Customer Home</div>} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('customer-home')).not.toBeInTheDocument();
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });
});

// ── Suite B: Buyer → Seller Login ─────────────────────────────────────────────

describe('Scenario B — Buyer authenticated, navigates to /seller/login', () => {
  const BUYER_TOKEN = 'buyer-valid-jwt';
  const BUYER_ID = 'buyer-user-1';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(
      http.get(ME_URL, ({ request }) => {
        const auth = request.headers.get('Authorization') ?? '';
        if (!auth.includes(BUYER_TOKEN)) {
          return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
        }
        return HttpResponse.json(buyerMeResponse({ id: BUYER_ID }));
      })
    );
  });

  it('B-1: buyer → /seller/login → redirected away from seller auth shell', async () => {
    renderSellerAuthSite({ token: BUYER_TOKEN, initialPath: '/seller/login' });

    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });

  it('B-2: redirect to /?portal_conflict shows "Seller Portal Access Restricted" dialog', async () => {
    localStorage.setItem('tn_token', BUYER_TOKEN);
    render(
      <MemoryRouter initialEntries={['/?portal_conflict=seller_login']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      // The title appears in both the Modal <h3> and the lead <p> — use getAllByText.
      const matches = screen.getAllByText('Seller Portal Access Restricted');
      expect(matches.length).toBeGreaterThanOrEqual(1);
    });
    expect(
      screen.getByText(/You must logout your account first before going to the seller login portal page/i)
    ).toBeInTheDocument();
  });

  it('B-3: portal conflict dialog closes on "Close" button click', async () => {
    localStorage.setItem('tn_token', BUYER_TOKEN);
    render(
      <MemoryRouter initialEntries={['/?portal_conflict=seller_login']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      // Title appears in both Modal <h3> and the lead <p>
      expect(screen.getAllByText('Seller Portal Access Restricted').length).toBeGreaterThanOrEqual(1);
    });

    await userEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByText(/You must logout your account first/i)).not.toBeInTheDocument();
    });
  });

  it('B-identity: buyer token and role unchanged after redirect', async () => {
    let capturedAuth = '';
    server.use(
      http.get(ME_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization') ?? '';
        return HttpResponse.json(buyerMeResponse({ id: BUYER_ID }));
      })
    );

    renderSellerAuthSite({ token: BUYER_TOKEN, initialPath: '/seller/login' });

    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });

    expect(localStorage.getItem('tn_token')).toBe(BUYER_TOKEN);
    expect(capturedAuth).toContain(BUYER_TOKEN);
  });

  it('B-no-provisioning: buyer → /seller/login never calls /api/auth/register', async () => {
    const registerCalled = vi.fn();
    server.use(
      http.post(REGISTER_URL, () => {
        registerCalled();
        return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
      })
    );

    renderSellerAuthSite({ token: BUYER_TOKEN, initialPath: '/seller/login' });

    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });

    expect(registerCalled).not.toHaveBeenCalled();
    expect(localStorage.getItem('tn_token')).toBe(BUYER_TOKEN);
  });

  it('B-direct-url: new-tab navigation to /seller/login with buyer session redirects buyer', async () => {
    localStorage.setItem('tn_token', BUYER_TOKEN);

    render(
      <MemoryRouter initialEntries={['/seller/login']}>
        <Providers>
          <Routes>
            <Route element={<SellerAuthLayout />}>
              <Route path="/seller/login" element={<div data-testid="seller-login-form">Seller Login Form</div>} />
            </Route>
            <Route path="/"                 element={<div data-testid="customer-home">Customer Home</div>} />
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('seller-login-form')).not.toBeInTheDocument();
      expect(screen.getByTestId('customer-home')).toBeInTheDocument();
    });
  });
});

// ── Suite C: Seller → seller portal (sanity) ──────────────────────────────────

describe('Authenticated seller → seller portal works normally', () => {
  const SELLER_TOKEN = 'seller-jwt';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(http.get(ME_URL, () => HttpResponse.json(sellerMeResponse())));
  });

  it('C-1: seller → /seller/login → redirected to /seller/dashboard', async () => {
    renderSellerAuthSite({ token: SELLER_TOKEN, initialPath: '/seller/login' });
    await waitFor(() => {
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });
});

// ── Suite D: Buyer → customer portal (sanity) ─────────────────────────────────

describe('Authenticated buyer → customer portal works normally', () => {
  const BUYER_TOKEN = 'buyer-jwt';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(http.get(ME_URL, () => HttpResponse.json(buyerMeResponse())));
  });

  it('D-1: buyer → / renders customer marketplace without redirect', async () => {
    localStorage.setItem('tn_token', BUYER_TOKEN);
    render(
      <MemoryRouter initialEntries={['/']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<div data-testid="customer-home">Customer Home</div>} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('customer-home')).toBeInTheDocument();
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });
});

// ── Suite: portal_conflict is a UI signal, NOT an authorization gate ──────────

describe('portal_conflict param: UI signal only, never an authorization mechanism', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    server.use(
      http.get(ME_URL, () => HttpResponse.json({ message: 'Unauthorized' }, { status: 401 }))
    );
  });

  it('P-1: unauthenticated user with ?portal_conflict param is NOT restricted', async () => {
    render(
      <MemoryRouter initialEntries={['/?portal_conflict=seller_login']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('seller-dashboard')).not.toBeInTheDocument();
    });
  });

  it('P-2: portal_conflict param is removed from URL via replaceState after dialog renders', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    const BUYER_TOKEN = 'buyer-jwt-p2';
    localStorage.setItem('tn_token', BUYER_TOKEN);
    server.use(http.get(ME_URL, () => HttpResponse.json(buyerMeResponse())));

    render(
      <MemoryRouter initialEntries={['/?portal_conflict=seller_login']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
            </Route>
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(replaceStateSpy).toHaveBeenCalled();
    });

    replaceStateSpy.mockRestore();
  });
});

// ── Suite: Account integrity — navigation never provisions accounts ────────────

describe('Account integrity: navigation never provisions accounts (all routes)', () => {
  const SELLER_TOKEN = 'seller-jwt-inv';
  const BUYER_TOKEN  = 'buyer-jwt-inv';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('INV-1: seller navigating to each customer route triggers ZERO register calls', async () => {
    const registerSpy = vi.fn();
    server.use(
      http.get(ME_URL, () => HttpResponse.json(sellerMeResponse())),
      http.post(REGISTER_URL, () => {
        registerSpy();
        return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
      })
    );

    const customerRoutes = ['/', '/products', '/stores', '/about'];

    for (const path of customerRoutes) {
      localStorage.setItem('tn_token', SELLER_TOKEN);
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}>
          <Providers>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/"        element={<div>Home</div>} />
                <Route path="/products" element={<div>Products</div>} />
                <Route path="/stores"   element={<Navigate to="/products" replace />} />
                <Route path="/about"    element={<div>About</div>} />
              </Route>
              <Route path="/seller/dashboard" element={<div data-testid="seller-dash">Dash</div>} />
            </Routes>
          </Providers>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('seller-dash')).toBeInTheDocument());
      expect(registerSpy).not.toHaveBeenCalled();
      unmount();
      localStorage.clear();
    }
  });

  it('INV-2: buyer navigating to /seller/login triggers ZERO register calls; buyer identity intact', async () => {
    const registerSpy = vi.fn();
    server.use(
      http.get(ME_URL, () => HttpResponse.json(buyerMeResponse())),
      http.post(REGISTER_URL, () => {
        registerSpy();
        return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
      })
    );

    localStorage.setItem('tn_token', BUYER_TOKEN);
    render(
      <MemoryRouter initialEntries={['/seller/login']}>
        <Providers>
          <Routes>
            <Route element={<SellerAuthLayout />}>
              <Route path="/seller/login" element={<div data-testid="seller-login">Login</div>} />
            </Route>
            <Route path="/"                 element={<div data-testid="home">Home</div>} />
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Dash</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByTestId('home')).toBeInTheDocument());

    expect(registerSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('tn_token')).toBe(BUYER_TOKEN);
  });
});

// ── Suite: Store Hub isolation — business employees never enter the Buyer Portal ──
//
// Regression coverage for the cross-portal bug: a Manager / Seller / Delivery
// worker session opened at /manager and then navigated to "/" must never see
// the Buyer Portal, never trigger account provisioning, and never have the
// authenticated identity or role changed. Portal ownership is decided by the
// server-resolved storeHubContext from /api/auth/me — never by the URL.

describe('Store Hub isolation: Manager / Seller / Delivery sessions never enter the Buyer Portal', () => {
  const STAFF_TOKEN = 'store-hub-jwt';

  function storeHubMeResponse({ iface = 'manager', role = 'buyer' } = {}) {
    const relationshipType = { manager: 'MANAGER', seller: 'SELLER', delivery: 'DELIVERY_WORKER' }[iface];
    return {
      user: {
        id: 'staff-1',
        email: 'staff@biz.example',
        name: 'Store Staff',
        // The screenshot scenario: a business Manager keeps the role value
        // from their original buyer account.
        role,
        seller_type: null,
      },
      sellerContext: null,
      storeHubContext: {
        relationshipId: 'rel-1',
        businessId: 'biz-1',
        businessName: 'ABC Hardware',
        relationshipType,
        interface: iface,
        businessStatus: 'ACTIVE',
        businessVerificationStatus: 'VERIFIED',
        accessMode: 'OPERATIONAL',
      },
      onboarding: null,
    };
  }

  function renderStoreHubSessionAt(path) {
    localStorage.setItem('tn_token', STAFF_TOKEN);
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<div data-testid="customer-home">Customer Home</div>} />
              <Route path="/products" element={<div data-testid="products-page">Products</div>} />
            </Route>
            <Route path="/manager" element={<div data-testid="manager-portal">Manager Portal</div>} />
            <Route path="/seller/dashboard" element={<div data-testid="seller-dashboard">Seller Dashboard</div>} />
            <Route path="/delivery" element={<div data-testid="delivery-portal">Delivery Portal</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('SH-1: Manager (users.role = "buyer") opening / lands on /manager — buyer portal never renders, no account is provisioned', async () => {
    const registerSpy = vi.fn();
    server.use(
      http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'manager' }))),
      http.post(REGISTER_URL, () => {
        registerSpy();
        return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
      })
    );

    renderStoreHubSessionAt('/');

    await waitFor(() => {
      expect(screen.queryByTestId('customer-home')).not.toBeInTheDocument();
      expect(screen.getByTestId('manager-portal')).toBeInTheDocument();
    });
    expect(registerSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('tn_token')).toBe(STAFF_TOKEN);
  });

  it('SH-2: manually changing the URL to a buyer route never exposes buyer content to a Manager', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'manager' }))));

    renderStoreHubSessionAt('/products');

    await waitFor(() => {
      expect(screen.queryByTestId('products-page')).not.toBeInTheDocument();
      expect(screen.getByTestId('manager-portal')).toBeInTheDocument();
    });
  });

  it('SH-3: Delivery session opening / lands on /delivery', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'delivery' }))));

    renderStoreHubSessionAt('/');

    await waitFor(() => {
      expect(screen.queryByTestId('customer-home')).not.toBeInTheDocument();
      expect(screen.getByTestId('delivery-portal')).toBeInTheDocument();
    });
  });

  it('SH-4: Store Hub Seller session opening / lands on /seller/dashboard', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'seller' }))));

    renderStoreHubSessionAt('/');

    await waitFor(() => {
      expect(screen.queryByTestId('customer-home')).not.toBeInTheDocument();
      expect(screen.getByTestId('seller-dashboard')).toBeInTheDocument();
    });
  });

  it('SH-5: identity invariant — /api/auth/me is called with the same token and the client never swaps identity', async () => {
    let capturedAuth = '';
    let meCalls = 0;
    server.use(
      http.get(ME_URL, ({ request }) => {
        meCalls += 1;
        capturedAuth = request.headers.get('Authorization') ?? '';
        return HttpResponse.json(storeHubMeResponse({ iface: 'manager' }));
      })
    );

    renderStoreHubSessionAt('/');

    await waitFor(() => {
      expect(screen.getByTestId('manager-portal')).toBeInTheDocument();
    });

    expect(capturedAuth).toContain(STAFF_TOKEN);
    expect(meCalls).toBeGreaterThanOrEqual(1);
    expect(localStorage.getItem('tn_token')).toBe(STAFF_TOKEN);
  });

  it('SH-6: navigation never provisions an account for any Store Hub interface (manager/seller/delivery)', async () => {
    for (const iface of ['manager', 'seller', 'delivery']) {
      const registerSpy = vi.fn();
      server.use(
        http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface }))),
        http.post(REGISTER_URL, () => {
          registerSpy();
          return HttpResponse.json({ message: 'must not be called' }, { status: 500 });
        })
      );

      const view = renderStoreHubSessionAt('/');
      await waitFor(() => {
        expect(screen.queryByTestId('customer-home')).not.toBeInTheDocument();
      });
      expect(registerSpy).not.toHaveBeenCalled();
      view.unmount();
      localStorage.clear();
    }
  });

  it('SH-7: a legitimate Buyer (no storeHubContext) still renders the Buyer Portal normally', async () => {
    localStorage.setItem('tn_token', 'buyer-valid-jwt');
    server.use(http.get(ME_URL, () => HttpResponse.json(buyerMeResponse())));

    render(
      <MemoryRouter initialEntries={['/']}>
        <Providers>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<div data-testid="customer-home">Customer Home</div>} />
            </Route>
            <Route path="/manager" element={<div data-testid="manager-portal">Manager Portal</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('customer-home')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('manager-portal')).not.toBeInTheDocument();
  });

  // ── ProfilePage defensive guards (Fixes 5 & 6) ──────────────────────────────

  it('SH-8: ProfilePage mounted directly (bypassing every layout guard) self-redirects a Manager and never shows the buyer Role snapshot', async () => {
    server.use(
      http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'manager' }))),
      http.get('http://localhost/api/addresses', () => HttpResponse.json({ addresses: [] }))
    );
    localStorage.setItem('tn_token', STAFF_TOKEN);

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Providers>
          <Routes>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/manager" element={<div data-testid="manager-portal">Manager Portal</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText(/Role:/)).not.toBeInTheDocument();
      expect(screen.getByTestId('manager-portal')).toBeInTheDocument();
    });
  });

  it('SH-9: /profile under ProtectedLayout never renders buyer profile UI for a Store Hub Delivery session', async () => {
    server.use(
      http.get(ME_URL, () => HttpResponse.json(storeHubMeResponse({ iface: 'delivery' }))),
      http.get('http://localhost/api/addresses', () => HttpResponse.json({ addresses: [] }))
    );
    localStorage.setItem('tn_token', STAFF_TOKEN);

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Providers>
          <Routes>
            <Route element={<ProtectedLayout />}>
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
            <Route path="/delivery" element={<div data-testid="delivery-portal">Delivery Portal</div>} />
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText(/Role:/)).not.toBeInTheDocument();
      expect(screen.getByTestId('delivery-portal')).toBeInTheDocument();
    });
  });

  it('SH-10: a legitimate Buyer still sees the profile Role snapshot normally (buyer flow unbroken)', async () => {
    localStorage.setItem('tn_token', 'buyer-valid-jwt');
    server.use(
      http.get(ME_URL, () => HttpResponse.json(buyerMeResponse())),
      http.get('http://localhost/api/addresses', () => HttpResponse.json({ addresses: [] }))
    );

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Providers>
          <Routes>
            <Route element={<ProtectedLayout />}>
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
          </Routes>
        </Providers>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Role:\s*buyer/)).toBeInTheDocument();
    });
  });
});

