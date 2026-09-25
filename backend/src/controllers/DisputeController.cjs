'use strict';

class DisputeController {
    constructor({ disputeService, formatError, toInteger }) {
        this.disputeService = disputeService;
        this.formatError = formatError;
        this.toInteger = toInteger;

        // Bind all methods to preserve context
        this.getDisputeAnalytics = this.getDisputeAnalytics.bind(this);
        this.listDisputes = this.listDisputes.bind(this);
        this.listAdminDisputes = this.listAdminDisputes.bind(this);
        this.getDisputeDetails = this.getDisputeDetails.bind(this);
        this.updateDisputeAdminStatus = this.updateDisputeAdminStatus.bind(this);
        this.createDispute = this.createDispute.bind(this);
        this.uploadEvidence = this.uploadEvidence.bind(this);
        this.getEvidenceFile = this.getEvidenceFile.bind(this);
        this.submitSellerResponse = this.submitSellerResponse.bind(this);
        this.sendDisputeMessage = this.sendDisputeMessage.bind(this);
        this.resolveDispute = this.resolveDispute.bind(this);
        this.submitAppeal = this.submitAppeal.bind(this);
        this.resolveAppeal = this.resolveAppeal.bind(this);
    }

    async getDisputeAnalytics(req, res) {
        try {
            const analytics = await this.disputeService.getDisputeAnalytics();
            return res.json(analytics);
        } catch (err) {
            console.error('[AdminDisputesAnalytics]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to fetch analytics' });
        }
    }

    async listDisputes(req, res) {
        try {
            const disputes = await this.disputeService.listDisputes(
                req.sellerResourceOwnerId ?? req.user.id,
                req.user.role
            );
            return res.json({ disputes });
        } catch (err) {
            console.error('[DisputesList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load disputes' });
        }
    }

    async listAdminDisputes(req, res) {
        const status = String(req.query?.status ?? '').trim().toUpperCase();
        const requestedLimit = this.toInteger(req.query?.limit, 100);
        const limit = Math.min(Math.max(requestedLimit, 1), 200);

        try {
            const disputes = await this.disputeService.listAdminDisputes(status, limit);
            return res.json({
                disputes: disputes.map((row) => ({
                    id: row.id,
                    orderId: row.order_id,
                    status: row.status,
                    description: row.description,
                    resolutionNote: row.resolution_note,
                    createdAt: row.created_at,
                    updatedAt: row.updated_at,
                    buyerId: row.buyer_id,
                    buyerName: row.buyer_name,
                    buyerEmail: row.buyer_email,
                    sellerNames: row.seller_names,
                })),
            });
        } catch (err) {
            console.error('[AdminDisputesList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin disputes' });
        }
    }

    async getDisputeDetails(req, res) {
        try {
            const details = await this.disputeService.getDisputeDetails(
                req.params.id,
                req.sellerResourceOwnerId ?? req.user.id,
                req.user.role
            );
            return res.json(details);
        } catch (err) {
            console.error('[DisputeDetails]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message || 'Server error' });
        }
    }

    async createDispute(req, res) {
        const { orderId, category, description, requestedResolution } = req.body;
        if (!orderId || !category || !description || !requestedResolution) {
            return res.status(400).json({ message: 'Missing required fields' });
        }

        try {
            const result = await this.disputeService.createDispute({
                orderId,
                category,
                description,
                requestedResolution,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.headers['user-agent'],
                requestId: req.id,
            });
            return res.status(201).json(result);
        } catch (err) {
            console.error('[DisputeCreate]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message });
        }
    }

    async uploadEvidence(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({ message: 'No file uploaded' });
            }

            const { fileUrl } = await this.disputeService.uploadEvidence({
                disputeId: req.params.id,
                file: req.file,
                accessUserId: req.sellerResourceOwnerId ?? req.user.id,
                uploadedBy: req.user.id,
                role: req.user.role
            });

            return res.status(201).json({
                message: 'Evidence uploaded successfully',
                fileUrl
            });
        } catch (err) {
            console.error('[DisputeEvidenceUpload]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message });
        }
    }

    async getEvidenceFile(req, res) {
        try {
            const file = await this.disputeService.getEvidenceFile({
                disputeId: req.params.id,
                evidenceId: req.params.evidenceId,
                userId: req.sellerResourceOwnerId ?? req.user.id,
                role: req.user.role,
            });
            res.set('Cache-Control', 'private, no-store');
            res.type(file.contentType);
            return res.send(file.body);
        } catch (err) {
            const status = err.status || 404;
            return res.status(status).json({ message: err.message || 'Evidence not found' });
        }
    }

    async submitSellerResponse(req, res) {
        const { sellerResponse, note } = req.body;
        try {
            await this.disputeService.submitSellerResponse({
                disputeId: req.params.id,
                sellerId: req.sellerResourceOwnerId ?? req.user.id,
                sellerResponse,
                note
            });
            return res.json({ message: 'Response submitted' });
        } catch (err) {
            console.error('[DisputeSellerResponse]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message || 'Server error' });
        }
    }

    async sendDisputeMessage(req, res) {
        const { message, isInternalNote } = req.body;
        try {
            await this.disputeService.sendDisputeMessage({
                disputeId: req.params.id,
                accessUserId: req.sellerResourceOwnerId ?? req.user.id,
                userId: req.user.id,
                role: req.user.role,
                message,
                isInternalNote
            });
            return res.status(201).json({ message: 'Message sent' });
        } catch (err) {
            console.error('[DisputeSendMessage]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message || 'Server error' });
        }
    }

    async resolveDispute(req, res) {
        const { resolutionType, decisionSummary, correctionReason, refundAmount } = req.body;
        try {
            await this.disputeService.resolveDispute({
                disputeId: req.params.id,
                resolutionType,
                decisionSummary,
                correctionReason,
                refundAmount,
                adminId: req.user.id,
                adminRole: req.user.admin_role,
                ip: req.ip,
                userAgent: req.headers['user-agent'],
                requestId: req.id,
            });
            return res.json({ message: 'Dispute resolved' });
        } catch (err) {
            console.error('[DisputeResolveAdmin]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message });
        }
    }

    async submitAppeal(req, res) {
        const { appealReason, writtenJustification } = req.body;
        if (!appealReason || !writtenJustification) {
            return res.status(400).json({ message: 'Missing appeal requirements' });
        }

        try {
            await this.disputeService.submitAppeal({
                disputeId: req.params.id,
                accessUserId: req.sellerResourceOwnerId ?? req.user.id,
                userId: req.user.id,
                role: req.user.role,
                appealReason,
                writtenJustification
            });
            return res.status(201).json({ message: 'Appeal submitted successfully' });
        } catch (err) {
            console.error('[DisputeSubmitAppeal]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message || 'Server error' });
        }
    }

    async resolveAppeal(req, res) {
        const { status, finalDecisionNote } = req.body;
        if (!['APPROVED', 'REJECTED'].includes(status)) {
            return res.status(400).json({ message: 'Invalid status' });
        }

        try {
            await this.disputeService.resolveAppeal({
                disputeId: req.params.id,
                status,
                finalDecisionNote,
                adminId: req.user.id,
                adminRole: req.user.admin_role
            });
            return res.json({ message: 'Appeal resolved' });
        } catch (err) {
            console.error('[DisputeResolveAppealAdmin]', this.formatError(err));
            const status = err.status || 500;
            return res.status(status).json({ message: err.message || 'Server error' });
        }
    }

    async updateDisputeAdminStatus(req, res) {
        const status = String(req.body?.status ?? '').trim().toUpperCase();
        const resolutionNote = String(req.body?.resolutionNote ?? '').trim();
        const reason = String(req.body?.reason ?? '').trim();
        const orderStatus = String(req.body?.orderStatus ?? '').trim().toUpperCase();

        const ADMIN_DISPUTE_STATUSES = new Set(['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED']);
        const ADMIN_ORDER_STATUSES = new Set([
            'PENDING',
            'PAYMENT_HELD',
            'CONFIRMED',
            'PROCESSING',
            'SHIPPED',
            'OUT_FOR_DELIVERY',
            'DELIVERED',
            'HANDOVER_VERIFIED',
            'COMPLETED',
            'DISPUTED',
            'CANCELLED',
            'REFUNDED'
        ]);

        if (!ADMIN_DISPUTE_STATUSES.has(status)) {
            return res.status(400).json({ message: 'Unsupported dispute status for admin update' });
        }
        if (orderStatus && !ADMIN_ORDER_STATUSES.has(orderStatus)) {
            return res.status(400).json({ message: 'Unsupported order status for admin dispute resolution' });
        }

        try {
            const result = await this.disputeService.updateDisputeAdminStatus({
                disputeId: req.params.id,
                status,
                resolutionNote,
                reason,
                orderStatus,
                adminId: req.user.id,
                adminRole: req.user.admin_role,
                ip: req.ip,
                userAgent: req.get('user-agent'),
                requestId: req.id,
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminDisputesUpdate]', this.formatError(err));
            const httpStatus = err.status || 500;
            return res.status(httpStatus).json({ message: err.message || 'Failed to update dispute' });
        }
    }
}

module.exports = { DisputeController };
