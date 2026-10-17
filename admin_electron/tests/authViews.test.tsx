import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminApi } from '../preload/index';
import { LoginView } from '../renderer/src/views/LoginView';

describe('Admin login view', () => {
  it('submits the Admin Employee ID and preserves the OTP challenge flow', async () => {
    const login = vi.fn().mockResolvedValue({
      status: 'OTP_REQUIRED',
      challengeId: 'challenge-opaque',
      maskedEmail: 'a***@example.test',
    });
    const onAuthenticated = vi.fn();
    const onOtpRequired = vi.fn();
    window.adminApi = { login } as unknown as AdminApi;

    render(<LoginView onAuthenticated={onAuthenticated} onOtpRequired={onOtpRequired} onRegister={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Employee ID/), { target: { value: '069505' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'correct horse battery staple' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign in to Admin/ }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith({ portal: 'admin', employeeId: '069505', password: 'correct horse battery staple' });
      expect(onOtpRequired).toHaveBeenCalledWith('challenge-opaque', 'a***@example.test');
    });
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it('announces invalid Employee IDs and allows password visibility by keyboard-accessible control', async () => {
    const login = vi.fn();
    window.adminApi = { login } as unknown as AdminApi;
    render(<LoginView onAuthenticated={vi.fn()} onOtpRequired={vi.fn()} onRegister={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/Employee ID/), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign in to Admin/ }));
    expect(await screen.findByText('Employee ID must be exactly 6 digits')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();

    const password = screen.getByLabelText(/^Password/);
    const toggle = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggle);
    expect(password.getAttribute('type')).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe('true');
  });
});
