'use strict';

const crypto = require('node:crypto');

const MAX_ITEMS = 10;
const MAX_OBJECT_BYTES = 10 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 25 * 1024 * 1024;
const MAX_NOTE_CHARS = 1024;
const ALLOWED_MEDIA = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function evidenceError(code, status = 422) {
    const error = new Error(code);
    error.code = code;
    error.status = status;
    return error;
}

function sha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isMediaValid(contentType, buffer) {
    if (contentType === 'image/jpeg') return buffer.length >= 3
        && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (contentType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (contentType === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    return false;
}

class DeliveryEvidenceService {
    constructor({ boundary, repository, authorizationService, storage, redis, clock = () => new Date() }) {
        this.boundary = boundary;
        this.repository = repository;
        this.authorizationService = authorizationService;
        this.storage = storage;
        this.redis = redis;
        this.clock = clock;
    }

    normalizeManifest(evidence, files = []) {
        const manifest = evidence ?? [];
        if (!Array.isArray(manifest) || manifest.length > MAX_ITEMS || !Array.isArray(files) || files.length > MAX_ITEMS) {
            throw evidenceError('EVIDENCE_INVALID');
        }
        const usedFiles = new Set();
        let totalBytes = 0;
        const normalized = manifest.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) throw evidenceError('EVIDENCE_INVALID');
            const kind = String(item.kind ?? '');
            if (!['PHOTO', 'SIGNATURE_REFERENCE', 'NOTE'].includes(kind)) throw evidenceError('EVIDENCE_INVALID');
            const allowedFields = kind === 'NOTE' ? ['kind', 'note', 'capturedAt'] : ['kind', 'fileIndex', 'capturedAt'];
            if (Object.keys(item).some((key) => !allowedFields.includes(key))) throw evidenceError('EVIDENCE_INVALID');
            const capturedAt = item.capturedAt === undefined ? null : new Date(item.capturedAt);
            if (capturedAt !== null && (!(capturedAt instanceof Date) || !Number.isFinite(capturedAt.getTime()))) {
                throw evidenceError('EVIDENCE_INVALID');
            }
            if (kind === 'NOTE') {
                if (typeof item.note !== 'string') throw evidenceError('EVIDENCE_INVALID');
                const note = item.note.trim();
                if (!note || Array.from(note).length > MAX_NOTE_CHARS) throw evidenceError('EVIDENCE_INVALID');
                const noteBytes = Buffer.byteLength(note, 'utf8');
                totalBytes += noteBytes;
                return { kind, note, capturedAt, contentType: null, sizeBytes: null,
                    sha256: null, objectKey: null, fileIndex: null, buffer: null };
            }
            const fileIndex = Number(item.fileIndex);
            if (!Number.isInteger(fileIndex) || fileIndex < 0 || fileIndex >= files.length || usedFiles.has(fileIndex)) {
                throw evidenceError('EVIDENCE_INVALID');
            }
            usedFiles.add(fileIndex);
            const file = files[fileIndex];
            if (!file?.buffer || !Buffer.isBuffer(file.buffer) || file.buffer.length < 1
                || file.buffer.length > MAX_OBJECT_BYTES || !ALLOWED_MEDIA.has(file.mimetype)
                || !isMediaValid(file.mimetype, file.buffer)) throw evidenceError('EVIDENCE_INVALID');
            totalBytes += file.buffer.length;
            return { kind, capturedAt, contentType: file.mimetype,
                sizeBytes: file.buffer.length, sha256: sha256(file.buffer),
                objectKey: null, fileIndex, buffer: file.buffer };
        });
        if (usedFiles.size !== files.length || totalBytes > MAX_MANIFEST_BYTES) throw evidenceError('EVIDENCE_INVALID');
        const fingerprintItems = normalized.map(({ kind, note, capturedAt, contentType, sizeBytes, sha256: hash }) => ({
            kind, ...(note === undefined ? {} : { note }), ...(capturedAt ? { capturedAt: capturedAt.toISOString() } : {}),
            ...(contentType ? { contentType, sizeBytes, sha256: hash } : {}),
        }));
        const manifestHash = sha256(Buffer.from(JSON.stringify(fingerprintItems), 'utf8'));
        return { items: normalized, fingerprintItems, manifestHash, totalBytes };
    }

    async prepareObjects(normalized, { reservationId }) {
        const prepared = normalized.items.map((item) => ({ ...item }));
        const media = prepared.filter((item) => item.buffer);
        if (!media.length) return { ...normalized, items: prepared, reservationId, objectKeys: [] };
        if (!this.storage?.stage || !this.storage?.finalize) {
            throw evidenceError('EVIDENCE_STORAGE_UNAVAILABLE', 503);
        }
        const objectKeys = [];
        for (const item of media) {
            const stagingKey = `delivery-evidence/staging/${reservationId}/${crypto.randomUUID()}`;
            const objectKey = `delivery-evidence/objects/${crypto.randomUUID()}`;
            try {
                await this.storage.stage({ stagingKey, buffer: item.buffer, contentType: item.contentType,
                    sha256: item.sha256, reservationId });
                await this.storage.finalize({ stagingKey, objectKey, sizeBytes: item.sizeBytes,
                    contentType: item.contentType, sha256: item.sha256, reservationId });
            } catch {
                throw evidenceError('EVIDENCE_STORAGE_UNAVAILABLE', 503);
            }
            item.objectKey = objectKey;
            item.buffer = null;
            objectKeys.push(objectKey);
        }
        return { ...normalized, items: prepared, reservationId, objectKeys };
    }

    async markReferenced(prepared) {
        if (!prepared?.objectKeys?.length || !this.storage?.markReferenced) return;
        await Promise.all(prepared.objectKeys.map((objectKey) => this.storage.markReferenced({
            objectKey, reservationId: prepared.reservationId,
        })));
    }

    async persistForAttempt(tx, { attemptId, task, evidence }) {
        const rows = [];
        for (const item of evidence?.items ?? []) {
            const row = await this.repository.insertEvidence(tx, {
                attemptId, taskId: task.id, businessId: task.business_id,
                kind: item.kind, contentType: item.contentType, sizeBytes: item.sizeBytes,
                sha256: item.sha256, objectKey: item.objectKey, note: item.note,
                capturedAt: item.capturedAt ?? this.clock(),
            });
            rows.push(row);
            await this.repository.insertEvidenceAccessAudit(tx, {
                evidenceId: row.id, businessId: task.business_id,
                actorSubjectType: 'INTERNAL_USER', actorUserId: task.executionActorUserId,
                action: 'SUBMIT', outcome: 'ALLOWED', correlationId: task.correlationId,
            });
        }
        if (task.terminalAt) {
            const retainUntil = new Date(new Date(task.terminalAt).getTime() + 180 * 24 * 60 * 60 * 1000);
            for (const row of rows) await this.repository.insertEvidenceRetention(tx, {
                evidenceId: row.id, retainUntil,
            });
        }
        return rows;
    }

    async getActorEvidence({ evidenceId, actorUserId, auditContext = {} }) {
        if (!UUID_PATTERN.test(String(evidenceId)) || !actorUserId) throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        const result = await this.boundary.execute(async (tx) => {
            const row = await this.repository.findEvidenceAccessContext(tx, evidenceId);
            if (!row) return { denied: true };
            let allowed = false;
            try {
                if (row.actor_subject_type === 'INTERNAL_USER' && row.actor_user_id === actorUserId
                    && row.assignment_status === 'ACCEPTED') {
                    await this.authorizationService.assignedActorTaskExecution(tx, {
                        task: { id: row.task_id, business_id: row.business_id, status: row.task_status },
                        assignment: { id: row.assignment_id, task_id: row.task_id,
                            business_id: row.business_id, status: row.assignment_status,
                            actor_subject_type: row.actor_subject_type, actor_user_id: row.actor_user_id,
                            provider_subject_id: row.provider_subject_id },
                        actor: { type: 'INTERNAL_USER', userId: actorUserId }, allowFailedTask: true,
                    });
                    allowed = true;
                }
            } catch { allowed = false; }
            await this.repository.insertEvidenceAccessAudit(tx, {
                evidenceId: row.id, businessId: row.business_id,
                actorSubjectType: 'INTERNAL_USER', actorUserId,
                action: 'READ', outcome: allowed ? 'ALLOWED' : 'DENIED', ...auditContext,
            });
            return allowed ? { row } : { denied: true };
        });
        if (result.denied) throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        return this.createReadResponse(result.row, { type: 'ACTOR', actorUserId });
    }

    async getSellerEvidence({ evidenceId, businessId, actorUserId, auditContext = {} }) {
        if (!UUID_PATTERN.test(String(evidenceId)) || !businessId || !actorUserId) {
            throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        }
        const result = await this.boundary.execute(async (tx) => {
            const row = await this.repository.findEvidenceAccessContext(tx, evidenceId);
            if (!row) return { denied: true };
            let allowed = false;
            try {
                if (row.business_id === businessId) {
                    await this.authorizationService.sellerManagementIntervention(tx, {
                        businessId, userId: actorUserId,
                        task: { id: row.task_id, business_id: row.business_id }, allowedRoles: ['OWNER'],
                    });
                    allowed = true;
                }
            } catch { allowed = false; }
            await this.repository.insertEvidenceAccessAudit(tx, {
                evidenceId: row.id, businessId: row.business_id,
                actorSubjectType: 'INTERNAL_USER', actorUserId,
                action: 'READ', outcome: allowed ? 'ALLOWED' : 'DENIED', ...auditContext,
            });
            return allowed ? { row } : { denied: true };
        });
        if (result.denied) throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        return this.createReadResponse(result.row, { type: 'SELLER', actorUserId, businessId });
    }

    async getGovernedAdminEvidence({ evidenceId, adminUserId, team, module, permission, auditContext = {} }) {
        if (!UUID_PATTERN.test(String(evidenceId)) || !adminUserId
            || team !== 'FULFILLMENT_AND_LOGISTICS' || module !== 'logistics' || permission !== 'logistics.view') {
            throw evidenceError('EVIDENCE_ACCESS_DENIED', 403);
        }
        const result = await this.boundary.execute(async (tx) => {
            const assignment = await this.repository.findGovernedAdminAssignment(tx, adminUserId);
            if (!assignment || assignment.team !== team) throw evidenceError('EVIDENCE_ACCESS_DENIED', 403);
            const row = await this.repository.findEvidenceAccessContext(tx, evidenceId);
            if (!row) return { denied: true };
            await this.repository.insertEvidenceAccessAudit(tx, {
                evidenceId: row.id, businessId: row.business_id,
                actorSubjectType: 'GOVERNED_ADMIN', actorUserId: adminUserId,
                action: 'READ', outcome: 'ALLOWED', ...auditContext,
            });
            return { row };
        });
        if (result.denied) throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        return this.createReadResponse(result.row, { type: 'ADMIN', actorUserId: adminUserId,
            businessId: result.row.business_id });
    }

    async redeemReadToken({ token, principal, auditContext = {} }) {
        if (!this.redis?.getdel) throw evidenceError('EVIDENCE_ACCESS_UNAVAILABLE', 503);
        const tokenHash = sha256(Buffer.from(String(token ?? ''), 'utf8'));
        let grant;
        try {
            const serialized = await this.redis.getdel(`delivery_evidence_retrieval:${tokenHash}`);
            grant = serialized ? JSON.parse(serialized) : null;
        } catch { throw evidenceError('EVIDENCE_ACCESS_UNAVAILABLE', 503); }
        if (!grant || grant.expiresAt <= this.clock().getTime()
            || grant.type !== principal.type || grant.actorUserId !== principal.actorUserId
            || (principal.type === 'SELLER' && (grant.businessId ?? null) !== (principal.businessId ?? null))) {
            throw evidenceError('EVIDENCE_ACCESS_DENIED', 404);
        }
        const authorized = await this.boundary.execute(async (tx) => {
            const row = await this.repository.findEvidenceAccessContext(tx, grant.evidenceId);
            if (!row) return null;
            let allowed = false;
            try {
                if (principal.type === 'SELLER' && row.business_id === principal.businessId) {
                    await this.authorizationService.sellerManagementIntervention(tx, {
                        businessId: principal.businessId, userId: principal.actorUserId,
                        task: { id: row.task_id, business_id: row.business_id }, allowedRoles: ['OWNER'],
                    });
                    allowed = true;
                } else if (principal.type === 'ADMIN'
                    && principal.team === 'FULFILLMENT_AND_LOGISTICS'
                    && principal.module === 'logistics' && principal.permission === 'logistics.view'
                    && grant.businessId === row.business_id) {
                    const assignment = await this.repository.findGovernedAdminAssignment(tx, principal.actorUserId);
                    allowed = Boolean(assignment && assignment.team === principal.team);
                } else if (principal.type === 'ACTOR'
                    && row.actor_subject_type === 'INTERNAL_USER'
                    && row.actor_user_id === principal.actorUserId
                    && row.assignment_status === 'ACCEPTED') {
                    await this.authorizationService.assignedActorTaskExecution(tx, {
                        task: { id: row.task_id, business_id: row.business_id, status: row.task_status },
                        assignment: { id: row.assignment_id, task_id: row.task_id,
                            business_id: row.business_id, status: row.assignment_status,
                            actor_subject_type: row.actor_subject_type, actor_user_id: row.actor_user_id,
                            provider_subject_id: row.provider_subject_id },
                        actor: { type: 'INTERNAL_USER', userId: principal.actorUserId }, allowFailedTask: true,
                    });
                    allowed = true;
                }
            } catch { allowed = false; }
            await this.repository.insertEvidenceAccessAudit(tx, {
                evidenceId: row.id, businessId: row.business_id,
                actorSubjectType: principal.type === 'ADMIN' ? 'GOVERNED_ADMIN' : 'INTERNAL_USER',
                actorUserId: principal.actorUserId,
                action: 'READ', outcome: allowed ? 'ALLOWED' : 'DENIED', ...auditContext,
            });
            return allowed ? row : null;
        });
        if (!authorized?.object_key) throw evidenceError('EVIDENCE_NOT_FOUND', 404);
        if (!this.storage?.download) throw evidenceError('EVIDENCE_STORAGE_UNAVAILABLE', 503);
        let result;
        try { result = await this.storage.download(authorized.object_key); }
        catch { throw evidenceError('EVIDENCE_STORAGE_UNAVAILABLE', 503); }
        const buffer = Buffer.isBuffer(result?.Body) ? result.Body
            : Buffer.from(result?.Body ?? []);
        return { evidenceId: authorized.id, contentType: authorized.content_type, buffer };
    }

    async buyerEvidenceSummary({ orderId, buyerUserId, auditContext = {} }) {
        const rows = await this.boundary.execute(async (tx) => {
            const summary = await this.repository.listBuyerEvidenceSummary(tx, orderId, buyerUserId);
            for (const row of summary) {
                await this.repository.insertEvidenceAccessAudit(tx, {
                    evidenceId: row.id, businessId: row.business_id,
                    actorSubjectType: 'INTERNAL_USER', actorUserId: buyerUserId,
                    action: 'READ', outcome: 'ALLOWED', ...auditContext,
                });
            }
            return summary;
        });
        return rows.map((row) => ({ evidenceId: row.id, taskId: row.task_id,
            attemptNumber: Number(row.attempt_number), outcome: row.outcome,
            kind: row.kind, contentType: row.content_type, sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
            capturedAt: row.captured_at }));
    }

    async createReadResponse(row, principal) {
        const safe = { id: row.id, kind: row.kind, contentType: row.content_type,
            sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
            sha256: row.sha256, capturedAt: row.captured_at,
            ...(row.kind === 'NOTE' ? { note: row.note } : {}) };
        if (row.kind === 'NOTE') return safe;
        const token = crypto.randomBytes(32).toString('base64url');
        const grant = {
            evidenceId: row.id, type: principal.type, actorUserId: principal.actorUserId,
            businessId: principal.businessId ?? null, expiresAt: this.clock().getTime() + 60_000,
        };
        if (!this.redis?.setex) throw evidenceError('EVIDENCE_ACCESS_UNAVAILABLE', 503);
        try {
            await this.redis.setex(`delivery_evidence_retrieval:${sha256(Buffer.from(token, 'utf8'))}`,
                60, JSON.stringify(grant));
        } catch { throw evidenceError('EVIDENCE_ACCESS_UNAVAILABLE', 503); }
        safe.retrievalToken = token;
        safe.retrievalTokenExpiresInSeconds = 60;
        return safe;
    }
}

module.exports = { DeliveryEvidenceService, deliveryEvidenceError: evidenceError };
