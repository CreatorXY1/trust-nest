'use strict';

const SELLER_VERIFICATION_STATUSES = new Set([
    'UNVERIFIED', 'INCOMPLETE', 'PENDING', 'SUBMITTED', 'UNDER_REVIEW',
    'VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED',
]);

function normalizeVerificationStatus(value, fallback = 'PENDING') {
    const status = String(value ?? fallback).trim().toUpperCase();
    return SELLER_VERIFICATION_STATUSES.has(status) ? status : fallback;
}

function getTrustCategory(score) {
    if (score >= 95) return 'EXCELLENT';
    if (score >= 80) return 'GOOD';
    if (score >= 60) return 'MODERATE';
    if (score >= 40) return 'RISKY';
    return 'HIGH_RISK';
}

function getTrustCategoryLabel(category) {
    return String(category ?? 'MODERATE')
        .toLowerCase()
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function getTrustBadges({ verificationStatus, trustCategory }) {
    const badges = [];
    if (verificationStatus === 'VERIFIED') badges.push('Verified Seller');
    if (trustCategory === 'EXCELLENT') badges.push('Excellent Trust');
    if (trustCategory === 'GOOD') badges.push('Good Trust');
    if (trustCategory === 'MODERATE') badges.push('Moderate Trust');
    if (trustCategory === 'RISKY') badges.push('Risky Seller');
    if (trustCategory === 'HIGH_RISK') badges.push('High Risk Seller');
    return badges;
}

function normalizeVerification(row, { includeSensitive = false } = {}) {
    if (!row) return null;
    return {
        id: row.id,
        sellerId: row.seller_id,
        status: row.status,
        submissionDate: row.submission_date,
        reviewDate: row.review_date,
        reviewedBy: row.reviewed_by,
        rejectionReason: row.rejection_reason,
        suspensionReason: row.suspension_reason,
        reinstatementReason: row.reinstatement_reason,
        additionalInfoRequest: row.additional_info_request,
        expirationDate: row.expiration_date,
        governmentIdType: row.government_id_type,
        storeName: row.store_name,
        storeDescription: row.store_description,
        contactPhone: row.contact_phone,
        contactEmail: row.contact_email,
        ...(includeSensitive ? {
            governmentIdUrl: row.government_id_url,
            selfieUrl: row.selfie_url,
            businessPermitUrl: row.business_permit_url,
            bankName: row.bank_name,
            bankAccountNumber: row.bank_account_number,
            gcashNumber: row.gcash_number,
        } : {}),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function normalizeTrustScore(row) {
    if (!row) return null;
    return {
        id: row.id,
        sellerId: row.seller_id,
        score: row.score,
        category: row.category,
        verificationScore: row.verification_score,
        accountAgeScore: row.account_age_score,
        orderCompletionScore: row.order_completion_score,
        deliverySuccessScore: row.delivery_success_score,
        customerRatingScore: row.customer_rating_score,
        disputeHistoryScore: row.dispute_history_score,
        refundFrequencyScore: row.refund_frequency_score,
        responseTimeScore: row.response_time_score,
        cancellationRateScore: row.cancellation_rate_score,
        lastCalculatedAt: row.last_calculated_at,
        calculationVersion: row.calculation_version,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function normalizeTrustBadge(row) {
    if (!row) return null;
    return {
        id: row.id,
        sellerId: row.seller_id,
        badgeType: row.badge_type,
        awardedAt: row.awarded_at,
        expiresAt: row.expires_at,
        isActive: row.is_active,
        criteriaSnapshot: row.criteria_snapshot,
    };
}

function buildVerificationTimeline(logs) {
    if (!Array.isArray(logs)) return [];
    return logs
        .map(log => ({
            id: log.id,
            verificationId: log.verification_id,
            action: log.action,
            performedBy: log.performed_by,
            note: log.note,
            previousStatus: log.previous_status,
            newStatus: log.new_status,
            createdAt: log.created_at,
        }))
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

function mapVerificationStatus(status) {
    switch (status) {
        case 'VERIFIED':
            return 'APPROVED';
        case 'REJECTED':
            return 'REJECTED';
        case 'SUSPENDED':
            return 'SUSPENDED';
        case 'PENDING':
            return 'UNDER_REVIEW';
        case 'UNDER_REVIEW':
            return 'UNDER_REVIEW';
        case 'NEEDS_RESUBMISSION':
            return 'NEEDS_RESUBMISSION';
        default:
            return 'PENDING';
    }
}

function evaluateSellerQualification(input) {
    const role = String(input?.role ?? '').toLowerCase();
    const sellerType = String(input?.seller_type ?? '').toLowerCase();

    if (role !== 'seller' || sellerType !== 'business') {
        return {
            step: 1,
            canSell: false,
            completed: false,
            missing: [],
            sellerType: null,
        };
    }

    const missingStep1 = [];
    const missingStep2 = [];
    const missingStep3 = [];
    const missingStep4 = [];

    function sanitizeText(value, max = 300) {
        if (value === undefined || value === null) return null;
        const trimmed = String(value).trim();
        if (!trimmed) return null;
        return trimmed.slice(0, max);
    }

    if (!sanitizeText(input.business_type)) missingStep1.push('businessType');
    if (!sanitizeText(input.business_address)) missingStep1.push('businessAddress');
    if (!sanitizeText(input.business_city)) missingStep1.push('businessCity');
    if (!sanitizeText(input.business_country)) missingStep1.push('businessCountry');

    const hasVerification = Boolean(
        sanitizeText(input.government_id_number) ||
        sanitizeText(input.business_registration_number) ||
        sanitizeText(input.tax_identification_number)
    );
    if (!hasVerification) {
        missingStep2.push('governmentIdOrBusinessRegistration');
    }

    if (!sanitizeText(input.store_name)) missingStep3.push('storeName');

    if (!sanitizeText(input.payout_method)) missingStep4.push('payoutMethod');
    if (!sanitizeText(input.payout_account)) missingStep4.push('payoutAccount');

    const missing = [...missingStep1, ...missingStep2, ...missingStep3, ...missingStep4];
    const canSell = missing.length === 0;

    let step = 1;
    if (missingStep1.length > 0) step = 1;
    else if (missingStep2.length > 0) step = 2;
    else if (missingStep3.length > 0) step = 3;
    else if (missingStep4.length > 0) step = 4;
    else step = 5;

    return {
        step,
        canSell,
        completed: canSell,
        missing,
        sellerType,
    };
}

module.exports = {
    SELLER_VERIFICATION_STATUSES,
    normalizeVerificationStatus,
    getTrustCategory,
    getTrustCategoryLabel,
    getTrustBadges,
    normalizeVerification,
    normalizeTrustScore,
    normalizeTrustBadge,
    buildVerificationTimeline,
    mapVerificationStatus,
    evaluateSellerQualification,
};
