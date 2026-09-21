import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AdminTeamView } from '../renderer/src/views/AdminTeamView';
import type { AdminApi } from '../preload/index';

function makeApi(overrides: Partial<AdminApi> = {}): AdminApi {
  return {
    getSystemInfo: vi.fn(), getSessionStatus: vi.fn(), pingBackend: vi.fn(), openExternal: vi.fn(),
    login: vi.fn(), verifyOtp: vi.fn(), getSession: vi.fn(), logout: vi.fn(), register: vi.fn(),
    getDashboardOverview: vi.fn(), listOrders: vi.fn(), updateOrderStatus: vi.fn(),
    listDisputes: vi.fn(), getDisputeDetail: vi.fn(), updateDisputeStatus: vi.fn(),
    listUsers: vi.fn(), verifyUser: vi.fn(), getAssignment: vi.fn(), acceptAssignment: vi.fn(),
    listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [{
      id: 'admin-1', assignmentId: 'assignment-1', name: 'Team Member', email: 'member@trustnest.com',
      adminRole: 'ADMIN', employeeId: null, department: null, team: 'FULFILLMENT_AND_LOGISTICS',
      functionalRole: 'TEAM_MEMBER', assignmentStatus: 'ACTIVE', modules: ['orders'],
      effectivePermissions: ['orders.view'], createdAt: '2026-09-18T00:00:00.000Z', assignedAt: '2026-09-18T00:00:00.000Z',
    }] }),
    listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
    createAdminTeamInvite: vi.fn(), revokeAdminTeamInvite: vi.fn(), updateAdminAssignmentStatus: vi.fn(),
    ...overrides,
  } as AdminApi;
}

describe('Job 2.7 — Admin Team renderer governance workflow', () => {
  it('shows a Team Leader only own-team invitation workflow and no assignment lifecycle controls', async () => {
    render(
      <AdminTeamView
        api={makeApi()}
        user={{ assignmentContext: {
          team: 'FULFILLMENT_AND_LOGISTICS',
          functionalRole: 'TEAM_LEADER',
          effectivePermissions: ['admin_team.view', 'admin.invite.generate', 'admin.invite.revoke'],
        } }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByText('Administrative directory')).toBeDefined());
    expect(screen.getByText('Create governed invitation')).toBeDefined();
    expect(screen.queryByText('Suspend')).toBeNull();
    expect(screen.queryByText('Revoke')).toBeNull();
    const teamSelect = screen.getByLabelText('Team') as HTMLSelectElement;
    expect(teamSelect.value).toBe('FULFILLMENT_AND_LOGISTICS');
    expect(Array.from(teamSelect.options)).toHaveLength(1);
  });

  it('shows lifecycle actions only for a Platform Governance administrator with assignment permission', async () => {
    const api = makeApi({
      listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [{
        id: 'admin-2', assignmentId: 'assignment-2', name: 'Suspended Admin', email: 'suspended@trustnest.com',
        adminRole: 'ADMIN', employeeId: null, department: null, team: 'PLATFORM_GOVERNANCE',
        functionalRole: 'TEAM_MEMBER', assignmentStatus: 'SUSPENDED', modules: ['admin_team'],
        effectivePermissions: [], createdAt: '2026-09-18T00:00:00.000Z', assignedAt: '2026-09-18T00:00:00.000Z',
      }] }),
    });
    render(
      <AdminTeamView
        api={api}
        user={{ assignmentContext: {
          team: 'PLATFORM_GOVERNANCE', functionalRole: 'PLATFORM_ADMINISTRATOR',
          effectivePermissions: ['admin_team.view', 'admin.assignment.manage'],
        } }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );
    await waitFor(() => expect(screen.getByText('Suspended Admin')).toBeDefined());
    expect(screen.getByRole('button', { name: 'Reinstate' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeDefined();
  });
});
