import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminApi } from '../preload/index';
import type { AdminBuyerSupportSummary, AdminUser } from '../shared/ipc-contracts';
import { BuyerSupportView } from '../renderer/src/views/BuyerSupportView';
import { SystemSettingsView } from '../renderer/src/views/SystemSettingsView';

const summary: AdminBuyerSupportSummary = {
  metrics: { openInquiries: 1, returnRefundCases: 0, activeBuyerOrders: 2, openComplaints: 1, openBuyerFeedback: 0, resolved30Days: 3, activeBuyers: 4 },
  cases: [{ caseKey: 'dispute:case-1', caseType: 'Complaint', id: 'case-1', disputeId: 'case-1', orderId: 'order-1', buyerName: 'A Buyer', buyerEmail: 'private@example.test', sellerNames: null, issueType: 'Buyer dispute', status: 'OPEN', description: 'A shipping question', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', escalationTarget: 'Legal & Compliance' }],
  inquiries: [], returns: [], feedback: [],
};

const user = {
  id: 'admin-1', name: 'Admin User', email: 'admin@example.test', role: 'admin', admin_role: 'ADMIN', admin_department: null,
  assignmentContext: { assignmentId: 'assignment-1', team: 'PLATFORM_GOVERNANCE', functionalRole: 'TEAM_MEMBER', modules: ['platform_governance'], effectivePermissions: [], assignmentStatus: 'ACTIVE' },
} as AdminUser;

describe('Admin Stitch workspace views', () => {
  it('shows real Buyer Support contract data and filters only loaded records', async () => {
    const api = { getBuyerSupportSummary: vi.fn().mockResolvedValue(summary) } as unknown as AdminApi;
    render(<BuyerSupportView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} availableModules={['disputes', 'cases']} onNavigate={vi.fn()} />);

    expect(await screen.findByText('A Buyer')).toBeTruthy();
    expect(screen.queryByText('private@example.test')).toBeNull();
    expect(screen.getByText('Account deletion & data privacy')).toBeTruthy();
    expect(screen.getByText(/does not expose a deletion-request queue/i)).toBeTruthy();
    expect(screen.queryByText('100%')).toBeNull();
    fireEvent.change(screen.getByLabelText('Search loaded support records'), { target: { value: 'missing' } });
    expect(screen.getByText('No records match these filters')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search loaded support records'), { target: { value: 'order-1' } });
    expect(screen.getByText('A Buyer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Returns' }));
    expect(screen.getByText('No records match these filters')).toBeTruthy();
  });

  it('reports only client runtime and API reachability information in read-only settings', async () => {
    const api = {
      getSystemInfo: vi.fn().mockResolvedValue({ appVersion: '1.2.3', electronVersion: '44.0.0', nodeVersion: '22.0.0', platform: 'win32', arch: 'x64' }),
      pingBackend: vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 18, timestamp: '2026-10-17T00:00:00.000Z' }),
    } as unknown as AdminApi;
    render(<SystemSettingsView api={api} user={user} theme="light" onToggleTheme={vi.fn()} onAuthError={vi.fn()} onForbidden={vi.fn()} />);

    expect(await screen.findByText('1.2.3')).toBeTruthy();
    expect(screen.getByText('Reachable')).toBeTruthy();
    expect(screen.getByText('18 ms')).toBeTruthy();
    expect(screen.getByText(/privileged service configuration and runtime-gate changes remain available only/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh diagnostics' }));
    await waitFor(() => expect(api.pingBackend).toHaveBeenCalledTimes(2));
  });
});
