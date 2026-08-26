'use strict';

const { DisputeRepository } = require('../repositories/DisputeRepository.cjs');
const {
    DisputeService,
    DISPUTE_RESOLUTION_ADMIN_ROLES,
} = require('../services/DisputeService.cjs');
const { DisputeController } = require('../controllers/DisputeController.cjs');

function createDisputeController(deps) {
    const disputeRepository = new DisputeRepository({ db: deps.db });
    const disputeService = new DisputeService({
        disputeRepository,
        escrowService: deps.escrowService,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        uploadFile: deps.uploadFile,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        uuid: deps.uuid,
        io: deps.io
    });
    return new DisputeController({
        disputeService,
        formatError: deps.formatError,
        toInteger: deps.toInteger
    });
}

function registerAdminDisputeRoutes(app, deps) {
    const controller = createDisputeController(deps);
    const { auth, requireRoles, requireAdminRoles } = deps;

    app.get(
        '/api/admin/disputes/analytics',
        auth,
        requireRoles('admin'),
        controller.getDisputeAnalytics
    );

    app.get(
        '/api/admin/disputes',
        auth,
        requireRoles('admin'),
        controller.listAdminDisputes
    );

    app.get(
        '/api/admin/disputes/:id',
        auth,
        requireRoles('admin'),
        controller.getDisputeDetails
    );

    app.patch(
        '/api/admin/disputes/:id',
        auth,
        requireRoles('admin'),
        requireAdminRoles(
            'ACCESS_CONTROL_ADMIN',
            'DISPUTE_RESOLUTION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'CUSTOMER_SUPPORT_SPECIALIST',
            'COMPLIANCE_AUDITOR'
        ),
        controller.updateDisputeAdminStatus
    );

    app.post(
        '/api/admin/disputes/:id/resolve',
        auth,
        requireRoles('admin'),
        requireAdminRoles(...DISPUTE_RESOLUTION_ADMIN_ROLES),
        controller.resolveDispute
    );

    app.post(
        '/api/admin/disputes/:id/appeal/resolve',
        auth,
        requireRoles('admin'),
        requireAdminRoles(...DISPUTE_RESOLUTION_ADMIN_ROLES),
        controller.resolveAppeal
    );
}

function registerUserDisputeRoutes(app, deps) {
    const controller = createDisputeController(deps);
    const {
        auth,
        requireBuyerAccount,
        requireSellerType,
        requireSellerContextIfSeller,
        disputeEvidenceUpload
    } = deps;

    app.get(
        '/api/disputes',
        auth,
        requireSellerContextIfSeller,
        controller.listDisputes
    );

    app.post(
        '/api/disputes',
        auth,
        requireBuyerAccount,
        controller.createDispute
    );

    app.get(
        '/api/disputes/:id',
        auth,
        requireSellerContextIfSeller,
        controller.getDisputeDetails
    );

    app.get(
        '/api/disputes/:id/evidence/:evidenceId',
        auth,
        requireSellerContextIfSeller,
        controller.getEvidenceFile
    );

    app.post(
        '/api/disputes/:id/evidence',
        auth,
        requireSellerContextIfSeller,
        disputeEvidenceUpload.single('file'),
        controller.uploadEvidence
    );

    app.post(
        '/api/disputes/:id/response',
        auth,
        requireSellerType('business'),
        controller.submitSellerResponse
    );

    app.post(
        '/api/disputes/:id/messages',
        auth,
        requireSellerContextIfSeller,
        controller.sendDisputeMessage
    );

    app.post(
        '/api/disputes/:id/appeal',
        auth,
        requireSellerContextIfSeller,
        controller.submitAppeal
    );
}

module.exports = {
    createDisputeController,
    registerAdminDisputeRoutes,
    registerUserDisputeRoutes
};
