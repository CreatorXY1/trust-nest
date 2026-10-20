'use strict';

const crypto = require('node:crypto');

const CASE_TYPES = new Set([
    'ORDER_EXCEPTION',
    'HANDOVER_FAILURE',
    'DISPUTE_INVESTIGATION',
    'MERCHANT_CATALOG_INVESTIGATION',
]);
const OPERATIONAL_TEAMS = new Set([
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS',
    'FINANCE_AND_ESCROW',
]);
const TERMINAL_RFI_STATES = new Set(['RESOLVED', 'REJECTED', 'CANCELLED']);
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;

class CollaborationError extends Error {
    constructor(code, message, status = 400, details = undefined) {
        super(message);
        this.name = 'CollaborationError';
        this.code = code;
        this.status = status;
        this.details = details;
    }
}

function collaborationError(code, message, status = 400, details) {
    return new CollaborationError(code, message, status, details);
}

function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value));
}

function normalizeText(value) {
    return String(value ?? '').trim();
}

function safeFileName(value) {
    const name = String(value ?? 'attachment').replace(/[\\/\0]/g, '_').trim();
    return name.slice(0, 180) || 'attachment';
}

function hasValidMagicBytes(buffer, mimeType) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
    if (mimeType === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (mimeType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (mimeType === 'image/webp') return buffer.subarray(0, 4).toString('ascii') === 'RIFF'
        && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return false;
}

class CollaborationService {
    constructor({ repository, db, uuid = () => crypto.randomUUID(), uploadSensitiveFile, downloadSensitiveFile, deleteSensitiveFile, securityLogger }) {
        this.repository = repository;
        this.db = db;
        this.uuid = uuid;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.deleteSensitiveFile = deleteSensitiveFile;
        this.securityLogger = securityLogger;
    }

    validateCaseInput(caseType, caseId) {
        const normalizedType = normalizeText(caseType).toUpperCase();
        const normalizedId = normalizeText(caseId);
        if (!CASE_TYPES.has(normalizedType) || !normalizedId) {
            throw collaborationError('MALFORMED', 'Malformed case reference', 400);
        }
        if (normalizedType === 'DISPUTE_INVESTIGATION' || normalizedType === 'MERCHANT_CATALOG_INVESTIGATION') {
            if (!isUuid(normalizedId)) throw collaborationError('MALFORMED', 'Malformed case identifier', 400);
        }
        return { caseType: normalizedType, caseId: normalizedId };
    }

    async resolveCase(caseType, caseId) {
        const input = this.validateCaseInput(caseType, caseId);
        const resolved = await this.repository.resolveCase(input.caseType, input.caseId);
        if (!resolved) {
            throw collaborationError('CASE_NOT_FOUND', 'Case not found or access denied', 404);
        }
        if (!resolved.row.qualified) {
            throw collaborationError('CASE_NOT_QUALIFIED', 'Case is not qualified for collaboration', 422);
        }
        return {
            caseType: input.caseType,
            caseId: input.caseId,
            owningTeam: input.caseType === 'DISPUTE_INVESTIGATION'
                ? 'TRUST_SAFETY_AND_RESOLUTION'
                : input.caseType === 'MERCHANT_CATALOG_INVESTIGATION'
                    ? 'MARKETPLACE_AND_CATALOG'
                    : 'TRUST_SAFETY_AND_RESOLUTION',
            exists: true,
            qualified: true,
            source: resolved.source,
            row: resolved.row,
        };
    }

    async searchEligibleMerchantBusinesses(query, assignment) {
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) {
            throw collaborationError('PERMISSION_DENIED', 'This team cannot search merchant investigation businesses', 403);
        }
        const normalized = normalizeText(query);
        if (normalized.length < 2 || normalized.length > 100) {
            throw collaborationError('INVALID_BUSINESS_SEARCH', 'Enter at least 2 and no more than 100 characters to search businesses', 400);
        }
        const rows = await this.repository.searchEligibleMerchantBusinesses(normalized, 20);
        return rows.map((row) => ({ id: row.id, displayName: row.display_name }));
    }

    async findGrant(adminId, caseType, caseId, client = this.db, includeRevoked = false) {
        const result = await client.query(`
            SELECT * FROM case_access_grants
             WHERE admin_id = $1 AND case_type = $2 AND case_id = $3
               ${includeRevoked ? '' : 'AND revoked_at IS NULL'}
             ORDER BY created_at DESC
             LIMIT 1`, [adminId, caseType, caseId]);
        return result.rows[0] ?? null;
    }

    async resolveDocketAccess(resolved, assignment, adminId, client = this.db) {
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) {
            throw collaborationError('CASE_NOT_FOUND', 'Case not found or access denied', 404);
        }
        if (assignment.team === resolved.owningTeam) {
            return { accessBasis: 'OWNERSHIP', accessExpiresAt: null };
        }
        const grant = await this.findGrant(adminId, resolved.caseType, resolved.caseId, client);
        if (grant && new Date(grant.expires_at).getTime() > Date.now()) {
            return { accessBasis: 'CONTEXTUAL_GRANT', accessExpiresAt: grant.expires_at };
        }
        const historicalGrant = await this.findGrant(adminId, resolved.caseType, resolved.caseId, client, true);
        if (historicalGrant?.revoked_at) {
            throw collaborationError('GRANT_REVOKED', 'Contextual case access has been revoked', 403);
        }
        const participation = await this.db.query(
            `SELECT EXISTS (
               SELECT 1 FROM case_rfis
                WHERE case_type = $1 AND case_id = $2
                  AND $3 IN (requesting_team, target_team)
                  AND status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED')
             ) AS active`,
            [resolved.caseType, resolved.caseId, assignment.team]
        );
        if (participation.rows[0]?.active) {
            return { accessBasis: 'RFI_PARTICIPATION', accessExpiresAt: null };
        }
        if (grant && new Date(grant.expires_at).getTime() <= Date.now()) {
            throw collaborationError('GRANT_EXPIRED', 'Contextual case access has expired', 403);
        }
        this.securityLogger?.warn?.('CASE_ACCESS_DENIED', null, {
            userId: adminId,
            caseType: resolved.caseType,
            caseIdHash: crypto.createHash('sha256')
                .update(`${resolved.caseType}:${resolved.caseId}`)
                .digest('hex')
                .slice(0, 16),
        });
        throw collaborationError('CASE_NOT_FOUND', 'Case not found or access denied', 404);
    }

    async getDocket({ caseType, caseId, assignment, adminId }) {
        const resolved = await this.resolveCase(caseType, caseId);
        const access = await this.resolveDocketAccess(resolved, assignment, adminId);
        const sections = await this.buildDocketSections(resolved, assignment.team);
        const generatedAt = new Date().toISOString();
        return {
            caseType: resolved.caseType,
            caseId: resolved.caseId,
            owningTeam: resolved.owningTeam,
            accessBasis: access.accessBasis,
            accessExpiresAt: access.accessExpiresAt,
            generatedAt,
            freshness: { generatedAt, sourceTimestamps: { case: resolved.row.updated_at ?? resolved.row.created_at ?? null } },
            readOnly: true,
            sections,
        };
    }

    async buildDocketSections(resolved, callerTeam) {
        const row = resolved.row;
        if (resolved.caseType === 'ORDER_EXCEPTION' || resolved.caseType === 'HANDOVER_FAILURE') {
            const items = callerTeam === 'FINANCE_AND_ESCROW'
                ? []
                : await this.repository.getOrderItems(resolved.caseId);
            const parties = callerTeam === 'FINANCE_AND_ESCROW' ? null : await this.repository.getOrderParties(resolved.caseId);
            const order = {
                id: row.id,
                status: row.status,
                total: row.total,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            };
            const fulfillment = {
                courierPartner: row.courier_partner,
                trackingId: row.courier_tracking_id,
                estimatedDeliveryAt: row.estimated_delivery_date,
                hasCourierLabel: Boolean(row.courier_label_url),
                hasDeliveryProof: Boolean(row.delivery_proof_url),
            };
            const sections = { order, fulfillment, rfis: { available: true } };
            if (items.length > 0) sections.orderItems = items.map((item) => ({ productId: item.product_id, productName: item.product_name, quantity: item.quantity, price: item.price }));
            if (parties && callerTeam !== 'FINANCE_AND_ESCROW') sections.parties = { buyerName: parties.buyer_name, sellerNames: parties.seller_names };
            if (resolved.caseType === 'HANDOVER_FAILURE') {
                sections.handover = { status: row.handover_status ?? null, expiresAt: row.handover_expires_at ?? null };
            }
            if (callerTeam === 'FINANCE_AND_ESCROW') {
                const escrow = await this.db.query(`
                    SELECT financial_state, amount, refunded_amount
                      FROM escrow_payments WHERE order_id = $1
                     ORDER BY created_at DESC LIMIT 1`, [resolved.caseId]);
                sections.escrow = escrow.rows[0] ? {
                    financialState: escrow.rows[0].financial_state,
                    amount: escrow.rows[0].amount,
                    refundedAmount: escrow.rows[0].refunded_amount,
                } : null;
            }
            return sections;
        }
        if (resolved.caseType === 'DISPUTE_INVESTIGATION') {
            const products = await this.repository.getOrderItems(row.order_id);
            const sellers = await this.repository.getOrderSellers(row.order_id);
            const sections = {
                dispute: {
                    id: row.id,
                    status: row.status,
                    category: row.category,
                    requestedResolution: row.requested_resolution,
                    createdAt: row.created_at,
                },
                order: { id: row.order_id, products: products.map((item) => ({ productId: item.product_id, productName: item.product_name, quantity: item.quantity, unitPrice: item.price })) },
                sellerAccounts: sellers.map((seller) => ({ id: seller.seller_id, name: seller.seller_name })),
                rfis: { available: true },
            };
            if (callerTeam !== 'FINANCE_AND_ESCROW') {
                sections.productFlags = await this.repository.getDisputeProductFlags(resolved.caseId);
            }
            if (callerTeam === 'STORE_HUB_AND_ACCOUNT_OPERATIONS'
                && await this.repository.hasActiveTsrBusinessReferral(resolved.caseId)) {
                const business = await this.repository.getDisputeBusiness(row.order_id);
                if (business) sections.business = business;
            }
            if (callerTeam === 'TRUST_SAFETY_AND_RESOLUTION') {
                sections.dispute.description = row.description;
            }
            return sections;
        }
        const products = await this.repository.getMerchantBusinessProducts(row.id);
        return {
            business: {
                displayName: row.display_name,
                verificationStatus: row.verification_status,
                status: row.business_status,
            },
            investigationSignals: {
                hasSellerVerificationEvidence: Boolean(row.has_verification_evidence),
                hasOpenRiskFlags: Boolean(row.has_risk_flags),
                hasAdminActions: Boolean(row.has_admin_actions),
                hasCatalogEvidence: Boolean(row.has_catalog_evidence),
            },
            products: products.map((product) => ({
                id: product.id,
                name: product.product_name,
                category: product.category,
                active: Boolean(product.is_active),
                updatedAt: product.updated_at,
            })),
            rfis: { available: true },
        };
    }

    async getActiveRecipient(adminId) {
        const result = await this.db.query(`
            SELECT u.id, u.role, a.team, a.functional_role, a.modules, a.permissions, a.status
              FROM users u
              JOIN admin_assignments a ON a.user_id = u.id
             WHERE u.id = $1 AND u.role = 'admin' AND a.status = 'ACTIVE'
             ORDER BY a.assigned_at DESC LIMIT 1`, [adminId]);
        const recipient = result.rows[0];
        if (!recipient) return null;
        let permissions = recipient.permissions;
        if (typeof permissions === 'string') {
            try { permissions = JSON.parse(permissions); } catch { permissions = []; }
        }
        if (!recipient || !OPERATIONAL_TEAMS.has(recipient.team)
            || !Array.isArray(recipient.modules) || !recipient.modules.includes('cases')
            || !Array.isArray(permissions) || !permissions.includes('cases.docket.view')) return null;
        return recipient;
    }

    assertGrantIssuer(assignment, owningTeam) {
        const isOwningLeader = assignment.team === owningTeam && assignment.functionalRole === 'TEAM_LEADER';
        if (!isOwningLeader) {
            throw collaborationError('PERMISSION_DENIED', 'Only the owning operational Team Leader may manage grants', 403);
        }
    }

    async createGrant({ input, assignment, issuerId }) {
        const resolved = await this.resolveCase(input.caseType, input.caseId);
        this.assertGrantIssuer(assignment, resolved.owningTeam);
        const recipientId = normalizeText(input.adminId ?? input.recipientAdminId);
        if (!isUuid(recipientId)) throw collaborationError('MALFORMED', 'Recipient administrator identifier is malformed', 400);
        if (recipientId === issuerId) throw collaborationError('CANNOT_GRANT_TO_SELF', 'Cannot grant access to yourself', 400);
        const recipient = await this.getActiveRecipient(recipientId);
        if (!recipient) throw collaborationError('RECIPIENT_NOT_ACTIVE', 'Recipient administrator is not active', 400);
        if (recipient.team === resolved.owningTeam) throw collaborationError('RECIPIENT_ALREADY_OWNS_CASE', 'Recipient already owns this case', 400);
        const reason = normalizeText(input.reason);
        const ttlHours = Number(input.ttlHours);
        if (reason.length < 10 || reason.length > 500 || !Number.isInteger(ttlHours) || ttlHours < 1 || ttlHours > 336) {
            throw collaborationError('INVALID_GRANT_REQUEST', 'Grant reason or TTL is invalid', 400);
        }
        const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
        try {
            return await this.repository.withTransaction(async (client) => {
                const existing = await this.findGrant(recipientId, resolved.caseType, resolved.caseId, client);
                if (existing && new Date(existing.expires_at).getTime() > Date.now()) {
                    throw collaborationError('GRANT_ACTIVE_EXISTS', 'An active grant already exists', 409);
                }
                if (existing) {
                    await client.query(`
                        UPDATE case_access_grants
                           SET revoked_at = NOW(), revoked_by = $1, revocation_reason = 'SUPERSEDED'
                         WHERE id = $2`, [issuerId, existing.id]);
                    await this.insertAudit(client, issuerId, 'CASE_ACCESS_SUPERSEDED', {
                        grantId: existing.id, caseType: resolved.caseType, caseId: resolved.caseId, recipientAdminId: recipientId,
                    });
                }
                const result = await client.query(`
                    INSERT INTO case_access_grants
                        (case_type, case_id, admin_id, granted_by, access_level, reason, expires_at)
                    VALUES ($1, $2, $3, $4, 'READ_ONLY_DOCKET', $5, $6)
                    RETURNING *`, [resolved.caseType, resolved.caseId, recipientId, issuerId, reason, expiresAt]);
                await this.insertAudit(client, issuerId, 'CASE_ACCESS_GRANTED', {
                    grantId: result.rows[0].id, caseType: resolved.caseType, caseId: resolved.caseId, recipientAdminId: recipientId,
                });
                return this.toGrantDto(result.rows[0]);
            });
        } catch (error) {
            if (error?.code === '23505') throw collaborationError('GRANT_CONFLICT_CONCURRENT', 'A concurrent grant request won the case access race', 409);
            throw error;
        }
    }

    async revokeGrant({ grantId, reason, assignment, actorId }) {
        if (!isUuid(grantId)) throw collaborationError('MALFORMED', 'Grant identifier is malformed', 400);
        const grant = await this.db.query('SELECT * FROM case_access_grants WHERE id = $1', [grantId]);
        const row = grant.rows[0];
        if (!row) throw collaborationError('GRANT_NOT_FOUND', 'Grant not found', 404);
        const resolved = await this.resolveCase(row.case_type, row.case_id);
        this.assertGrantIssuer(assignment, resolved.owningTeam);
        const normalizedReason = normalizeText(reason);
        if (normalizedReason.length < 1 || normalizedReason.length > 120) throw collaborationError('INVALID_REVOCATION_REASON', 'Revocation reason is invalid', 400);
        if (row.revoked_at) throw collaborationError('GRANT_ALREADY_REVOKED', 'Grant is already revoked', 409);
        const result = await this.repository.withTransaction(async (client) => {
            const updated = await client.query(`
                UPDATE case_access_grants
                   SET revoked_at = NOW(), revoked_by = $1, revocation_reason = $2
                 WHERE id = $3 AND revoked_at IS NULL
                 RETURNING *`, [actorId, normalizedReason, grantId]);
            if (updated.rows.length !== 1) throw collaborationError('GRANT_ALREADY_REVOKED', 'Grant is already revoked', 409);
            await this.insertAudit(client, actorId, 'CASE_ACCESS_REVOKED', { grantId, caseType: row.case_type, caseId: row.case_id });
            return this.toGrantDto(updated.rows[0]);
        });
        return result;
    }

    async listCaseGrants({ caseType, caseId, assignment }) {
        const resolved = await this.resolveCase(caseType, caseId);
        this.assertGrantIssuer(assignment, resolved.owningTeam);
        const result = await this.db.query(`
            SELECT g.*, u.name AS admin_name, u.email AS admin_email
              FROM case_access_grants g JOIN users u ON u.id = g.admin_id
             WHERE g.case_type = $1 AND g.case_id = $2
             ORDER BY g.created_at DESC`, [resolved.caseType, resolved.caseId]);
        return result.rows.map((row) => this.toGrantDto(row));
    }

    async createRfi({ resolved, assignment, actorId, input }) {
        const targetTeam = normalizeText(input.targetTeam).toUpperCase();
        if (!OPERATIONAL_TEAMS.has(targetTeam)) throw collaborationError('INVALID_RFI_TARGET_TEAM', 'Target team is outside the supported case collaboration scope', 400);
        if (targetTeam === assignment.team) throw collaborationError('SAME_TEAM_RFI_DENIED', 'RFI target team must differ from requesting team', 400);
        if (!OPERATIONAL_TEAMS.has(assignment.team)) throw collaborationError('PERMISSION_DENIED', 'This team cannot create case RFIs', 403);
        const docketAccess = await this.resolveDocketAccess(resolved, assignment, actorId);
        if (docketAccess.accessBasis === 'CONTEXTUAL_GRANT') {
            throw collaborationError('PERMISSION_DENIED', 'Read-only case access does not permit creating RFIs', 403);
        }
        const subject = normalizeText(input.subject);
        const question = normalizeText(input.question);
        const priority = normalizeText(input.priority || 'MEDIUM').toUpperCase();
        const dueHours = Number(input.dueHours ?? 168);
        if (subject.length < 5 || subject.length > 120 || question.length < 10 || question.length > 2000 || !['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority) || !Number.isInteger(dueHours) || dueHours < 24 || dueHours > 336) {
            throw collaborationError('INVALID_RFI_REQUEST', 'RFI fields are invalid', 400);
        }
        const dueAt = new Date(Date.now() + dueHours * 60 * 60 * 1000);
        return this.repository.withTransaction(async (client) => {
            const result = await client.query(`
                INSERT INTO case_rfis
                    (case_type, case_id, requesting_team, target_team, subject, question, priority, due_at, created_by)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                RETURNING *`, [resolved.caseType, resolved.caseId, assignment.team, targetTeam, subject, question, priority, dueAt, actorId]);
            await this.insertAudit(client, actorId, 'RFI_CREATED', { rfiId: result.rows[0].id, caseType: resolved.caseType, caseId: resolved.caseId, targetTeam });
            return this.toRfiDto(result.rows[0], []);
        });
    }

    async updateDisputedBusinessStatus({ caseId, assignment, actorId, status, contactOutcome, reason }) {
        if (assignment?.team !== 'STORE_HUB_AND_ACCOUNT_OPERATIONS'
            || assignment?.functionalRole !== 'TEAM_LEADER') {
            throw collaborationError('PERMISSION_DENIED', 'Only a Store Hub & Account Operations Team Leader can change business status from a dispute referral', 403);
        }
        const nextStatus = normalizeText(status).toUpperCase();
        if (!['ACTIVE', 'SUSPENDED'].includes(nextStatus)) {
            throw collaborationError('INVALID_BUSINESS_STATUS', 'Business status must be ACTIVE or SUSPENDED', 400);
        }
        const normalizedOutcome = normalizeText(contactOutcome).toUpperCase();
        const allowedOutcomes = nextStatus === 'SUSPENDED' ? ['NO_RESPONSE', 'IGNORED'] : ['ISSUE_RESOLVED'];
        if (!allowedOutcomes.includes(normalizedOutcome)) {
            throw collaborationError('INVALID_BUSINESS_CONTACT_OUTCOME', nextStatus === 'SUSPENDED'
                ? 'Record a no-response or ignored contact outcome before suspension'
                : 'Confirm the issue was resolved before reactivation', 400);
        }
        const normalizedReason = normalizeText(reason);
        if (normalizedReason.length < 10 || normalizedReason.length > 500) {
            throw collaborationError('INVALID_BUSINESS_ACTION_REASON', 'Provide a reason between 10 and 500 characters', 400);
        }
        const resolved = await this.resolveCase('DISPUTE_INVESTIGATION', caseId);
        await this.resolveDocketAccess(resolved, assignment, actorId);
        return this.repository.withTransaction(async (client) => {
            const referral = await client.query(
                `SELECT id FROM case_rfis
                  WHERE case_type = 'DISPUTE_INVESTIGATION' AND case_id = $1
                    AND requesting_team = 'TRUST_SAFETY_AND_RESOLUTION'
                    AND target_team = 'STORE_HUB_AND_ACCOUNT_OPERATIONS'
                    AND status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED')
                  ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [caseId]
            );
            if (!referral.rowCount) throw collaborationError('SHAO_REFERRAL_REQUIRED', 'A live TSR referral to Store Hub & Account Operations is required for a business action', 409);
            const business = await this.repository.getDisputeBusinessForUpdate(client, resolved.row.order_id);
            if (!business) throw collaborationError('BUSINESS_NOT_FOUND', 'The dispute order does not resolve to exactly one registered business', 409);
            if (business.business_status === nextStatus) throw collaborationError('BUSINESS_STATUS_UNCHANGED', `Business is already ${nextStatus}`, 409);
            if (nextStatus === 'ACTIVE' && business.business_status !== 'SUSPENDED') {
                throw collaborationError('BUSINESS_NOT_SUSPENDED', 'Only a suspended business can be reactivated from a dispute referral', 409);
            }
            if (nextStatus === 'SUSPENDED' && business.business_status !== 'ACTIVE') {
                throw collaborationError('BUSINESS_NOT_ACTIVE', 'Only an active business can be suspended from a dispute referral', 409);
            }
            await client.query('UPDATE businesses SET status = $2, updated_at = NOW() WHERE id = $1', [business.business_id, nextStatus]);
            await this.insertAudit(client, actorId, nextStatus === 'SUSPENDED' ? 'DISPUTE_BUSINESS_SUSPENDED' : 'DISPUTE_BUSINESS_REACTIVATED', {
                caseType: 'DISPUTE_INVESTIGATION', caseId, businessId: business.business_id,
                previousStatus: business.business_status, newStatus: nextStatus,
                contactOutcome: normalizedOutcome, reason: normalizedReason,
            });
            return { businessId: business.business_id, businessName: business.display_name, status: nextStatus };
        });
    }

    assertRfiParticipant(rfi, assignment, action = 'view') {
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) {
            throw collaborationError('RFI_ACCESS_DENIED', 'You are not a participating RFI team', 403);
        }
        if (assignment.team !== rfi.requesting_team && assignment.team !== rfi.target_team) {
            throw collaborationError(action === 'attachment' ? 'RFI_ATTACHMENT_ACCESS_DENIED' : 'RFI_ACCESS_DENIED', 'You are not a participating RFI team', 403);
        }
    }

    async listCaseRfis({ resolved, assignment, adminId }) {
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) throw collaborationError('RFI_ACCESS_DENIED', 'You are not a participating RFI team', 403);
        const result = await this.db.query(`
            SELECT * FROM case_rfis
             WHERE case_type = $1 AND case_id = $2
               AND (requesting_team = $3 OR target_team = $3)
             ORDER BY created_at DESC`, [resolved.caseType, resolved.caseId, assignment.team]);
        // RFI participation grants access to that team's RFI records only. It does
        // not grant docket access; nonparticipants need docket ownership or a
        // contextual grant before they can distinguish an empty list from denial.
        if (result.rows.length === 0) {
            await this.resolveDocketAccess(resolved, assignment, adminId);
            return [];
        }
        const output = [];
        for (const row of result.rows) output.push(this.toRfiDto(row, await this.repository.listRfiAttachments(row.id)));
        return output;
    }

    async listTeamRfiInbox(assignment) {
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) {
            throw collaborationError('RFI_ACCESS_DENIED', 'You are not assigned to a participating RFI team', 403);
        }
        const result = await this.db.query(`
            SELECT * FROM case_rfis
             WHERE target_team = $1 OR requesting_team = $1
             ORDER BY created_at DESC
             LIMIT 100`, [assignment.team]);
        return result.rows.map((row) => this.toRfiDto(row, []));
    }

    async getRfiDetails(id, assignment) {
        if (!isUuid(id)) throw collaborationError('MALFORMED', 'RFI identifier is malformed', 400);
        const rfi = await this.repository.getRfi(id);
        if (!rfi) throw collaborationError('RFI_NOT_FOUND', 'RFI not found', 404);
        this.assertRfiParticipant(rfi, assignment);
        return this.toRfiDto(rfi, await this.repository.listRfiAttachments(id));
    }

    async transitionRfi({ id, assignment, actorId, transition, payload = {} }) {
        if (!isUuid(id)) throw collaborationError('MALFORMED', 'RFI identifier is malformed', 400);
        if (!OPERATIONAL_TEAMS.has(assignment?.team)) throw collaborationError('PERMISSION_DENIED', 'This team cannot participate in case RFIs', 403);
        return this.repository.withTransaction(async (client) => {
            const rfi = await this.repository.getRfi(id, client, true);
            if (!rfi) throw collaborationError('RFI_NOT_FOUND', 'RFI not found', 404);
            const isTarget = assignment.team === rfi.target_team;
            const isRequester = assignment.team === rfi.requesting_team;
            let expected;
            let next;
            let auditAction;
            let fields = [];
            let params = [];
            if (transition === 'acknowledge') {
                if (!isTarget) throw collaborationError('PERMISSION_DENIED', 'Only the target team may acknowledge an RFI', 403);
                expected = 'OPEN'; next = 'ACKNOWLEDGED'; auditAction = 'RFI_ACKNOWLEDGED';
                fields = ['acknowledged_by = $2', 'acknowledged_at = NOW()']; params = [actorId];
            } else if (transition === 'respond') {
                if (!isTarget) throw collaborationError('PERMISSION_DENIED', 'Only the target team may respond to an RFI', 403);
                expected = 'ACKNOWLEDGED'; next = 'RESPONDED'; auditAction = 'RFI_RESPONDED';
                const responseText = normalizeText(payload.responseText);
                if (responseText.length < 1 || responseText.length > 4000) throw collaborationError('INVALID_RFI_RESPONSE', 'Response text is invalid', 400);
                fields = ['response_text = $2', 'response_by = $3', 'responded_at = NOW()']; params = [responseText, actorId];
            } else if (transition === 'resolve') {
                if (!isRequester) throw collaborationError('PERMISSION_DENIED', 'Only the requesting team may resolve an RFI', 403);
                expected = 'RESPONDED'; next = 'RESOLVED'; auditAction = 'RFI_RESOLVED';
                const notes = normalizeText(payload.resolutionNotes);
                if (!notes) throw collaborationError('INVALID_RESOLUTION_NOTES', 'Resolution notes are required', 400);
                fields = ['resolution_notes = $2', 'resolved_by = $3', 'resolved_at = NOW()']; params = [notes, actorId];
            } else if (transition === 'reject') {
                if (!isTarget) throw collaborationError('PERMISSION_DENIED', 'Only the target team may reject an RFI', 403);
                expected = ['OPEN', 'ACKNOWLEDGED']; next = 'REJECTED'; auditAction = 'RFI_REJECTED';
                const reason = normalizeText(payload.reason);
                if (!reason) throw collaborationError('REJECTION_REASON_REQUIRED', 'Rejection reason is required', 400);
                fields = ['rejection_reason = $2', 'rejected_by = $3', 'rejected_at = NOW()']; params = [reason, actorId];
            } else if (transition === 'cancel') {
                if (!isRequester || (rfi.created_by !== actorId && assignment.functionalRole !== 'TEAM_LEADER')) {
                    throw collaborationError('PERMISSION_DENIED', 'Only the RFI creator or requesting Team Leader may cancel', 403);
                }
                expected = ['OPEN', 'ACKNOWLEDGED']; next = 'CANCELLED'; auditAction = 'RFI_CANCELLED';
                const reason = normalizeText(payload.reason);
                if (!reason) throw collaborationError('CANCELLATION_REASON_REQUIRED', 'Cancellation reason is required', 400);
                fields = ['resolution_notes = $2', 'cancelled_by = $3', 'cancelled_at = NOW()']; params = [reason, actorId];
            } else {
                throw collaborationError('INVALID_RFI_TRANSITION', 'Unsupported RFI transition', 400);
            }
            if (TERMINAL_RFI_STATES.has(rfi.status)) throw collaborationError('RFI_TERMINAL_STATE', 'RFI is already terminal', 409);
            if (transition === 'respond' && rfi.status === 'OPEN') throw collaborationError('RFI_ACKNOWLEDGEMENT_REQUIRED', 'RFI must be acknowledged before responding', 409);
            const states = Array.isArray(expected) ? expected : [expected];
            const idPlaceholder = 2 + params.length;
            const statePlaceholder = idPlaceholder + 1;
            const updated = await client.query(`
                UPDATE case_rfis
                   SET status = $1, ${fields.join(', ')}, updated_at = NOW()
                 WHERE id = $${idPlaceholder} AND status = ANY($${statePlaceholder}::TEXT[])
                 RETURNING *`, [next, ...params, id, states]);
            if (updated.rows.length !== 1) throw collaborationError('RFI_TRANSITION_CONFLICT', 'RFI changed before this action completed', 409);
            await this.insertAudit(client, actorId, auditAction, { rfiId: id, caseType: rfi.case_type, caseId: rfi.case_id, status: next });
            return this.toRfiDto(updated.rows[0], await this.repository.listRfiAttachments(id, client));
        });
    }

    async uploadAttachment({ rfiId, file, assignment, actorId, phase }) {
        if (!isUuid(rfiId)) throw collaborationError('MALFORMED', 'RFI identifier is malformed', 400);
        if (!file?.buffer) throw collaborationError('FILE_REQUIRED', 'Attachment file is required', 400);
        const mimeType = String(file.mimetype ?? '').toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mimeType) || file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES || !hasValidMagicBytes(file.buffer, mimeType)) {
            throw collaborationError('INVALID_ATTACHMENT', 'Attachment type, size, or content signature is invalid', 400);
        }
        if (!this.uploadSensitiveFile) throw collaborationError('PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE', 'Private evidence storage is unavailable', 503);
        const storageKey = `case-rfi/${rfiId}/${this.uuid()}-${safeFileName(file.originalname)}`;
        let uploaded = false;
        try {
            return await this.repository.withTransaction(async (client) => {
                const rfi = await this.repository.getRfi(rfiId, client, true);
                if (!rfi) throw collaborationError('RFI_NOT_FOUND', 'RFI not found', 404);
                if (!OPERATIONAL_TEAMS.has(assignment?.team)) throw collaborationError('PERMISSION_DENIED', 'This team cannot access RFI attachments', 403);
                const expectedTeam = phase === 'REQUEST' ? rfi.requesting_team : rfi.target_team;
                if (assignment.team !== expectedTeam) throw collaborationError('RFI_ATTACHMENT_ACCESS_DENIED', 'You are not authorized for this attachment phase', 403);
                if (phase === 'REQUEST' && !['OPEN', 'ACKNOWLEDGED'].includes(rfi.status)) throw collaborationError('RFI_TERMINAL_STATE', 'Request attachments are closed', 409);
                if (phase === 'RESPONSE' && rfi.status !== 'ACKNOWLEDGED') throw collaborationError('RFI_ACKNOWLEDGEMENT_REQUIRED', 'RFI must be acknowledged before response attachments', 409);
                const count = await client.query('SELECT COUNT(*)::int AS count FROM case_rfi_attachments WHERE rfi_id = $1', [rfiId]);
                if (count.rows[0].count >= MAX_ATTACHMENTS) throw collaborationError('ATTACHMENT_LIMIT_EXCEEDED', 'Maximum five attachments reached for this RFI', 409);
                await this.uploadSensitiveFile(file.buffer, mimeType, storageKey);
                uploaded = true;
                const result = await client.query(`
                    INSERT INTO case_rfi_attachments
                        (rfi_id, uploaded_by, uploader_team, phase, file_name, mime_type, file_size, storage_key)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    RETURNING id, file_name, mime_type, file_size, phase, uploader_team, created_at`,
                [rfiId, actorId, assignment.team, phase, safeFileName(file.originalname), mimeType, file.size, storageKey]);
                await this.insertAudit(client, actorId, 'RFI_ATTACHMENT_UPLOADED', { rfiId, attachmentId: result.rows[0].id, phase });
                return this.toAttachmentDto(result.rows[0]);
            });
        } catch (error) {
            if (uploaded && this.deleteSensitiveFile) await this.deleteSensitiveFile(storageKey).catch(() => {});
            throw error;
        }
    }

    async downloadRfiAttachment({ rfiId, attachmentId, assignment }) {
        if (!isUuid(rfiId) || !isUuid(attachmentId)) throw collaborationError('MALFORMED', 'Attachment identifier is malformed', 400);
        const attachment = await this.repository.getRfiAttachment(rfiId, attachmentId);
        if (!attachment) throw collaborationError('ATTACHMENT_NOT_FOUND', 'Attachment not found', 404);
        this.assertRfiParticipant(attachment, assignment, 'attachment');
        if (!this.downloadSensitiveFile) throw collaborationError('PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE', 'Private evidence storage is unavailable', 503);
        const object = await this.downloadSensitiveFile(attachment.storage_key);
        return { body: object.Body, contentType: object.ContentType || attachment.mime_type, fileName: attachment.file_name };
    }

    async downloadCaseDocument({ caseType, caseId, evidenceId, assignment, adminId, kind }) {
        const resolved = await this.resolveCase(caseType, caseId);
        await this.resolveDocketAccess(resolved, assignment, adminId);
        if (!this.downloadSensitiveFile) throw collaborationError('PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE', 'Private evidence storage is unavailable', 503);
        let storageKey;
        let contentType = 'application/octet-stream';
        if (kind === 'evidence') {
            if (!isUuid(evidenceId)) throw collaborationError('MALFORMED', 'Evidence identifier is malformed', 400);
            const query = resolved.caseType === 'DISPUTE_INVESTIGATION'
                ? `SELECT s3_key, file_type FROM dispute_evidence WHERE dispute_id = $1 AND id = $2`
                : `SELECT s3_key, file_type FROM evidence_files WHERE order_id = $1 AND id = $2`;
            const result = await this.db.query(query, [resolved.caseId, evidenceId]);
            const row = result.rows[0];
            if (!row?.s3_key) throw collaborationError('EVIDENCE_NOT_FOUND', 'Case evidence not found', 404);
            storageKey = row.s3_key;
            contentType = row.file_type?.includes('/') ? row.file_type : contentType;
        } else {
            if (!['ORDER_EXCEPTION', 'HANDOVER_FAILURE'].includes(resolved.caseType)) throw collaborationError('DOCUMENT_NOT_FOUND', 'Document not found', 404);
            const field = kind === 'courier-label' ? 'courier_label_url' : 'delivery_proof_url';
            const result = await this.db.query(`SELECT ${field} AS storage_value FROM orders WHERE id = $1`, [resolved.caseId]);
            const value = result.rows[0]?.storage_value;
            if (!value || /^https?:\/\//i.test(value)) throw collaborationError('DOCUMENT_NOT_FOUND', 'Private document is unavailable', 404);
            storageKey = value;
        }
        const object = await this.downloadSensitiveFile(storageKey);
        return { body: object.Body, contentType: object.ContentType || contentType };
    }

    async insertAudit(client, userId, action, metadata) {
        await client.query(`INSERT INTO audit_trail (user_id, action, metadata) VALUES ($1, $2, $3::jsonb)`, [userId, action, JSON.stringify(metadata)]);
    }

    toGrantDto(row) {
        return {
            id: row.id,
            caseType: row.case_type,
            caseId: row.case_id,
            adminId: row.admin_id,
            grantedBy: row.granted_by,
            accessLevel: row.access_level,
            reason: row.reason,
            expiresAt: row.expires_at,
            revokedAt: row.revoked_at,
            revokedBy: row.revoked_by,
            revocationReason: row.revocation_reason,
            createdAt: row.created_at,
        };
    }

    toAttachmentDto(row) {
        return {
            id: row.id,
            fileName: row.file_name,
            mimeType: row.mime_type,
            fileSize: row.file_size,
            phase: row.phase,
            uploaderTeam: row.uploader_team,
            uploadedAt: row.created_at,
        };
    }

    toRfiDto(row, attachments) {
        return {
            id: row.id,
            caseType: row.case_type,
            caseId: row.case_id,
            requestingTeam: row.requesting_team,
            targetTeam: row.target_team,
            subject: row.subject,
            question: row.question,
            priority: row.priority,
            status: row.status,
            createdBy: row.created_by,
            responseText: row.response_text ?? null,
            resolutionNotes: row.resolution_notes ?? null,
            rejectionReason: row.rejection_reason ?? null,
            acknowledgedAt: row.acknowledged_at ?? null,
            respondedAt: row.responded_at ?? null,
            resolvedAt: row.resolved_at ?? null,
            dueAt: row.due_at,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            attachments: attachments.map((attachment) => this.toAttachmentDto(attachment)),
        };
    }
}

module.exports = {
    CollaborationService,
    CollaborationError,
    CASE_TYPES,
    OPERATIONAL_TEAMS,
};
