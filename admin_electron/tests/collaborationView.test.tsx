import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminApi } from '../preload/index';
import type { AdminUser, CaseDocketDto } from '../shared/ipc-contracts';
import { AppError } from '../shared/ipc-contracts';
import { CollaborationView } from '../renderer/src/views/CollaborationView';

const orderReference = 'ORD-MVANMVOD-6f5b5844-3701-417d-9f5c-0c23ab0cbe2c';
const disputeUuid = '99112721-8ed2-4fbb-b282-2ec22818ba69';

function makeUser(team: 'TRUST_SAFETY_AND_RESOLUTION' | 'MARKETPLACE_AND_CATALOG' = 'MARKETPLACE_AND_CATALOG'): AdminUser {
  return {
    id: 'admin-1', name: 'Admin User', email: 'admin@example.test', role: 'admin', admin_role: 'ADMIN', admin_department: null,
    assignmentContext: {
      assignmentId: 'assignment-1', team, functionalRole: 'TEAM_LEADER', modules: ['cases'],
      effectivePermissions: ['cases.docket.view', 'cases.rfi.view', 'cases.rfi.create'], assignmentStatus: 'ACTIVE',
    },
  } as AdminUser;
}

describe('Case Dockets and RFIs form guidance', () => {
  it('shows case-type-specific identifiers and clears an order reference when switching to dispute ID', () => {
    const api = {} as AdminApi;
    render(<CollaborationView api={api} user={makeUser()} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    const identifier = screen.getByLabelText('Case identifier') as HTMLInputElement;
    expect(identifier.placeholder).toBe('Order reference (ORD-…)');
    fireEvent.change(identifier, { target: { value: orderReference } });
    fireEvent.change(screen.getByLabelText('Case type'), { target: { value: 'DISPUTE_INVESTIGATION' } });

    expect((screen.getByLabelText('Case identifier') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Case identifier') as HTMLInputElement).placeholder).toBe('Dispute UUID');
    expect(screen.getByText(/not the related order reference/i)).toBeTruthy();
  });

  it('explains the identifier type when the server rejects a malformed reference', async () => {
    const api = {
      getCaseDocket: vi.fn().mockRejectedValue(new AppError('API_ERROR', 'Malformed case identifier', 'MALFORMED')),
      listCaseRfis: vi.fn().mockResolvedValue([]),
    } as unknown as AdminApi;
    render(<CollaborationView api={api} user={makeUser()} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Case type'), { target: { value: 'DISPUTE_INVESTIGATION' } });
    fireEvent.change(screen.getByLabelText('Case identifier'), { target: { value: disputeUuid } });

    expect((await screen.findByRole('alert')).textContent).toMatch(/dispute record UUID, not the related order reference/i);
    expect(api.getCaseDocket).toHaveBeenCalledWith('DISPUTE_INVESTIGATION', disputeUuid);
  });

  it('shows RFI creation only after the matching case docket has loaded and defaults to another team', async () => {
    const docket: CaseDocketDto = {
      caseType: 'ORDER_EXCEPTION', caseId: orderReference, owningTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      accessBasis: 'OWNERSHIP', accessExpiresAt: null, generatedAt: '2026-10-19T00:00:00.000Z',
      freshness: { generatedAt: '2026-10-19T00:00:00.000Z', sourceTimestamps: { case: null } },
      readOnly: true, sections: {},
    };
    const api = {
      getCaseDocket: vi.fn().mockResolvedValue(docket),
      listCaseRfis: vi.fn().mockResolvedValue([]),
    } as unknown as AdminApi;
    render(<CollaborationView api={api} user={makeUser('TRUST_SAFETY_AND_RESOLUTION')} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    expect(screen.queryByRole('heading', { name: 'Request information' })).toBeNull();
    expect(screen.getByText(/accepted case identifier formats/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Case identifier'), { target: { value: orderReference } });

    expect(await screen.findByRole('heading', { name: 'Request information' })).toBeTruthy();
    expect((screen.getByLabelText('Target team') as HTMLSelectElement).value).not.toBe('TRUST_SAFETY_AND_RESOLUTION');
    expect(screen.getByRole('button', { name: 'Refresh' }).getAttribute('disabled')).toBeNull();
    expect(api.getCaseDocket).toHaveBeenCalledWith('ORDER_EXCEPTION', orderReference);
    await waitFor(() => expect(api.listCaseRfis).toHaveBeenCalledWith('ORDER_EXCEPTION', orderReference));
  });

  it('does not offer Refresh before a case is loaded', () => {
    render(<CollaborationView api={{} as AdminApi} user={makeUser()} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    const refresh = screen.getByRole('button', { name: 'Refresh' }) as HTMLButtonElement;
    expect(refresh.disabled).toBe(true);
    expect(screen.getAllByText(/complete ORD-… order reference/i)).toHaveLength(2);
    expect(screen.getByText(/dispute record UUID/i)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Case identifier requirements' }).className).toContain('collaboration-case-guidance');
  });

  it('keeps Refresh retryable after a failed reload and preserves the loaded docket', async () => {
    const docket: CaseDocketDto = {
      caseType: 'ORDER_EXCEPTION', caseId: orderReference, owningTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      accessBasis: 'OWNERSHIP', accessExpiresAt: null, generatedAt: '2026-10-19T00:00:00.000Z',
      freshness: { generatedAt: '2026-10-19T00:00:00.000Z', sourceTimestamps: { case: null } },
      readOnly: true, sections: {},
    };
    const getCaseDocket = vi.fn()
      .mockResolvedValueOnce(docket)
      .mockRejectedValueOnce(new AppError('API_ERROR', 'Temporary network failure'))
      .mockResolvedValue(docket);
    const api = {
      getCaseDocket,
      listCaseRfis: vi.fn().mockResolvedValue([]),
    } as unknown as AdminApi;
    render(<CollaborationView api={api} user={makeUser('TRUST_SAFETY_AND_RESOLUTION')} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Case identifier'), { target: { value: orderReference } });
    expect(await screen.findByRole('heading', { name: 'Case docket' })).toBeTruthy();

    const refresh = screen.getByRole('button', { name: 'Refresh' });
    fireEvent.click(refresh);
    expect((await screen.findByRole('alert')).textContent).toContain('Temporary network failure');
    expect(screen.getByRole('heading', { name: 'Case docket' })).toBeTruthy();
    expect((refresh as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(refresh);
    await waitFor(() => expect(getCaseDocket).toHaveBeenCalledTimes(3));
    await waitFor(() => expect((refresh as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(refresh);
    await waitFor(() => expect(getCaseDocket).toHaveBeenCalledTimes(4));
  });
});
