import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AdminTeamView } from '../renderer/src/views/AdminTeamView';
import type { AdminApi } from '../preload/index';
import { ADMIN_TEAMS } from '../shared/ipc-contracts';

afterEach(() => vi.restoreAllMocks());

function makeApi(overrides: Partial<AdminApi> = {}): AdminApi {
  return {
    getSystemInfo: vi.fn(), getSessionStatus: vi.fn(), pingBackend: vi.fn(), openExternal: vi.fn(),
    login: vi.fn(), verifyOtp: vi.fn(), getSession: vi.fn(), logout: vi.fn(), register: vi.fn(),
    listDisputes: vi.fn(), getDisputeDetail: vi.fn(), updateDisputeStatus: vi.fn(),
    listUsers: vi.fn(), verifyUser: vi.fn(), getAssignment: vi.fn(), acceptAssignment: vi.fn(),
    listAdminTeamMembers: vi.fn().mockResolvedValue({
      members: [{
        id: 'admin-1', assignmentId: 'assignment-1', name: 'Team Member', email: 'member@trustnest.com',
        adminRole: 'ADMIN', employeeId: null, department: null, team: 'TRUST_SAFETY_AND_RESOLUTION',
        functionalRole: 'TEAM_MEMBER', assignmentStatus: 'ACTIVE', modules: ['disputes'],
        effectivePermissions: ['disputes.view'], createdAt: '2026-09-18T00:00:00.000Z', assignedAt: '2026-09-18T00:00:00.000Z',
      }]
    }),
    listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
    createAdminTeamInvite: vi.fn(), revokeAdminTeamInvite: vi.fn(), updateAdminAssignmentStatus: vi.fn(),
    provisionEnrollment: vi.fn(), listEnrollments: vi.fn().mockResolvedValue({ enrollments: [] }),
    getEnrollment: vi.fn(), revokeEnrollment: vi.fn(),
    ...overrides,
  } as AdminApi;
}

describe('Job 2.7 — Admin Team renderer governance workflow', () => {
  it('shows a Team Leader only own-team enrollment workflow and no assignment lifecycle controls', async () => {
    const api = makeApi();
    render(
      <AdminTeamView
        api={api}
        user={{
          assignmentContext: {
            team: 'TRUST_SAFETY_AND_RESOLUTION',
            functionalRole: 'TEAM_LEADER',
            effectivePermissions: ['admin_team.view', 'admin.enrollment.provision', 'admin.enrollment.revoke'],
          }
        }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByText('Administrative directory')).toBeDefined());
    expect(screen.getByText('Provision enrollment credential')).toBeDefined();
    expect(screen.queryByText('Create governed invitation')).toBeNull();
    expect(screen.queryByText('Suspend')).toBeNull();
    expect(screen.queryByText('Revoke')).toBeNull();
    const teamSelect = screen.getByLabelText('Target team') as HTMLSelectElement;
    expect(teamSelect.value).toBe('TRUST_SAFETY_AND_RESOLUTION');
    expect(Array.from(teamSelect.options)).toHaveLength(1);
    expect(api.listAdminTeamInvites).not.toHaveBeenCalled();
    expect(api.createAdminTeamInvite).not.toHaveBeenCalled();
  });

  it('lets a Platform Administrator provision enrollment for any of the five teams', async () => {
    render(
      <AdminTeamView
        api={makeApi()}
        user={{
          assignmentContext: {
            team: 'PLATFORM_GOVERNANCE',
            functionalRole: 'PLATFORM_ADMINISTRATOR',
            effectivePermissions: ['admin_team.view', 'admin.enrollment.provision', 'admin.enrollment.revoke'],
          }
        }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByText('Provision enrollment credential')).toBeDefined());
    const teamSelect = screen.getByLabelText('Target team') as HTMLSelectElement;
    expect(Array.from(teamSelect.options, (option) => option.value)).toEqual(ADMIN_TEAMS);
    expect(screen.queryByText('Create governed invitation')).toBeNull();
  });

  it('shows lifecycle actions only for a Platform Governance administrator with assignment permission', async () => {
    const api = makeApi({
      listAdminTeamMembers: vi.fn().mockResolvedValue({
        members: [{
          id: 'admin-2', assignmentId: 'assignment-2', name: 'Suspended Admin', email: 'suspended@trustnest.com',
          adminRole: 'ADMIN', employeeId: null, department: null, team: 'PLATFORM_GOVERNANCE',
          functionalRole: 'TEAM_MEMBER', assignmentStatus: 'SUSPENDED', modules: ['admin_team'],
          effectivePermissions: [], createdAt: '2026-09-18T00:00:00.000Z', assignedAt: '2026-09-18T00:00:00.000Z',
        }]
      }),
    });
    render(
      <AdminTeamView
        api={api}
        user={{
          assignmentContext: {
            team: 'PLATFORM_GOVERNANCE', functionalRole: 'PLATFORM_ADMINISTRATOR',
            effectivePermissions: ['admin_team.view', 'admin.assignment.manage'],
          }
        }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );
    await waitFor(() => expect(screen.getByText('Suspended Admin')).toBeDefined());
    expect(screen.getByRole('button', { name: 'Reactivate' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeDefined();
  });

  it('provisions an enrollment credential and displays it once without persisting it in renderer state', async () => {
    const provision = vi.fn().mockResolvedValue({
      enrollment: {
        id: 'enrollment-1', employeeId: '654321', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
        targetFunctionalRole: 'TEAM_MEMBER', targetModules: ['disputes'], targetPermissions: [],
        createdBy: 'admin-1', createdByTeam: 'TRUST_SAFETY_AND_RESOLUTION', createdByRole: 'TEAM_LEADER',
        status: 'REDEEMABLE', createdAt: '2026-10-07T00:00:00.000Z', expiresAt: '2026-10-08T00:00:00.000Z',
        consumedAt: null, consumedBy: null, revokedAt: null, revokedBy: null,
      },
      credential: '1234567890',
    });
    const api = makeApi({
      provisionEnrollment: provision,
      listEnrollments: vi.fn().mockResolvedValue({
        enrollments: [{
          id: 'enrollment-1', employeeId: '654321', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
          targetFunctionalRole: 'TEAM_MEMBER', targetModules: ['disputes'], targetPermissions: [],
          createdBy: 'admin-1', createdByTeam: 'TRUST_SAFETY_AND_RESOLUTION', createdByRole: 'TEAM_LEADER',
          status: 'REDEEMABLE', createdAt: '2026-10-07T00:00:00.000Z', expiresAt: '2026-10-08T00:00:00.000Z',
          consumedAt: null, consumedBy: null, revokedAt: null, revokedBy: null,
        }]
      }),
    });
    render(
      <AdminTeamView
        api={api}
        user={{
          assignmentContext: {
            team: 'TRUST_SAFETY_AND_RESOLUTION', functionalRole: 'TEAM_LEADER',
            effectivePermissions: ['admin_team.view', 'admin.enrollment.provision', 'admin.enrollment.revoke'],
          }
        }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByText('Enrollment credentials')).toBeDefined());
    const employeeInput = screen.getByLabelText('Employee ID');
    fireEvent.change(employeeInput, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Provision credential' }));

    await waitFor(() => expect(provision).toHaveBeenCalledWith({
      employeeId: '654321', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION', targetFunctionalRole: 'TEAM_MEMBER',
    }));
    expect(screen.getAllByText('1234567890')).toHaveLength(1);
    expect(screen.getByText('654321')).toBeDefined();
  });

  it('revokes only redeemable enrollment credentials with the required permission', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const revoke = vi.fn().mockResolvedValue({
      success: true, enrollment: {
        id: 'enrollment-1', employeeId: '654321', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
        targetFunctionalRole: 'TEAM_MEMBER', targetModules: [], targetPermissions: [],
        createdBy: 'admin-1', createdByTeam: 'TRUST_SAFETY_AND_RESOLUTION', createdByRole: 'TEAM_LEADER',
        status: 'REVOKED', createdAt: '2026-10-07T00:00:00.000Z', expiresAt: '2026-10-08T00:00:00.000Z',
        consumedAt: null, consumedBy: null, revokedAt: '2026-10-08T00:00:00.000Z', revokedBy: 'admin-1',
      }
    });
    const api = makeApi({
      listEnrollments: vi.fn().mockResolvedValue({
        enrollments: [{
          id: 'enrollment-1', employeeId: '654321', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
          targetFunctionalRole: 'TEAM_MEMBER', targetModules: [], targetPermissions: [],
          createdBy: 'admin-1', createdByTeam: 'TRUST_SAFETY_AND_RESOLUTION', createdByRole: 'TEAM_LEADER',
          status: 'REDEEMABLE', createdAt: '2026-10-07T00:00:00.000Z', expiresAt: '2026-10-08T00:00:00.000Z',
          consumedAt: null, consumedBy: null, revokedAt: null, revokedBy: null,
        }]
      }),
      revokeEnrollment: revoke,
    });
    render(
      <AdminTeamView
        api={api}
        user={{
          assignmentContext: {
            team: 'TRUST_SAFETY_AND_RESOLUTION', functionalRole: 'TEAM_LEADER',
            effectivePermissions: ['admin.enrollment.provision', 'admin.enrollment.revoke'],
          }
        }}
        onAuthError={vi.fn()}
        onForbidden={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Revoke' })).toBeDefined());
    screen.getByRole('button', { name: 'Revoke' }).click();
    await waitFor(() => expect(revoke).toHaveBeenCalledWith({ enrollmentId: 'enrollment-1' }));
  });
});
