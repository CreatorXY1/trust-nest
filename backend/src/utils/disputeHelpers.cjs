'use strict';

/**
 * Normalizes a raw dispute database row into a camelCase shape.
 */
function normalizeDispute(row) {
    if (!row) return null;
    return {
        id: row.id,
        orderId: row.order_id,
        buyerId: row.buyer_id,
        sellerId: row.seller_id,
        status: row.status,
        category: row.category,
        description: row.description,
        requestedResolution: row.requested_resolution,
        sellerResponse: row.seller_response,
        sellerResponseNote: row.seller_response_note,
        sellerResponseDeadline: row.seller_response_deadline,
        adminId: row.admin_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        // Optional joined fields
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        sellerName: row.seller_name,
        sellerNames: row.seller_names,
        total: row.total ? parseFloat(row.total) : undefined
    };
}

/**
 * Normalizes a raw dispute evidence row.
 */
function normalizeEvidence(row) {
    if (!row) return null;
    return {
        id: row.id,
        disputeId: row.dispute_id,
        uploadedBy: row.uploaded_by,
        fileUrl: row.file_url,
        fileType: row.file_type,
        fileSize: row.file_size,
        s3Key: row.s3_key,
        createdAt: row.created_at
    };
}

/**
 * Normalizes a raw dispute appeal row.
 */
function normalizeAppeal(row) {
    if (!row) return null;
    return {
        id: row.id,
        disputeId: row.dispute_id,
        submittedBy: row.submitted_by,
        appealReason: row.appeal_reason,
        writtenJustification: row.written_justification,
        status: row.status,
        finalDecisionNote: row.final_decision_note,
        reviewedBy: row.reviewed_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

/**
 * Normalizes a raw dispute resolution row.
 */
function normalizeResolution(row) {
    if (!row) return null;
    return {
        id: row.id,
        disputeId: row.dispute_id,
        resolutionType: row.resolution_type,
        decisionSummary: row.decision_summary,
        evidenceConsidered: row.evidence_considered,
        adminNotes: row.admin_notes,
        refundAmount: row.refund_amount ? parseFloat(row.refund_amount) : 0,
        resolvedBy: row.resolved_by,
        createdAt: row.created_at
    };
}

/**
 * Calculates the age of a dispute in hours since creation.
 */
function calculateDisputeAge(createdAt) {
    if (!createdAt) return 0;
    const created = new Date(createdAt);
    const now = new Date();
    const diffMs = now.getTime() - created.getTime();
    return Math.max(0, parseFloat((diffMs / (1000 * 60 * 60)).toFixed(1)));
}

/**
 * Maps DB status to user-friendly label.
 */
function mapDisputeStatus(status) {
    if (!status) return 'Unknown';
    return status.replace(/_/g, ' ');
}

module.exports = {
    normalizeDispute,
    normalizeEvidence,
    normalizeAppeal,
    normalizeResolution,
    calculateDisputeAge,
    mapDisputeStatus
};
