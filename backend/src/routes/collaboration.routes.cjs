'use strict';

const { CollaborationRepository } = require('../repositories/CollaborationRepository.cjs');
const { CollaborationService } = require('../services/CollaborationService.cjs');
const { CollaborationController } = require('../controllers/CollaborationController.cjs');
const { rfiAttachmentUpload } = require('../middleware/uploads.cjs');

function createCollaborationController(deps) {
    const repository = new CollaborationRepository({ db: deps.db });
    const service = new CollaborationService({
        repository,
        db: deps.db,
        uuid: deps.uuid,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        deleteSensitiveFile: deps.deleteSensitiveFile,
        securityLogger: deps.securityLogger,
    });
    return new CollaborationController({ collaborationService: service, formatError: deps.formatError });
}

function registerCollaborationRoutes(app, deps) {
    const controller = createCollaborationController(deps);
    const { auth } = deps;
    const requireActiveAssignment = deps.requireActiveAssignment;
    const requireModuleAccess = deps.requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck;
    const casesModule = requireModuleAccess('cases');

    app.get('/api/admin/cases/:caseType/:caseId/docket', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.docket.view'), controller.getCaseDocket);
    app.get('/api/admin/cases/merchant-businesses', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.docket.view'), controller.searchMerchantBusinesses);
    app.patch('/api/admin/cases/DISPUTE_INVESTIGATION/:caseId/business-status', auth, requireActiveAssignment, casesModule, requirePermissionCheck('store_hub.business_incident.manage', 'STORE_HUB_AND_ACCOUNT_OPERATIONS'), controller.updateDisputedBusinessStatus);
    app.post('/api/admin/cases/:caseType/:caseId/rfis', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.create'), controller.createRfi);
    app.get('/api/admin/cases/:caseType/:caseId/rfis', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.view'), controller.listCaseRfis);
    app.get('/api/admin/rfis/inbox', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.view'), controller.listTeamRfiInbox);
    app.get('/api/admin/rfis/:id', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.view'), controller.getRfiDetails);
    app.post('/api/admin/rfis/:id/acknowledge', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.respond'), controller.acknowledgeRfi);
    app.post('/api/admin/rfis/:id/respond', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.respond'), controller.respondRfi);
    app.post('/api/admin/rfis/:id/resolve', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.resolve'), controller.resolveRfi);
    app.post('/api/admin/rfis/:id/reject', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.respond'), controller.rejectRfi);
    app.post('/api/admin/rfis/:id/cancel', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.resolve'), controller.cancelRfi);
    app.post('/api/admin/cases/grants', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.grant.manage'), controller.createGrant);
    app.patch('/api/admin/cases/grants/:id/revoke', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.grant.manage'), controller.revokeGrant);
    app.get('/api/admin/cases/:caseType/:caseId/grants', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.grant.manage'), controller.listCaseGrants);
    app.get('/api/admin/rfis/:id/attachments/:attachmentId', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.view'), controller.downloadRfiAttachment);
    app.get('/api/admin/cases/:caseType/:caseId/evidence/:evidenceId', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.docket.view'), controller.downloadCaseEvidence);
    app.post('/api/admin/rfis/:id/attachments/request', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.create'), rfiAttachmentUpload.single('file'), controller.uploadRfiRequestAttachment);
    app.post('/api/admin/rfis/:id/attachments/response', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.rfi.respond'), rfiAttachmentUpload.single('file'), controller.uploadRfiResponseAttachment);
    app.get('/api/admin/cases/:caseType/:caseId/documents/courier-label', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.docket.view'), controller.downloadCourierLabel);
    app.get('/api/admin/cases/:caseType/:caseId/documents/delivery-proof', auth, requireActiveAssignment, casesModule, requirePermissionCheck('cases.docket.view'), controller.downloadDeliveryProof);
}

module.exports = { createCollaborationController, registerCollaborationRoutes };
