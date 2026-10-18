/**
 * Job 2.9 — Operational Teams End-to-End Integration Smoke Tests (Electron Renderer)
 *
 * Verifies navigation filtering, boundary enforcement, and view rendering across
 * the operational teams retained in the TrustNest Governed Admin Architecture.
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
          { id: 'prod-1', name: 'Wireless Headset', price: 99.99, currency: 'PHP', status: 'ACTIVE', sellerId: 'sel-1', sellerName: 'Apex Retailers', category: 'Electronics', imageUrl: null, stockQuantity: 15, createdAt: '2026-09-28T00:00:00.000Z', updatedAt: '2026-09-28T00:00:00.000Z', images: [], isActive: true, isArchived: false, averageRating: 0, reviewCount: 0, reviews: [], moderationFlag: null },
        ],
      }),
      reviewProduct: vi.fn().mockResolvedValue({ success: true, productId: 'prod-1', action: 'APPROVE' }),
      getProductsEscrowFeePolicy: vi.fn().mockResolvedValue({ policy: { fee_percent: '2.50', updated_at: '2026-10-15T00:00:00.000Z' }, canUpdate: true }),
      updateProductsEscrowFeePolicy: vi.fn().mockResolvedValue({ policy: { fee_percent: '2.50', updated_at: '2026-10-15T00:00:00.000Z' }, canUpdate: true }),

      // Wave-2: Buyer Support
      getBuyerSupportSummary: vi.fn().mockResolvedValue({
        metrics: { openInquiries: 4, returnRefundCases: 0, activeBuyerOrders: 0, openComplaints: 0, openBuyerFeedback: 0, resolved30Days: 18, activeBuyers: 110 },
        cases: [{ caseKey: 'dispute:inq-1', caseType: 'Complaint', id: 'inq-1', disputeId: 'inq-1', orderId: 'ord-1', buyerName: 'Alice Buyer', buyerEmail: 'alice@example.test', sellerNames: null, issueType: 'Buyer dispute', status: 'OPEN', description: 'Late tracking update', createdAt: '2026-09-28T00:00:00.000Z', updatedAt: '2026-09-28T00:00:00.000Z', escalationTarget: 'Legal & Compliance' }],
        inquiries: [], returns: [], feedback: [],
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
    window.localStorage.clear();
  });

  it('TRUST_SAFETY_AND_RESOLUTION can navigate to Disputes and Buyer Support modules', async () => {
    const user = createTeamUser('TRUST_SAFETY_AND_RESOLUTION', ['disputes', 'buyer_support', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const disputesBtn = screen.getByRole('button', { name: /disputes/i });
    const buyerSupportBtn = screen.getByRole('button', { name: /buyer support/i });
    expect(disputesBtn).toBeDefined();
    expect(buyerSupportBtn).toBeDefined();

    // Sellers should NOT be visible
    expect(screen.queryByRole('button', { name: /logistics/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /sellers/i })).toBeNull();

    // Navigate to buyer support
    await act(async () => {
      fireEvent.click(buyerSupportBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Buyer Support Operations', level: 1 })).toBeDefined();
    });
    expect(mockApi.getBuyerSupportSummary).toHaveBeenCalled();
  });

  it('MARKETPLACE_AND_CATALOG can navigate to Products and has no legacy seller approval module', async () => {
    const user = createTeamUser('MARKETPLACE_AND_CATALOG', ['products', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /legacy seller approval/i })).toBeNull();
    const productsBtn = screen.getByRole('button', { name: /products/i });
    expect(productsBtn).toBeDefined();

    // Payments and Orders should NOT be visible
    expect(screen.queryByRole('button', { name: /payments/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /orders/i })).toBeNull();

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

  it('FINANCE_AND_ESCROW can navigate to Payments and escrow financial actions', async () => {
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

  it('PLATFORM_GOVERNANCE can navigate to Users and Admin Team management', async () => {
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
    expect(adminTeamBtn.querySelector('.nav-item-icon i')?.classList.contains('ti-shield-lock')).toBe(true);
    expect(screen.getByRole('button', { name: /dashboard/i }).querySelector('.nav-item-icon i')?.classList.contains('ti-layout-dashboard')).toBe(true);

    // Navigate to Admin Team view
    await act(async () => {
      fireEvent.click(adminTeamBtn);
    });

    await waitFor(() => {
      expect(mockApi.listAdminTeamMembers).toHaveBeenCalled();
    });
  });

  it('exposes shared System Settings and appearance preferences to every active team', async () => {
    const user = createTeamUser('PLATFORM_GOVERNANCE', ['platform_governance']);
    if (user.assignmentContext) user.assignmentContext.functionalRole = 'PLATFORM_ADMINISTRATOR';
    user.assignmentContext?.effectivePermissions?.push('delivery.runtime_gate.change');
    const { unmount } = render(<AdminShell user={user} onLogout={vi.fn()} />);

    const settingsButton = screen.getByRole('button', { name: /system settings/i });
    expect(settingsButton).toBeDefined();
    expect(settingsButton.querySelector('.nav-item-icon i')?.classList.contains('ti-settings')).toBe(true);
    expect(screen.getByRole('button', { name: /delivery runtime gate/i }).querySelector('.nav-item-icon i')?.classList.contains('ti-lock')).toBe(true);
    await act(async () => { fireEvent.click(settingsButton); });
    expect(await screen.findByRole('heading', { name: 'System Settings', level: 1 })).toBeDefined();
    expect(screen.getByText('Choose the theme used across all Admin teams and modules.')).toBeDefined();
    expect(await screen.findByText('Reachable')).toBeDefined();
    expect(mockApi.getSystemInfo).toHaveBeenCalled();
    expect(mockApi.pingBackend).toHaveBeenCalled();

    unmount();
    const otherTeam = createTeamUser('TRUST_SAFETY_AND_RESOLUTION', ['disputes']);
    const otherRender = render(<AdminShell user={otherTeam} onLogout={vi.fn()} />);
    const otherSettings = screen.getByRole('button', { name: /system settings/i });
    expect(otherSettings).toBeDefined();
    const themeButton = screen.getByRole('button', { name: /switch to dark mode/i });
    fireEvent.click(themeButton);
    expect(document.querySelector('.shell-layout')?.getAttribute('data-admin-theme')).toBe('dark');
    expect(window.localStorage.getItem('trustnest.admin.theme')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: /system settings/i }));
    expect(await screen.findByRole('heading', { name: 'System Settings', level: 1 })).toBeDefined();
    expect(document.querySelector('.theme-preference-toggle')?.getAttribute('aria-pressed')).toBe('true');
    otherRender.unmount();

    const restored = render(<AdminShell user={otherTeam} onLogout={vi.fn()} />);
    expect(restored.container.querySelector('.shell-layout')?.getAttribute('data-admin-theme')).toBe('dark');
    restored.unmount();
  });

  it('keeps System Settings reachable for all assigned operational teams', () => {
    const teams: AdminTeam[] = [
      'TRUST_SAFETY_AND_RESOLUTION',
      'MARKETPLACE_AND_CATALOG',
      'FINANCE_AND_ESCROW',
      'STORE_HUB_AND_ACCOUNT_OPERATIONS',
      'PLATFORM_GOVERNANCE',
    ];

    for (const team of teams) {
      const view = render(<AdminShell user={createTeamUser(team, [])} onLogout={vi.fn()} />);
      expect(screen.getByRole('button', { name: /system settings/i })).toBeDefined();
      view.unmount();
    }
  });

  it('Cross-Team Collaboration module is accessible to assigned teams', async () => {
    const user = createTeamUser('TRUST_SAFETY_AND_RESOLUTION', ['disputes', 'cases']);
    render(<AdminShell user={user} onLogout={vi.fn()} />);

    const casesBtn = screen.getByRole('button', { name: /case dockets/i });
    expect(casesBtn).toBeDefined();

    await act(async () => {
      fireEvent.click(casesBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Case Dockets & RFIs', level: 1 })).toBeDefined();
    });
  });
});
