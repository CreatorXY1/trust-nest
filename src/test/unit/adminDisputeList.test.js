import { describe, expect, it, vi } from 'vitest';
import { DisputeController } from '../../../backend/src/controllers/DisputeController.cjs';
import { requireRoles } from '../../../backend/middleware/auth.cjs';

function createResponse() {
    const response = {};
    response.status = vi.fn(() => response);
    response.json = vi.fn(() => response);
    return response;
}

function createController(rows = []) {
    const disputeService = {
        listAdminDisputes: vi.fn().mockResolvedValue(rows),
    };
    const controller = new DisputeController({
        disputeService,
        formatError: (error) => error?.message ?? String(error),
        toInteger: (value, fallback = 0) => {
            const parsed = Number.parseInt(value, 10);
            return Number.isFinite(parsed) ? parsed : fallback;
        },
    });

    return { controller, disputeService };
}

async function invokeAdminList({ user, query = {}, rows = [] }) {
    const { controller, disputeService } = createController(rows);
    const req = { user, query };
    const res = createResponse();
    const next = vi.fn(() => controller.listAdminDisputes(req, res));

    await requireRoles('admin')(req, res, next);
    await Promise.resolve();

    return { req, res, next, disputeService };
}

describe('GET /api/admin/disputes regression coverage', () => {
    it('allows an authorized administrator to list mapped dispute records', async () => {
        const rows = [{
            id: 'dispute-1',
            order_id: 'order-1',
            status: 'OPEN',
            description: 'Damaged item',
            resolution_note: null,
            created_at: '2026-08-21T00:00:00.000Z',
            updated_at: '2026-08-21T00:00:00.000Z',
            buyer_id: 'buyer-1',
            buyer_name: 'Buyer One',
            buyer_email: 'buyer@example.test',
            seller_names: 'Seller One',
        }];

        const { res, next, disputeService } = await invokeAdminList({
            user: { id: 'admin-1', role: 'admin', admin_role: 'ACCESS_CONTROL_ADMIN' },
            query: { status: 'open', limit: '25' },
            rows,
        });

        expect(next).toHaveBeenCalledOnce();
        expect(disputeService.listAdminDisputes).toHaveBeenCalledWith('OPEN', 25);
        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({
            disputes: [{
                id: 'dispute-1',
                orderId: 'order-1',
                status: 'OPEN',
                description: 'Damaged item',
                resolutionNote: null,
                createdAt: '2026-08-21T00:00:00.000Z',
                updatedAt: '2026-08-21T00:00:00.000Z',
                buyerId: 'buyer-1',
                buyerName: 'Buyer One',
                buyerEmail: 'buyer@example.test',
                sellerNames: 'Seller One',
            }],
        });
    });

    it('keeps invalid limits bounded and returns a valid empty response', async () => {
        const { res, disputeService } = await invokeAdminList({
            user: { id: 'admin-1', role: 'admin', admin_role: 'AUDIT_VIEWER' },
            query: { status: 'not-a-valid-status', limit: 'not-a-number' },
        });

        expect(disputeService.listAdminDisputes).toHaveBeenCalledWith('NOT-A-VALID-STATUS', 100);
        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ disputes: [] });
    });

    it('allows AUDIT_VIEWER to read the list under the actual admin-only route model', async () => {
        const { res, next } = await invokeAdminList({
            user: { id: 'viewer-1', role: 'admin', admin_role: 'AUDIT_VIEWER' },
        });

        expect(next).toHaveBeenCalledOnce();
        expect(res.status).not.toHaveBeenCalled();
    });

    it('blocks non-admin users before the controller executes', async () => {
        const { res, next, disputeService } = await invokeAdminList({
            user: { id: 'buyer-1', role: 'buyer' },
        });

        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ message: 'You do not have access to this resource' });
        expect(disputeService.listAdminDisputes).not.toHaveBeenCalled();
    });
});
