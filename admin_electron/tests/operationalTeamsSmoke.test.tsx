/**
 * Job 2.9 — Operational Teams End-to-End Integration Smoke Tests (Electron Renderer)
 *
 * Verifies navigation filtering, boundary enforcement, and view rendering across
 * all 5 operational teams in the TrustNest Governed Admin Architecture:
 * 1. FULFILLMENT_AND_LOGISTICS (Team 1)
 * 2. TRUST_SAFETY_AND_RESOLUTION (Team 2)
 * 3. MERCHANT_AND_CATALOG (Team 3)
 * 4. FINANCE_AND_ESCROW (Team 4)
 * 5. PLATFORM_GOVERNANCE (Team 5)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { AdminShell } from '../renderer/src/views/AdminShell';
import type { AdminApi } from '../preload/index';
import type { AdminUser, AdminTeam } from '../shared/ipc-contracts';

describe('Job 2.9 — 5 Operational Teams End-to-End Smoke Tests', () => {
  function makeMockApi(overrides: Partial<AdminApi> = {}): AdminApi {
    return {
      getSystemInfo: vi.fn().mockResolvedValue({
        appVersion: '1.0.0',
        electronVersion: '44.2.0',
        nodeVersion: '22.0.0',
        platform: 'win32',
        arch: 'x64',
      }),
      getSessionStatus: vi.fn().mockResolvedValue({ storageReady: true, hasStoredSession: true }),
      pingBackend: vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 25, timestamp: '2026-09-28T00:00:00.000Z' }),
      openExternal: vi.fn().mockResolvedValue({ success: true }),
      getSession: vi.fn().mockResolvedValue({ authenticated: true }),
      login: vi.fn(),
      verifyOtp: vi.fn(),
      logout: vi.fn().mockResolvedValue({ success: true }),
      register: vi.fn(),
      // Job 2.5 Overview
      getDashboardOverview: vi.fn().mockResolvedValue({
        metrics: { buyers: 120, businessSellers: 34, admins: 8, totalOrders: 450, activeOrders: 28, openDisputes: 3, pendingAccountDeletions: 0 },
        recentOrders: [],
        recentDisputes: [],
      }),
      // Orders
      listOrders: vi.fn().mockResolvedValue({ orders: [] }),
      updateOrderStatus: vi.fn().mockResolvedValue({ success: true }),
      // Disputes
      listDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
      getDisputeDetail: vi.fn().mockResolvedValue({} as any),
      updateDisputeStatus: vi.fn().mockResolvedValue({ success: true }),
      // Users & Admin Governance
      listUsers: vi.fn().mockResolvedValue({ users: [] }),
      verifyUser: vi.fn().mockResolvedValue({ user: {} as any }),
      getAssignment: vi.fn().mockResolvedValue({ assignment: null, assignmentStatus: 'ACTIVE' }),
      acceptAssignment: vi.fn().mockResolvedValue({ success: true, assignmentStatus: 'ACTIVE', assignment: {} as any }),
      listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [] }),
      listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
      createAdminTeamInvite: vi.fn(),
      revokeAdminTeamInvite: vi.fn(),
      updateAdminAssignmentStatus: vi.fn(),
      provisionEnrollment: vi.fn(),
      listEnrollments: vi.fn().mockResolvedValue({ enrollments: [] }),
      getEnrollment: vi.fn(),
      revokeEnrollment: vi.fn(),
      // Wave-2: Sellers
      listSellers: vi.fn().mockResolvedValue({
        sellers: [
          { id: 'sel-1', name: 'Apex Retailers', email: 'apex@example.com', isApproved: true, isSuspended: false, createdAt: '2026-09-01' },
        ],
      }),
      updateSellerApproval: vi.fn().mockResolvedValue({ success: true, sellerId: 'sel-1', canSell: true }),
      recordSellerAction: vi.fn().mockResolvedValue({ success: true, sellerId: 'sel-1', action: 'SUSPEND' }),
      // Wave-2: Products
      getProductsSummary: vi.fn().mockResolvedValue({
        metrics: {
          activeProducts: 38,
          incompleteProducts: 2,
          lowStockProducts: 4,
          hiddenOrArchivedProducts: 2,
          recentlyCreatedProducts: 3,
          totalProducts: 42,
        },
        categories: [{ category: 'Electronics', count: 20 }],
        recentProducts: [],
      }),
      listProducts: vi.fn().mockResolvedValue({
        products: [
          { id: 'prod-1', title: 'Wireless Headset', price: 99.99, isFlagged: false, isApproved: true, stock: 15, sellerId: 'sel-1' },
        ],
      }),
      reviewProduct: vi.fn().mockResolvedValue({ success: true, productId: 'prod-1', action: 'APPROVE' }),
      getProductsEscrowFeePolicy: vi.fn().mockResolvedValue({ policy: { fee_percent: '2.50', updated_at: '2026-10-15T00:00:00.000Z' }, canUpdate: true }),
      updateProductsEscrowFeePolicy: vi.fn().mockResolvedValue({ policy: { fee_percent: '2.50', updated_at: '2026-10-15T00:00:00.000Z' }, canUpdate: true }),
      // Wave-2: Logistics
      getLogisticsSummary: vi.fn().mockResolvedValue({
        metrics: {
          awaitingPickup: 5,
          inTransit: 25,
          delivered: 120,
          handoverVerified: 10,
          exceptionOrders: 0,
          lowStockProducts: 3,
        },
        recentOrders: [],
      }),
      updateLogistics: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-1' }),
      // Wave-2: Buyer Support
      getBuyerSupportSummary: vi.fn().mockResolvedValue({
        totalBuyers: 320,
        activeBuyers: 110,
        pendingInquiries: 4,
        resolvedInquiries: 18,
        recentInquiries: [
          { id: 'inq-1', buyerName: 'Alice Buyer', subject: 'Late tracking update', status: 'OPEN', createdAt: '2026-09-28T00:00:00.000Z' },
        ],
      }),
      // Wave-2: Payments
      getPaymentsOverview: vi.fn().mockResolvedValue({
        currency: 'PHP',
        totalEscrowHeld: 14500.50,
        totalReleased: 89000.00,
        totalRefunded: 450.00,
        totalFrozen: 1200.00,
        totalDisputed: 1200.00,
        pendingSettlements: 12,
        activeOrdersInEscrow: 14,
        escrowLedgerCount: 52,
        settlementsCount: 38,
      }),
      getPaymentsLedger: vi.fn().mockResolvedValue({
        entries: [
          { id: 'esc-1', orderId: 'ord-101', amount: 250.00, currency: 'USD', status: 'HELD', createdAt: '2026-09-27' },
        ],
      }),
      getPaymentsSettlements: vi.fn().mockResolvedValue({ settlements: [] }),
      getPaymentsMonitoring: vi.fn().mockResolvedValue({ alerts: [] }),
      getPaymentsAudit: vi.fn().mockResolvedValue({ entries: [] }),
      getPaymentsReports: vi.fn().mockResolvedValue({ summary: { period: '', totalVolume: 0, totalFees: 0, netPayouts: 0, refundRate: 0 } }),
      releaseEscrow: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-101', action: 'RELEASE' }),
      refundEscrow: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-101', action: 'REFUND' }),
      partialRefundEscrow: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-101', action: 'PARTIAL_REFUND' }),
      freezeEscrow: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-101', action: 'FREEZE' }),
      adjustEscrow: vi.fn().mockResolvedValue({ success: true, orderId: 'ord-101', action: 'ADJUSTMENT' }),
      ...overrides,
    } as AdminApi;
  }

  function createTeamUser(team: AdminTeam, modules: string[], role: 'TEAM_MEMBER' | 'TEAM_LEADER' = 'TEAM_MEMBER'): AdminUser {
    return {
      id: `usr-${team.toLowerCase()}`,
      name: `${team} Specialist`,
      email: `${team.toLowerCase()}@trustnest.com`,
      role: 'admin',
      admin_role: 'ADMIN',
      admin_department: null,
      assignmentContext: {
        assignmentId: `asgn-${team.toLowerCase()}`,
        team,
        functionalRole: role,
        modules,
        effectivePermissions: modules.map((m) => `${m}.view`),
        assignmentStatus: 'ACTIVE',
      },
    };
  }

  let mockApi: AdminApi;

  beforeEach(() => {
    mockApi = makeMockApi();
    (window as any).adminApi = mockApi;
  });

  it('Team 1 (FULFILLMENT_AND_LOGISTICS) can navigate to Orders and Logistics modules and sees operational controls', async () => {
    const user = createTeamUser('FULFILLMENT_AND_LOGISTICS', ['orders', 'logistics', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    // Orders tab should be present
    const ordersBtn = screen.getByRole('button', { name: /orders/i });
    expect(ordersBtn).toBeDefined();

    // Logistics tab should be present
    const logisticsBtn = screen.getByRole('button', { name: /logistics/i });
    expect(logisticsBtn).toBeDefined();

    // Merchant & Catalog (Sellers/Products) and Finance (Payments) should NOT be visible
    expect(screen.queryByRole('button', { name: /sellers/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /payments/i })).toBeNull();

    // Click logistics tab
    await act(async () => {
      fireEvent.click(logisticsBtn);
    });

    // Logistics view should be rendered
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Logistics', level: 1 })).toBeDefined();
    });
    expect(mockApi.getLogisticsSummary).toHaveBeenCalled();
    expect(screen.getByText('Awaiting Pickup')).toBeDefined();
    expect(screen.getByText('Handover Verified')).toBeDefined();
    expect(screen.getByText('Low Stock Products')).toBeDefined();
    expect(screen.queryByText('Application Shell Error')).toBeNull();
  });

  it('Team 2 (TRUST_SAFETY_AND_RESOLUTION) can navigate to Disputes and Buyer Support modules', async () => {
    const user = createTeamUser('TRUST_SAFETY_AND_RESOLUTION', ['disputes', 'buyer_support', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const disputesBtn = screen.getByRole('button', { name: /disputes/i });
    const buyerSupportBtn = screen.getByRole('button', { name: /buyer support/i });
    expect(disputesBtn).toBeDefined();
    expect(buyerSupportBtn).toBeDefined();

    // Logistics and Sellers should NOT be visible
    expect(screen.queryByRole('button', { name: /logistics/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /sellers/i })).toBeNull();

    // Navigate to buyer support
    await act(async () => {
      fireEvent.click(buyerSupportBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Buyer Support', level: 1 })).toBeDefined();
    });
    expect(mockApi.getBuyerSupportSummary).toHaveBeenCalled();
  });

  it('Team 3 (MARKETPLACE_AND_CATALOG) can navigate to Sellers and Products moderation views', async () => {
    const user = createTeamUser('MARKETPLACE_AND_CATALOG', ['sellers', 'products', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const sellersBtn = screen.getByRole('button', { name: /legacy seller approval/i });
    const productsBtn = screen.getByRole('button', { name: /products/i });
    expect(sellersBtn).toBeDefined();
    expect(productsBtn).toBeDefined();

    // Payments and Orders should NOT be visible
    expect(screen.queryByRole('button', { name: /payments/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /orders/i })).toBeNull();

    // Navigate to sellers
    await act(async () => {
      fireEvent.click(sellersBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Legacy Seller Approval', level: 1 })).toBeDefined();
    });
    expect(mockApi.listSellers).toHaveBeenCalled();

    // Navigate to products
    await act(async () => {
      fireEvent.click(productsBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Product Catalog', level: 1 })).toBeDefined();
    });
    expect(mockApi.getProductsSummary).toHaveBeenCalled();
    expect(screen.getByText('Total Products')).toBeDefined();
    expect(screen.getByText('Incomplete')).toBeDefined();
    expect(screen.getByText('Low Stock')).toBeDefined();
    expect(screen.queryByText('Application Shell Error')).toBeNull();
  });

  it('Team 4 (FINANCE_AND_ESCROW) can navigate to Payments and escrow financial actions', async () => {
    const user = createTeamUser('FINANCE_AND_ESCROW', ['payments', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const paymentsBtn = screen.getByRole('button', { name: /payments/i });
    expect(paymentsBtn).toBeDefined();

    // Sellers, Products, Orders should NOT be visible
    expect(screen.queryByRole('button', { name: /sellers/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /products/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /orders/i })).toBeNull();

    // Navigate to payments
    await act(async () => {
      fireEvent.click(paymentsBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Payments & Escrow', level: 1 })).toBeDefined();
    });
    expect(mockApi.getPaymentsOverview).toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /escrow ledger/i }));
    });

    await waitFor(() => {
      expect(screen.getByText('ord-101')).toBeDefined();
      expect(screen.queryByText('Application Shell Error')).toBeNull();
    });
  });

  it('Team 5 (PLATFORM_GOVERNANCE) can navigate to Users and Admin Team management', async () => {
    const user = createTeamUser('PLATFORM_GOVERNANCE', ['users', 'admin_team', 'cases'], 'TEAM_LEADER');
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const usersBtn = screen.getByRole('button', { name: /buyer & manager accounts/i });
    const adminTeamBtn = screen.getByRole('button', { name: /admin team/i });
    expect(usersBtn).toBeDefined();
    expect(adminTeamBtn).toBeDefined();

    // Operational modules remain assigned to their owning teams.
    expect(screen.queryByRole('button', { name: /orders/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /disputes/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /payments/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /logistics/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /buyer support/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /legacy seller approval/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /products/i })).toBeNull();
    expect(screen.getByRole('button', { name: /dashboard/i })).toBeDefined();

    // Navigate to Admin Team view
    await act(async () => {
      fireEvent.click(adminTeamBtn);
    });

    await waitFor(() => {
      expect(mockApi.listAdminTeamMembers).toHaveBeenCalled();
    });
  });

  it('Cross-Team Collaboration module is accessible to all assigned teams', async () => {
    const user = createTeamUser('FULFILLMENT_AND_LOGISTICS', ['orders', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const casesBtn = screen.getByRole('button', { name: /case dockets/i });
    expect(casesBtn).toBeDefined();

    await act(async () => {
      fireEvent.click(casesBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Case Collaboration', level: 1 })).toBeDefined();
    });
  });
});
