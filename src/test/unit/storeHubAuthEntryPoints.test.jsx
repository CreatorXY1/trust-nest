import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import StoreHubLoginPage from '../../pages/auth/StoreHubLoginPage';
import StoreHubForgotPasswordPage from '../../pages/auth/StoreHubForgotPasswordPage';
import StoreHubResetPasswordPage from '../../pages/auth/StoreHubResetPasswordPage';
import { getDeviceToken, setDeviceToken } from '../../utils/authSession';

const forgotPassword = vi.fn().mockResolvedValue({
  message: 'If an account exists, password reset instructions have been sent.',
});
const resetPassword = vi.fn().mockResolvedValue({ success: true, message: 'Password has been reset successfully' });
const login = vi.fn();
const verifyOtp = vi.fn();
const resendOtp = vi.fn();

vi.mock('../../services/api', () => ({
  authAPI: {
    forgotPassword: (...args) => forgotPassword(...args),
    resetPassword: (...args) => resetPassword(...args),
    login: (...args) => login(...args),
    verifyOtp: (...args) => verifyOtp(...args),
    resendOtp: (...args) => resendOtp(...args),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    login,
    verifyOtp,
    resendOtp,
    storeHubContext: null,
    isAuthenticated: false,
  }),
}));

afterEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe('Store Hub forgot-password entry points', () => {
  it('routes Store Hub login to the Store Hub forgot-password page, not the buyer one', () => {
    render(
      <MemoryRouter initialEntries={['/store-hub/login']}>
        <Routes>
          <Route path="/store-hub/login" element={<StoreHubLoginPage />} />
        </Routes>
      </MemoryRouter>
    );

    const forgotLink = screen.getByRole('link', { name: /forgot password/i });
    expect(forgotLink).toHaveAttribute('href', '/store-hub/forgot-password');
  });

  it('prefills the manager email passed from business registration', () => {
    render(
      <MemoryRouter initialEntries={['/store-hub/login?email=manager%40example.com']}>
        <Routes>
          <Route path="/store-hub/login" element={<StoreHubLoginPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByLabelText('Email')).toHaveValue('manager@example.com');
  });

  it('sends the reset request for the store_hub portal', async () => {
    render(
      <MemoryRouter initialEntries={['/store-hub/forgot-password']}>
        <Routes>
          <Route path="/store-hub/forgot-password" element={<StoreHubForgotPasswordPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/company email/i), {
      target: { value: 'staff@abchardware.ph' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /send reset link/i }).closest('form'));

    await waitFor(() => expect(forgotPassword).toHaveBeenCalledTimes(1));
    expect(forgotPassword).toHaveBeenCalledWith({
      email: 'staff@abchardware.ph',
      portal: 'store_hub',
    });
    await screen.findByRole('status');
    expect(screen.getByRole('link', { name: /back to store hub sign in/i }))
      .toHaveAttribute('href', '/store-hub/login');
  });

  it('completes the reset with the single-use token and clears local device trust', async () => {
    setDeviceToken('staff@abchardware.ph', 'store_hub', 'stale-device-token');
    setDeviceToken('buyer@example.com', 'buyer', 'buyer-device-token');

    render(
      <MemoryRouter initialEntries={['/store-hub/reset-password?token=reset-token-123']}>
        <Routes>
          <Route path="/store-hub/reset-password" element={<StoreHubResetPasswordPage />} />
          <Route path="/store-hub/login" element={<div>store-hub-login-route</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /reset password/i }).closest('form'));

    await waitFor(() => expect(resetPassword).toHaveBeenCalledTimes(1));
    expect(resetPassword).toHaveBeenCalledWith({
      token: 'reset-token-123',
      newPassword: 'NewPassword123!',
    });

    // The backend revokes trusted devices on reset; the browser mirrors it.
    await waitFor(() => expect(getDeviceToken('staff@abchardware.ph', 'store_hub')).toBe(''));
    expect(getDeviceToken('buyer@example.com', 'buyer')).toBe('');

    // Completing a business reset lands back on Store Hub sign in (no session).
    await screen.findByText('store-hub-login-route', undefined, { timeout: 5000 });
  });
});

describe('Store Hub authentication wiring', () => {
  const appSource = readFileSync('src/App.jsx', 'utf8');
  const schema = readFileSync('schema.sql', 'utf8');
  const serverSource = readFileSync('server.cjs', 'utf8');
  const migration = readFileSync('scripts/migrations/20261006_store_hub_trusted_devices.sql', 'utf8');
  const authContext = readFileSync('src/context/AuthContext.jsx', 'utf8');

  it('registers dedicated Store Hub forgot/reset routes alongside the buyer ones', () => {
    expect(appSource).toContain('path="/store-hub/forgot-password"');
    expect(appSource).toContain('path="/store-hub/reset-password"');
    expect(appSource).toContain('path="/forgot-password"');
    expect(appSource).toContain('path="/reset-password"');
  });

  it('widens trusted_devices to the store_hub portal in schema, runtime DDL, and migration', () => {
    expect(schema).toContain("portal IN ('buyer','seller','store_hub')");
    expect(serverSource).toContain("portal IN ('buyer','seller','store_hub')");
    expect(serverSource).toContain('DROP CONSTRAINT IF EXISTS trusted_devices_portal_check');
    expect(migration).toContain("CHECK (portal IN ('buyer','seller','store_hub'))");
  });

  it('forwards stored device tokens for the Store Hub portal too', () => {
    expect(authContext).not.toContain("portal === 'store_hub' ? '' : getDeviceToken");
    expect(authContext).toContain('const storedDeviceToken = getDeviceToken(emailKey, portal);');
  });
});