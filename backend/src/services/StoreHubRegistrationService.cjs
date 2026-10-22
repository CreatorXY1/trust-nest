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

function validateRegistration(body, files = []) {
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
        designatedManagerName: clean(body?.designatedManagerName,120),
        designatedManagerEmail: clean(body?.designatedManagerEmail,254)?.toLowerCase(),
        designatedManagerPhone: clean(body?.designatedManagerPhone,40),
        legalOwnerName: clean(body?.legalOwnerName,180),
        legalOwnerEmail: clean(body?.legalOwnerEmail,254)?.toLowerCase(),
        legalOwnerPhone: clean(body?.legalOwnerPhone,40),
        governmentIdType: clean(body?.governmentIdType,60)?.toUpperCase(),
        governmentIdNumber: clean(body?.governmentIdNumber,100),
        registrationType: clean(body?.registrationType,60)?.toUpperCase().replace(/[ /-]+/g,'_'),
        registrationNumber: clean(body?.registrationNumber,100),
        taxIdentificationNumber: clean(body?.taxIdentificationNumber,100),
        taxNotApplicable: body?.taxNotApplicable === true || body?.taxNotApplicable === 'true',
        proofOfAddressType: clean(body?.proofOfAddressType,100),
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
    if (!fields.designatedManagerName || !validEmail(fields.designatedManagerEmail) || !fields.designatedManagerPhone) {
        throw new StoreHubRegistrationError('Provide the Owner-designated Manager name, email, and phone.',400);
    }
    if (!fields.legalOwnerName || !validEmail(fields.legalOwnerEmail) || !fields.legalOwnerPhone
        || !fields.governmentIdType || !fields.governmentIdNumber
        || !['DTI','SEC','CDA','LOCAL_BUSINESS_PERMIT','OTHER'].includes(fields.registrationType)
        || !fields.proofOfAddressType || (!fields.taxNotApplicable && !fields.taxIdentificationNumber)
        || !fields.registrationNumber) {
        throw new StoreHubRegistrationError('Complete the legal Owner, government ID, registration, tax, and proof-of-address details.',400);
    }
    const types=files.map((file)=>String(file.fieldname??'').replace(/^document_/,'').toUpperCase());
    if (types.some((type)=>!DOCUMENT_TYPES.has(type)) || new Set(types).size!==types.length) {
        throw new StoreHubRegistrationError('Each verification document must use one supported document type.',400);
    }
    if (!types.includes('GOVERNMENT_ID_FRONT') || !types.includes('PROOF_OF_ADDRESS')
        || (businessType!=='SOLE_PROPRIETOR'&&!types.includes('BUSINESS_REGISTRATION'))) {
        throw new StoreHubRegistrationError('Upload the legal Owner government ID front, proof of address, and applicable business registration document.',400);
    }
    return fields;
}

function publicResult(row, replayed = false) {
    return {
        registrationId: row.registration_id ?? row.id,
        businessId: row.business_id,
        businessName: row.display_name ?? null,
        businessVerificationStatus: row.verification_status ?? row.status,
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
        'designated_manager_name','designated_manager_email','designated_manager_phone',
        'manager_employee_id','manager_invitation_status',
        'government_id_type','registration_type','tax_not_applicable','proof_of_address_type',
        'display_name','legal_name','business_type','business_address','barangay','business_city',
        'business_region','postal_code','business_country','business_contact_number','business_email',
        'business_verification_status','business_status','registrant_name','registrant_email',
        'registrant_employee_id',
    ];
    return Object.fromEntries(visible.filter((key)=>Object.hasOwn(row,key)).map((key)=>[key,row[key]]));
}

class StoreHubRegistrationService {
    constructor({ repository, uuid, uploadSensitiveFile, downloadSensitiveFile, deleteSensitiveFile,
        sensitiveDataKey, authService, securityLogger, createNotification, allowTestDocumentPurge = false }) {
        this.repository = repository;
        this.uuid = uuid;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.deleteSensitiveFile = deleteSensitiveFile;
        this.allowTestDocumentPurge = allowTestDocumentPurge === true;
        this.cipher = createSensitiveDataCipher(sensitiveDataKey || process.env.SENSITIVE_DATA_ENCRYPTION_KEY || process.env.JWT_SECRET || 'trustnest-store-hub-development-key');
        this.authService = authService;
        this.securityLogger = securityLogger;
        this.createNotification = createNotification;
    }

    async register({ body, files = [], idempotencyKey, requestId = null }) {
        if (!/^[A-Za-z0-9._:-]{8,128}$/.test(String(idempotencyKey ?? ''))) {
            throw new StoreHubRegistrationError('A valid Idempotency-Key header is required.', 400);
        }
        const input = validateRegistration(body,files);
        const normalizedFiles=files.map((file)=>({
            file,type:String(file.fieldname).replace(/^document_/,'').toUpperCase(),
            digest:crypto.createHash('sha256').update(file.buffer).digest('hex'),
        }));
        const requestHash = crypto.createHash('sha256').update(JSON.stringify({input,files:normalizedFiles.map(({file,type,digest})=>({type,name:file.originalname,size:file.size,mime:file.mimetype,digest}))})).digest('hex');
        const uploaded=[];
        let result;
        try {
        result=await this.repository.withTransaction(async (client) => {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[idempotencyKey]);
            const prior = await this.repository.findByIdempotency(idempotencyKey, client);
            if (prior) {
                if (prior.request_hash !== requestHash) throw new StoreHubRegistrationError('This Idempotency-Key was already used for different registration details.', 409);
                return {result:publicResult({...prior,registration_id:prior.id}, true),replayed:true};
            }

            const businessId=this.uuid();
            const registrationId=this.uuid();
            const business=await this.repository.createPendingBusiness({businessId,...input},client);
            const registration=await this.repository.createRegistration({
                registrationId,businessId,designatedManagerName:input.designatedManagerName,
                designatedManagerEmail:input.designatedManagerEmail,designatedManagerPhone:input.designatedManagerPhone,
                idempotencyKey,requestHash,legalOwnerName:input.legalOwnerName,
                legalOwnerEmail:input.legalOwnerEmail,legalOwnerPhone:input.legalOwnerPhone,
                governmentIdType:input.governmentIdType,governmentIdNumberEncrypted:this.cipher.encrypt(input.governmentIdNumber),
                registrationType:input.registrationType,
                registrationNumberEncrypted:input.registrationNumber?this.cipher.encrypt(input.registrationNumber):null,
                taxIdentificationNumberEncrypted:input.taxNotApplicable?null:this.cipher.encrypt(input.taxIdentificationNumber),
                taxNotApplicable:input.taxNotApplicable,proofOfAddressType:input.proofOfAddressType,
            },client);
            try {
                for(const {file,type} of normalizedFiles) {
                    if(!file||!Buffer.isBuffer(file.buffer)||file.size<1||file.size>12*1024*1024
                        ||!['application/pdf','image/jpeg','image/png','image/webp'].includes(String(file.mimetype).toLowerCase())
                        ||!hasExpectedSignature(file.mimetype,file.buffer)) {
                        throw new StoreHubRegistrationError('Upload valid PDF, JPEG, PNG, or WebP verification documents up to 12 MiB each.',400);
                    }
                    if(!this.uploadSensitiveFile) throw new StoreHubRegistrationError('Private document storage is unavailable.',503);
                    const id=this.uuid();
                    const storageKey=`store-hub-verification/${businessId}/${id}`;
                    await this.uploadSensitiveFile(file.buffer,file.mimetype,storageKey);
                    uploaded.push(storageKey);
                    await this.repository.insertVerificationDocument({id,businessId,uploadedBy:null,documentType:type,
                        storageKey,fileName:clean(file.originalname,180)??'verification-document',fileSize:file.size,mimeType:file.mimetype},client);
                }
                const rawToken=crypto.randomBytes(32).toString('base64url');
                const tokenHash=crypto.createHash('sha256').update(rawToken).digest('hex');
                await this.repository.insertOwnerVerificationToken({id:this.uuid(),businessId,email:input.legalOwnerEmail,
                    tokenHash,createdBy:null,expiresAt:new Date(Date.now()+24*60*60*1000)},client);
                await this.repository.writeAudit({businessId,actorId:null,action:'BUSINESS_REGISTRATION_CREATED',
                    targetType:'BUSINESS_REGISTRATION',targetId:registrationId,reason:'Owner-submitted business and Manager designation',
                    requestId,metadata:{status:registration.status,designatedManagerEmail:input.designatedManagerEmail,documentCount:uploaded.length}},client);
                return {result:publicResult({registration_id:registration.id,business_id:business.id,
                    display_name:business.display_name,verification_status:business.verification_status,
                    designated_manager_name:input.designatedManagerName,designated_manager_email:input.designatedManagerEmail,
                    legal_owner_email:input.legalOwnerEmail}),
                    ownerToken:rawToken,ownerEmail:input.legalOwnerEmail,businessName:business.display_name,uploaded};
            } catch(error) { throw error; }
        });
        } catch(error) {
            for(const key of uploaded) if(this.deleteSensitiveFile) await this.deleteSensitiveFile(key).catch(()=>{});
            throw error;
        }
        if(result.result?.replayed) return {...result.result,emailVerificationSent:false};
        let emailVerificationSent=false;
        try {
            const sent=await this.authService?.sendStoreHubOwnerVerificationLink?.({email:result.ownerEmail,token:result.ownerToken,businessName:result.businessName});
            if(sent?.provider==='console'||!sent) throw new Error('Owner verification email delivery is unavailable');
            emailVerificationSent=true;
        } catch(error) {
            void error;
        }
        return {...result.result,emailVerificationSent};
    }

    async saveLegalDetails({ businessId,userId,body,requestId }) {
        const legalOwnerName = clean(body?.legalOwnerName,180);
        const legalOwnerEmail = clean(body?.legalOwnerEmail,254)?.toLowerCase();
        const legalOwnerPhone = clean(body?.legalOwnerPhone,40);
        const governmentIdType = clean(body?.governmentIdType,60)?.toUpperCase();
        const governmentIdNumber = clean(body?.governmentIdNumber,100);
        const registrationType = clean(body?.registrationType,60)?.toUpperCase().replace(/[ /-]+/g,'_');
        const registrationNumber = clean(body?.registrationNumber,100);
        const taxIdentificationNumber = clean(body?.taxIdentificationNumber,100);
        const taxNotApplicable = body?.taxNotApplicable === true;
        const proofOfAddressType = clean(body?.proofOfAddressType,100);
        if (!legalOwnerName || !validEmail(legalOwnerEmail) || !legalOwnerPhone
            || !governmentIdType || !governmentIdNumber || !['DTI','SEC','CDA','LOCAL_BUSINESS_PERMIT','OTHER'].includes(registrationType) || !proofOfAddressType
            || (!taxNotApplicable && !taxIdentificationNumber)
            || !registrationNumber) {
            throw new StoreHubRegistrationError('Complete the legal owner, government ID, registration, tax, and proof-of-address details.',400);
        }
        return this.repository.withTransaction(async (client) => {
            const registration = await this.repository.findBusinessAndManagerForUpdate(businessId,userId,client);
            if (!registration) throw new StoreHubRegistrationError('The Manager registration was not found.',404);
            if (!BUSINESS_TYPES.has(String(registration.business_type).toUpperCase())) throw new StoreHubRegistrationError('The business entity type is invalid.',400);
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

    async resendPublicOwnerVerification({businessId,email,requestId}) {
        const normalized=clean(email,254)?.toLowerCase();
        if(!validEmail(normalized)) return {sent:true};
        const target=await this.repository.withTransaction(async(client)=>{
            const registration=await this.repository.findOwnerVerificationTarget(businessId,client);
            if(!registration||registration.status==='REJECTED'||registration.legal_owner_email?.toLowerCase()!==normalized
                ||!registration.legal_owner_email) return null;
            await this.repository.revokeOwnerVerificationTokens(businessId,client);
            const token=crypto.randomBytes(32).toString('base64url');
            const tokenHash=crypto.createHash('sha256').update(token).digest('hex');
            await this.repository.insertOwnerVerificationToken({id:this.uuid(),businessId,email:normalized,tokenHash,
                createdBy:null,expiresAt:new Date(Date.now()+24*60*60*1000)},client);
            await this.repository.writeAudit({businessId,actorId:null,action:'LEGAL_OWNER_EMAIL_VERIFICATION_REQUESTED',
                targetType:'BUSINESS_REGISTRATION',targetId:businessId,reason:'Owner requested another verification link',
                requestId,metadata:{}},client);
            return {token,businessName:registration.display_name};
        });
        if(target) {
            try {
                const sent=await this.authService?.sendStoreHubOwnerVerificationLink?.({email:normalized,token:target.token,businessName:target.businessName});
                if(!sent||sent.provider==='console') throw new Error('Email delivery unavailable');
            } catch {
                await this.repository.withTransaction((client)=>this.repository.revokeOwnerVerificationTokens(businessId,client));
            }
        }
        return {sent:true};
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
                || !registration.registration_number_encrypted
                || !docs.get('GOVERNMENT_ID_FRONT') || !docs.get('PROOF_OF_ADDRESS')
                || !docs.get('BUSINESS_REGISTRATION')) {
                throw new StoreHubRegistrationError('Verify the legal owner email and provide government ID, proof of address, and business registration evidence before submission.',409);
            }
            await this.repository.markRegistrationSubmitted(businessId,client);
            await this.repository.writeAudit({businessId,actorId:userId,action:'BUSINESS_VERIFICATION_SUBMITTED',targetType:'BUSINESS_REGISTRATION',targetId:registration.registration_id,reason:'Manager submitted the business registration for review',requestId,metadata:{}},client);
            return {status:'SUBMITTED',replayed:false};
        });
    }

    async listAdminRegistrations(status, { adminId = null, requestId = null } = {}) {
        const listAndAudit = async (client = this.repository.db) => {
            const registrations = await this.repository.listRegistrationsForAdmin(status, client);
            if (adminId) {
                for (const registration of registrations) {
                    await this.repository.writeAudit({
                        businessId: registration.business_id,
                        actorId: adminId,
                        action: 'BUSINESS_REGISTRATION_LISTED',
                        targetType: 'BUSINESS_REGISTRATION',
                        targetId: registration.id,
                        reason: 'Admin viewed business registration review queue',
                        requestId,
                        metadata: { status: registration.status },
                    }, client);
                }
            }
            return registrations;
        };
        return adminId ? this.repository.withTransaction(listAndAudit) : listAndAudit();
    }

    async listRecoveryCases({ status, adminId = null, requestId = null } = {}) {
        const listAndAudit = async (client = this.repository.db) => {
            const cases = await this.repository.listRecoveryCases(status, client);
            if (adminId) {
            for (const recoveryCase of cases) {
                await this.repository.writeAudit({
                    businessId: recoveryCase.business_id,
                    actorId: adminId,
                    action: 'MANAGER_RECOVERY_CASE_LISTED',
                    targetType: 'MANAGER_RECOVERY_CASE',
                    targetId: recoveryCase.id,
                    reason: 'Admin viewed the Manager recovery case queue',
                    requestId,
                    metadata: { status: recoveryCase.status },
                }, client);
            }
            }
            return cases;
        };
        return adminId ? this.repository.withTransaction(listAndAudit) : listAndAudit();
    }

    async getAdminRegistration(businessId, { adminId = null, requestId = null } = {}) {
        const loadAndAudit = async (client = this.repository.db) => {
            const registration=await this.repository.getRegistrationForAdmin(businessId,client);
            if (!registration) throw new StoreHubRegistrationError('Business registration not found.',404);
            const documents = await this.repository.listVerificationDocuments(businessId,client,true);
            if (adminId) {
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_DOCUMENTS_LISTED',
                targetType: 'BUSINESS_REGISTRATION',
                targetId: businessId,
                reason: 'Admin viewed business registration and its verification document list',
                requestId,
                metadata: { documentCount: documents.length },
            },client);
            }
            return {registration:safeRegistration(registration),documents};
        };
        return adminId ? this.repository.withTransaction(loadAndAudit) : loadAndAudit();
    }

    async getAdminDocument(businessId, documentId, { adminId = null, requestId = null } = {}) {
        requireUuid(businessId, 'business');
        requireUuid(documentId, 'document');
        const document = await this.repository.findAdminDocument(businessId, documentId);
        if (!document) throw new StoreHubRegistrationError('Verification document not found.', 404);
        if (!this.downloadSensitiveFile) throw new StoreHubRegistrationError('Private document storage is unavailable.', 503);
        if (adminId) {
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_DOCUMENT_DOWNLOAD_REQUESTED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: 'Admin requested verification evidence document access',
                requestId,
                metadata: {
                    documentType: document.document_type,
                    mimeType: document.mime_type,
                    fileSize: document.file_size,
                },
            });
        }
        const content = await this.downloadSensitiveFile(document.storage_key);
        if (adminId) {
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_DOCUMENT_DOWNLOADED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: 'Admin retrieved verification evidence document',
                requestId,
                metadata: {
                    documentType: document.document_type,
                    mimeType: document.mime_type,
                    fileSize: document.file_size,
                },
            });
        }
        const { storage_key, ...safeDoc } = document;
        return { ...safeDoc, content };
    }

    async reviewDocument({ businessId, documentId, adminId, status, reason, requestId }) {
        requireUuid(businessId, 'business');
        requireUuid(documentId, 'document');
        const normalized = String(status ?? '').toUpperCase();
        if (!['VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION'].includes(normalized)) {
            throw new StoreHubRegistrationError('Invalid document review status.', 400);
        }
        const note = clean(reason, 500);
        if (['REJECTED', 'NEEDS_RESUBMISSION'].includes(normalized) && !note) {
            throw new StoreHubRegistrationError('A rejection or resubmission note is required.', 400);
        }
        return this.repository.withTransaction(async (client) => {
            const doc = await this.repository.findAdminDocument(businessId, documentId, client);
            if (!doc) throw new StoreHubRegistrationError('Verification document not found.', 404);
            const updated = await this.repository.reviewVerificationDocument({
                businessId, documentId, adminId, status: normalized, rejectionNote: note,
            }, client);
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_DOCUMENT_REVIEWED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: 'Admin reviewed verification document',
                requestId,
                metadata: { status: normalized, documentType: doc.document_type },
            }, client);
            return updated;
        });
    }

    async replaceDocument({ businessId, userId, documentId, file, requestId }) {
        requireUuid(businessId, 'business');
        requireUuid(documentId, 'document');
        if (!file || !Buffer.isBuffer(file.buffer) || file.size < 1 || file.size > 12 * 1024 * 1024
            || !['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(String(file.mimetype).toLowerCase())
            || !hasExpectedSignature(file.mimetype, file.buffer)) {
            throw new StoreHubRegistrationError('Upload a valid PDF, JPEG, PNG, or WebP document up to 12 MiB.', 400);
        }
        if (!this.uploadSensitiveFile) throw new StoreHubRegistrationError('Private document storage is unavailable.', 503);
        const registration = await this.repository.getManagerRegistration(businessId, userId);
        if (!registration || !['PENDING', 'NEEDS_RESUBMISSION'].includes(registration.status)) {
            throw new StoreHubRegistrationError('Documents cannot be replaced after review begins.', 409);
        }
        const oldDoc = await this.repository.findAdminDocument(businessId, documentId);
        if (!oldDoc) throw new StoreHubRegistrationError('Original verification document not found.', 404);

        const newId = this.uuid();
        const storageKey = `store-hub-verification/${businessId}/${newId}`;
        try { await this.uploadSensitiveFile(file.buffer, file.mimetype, storageKey); }
        catch { throw new StoreHubRegistrationError('Secure document storage is unavailable. Please retry later.', 503); }

        try {
            return await this.repository.withTransaction(async (client) => {
                const current = await this.repository.findBusinessAndManagerForUpdate(businessId, userId, client);
                if (!current || !['PENDING', 'NEEDS_RESUBMISSION'].includes(current.registration_status)) {
                    throw new StoreHubRegistrationError('Documents cannot be replaced after review begins.', 409);
                }
                const replaced = await this.repository.replaceVerificationDocument({
                    businessId,
                    oldDocumentId: documentId,
                    newDoc: {
                        id: newId,
                        uploadedBy: userId,
                        documentType: oldDoc.document_type,
                        storageKey,
                        fileName: clean(file.originalname, 180) ?? 'verification-document',
                        fileSize: file.size,
                        mimeType: file.mimetype,
                    },
                }, client);
                await this.repository.writeAudit({
                    businessId,
                    actorId: userId,
                    action: 'BUSINESS_VERIFICATION_DOCUMENT_REPLACED',
                    targetType: 'VERIFICATION_DOCUMENT',
                    targetId: newId,
                    reason: 'Manager replaced verification document',
                    requestId,
                    metadata: {
                        supersededDocumentId: documentId,
                        documentType: oldDoc.document_type,
                        mimeType: file.mimetype,
                        fileSize: file.size,
                    },
                }, client);
                return replaced;
            });
        } catch (error) {
            if (this.deleteSensitiveFile) await this.deleteSensitiveFile(storageKey).catch(() => {});
            throw error;
        }
    }

    async deleteDocument({ businessId, userId = null, adminId = null, documentId, reason = null, requestId = null }) {
        requireUuid(businessId, 'business');
        requireUuid(documentId, 'document');
        return this.repository.withTransaction(async (client) => {
            const doc = await this.repository.findAdminDocument(businessId, documentId, client);
            if (!doc) throw new StoreHubRegistrationError('Verification document not found.', 404);
            const actorId = adminId || userId;
            const safeReason = clean(reason, 500);
            if (adminId) {
                if (!safeReason) throw new StoreHubRegistrationError('A deletion reason is required for administrative document removal.', 400);
            } else if (userId) {
                const current = await this.repository.findBusinessAndManagerForUpdate(businessId, userId, client);
                if (!current || !['PENDING', 'NEEDS_RESUBMISSION'].includes(current.registration_status)) {
                    throw new StoreHubRegistrationError('Documents cannot be removed after review begins.', 409);
                }
            } else {
                throw new StoreHubRegistrationError('Unauthorized document deletion.', 403);
            }
            const deleted = await this.repository.softDeleteVerificationDocument({
                businessId, documentId, deletedBy: actorId, reason: safeReason || 'Document removed',
            }, client);
            await this.repository.writeAudit({
                businessId,
                actorId,
                action: 'BUSINESS_VERIFICATION_DOCUMENT_DELETED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: 'Verification document removed from active review',
                requestId,
                metadata: { documentType: doc.document_type, removedByRole: adminId ? 'ADMIN' : 'MANAGER' },
            }, client);
            return deleted;
        });
    }

    async purgeDeletedDocument({ businessId, documentId, adminId, reason, confirmation, requestId = null }) {
        requireUuid(businessId, 'business');
        requireUuid(documentId, 'document');
        requireUuid(adminId, 'Admin');
        if (!this.allowTestDocumentPurge) {
            throw new StoreHubRegistrationError('Permanent test-document deletion is disabled in this environment.', 503);
        }
        if (confirmation !== 'PERMANENTLY DELETE TEST DOCUMENT') {
            throw new StoreHubRegistrationError('Type PERMANENTLY DELETE TEST DOCUMENT to confirm this irreversible test-document purge.', 400);
        }
        const safeReason = clean(reason, 500);
        if (!safeReason) throw new StoreHubRegistrationError('A purge reason is required.', 400);
        if (!this.deleteSensitiveFile) throw new StoreHubRegistrationError('Private document deletion is unavailable.', 503);

        const requested = await this.repository.withTransaction(async (client) => {
            const doc = await this.repository.findAdminDocumentForPurge(businessId, documentId, client);
            if (!doc) throw new StoreHubRegistrationError('Verification document not found.', 404);
            if (doc.status !== 'DELETED' || !doc.deleted_at) {
                throw new StoreHubRegistrationError('Only a document already removed from active review can be permanently deleted.', 409);
            }
            if (doc.purge_status === 'PURGED') {
                return { document: doc, storageKey: null, alreadyPurged: true };
            }
            const pending = await this.repository.markDocumentPurgePending({
                businessId, documentId, adminId, reason: safeReason,
            }, client);
            if (!pending) throw new StoreHubRegistrationError('Document purge state changed; refresh and retry.', 409);
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_TEST_DOCUMENT_PURGE_REQUESTED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: safeReason,
                requestId,
                metadata: { documentType: doc.document_type, scope: 'TEST_ONLY', purgeStatus: 'PENDING' },
            }, client);
            return { document: pending, storageKey: doc.storage_key, alreadyPurged: false };
        });

        if (requested.alreadyPurged) return requested.document;
        try {
            await this.deleteSensitiveFile(requested.storageKey);
        } catch {
            await this.repository.withTransaction(async (client) => {
                const failed = await this.repository.markDocumentPurgeFailed({
                    businessId, documentId, errorCode: 'OBJECT_DELETE_FAILED',
                }, client);
                if (failed) await this.repository.writeAudit({
                    businessId,
                    actorId: adminId,
                    action: 'BUSINESS_VERIFICATION_TEST_DOCUMENT_PURGE_FAILED',
                    targetType: 'VERIFICATION_DOCUMENT',
                    targetId: documentId,
                    reason: 'Private object deletion failed; retry is available.',
                    requestId,
                    metadata: { documentType: requested.document.document_type, scope: 'TEST_ONLY', errorCode: 'OBJECT_DELETE_FAILED' },
                }, client);
            });
            throw new StoreHubRegistrationError('The private file could not be permanently deleted. The document remains marked for retry.', 503);
        }

        return this.repository.withTransaction(async (client) => {
            const purged = await this.repository.markDocumentPurged({ businessId, documentId, adminId }, client);
            if (!purged) {
                const current = await this.repository.findAdminDocumentForPurge(businessId, documentId, client);
                if (current?.purge_status === 'PURGED') return current;
                throw new StoreHubRegistrationError('The file was deleted, but the completion record could not be saved. Retry the purge to reconcile it safely.', 503);
            }
            await this.repository.writeAudit({
                businessId,
                actorId: adminId,
                action: 'BUSINESS_VERIFICATION_TEST_DOCUMENT_PURGED',
                targetType: 'VERIFICATION_DOCUMENT',
                targetId: documentId,
                reason: safeReason,
                requestId,
                metadata: { documentType: purged.document_type, scope: 'TEST_ONLY', purgeStatus: 'PURGED' },
            }, client);
            return purged;
        });
    }

    async reviewRegistration({businessId,adminId,status,reason,requestId}) {
        const normalized=String(status??'').toUpperCase();
        if (!['UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'].includes(normalized)) throw new StoreHubRegistrationError('Invalid verification decision.',400);
        if (['REJECTED','NEEDS_RESUBMISSION','SUSPENDED'].includes(normalized) && !String(reason??'').trim()) throw new StoreHubRegistrationError('A reason is required for this decision.',400);
        const result = await this.repository.withTransaction(async(client)=>{
            const registration=await this.repository.getRegistrationForAdmin(businessId,client,true);
            if (!registration) throw new StoreHubRegistrationError('Business registration not found.',404);
            if (!['SUBMITTED','UNDER_REVIEW'].includes(registration.status)) throw new StoreHubRegistrationError('Only submitted registrations may be reviewed.',409);
            if (normalized==='VERIFIED') {
                const docs=await this.repository.findDocumentRequirements(businessId,client);
                if (!registration.legal_owner_name || !registration.legal_owner_email || !registration.legal_owner_phone
                    || !registration.legal_owner_email_verified_at || !registration.government_id_number_encrypted
                    || !registration.proof_of_address_type
                    || (!registration.tax_not_applicable && !registration.tax_identification_number_encrypted)
                    || !registration.registration_number_encrypted
                    || !docs.get('GOVERNMENT_ID_FRONT') || !docs.get('PROOF_OF_ADDRESS')
                    || !docs.get('BUSINESS_REGISTRATION')) {
                    throw new StoreHubRegistrationError('Required owner verification or evidence is missing.',409);
                }
            }
            const reviewed=await this.repository.reviewRegistration({businessId,status:normalized,adminId,reason:String(reason??'').trim()||null},client);
            const managerUserId = await this.repository.findActiveManagerUserId?.(businessId, client) ?? null;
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
            return {
                registration: safeRegistration(reviewed),
                managerUserId,
                statusChanged: registration.status !== normalized,
            };
        });
        if (result.statusChanged && result.managerUserId && this.createNotification) {
            const actionNeeded = ['REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED'].includes(normalized);
            await this.createNotification(
                result.managerUserId,
                'STORE_HUB_VERIFICATION_UPDATED',
                actionNeeded ? 'Business verification needs attention' : 'Business verification updated',
                actionNeeded
                    ? `Admin updated the business verification to ${normalized.replace(/_/g, ' ')}. Review the Verification page for next steps.`
                    : `Business verification status changed to ${normalized.replace(/_/g, ' ')}.`,
                { eventType: 'STORE_HUB_VERIFICATION_UPDATED', businessId }
            );
        }
        return result.registration;
    }

    async provisionDesignatedManager({businessId,adminId,requestId}) {
        requireUuid(businessId,'business');
        const rawCode=crypto.randomBytes(32).toString('base64url');
        const tokenHash=crypto.createHash('sha256').update(rawCode).digest('hex');
        const provisioned=await this.repository.withTransaction(async(client)=>{
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`store-hub-manager-provision:${businessId}`]);
            const registration=await this.repository.getRegistrationForAdmin(businessId,client,true);
            if(!registration) throw new StoreHubRegistrationError('Business registration not found.',404);
            if(registration.status!=='VERIFIED'||registration.business_verification_status!=='VERIFIED'
                ||!registration.legal_owner_email_verified_at) {
                throw new StoreHubRegistrationError('Verify the business and legal Owner email before provisioning its designated Manager.',409);
            }
            if(!registration.designated_manager_name||!validEmail(registration.designated_manager_email)||!registration.designated_manager_phone) {
                throw new StoreHubRegistrationError('The Owner-designated Manager details are incomplete.',409);
            }
            if(await this.repository.hasActiveManager(businessId,client)) {
                throw new StoreHubRegistrationError('This business already has an active Manager.',409);
            }
            const prior=await this.repository.findPendingManagerInvitation(businessId,registration.designated_manager_email,client);
            if(prior) throw new StoreHubRegistrationError(`A Manager setup is already pending for Employee ID ${prior.employee_id}.`,409);
            const existing=await this.repository.findAccountByEmailForUpdate(registration.designated_manager_email,client);
            if(existing) throw new StoreHubRegistrationError('The Owner-designated Manager email already belongs to a TrustNest account. Use a different email address for Manager setup.',409);
            const employeeId=await this.repository.allocateStoreHubEmployeeId(client);
            const invitation=await this.repository.createManagerSetupInvitation({id:this.uuid(),businessId,employeeId,
                employeeName:registration.designated_manager_name,email:registration.designated_manager_email,
                contactPhone:registration.designated_manager_phone,tokenHash,invitedBy:adminId,
                expiresAt:new Date(Date.now()+7*24*60*60*1000)},client);
            await this.repository.writeAudit({businessId,actorId:adminId,action:'STORE_HUB_MANAGER_SETUP_PROVISIONED',
                targetType:'MANAGER_SETUP_INVITATION',targetId:invitation.id,
                reason:'Admin provisioned the Owner-designated Manager account after verified business review',
                requestId,metadata:{employeeId,managerEmail:registration.designated_manager_email}},client);
            return {invitation,employeeId,email:registration.designated_manager_email,businessName:registration.display_name};
        });
        try {
            const sent=await this.authService?.sendStoreHubManagerSetupCode?.({email:provisioned.email,code:rawCode,businessName:provisioned.businessName});
            if(!sent||sent.provider==='console') throw new Error('Manager setup email delivery is unavailable');
        } catch {
            await this.repository.withTransaction(async(client)=>{
                await this.repository.revokeManagerInvitation(provisioned.invitation.id,client);
                await this.repository.writeAudit({businessId,actorId:adminId,action:'STORE_HUB_MANAGER_SETUP_DELIVERY_FAILED',
                    targetType:'MANAGER_SETUP_INVITATION',targetId:provisioned.invitation.id,
                    reason:'Manager setup delivery failed; invitation revoked',requestId,metadata:{employeeId:provisioned.employeeId}},client);
            });
            throw new StoreHubRegistrationError('The Manager setup email could not be delivered. The setup code was revoked; retry after email delivery is available.',503);
        }
        return {provisioned:true,employeeId:provisioned.employeeId,email:provisioned.email,expiresAt:provisioned.invitation.expires_at};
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
                await this.repository.writeAudit({businessId,actorId:adminId,action:'MANAGER_RECOVERY_CASE_OPENED',targetType:'MANAGER_RECOVERY_CASE',targetId:opened.id,reason:'Admin opened a recovery case after verifying Owner evidence',requestId,metadata:{authorizationPath:'ADMIN_VERIFIED_OWNER'}},client);
                return opened;
            });
        } catch(error) {
            if (error.code==='23505') throw new StoreHubRegistrationError('A recovery case is already open for this business.',409);
            throw error;
        }
    }

    async getRecoveryCase({ caseId, adminId, requestId = null }) {
        requireUuid(caseId, 'case');
        const getAndAudit = async (client = this.repository.db) => {
            const recovery = await this.repository.getRecoveryCase(caseId, client);
            if (!recovery) throw new StoreHubRegistrationError('Recovery case not found.', 404);
            await this.repository.writeAudit({
                businessId: recovery.business_id,
                actorId: adminId,
                action: 'MANAGER_RECOVERY_CASE_VIEWED',
                targetType: 'MANAGER_RECOVERY_CASE',
                targetId: caseId,
                reason: 'Admin viewed Manager recovery case details',
                requestId,
                metadata: { status: recovery.status },
            }, client);
            return recovery;
        };
        const recovery = adminId ? await this.repository.withTransaction(getAndAudit) : await getAndAudit();
        const isOpener = Boolean(recovery.opened_by_user_id && recovery.opened_by_user_id === adminId);
        const isTargetManager = Boolean(recovery.requested_manager_user_id === adminId);
        const isBusinessReviewer = Boolean(recovery.registration_reviewed_by && recovery.registration_reviewed_by === adminId);
        const hasConflict = isOpener || isTargetManager || isBusinessReviewer;
        const canDecide = recovery.status === 'OPEN' && !hasConflict;
        return {
            case: recovery,
            conflict: {
                hasConflict,
                isOpener,
                isTargetManager,
                isBusinessReviewer,
                canDecide,
            },
        };
    }

    async decideRecoveryCase({caseId,adminId,status,reason,requestId}) {
        requireUuid(caseId,'recovery case');
        requireUuid(adminId,'Admin reviewer');
        const normalized=String(status??'').toUpperCase();
        const safeReason=clean(reason,1000);
        if (!['APPROVED','REJECTED'].includes(normalized) || !safeReason) throw new StoreHubRegistrationError('Choose an approval or rejection and provide a reason.',400);
        return this.repository.withTransaction(async(client)=>{
            const recovery=await this.repository.findRecoveryCaseForUpdate(caseId,client);
            if (!recovery || recovery.status!=='OPEN') throw new StoreHubRegistrationError('Open recovery case not found.',404);
            if (recovery.registration_status!=='VERIFIED' || recovery.verification_status!=='VERIFIED' || recovery.business_status!=='ACTIVE') throw new StoreHubRegistrationError('Business is not eligible for Manager transfer.',409);

            // Enforce Reviewer Separation & Conflict of Interest Checks (Fails closed)
            if (adminId && adminId === recovery.requested_manager_user_id) {
                throw new StoreHubRegistrationError('Reviewer conflict: You cannot decide a recovery case designating yourself as replacement Manager.', 403);
            }
            if (adminId && adminId === recovery.opened_by_user_id) {
                throw new StoreHubRegistrationError('Reviewer separation: An admin who opened the recovery case cannot adjudicate the decision.', 403);
            }
            if (adminId && adminId === recovery.registration_reviewed_by) {
                throw new StoreHubRegistrationError('Reviewer separation: An admin who reviewed and verified the business registration cannot adjudicate Manager recovery.', 403);
            }

            if (normalized==='REJECTED') {
                await client.query(`UPDATE store_hub_manager_recovery_cases SET status='REJECTED',decided_by=$2,decision_reason=$3,decided_at=NOW() WHERE id=$1`,[caseId,adminId,safeReason]);
                await this.repository.writeAudit({businessId:recovery.business_id,actorId:adminId,action:'MANAGER_RECOVERY_CASE_REJECTED',targetType:'MANAGER_RECOVERY_CASE',targetId:caseId,reason:'Admin rejected Manager recovery request',requestId,metadata:{}},client);
                return {status:'REJECTED'};
            }
            const active=await client.query(`SELECT user_id FROM business_memberships WHERE business_id=$1 AND authority_model='STORE_HUB' AND business_role='MANAGER' AND status='ACTIVE' FOR UPDATE`,[recovery.business_id]);
            const eligible=await this.repository.findEligibleReplacementManager(recovery.requested_manager_user_id,recovery.business_id,client);
            if (!eligible) throw new StoreHubRegistrationError('Replacement Manager is no longer eligible.',409);
            const oldManagerId=active.rows[0]?.user_id??null;
            await this.repository.transferManager({businessId:recovery.business_id,oldUserId:oldManagerId,newUserId:recovery.requested_manager_user_id,caseId,adminId,reason:safeReason},client);
            await this.repository.writeAudit({businessId:recovery.business_id,actorId:adminId,action:'MANAGER_RECOVERY_TRANSFER_APPROVED',targetType:'MANAGER_RECOVERY_CASE',targetId:caseId,reason:'Admin approved Manager recovery and transferred the active relationship',requestId,metadata:{}},client);
            return {status:'APPROVED',businessId:recovery.business_id,replacementManagerUserId:recovery.requested_manager_user_id};
        });
    }
}

module.exports = { StoreHubRegistrationError, StoreHubRegistrationService, validateRegistration };
