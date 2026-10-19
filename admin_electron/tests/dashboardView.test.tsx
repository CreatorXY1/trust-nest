import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminApi } from '../preload/index';
import { DashboardView } from '../renderer/src/views/DashboardView';

const orders = Array.from({ length: 10 }, (_, index) => ({
  id: `order-${index + 1}`, status: index === 0 ? 'DISPUTED' : 'PENDING', total: 120 + index,
  buyerName: `Buyer ${index + 1}`, itemCount: 1, sellerCount: 1,
  createdAt: `2026-10-17T0${index}:00:00.000Z`,
}));
const overview = {
  metrics: { buyers: 12, businessSellers: 4, admins: 3, totalOrders: 20, activeOrders: 7, openDisputes: 2, pendingAccountDeletions: 0 },
  recentOrders: orders,
  recentDisputes: [{ id: 'dispute-1', orderId: 'order-1', status: 'OPEN', buyerName: 'Buyer 1', createdAt: '2026-10-17T08:00:00.000Z' }],
};

afterEach(() => vi.restoreAllMocks());

describe('Platform Overview operational panels', () => {
  it('paginates returned orders, shows scoped operational records, and opens a permitted dispute detail', async () => {
    const getDashboardOverview = vi.fn().mockResolvedValue(overview);
    const pingBackend = vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 12, timestamp: '2026-10-17T08:00:00.000Z' });
    const onOpenDispute = vi.fn();
    const api = { getDashboardOverview, pingBackend } as unknown as AdminApi;
    render(<DashboardView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} onNavigate={vi.fn()} onOpenDispute={onOpenDispute} availableModules={['disputes']} />);

    await screen.findByText('Platform Overview');
    expect(await screen.findByText('Admin API reachable')).toBeDefined();
    expect(screen.getByText('RUNTIME AUDIT SEQUENCE')).toBeDefined();
    expect(screen.getByText(/does not provide an audit event stream or runtime gate state/)).toBeDefined();
    expect(document.querySelectorAll('.bento-data-table thead th')).toHaveLength(5);
    expect(screen.queryByRole('columnheader', { name: 'ACTION' })).toBeNull();
    expect(document.querySelector('.bento-row-action-btn')).toBeNull();
    expect(screen.getAllByText('1')).toHaveLength(1);
    expect(screen.getAllByText('Buyer 1')).toHaveLength(2);
    expect(screen.getAllByRole('row')).toHaveLength(11);

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Buyer 9')).toBeDefined());
    expect(screen.queryByText('Buyer 2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open docket' }));
    expect(onOpenDispute).toHaveBeenCalledWith('dispute-1');
    expect(pingBackend).toHaveBeenCalledTimes(1);
  });

  it('does not expose detail actions when the disputes module is outside the assigned scope', async () => {
    const api = { getDashboardOverview: vi.fn().mockResolvedValue(overview), pingBackend: vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 8, timestamp: '2026-10-17T08:00:00.000Z' }) } as unknown as AdminApi;
    render(<DashboardView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} onNavigate={vi.fn()} onOpenDispute={vi.fn()} availableModules={[]} />);
    await screen.findByText('Platform Overview');
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
  });
});

