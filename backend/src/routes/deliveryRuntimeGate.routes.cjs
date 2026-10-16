'use strict';

const { isIP } = require('node:net');
const { DeliveryRuntimeGateRepository } = require('../repositories/DeliveryRuntimeGateRepository.cjs');
const { DeliveryRuntimeGateService } = require('../services/DeliveryRuntimeGateService.cjs');

function registerDeliveryRuntimeGateRoutes(app, deps) {
    const repository = new DeliveryRuntimeGateRepository();
    const service = new DeliveryRuntimeGateService({
        boundary: deps.applicationTransitionBoundary,
        repository,
    });
    const moduleAccess = deps.requireModuleAccess('platform_governance');
    const permissionCheck = deps.requirePermissionCheck('delivery.runtime_gate.change', 'PLATFORM_GOVERNANCE');

    app.put('/api/admin/delivery/runtime-gates/:gateId', deps.auth,
        deps.requireActiveAssignment, moduleAccess, permissionCheck,
        async (req, res) => {
            try {
                const result = await service.change({
                    actorUserId: req.user.id,
                    assignmentId: req.adminAssignment.id,
                    gateId: String(req.params.gateId ?? '').toUpperCase(),
                    nextState: req.body?.state,
                    expectedVersion: req.body?.expectedVersion,
                    reason: req.body?.reason,
                    evidenceReference: req.body?.evidenceReference,
                    prerequisiteEvidence: req.body?.prerequisiteEvidence,
                    ip: isIP(String(req.ip ?? '')) ? String(req.ip) : null,
                    userAgent: req.get?.('user-agent') ?? req.headers?.['user-agent'],
                });
                return res.status(200).json({ gate: result });
            } catch (error) {
                const status = Number.isInteger(error.status) ? error.status : 500;
                if (status >= 500) console.error('[DeliveryRuntimeGateChange]', error?.message);
                return res.status(status).json({
                    error: status >= 500 ? 'Failed to change runtime gate.' : error.message,
                    code: error.code ?? 'RUNTIME_GATE_CHANGE_FAILED',
                });
            }
        });

    return { service, repository };
}

module.exports = { registerDeliveryRuntimeGateRoutes };
