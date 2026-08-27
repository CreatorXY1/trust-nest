'use strict';

const {
    normalizeVerificationStatus,
    getTrustCategory,
    normalizeVerification,
    normalizeTrustScore,
    normalizeTrustBadge,
    buildVerificationTimeline,
    mapVerificationStatus,
    evaluateSellerQualification,
} = require('../utils/verificationHelpers.cjs');

class VerificationServiceError extends Error {
    constructor(message, status = 500, payload = null) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}

class VerificationService {
    constructor({
        verificationRepository,
        uuid,
        createNotification,
        formatError,
        businessRepository = null,
        onboardingRepository = null,
        downloadSensitiveFile = null,
    }) {
        this.verificationRepository = verificationRepository;
        this.uuid = uuid;
        this.createNotification = createNotification;
        this.formatError = formatError;
        this.businessRepository = businessRepository;
        this.onboardingRepository = onboardingRepository;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this._debounceMap = new Map();
    }

    async submitVerification({ sellerId, data }) {
        return this.verificationRepository.withTransaction(async (client) => {
            if (this.onboardingRepository
                && await this.onboardingRepository.findApplicationBySellerId(sellerId, client)) {
                throw new VerificationServiceError('Use the five-step seller onboarding contract for this account.', 410);
            }
            const existingPending =
                await this.verificationRepository.findActivePendingVerification(
                    sellerId,
                    client
                );
            if (existingPending) {
                throw new VerificationServiceError(
                    'You already have a verification request pending review',
                    400
                );
            }

            const verificationId = this.uuid();
            const verification = await this.verificationRepository.insertVerification(
                {
                    id: verificationId,
                    sellerId,
                    governmentIdType: data.governmentIdType,
                    governmentIdUrl: data.governmentIdUrl,
                    selfieUrl: data.selfieUrl,
                    businessPermitUrl: data.businessPermitUrl,
                    storeName: data.storeName,
                    storeDescription: data.storeDescription,
                    contactPhone: data.contactPhone,
                    contactEmail: data.contactEmail,
                    bankName: data.bankName,
                    bankAccountNumber: data.bankAccountNumber,
                    gcashNumber: data.gcashNumber,
                },
                client
            );

            if (data.documents && Array.isArray(data.documents)) {
                for (const doc of data.documents) {
                    await this.verificationRepository.insertVerificationDocument(
                        {
                            id: this.uuid(),
                            verificationId,
                            documentType: doc.documentType,
                            fileUrl: doc.fileUrl,
                        },
                        client
                    );
                }
            }

            await this.verificationRepository.insertVerificationLog(
                {
                    id: this.uuid(),
                    verificationId,
                    action: 'SUBMITTED',
                    note: 'Seller submitted verification details',
                    previousStatus: null,
                    newStatus: 'PENDING',
                    performedBy: null,
                },
                client
            );
            await this.verificationRepository.updateUserVerificationStatus(
                sellerId,
                'PENDING',
                false,
                client
            );
            await this.businessRepository?.syncBusinessVerificationStatus(sellerId, 'PENDING', client);

            setImmediate(() => {
                this.updateTrustScoreOnEvent(sellerId, 'VERIFICATION_SUBMITTED').catch(
                    (err) => {
                        console.error(
                            '[VerificationService] Trust score update failed:',
                            this.formatError(err)
                        );
                    }
                );
            });

            return normalizeVerification(verification);
        });
    }

    async resubmitVerification({ sellerId, verificationId, data }) {
        return this.verificationRepository.withTransaction(async (client) => {
            if (this.onboardingRepository
                && await this.onboardingRepository.findApplicationBySellerId(sellerId, client)) {
                throw new VerificationServiceError('Use the five-step seller onboarding contract for this account.', 410);
            }
            const existingVerification =
                await this.verificationRepository.findVerificationById(
                    verificationId,
                    client
                );
            if (!existingVerification) {
                throw new VerificationServiceError(
                    'Verification not found',
                    404
                );
            }
            if (existingVerification.seller_id !== sellerId) {
                throw new VerificationServiceError(
                    'You do not have permission to modify this verification',
                    403
                );
            }

            await this.verificationRepository.deleteVerificationDocuments(
                verificationId,
                client
            );

            if (data.documents && Array.isArray(data.documents)) {
                for (const doc of data.documents) {
                    await this.verificationRepository.insertVerificationDocument(
                        {
                            id: this.uuid(),
                            verificationId,
                            documentType: doc.documentType,
                            fileUrl: doc.fileUrl,
                        },
                        client
                    );
                }
            }

            await this.verificationRepository.insertVerificationLog(
                {
                    id: this.uuid(),
                    verificationId,
                    action: 'RESUBMITTED',
                    note: 'Seller resubmitted verification details',
                    previousStatus: existingVerification.status,
                    newStatus: 'PENDING',
                    performedBy: null,
                },
                client
            );

            const updatedVerification =
                await this.verificationRepository.updateVerificationStatus(
                    verificationId,
                    'PENDING',
                    null,
                    null,
                    null,
                    null,
                    client
                );

            await this.verificationRepository.updateUserVerificationStatus(
                sellerId,
                'PENDING',
                false,
                client
            );
            await this.businessRepository?.syncBusinessVerificationStatus(sellerId, 'PENDING', client);

            setImmediate(() => {
                this.updateTrustScoreOnEvent(sellerId, 'VERIFICATION_RESUBMITTED').catch(
                    (err) => {
                        console.error(
                            '[VerificationService] Trust score update failed:',
                            this.formatError(err)
                        );
                    }
                );
            });

            return normalizeVerification(updatedVerification);
        });
    }

    async getVerificationStatus(sellerId) {
        const verification =
            await this.verificationRepository.findLatestVerificationForSeller(
                sellerId
            );
        if (!verification) {
            return {
                status: 'UNVERIFIED',
                verification: null,
            };
        }
        return {
            status: verification.status,
            verification: normalizeVerification(verification),
        };
    }

    async getVerificationById({ verificationId, sellerId, isAdmin = false }) {
        const verification =
            await this.verificationRepository.findVerificationById(
                verificationId
            );
        if (!verification) {
            throw new VerificationServiceError('Verification not found', 404);
        }
        if (!isAdmin && verification.seller_id !== sellerId) {
            throw new VerificationServiceError(
                'You do not have permission to view this verification',
                403
            );
        }
        return normalizeVerification(verification);
    }

    async listAdminVerifications(status = null) {
        const verifications =
            await this.verificationRepository.listVerifications(status);
        return verifications.map((v) => normalizeVerification(v));
    }

    async getAdminVerificationById(verificationId) {
        const detail =
            await this.verificationRepository.getAdminVerificationDetail(
                verificationId
            );
        if (!detail.verification) {
            throw new VerificationServiceError('Verification not found', 404);
        }
        const documents = detail.documents.map((document) => ({
            id: document.id,
            verificationId: document.verification_id,
            documentType: document.document_type,
            fileName: document.file_name ?? null,
            fileSize: document.file_size ?? null,
            mimeType: document.mime_type ?? null,
            status: document.status,
            rejectionNote: document.rejection_note ?? null,
            hasPrivateContent: Boolean(document.storage_key || document.s3_key),
            createdAt: document.created_at,
        }));
        return {
            verification: normalizeVerification(detail.verification),
            documents,
            logs: buildVerificationTimeline(detail.logs),
        };
    }

    async getAdminVerificationDocument({ verificationId, documentId }) {
        if (!this.downloadSensitiveFile) throw new VerificationServiceError('Secure document storage is unavailable.', 503);
        const document = await this.verificationRepository.findVerificationDocumentForAdmin(verificationId, documentId);
        if (!document) throw new VerificationServiceError('Verification document not found.', 404);
        if (!document.storage_key && !document.s3_key) throw new VerificationServiceError('Verification document content is unavailable.', 404);
        try {
            return await this.downloadSensitiveFile(document.storage_key ?? document.s3_key);
        } catch (error) {
            throw new VerificationServiceError('Secure document storage is unavailable.', error.status ?? 503);
        }
    }

    async reviewVerification({
        verificationId,
        adminId,
        status,
        rejectionReason = null,
    }) {
        return this.verificationRepository.withTransaction(async (client) => {
            const existingVerification =
                await this.verificationRepository.findVerificationById(
                    verificationId,
                    client
                );
            if (!existingVerification) {
                throw new VerificationServiceError(
                    'Verification not found',
                    404
                );
            }

            const sellerId = existingVerification.seller_id;
            const onboardingApplication = this.onboardingRepository
                ? await this.onboardingRepository.findApplicationBySellerId(sellerId, client)
                : null;
            const hasFiveStepApplication = Boolean(onboardingApplication);
            if (hasFiveStepApplication && status === 'VERIFIED'
                && !['COMPLIANCE_SUBMITTED', 'UNDER_REVIEW', 'COMPLIANCE_APPROVED', 'PAYOUT_SUBMITTED', 'PAYOUT_VERIFIED'].includes(onboardingApplication.overall_status)) {
                throw new VerificationServiceError(
                    'The seller must submit the complete five-step compliance package before verification approval.',
                    409
                );
            }
            const sellerCanSell = !hasFiveStepApplication && status === 'VERIFIED';
            const userStatus = ['VERIFIED', 'REJECTED', 'SUSPENDED', 'PENDING'].includes(status)
                ? status
                : (status === 'REJECTED' ? 'REJECTED' : 'PENDING');

            const updatedVerification =
                await this.verificationRepository.updateVerificationStatus(
                    verificationId,
                    status,
                    adminId,
                    rejectionReason,
                    null,
                    null,
                    client
                );

            await this.verificationRepository.insertVerificationLog(
                {
                    id: this.uuid(),
                    verificationId,
                    action: mapVerificationStatus(status),
                    note: rejectionReason || 'Verification reviewed',
                    previousStatus: existingVerification.status,
                    newStatus: status,
                    performedBy: adminId,
                },
                client
            );

            await this.verificationRepository.updateVerificationDocumentsStatus(
                verificationId,
                status,
                rejectionReason,
                client
            );

            await this.verificationRepository.updateUserVerificationStatus(
                sellerId,
                userStatus,
                sellerCanSell,
                client
            );
            await this.onboardingRepository?.syncComplianceReview(sellerId, status, rejectionReason, client);
            await this.businessRepository?.syncBusinessVerificationStatus(sellerId, userStatus, client);
            const activation = await this.onboardingRepository?.syncSellerActivation(sellerId, client);
            if (activation && activation.previous_seller_activated !== activation.seller_activated) {
                await this.onboardingRepository.writeAudit({
                    actorId: adminId,
                    action: 'SELLER_ACTIVATION_CHANGED',
                    businessId: null,
                    sellerId,
                    status: activation.seller_activated ? 'SELLER_ACTIVATED' : 'LOCKED',
                    metadata: { verificationId },
                }, client);
            }

            await this.createNotification(
                sellerId,
                status === 'VERIFIED'
                    ? 'VERIFICATION_APPROVED'
                    : status === 'REJECTED'
                    ? 'VERIFICATION_REJECTED'
                    : 'GENERAL',
                'Verification Update',
                status === 'VERIFIED'
                    ? 'Your verification has been approved!'
                    : status === 'REJECTED'
                    ? `Your verification has been rejected: ${rejectionReason}`
                    : 'Your verification has been reviewed',
                null
            );

            await this.calculateTrustScore(sellerId);

            return normalizeVerification(updatedVerification);
        });
    }

    async suspendVerification({
        verificationId,
        adminId,
        suspensionReason = null,
    }) {
        return this.verificationRepository.withTransaction(async (client) => {
            const existingVerification =
                await this.verificationRepository.findVerificationById(
                    verificationId,
                    client
                );
            if (!existingVerification) {
                throw new VerificationServiceError(
                    'Verification not found',
                    404
                );
            }

            const sellerId = existingVerification.seller_id;

            const updatedVerification =
                await this.verificationRepository.updateVerificationStatus(
                    verificationId,
                    'SUSPENDED',
                    adminId,
                    null,
                    suspensionReason,
                    null,
                    client
                );

            await this.verificationRepository.insertVerificationLog(
                {
                    id: this.uuid(),
                    verificationId,
                    action: 'SUSPENDED',
                    note: suspensionReason || 'Verification suspended',
                    previousStatus: existingVerification.status,
                    newStatus: 'SUSPENDED',
                    performedBy: adminId,
                },
                client
            );

            await this.verificationRepository.updateUserVerificationStatus(
                sellerId,
                'SUSPENDED',
                false,
                client
            );
            const suspensionApplication = await this.onboardingRepository?.findApplicationBySellerId(sellerId, client);
            if (suspensionApplication) {
                await this.onboardingRepository.syncComplianceReview(sellerId, 'SUSPENDED', suspensionReason, client);
                const activation = await this.onboardingRepository.syncSellerActivation(sellerId, client);
                if (activation && activation.previous_seller_activated !== activation.seller_activated) {
                    await this.onboardingRepository.writeAudit({
                        actorId: adminId,
                        action: 'SELLER_ACTIVATION_CHANGED',
                        businessId: null,
                        sellerId,
                        status: 'LOCKED',
                        metadata: { verificationId, reason: suspensionReason || 'Verification suspended' },
                    }, client);
                }
            }
            await this.businessRepository?.syncBusinessVerificationStatus(sellerId, 'SUSPENDED', client);

            await this.createNotification(
                sellerId,
                'RISK_WARNING',
                'Verification Suspended',
                `Your verification has been suspended: ${
                    suspensionReason || 'Administrative action'
                }`,
                null
            );

            try {
                await this.calculateTrustScore(sellerId);
            } catch (err) {
                console.error(
                    '[VerificationService] Trust score update failed during suspension:',
                    this.formatError(err)
                );
            }

            return normalizeVerification(updatedVerification);
        });
    }

    async reinstateVerification({
        verificationId,
        adminId,
        reinstatementReason = null,
        targetStatus = 'VERIFIED',
    }) {
        return this.verificationRepository.withTransaction(async (client) => {
            const existingVerification =
                await this.verificationRepository.findVerificationById(
                    verificationId,
                    client
                );
            if (!existingVerification) {
                throw new VerificationServiceError(
                    'Verification not found',
                    404
                );
            }

            const sellerId = existingVerification.seller_id;
            const hasFiveStepApplication = Boolean(this.onboardingRepository
                && await this.onboardingRepository.findApplicationBySellerId(sellerId, client));
            const sellerCanSell = !hasFiveStepApplication && targetStatus === 'VERIFIED';

            const updatedVerification =
                await this.verificationRepository.updateVerificationStatus(
                    verificationId,
                    targetStatus,
                    adminId,
                    null,
                    null,
                    reinstatementReason,
                    client
                );

            await this.verificationRepository.insertVerificationLog(
                {
                    id: this.uuid(),
                    verificationId,
                    action: 'REINSTATED',
                    note: reinstatementReason || 'Verification reinstated',
                    previousStatus: existingVerification.status,
                    newStatus: targetStatus,
                    performedBy: adminId,
                },
                client
            );

            await this.verificationRepository.updateUserVerificationStatus(
                sellerId,
                targetStatus,
                sellerCanSell,
                client
            );
            if (hasFiveStepApplication) {
                await this.onboardingRepository.syncComplianceReview(sellerId, targetStatus, reinstatementReason, client);
                const activation = await this.onboardingRepository.syncSellerActivation(sellerId, client);
                if (activation && activation.previous_seller_activated !== activation.seller_activated) {
                    await this.onboardingRepository.writeAudit({
                        actorId: adminId,
                        action: 'SELLER_ACTIVATION_CHANGED',
                        businessId: null,
                        sellerId,
                        status: activation.seller_activated ? 'SELLER_ACTIVATED' : 'LOCKED',
                        metadata: { verificationId, reason: reinstatementReason || 'Verification reinstated' },
                    }, client);
                }
            }
            await this.businessRepository?.syncBusinessVerificationStatus(sellerId, targetStatus, client);

            await this.createNotification(
                sellerId,
                'GENERAL',
                'Verification Reinstated',
                `Your verification has been reinstated: ${
                    reinstatementReason || 'Administrative action'
                }`,
                null
            );

            await this.calculateTrustScore(sellerId);

            return normalizeVerification(updatedVerification);
        });
    }

    async calculateTrustScore(sellerId) {
        try {
            const user =
                await this.verificationRepository.getSellerForTrustCalc(
                    sellerId
                );
            if (!user || user.role !== 'seller') {
                return null;
            }

            const orders =
                await this.verificationRepository.getSellerOrderMetrics(
                    sellerId
                );
            const uniqueOrderIds = new Set(orders.map((o) => o.id));
            const totalOrders = uniqueOrderIds.size;

            const disputeMetrics =
                await this.verificationRepository.getSellerDisputeMetrics(
                    sellerId
                );
            const resolvedDisputes = disputeMetrics?.resolved_count ?? 0;
            const unresolvedDisputes = disputeMetrics?.unresolved_count ?? 0;

            let completed = 0;
            let cancelled = 0;
            let onTimeDeliveries = 0;
            orders.forEach((o) => {
                if (
                    ['COMPLETED', 'HANDOVER_VERIFIED', 'DELIVERED'].includes(
                        o.status
                    )
                ) {
                    completed++;
                    if (
                        !o.estimated_delivery_date ||
                        new Date(o.updated_at) <=
                            new Date(o.estimated_delivery_date)
                    ) {
                        onTimeDeliveries++;
                    }
                } else if (o.status === 'CANCELLED') {
                    cancelled++;
                }
            });

            const vStatus = normalizeVerificationStatus(
                user.verification_status
            );
            let verificationScore = 0;
            if (vStatus === 'VERIFIED') verificationScore = 100;
            else if (vStatus === 'PENDING') verificationScore = 55;
            else if (vStatus === 'REJECTED') verificationScore = 0;
            else if (vStatus === 'SUSPENDED') verificationScore = 0;

            const ageInMs = Date.now() - new Date(user.created_at).getTime();
            const ageInDays = ageInMs / (1000 * 60 * 60 * 24);
            let accountAgeScore = 20;
            if (ageInDays >= 365) accountAgeScore = 100;
            else if (ageInDays >= 180) accountAgeScore = 85;
            else if (ageInDays >= 90) accountAgeScore = 70;
            else if (ageInDays >= 30) accountAgeScore = 50;

            let deliverySuccessScore = 70;
            if (totalOrders > 0) {
                const completionRate = completed / totalOrders;
                const onTimeRate =
                    completed > 0 ? onTimeDeliveries / completed : 0;
                deliverySuccessScore = Math.round(
                    completionRate * 70 + onTimeRate * 30
                );
            }

            const ratingAvg = parseFloat(user.avg_rating ?? 0);
            let customerRatingScore = 70;
            if (ratingAvg > 0) {
                customerRatingScore = Math.round(ratingAvg * 20);
            }

            let disputeHistoryScore = 100;
            if (totalOrders > 0) {
                const penalty =
                    (unresolvedDisputes * 25 + resolvedDisputes * 10) /
                    totalOrders;
                disputeHistoryScore = Math.max(
                    0,
                    Math.round(100 - penalty)
                );
            }

            const refundFrequencyScore = 100;
            const responseTimeScore = 80;
            const cancellationRateScore =
                totalOrders > 0
                    ? Math.max(
                          0,
                          Math.round(100 - (cancelled / totalOrders) * 150)
                      )
                    : 100;

            let totalScore = Math.round(
                deliverySuccessScore * 0.25 +
                    customerRatingScore * 0.25 +
                    disputeHistoryScore * 0.2 +
                    accountAgeScore * 0.1 +
                    verificationScore * 0.2
            );
            if (vStatus === 'SUSPENDED') totalScore -= 25;

            totalScore = Math.max(0, Math.min(100, totalScore));
            const category = getTrustCategory(totalScore);

            const previous =
                await this.verificationRepository.getPreviousTrustScore(
                    sellerId
                );
            const previousScore = previous?.score ?? null;
            const previousCategory = previous?.category ?? null;

            await this.verificationRepository.upsertTrustScore({
                sellerId,
                score: totalScore,
                category,
                verificationScore,
                accountAgeScore,
                orderCompletionScore: deliverySuccessScore,
                deliverySuccessScore,
                customerRatingScore,
                disputeHistoryScore,
                refundFrequencyScore,
                responseTimeScore,
                cancellationRateScore,
            });

            if (previousScore !== totalScore) {
                await this.verificationRepository.insertTrustScoreHistory({
                    id: this.uuid(),
                    sellerId,
                    previousScore,
                    newScore: totalScore,
                    previousCategory,
                    newCategory: category,
                    changeReason: 'Periodic calculation/event',
                    triggeredBy: 'SYSTEM',
                });

                await this.verificationRepository.updateUserTrustDenorm(
                    sellerId,
                    totalScore,
                    category
                );

                await this.createNotification(
                    sellerId,
                    'TRUST_SCORE_CHANGED',
                    'Trust Score Updated',
                    `Your Trust Score has been updated to ${totalScore} (${category})`,
                    { previousScore, newScore: totalScore, previousCategory, newCategory: category }
                );
            }

            await this.evaluateBadges(sellerId);
            await this.checkRiskFlags(sellerId);

            return {
                sellerId,
                score: totalScore,
                category,
                breakdown: {
                    verificationScore,
                    accountAgeScore,
                    orderCompletionScore: deliverySuccessScore,
                    deliverySuccessScore,
                    customerRatingScore,
                    disputeHistoryScore,
                    refundFrequencyScore,
                    responseTimeScore,
                    cancellationRateScore,
                },
            };
        } catch (err) {
            console.error(
                `[VerificationService] Failed to calculate trust score for seller ${sellerId}:`,
                this.formatError(err)
            );
            return null;
        }
    }

    async evaluateBadges(sellerId) {
        try {
            const badgeData =
                await this.verificationRepository.getSellerBadgeData(sellerId);
            if (!badgeData.user) return;

            const { user, trustScore, totalOrders } = badgeData;
            const ageInMs = Date.now() - new Date(user.created_at).getTime();
            const accountAgeDays = ageInMs / (1000 * 60 * 60 * 24);

            const criteria = {
                VERIFIED_SELLER: user.verification_status === 'VERIFIED',
                TOP_SELLER:
                    trustScore >= 95 &&
                    totalOrders >= 50 &&
                    parseFloat(user.avg_rating ?? 0) >= 4.5,
                TRUSTED_SELLER:
                    trustScore >= 80 &&
                    totalOrders >= 20 &&
                    accountAgeDays >= 90,
                FAST_RESPONDER:
                    user.response_time_avg !== null &&
                    user.response_time_avg <= 60 &&
                    totalOrders >= 10,
                HIGH_VOLUME: totalOrders >= 100,
                RISING_STAR:
                    trustScore >= 80 &&
                    accountAgeDays <= 90 &&
                    totalOrders >= 10,
            };

            const existingBadges =
                await this.verificationRepository.getActiveBadges(sellerId);
            const existingBadgeTypes = new Set(
                existingBadges.map((b) => b.badge_type)
            );

            for (const [badgeType, isEligible] of Object.entries(criteria)) {
                if (isEligible && !existingBadgeTypes.has(badgeType)) {
                    await this.verificationRepository.upsertBadge({
                        sellerId,
                        badgeType,
                        criteriaSnapshot: JSON.stringify(criteria),
                    });
                    await this.createNotification(
                        sellerId,
                        'BADGE_EARNED',
                        'New Badge Awarded!',
                        `Congratulations! You have earned the ${badgeType.replace(
                            '_',
                            ' '
                        )} badge`,
                        { badgeType }
                    );
                } else if (!isEligible && existingBadgeTypes.has(badgeType)) {
                    await this.verificationRepository.revokeBadge(
                        sellerId,
                        badgeType
                    );
                    await this.createNotification(
                        sellerId,
                        'BADGE_LOST',
                        'Badge Revoked',
                        `Your ${badgeType.replace(
                            '_',
                            ' '
                        )} badge has been revoked as you no longer meet the criteria`,
                        { badgeType }
                    );
                }
            }
        } catch (err) {
            console.error(
                `[VerificationService] Failed to evaluate badges for seller ${sellerId}:`,
                this.formatError(err)
            );
        }
    }

    async checkRiskFlags(sellerId) {
        try {
            const orders =
                await this.verificationRepository.getSellerOrderMetrics(
                    sellerId
                );
            const uniqueOrderIds = new Set(orders.map((o) => o.id));
            const totalOrders = uniqueOrderIds.size;

            if (totalOrders < 5) return;

            let refunded = 0;
            orders.forEach((o) => {
                if (o.status === 'REFUNDED') refunded++;
            });

            const disputeCount =
                await this.verificationRepository.getSellerDisputeCount(
                    sellerId
                );

            const refundRate = refunded / totalOrders;
            if (refundRate > 0.2) {
                await this.raiseRiskFlag(
                    sellerId,
                    'HIGH_REFUND_RATE',
                    'HIGH',
                    `Refund rate is ${Math.round(
                        refundRate * 100
                    )}% which is above the 20% limit`
                );
            }

            const disputeRate = disputeCount / totalOrders;
            if (disputeRate > 0.15) {
                await this.raiseRiskFlag(
                    sellerId,
                    'FREQUENT_DISPUTES',
                    'HIGH',
                    `Dispute rate is ${Math.round(
                        disputeRate * 100
                    )}% which is above the 15% limit`
                );
            }
        } catch (err) {
            console.error(
                `[VerificationService] Failed to check risk flags for seller ${sellerId}:`,
                this.formatError(err)
            );
        }
    }

    async raiseRiskFlag(sellerId, flagType, severity, description) {
        try {
            const existing =
                await this.verificationRepository.findOpenRiskFlag(
                    sellerId,
                    flagType
                );
            if (existing) {
                return;
            }

            await this.verificationRepository.insertRiskFlag({
                sellerId,
                flagType,
                severity,
                description,
            });

            await this.createNotification(
                sellerId,
                'RISK_WARNING',
                'Risk Alert Issued',
                `An administrative flag has been raised on your account: ${description}`,
                { flagType, severity }
            );
        } catch (err) {
            console.error(
                `[VerificationService] Failed to raise risk flag:`,
                this.formatError(err)
            );
        }
    }

    async updateTrustScoreOnEvent(sellerId, eventName) {
        const now = Date.now();
        const lastRan = this._debounceMap.get(sellerId) || 0;
        if (now - lastRan < 5000) {
            return;
        }
        this._debounceMap.set(sellerId, now);
        await this.calculateTrustScore(sellerId);
    }

    async getOwnTrustScore(sellerId) {
        const data =
            await this.verificationRepository.getTrustScoreWithBadgesAndHistory(
                sellerId
            );
        return {
            trustScore: data.trustScore
                ? normalizeTrustScore(data.trustScore)
                : null,
            badges: data.badges.map((b) => normalizeTrustBadge(b)),
            history: data.history,
        };
    }

    async getPublicTrustScore(sellerId) {
        const data =
            await this.verificationRepository.getTrustScoreWithBadgesAndHistory(
                sellerId
            );
        return {
            trustScore: data.trustScore
                ? {
                      score: data.trustScore.score,
                      category: data.trustScore.category,
                  }
                : null,
            badges: data.badges.map((b) => ({
                badgeType: b.badge_type,
                awardedAt: b.awarded_at,
            })),
        };
    }
}

module.exports = { VerificationService, VerificationServiceError };
