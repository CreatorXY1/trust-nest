'use strict';

class DisputeService {
    constructor({
        disputeRepository,
        escrowService,
        appendOrderTrackingEvent,
        uploadFile,
        uuid,
        io
    }) {
        this.disputeRepository = disputeRepository;
        this.escrowService = escrowService;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.uploadFile = uploadFile;
        this.uuid = uuid;
        this.io = io;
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
            dispute,
            evidence,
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

            return { disputeId, status: 'OPEN' };
        });
    }

    async uploadEvidence({ disputeId, file, userId, role }) {
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, userId, role);
        if (!dispute) {
            const error = new Error('Dispute not found');
            error.status = 404;
            throw error;
        }

        const fileKey = `disputes/${dispute.id}/${this.uuid()}-${file.originalname}`;
        const fileUrl = await this.uploadFile(file.buffer, file.mimetype, fileKey);

        const id = this.uuid();
        await this.disputeRepository.insertDisputeEvidence(null, {
            id,
            disputeId: dispute.id,
            uploadedBy: userId,
            fileUrl,
            fileType: file.mimetype,
            fileSize: file.size,
            s3Key: fileKey
        });

        return { fileUrl };
    }

    async submitSellerResponse({ disputeId, sellerId, sellerResponse, note }) {
        const dispute = await this.disputeRepository.getDisputeById(disputeId);
        if (!dispute || dispute.seller_id !== sellerId) {
            const error = new Error('Dispute not found');
            error.status = 404;
            throw error;
        }

        await this.disputeRepository.updateDisputeSellerResponse(null, disputeId, {
            sellerResponse,
            note,
            status: 'UNDER_REVIEW'
        });

        return { success: true };
    }

    async sendDisputeMessage({ disputeId, userId, role, message, isInternalNote }) {
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, userId, role);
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

    async resolveDispute({ disputeId, resolutionType, decisionSummary, refundAmount, adminId, ip, userAgent }) {
        return this.disputeRepository.withTransaction(async (client) => {
            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }

            const order = await this.disputeRepository.getOrderById(client, dispute.order_id);
            if (!order) {
                const error = new Error('Order not found');
                error.status = 404;
                throw error;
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

            return { success: true };
        });
    }

    async submitAppeal({ disputeId, userId, role, appealReason, writtenJustification }) {
        const dispute = await this.disputeRepository.findDisputeAccess(null, disputeId, userId, role);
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

        const appeals = await this.disputeRepository.getAppealsByDisputeId(dispute.id);
        if (appeals.length > 0) {
            const error = new Error('An appeal has already been submitted for this dispute');
            error.status = 400;
            throw error;
        }

        const id = this.uuid();
        await this.disputeRepository.insertDisputeAppeal(null, {
            id,
            disputeId: dispute.id,
            submittedBy: userId,
            appealReason,
            writtenJustification
        });

        await this.disputeRepository.updateDisputeStatusAndResolver(null, dispute.id, {
            status: 'APPEALED',
            adminId: dispute.admin_id
        });

        return { success: true };
    }

    async resolveAppeal({ disputeId, status, finalDecisionNote, adminId }) {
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

    async updateDisputeAdminStatus({ disputeId, status, resolutionNote, orderStatus, adminId, ip, userAgent }) {
        return this.disputeRepository.withTransaction(async (client) => {
            const dispute = await this.disputeRepository.getDisputeByIdForUpdate(client, disputeId);
            if (!dispute) {
                const error = new Error('Dispute not found');
                error.status = 404;
                throw error;
            }

            const resolvedBy = ['RESOLVED', 'CLOSED'].includes(status) ? adminId : null;
            await this.disputeRepository.updateDisputeAdminFields(client, disputeId, {
                status,
                resolutionNote,
                resolvedBy
            });

            const order = await this.disputeRepository.getOrderById(client, dispute.order_id);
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

    async listAdminDisputes(status, limit) {
        return this.disputeRepository.listAdminDisputes(status, limit);
    }
}

module.exports = { DisputeService };
