'use strict';

const { normalizeDispute } = require('../utils/disputeHelpers.cjs');

const DISPUTE_RESOLUTION_ADMIN_ROLES = Object.freeze([
    'ACCESS_CONTROL_ADMIN',
    'DISPUTE_RESOLUTION_SPECIALIST',
]);

const DISPUTE_FREEZE_ADMIN_ROLES = Object.freeze([
    ...DISPUTE_RESOLUTION_ADMIN_ROLES,
    'ESCROW_RELEASE_OFFICER',
    'TRUST_AND_SAFETY_ANALYST',
    'COMPLIANCE_AUDITOR',
]);

function isAdminRoleAllowed(adminRole, allowedRoles) {
    // Model A: users.role = 'admin' is the sole authorization authority.
    // Under Model A, admin_role is 'ADMIN' or NULL, both of which possess full administrative authority.
    // For backwards compatibility, legacy ACCESS_CONTROL_ADMIN and DISPUTE_RESOLUTION_SPECIALIST are also accepted.
    // Callers with explicitly restricted roles (e.g. AUDIT_VIEWER, PAYMENT_SETTLEMENT_OFFICER) or non-admin callers (undefined) are rejected.
    if (adminRole === 'ADMIN' || adminRole === null) return true;
    if (adminRole === 'ACCESS_CONTROL_ADMIN' || adminRole === 'DISPUTE_RESOLUTION_SPECIALIST') return true;
    if (Array.isArray(allowedRoles) && allowedRoles.includes(String(adminRole ?? '').trim().toUpperCase())) return true;
    return false;
}

function authorizationError(message = 'Your admin role does not allow this dispute action') {
    const error = new Error(message);
    error.status = 403;
    return error;
}

class DisputeService {
    constructor({
        disputeRepository,
        escrowService,
        appendOrderTrackingEvent,
        uploadFile,
        uploadSensitiveFile = uploadFile,
        downloadSensitiveFile = async () => {
            const error = new Error('Private evidence storage is unavailable; uploads are disabled.');
            error.status = 503;
            throw error;
        },
        uuid,
        io,
        orderStateService,
        deliveryTaskRepository,
        deliveryCorrectionAuditRepository,
        createNotification,
    }) {
        this.disputeRepository = disputeRepository;
        this.escrowService = escrowService;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.uuid = uuid;
        this.io = io;
        this.orderStateService = orderStateService;
        this.deliveryTaskRepository = deliveryTaskRepository;
        this.deliveryCorrectionAuditRepository = deliveryCorrectionAuditRepository;
        this.createNotification = createNotification;
    }

    async getDisputeAnalytics() {
        const [counts, winRates, fraudCases] = await Promise.all([
            this.disputeRepository.getDisputeAnalytics(),
            this.disputeRepository.getResolutionWinRates(),
            this.disputeRepository.getDisputeFraudRiskFlags()
        ]);

        const totalDisputes = parseInt(counts.total_disputes, 10) || 0;
        const totalResolutions = parseInt(winRates.total_resolutions, 10) || 0;

        return {
            totalDisputes,
            openCases: parseInt(counts.open_cases, 10) || 0,
            resolvedCases: parseInt(counts.resolved_cases, 10) || 0,
            avgResolutionTimeSeconds: parseFloat(counts.avg_resolution_time_seconds) || 0,
            buyerWinRate: totalResolutions ? (parseInt(winRates.buyer_wins, 10) / totalResolutions) * 100 : 0,
            sellerWinRate: totalResolutions ? (parseInt(winRates.seller_wins, 10) / totalResolutions) * 100 : 0,
            totalRefundAmount: parseFloat(winRates.total_refund_amount) || 0,
            appealRate: totalDisputes ? (parseInt(counts.appealed_cases, 10) / totalDisputes) * 100 : 0,
            fraudCases: parseInt(fraudCases, 10) || 0
        };
    }

    async listDisputes(userId, role) {
        return this.disputeRepository.listDisputes(userId, role);
    }

    async getDisputeDetails(disputeId, userId, role) {
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, userId, role);
        if (!dispute) {
            const error = new Error('Dispute not found');
            error.status = 404;
            throw error;
        }

        const [evidence, messages, statusLogs, resolutions, appeals] = await Promise.all([
            this.disputeRepository.getEvidenceByDisputeId(dispute.id),
            this.disputeRepository.getMessagesByDisputeId(dispute.id),
            this.disputeRepository.getStatusLogsByDisputeId(dispute.id),
            this.disputeRepository.getResolutionsByDisputeId(dispute.id),
            this.disputeRepository.getAppealsByDisputeId(dispute.id)
        ]);

        return {
            dispute: normalizeDispute(dispute),
            evidence: evidence.map((row) => ({
                ...row,
                file_url: `/api/disputes/${dispute.id}/evidence/${row.id}`,
            })),
            messages,
            statusLogs,
            resolutions,
            appeals
        };
    }

    async createDispute({ orderId, category, description, requestedResolution, userId, ip, userAgent }) {
        return this.disputeRepository.withTransaction(async (client) => {
            const order = await this.disputeRepository.getOrderBuyerId(client, orderId, userId);
            if (!order) {
                const error = new Error('Order not found');
                error.status = 404;
                throw error;
            }

            const sellerId = await this.disputeRepository.getOrderSellerId(client, orderId);
            if (!sellerId) {
                const error = new Error('Seller not found for order');
                error.status = 400;
                throw error;
            }

            const disputeId = this.uuid();
            await this.disputeRepository.insertDispute(client, {
                id: disputeId,
                orderId,
                buyerId: userId,
                sellerId,
                category,
                description,
                requestedResolution
            });

            await this.disputeRepository.updateOrderStatus(client, orderId, 'DISPUTED');
            await this.escrowService.freezeEscrowPayment(client, order, sellerId, {
                performedBy: userId,
                ip,
                userAgent,
                reason: 'Dispute Opened',
            });

            const buyerClaimsCount = await this.disputeRepository.countBuyerDisputes(client, userId);
            if (buyerClaimsCount > 3) {
                await this.disputeRepository.insertBuyerRiskFlag(client, {
                    id: this.uuid(),
                    buyerId: userId,
                    flagType: 'REPEATED_CLAIMS',
                    severity: 'HIGH',
                    description: 'Buyer has opened multiple disputes'
                });
            }

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: 'DISPUTED',
                note: 'Buyer opened a dispute. Funds frozen.'
            });

            if (this.createNotification && sellerId) {
                void this.createNotification(
                    sellerId,
                    'DISPUTE_OPENED',
                    'Dispute Opened',
                    `A dispute was opened for Order ${orderId}. Category: ${category}.`,
                    { disputeId, orderId, category, path: '/seller/disputes' }
                );
            }

            return { disputeId, status: 'OPEN' };
        });
    }

    async uploadEvidence({ disputeId, file, userId, accessUserId, uploadedBy, role }) {
        const accessId = accessUserId ?? userId;
        const actorId = uploadedBy ?? userId;
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, accessId, role);
        if (!dispute) {
            const error = new Error('Dispute not found');
            error.status = 404;
            throw error;
        }

        const id = this.uuid();
        const fileKey = `disputes/${dispute.id}/${id}-${file.originalname}`;
        try {
            await this.uploadSensitiveFile(file.buffer, file.mimetype, fileKey);
        } catch (err) {
            const error = new Error(
                err?.status === 503
                    ? 'Private evidence storage is unavailable; evidence uploads are disabled.'
                    : 'Evidence upload failed'
            );
            error.status = err?.status === 503 ? 503 : 500;
            throw error;
        }

        const fileUrl = `/api/disputes/${dispute.id}/evidence/${id}`;
        await this.disputeRepository.insertDisputeEvidence(null, {
            id,
            disputeId: dispute.id,
            uploadedBy: actorId,
            fileUrl,
            fileType: file.mimetype,
            fileSize: file.size,
            s3Key: fileKey
        });

        return { fileUrl };
    }

    async getEvidenceFile({ disputeId, evidenceId, userId, role }) {
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, userId, role);
        if (!dispute) {
            const error = new Error('Evidence not found');
            error.status = 404;
            throw error;
        }

        const file = await this.disputeRepository.getEvidenceById(disputeId, evidenceId);
        if (!file) {
            const error = new Error('Evidence not found');
            error.status = 404;
            throw error;
        }

        try {
            const object = await this.downloadSensitiveFile(file.s3_key);
            return {
                body: object.Body,
                contentType: object.ContentType || file.file_type || 'application/octet-stream',
            };
        } catch (err) {
            const error = new Error(
                err?.status === 503
                    ? 'Private evidence storage is unavailable.'
                    : 'Evidence could not be retrieved'
            );
            error.status = err?.status === 503 ? 503 : 404;
            throw error;
        }
    }

    async submitSellerResponse({ disputeId, sellerId, sellerResponse, note }) {
        // SH-RDY-07: the seller response is a governed dispute-state transition.
        // It must lock the row and may only originate from an open response
        // window, so a resolved/closed/appealed dispute cannot regress to
        // UNDER_REVIEW and the write cannot race the admin resolve transaction.
        const eligibleSourceStatuses = new Set(['OPEN', 'WAITING_FOR_SELLER_RESPONSE']);
        return this.disputeRepository.withTransaction(async (client) => {
            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute || dispute.seller_id !== sellerId) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }
            if (!eligibleSourceStatuses.has(String(dispute.status))) {
                const error = new Error('The dispute is not accepting a seller response');
                error.status = 409;
                throw error;
            }

            await this.disputeRepository.updateDisputeSellerResponse(client, disputeId, {
                sellerResponse,
                note,
                status: 'UNDER_REVIEW'
            });

            return { success: true };
        });
    }

    async sendDisputeMessage({ disputeId, userId, accessUserId, role, message, isInternalNote }) {
        const accessId = accessUserId ?? userId;
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, accessId, role);
        if (!dispute) {
            const error = new Error('Dispute not found');
            error.status = 404;
            throw error;
        }

        const id = this.uuid();
        await this.disputeRepository.insertDisputeMessage(null, {
            id,
            disputeId: dispute.id,
            senderId: userId,
            message,
            isInternalNote: isInternalNote || false
        });

        return { success: true };
    }

    async resolveDispute({ disputeId, resolutionType, decisionSummary, correctionReason, refundAmount, adminId, adminRole, ip, userAgent, requestId }) {
        if (!isAdminRoleAllowed(adminRole, DISPUTE_RESOLUTION_ADMIN_ROLES)) {
            throw authorizationError();
        }

        return this.disputeRepository.withTransaction(async (client) => {
            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }
            if (['RESOLVED', 'CLOSED'].includes(String(dispute.status).toUpperCase())) {
                const error = new Error('Dispute has already been resolved');
                error.status = 409;
                throw error;
            }

            const order = resolutionType === 'SELLER_WINS'
                ? await this.orderStateService.lockOrder(client, dispute.order_id)
                : await this.disputeRepository.getOrderById(client, dispute.order_id);
            if (!order) {
                const error = new Error('Order not found');
                error.status = 404;
                throw error;
            }

            if (resolutionType === 'SELLER_WINS') {
                const reason = String(correctionReason ?? '').trim();
                if (!this.isBoundedCorrectionReason(reason)) {
                    const error = new Error('A correction reason between 1 and 1024 characters is required.');
                    error.status = 422;
                    throw error;
                }
                if (await this.deliveryTaskRepository.hasTaskForOrder(client, dispute.order_id)) {
                    const error = new Error('Seller-wins DELIVERED correction is unavailable after a delivery task exists.');
                    error.status = 409;
                    throw error;
                }
                await this.deliveryCorrectionAuditRepository.insertCorrection(client, {
                    actorId: adminId,
                    orderId: dispute.order_id,
                    ip,
                    userAgent,
                    writer: 'B',
                    reason,
                    disputeId,
                    requestId,
                });
            }

            const resolutionId = this.uuid();
            await this.disputeRepository.insertDisputeResolution(client, {
                id: resolutionId,
                disputeId,
                resolutionType,
                decisionSummary,
                refundAmount: refundAmount || 0,
                resolvedBy: adminId
            });

            await this.disputeRepository.updateDisputeStatusAndResolver(client, disputeId, {
                status: 'RESOLVED',
                adminId
            });

            if (resolutionType === 'BUYER_WINS' || resolutionType === 'PARTIAL_SETTLEMENT') {
                await this.disputeRepository.updateEscrowFreezeStatus(client, dispute.order_id, dispute.seller_id, {
                    status: 'RESOLVED',
                    resolvedBy: adminId
                });

                const refundType = resolutionType === 'BUYER_WINS' ? 'FULL' : 'PARTIAL';
                const auditContext = {
                    performedBy: adminId,
                    ip,
                    userAgent,
                    reason: `Dispute Resolved: ${resolutionType}`
                };

                await this.escrowService.refundEscrowPayment(
                    client,
                    order,
                    dispute.seller_id,
                    refundAmount || 0,
                    refundType,
                    auditContext
                );

                const nextOrderStatus = resolutionType === 'BUYER_WINS' ? 'REFUNDED' : 'COMPLETED';
                await this.disputeRepository.updateOrderStatus(client, dispute.order_id, nextOrderStatus);

                await this.appendOrderTrackingEvent(client, {
                    orderId: order.id,
                    status: nextOrderStatus,
                    note: `Dispute Resolved. ${refundType} refund issued.`
                });

                await this.disputeRepository.adjustSellerTrustScore(client, dispute.seller_id, -10, 0);
            } else if (resolutionType === 'SELLER_WINS') {
                await this.escrowService.unfreezeEscrowPayment(client, order, dispute.seller_id, {
                    performedBy: adminId,
                    ip,
                    userAgent,
                    reason: 'Dispute resolved in favor of seller',
                });

                await this.disputeRepository.updateOrderStatus(client, dispute.order_id, 'DELIVERED');

                await this.appendOrderTrackingEvent(client, {
                    orderId: order.id,
                    status: 'DELIVERED',
                    note: 'Dispute resolved in favor of seller. Funds unfrozen.'
                });

                await this.disputeRepository.adjustSellerTrustScore(client, dispute.seller_id, 5, 100);
            }

            if (this.createNotification) {
                if (dispute.buyer_id) {
                    void this.createNotification(
                        dispute.buyer_id,
                        'DISPUTE_RESOLVED',
                        'Dispute Resolved',
                        `Dispute for Order ${dispute.order_id} has been resolved: ${resolutionType.replaceAll('_', ' ')}.`,
                        { disputeId, orderId: dispute.order_id, resolutionType, path: '/disputes' }
                    );
                }
                if (dispute.seller_id) {
                    void this.createNotification(
                        dispute.seller_id,
                        'DISPUTE_RESOLVED',
                        'Dispute Resolved',
                        `Dispute for Order ${dispute.order_id} has been resolved: ${resolutionType.replaceAll('_', ' ')}.`,
                        { disputeId, orderId: dispute.order_id, resolutionType, path: '/seller/disputes' }
                    );
                }
            }

            return { success: true };
        });
    }

    async submitAppeal({ disputeId, userId, accessUserId, role, appealReason, writtenJustification }) {
        // SH-RDY-08: appeal submission is one atomic, row-locked transition.
        // The lock serializes concurrent submitters on the same dispute so the
        // status and one-appeal checks cannot be raced, and the appeal insert
        // commits together with the APPEALED status update.
        const accessId = accessUserId ?? userId;
        return this.disputeRepository.withTransaction(async (client) => {
            const access = await this.disputeRepository.findDisputeAccess(client, disputeId, accessId, role);
            if (!access) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }

            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }

            if (dispute.status !== 'RESOLVED' && dispute.status !== 'CLOSED') {
                const error = new Error('Dispute must be resolved or closed to appeal');
                error.status = 400;
                throw error;
            }

            const appeals = await this.disputeRepository.getAppealsByDisputeId(dispute.id, client);
            if (appeals.length > 0) {
                const error = new Error('An appeal has already been submitted for this dispute');
                error.status = 400;
                throw error;
            }

            const id = this.uuid();
            await this.disputeRepository.insertDisputeAppeal(client, {
                id,
                disputeId: dispute.id,
                submittedBy: userId,
                appealReason,
                writtenJustification
            });

            await this.disputeRepository.updateDisputeStatusAndResolver(client, dispute.id, {
                status: 'APPEALED',
                adminId: dispute.admin_id
            });

            return { success: true };
        });
    }

    async resolveAppeal({ disputeId, status, finalDecisionNote, adminId, adminRole }) {
        if (!isAdminRoleAllowed(adminRole, DISPUTE_RESOLUTION_ADMIN_ROLES)) {
            throw authorizationError();
        }
        const appeals = await this.disputeRepository.getAppealsByDisputeId(disputeId);
        if (!appeals.length) {
            const error = new Error('Appeal not found');
            error.status = 404;
            throw error;
        }

        await this.disputeRepository.updateDisputeAppealStatus(null, disputeId, {
            status,
            finalDecisionNote,
            reviewedBy: adminId
        });

        await this.disputeRepository.updateDisputeStatusAndResolver(null, disputeId, {
            status: 'CLOSED',
            adminId
        });

        return { success: true };
    }

    async updateDisputeAdminStatus({ disputeId, status, resolutionNote, reason, orderStatus, adminId, adminRole, ip, userAgent, requestId }) {
        const normalizedOrderStatus = String(orderStatus ?? '').trim().toUpperCase();
        const normalizedStatus = String(status ?? '').trim().toUpperCase();
        if (
            normalizedOrderStatus === 'REFUNDED'
            || ['RESOLVED', 'CLOSED'].includes(normalizedStatus)
        ) {
            if (!isAdminRoleAllowed(adminRole, DISPUTE_RESOLUTION_ADMIN_ROLES)) {
                throw authorizationError();
            }
        } else if (normalizedOrderStatus === 'DISPUTED' && !isAdminRoleAllowed(adminRole, DISPUTE_FREEZE_ADMIN_ROLES)) {
            throw authorizationError('Your admin role does not allow dispute escrow freezes');
        }

        return this.disputeRepository.withTransaction(async (client) => {
            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }

            const isDeliveredCorrection = normalizedOrderStatus === 'DELIVERED';
            const order = isDeliveredCorrection
                ? await this.orderStateService.lockOrder(client, dispute.order_id)
                : await this.disputeRepository.getOrderById(client, dispute.order_id);
            if (isDeliveredCorrection) {
                if (!order) {
                    const error = new Error('Order not found');
                    error.status = 404;
                    throw error;
                }
                if (!this.isBoundedCorrectionReason(reason)) {
                    const error = new Error('A correction reason between 1 and 1024 characters is required.');
                    error.status = 422;
                    throw error;
                }
                if (!String(resolutionNote ?? '').trim()) {
                    const error = new Error('A non-blank resolutionNote is required for DELIVERED dispute correction.');
                    error.status = 422;
                    throw error;
                }
                if (await this.deliveryTaskRepository.hasTaskForOrder(client, dispute.order_id)) {
                    const error = new Error('Dispute DELIVERED correction is unavailable after a delivery task exists.');
                    error.status = 409;
                    throw error;
                }
                await this.deliveryCorrectionAuditRepository.insertCorrection(client, {
                    actorId: adminId,
                    orderId: dispute.order_id,
                    ip,
                    userAgent,
                    writer: 'C',
                    reason: String(reason).trim(),
                    disputeId,
                    requestId,
                });
            }

            const resolvedBy = ['RESOLVED', 'CLOSED'].includes(status) ? adminId : null;
            await this.disputeRepository.updateDisputeAdminFields(client, disputeId, {
                status,
                resolutionNote,
                resolvedBy
            });

            const currentOrderStatus = order?.status ?? 'DISPUTED';
            const nextOrderStatus = orderStatus || currentOrderStatus;

            if (orderStatus) {
                await this.disputeRepository.updateOrderStatus(client, dispute.order_id, orderStatus);
            }

            if (nextOrderStatus === 'DISPUTED' && order) {
                await this.escrowService.freezeOrderEscrow(client, order, {
                    performedBy: adminId,
                    ip,
                    userAgent,
                    reason: resolutionNote || `Dispute ${disputeId} opened`,
                });
            }

            if (nextOrderStatus === 'REFUNDED' && order) {
                await this.escrowService.refundOrderPayments(client, order, 'FULL', {
                    performedBy: adminId,
                    ip,
                    userAgent,
                    reason: resolutionNote || `Dispute ${disputeId} resolved with refund`,
                });
            }

            await this.appendOrderTrackingEvent(client, {
                orderId: dispute.order_id,
                status: nextOrderStatus,
                note: resolutionNote || `Admin updated dispute ${disputeId} to ${status.replace(/_/g, ' ')}`,
            });

            this.io.to(`order:${dispute.order_id}`).emit('order:updated', {
                orderId: dispute.order_id,
                status: nextOrderStatus
            });

            return { success: true, status, orderStatus: nextOrderStatus };
        });
    }

    isBoundedCorrectionReason(value) {
        const normalized = String(value ?? '').trim();
        const length = Array.from(normalized).length;
        return length >= 1 && length <= 1024;
    }

    async listAdminDisputes(status, limit) {
        return this.disputeRepository.listAdminDisputes(status, limit);
    }
}

module.exports = {
    DisputeService,
    DISPUTE_RESOLUTION_ADMIN_ROLES,
    DISPUTE_FREEZE_ADMIN_ROLES,
};
