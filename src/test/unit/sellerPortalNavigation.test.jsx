import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Footer from '../../components/layout/Footer';
import SellerLoginPage from '../../pages/seller/SellerLoginPage';
import SellerRegistrationGuidePage from '../../pages/seller/SellerRegistrationGuidePage';

const authState = vi.hoisted(() => ({
  isAuthenticated: false,
  user: null,
  loading: false,
  sellerContext: null,
  logout: vi.fn(),
  login: vi.fn(),
  selectSellerBusiness: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => authState,
}));

function renderFooterWithTargets(initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/" element={<Footer />} />
        <Route path="/seller/register-guide" element={<div>Seller Registration Guide</div>} />
        <Route path="/seller/login" element={<div>Seller Login Destination</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Seller Portal buyer navigation', () => {
  beforeEach(() => {
    authState.isAuthenticated = false;
    authState.user = null;
    authState.loading = false;
    authState.sellerContext = null;
    authState.logout.mockReset().mockResolvedValue(undefined);
  });

  it('uses distinct seller footer destinations and opens the public guide', async () => {
    const user = userEvent.setup();
    renderFooterWithTargets();

    expect(screen.getByRole('link', { name: 'Register my business shop' })).toHaveAttribute('href', '/seller/register-guide');
    expect(screen.getByRole('link', { name: 'Seller registration process' })).toHaveAttribute('href', '/seller/register-guide#registration-process');
    expect(screen.getByRole('link', { name: 'Seller onboarding' })).toHaveAttribute('href', '/seller/onboarding');
    expect(screen.getByRole('link', { name: 'Store Hub Sign in' })).toHaveAttribute('href', '/seller/login');

    await user.click(screen.getByRole('link', { name: 'Register my business shop' }));
    expect(await screen.findByText('Seller Registration Guide')).toBeInTheDocument();
  });

  it('asks an authenticated buyer before seller sign in and Cancel preserves the current page', async () => {
    const user = userEvent.setup();
    authState.isAuthenticated = true;
    authState.user = { role: 'buyer', name: 'Buyer User' };
    renderFooterWithTargets();

    await user.click(screen.getByRole('link', { name: 'Store Hub Sign in' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByText('Seller Portal Access Restricted').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/You must logout your account first before going to the seller login portal page/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Store Hub Sign in' })).toBeInTheDocument();
    expect(authState.logout).not.toHaveBeenCalled();
  });

  it('uses the existing logout flow before navigating an authenticated buyer to seller sign in', async () => {
    const user = userEvent.setup();
    authState.isAuthenticated = true;
    authState.user = { role: 'buyer', name: 'Buyer User' };
    renderFooterWithTargets();

    await user.click(screen.getByRole('link', { name: 'Store Hub Sign in' }));
    await user.click(screen.getByRole('button', { name: 'Logout' }));

    expect(authState.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Seller Login Destination')).toBeInTheDocument();
  });

  it('keeps the registration guide public while protecting the actual registration action', async () => {
    const user = userEvent.setup();
    authState.isAuthenticated = true;
    authState.user = { role: 'buyer', name: 'Buyer User' };
    render(
      <MemoryRouter initialEntries={['/seller/register-guide']}>
        <Routes>
          <Route path="/seller/register-guide" element={<SellerRegistrationGuidePage />} />
          <Route path="/seller/register" element={<div>Seller Registration Form</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Register your business shop with context.' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: 'Register my business shop' })[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Seller Registration Form')).not.toBeInTheDocument();
  });
});

describe('Seller Portal public authentication UI', () => {
  beforeEach(() => {
    authState.isAuthenticated = false;
    authState.user = null;
    authState.loading = false;
    authState.sellerContext = null;
  });

  it('renders common Store Hub sign-in for seller portal entry', () => {
    render(
      <MemoryRouter initialEntries={['/seller/login']}>
        <SellerLoginPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Sign in to Store Hub' })).toBeInTheDocument();
    expect(screen.getByText(/Use the Employee ID assigned to you and your password/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Employee ID' })).toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start Business Shop Registration/i })).toHaveAttribute('href', '/store-hub/register-business');
    expect(screen.getByRole('link', { name: /Set up an invited account/i })).toHaveAttribute('href', '/store-hub/setup-account');
    expect(screen.getByRole('link', { name: /Recover Manager access/i })).toHaveAttribute('href', '/store-hub/manager-recovery');
  });
});
