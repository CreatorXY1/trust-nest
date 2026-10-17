'use strict';

// ── Overview ──────────────────────────────────────────────

function normalizeOverviewMetrics(row) {
    return {
        buyers: parseInt(row.buyers ?? 0, 10),
        businessSellers: parseInt(row.business_sellers ?? 0, 10),
        admins: parseInt(row.admins ?? 0, 10),
        totalOrders: parseInt(row.total_orders ?? 0, 10),
        activeOrders: parseInt(row.active_orders ?? 0, 10),
        openDisputes: parseInt(row.open_disputes ?? 0, 10),
        pendingAccountDeletions: parseInt(row.pending_account_deletions ?? 0, 10),
    };
}

function normalizeRecentOrder(row) {
    return {
        id: row.id,
        status: row.status,
        total: parseFloat(row.total ?? 0),
        buyerName: row.buyer_name,
        itemCount: parseInt(row.item_count ?? 0, 10),
        sellerCount: parseInt(row.seller_count ?? 0, 10),
        createdAt: row.created_at,
    };
}

function normalizeRecentDispute(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        status: row.status,
        buyerName: row.buyer_name,
        createdAt: row.created_at,
    };
}

// ── Finance ───────────────────────────────────────────────

function normalizeFinanceMetrics(row) {
    return {
        escrowHeldOrders: parseInt(row.escrow_held_orders ?? 0, 10),
        completedOrders: parseInt(row.completed_orders ?? 0, 10),
        refundedOrders: parseInt(row.refunded_orders ?? 0, 10),
        disputedFunds: parseFloat(row.disputed_funds ?? 0),
        paymentExceptions: parseInt(row.payment_exceptions ?? 0, 10),
        payoutReadySellers: parseInt(row.payout_ready_sellers ?? 0, 10),
        financeVolume: parseFloat(row.finance_volume ?? 0),
    };
}

function normalizeEscrowOrder(row) {
    return {
        id: row.id,
        status: row.status,
        subtotal: parseFloat(row.subtotal ?? 0),
        shipping: parseFloat(row.shipping ?? 0),
        escrowFee: parseFloat(row.escrow_fee ?? 0),
        total: parseFloat(row.total ?? 0),
        paymentMethod: row.payment_method,
        paymentIntentId: row.payment_intent_id,
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        sellerNames: row.seller_names,
        itemCount: parseInt(row.item_count ?? 0, 10),
        sellerCount: parseInt(row.seller_count ?? 0, 10),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function normalizePayoutSeller(row) {
    const hasPayoutAccount = Boolean(row.has_payout_account);
    const hasPayoutMethod = Boolean(row.payout_method);
    const hasTaxId = Boolean(row.has_tax_id);
    return {
        sellerId: row.seller_id,
        sellerName: row.seller_name,
        sellerEmail: row.seller_email,
        completedOrders: parseInt(row.completed_orders ?? 0, 10),
        sellerNetAmount: parseFloat(row.seller_net_amount ?? 0),
        payoutMethod: row.payout_method,
        hasPayoutAccount,
        hasTaxId,
        readiness: hasPayoutAccount && hasPayoutMethod && hasTaxId ? 'Ready for payout' : 'Missing payout/tax info',
    };
}

function classifyFinanceRiskType(row) {
    if (row.status === 'DISPUTED') return 'Disputed funds';
    if (row.status === 'REFUNDED') return 'Refund review';
    if (row.status === 'CANCELLED') return 'Cancelled order';
    if (row.payment_method !== 'COD' && !row.payment_intent_id) return 'Missing payment intent';
    if (parseFloat(row.total ?? 0) >= 50000) return 'High value order';
    return 'Finance review';
}

function normalizeRiskSignal(row) {
    return {
        type: classifyFinanceRiskType(row),
        orderId: row.id,
        status: row.status,
        amount: parseFloat(row.total ?? 0),
        paymentMethod: row.payment_method,
        paymentIntentId: row.payment_intent_id,
        buyerName: row.buyer_name,
        updatedAt: row.updated_at,
    };
}

function normalizeFinanceReporting(row) {
    return {
        subtotal: parseFloat(row.subtotal ?? 0),
        escrowFees: parseFloat(row.escrow_fees ?? 0),
        shipping: parseFloat(row.shipping ?? 0),
        totalVolume: parseFloat(row.total_volume ?? 0),
        pendingRelease: parseFloat(row.pending_release ?? 0),
        refundedVolume: parseFloat(row.refunded_volume ?? 0),
        disputedVolume: parseFloat(row.disputed_volume ?? 0),
    };
}

// ── Buyer Support ─────────────────────────────────────────

function normalizeBuyerSupportMetrics(row) {
    return {
        openInquiries: parseInt(row.open_inquiries ?? 0, 10),
        returnRefundCases: parseInt(row.return_refund_cases ?? 0, 10),
        activeBuyerOrders: parseInt(row.active_buyer_orders ?? 0, 10),
        openComplaints: parseInt(row.open_complaints ?? 0, 10),
        openBuyerFeedback: parseInt(row.open_buyer_feedback ?? 0, 10),
        resolved30Days: parseInt(row.resolved_30_days ?? 0, 10),
        activeBuyers: parseInt(row.active_buyers ?? 0, 10),
    };
}

function normalizeInquiry(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        status: row.status,
        description: row.description,
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        sellerNames: row.seller_names,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function normalizeReturn(row) {
    return {
        id: row.id,
        status: row.status,
        total: parseFloat(row.total ?? 0),
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        sellerNames: row.seller_names,
        itemCount: parseInt(row.item_count ?? 0, 10),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function normalizeFeedbackEntry(row) {
    return {
        id: row.id,
        title: row.title,
        category: row.category,
        message: row.message,
        status: row.status,
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function classifyFeedbackCase(row) {
    const signal = `${row.category || ''} ${row.title || ''} ${row.message || ''}`.toLowerCase();
    if (signal.includes('complaint') || signal.includes('wrong') || signal.includes('late') || signal.includes('refund')) {
        return 'Complaint';
    }
    if (signal.includes('question') || signal.includes('inquiry') || signal.includes('support')) {
        return 'Inquiry';
    }
    return 'Feedback';
}

function buildSupportCases(inquiries, returns, feedback) {
    return [
        ...inquiries.map((row) => ({
            caseKey: `dispute:${row.id}`,
            caseType: 'Complaint',
            id: row.id,
            disputeId: row.id,
            orderId: row.orderId,
            buyerName: row.buyerName,
            buyerEmail: row.buyerEmail,
            sellerNames: row.sellerNames,
            issueType: 'Buyer dispute',
            status: row.status,
            description: row.description,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            escalationTarget: row.sellerNames ? 'Seller Management' : 'Legal & Compliance',
        })),
        ...returns.map((row) => ({
            caseKey: `order:${row.id}`,
            caseType: 'Return/Refund',
            id: row.id,
            orderId: row.id,
            buyerName: row.buyerName,
            buyerEmail: row.buyerEmail,
            sellerNames: row.sellerNames,
            issueType: row.status === 'DELIVERED' ? 'Return window watch' : 'Return/refund review',
            status: row.status,
            orderStatus: row.status,
            description: `${row.itemCount} item(s), PHP ${row.total.toFixed(2)}`,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            escalationTarget: row.status === 'REFUNDED' ? 'Payments & Finance' : 'Seller Management',
        })),
        ...feedback.map((row) => ({
            caseKey: `feedback:${row.id}`,
            caseType: classifyFeedbackCase(row),
            id: row.id,
            feedbackId: row.id,
            buyerName: row.buyerName,
            buyerEmail: row.buyerEmail,
            issueType: row.category || 'Feedback',
            status: row.status,
            description: row.title || row.message,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            escalationTarget: 'Product & Category',
        })),
    ];
}

// ── Product Category ──────────────────────────────────────

function normalizeProductMetrics(row) {
    return {
        activeProducts: parseInt(row.active_products ?? 0, 10),
        incompleteProducts: parseInt(row.incomplete_products ?? 0, 10),
        lowStockProducts: parseInt(row.low_stock_products ?? 0, 10),
        hiddenOrArchivedProducts: parseInt(row.hidden_or_archived_products ?? 0, 10),
        recentlyCreatedProducts: parseInt(row.recently_created_products ?? 0, 10),
        totalProducts: parseInt(row.total_products ?? 0, 10),
    };
}

function normalizeCategoryCount(row) {
    return {
        category: row.category,
        count: parseInt(row.count ?? 0, 10),
    };
}

function normalizeRecentProduct(row) {
    return {
        id: row.id,
        name: row.name,
        category: row.category,
        stock: parseInt(row.stock ?? 0, 10),
        isActive: Boolean(row.is_active),
        sellerName: row.seller_name,
        createdAt: row.created_at,
    };
}

function normalizeFilteredProduct(row) {
    const isActive = Boolean(row.is_active) && !row.archived_at;
    const isArchived = Boolean(row.archived_at);
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        sellerName: row.seller_name,
        sellerEmail: row.seller_email,
        price: parseFloat(row.seller_price ?? row.price ?? 0),
        currency: row.seller_currency ?? 'PHP',
        stock: parseInt(row.stock ?? 0, 10),
        category: row.category,
        condition: row.condition ?? 'NEW',
        conditionNote: row.condition_note ?? null,
        imageCount: Array.isArray(row.images) ? row.images.length : 0,
        imageUrl: Array.isArray(row.images) ? row.images[0] ?? null : null,
        stockQuantity: parseInt(row.stock ?? 0, 10),
        status: isArchived ? 'archived' : isActive ? 'active' : 'inactive',
        isActive,
        isArchived,
        updatedAt: row.updated_at ?? row.created_at,
        createdAt: row.created_at,
    };
}

// ── Admin User Views ──────────────────────────────────────

function normalizeAdminUser(row, evaluateSellerQualification) {
    const qualification = evaluateSellerQualification({
        ...row,
        government_id_number: row.has_government_id ? 'present' : null,
        business_registration_number: row.has_business_registration ? 'present' : null,
        payout_account: row.has_payout_account ? 'present' : null,
    });
    let storeHubRelationships = row.store_hub_relationships ?? [];
    if (typeof storeHubRelationships === 'string') {
        try { storeHubRelationships = JSON.parse(storeHubRelationships); }
        catch { storeHubRelationships = []; }
    }
    if (!Array.isArray(storeHubRelationships)) storeHubRelationships = [];
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        accountStatus: row.account_status ?? 'ACTIVE',
        accountStatusChangedAt: row.account_status_changed_at ?? null,
        storeHubEmployeeId: row.store_hub_employee_id ?? null,
        adminRole: row.admin_role,
        sellerType: row.seller_type,
        storeHubRelationships: storeHubRelationships.map((relationship) => ({
            businessId: String(relationship.businessId ?? ''),
            businessName: String(relationship.businessName ?? ''),
            role: String(relationship.role ?? ''),
            status: String(relationship.status ?? ''),
        })).filter((relationship) => relationship.businessId && relationship.role && relationship.status),
        isVerified: Boolean(row.is_verified),
        sellerCanSell: Boolean(row.seller_can_sell),
        sellerOnboardingCompleted: Boolean(row.seller_onboarding_completed),
        hasGovernmentId: Boolean(row.has_government_id),
        hasBusinessRegistration: Boolean(row.has_business_registration),
        onboardingMissing: qualification.missing,
        totalOrders: parseInt(row.total_orders ?? 0, 10),
        avgRating: parseFloat(row.avg_rating ?? 0),
        createdAt: row.created_at,
        deletionScheduledFor: row.deletion_scheduled_for,
        deletedAt: row.deleted_at,
    };
}

// ── Team Management ───────────────────────────────────────

function normalizeTeamInvite(row) {
    return {
        id: row.id,
        email: row.email,
        adminRole: row.admin_role,
        department: row.invite_department,
        targetTeam: row.target_team || null,
        targetFunctionalRole: row.target_functional_role || null,
        targetModules: row.target_modules || [],
        targetPermissions: row.target_permissions || [],
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        usedAt: row.used_at,
        revokedAt: row.revoked_at,
        createdBy: {
            id: row.created_by_id,
            name: row.created_by_name,
        },
        usedBy: row.used_by_id ? {
            id: row.used_by_id,
            name: row.used_by_name,
        } : null,
        revokedBy: row.revoked_by_id ? {
            id: row.revoked_by_id,
            name: row.revoked_by_name,
        } : null,
    };
}

function normalizeTeamMember(row, ensureAdminRole) {
    return {
        id: row.id,
        assignmentId: row.assignment_id || null,
        name: row.name,
        email: row.email,
        adminRole: ensureAdminRole(row),
        employeeId: row.admin_employee_id,
        department: row.admin_department,
        team: row.team || null,
        functionalRole: row.functional_role || null,
        assignmentStatus: row.assignment_status || 'UNASSIGNED',
        modules: row.modules || [],
        effectivePermissions: row.permissions || [],
        createdAt: row.created_at,
        assignedAt: row.assigned_at || null,
    };
}

module.exports = {
    normalizeOverviewMetrics,
    normalizeRecentOrder,
    normalizeRecentDispute,
    normalizeFinanceMetrics,
    normalizeEscrowOrder,
    normalizePayoutSeller,
    classifyFinanceRiskType,
    normalizeRiskSignal,
    normalizeFinanceReporting,
    normalizeBuyerSupportMetrics,
    normalizeInquiry,
    normalizeReturn,
    normalizeFeedbackEntry,
    classifyFeedbackCase,
    buildSupportCases,
    normalizeProductMetrics,
    normalizeCategoryCount,
    normalizeRecentProduct,
    normalizeFilteredProduct,
    normalizeAdminUser,
    normalizeTeamInvite,
    normalizeTeamMember,
};
