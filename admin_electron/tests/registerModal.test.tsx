import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminApi } from '../preload/index';
import { RegisterModal } from '../renderer/src/views/RegisterModal';

describe('RegisterModal', () => {
  it('submits the calculated age with enrollment registration', async () => {
    const register = vi.fn().mockResolvedValue({ user: { id: 'admin-1' } });
    window.adminApi = { register } as unknown as AdminApi;

    render(<RegisterModal onRegistered={vi.fn()} onCancel={vi.fn()} />);

    const values: Array<[RegExp, string]> = [
      [/Full Name/, 'Jeffrey Autentico'],
      [/Contact Email/, 'new-admin@example.test'],
      [/^Password/, 'a-secure-password'],
      [/Confirm Password/, 'a-secure-password'],
      [/Employee ID/, '069505'],
      [/Enrollment Credential/, '7118970230'],
      [/Date of Birth/, '1990-01-01'],
      [/Sex/, 'male'],
      [/Full Address/, '123 Example Street, Davao City'],
    ];
    for (const [label, value] of values) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Register Account' }));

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

    render(<RegisterModal onRegistered={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Full Name/), { target: { value: 'Jeffrey Autentico' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'a-secure-password' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/), { target: { value: 'a-secure-password' } });
    fireEvent.change(screen.getByLabelText(/Employee ID/), { target: { value: '069505' } });
    fireEvent.change(screen.getByLabelText(/Enrollment Credential/), { target: { value: '7118970230' } });
    fireEvent.change(screen.getByLabelText(/Date of Birth/), { target: { value: '1990-01-01' } });
    fireEvent.change(screen.getByLabelText(/Sex/), { target: { value: 'male' } });
    fireEvent.change(screen.getByLabelText(/Full Address/), { target: { value: '123 Example Street, Davao City' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register Account' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('The enrollment credential is invalid.');
    });
  });
});
