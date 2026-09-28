'use strict';

const crypto = require('crypto');
const { createSensitiveDataCipher } = require('../utils/secureData.cjs');

class StoreHubRegistrationError extends Error {
    constructor(message, status = 500) {
        super(message);
        this.status = status;
    }
}

const BUSINESS_TYPES = new Set(['SOLE_PROPRIETOR', 'PARTNERSHIP', 'CORPORATION', 'COOPERATIVE', 'OTHER']);
const DOCUMENT_TYPES = new Set([
    'GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK','SELFIE_LIVENESS','BUSINESS_REGISTRATION',
    'TAX_DOCUMENT','PROOF_OF_ADDRESS','AUTHORIZATION_DOCUMENT','ADDITIONAL_COMPLIANCE',
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireUuid(value,label) {
    if (!UUID_PATTERN.test(String(value??''))) throw new StoreHubRegistrationError(`A valid ${label} is required.`,400);
    return String(value);
}

function clean(value, maxLength) {
    const result = String(value ?? '').trim();
    return result ? result.slice(0, maxLength) : null;
}

function validateRegistration(body) {
    const businessType = String(body?.businessType ?? '').trim().toUpperCase().replace(/[ /-]+/g, '_');
    if (!BUSINESS_TYPES.has(businessType)) throw new StoreHubRegistrationError('Select a supported business type.', 400);
    const fields = {
        displayName: clean(body?.storeBrandName, 180),
        legalName: clean(body?.legalBusinessName, 180),
        businessType,
        address: clean(body?.businessAddress, 240),
        barangay: clean(body?.barangay, 120),
        city: clean(body?.city, 120),
        region: clean(body?.region, 120),
        postalCode: clean(body?.postalCode, 20),
        country: clean(body?.country, 120),
        contactNumber: clean(body?.businessContactNumber, 40),
        businessEmail: clean(body?.businessEmail, 254),
        website: clean(body?.websiteSocial, 240),
    };
    for (const [key, label] of Object.entries({
        displayName: 'Store name', legalName: 'Legal business name', address: 'Business address',
        barangay: 'Barangay', city: 'City', region: 'Region', postalCode: 'Postal code',
        country: 'Country', contactNumber: 'Business contact number',
    })) {
        if (!fields[key]) throw new StoreHubRegistrationError(`${label} is required.`, 400);
    }
    if (fields.city.toLowerCase() !== 'davao city' || fields.region.toLowerCase() !== 'davao del sur'
        || fields.country.toLowerCase() !== 'philippines') {
        throw new StoreHubRegistrationError('TrustNest business registration is currently limited to Davao City, Davao del Sur, Philippines.', 400);
    }
    if (fields.businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.businessEmail)) {
        throw new StoreHubRegistrationError('Enter a valid business email address.', 400);
    }
    return fields;
}

function publicResult(row, replayed = false) {
    return {
        registrationId: row.registration_id ?? row.id,
        businessId: row.business_id,
        managerRelationshipId: row.manager_relationship_id ?? null,
        businessName: row.display_name ?? null,
        businessVerificationStatus: row.verification_status ?? row.status,
        accessMode: 'SETUP_ONLY',
        replayed,
    };
}

function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? '').trim());
}

function hasExpectedSignature(mimeType, buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
    const mime = String(mimeType ?? '').toLowerCase();
    if (mime === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (mime === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (mime === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    if (mime === 'image/webp') return buffer.subarray(0,4).toString('ascii') === 'RIFF'
        && buffer.subarray(8,12).toString('ascii') === 'WEBP';
    return false;
}

function safeRegistration(row) {
    if (!row) return null;
    const visible = [
        'id','business_id','registrant_id','status','reviewed_by','reviewed_at','review_reason',
        'legal_owner_name','legal_owner_email','legal_owner_phone','legal_owner_email_verified_at',
        'government_id_type','registration_type','tax_not_applicable','proof_of_address_type',
        'display_name','legal_name','business_type','business_address','barangay','business_city',
        'business_region','postal_code','business_country','business_contact_number','business_email',
        'business_verification_status','business_status','registrant_name','registrant_email',
    ];
    return Object.fromEntries(visible.filter((key)=>Object.hasOwn(row,key)).map((key)=>[key,row[key]]));
}

class StoreHubRegistrationService {
    constructor({ repository, uuid, uploadSensitiveFile, downloadSensitiveFile, deleteSensitiveFile,
        sensitiveDataKey, authService, securityLogger }) {
        this.repository = repository;
        this.uuid = uuid;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.deleteSensitiveFile = deleteSensitiveFile;
        this.cipher = createSensitiveDataCipher(sensitiveDataKey || process.env.SENSITIVE_DATA_ENCRYPTION_KEY || process.env.JWT_SECRET || 'trustnest-store-hub-development-key');
        this.authService = authService;
        this.securityLogger = securityLogger;
    }

    async register({ userId, body, idempotencyKey, requestId = null }) {
        if (!/^[A-Za-z0-9._:-]{8,128}$/.test(String(idempotencyKey ?? ''))) {
            throw new StoreHubRegistrationError('A valid Idempotency-Key header is required.', 400);
        }
        const input = validateRegistration(body);
        const requestHash = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
        return this.repository.withTransaction(async (client) => {
            const user = await this.repository.lockRegistrantsIdentity(userId, client);
            if (!user || user.deleted_at) throw new StoreHubRegistrationError('The registrant account is unavailable.', 403);
            if (!user.email_verified_at && String(user.email_verification_status ?? '').toUpperCase() !== 'VERIFIED') {
                throw new StoreHubRegistrationError('Verify your TrustNest account email before registering a business.', 403);
            }

            const prior = await this.repository.findByIdempotency(userId, idempotencyKey, client);
            if (prior) {
                if (prior.request_hash !== requestHash) {
                    throw new StoreHubRegistrationError('This Idempotency-Key was already used for different registration details.', 409);
                }
                return publicResult({
                    ...prior,
                    registration_id: prior.id,
                    manager_relationship_id: prior.manager_relationship_id,
                }, true);
            }
            if (await this.repository.hasActiveRelationship(userId, client)) {
                throw new StoreHubRegistrationError('This account already has an active Store Hub business relationship.', 409);
            }

            const businessId = this.uuid();
            const registrationId = this.uuid();
            const relationshipId = this.uuid();
            const business = await this.repository.createPendingBusiness({
                businessId,
                ...input,
            }, client);
            const manager = await this.repository.createInitialManager({
                relationshipId,
                businessId,
                userId,
                email: user.email,
            }, client);
            const registration = await this.repository.createRegistration({
                registrationId,
                businessId,
                registrantId: userId,
                idempotencyKey,
                requestHash,
            }, client);
            await this.repository.writeAudit({
                businessId,
                actorId: userId,
                action: 'BUSINESS_REGISTRATION_CREATED',
                targetType: 'BUSINESS_REGISTRATION',
                targetId: registrationId,
                reason: 'Initial business registration',
                requestId,
                metadata: { status: registration.status, managerRelationshipId: manager.id },
            }, client);

            return publicResult({
                registration_id: registration.id,
                business_id: business.id,
                manager_relationship_id: manager.id,
                display_name: business.display_name,
                verification_status: business.verification_status,
            });
        });
    }

    async saveLegalDetails({ businessId,userId,body,requestId }) {
        const legalOwnerName = clean(body?.legalOwnerName,180);
        const legalOwnerEmail = clean(body?.legalOwnerEmail,254)?.toLowerCase();
        const legalOwnerPhone = clean(body?.legalOwnerPhone,40);
        const governmentIdType = clean(body?.governmentIdType,60)?.toUpperCase();
        const governmentIdNumber = clean(body?.governmentIdNumber,100);
        const registrationType = clean(body?.registrationType,60)?.toUpperCase();
        const registrationNumber = clean(body?.registrationNumber,100);
        const taxIdentificationNumber = clean(body?.taxIdentificationNumber,100);
        const taxNotApplicable = body?.taxNotApplicable === true;
        const proofOfAddressType = clean(body?.proofOfAddressType,100);
        if (!legalOwnerName || !validEmail(legalOwnerEmail) || !legalOwnerPhone
            || !governmentIdType || !governmentIdNumber || !BUSINESS_TYPES.has(registrationType) || !proofOfAddressType
            || (!taxNotApplicable && !taxIdentificationNumber)
            || (registrationType !== 'SOLE_PROPRIETOR' && !registrationNumber)) {
            throw new StoreHubRegistrationError('Complete the legal owner, government ID, registration, tax, and proof-of-address details.',400);
        }
        return this.repository.withTransaction(async (client) => {
            const registration = await this.repository.findBusinessAndManagerForUpdate(businessId,userId,client);
            if (!registration) throw new StoreHubRegistrationError('The Manager registration was not found.',404);
            if (String(registration.business_type).toUpperCase() !== registrationType) throw new StoreHubRegistrationError('The legal registration type must match the type declared when the business was registered.',400);
            if (!['PENDING','NEEDS_RESUBMISSION'].includes(registration.registration_status)) {
                throw new StoreHubRegistrationError('Legal details cannot be changed after the registration enters review.',409);
            }
            const saved = await this.repository.updateLegalDetails(businessId,{
                legalOwnerName,legalOwnerEmail,legalOwnerPhone,governmentIdType,
                governmentIdNumberEncrypted:this.cipher.encrypt(governmentIdNumber),registrationType,
                registrationNumberEncrypted:this.cipher.encrypt(registrationNumber),
                taxIdentificationNumberEncrypted:taxNotApplicable?null:this.cipher.encrypt(taxIdentificationNumber),
                taxNotApplicable,proofOfAddressType,
            },client);
            if (!saved) throw new StoreHubRegistrationError('Legal details could not be saved.',409);
            if (String(saved.legal_owner_email).toLowerCase() === legalOwnerEmail) {
                await this.repository.revokeOwnerVerificationTokens(businessId,client);
                // Updating the same address preserves its existing verified timestamp.
                if (registration.legal_owner_email?.toLowerCase() !== legalOwnerEmail) {
                    await client.query('UPDATE store_hub_business_registrations SET legal_owner_email_verified_at=NULL WHERE business_id=$1',[businessId]);
                }
            }
            await this.repository.writeAudit({businessId,actorId:userId,action:'BUSINESS_LEGAL_DETAILS_SAVED',targetType:'BUSINESS_REGISTRATION',targetId:registration.registration_id,reason:'Manager saved legal verification details',requestId,metadata:{}},client);
            return safeRegistration(saved);
        });
    }

    async getManagerRegistration({businessId,userId}) {
        const row = await this.repository.getManagerRegistration(businessId,userId);
        if (!row) throw new StoreHubRegistrationError('The Manager registration was not found.',404);
        const docs = await this.repository.listVerificationDocuments(businessId);
        return { registration:safeRegistration(row), documents:docs };
    }

    async sendOwnerVerification({businessId,userId,requestId}) {
        const registration = await this.repository.getManagerRegistration(businessId,userId);
        if (!registration || !['PENDING','NEEDS_RESUBMISSION'].includes(registration.status)) {
            throw new StoreHubRegistrationError('Owner email verification is unavailable for this registration.',409);
        }
        if (!registration.legal_owner_email || !this.authService?.sendStoreHubOwnerVerificationLink) {
            throw new StoreHubRegistrationError('Save the legal owner email before requesting verification.',409);
        }
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        await this.repository.withTransaction(async (client) => {
            await this.repository.findBusinessAndManagerForUpdate(businessId,userId,client);
            await this.repository.revokeOwnerVerificationTokens(businessId,client);
            await this.repository.insertOwnerVerificationToken({id:this.uuid(),businessId,email:registration.legal_owner_email,
                tokenHash,createdBy:userId,expiresAt:new Date(Date.now()+24*60*60*1000)},client);
            await this.repository.writeAudit({businessId,actorId:userId,action:'LEGAL_OWNER_EMAIL_VERIFICATION_REQUESTED',targetType:'BUSINESS_REGISTRATION',targetId:registration.id,reason:'Owner contact verification link issued',requestId,metadata:{}},client);
        });
        try {
            const result = await this.authService.sendStoreHubOwnerVerificationLink({email:registration.legal_owner_email,token:rawToken,businessName:registration.display_name});
            if (result?.provider === 'console') throw new Error('Email delivery is not configured');
        } catch {
            await this.repository.withTransaction((client)=>this.repository.revokeOwnerVerificationTokens(businessId,client));
            throw new StoreHubRegistrationError('Owner email verification could not be delivered. Configure production email delivery and retry.',503);
        }
        return {sent:true,expiresInSeconds:86400};
    }

    async confirmOwnerEmail(token,requestId=null) {
        const raw = String(token ?? '').trim();
        if (raw.length < 32 || raw.length > 128) throw new StoreHubRegistrationError('This verification link is invalid or expired.',400);
        const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
        return this.repository.withTransaction(async (client) => {
            const record = await this.repository.findOwnerVerificationToken(tokenHash,client);
            if (!record || record.legal_owner_email.toLowerCase() !== record.email.toLowerCase()) {
                throw new StoreHubRegistrationError('This verification link is invalid or expired.',400);
            }
            if (!await this.repository.consumeOwnerVerificationToken(record.id,record.business_id,client)) {
                throw new StoreHubRegistrationError('This verification link is invalid or expired.',400);
            }
            await this.repository.setOwnerEmailVerified(record.business_id,record.email,client);
            await this.repository.writeAudit({businessId:record.business_id,actorId:null,action:'LEGAL_OWNER_EMAIL_VERIFIED',targetType:'BUSINESS_REGISTRATION',targetId:record.business_id,reason:'Legal owner verified control of recorded email',requestId,metadata:{}},client);
            return {verified:true,businessName:null};
        });
    }

    async uploadDocument({businessId,userId,file,documentType,requestId}) {
        const type = String(documentType ?? '').trim().toUpperCase();
        if (!DOCUMENT_TYPES.has(type)) throw new StoreHubRegistrationError('Unsupported verification document type.',400);
        if (!file || !Buffer.isBuffer(file.buffer) || file.size < 1 || file.size > 12*1024*1024
            || !['application/pdf','image/jpeg','image/png','image/webp'].includes(String(file.mimetype).toLowerCase())
            || !hasExpectedSignature(file.mimetype,file.buffer)) {
            throw new StoreHubRegistrationError('Upload a valid PDF, JPEG, PNG, or WebP document up to 12 MiB.',400);
        }
        if (!this.uploadSensitiveFile) throw new StoreHubRegistrationError('Private document storage is unavailable.',503);
        const registration = await this.repository.getManagerRegistration(businessId,userId);
        if (!registration || !['PENDING','NEEDS_RESUBMISSION'].includes(registration.status)) throw new StoreHubRegistrationError('Documents cannot be changed after review begins.',409);
        const id=this.uuid();
        const storageKey=`store-hub-verification/${businessId}/${id}`;
        try { await this.uploadSensitiveFile(file.buffer,file.mimetype,storageKey); }
        catch { throw new StoreHubRegistrationError('Secure document storage is unavailable. Please retry later.',503); }
        try {
            return await this.repository.withTransaction(async(client)=>{
                const current=await this.repository.findBusinessAndManagerForUpdate(businessId,userId,client);
                if (!current || !['PENDING','NEEDS_RESUBMISSION'].includes(current.registration_status)) throw new StoreHubRegistrationError('Documents cannot be changed after review begins.',409);
                const doc=await this.repository.insertVerificationDocument({id,businessId,uploadedBy:userId,documentType:type,storageKey,
                    fileName:clean(file.originalname,180)??'verification-document',fileSize:file.size,mimeType:file.mimetype},client);
                await this.repository.writeAudit({businessId,actorId:userId,action:'BUSINESS_VERIFICATION_DOCUMENT_UPLOADED',targetType:'VERIFICATION_DOCUMENT',targetId:id,reason:'Business verification document uploaded',requestId,metadata:{documentType:type,mimeType:file.mimetype,fileSize:file.size}},client);
                return doc;
            });
        } catch(error) {
            if (this.deleteSensitiveFile) await this.deleteSensitiveFile(storageKey).catch(()=>{});
            throw error;
        }
    }

    async submitForReview({businessId,userId,requestId}) {
        return this.repository.withTransaction(async(client)=>{
            const registration=await this.repository.findBusinessAndManagerForUpdate(businessId,userId,client);
            if (!registration) throw new StoreHubRegistrationError('The Manager registration was not found.',404);
            if (!['PENDING','NEEDS_RESUBMISSION'].includes(registration.registration_status)) {
                if (registration.registration_status==='SUBMITTED' || registration.registration_status==='UNDER_REVIEW') return {status:registration.registration_status,replayed:true};
                throw new StoreHubRegistrationError('This registration cannot be submitted in its current state.',409);
            }
            const docs=await this.repository.findDocumentRequirements(businessId,client);
            if (!registration.legal_owner_name || !registration.legal_owner_email || !registration.legal_owner_email_verified_at
                || !registration.government_id_number_encrypted || !registration.proof_of_address_type
                || (!registration.tax_not_applicable && !registration.tax_identification_number_encrypted)
                || (registration.registration_type!=='SOLE_PROPRIETOR' && !registration.registration_number_encrypted)
                || !docs.get('GOVERNMENT_ID_FRONT') || !docs.get('PROOF_OF_ADDRESS')
                || (registration.registration_type!=='SOLE_PROPRIETOR' && !docs.get('BUSINESS_REGISTRATION'))) {
                throw new StoreHubRegistrationError('Verify the legal owner email and provide government ID, proof of address, and business registration evidence before submission.',409);
            }
            await this.repository.markRegistrationSubmitted(businessId,client);
            await this.repository.writeAudit({businessId,actorId:userId,action:'BUSINESS_VERIFICATION_SUBMITTED',targetType:'BUSINESS_REGISTRATION',targetId:registration.registration_id,reason:'Manager submitted the business registration for review',requestId,metadata:{}},client);
            return {status:'SUBMITTED',replayed:false};
        });
    }

    async listAdminRegistrations(status) {
        return this.repository.listRegistrationsForAdmin(status);
    }

    async listRecoveryCases(status) {
        return this.repository.listRecoveryCases(status);
    }

    async getAdminRegistration(businessId) {
        const registration=await this.repository.getRegistrationForAdmin(businessId);
        if (!registration) throw new StoreHubRegistrationError('Business registration not found.',404);
        return {registration:safeRegistration(registration),documents:await this.repository.listVerificationDocuments(businessId)};
    }

    async getAdminDocument(businessId,documentId) {
        const document=await this.repository.findAdminDocument(businessId,documentId);
        if (!document) throw new StoreHubRegistrationError('Verification document not found.',404);
        if (!this.downloadSensitiveFile) throw new StoreHubRegistrationError('Private document storage is unavailable.',503);
        return {...document,content:await this.downloadSensitiveFile(document.storage_key)};
    }

    async reviewRegistration({businessId,adminId,status,reason,requestId}) {
        const normalized=String(status??'').toUpperCase();
        if (!['UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'].includes(normalized)) throw new StoreHubRegistrationError('Invalid verification decision.',400);
        if (['REJECTED','NEEDS_RESUBMISSION','SUSPENDED'].includes(normalized) && !String(reason??'').trim()) throw new StoreHubRegistrationError('A reason is required for this decision.',400);
        return this.repository.withTransaction(async(client)=>{
            const registration=await this.repository.getRegistrationForAdmin(businessId,client,true);
            if (!registration) throw new StoreHubRegistrationError('Business registration not found.',404);
            if (!['SUBMITTED','UNDER_REVIEW'].includes(registration.status)) throw new StoreHubRegistrationError('Only submitted registrations may be reviewed.',409);
            if (normalized==='VERIFIED') {
                const docs=await this.repository.findDocumentRequirements(businessId,client);
                if (!registration.legal_owner_name || !registration.legal_owner_email || !registration.legal_owner_phone
                    || !registration.legal_owner_email_verified_at || !registration.government_id_number_encrypted
                    || !registration.proof_of_address_type
                    || (!registration.tax_not_applicable && !registration.tax_identification_number_encrypted)
                    || (registration.registration_type!=='SOLE_PROPRIETOR' && !registration.registration_number_encrypted)
                    || !docs.get('GOVERNMENT_ID_FRONT') || !docs.get('PROOF_OF_ADDRESS')
                    || (registration.registration_type!=='SOLE_PROPRIETOR' && !docs.get('BUSINESS_REGISTRATION'))) {
                    throw new StoreHubRegistrationError('Required owner verification or evidence is missing.',409);
                }
            }
            const reviewed=await this.repository.reviewRegistration({businessId,status:normalized,adminId,reason:String(reason??'').trim()||null},client);
            if (normalized==='UNDER_REVIEW') await this.repository.markDocumentsForReview(businessId,client);
            if (['REJECTED','SUSPENDED'].includes(normalized)) {
                const invalidated=await client.query(
                    `UPDATE store_hub_setup_invitations
                        SET status='REVOKED',revoked_at=NOW(),updated_at=NOW()
                      WHERE business_id=$1 AND status='PENDING'
                      RETURNING id,email,account_type`,[businessId]);
                for (const invitation of invalidated.rows) {
                    await this.repository.writeAudit({businessId,actorId:adminId,action:'WORKFORCE_INVITATION_REVOKED',targetType:'INVITATION',targetId:invitation.id,reason:`Business ${normalized.toLowerCase()}`,requestId,metadata:{email:invitation.email,accountType:invitation.account_type}},client);
                }
            }
            await this.repository.writeAudit({businessId,actorId:adminId,action:`BUSINESS_VERIFICATION_${normalized}`,targetType:'BUSINESS_REGISTRATION',targetId:reviewed.id,reason:String(reason??'').trim()||`Admin set status to ${normalized}`,requestId,metadata:{}},client);
            return safeRegistration(reviewed);
        });
    }

    async issueOwnerRecoveryCode({businessId,adminId,requestId}) {
        const issued=await this.repository.withTransaction(async(client)=>{
            const registration=await this.repository.getRegistrationForAdmin(businessId,client,true);
            if (!registration || registration.status!=='VERIFIED' || !registration.legal_owner_email_verified_at) {
                throw new StoreHubRegistrationError('A recovery code can be sent only to the verified legal Owner of an approved business.',409);
            }
            await this.repository.revokeRecoveryCredentials(businessId,client);
            const existing=await client.query('SELECT COALESCE(MAX(code_version),0)::int AS version FROM business_manager_recovery_credentials WHERE business_id=$1',[businessId]);
            const code=crypto.randomBytes(24).toString('base64url');
            const codeHash=crypto.createHash('sha256').update(code).digest('hex');
            const credential=await this.repository.createRecoveryCredential({id:this.uuid(),businessId,codeHash,codeVersion:existing.rows[0].version+1,expiresAt:new Date(Date.now()+365*24*60*60*1000)},client);
            await this.repository.writeAudit({businessId,actorId:adminId,action:'MANAGER_RECOVERY_CODE_ISSUED',targetType:'MANAGER_RECOVERY_CREDENTIAL',targetId:credential.id,reason:'Recovery code issued to verified legal Owner contact',requestId,metadata:{codeVersion:credential.code_version,expiresAt:credential.expires_at}},client);
            return {code,email:registration.legal_owner_email,businessName:registration.display_name,credentialId:credential.id};
        });
        try {
            const result=await this.authService.sendStoreHubOwnerRecoveryCode({email:issued.email,code:issued.code,businessName:issued.businessName});
            if (result?.provider==='console') throw new Error('Email delivery is not configured');
        } catch {
            await this.repository.withTransaction(async(client)=>{
                await client.query('UPDATE business_manager_recovery_credentials SET revoked_at=NOW() WHERE id=$1 AND consumed_at IS NULL',[issued.credentialId]);
                await this.repository.writeAudit({businessId,actorId:adminId,action:'MANAGER_RECOVERY_CODE_DELIVERY_FAILED',targetType:'MANAGER_RECOVERY_CREDENTIAL',targetId:issued.credentialId,reason:'Owner email delivery failed; credential revoked',requestId,metadata:{}},client);
            });
            throw new StoreHubRegistrationError('The recovery code could not be delivered; it was revoked. Retry after email delivery is available.',503);
        }
        return {sent:true};
    }

    async openOwnerCodeRecoveryCase({businessId,requestedManagerUserId,requestedManagerEmail,code,requestId}) {
        if (requestedManagerUserId) requireUuid(requestedManagerUserId,'replacement Manager account');
        const replacementEmail=clean(requestedManagerEmail,254)?.toLowerCase();
        if (!requestedManagerUserId && !validEmail(replacementEmail)) throw new StoreHubRegistrationError('Recovery request could not be accepted.',400);
        const cleanCode=String(code??'').trim();
        if (cleanCode.length<24 || cleanCode.length>128) throw new StoreHubRegistrationError('Recovery request could not be accepted.',400);
        try {
            const result = await this.repository.withTransaction(async(client)=>{
                const business=await client.query(`SELECT b.id FROM businesses b JOIN store_hub_business_registrations r ON r.business_id=b.id
                    WHERE b.id=$1 AND b.verification_status='VERIFIED' AND b.status='ACTIVE' AND r.status='VERIFIED' FOR UPDATE OF b,r`,[businessId]);
                if (!business.rowCount) throw new StoreHubRegistrationError('Recovery request could not be accepted.',400);
                const codeHash=crypto.createHash('sha256').update(cleanCode).digest('hex');
                const credential=await this.repository.findRecoveryCredentialForUpdate(businessId,codeHash,client);
                if (!credential) {
                    await this.repository.recordRecoveryCodeFailure(businessId,client);
                    return { invalidCode: true };
                }
                const candidate=requestedManagerUserId
                    ? await this.repository.findEligibleReplacementManager(requestedManagerUserId,businessId,client)
                    : await this.repository.findEligibleReplacementManagerByEmail(replacementEmail,client);
                if (!candidate) throw new StoreHubRegistrationError('Recovery request could not be accepted.',400);
                await this.repository.consumeRecoveryCredential(credential.id,client);
                const opened=await this.repository.insertRecoveryCase({id:this.uuid(),businessId,requestedManagerUserId:candidate.id,authorizationPath:'OWNER_CODE',credentialId:credential.id,openedBy:null},client);
                await this.repository.writeAudit({businessId,actorId:null,action:'MANAGER_RECOVERY_CASE_OPENED',targetType:'MANAGER_RECOVERY_CASE',targetId:opened.id,reason:'Verified Owner recovery code opened an Admin review case',requestId,metadata:{authorizationPath:'OWNER_CODE'}},client);
                return {accepted:true,caseId:opened.id};
            });
            if (result.invalidCode) throw new StoreHubRegistrationError('Recovery request could not be accepted.',400);
            return result;
        } catch(error) {
            if (error.code==='23505') throw new StoreHubRegistrationError('A recovery case is already open or this recovery request was already used.',409);
            throw error;
        }
    }

    async openAdminVerifiedRecoveryCase({businessId,requestedManagerUserId,adminId,proofReference,requestId}) {
        requireUuid(requestedManagerUserId,'replacement Manager account');
        const proof=clean(proofReference,500);
        if (!proof) throw new StoreHubRegistrationError('Record the Admin verification case or evidence reference.',400);
        try {
            return await this.repository.withTransaction(async(client)=>{
                const registration=await this.repository.getRegistrationForAdmin(businessId,client,true);
                if (!registration || registration.status!=='VERIFIED') throw new StoreHubRegistrationError('Only approved businesses may request Manager recovery.',409);
                if (!await this.repository.findEligibleReplacementManager(requestedManagerUserId,businessId,client)) throw new StoreHubRegistrationError('The replacement Manager account must be an active, verified TrustNest account with no active Store Hub relationship.',409);
                const opened=await this.repository.insertRecoveryCase({id:this.uuid(),businessId,requestedManagerUserId,authorizationPath:'ADMIN_VERIFIED_OWNER',proofReference:proof,openedBy:adminId},client);
                await this.repository.writeAudit({businessId,actorId:adminId,action:'MANAGER_RECOVERY_CASE_OPENED',targetType:'MANAGER_RECOVERY_CASE',targetId:opened.id,reason:'Admin verified legal Owner proof after recovery code loss',requestId,metadata:{authorizationPath:'ADMIN_VERIFIED_OWNER',proofReference:proof}},client);
                return opened;
            });
        } catch(error) {
            if (error.code==='23505') throw new StoreHubRegistrationError('A recovery case is already open for this business.',409);
            throw error;
        }
    }

    async decideRecoveryCase({caseId,adminId,status,reason,requestId}) {
        const normalized=String(status??'').toUpperCase();
        const safeReason=clean(reason,1000);
        if (!['APPROVED','REJECTED'].includes(normalized) || !safeReason) throw new StoreHubRegistrationError('Choose an approval or rejection and provide a reason.',400);
        return this.repository.withTransaction(async(client)=>{
            const recovery=await this.repository.findRecoveryCaseForUpdate(caseId,client);
            if (!recovery || recovery.status!=='OPEN') throw new StoreHubRegistrationError('Open recovery case not found.',404);
            if (recovery.registration_status!=='VERIFIED' || recovery.verification_status!=='VERIFIED' || recovery.business_status!=='ACTIVE') throw new StoreHubRegistrationError('Business is not eligible for Manager transfer.',409);
            if (normalized==='REJECTED') {
                await client.query(`UPDATE store_hub_manager_recovery_cases SET status='REJECTED',decided_by=$2,decision_reason=$3,decided_at=NOW() WHERE id=$1`,[caseId,adminId,safeReason]);
                await this.repository.writeAudit({businessId:recovery.business_id,actorId:adminId,action:'MANAGER_RECOVERY_CASE_REJECTED',targetType:'MANAGER_RECOVERY_CASE',targetId:caseId,reason:safeReason,requestId,metadata:{}},client);
                return {status:'REJECTED'};
            }
            const active=await client.query(`SELECT user_id FROM business_memberships WHERE business_id=$1 AND authority_model='STORE_HUB' AND business_role='MANAGER' AND status='ACTIVE' FOR UPDATE`,[recovery.business_id]);
            const eligible=await this.repository.findEligibleReplacementManager(recovery.requested_manager_user_id,recovery.business_id,client);
            if (!eligible) throw new StoreHubRegistrationError('Replacement Manager is no longer eligible.',409);
            const oldManagerId=active.rows[0]?.user_id??null;
            if (oldManagerId) await this.repository.transferManager({businessId:recovery.business_id,oldUserId:oldManagerId,newUserId:recovery.requested_manager_user_id,caseId,adminId,reason:safeReason},client);
            else {
                const membership=await client.query(`INSERT INTO business_memberships (business_id,user_id,company_email,authority_model,business_role,status,joined_at)
                    VALUES ($1,$2,LOWER($3),'STORE_HUB','MANAGER','ACTIVE',NOW()) RETURNING id`,[recovery.business_id,eligible.id,eligible.email]);
                await client.query(`UPDATE store_hub_manager_recovery_cases SET status='APPROVED',decided_by=$2,decision_reason=$3,decided_at=NOW() WHERE id=$1`,[caseId,adminId,safeReason]);
                await client.query('UPDATE users SET auth_token_version=auth_token_version+1 WHERE id=$1',[eligible.id]);
                if (!membership.rowCount) throw new StoreHubRegistrationError('Manager transfer failed.',503);
            }
            await this.repository.writeAudit({businessId:recovery.business_id,actorId:adminId,action:'MANAGER_RECOVERY_TRANSFER_APPROVED',targetType:'MANAGER_RECOVERY_CASE',targetId:caseId,reason:safeReason,requestId,metadata:{previousManagerUserId:oldManagerId,replacementManagerUserId:recovery.requested_manager_user_id}},client);
            return {status:'APPROVED',businessId:recovery.business_id,replacementManagerUserId:recovery.requested_manager_user_id};
        });
    }
}

module.exports = { StoreHubRegistrationError, StoreHubRegistrationService, validateRegistration };
