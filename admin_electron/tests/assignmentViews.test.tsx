/**
 * Job 2.6 — Admin Assignment & Navigation Filtering UI Tests (Electron Renderer)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { App } from '../renderer/src/App';
import { AdminShell } from '../renderer/src/views/AdminShell';
import { AssignmentRequiredView } from '../renderer/src/views/AssignmentRequiredView';
import type { AdminApi } from '../preload/index';
import type { AdminUser } from '../shared/ipc-contracts';

describe('Job 2.6 — UI Navigation Filtering & Assignment Required View', () => {
  const MOCK_ASSIGNED_USER: AdminUser = {
    id: 'usr-ops-1',
    name: 'Logistics Officer',
    email: 'logistics@trustnest.com',
    role: 'admin',
    admin_role: 'ADMIN',
    admin_department: null,
    assignmentContext: {
      assignmentId: 'asgn-1',
      team: 'FULFILLMENT_AND_LOGISTICS',
      functionalRole: 'TEAM_MEMBER',
      modules: ['orders'],
      effectivePermissions: ['orders.view', 'orders.update_status'],
      assignmentStatus: 'ACTIVE',
    },
  };

  const MOCK_UNASSIGNED_USER: AdminUser = {
    id: 'usr-new-1',
    name: 'New Administrator',
    email: 'newadmin@trustnest.com',
    role: 'admin',
    admin_role: 'ADMIN',
    admin_department: null,
    assignmentContext: {
      assignmentId: null,
      team: null,
      functionalRole: null,
      modules: [],
      effectivePermissions: [],
      assignmentStatus: 'UNASSIGNED',
    },
  };

  const MOCK_SUSPENDED_USER: AdminUser = {
    id: 'usr-susp-1',
    name: 'Suspended Admin',
    email: 'suspended@trustnest.com',
    role: 'admin',
    admin_role: 'ADMIN',
    admin_department: null,
    assignmentContext: {
      assignmentId: 'asgn-old',
      team: 'FINANCE_AND_ESCROW',
      functionalRole: 'TEAM_LEADER',
      modules: ['payments'],
      effectivePermissions: ['payments.view'],
      assignmentStatus: 'SUSPENDED',
    },
  };

  function makeMockApi(overrides: Partial<AdminApi> = {}): AdminApi {
    return {
      getSystemInfo: vi.fn().mockResolvedValue({} as any),
      getSessionStatus: vi.fn().mockResolvedValue({} as any),
      pingBackend: vi.fn().mockResolvedValue({} as any),
      openExternal: vi.fn().mockResolvedValue({} as any),
      getSession: vi.fn().mockResolvedValue({ authenticated: true, user: MOCK_ASSIGNED_USER }),
      login: vi.fn().mockResolvedValue({ status: 'AUTHENTICATED', user: MOCK_ASSIGNED_USER }),
      verifyOtp: vi.fn().mockResolvedValue({ user: MOCK_ASSIGNED_USER }),
      logout: vi.fn().mockResolvedValue({ success: true }),
      register: vi.fn().mockResolvedValue({ user: MOCK_ASSIGNED_USER }),
      getDashboardOverview: vi.fn().mockResolvedValue({
        metrics: {
          buyers: 0,
          businessSellers: 0,
          admins: 0,
          totalOrders: 0,
          activeOrders: 0,
          openDisputes: 0,
          pendingAccountDeletions: 0,
        },
        recentOrders: [],
        recentDisputes: [],
      }),
      listOrders: vi.fn().mockResolvedValue({ orders: [] }),
      updateOrderStatus: vi.fn().mockResolvedValue({ success: true }),
      listDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
      getDisputeDetail: vi.fn().mockResolvedValue({} as any),
      updateDisputeStatus: vi.fn().mockResolvedValue({ success: true }),
      listUsers: vi.fn().mockResolvedValue({ users: [] }),
      verifyUser: vi.fn().mockResolvedValue({ user: {} as any }),
      getAssignment: vi.fn().mockResolvedValue({ assignment: null, assignmentStatus: 'ACTIVE' }),
      acceptAssignment: vi.fn().mockResolvedValue({
        success: true,
        assignmentStatus: 'ACTIVE',
        assignment: {
          id: 'asgn-new',
          team: 'FULFILLMENT_AND_LOGISTICS',
          functionalRole: 'TEAM_MEMBER',
          modules: ['orders'],
          effectivePermissions: ['orders.view'],
          status: 'ACTIVE',
        },
      }),
      listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [] }),
      listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
      createAdminTeamInvite: vi.fn(),
      revokeAdminTeamInvite: vi.fn(),
      updateAdminAssignmentStatus: vi.fn(),
      // Wave-2 stubs
      listSellers: vi.fn().mockResolvedValue({ sellers: [] }),
      updateSellerApproval: vi.fn().mockResolvedValue({ success: true, sellerId: '', canSell: false }),
      recordSellerAction: vi.fn().mockResolvedValue({ success: true, sellerId: '', action: '' }),
      getProductsSummary: vi.fn().mockResolvedValue({ totalProducts: 0, activeProducts: 0, flaggedProducts: 0, pendingReview: 0, categories: [] }),
      listProducts: vi.fn().mockResolvedValue({ products: [] }),
      reviewProduct: vi.fn().mockResolvedValue({ success: true, productId: '', action: '' }),
      getLogisticsSummary: vi.fn().mockResolvedValue({ totalShipments: 0, inTransit: 0, delivered: 0, pendingPickup: 0, handoverFailures: 0, avgDeliveryDays: 0 }),
      updateLogistics: vi.fn().mockResolvedValue({ success: true, orderId: '' }),
      getBuyerSupportSummary: vi.fn().mockResolvedValue({ totalBuyers: 0, activeBuyers: 0, pendingInquiries: 0, resolvedInquiries: 0, accountDeletionQueue: 0, recentInquiries: [] }),
      getPaymentsOverview: vi.fn().mockResolvedValue({ totalEscrowHeld: 0, totalReleased: 0, totalRefunded: 0, totalFrozen: 0, pendingSettlements: 0, currency: 'PHP' }),
      getPaymentsLedger: vi.fn().mockResolvedValue({ entries: [] }),
      getPaymentsSettlements: vi.fn().mockResolvedValue({ settlements: [] }),
      getPaymentsMonitoring: vi.fn().mockResolvedValue({ alerts: [] }),
      getPaymentsAudit: vi.fn().mockResolvedValue({ entries: [] }),
      getPaymentsReports: vi.fn().mockResolvedValue({ summary: { period: '', totalVolume: 0, totalFees: 0, netPayouts: 0, refundRate: 0 } }),
      releaseEscrow: vi.fn().mockResolvedValue({ success: true, orderId: '', action: 'RELEASE' }),
      refundEscrow: vi.fn().mockResolvedValue({ success: true, orderId: '', action: 'REFUND' }),
      partialRefundEscrow: vi.fn().mockResolvedValue({ success: true, orderId: '', action: 'PARTIAL_REFUND' }),
      freezeEscrow: vi.fn().mockResolvedValue({ success: true, orderId: '', action: 'FREEZE' }),
      adjustEscrow: vi.fn().mockResolvedValue({ success: true, orderId: '', action: 'ADJUSTMENT' }),
      ...overrides,
    };
  }

  beforeEach(() => {
    window.adminApi = makeMockApi();
  });

  // ── 1. AdminShell Navigation Filtering ────────────────────────────────────

  it('filters sidebar navigation to only show teams matching user modules', async () => {
    await act(async () => {
      render(<AdminShell user={MOCK_ASSIGNED_USER} onLogout={vi.fn()} />);
    });

    // Dashboard is always present
    expect(screen.getByRole('button', { name: /dashboard/i })).toBeDefined();

    // Assigned team 'Fulfillment & Logistics' should be visible
    expect(screen.getByText('Fulfillment & Logistics')).toBeDefined();
    expect(screen.getByRole('button', { name: /orders/i })).toBeDefined();

    // Unassigned teams should NOT be rendered in navigation
    expect(screen.queryByText('Trust, Safety & Resolution')).toBeNull();
    expect(screen.queryByText('Merchant & Catalog')).toBeNull();
    expect(screen.queryByText('Finance & Escrow Settlement')).toBeNull();
    expect(screen.queryByText('Platform Governance')).toBeNull();

    // Badges in header and sidebar
    expect(screen.getByText('FULFILLMENT AND LOGISTICS')).toBeDefined();
    expect(screen.getByText('TEAM_MEMBER')).toBeDefined();
  });

  // ── 2. AssignmentRequiredView ─────────────────────────────────────────────

  it('renders unassigned view with assignment code input form', async () => {
    const handleAssigned = vi.fn();
    const handleLogout = vi.fn();

    render(
      <AssignmentRequiredView
        user={MOCK_UNASSIGNED_USER}
        onAssigned={handleAssigned}
        onLogout={handleLogout}
      />
    );

    expect(screen.getByText('Administrative Assignment')).toBeDefined();
    expect(screen.getByText('UNASSIGNED')).toBeDefined();
    expect(screen.getByText('New Administrator')).toBeDefined();
    expect(screen.getByLabelText(/assignment access code/i)).toBeDefined();

    // Enter code and submit
    fireEvent.change(screen.getByLabelText(/assignment access code/i), {
      target: { value: 'ADM-FULFILL-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /activate assignment/i }));

    await waitFor(() => {
      expect(window.adminApi!.acceptAssignment).toHaveBeenCalledWith('ADM-FULFILL-123');
      expect(handleAssigned).toHaveBeenCalled();
    });
  });

  it('renders suspended view with alert and hides activation form', () => {
    render(
      <AssignmentRequiredView
        user={MOCK_SUSPENDED_USER}
        onAssigned={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(screen.getByText('SUSPENDED')).toBeDefined();
    expect(screen.getByText(/your administrative operational assignment is currently suspended/i)).toBeDefined();
    // Activation code input should not exist for suspended admins
    expect(screen.queryByLabelText(/assignment access code/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /activate assignment/i })).toBeNull();
  });

  // ── 3. App State Machine for ASSIGNMENT_REQUIRED ──────────────────────────

  it('App transitions to AssignmentRequiredView when getSession returns ASSIGNMENT_REQUIRED', async () => {
    window.adminApi = makeMockApi({
      getSession: vi.fn().mockResolvedValue({
        authenticated: false,
        reason: 'ASSIGNMENT_REQUIRED',
        user: MOCK_UNASSIGNED_USER,
      }),
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Administrative Assignment')).toBeDefined();
      expect(screen.getByText('UNASSIGNED')).toBeDefined();
      expect(screen.getByText('New Administrator')).toBeDefined();
    });
  });
});
