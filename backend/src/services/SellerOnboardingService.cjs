'use strict';

const { createSensitiveDataCipher, maskIdentifier } = require('../utils/secureData.cjs');

const BUSINESS_TYPES = new Set(['SOLE_PROPRIETOR', 'PARTNERSHIP', 'CORPORATION', 'COOPERATIVE', 'OTHER']);
const OWNERSHIP_ROLES = new Set(['OWNER', 'AUTHORIZED_REPRESENTATIVE', 'MANAGER', 'PARTNER', 'OTHER']);
// Only the manually reviewed bank payout path is enabled until a real
// processor/e-wallet account-linking integration exists.
const PAYOUT_METHODS = new Set(['BANK_ACCOUNT']);
const DOCUMENT_TYPES = new Set([
    'GOVERNMENT_ID_FRONT', 'GOVERNMENT_ID_BACK', 'SELFIE_LIVENESS',
    'BUSINESS_REGISTRATION', 'TAX_DOCUMENT', 'PROOF_OF_ADDRESS',
    'AUTHORIZATION_DOCUMENT', 'ADDITIONAL_COMPLIANCE',
]);
const WORKFLOW_STATUSES = new Set([
    'NOT_STARTED', 'INCOMPLETE', 'SUBMITTED', 'UNDER_REVIEW',
    'VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED',
]);

class SellerOnboardingServiceError extends Error {
    constructor(message, status = 500, payload = null) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}

function text(value, max = 240) {
    const normalized = String(value ?? '').trim();
    return normalized ? normalized.slice(0, max) : null;
}

function isEmailVerified(user) {
    if (!user) return false;
    return Boolean(user.email_verified_at)
        || String(user.email_verification_status ?? '').toUpperCase() === 'VERIFIED';
}

function normalizeBusinessType(value) {
    const normalized = String(value ?? '').trim().toUpperCase().replace(/[ /-]+/g, '_');
    if (normalized === 'INDIVIDUAL' || normalized === 'SOLE_PROPRIETORSHIP' || normalized === 'SOLE_PROPRIETOR_INDIVIDUAL') return 'SOLE_PROPRIETOR';
    if (normalized === 'COMPANY' || normalized === 'CORPORATION_COMPANY') return 'CORPORATION';
    return normalized;
}

function normalizeOwnershipRole(value) {
    return String(value ?? '').trim().toUpperCase().replace(/[ -]+/g, '_');
}

function normalizeDocumentType(value) {
    return String(value ?? '').trim().toUpperCase().replace(/[ -]+/g, '_');
}

function normalizePayoutMethod(value) {
    return String(value ?? '').trim().toUpperCase().replace(/[ -]+/g, '_');
}

function hasExpectedFileSignature(mimeType, buffer) {
    if (!Buffer.isBuffer(buffer)) return false;
    const mime = String(mimeType ?? '').toLowerCase();
    if (mime === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (mime === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (mime === 'image/webp') return buffer.length >= 12
        && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
        && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return false;
}

function safeApplication(application) {
    if (!application) {
        return {
            currentStep: 2,
            accountStatus: 'ACCOUNT_CREATED',
            businessStatus: 'NOT_STARTED',
            ownershipStatus: 'NOT_STARTED',
            complianceStatus: 'NOT_STARTED',
            payoutStatus: 'NOT_STARTED',
            overallStatus: 'ACCOUNT_CREATED',
            sellerActivated: false,
            version: 0,
        };
    }
    return {
        id: application.id,
        currentStep: Number(application.current_step ?? 2),
        accountStatus: application.account_status,
        businessStatus: application.business_status,
        ownershipStatus: application.ownership_status,
        complianceStatus: application.compliance_status,
        payoutStatus: application.payout_status,
        overallStatus: application.overall_status,
        rejectionReason: application.rejection_reason ?? null,
        sellerActivated: Boolean(application.seller_activated),
        version: Number(application.version ?? 0),
    };
}

function safeBusiness(business) {
    if (!business) return null;
    return {
        id: business.id,
        businessType: business.business_type,
        legalBusinessName: business.legal_name,
        storeBrandName: business.display_name,
        businessAddress: business.business_address,
        latitude: business.latitude == null ? '' : String(business.latitude),
        longitude: business.longitude == null ? '' : String(business.longitude),
        barangay: business.barangay,
        city: business.business_city,
        region: business.business_region,
        postalCode: business.postal_code,
        country: business.business_country,
        businessContactNumber: business.business_contact_number,
        businessEmail: business.business_email,
        websiteSocial: business.website_social,
        verificationStatus: business.verification_status,
        status: business.status,
    };
}

function safeOwnership(ownership) {
    if (!ownership) return null;
    return {
        id: ownership.id,
        isOwner: ownership.is_owner,
        role: ownership.registrant_role,
        ownerRepresentativeName: ownership.owner_representative_name,
        ownerIdNumber: '',
        ownerIdNumberMasked: maskIdentifier(ownership.owner_id_number_plain ?? ownership.owner_id_number_masked),
        contactNumber: ownership.contact_number,
        authorizationType: ownership.authorization_type,
        authorizationDocumentId: ownership.authorization_document_id,
        status: ownership.status,
    };
}

function safeDocument(document) {
    return {
        id: document.id,
        verificationId: document.verification_id,
        documentType: document.document_type,
        fileName: document.file_name,
        fileSize: document.file_size,
        mimeType: document.mime_type,
        status: document.status,
        rejectionNote: document.rejection_note ?? null,
        createdAt: document.created_at,
    };
}

function safePayout(payout) {
    if (!payout) return null;
    const accountIdentifierMasked = payout.account_identifier_last4 ? `••••${payout.account_identifier_last4}` : null;
    return {
        id: payout.id,
        method: payout.method,
        accountHolderName: payout.account_holder_name,
        provider: payout.provider,
        accountIdentifier: accountIdentifierMasked,
        accountIdentifierMasked,
        currency: 'PHP',
        verificationStatus: payout.verification_status,
        verificationReason: payout.verification_reason ?? null,
        verifiedAt: payout.verified_at,
    };
}

function safeCompliance(application) {
    if (!application) return null;
    return {
        governmentIdType: application.government_id_type ?? null,
        governmentIdNumber: '',
        governmentIdNumberMasked: maskIdentifier(application.government_id_number_plain ?? application.government_id_number_masked),
        registrationType: application.registration_type ?? null,
        registrationNumber: '',
        registrationNumberMasked: maskIdentifier(application.registration_number_plain ?? application.registration_number_masked),
        taxIdentificationNumber: '',
        taxIdentificationNumberMasked: maskIdentifier(application.tax_identification_number_plain ?? application.tax_identification_number_masked),
        taxNotApplicable: Boolean(application.tax_not_applicable),
        proofOfAddressType: application.proof_of_address_type ?? null,
    };
}

class SellerOnboardingService {
    constructor({
        repository,
        businessRepository,
        verificationRepository,
        uuid,
        uploadSensitiveFile,
        downloadSensitiveFile,
        deleteSensitiveFile,
        sensitiveDataKey,
        securityLogger,
        activateSeller,
    }) {
        this.repository = repository;
        this.businessRepository = businessRepository;
        this.verificationRepository = verificationRepository;
        this.uuid = uuid;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.deleteSensitiveFile = deleteSensitiveFile;
        this.cipher = createSensitiveDataCipher(sensitiveDataKey || process.env.JWT_SECRET || 'trustnest-seller-onboarding-development-key');
        this.securityLogger = securityLogger;
        this.activateSeller = activateSeller;
    }

    requireSeller(user) {
        if (!user || String(user.role ?? '').toLowerCase() !== 'seller' || String(user.seller_type ?? '').toLowerCase() !== 'business') {
            throw new SellerOnboardingServiceError('Business seller access is required.', 403);
        }
    }

    validateVersion(application, requestedVersion) {
        if (requestedVersion === undefined || requestedVersion === null || requestedVersion === '') return;
        if (Number(requestedVersion) !== Number(application?.version ?? 0)) {
            throw new SellerOnboardingServiceError('This onboarding form is out of date. Refresh and try again.', 409);
        }
    }

    validateBusiness(data) {
        const businessType = normalizeBusinessType(data.businessType);
        if (!BUSINESS_TYPES.has(businessType)) throw new SellerOnboardingServiceError('Select a supported business type.', 400);
        const required = [
            ['legalBusinessName', 'Legal business name is required.'],
            ['storeBrandName', 'Store or brand name is required.'],
            ['businessAddress', 'Business address is required.'],
            ['barangay', 'Barangay is required.'],
            ['city', 'Davao City is required.'],
            ['region', 'Province / region is required.'],
            ['postalCode', 'Postal / ZIP code is required.'],
            ['country', 'Country is required.'],
            ['businessContactNumber', 'Business contact number is required.'],
        ];
        for (const [field, message] of required) if (!text(data[field])) throw new SellerOnboardingServiceError(message, 400);
        if (text(data.city, 120).toLowerCase() !== 'davao city') {
            throw new SellerOnboardingServiceError('TrustNest seller businesses must operate in Davao City.', 400);
        }
        if (text(data.country, 120).toLowerCase() !== 'philippines') {
            throw new SellerOnboardingServiceError('TrustNest seller businesses must be registered in the Philippines.', 400);
        }
        if (text(data.region, 120).toLowerCase() !== 'davao del sur') {
            throw new SellerOnboardingServiceError('Use Davao del Sur for the Davao City marketplace address.', 400);
        }
        const { latitude, longitude } = this.validateBusinessLocation(data.latitude, data.longitude);
        return {
            businessType,
            legalBusinessName: text(data.legalBusinessName, 180),
            storeBrandName: text(data.storeBrandName, 180),
            businessAddress: text(data.businessAddress),
            latitude,
            longitude,
            barangay: text(data.barangay, 120),
            city: 'Davao City',
            region: 'Davao del Sur',
            postalCode: text(data.postalCode, 20),
            country: 'Philippines',
            businessContactNumber: text(data.businessContactNumber, 40),
            businessEmail: text(data.businessEmail, 254),
            websiteSocial: text(data.websiteSocial, 240),
        };
    }

    validateBusinessLocation(latitudeInput, longitudeInput) {
        const latitude = Number(latitudeInput);
        const longitude = Number(longitudeInput);
        if (latitudeInput === '' || latitudeInput == null || longitudeInput === '' || longitudeInput == null
            || !Number.isFinite(latitude) || !Number.isFinite(longitude)
            || latitude < 6.8 || latitude > 7.5 || longitude < 125.1 || longitude > 126.1) {
            throw new SellerOnboardingServiceError('Confirm the business location on the map within Davao City before saving.', 400);
        }
        return { latitude, longitude };
    }

    validateOwnership(data, existingOwnerIdNumber = null) {
        const role = normalizeOwnershipRole(data.role);
        if (typeof data.isOwner !== 'boolean') throw new SellerOnboardingServiceError('Tell us whether you own the business.', 400);
        if (!OWNERSHIP_ROLES.has(role)) throw new SellerOnboardingServiceError('Select a supported business role.', 400);
        if (data.isOwner && role !== 'OWNER') throw new SellerOnboardingServiceError('Owners must select the Owner role.', 400);
        if (!data.isOwner && role === 'OWNER') throw new SellerOnboardingServiceError('Non-owners must select an authorized business role.', 400);
        if (!text(data.ownerRepresentativeName, 180)) throw new SellerOnboardingServiceError('Owner or representative full name is required.', 400);
        const ownerIdNumber = text(data.ownerIdNumber, 120) || text(existingOwnerIdNumber, 120);
        if (!ownerIdNumber) throw new SellerOnboardingServiceError('Owner or representative government ID number is required.', 400);
        if (!text(data.contactNumber, 40)) throw new SellerOnboardingServiceError('Owner or representative contact number is required.', 400);
        if (!data.isOwner && !text(data.authorizationType, 120)) throw new SellerOnboardingServiceError('Authorization type is required for a non-owner.', 400);
        if (!data.isOwner && !text(data.authorizationDocumentId, 80)) throw new SellerOnboardingServiceError('Upload an authorization document for a non-owner.', 400);
        const beneficialOwners = Array.isArray(data.beneficialOwners) ? data.beneficialOwners : [];
        for (const owner of beneficialOwners) {
            const percentage = Number(owner.ownershipPercentage);
            if (!text(owner.fullName, 180) || !Number.isFinite(percentage) || percentage <= 0 || percentage > 100) {
                throw new SellerOnboardingServiceError('Each beneficial owner needs a valid name and ownership percentage.', 400);
            }
        }
        if (beneficialOwners.reduce((total, owner) => total + Number(owner.ownershipPercentage), 0) > 100.0001) {
            throw new SellerOnboardingServiceError('Beneficial ownership percentages cannot exceed 100%.', 400);
        }
        return {
            isOwner: data.isOwner,
            role,
            ownerRepresentativeName: text(data.ownerRepresentativeName, 180),
            ownerIdNumber,
            contactNumber: text(data.contactNumber, 40),
            authorizationType: text(data.authorizationType, 120),
            authorizationDocumentId: text(data.authorizationDocumentId, 80),
            beneficialOwners: beneficialOwners.map((owner) => ({
                id: this.uuid(),
                fullName: text(owner.fullName, 180),
                ownershipPercentage: Number(owner.ownershipPercentage),
            })),
        };
    }

    validateCompliance(data, business, documents, existingSensitive = {}) {
        const governmentIdType = text(data.governmentIdType, 80) || text(existingSensitive.governmentIdType, 80);
        const governmentIdNumber = text(data.governmentIdNumber, 120) || text(existingSensitive.governmentIdNumber, 120);
        const registrationType = text(data.registrationType, 100) || text(existingSensitive.registrationType, 100);
        const registrationNumber = text(data.registrationNumber, 120) || text(existingSensitive.registrationNumber, 120);
        if (!governmentIdType) throw new SellerOnboardingServiceError('Government ID type is required.', 400);
        if (!governmentIdNumber) throw new SellerOnboardingServiceError('Government ID number is required.', 400);
        if (!registrationType) throw new SellerOnboardingServiceError('Business registration type is required.', 400);
        if (!registrationNumber) throw new SellerOnboardingServiceError('Business registration number is required.', 400);
        const taxNumber = data.taxNotApplicable === true ? null : (text(data.taxIdentificationNumber, 80) || text(existingSensitive.taxIdentificationNumber, 80));
        if (!taxNumber && data.taxNotApplicable !== true) throw new SellerOnboardingServiceError('Provide a TIN or mark tax information as not applicable.', 400);
        const proofOfAddressType = text(data.proofOfAddressType, 100) || text(existingSensitive.proofOfAddressType, 100);
        if (!proofOfAddressType) throw new SellerOnboardingServiceError('Proof of business address type is required.', 400);
        const requiredTypes = new Set(['GOVERNMENT_ID_FRONT', 'BUSINESS_REGISTRATION', 'PROOF_OF_ADDRESS']);
        if (business.business_type === 'SOLE_PROPRIETOR') requiredTypes.delete('BUSINESS_REGISTRATION');
        const uploaded = new Set(documents.filter((doc) => ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(doc.status)).map((doc) => doc.document_type));
        for (const requiredType of requiredTypes) if (!uploaded.has(requiredType)) throw new SellerOnboardingServiceError(`Upload the required ${requiredType.toLowerCase().replaceAll('_', ' ')} document.`, 400);
        return {
            governmentIdType,
            governmentIdNumber,
            registrationType,
            registrationNumber,
            taxIdentificationNumber: taxNumber,
            taxNotApplicable: data.taxNotApplicable === true,
            proofOfAddressType,
        };
    }

    validatePayout(data, existingAccountIdentifier = null) {
        if (data.currency !== undefined && String(data.currency).trim().toUpperCase() !== 'PHP') {
            throw new SellerOnboardingServiceError('TrustNest seller payouts are fixed to PHP.', 400);
        }
        const method = normalizePayoutMethod(data.method);
        if (!PAYOUT_METHODS.has(method)) throw new SellerOnboardingServiceError('Select a supported payout method.', 400);
        if (!text(data.accountHolderName, 180)) throw new SellerOnboardingServiceError('Account holder name is required.', 400);
        const accountIdentifier = text(data.accountIdentifier, 160) || text(existingAccountIdentifier, 160);
        if (!accountIdentifier) throw new SellerOnboardingServiceError('A payout account identifier is required.', 400);
        if (method === 'BANK_ACCOUNT' && !text(data.provider, 120)) throw new SellerOnboardingServiceError('Select a bank name.', 400);
        return {
            method,
            accountHolderName: text(data.accountHolderName, 180),
            provider: text(data.provider, 120),
            accountIdentifier,
        };
    }

    async getOnboarding(userId, user) {
        this.requireSeller(user);
        const [application, business, userRow] = await Promise.all([
            this.repository.findApplicationBySellerId(userId),
            this.repository.findBusinessBySellerId(userId),
            this.repository.findUser(userId),
        ]);
        if (!userRow) throw new SellerOnboardingServiceError('User not found.', 404);
        const [ownership, beneficialOwners, verification, documents, payout] = await Promise.all([
            business ? this.repository.findOwnership(business.id) : null,
            business ? this.repository.findBeneficialOwners(business.id) : [],
            this.repository.findVerificationBySellerId(userId),
            this.repository.findDocuments(userId),
            this.repository.findPayoutBySellerId(userId),
        ]);
        return {
            user: {
                id: userRow.id,
                firstName: userRow.first_name,
                middleName: userRow.middle_name,
                lastName: userRow.last_name,
                email: userRow.email,
                phone: userRow.phone,
                emailVerificationStatus: userRow.email_verification_status ?? 'PENDING',
                phoneVerificationStatus: userRow.phone_verification_status ?? 'UNVERIFIED',
            },
            onboarding: safeApplication(application),
            business: safeBusiness(business),
            ownership: safeOwnership(ownership ? {
                ...ownership,
                owner_id_number_plain: this.cipher.decrypt(ownership.owner_id_number_encrypted),
            } : null),
            beneficialOwners: beneficialOwners.map((owner) => ({
                id: owner.id,
                fullName: owner.full_name,
                ownershipPercentage: Number(owner.ownership_percentage),
                status: owner.status,
            })),
            verification: verification ? {
                id: verification.id,
                status: verification.status,
                rejectionReason: verification.rejection_reason ?? null,
                additionalInfoRequest: verification.additional_info_request ?? null,
                reviewDate: verification.review_date,
            } : { status: 'NOT_STARTED', id: null },
            compliance: safeCompliance(application ? {
                ...application,
                government_id_number_plain: this.cipher.decrypt(application.government_id_number_encrypted),
                registration_number_plain: this.cipher.decrypt(application.registration_number_encrypted),
                tax_identification_number_plain: this.cipher.decrypt(application.tax_identification_number_encrypted),
            } : null),
            documents: documents.map(safeDocument),
            payout: safePayout(payout),
            currency: 'PHP',
        };
    }

    async ensureApplication(userId, client) {
        let application = await this.repository.findApplicationBySellerId(userId, client, true);
        if (!application) application = await this.repository.createApplication({ id: this.uuid(), sellerId: userId }, client);
        return application;
    }

    async requireVerifiedEmail(userId, client) {
        const user = await this.repository.findUser(userId, client);
        if (!isEmailVerified(user)) {
            throw new SellerOnboardingServiceError('Verify your email before continuing with sensitive seller onboarding information.', 403);
        }
    }

    requirePreviousStepCompleted(application, step) {
        const requirements = {
            3: { field: 'business_status', allowed: ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'], label: 'Business Identity' },
            4: { field: 'ownership_status', allowed: ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'], label: 'Ownership & Authorization' },
            5: { field: 'compliance_status', allowed: ['INCOMPLETE', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'], label: 'Verification & Compliance' },
        };
        const requirement = requirements[step];
        if (requirement && !requirement.allowed.includes(String(application?.[requirement.field] ?? '').toUpperCase())) {
            throw new SellerOnboardingServiceError(`Complete ${requirement.label} before continuing.`, 409);
        }
    }

    async saveStep({ userId, user, step, data, auditContext = {} }) {
        this.requireSeller(user);
        const currentStep = Number(step);
        if (!Number.isInteger(currentStep) || currentStep < 2 || currentStep > 5) throw new SellerOnboardingServiceError('Only onboarding Steps 2 through 5 are saved here.', 400);

        await this.repository.withTransaction(async (client) => {
            const application = await this.ensureApplication(userId, client);
            this.validateVersion(application, data.version);
            if (currentStep >= 3) await this.requireVerifiedEmail(userId, client);
            this.requirePreviousStepCompleted(application, currentStep);
            if (currentStep <= 4
                && !(currentStep === 2 && ['VERIFIED', 'SELLER_ACTIVATED'].includes(String(application.overall_status ?? '').toUpperCase()))
                && ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(application.compliance_status)
                && !['REJECTED', 'NEEDS_RESUBMISSION'].includes(application.overall_status)) {
                throw new SellerOnboardingServiceError(
                    'Compliance information is under review or approved and cannot be changed until a resubmission is requested.',
                    409
                );
            }

            if (currentStep === 2) {
                let business = await this.repository.findBusinessBySellerId(userId, client, true);
                const businessIsVerified = ['VERIFIED', 'SELLER_ACTIVATED'].includes(String(business?.verification_status ?? '').toUpperCase())
                    || ['VERIFIED', 'SELLER_ACTIVATED'].includes(String(application.overall_status ?? '').toUpperCase());
                if (businessIsVerified && !business) {
                    throw new SellerOnboardingServiceError('The verified business owner link could not be confirmed. Contact TrustNest support to update the shop map location.', 409);
                }
                if (business && businessIsVerified) {
                    const { latitude, longitude } = this.validateBusinessLocation(data.latitude, data.longitude);
                    const updatedBusiness = await this.repository.updateBusinessLocation(business.id, userId, latitude, longitude, client);
                    if (!updatedBusiness) throw new SellerOnboardingServiceError('Only the registered business owner can update this map location.', 403);
                    await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_BUSINESS_MAP_LOCATION_UPDATED', 'LOCATION_UPDATED');
                    return;
                }
                const businessData = this.validateBusiness(data);
                business = business
                    ? await this.repository.updateBusiness(business.id, businessData, client)
                    : await this.repository.createBusiness({ id: this.uuid(), sellerId: userId, ...businessData }, client);
                await this.repository.createMembership({ id: this.uuid(), businessId: business.id, sellerId: userId, email: user.email, businessRole: 'STAFF' }, client);
                await this.repository.updateApplication(application.id, {
                    business_id: business.id,
                    current_step: 3,
                    business_status: 'SUBMITTED',
                    overall_status: 'BUSINESS_CREATED',
                }, client);
                if (!(await this.repository.findVerificationBySellerId(userId, client))) {
                    await this.repository.createVerification({
                        id: this.uuid(), sellerId: userId, governmentIdType: null,
                        storeName: business.display_name, contactPhone: user.phone, contactEmail: user.email,
                    }, client);
                }
                await this.repository.updateLegacySellerProfile(userId, businessData, client);
                await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_BUSINESS_SAVED', 'BUSINESS_CREATED');
                return;
            }

            const business = await this.repository.findBusinessBySellerId(userId, client, true);
            if (!business) throw new SellerOnboardingServiceError('Complete Business Identity before this step.', 409);
            const membership = await this.repository.findMembership(userId, business.id, client);
            if (!membership) throw new SellerOnboardingServiceError('The authenticated seller is not a member of this onboarding business.', 403);

            if (currentStep === 3) {
                const existingOwnership = await this.repository.findOwnership(business.id, client);
                const ownership = this.validateOwnership(
                    data,
                    this.cipher.decrypt(existingOwnership?.owner_id_number_encrypted)
                );
                if (!ownership.isOwner) {
                    const document = await this.repository.findDocumentByIdForSeller(ownership.authorizationDocumentId, userId, client);
                    if (!document || document.document_type !== 'AUTHORIZATION_DOCUMENT'
                        || ['REJECTED', 'NEEDS_RESUBMISSION'].includes(document.status)) {
                        throw new SellerOnboardingServiceError('The authorization document is not associated with this seller or needs replacement.', 403);
                    }
                }
                await this.repository.upsertOwnership({
                    id: this.uuid(), businessId: business.id, sellerId: userId,
                    isOwner: ownership.isOwner, role: ownership.role,
                    ownerRepresentativeName: ownership.ownerRepresentativeName,
                    ownerIdNumberEncrypted: this.cipher.encrypt(ownership.ownerIdNumber),
                    contactNumber: ownership.contactNumber,
                    authorizationType: ownership.authorizationType,
                    authorizationDocumentId: ownership.authorizationDocumentId,
                    status: 'SUBMITTED',
                }, client);
                const membershipRole = ownership.isOwner
                    ? 'OWNER'
                    : ['AUTHORIZED_REPRESENTATIVE', 'MANAGER', 'PARTNER'].includes(ownership.role) ? 'MANAGER' : 'STAFF';
                await this.repository.updateMembershipRole(userId, business.id, membershipRole, client);
                await this.repository.replaceBeneficialOwners(business.id, ownership.beneficialOwners, client);
                await this.repository.updateApplication(application.id, {
                    current_step: 4, ownership_status: 'SUBMITTED', overall_status: 'OWNERSHIP_SUBMITTED',
                }, client);
                await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_OWNERSHIP_SAVED', 'SUBMITTED');
                return;
            }

            if (currentStep === 4) {
                const documents = await this.repository.findDocuments(userId, client);
                const compliance = this.validateCompliance(data, business, documents, {
                    governmentIdNumber: this.cipher.decrypt(application.government_id_number_encrypted),
                    registrationNumber: this.cipher.decrypt(application.registration_number_encrypted),
                    taxIdentificationNumber: this.cipher.decrypt(application.tax_identification_number_encrypted),
                    governmentIdType: application.government_id_type,
                    registrationType: application.registration_type,
                    proofOfAddressType: application.proof_of_address_type,
                });
                await this.repository.updateApplication(application.id, {
                    current_step: 5,
                    compliance_status: 'INCOMPLETE',
                    government_id_type: compliance.governmentIdType,
                    government_id_number_encrypted: this.cipher.encrypt(compliance.governmentIdNumber),
                    registration_type: compliance.registrationType,
                    registration_number: null,
                    registration_number_encrypted: this.cipher.encrypt(compliance.registrationNumber),
                    tax_identification_number: null,
                    tax_identification_number_encrypted: compliance.taxIdentificationNumber
                        ? this.cipher.encrypt(compliance.taxIdentificationNumber)
                        : null,
                    tax_not_applicable: compliance.taxNotApplicable,
                    proof_of_address_type: compliance.proofOfAddressType,
                    overall_status: 'COMPLIANCE_INCOMPLETE',
                }, client);
                const verification = await this.repository.findVerificationBySellerId(userId, client, true);
                await this.repository.updateVerification(verification.id, { government_id_type: compliance.governmentIdType }, client);
                await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_COMPLIANCE_SAVED', 'INCOMPLETE');
                return;
            }

            const existingPayout = await this.repository.findPayoutBySellerId(userId, client, true);
            if (existingPayout && ['VERIFIED', 'SUSPENDED'].includes(existingPayout.verification_status)) {
                throw new SellerOnboardingServiceError('Changes to a verified or suspended payout account require an authorized administrative reset.', 409);
            }
            const payout = this.validatePayout(
                data,
                this.cipher.decrypt(existingPayout?.account_identifier_encrypted)
            );
            await this.repository.upsertPayout({
                id: this.uuid(), sellerId: userId, businessId: business.id,
                method: payout.method, accountHolderName: payout.accountHolderName,
                provider: payout.provider,
                accountIdentifierEncrypted: this.cipher.encrypt(payout.accountIdentifier),
                accountIdentifierLast4: payout.accountIdentifier.slice(-4),
            }, client);
            await this.repository.updateApplication(application.id, {
                current_step: 5, payout_status: 'SUBMITTED', overall_status: 'PAYOUT_SUBMITTED',
            }, client);
            await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_PAYOUT_SAVED', 'SUBMITTED');
        });

        return this.getOnboarding(userId, user);
    }

    async uploadDocument({ userId, user, file, documentType, auditContext = {} }) {
        this.requireSeller(user);
        if (!file) throw new SellerOnboardingServiceError('A verification document is required.', 400);
        const normalizedType = normalizeDocumentType(documentType);
        if (!DOCUMENT_TYPES.has(normalizedType)) throw new SellerOnboardingServiceError('Unsupported verification document type.', 400);
        if (file.size > 12 * 1024 * 1024) throw new SellerOnboardingServiceError('Verification documents must be 12 MB or smaller.', 400);
        if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(String(file.mimetype).toLowerCase())) throw new SellerOnboardingServiceError('Only PDF, JPEG, PNG, and WebP verification documents are accepted.', 400);
        if (!hasExpectedFileSignature(file.mimetype, file.buffer)) throw new SellerOnboardingServiceError('The uploaded file content does not match its declared document type.', 400);
        await this.requireVerifiedEmail(userId);

        const business = await this.repository.findBusinessBySellerId(userId);
        if (!business) throw new SellerOnboardingServiceError('Complete Business Identity before uploading documents.', 409);
        const application = await this.repository.findApplicationBySellerId(userId);
        if (application && (application.compliance_status === 'VERIFIED'
            || ['COMPLIANCE_APPROVED', 'SELLER_ACTIVATED', 'SUSPENDED'].includes(application.overall_status))) {
            throw new SellerOnboardingServiceError('Approved or suspended verification evidence cannot be changed through seller onboarding.', 409);
        }
        const verification = await this.repository.findVerificationBySellerId(userId);
        if (!verification) throw new SellerOnboardingServiceError('Verification record is not ready. Save Business Identity and retry.', 409);

        const storageKey = `seller-onboarding/${userId}/${verification.id}/${normalizedType}/${this.uuid()}`;
        try {
            await this.uploadSensitiveFile(file.buffer, file.mimetype, storageKey);
        } catch (error) {
            throw new SellerOnboardingServiceError('Secure document storage is unavailable. Nothing was submitted; please retry later.', error.status ?? 503);
        }

        try {
            const document = await this.repository.withTransaction(async (client) => {
                const saved = await this.repository.insertDocument({
                    id: this.uuid(), verificationId: verification.id, documentType: normalizedType,
                    storageKey, fileName: text(file.originalname, 180), fileSize: file.size,
                    mimeType: file.mimetype,
                }, client);
                await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_DOCUMENT_UPLOADED', 'SUBMITTED', { documentType: normalizedType });
                return saved;
            });
            return { document: safeDocument(document) };
        } catch (error) {
            if (this.deleteSensitiveFile) await this.deleteSensitiveFile(storageKey).catch(() => { });
            throw new SellerOnboardingServiceError('The document could not be recorded. Please retry the upload.', 503);
        }
    }

    async submit({ userId, user, auditContext = {} }) {
        this.requireSeller(user);
        const userRow = await this.repository.findUser(userId);
        if (!userRow) throw new SellerOnboardingServiceError('User not found.', 404);
        if (!isEmailVerified(userRow)) throw new SellerOnboardingServiceError('Verify your email before submitting sensitive seller compliance information.', 403);

        await this.repository.withTransaction(async (client) => {
            const application = await this.ensureApplication(userId, client);
            if (['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(application.compliance_status)) return;
            const business = await this.repository.findBusinessBySellerId(userId, client, true);
            const ownership = business ? await this.repository.findOwnership(business.id, client) : null;
            const documents = await this.repository.findDocuments(userId, client);
            const payout = await this.repository.findPayoutBySellerId(userId, client, true);
            if (!business || !ownership) throw new SellerOnboardingServiceError('Complete Business Identity and Ownership & Authorization first.', 409);
            if (!['SUBMITTED', 'VERIFIED'].includes(ownership.status)) throw new SellerOnboardingServiceError('Ownership information is incomplete.', 409);
            if (!payout || payout.currency !== 'PHP' || !['SUBMITTED', 'VERIFIED'].includes(payout.verification_status)) throw new SellerOnboardingServiceError('Set up a PHP payout method before submitting.', 409);
            const compliance = this.validateCompliance({
                governmentIdType: application.government_id_type,
                governmentIdNumber: this.cipher.decrypt(application.government_id_number_encrypted),
                registrationType: application.registration_type,
                registrationNumber: this.cipher.decrypt(application.registration_number_encrypted),
                taxIdentificationNumber: this.cipher.decrypt(application.tax_identification_number_encrypted),
                taxNotApplicable: application.tax_not_applicable,
                proofOfAddressType: application.proof_of_address_type,
            }, business, documents);
            const verification = await this.repository.findVerificationBySellerId(userId, client, true);
            await this.repository.updateVerification(verification.id, {
                status: 'SUBMITTED',
                government_id_type: compliance.governmentIdType,
                submission_date: new Date().toISOString(),
            }, client);
            await this.verificationRepository.insertVerificationLog({
                id: this.uuid(), verificationId: verification.id, action: 'SUBMITTED',
                note: 'Seller submitted the five-step onboarding application for review.',
                previousStatus: verification.status, newStatus: 'SUBMITTED', performedBy: userId,
            }, client);
            await this.repository.updateApplication(application.id, {
                compliance_status: 'SUBMITTED', overall_status: 'COMPLIANCE_SUBMITTED', current_step: 5,
            }, client);
            await this.repository.updateLegacyVerificationStatus(userId, 'PENDING', false, client);
            await this.businessRepository.syncBusinessVerificationStatus(userId, 'PENDING', client);
            await this.writeAudit(client, auditContext, userId, business.id, 'SELLER_ONBOARDING_SUBMITTED', 'SUBMITTED', { verificationId: verification.id });
        });
        return this.getOnboarding(userId, user);
    }

    async reviewPayout({ payoutId, adminId, status, reason, auditContext = {} }) {
        const normalizedStatus = String(status ?? '').trim().toUpperCase();
        if (!['VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION'].includes(normalizedStatus)) throw new SellerOnboardingServiceError('Invalid payout verification status.', 400);
        const result = await this.repository.withTransaction(async (client) => {
            const payout = await this.repository.findPayoutById(payoutId, client);
            if (!payout) throw new SellerOnboardingServiceError('Payout account not found.', 404);
            if (payout.currency !== 'PHP') throw new SellerOnboardingServiceError('Unsupported payout currency.', 409);
            if (normalizedStatus !== 'VERIFIED' && !text(reason, 500)) throw new SellerOnboardingServiceError('A reason is required for payout rejection or resubmission.', 400);
            const updated = await this.repository.updatePayoutVerification(payoutId, normalizedStatus, text(reason, 500), adminId, client);
            const application = await this.repository.findApplicationBySellerId(payout.seller_id, client, true);
            if (application) {
                await this.repository.updateApplication(application.id, {
                    payout_status: normalizedStatus,
                    overall_status: normalizedStatus === 'VERIFIED' ? 'PAYOUT_VERIFIED' : 'PAYOUT_NEEDS_RESUBMISSION',
                }, client);
            }
            const activation = await this.repository.syncSellerActivation(payout.seller_id, client);
            if (activation && activation.previous_seller_activated !== activation.seller_activated) {
                await this.writeAudit(client, auditContext, adminId, payout.business_id, 'SELLER_ACTIVATION_CHANGED', activation.seller_activated ? 'SELLER_ACTIVATED' : 'LOCKED', { sellerId: payout.seller_id });
            }
            await this.writeAudit(client, auditContext, adminId, payout.business_id, 'ADMIN_PAYOUT_REVIEWED', normalizedStatus, { payoutId, reason: text(reason, 500), sellerId: payout.seller_id });
            return updated;
        });
        return { payout: safePayout(result) };
    }

    async writeAudit(client, context, actorId, businessId, action, status, metadata = {}) {
        await this.repository.writeAudit({
            actorId, action, businessId, status, metadata,
            ipAddress: context.ipAddress ?? null,
            userAgent: context.userAgent ?? null,
        }, client);
    }
}

module.exports = {
    SellerOnboardingService,
    SellerOnboardingServiceError,
    BUSINESS_TYPES,
    DOCUMENT_TYPES,
    PAYOUT_METHODS,
    WORKFLOW_STATUSES,
};
