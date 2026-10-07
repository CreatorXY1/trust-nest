/**
 * Unit Tests: Store Hub guest boundary (StoreHubGuestLayout)
 *
 * Regression coverage for the broken-access-control report: an authenticated
 * buyer session could open ANY /store-hub/* entry page (login, business
 * registration, invitation setup, manager recovery, …) by editing the URL.
 *
 * Invariants verified here:
 *   1. A buyer session is redirected out of every Store Hub entry route to
 *      /?portal_conflict=store_hub (the buyer portal shows the notification
 *      dialog; the redirect — not the query parameter — is the authz gate).
 *   2. Unauthenticated visitors still reach the entry pages (they are how
 *      Managers / Sellers / Delivery Workers sign in and businesses register).
 *   3. Store Hub staff sessions pass — including Managers whose users.role
 *      column still says 'buyer' (portal ownership comes from storeHubContext).
 *   4. src/App.jsx wires EVERY Store Hub route through StoreHubGuestLayout,
 *      while the marketplace buyer login stays unguarded.
 *   5. HomePage renders the Store Hub variant of the portal-conflict dialog.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { StoreHubGuestLayout } from '../../components/layout/StoreHubRoleLayout';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => useAuthMock() }));

// HomePage section components are UI chrome unrelated to the dialog signal;
// stub them (mirrors crossPortalAuth) so render/network noise stays out of
// the assertions. Must live at module scope so the hoisting applies to the
// dynamic HomePage import below.
vi.mock('../../components/home/ProductSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/HowItWorksSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/WhyTrustNestSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/TrustSignalsSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/SellerCTASection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/SupportSection', () => ({ default: () => <div /> }));
vi.mock('../../components/home/CategoryQuickLinks', () => ({ default: () => <div /> }));

// Every /store-hub/* route App.jsx must guard with StoreHubGuestLayout.
const GUEST_PATHS = [
  '/store-hub/login',
  '/store-hub/forgot-password',
  '/store-hub/reset-password',
  '/store-hub/register-business',
  '/store-hub/verify-owner',
  '/store-hub/manager-recovery',
  '/store-hub/setup-account',
];

const BUYER_SESSION = {
  loading: false,
  isAuthenticated: true,
  user: { id: 'buyer-1', role: 'buyer', email: 'jeffrey@example.com' },
  storeHubContext: null,
};

const ANONYMOUS_SESSION = {
  loading: false,
  isAuthenticated: false,
  user: null,
  storeHubContext: null,
};

// A Manager keeps the 'buyer' role value from their original account — the
// server-resolved storeHubContext is what must let them through.
const MANAGER_SESSION = {
  loading: false,
  isAuthenticated: true,
  user: { id: 'staff-1', role: 'buyer', email: 'manager@biz.example' },
  storeHubContext: {
    relationshipId: 'rel-1',
    businessId: 'biz-1',
    interface: 'manager',
    relationshipType: 'MANAGER',
    accessMode: 'OPERATIONAL',
  },
};

function renderGuestRoutes(initialPath) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<StoreHubGuestLayout />}>
          {GUEST_PATHS.map((path) => (
            <Route key={path} path={path} element={<p>store-hub-page {path}</p>} />
          ))}
        </Route>
        <Route path="/" element={<p>buyer-home-page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('StoreHubGuestLayout — buyer sessions are blocked from Store Hub entry routes', () => {
  it.each(GUEST_PATHS)('buyer typing %s lands on the buyer portal, never the Store Hub page', async (path) => {
    useAuthMock.mockReturnValue(BUYER_SESSION);
    renderGuestRoutes(path);

    expect(await screen.findByText('buyer-home-page')).toBeInTheDocument();
    expect(screen.queryByText(`store-hub-page ${path}`)).not.toBeInTheDocument();
  });
});

describe('StoreHubGuestLayout — legitimate visitors still reach the entry pages', () => {
  it.each(GUEST_PATHS)('unauthenticated visitor can open %s', async (path) => {
    useAuthMock.mockReturnValue(ANONYMOUS_SESSION);
    renderGuestRoutes(path);

    expect(await screen.findByText(`store-hub-page ${path}`)).toBeInTheDocument();
    expect(screen.queryByText('buyer-home-page')).not.toBeInTheDocument();
  });

  it('Store Hub staff (users.role still "buyer") pass the guard via storeHubContext', async () => {
    useAuthMock.mockReturnValue(MANAGER_SESSION);
    renderGuestRoutes('/store-hub/login');

    expect(await screen.findByText('store-hub-page /store-hub/login')).toBeInTheDocument();
    expect(screen.queryByText('buyer-home-page')).not.toBeInTheDocument();
  });

  it('shows the loader during auth bootstrap instead of flashing Store Hub UI', () => {
    useAuthMock.mockReturnValue({ ...BUYER_SESSION, loading: true });
    renderGuestRoutes('/store-hub/login');

    expect(screen.getByText(/Loading TrustNest/i)).toBeInTheDocument();
    expect(screen.queryByText('store-hub-page /store-hub/login')).not.toBeInTheDocument();
    expect(screen.queryByText('buyer-home-page')).not.toBeInTheDocument();
  });
});

describe('App.jsx route wiring — every Store Hub route is behind the guard', () => {
  const appSource = readFileSync('src/App.jsx', 'utf8');

  function guardedRouteBodies() {
    return [...appSource.matchAll(/<Route element=\{<StoreHubGuestLayout \/>\}>([\s\S]*?)<\/Route>/g)]
      .map((match) => match[1])
      .join('\n');
  }

  it('declares four Store Hub guest-guard groups (entry, lifecycle, registration, delivery login)', () => {
    const groupCount = [...appSource.matchAll(/<Route element=\{<StoreHubGuestLayout \/>\}/g)].length;
    expect(groupCount).toBe(4);
  });

  it.each(GUEST_PATHS)('%s renders inside a StoreHubGuestLayout group', (path) => {
    expect(guardedRouteBodies()).toContain(`path="${path}"`);
  });

  it('guards the Store Hub login exposed at /login on the delivery host', () => {
    expect(guardedRouteBodies()).toContain('path="/login"');
    expect(guardedRouteBodies()).toContain('<StoreHubLoginPage />');
  });

  it('never wraps the marketplace buyer login in the Store Hub guard', () => {
    expect(guardedRouteBodies()).not.toContain('<LoginPage />');
    expect(appSource).toContain('element={<LoginPage />}');
  });

  it('keeps the authenticated Store Hub layouts for /store-hub/status and /manager', () => {
    expect(appSource).toContain('<Route path="/store-hub/status" element={<StoreHubStatusPage />} />');
    expect(appSource).toContain('<Route path="/manager" element={<ManagerPortalPage />} />');
  });
});

describe('HomePage — Store Hub portal-conflict notification dialog', () => {
  async function renderHomePage(initialEntry) {
    const { default: HomePage } = await import('../../pages/HomePage');
    return render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('shows "Store Hub Access Restricted" when bounced with ?portal_conflict=store_hub', async () => {
    useAuthMock.mockReturnValue(BUYER_SESSION);
    await renderHomePage('/?portal_conflict=store_hub');

    await waitFor(() => {
      expect(screen.getAllByText('Store Hub Access Restricted').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/logout your buyer account first before opening the Store Hub/i))
      .toBeInTheDocument();
    // Seller-specific copy must not leak into the Store Hub variant.
    expect(screen.queryByText(/seller login portal page/i)).not.toBeInTheDocument();
  });

  it('closes the Store Hub dialog on "Close" click', async () => {
    useAuthMock.mockReturnValue(BUYER_SESSION);
    await renderHomePage('/?portal_conflict=store_hub');

    await waitFor(() => {
      expect(screen.getAllByText('Store Hub Access Restricted').length).toBeGreaterThanOrEqual(1);
    });

    await userEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByText(/logout your buyer account first/i)).not.toBeInTheDocument();
    });
  });
});
