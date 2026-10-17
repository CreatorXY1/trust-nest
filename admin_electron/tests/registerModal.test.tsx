import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminApi } from '../preload/index';
import { RegisterView } from '../renderer/src/views/RegisterView';

describe('RegisterView', () => {
  it('submits the calculated age with enrollment registration', async () => {
    const register = vi.fn().mockResolvedValue({ user: { id: 'admin-1' } });
    window.adminApi = { register } as unknown as AdminApi;

    render(<RegisterView onRegistered={vi.fn()} onCancel={vi.fn()} />);

    const values: Array<[string, string]> = [
      ['reg-name', 'Jeffrey Autentico'],
      ['reg-email', 'new-admin@example.test'],
      ['reg-password', 'a-secure-password'],
      ['reg-confirm-password', 'a-secure-password'],
      ['reg-employee-id', '069505'],
      ['reg-credential', '7118970230'],
      ['reg-birthdate', '1990-01-01'],
      ['reg-sex', 'male'],
      ['reg-address', '123 Example Street, Davao City'],
    ];
    for (const [id, value] of values) {
      fireEvent.change(document.getElementById(id)!, { target: { value } });
    }

    fireEvent.click(screen.getByRole('button', { name: /Register account/ }));

    const birthdate = new Date('1990-01-01T00:00:00');
    const today = new Date();
    const expectedAge =
      today.getFullYear() -
      1990 -
      (today.getMonth() < birthdate.getMonth() ||
      (today.getMonth() === birthdate.getMonth() && today.getDate() < birthdate.getDate())
        ? 1
        : 0);
    await waitFor(() => {
      expect(register).toHaveBeenCalledWith(
        expect.objectContaining({ employeeId: '069505', credential: '7118970230', age: expectedAge })
      );
    });
  });

  it('shows the actual IPC error message even when it is not an AppError instance', async () => {
    window.adminApi = {
      register: vi.fn().mockRejectedValue({
        code: 'INVALID_ENROLLMENT_CREDENTIAL',
        message: 'The enrollment credential is invalid.',
      }),
    } as unknown as AdminApi;

    render(<RegisterView onRegistered={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(document.getElementById('reg-name')!, { target: { value: 'Jeffrey Autentico' } });
    fireEvent.change(document.getElementById('reg-password')!, { target: { value: 'a-secure-password' } });
    fireEvent.change(document.getElementById('reg-confirm-password')!, { target: { value: 'a-secure-password' } });
    fireEvent.change(document.getElementById('reg-employee-id')!, { target: { value: '069505' } });
    fireEvent.change(document.getElementById('reg-credential')!, { target: { value: '7118970230' } });
    fireEvent.change(document.getElementById('reg-birthdate')!, { target: { value: '1990-01-01' } });
    fireEvent.change(document.getElementById('reg-sex')!, { target: { value: 'male' } });
    fireEvent.change(document.getElementById('reg-address')!, { target: { value: '123 Example Street, Davao City' } });
    fireEvent.click(screen.getByRole('button', { name: /Register account/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('The enrollment credential is invalid.');
    });
  });
});
