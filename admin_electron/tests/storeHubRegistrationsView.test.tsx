import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { AdminApi } from '../preload/index';
import type { AdminStoreHubRegistrationDetail, StoreHubRegistrationRecord } from '../shared/ipc-contracts';
import { StoreHubRegistrationsView } from '../renderer/src/views/StoreHubRegistrationsView';

const verifiedBusiness: StoreHubRegistrationRecord = {
  business_id: 'business-verified',
  display_name: 'Fiesta Appliances',
  legal_owner_name: 'Cylbert Gurritan',
  legal_owner_email: 'owner@example.test',
  legal_owner_email_verified_at: '2026-10-15T17:43:13.781Z',
  designated_manager_name: 'Cylbert Gurritan',
  designated_manager_email: 'manager@example.test',
  manager_employee_id: 'SH-000000011',
  manager_invitation_status: 'ACTIVE',
  business_city: 'Davao City',
  created_at: '2026-10-15T17:43:13.781Z',
  status: 'VERIFIED',
};

const pendingBusiness: StoreHubRegistrationRecord = {
  business_id: 'business-pending',
  display_name: 'Soworthy Marketing',
  legal_owner_name: 'Laurence Relatado',
  legal_owner_email: 'pending@example.test',
  business_city: 'Davao City',
  created_at: '2026-10-15T16:32:04.090Z',
  status: 'PENDING',
};

const registrationDetail: AdminStoreHubRegistrationDetail = {
  registration: verifiedBusiness,
  documents: [{ id: 'document-1', document_type: 'GOVERNMENT_ID_BACK', file_name: 'national-id.jpg', status: 'VERIFIED' }],
};

describe('Store Hub business verification workspace', () => {
  it('filters verified and pending registrations and searches loaded business data', async () => {
    const api = {
      listStoreHubRegistrations: vi.fn().mockResolvedValue({ registrations: [verifiedBusiness, pendingBusiness] }),
    } as unknown as AdminApi;
    render(<StoreHubRegistrationsView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    expect(await screen.findByText('Fiesta Appliances')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verified businesses1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pending review1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All registrations2' })).toBeTruthy();
    expect(screen.queryByText('Soworthy Marketing')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Pending review1' }));
    expect(screen.getByText('Soworthy Marketing')).toBeTruthy();
    expect(screen.queryByText('Fiesta Appliances')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All registrations2' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by store, owner, manager, or location' }), { target: { value: 'manager@example.test' } });
    expect(screen.getByText('Fiesta Appliances')).toBeTruthy();
    expect(screen.queryByText('Soworthy Marketing')).toBeNull();
  });

  it('shows business details, evidence, and an honest unavailable state for verification history', async () => {
    const api = {
      listStoreHubRegistrations: vi.fn().mockResolvedValue({ registrations: [verifiedBusiness] }),
      getStoreHubRegistration: vi.fn().mockResolvedValue(registrationDetail),
    } as unknown as AdminApi;
    render(<StoreHubRegistrationsView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    expect(await screen.findByRole('heading', { name: 'Fiesta Appliances' })).toBeTruthy();
    expect(screen.getByText('Business and contact details')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Evidence records 1' }));
    expect(screen.getByText(/national-id\.jpg/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Verification history' }));
    expect(screen.getByText('Verification history is not available in this client')).toBeTruthy();
    expect(api.getStoreHubRegistration).toHaveBeenCalledWith({ businessId: 'business-verified' });
  });
});
