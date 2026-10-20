'use strict';

class CollaborationController {
    constructor({ collaborationService, formatError }) {
        this.collaborationService = collaborationService;
        this.formatError = formatError || ((error) => error?.message || String(error));
        for (const method of [
            'getCaseDocket', 'createRfi', 'listCaseRfis', 'listTeamRfiInbox', 'searchMerchantBusinesses', 'getRfiDetails',
            'acknowledgeRfi', 'respondRfi', 'resolveRfi', 'rejectRfi', 'cancelRfi',
            'createGrant', 'revokeGrant', 'listCaseGrants', 'downloadRfiAttachment',
            'downloadCaseEvidence', 'uploadRfiRequestAttachment',
            'uploadRfiResponseAttachment', 'downloadCourierLabel', 'downloadDeliveryProof',
            'updateDisputedBusinessStatus',
        ]) this[method] = this[method].bind(this);
    }

    async execute(req, res, work) {
        try {
            return await work();
        } catch (error) {
            const status = Number.isInteger(error?.status) ? error.status : 500;
            if (status >= 500) console.error('[Collaboration]', this.formatError(error));
            const code = error?.code || 'COLLABORATION_ERROR';
            const message = code === 'CASE_NOT_FOUND'
                ? 'Case not found or access denied'
                : error?.message || 'Collaboration request failed';
            return res.status(status).json({ error: message, code });
        }
    }

    actor(req) {
        return { assignment: req.adminAssignment, adminId: req.user.id };
    }

    async getCaseDocket(req, res) {
        return this.execute(req, res, async () => res.json(await this.collaborationService.getDocket({
            caseType: req.params.caseType,
            caseId: req.params.caseId,
            ...this.actor(req),
        })));
    }

    async updateDisputedBusinessStatus(req, res) {
        return this.execute(req, res, async () => res.json(await this.collaborationService.updateDisputedBusinessStatus({
            caseId: req.params.caseId,
            assignment: req.adminAssignment,
            actorId: req.user.id,
            status: req.body?.status,
            contactOutcome: req.body?.contactOutcome,
            reason: req.body?.reason,
        })));
    }

    async createRfi(req, res) {
        return this.execute(req, res, async () => {
            const resolved = await this.collaborationService.resolveCase(req.params.caseType, req.params.caseId);
            const result = await this.collaborationService.createRfi({
                resolved,
                ...this.actor(req),
                actorId: req.user.id,
                input: req.body || {},
            });
            return res.status(201).json({ rfi: result });
        });
    }

    async listCaseRfis(req, res) {
        return this.execute(req, res, async () => {
            const resolved = await this.collaborationService.resolveCase(req.params.caseType, req.params.caseId);
            const rfis = await this.collaborationService.listCaseRfis({ resolved, assignment: req.adminAssignment, adminId: req.user.id });
            return res.json({ rfis });
        });
    }

    async listTeamRfiInbox(req, res) {
        return this.execute(req, res, async () => res.json({
            rfis: await this.collaborationService.listTeamRfiInbox(req.adminAssignment),
        }));
    }

    async searchMerchantBusinesses(req, res) {
        return this.execute(req, res, async () => res.json({
            businesses: await this.collaborationService.searchEligibleMerchantBusinesses(req.query?.q, req.adminAssignment),
        }));
    }

    async getRfiDetails(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.getRfiDetails(req.params.id, req.adminAssignment) }));
    }

    async acknowledgeRfi(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.transitionRfi({
            id: req.params.id, assignment: req.adminAssignment, actorId: req.user.id, transition: 'acknowledge',
        }) }));
    }

    async respondRfi(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.transitionRfi({
            id: req.params.id, assignment: req.adminAssignment, actorId: req.user.id, transition: 'respond', payload: req.body || {},
        }) }));
    }

    async resolveRfi(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.transitionRfi({
            id: req.params.id, assignment: req.adminAssignment, actorId: req.user.id, transition: 'resolve', payload: req.body || {},
        }) }));
    }

    async rejectRfi(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.transitionRfi({
            id: req.params.id, assignment: req.adminAssignment, actorId: req.user.id, transition: 'reject', payload: req.body || {},
        }) }));
    }

    async cancelRfi(req, res) {
        return this.execute(req, res, async () => res.json({ rfi: await this.collaborationService.transitionRfi({
            id: req.params.id, assignment: req.adminAssignment, actorId: req.user.id, transition: 'cancel', payload: req.body || {},
        }) }));
    }

    async createGrant(req, res) {
        return this.execute(req, res, async () => res.status(201).json({ grant: await this.collaborationService.createGrant({
            input: req.body || {}, assignment: req.adminAssignment, issuerId: req.user.id,
        }) }));
    }

    async revokeGrant(req, res) {
        return this.execute(req, res, async () => res.json({ grant: await this.collaborationService.revokeGrant({
            grantId: req.params.id,
            reason: req.body?.reason ?? req.body?.revocationReason,
            assignment: req.adminAssignment,
            actorId: req.user.id,
        }) }));
    }

    async listCaseGrants(req, res) {
        return this.execute(req, res, async () => res.json({ grants: await this.collaborationService.listCaseGrants({
            caseType: req.params.caseType, caseId: req.params.caseId, assignment: req.adminAssignment,
        }) }));
    }

    async downloadRfiAttachment(req, res) {
        return this.execute(req, res, async () => {
            const file = await this.collaborationService.downloadRfiAttachment({
                rfiId: req.params.id, attachmentId: req.params.attachmentId, assignment: req.adminAssignment,
            });
            res.set('Cache-Control', 'private, no-store');
            res.type(file.contentType);
            res.set('Content-Disposition', `attachment; filename="${file.fileName.replace(/"/g, '')}"`);
            return res.send(file.body);
        });
    }

    async downloadCaseEvidence(req, res) {
        return this.execute(req, res, async () => {
            const file = await this.collaborationService.downloadCaseDocument({
                caseType: req.params.caseType, caseId: req.params.caseId,
                evidenceId: req.params.evidenceId, assignment: req.adminAssignment,
                adminId: req.user.id, kind: 'evidence',
            });
            res.set('Cache-Control', 'private, no-store');
            res.type(file.contentType);
            return res.send(file.body);
        });
    }

    async uploadRfiRequestAttachment(req, res) {
        return this.uploadAttachment(req, res, 'REQUEST');
    }

    async uploadRfiResponseAttachment(req, res) {
        return this.uploadAttachment(req, res, 'RESPONSE');
    }

    async uploadAttachment(req, res, phase) {
        return this.execute(req, res, async () => res.status(201).json({ attachment: await this.collaborationService.uploadAttachment({
            rfiId: req.params.id, file: req.file, assignment: req.adminAssignment, actorId: req.user.id, phase,
        }) }));
    }

    async downloadCourierLabel(req, res) {
        return this.downloadDocument(req, res, 'courier-label');
    }

    async downloadDeliveryProof(req, res) {
        return this.downloadDocument(req, res, 'delivery-proof');
    }

    async downloadDocument(req, res, kind) {
        return this.execute(req, res, async () => {
            const file = await this.collaborationService.downloadCaseDocument({
                caseType: req.params.caseType, caseId: req.params.caseId,
                assignment: req.adminAssignment, adminId: req.user.id, kind,
            });
            res.set('Cache-Control', 'private, no-store');
            res.type(file.contentType);
            return res.send(file.body);
        });
    }
}

module.exports = { CollaborationController };
