import { describe, expect, it, vi } from 'vitest';
import {
  SellerOnboardingService,
  SellerOnboardingServiceError,
} from '../../../backend/src/services/SellerOnboardingService.cjs';

const seller = { id: 'seller-1', role: 'seller', seller_type: 'business', email: 'seller@example.com', phone: '09170000000' };

function createService(repository = {}) {
  return new SellerOnboardingService({
    repository: {
      findApplicationBySellerId: vi.fn(async () => null),
      findBusinessBySellerId: vi.fn(async () => null),
      findUser: vi.fn(async () => ({ ...seller, first_name: 'Test', last_name: 'Seller', email_verification_status: 'VERIFIED', email_verified_at: new Date().toISOString() })),
      findOwnership: vi.fn(async () => null),
      findBeneficialOwners: vi.fn(async () => []),
      findVerificationBySellerId: vi.fn(async () => null),
      findDocuments: vi.fn(async () => []),
      findPayoutBySellerId: vi.fn(async () => null),
      ...repository,
    },
    businessRepository: {},
    verificationRepository: {},
    uuid: vi.fn(() => 'generated-id'),
    uploadSensitiveFile: vi.fn(),
    sensitiveDataKey: 'test-encryption-key',
  });
}

describe('SellerOnboardingService security and scope rules', () => {
  it('rejects a business outside the Davao City marketplace scope', () => {
    const service = createService();
    expect(() => service.validateBusiness({
      businessType: 'CORPORATION', legalBusinessName: 'Example Inc', storeBrandName: 'Example',
      businessAddress: 'Address', barangay: 'Barangay', city: 'Cebu City', region: 'Cebu',
      postalCode: '6000', country: 'Philippines', businessContactNumber: '0917',
    })).toThrow('Davao City');
  });

  it.each([
    [3, { business_status: 'NOT_STARTED' }, 'Business Identity'],
    [4, { business_status: 'SUBMITTED', ownership_status: 'INCOMPLETE' }, 'Ownership & Authorization'],
    [5, { business_status: 'SUBMITTED', ownership_status: 'SUBMITTED', compliance_status: 'NOT_STARTED' }, 'Verification & Compliance'],
  ])('rejects Step %s saves when the previous step is incomplete', async (step, application, requiredStep) => {
    const service = createService({
      findApplicationBySellerId: vi.fn(async () => ({ id: 'app-1', version: 0, ...application })),
      withTransaction: async (work) => work({}),
    });

    await expect(service.saveStep({
      userId: seller.id,
      user: seller,
      step,
      data: { version: 0 },
    })).rejects.toMatchObject({
      status: 409,
      message: `Complete ${requiredStep} before continuing.`,
    });
  });

  it('rejects non-PHP payout currency at the service boundary', () => {
    const service = createService();
    expect(() => service.validatePayout({
      currency: 'USD', method: 'BANK_ACCOUNT', accountHolderName: 'Test Seller',
      provider: 'Test Bank', accountIdentifier: '1234567890',
    })).toThrow('fixed to PHP');
  });

  it('accepts a valid company identity but requires registration evidence during compliance validation', () => {
    const service = createService();
    const business = { business_type: 'CORPORATION' };
    const compliance = {
      governmentIdType: 'Philippine Passport', governmentIdNumber: 'P-123',
      registrationType: 'SEC', registrationNumber: 'SEC-123',
      taxIdentificationNumber: 'TIN-123', taxNotApplicable: false,
      proofOfAddressType: 'Business Permit',
    };
    expect(() => service.validateBusiness({
      businessType: 'Corporation', legalBusinessName: 'Example Corp', storeBrandName: 'Example',
      businessAddress: 'Davao address', barangay: 'Poblacion', city: 'Davao City', region: 'Davao del Sur',
      latitude: '7.073100', longitude: '125.612800',
      postalCode: '8000', country: 'Philippines', businessContactNumber: '0917',
    })).not.toThrow();
    expect(() => service.validateCompliance(compliance, business, [
      { document_type: 'GOVERNMENT_ID_FRONT', status: 'SUBMITTED' },
      { document_type: 'PROOF_OF_ADDRESS', status: 'SUBMITTED' },
    ])).toThrow(/business registration/);
    expect(() => service.validateCompliance(compliance, business, [
      { document_type: 'GOVERNMENT_ID_FRONT', status: 'SUBMITTED' },
      { document_type: 'BUSINESS_REGISTRATION', status: 'SUBMITTED' },
      { document_type: 'PROOF_OF_ADDRESS', status: 'SUBMITTED' },
    ])).not.toThrow();
  });

  it('fails closed when a private document upload is interrupted', async () => {
    const insertDocument = vi.fn();
    const service = createService({
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1', business_type: 'SOLE_PROPRIETOR' })),
      findVerificationBySellerId: vi.fn(async () => ({ id: 'verification-1' })),
      insertDocument,
    });
    service.uploadSensitiveFile = vi.fn(async () => { throw Object.assign(new Error('storage down'), { status: 503 }); });

    await expect(service.uploadDocument({
      userId: seller.id,
      user: seller,
      documentType: 'GOVERNMENT_ID_FRONT',
      file: { size: 10, mimetype: 'application/pdf', originalname: 'id.pdf', buffer: Buffer.from('%PDF-1.7') },
    })).rejects.toMatchObject({ status: 503 });
    expect(insertDocument).not.toHaveBeenCalled();
  });

  it('rejects a spoofed verification document before private storage', async () => {
    const service = createService({
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1', business_type: 'SOLE_PROPRIETOR' })),
      findVerificationBySellerId: vi.fn(async () => ({ id: 'verification-1' })),
    });

    await expect(service.uploadDocument({
      userId: seller.id,
      user: seller,
      documentType: 'GOVERNMENT_ID_FRONT',
      file: { size: 10, mimetype: 'application/pdf', originalname: 'id.pdf', buffer: Buffer.from('not a pdf') },
    })).rejects.toMatchObject({ status: 400 });
    expect(service.uploadSensitiveFile).not.toHaveBeenCalled();
  });

  it('does not allow an ordinary seller to overwrite a verified payout account', async () => {
    const service = createService({
      findApplicationBySellerId: vi.fn(async () => ({ id: 'app-1', version: 0, overall_status: 'PAYOUT_VERIFIED' })),
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1', business_type: 'SOLE_PROPRIETOR' })),
      findMembership: vi.fn(async () => ({ business_id: 'business-1', business_role: 'OWNER' })),
      findPayoutBySellerId: vi.fn(async () => ({ id: 'payout-1', verification_status: 'VERIFIED' })),
      withTransaction: async (work) => work({}),
    });

    await expect(service.saveStep({
      userId: seller.id,
      user: seller,
      step: 5,
      data: { version: 0, method: 'BANK_ACCOUNT', accountHolderName: 'Test Seller', provider: 'Test Bank', accountIdentifier: '1234567890' },
    })).rejects.toMatchObject({ status: 409 });
  });

  it('preserves encrypted payout data when a seller resumes with only a masked account value', async () => {
    const upsertPayout = vi.fn(async () => ({}));
    const service = createService({
      findApplicationBySellerId: vi.fn(async () => ({
        id: 'app-1', version: 0, overall_status: 'PAYOUT_SUBMITTED', compliance_status: 'SUBMITTED',
      })),
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1' })),
      findMembership: vi.fn(async () => ({ business_id: 'business-1', business_role: 'OWNER' })),
      findPayoutBySellerId: vi.fn(async () => ({
        id: 'payout-1', business_id: 'business-1', verification_status: 'SUBMITTED', currency: 'PHP',
        account_identifier_encrypted: service.cipher.encrypt('1234567890'),
        account_identifier_last4: '7890', method: 'BANK_ACCOUNT', account_holder_name: 'Test Seller', provider: 'Test Bank',
      })),
      upsertPayout,
      updateApplication: vi.fn(async () => ({})),
      writeAudit: vi.fn(async () => { }),
      withTransaction: async (work) => work({}),
    });

    await service.saveStep({
      userId: seller.id,
      user: seller,
      step: 5,
      data: { version: 0, method: 'BANK_ACCOUNT', accountHolderName: 'Test Seller', provider: 'Test Bank', accountIdentifier: '' },
    });

    expect(upsertPayout).toHaveBeenCalledOnce();
    expect(service.cipher.decrypt(upsertPayout.mock.calls[0][0].accountIdentifierEncrypted)).toBe('1234567890');
  });

  it('requires email verification before sensitive onboarding steps', async () => {
    const service = createService({
      findUser: vi.fn(async () => ({ ...seller, email_verification_status: 'PENDING', email_verified_at: null })),
      findApplicationBySellerId: vi.fn(async () => ({ id: 'app-1', version: 0, overall_status: 'BUSINESS_CREATED' })),
      withTransaction: async (work) => work({}),
    });
    await expect(service.saveStep({
      userId: seller.id,
      user: seller,
      step: 3,
      data: { version: 0 },
    })).rejects.toMatchObject({ status: 403 });
  });

  it('accepts a legacy verified seller when the status is VERIFIED even if timestamp is still null', async () => {
    const updateApplication = vi.fn(async () => ({}));
    const service = createService({
      findUser: vi.fn(async () => ({ ...seller, email_verification_status: 'VERIFIED', email_verified_at: null })),
      findApplicationBySellerId: vi.fn(async () => ({ id: 'app-1', version: 0, overall_status: 'BUSINESS_CREATED', business_status: 'SUBMITTED', ownership_status: 'NOT_STARTED' })),
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1', business_type: 'SOLE_PROPRIETOR' })),
      findMembership: vi.fn(async () => ({ business_id: 'business-1', business_role: 'OWNER' })),
      findOwnership: vi.fn(async () => ({ id: 'ownership-1', status: 'SUBMITTED', registrant_role: 'OWNER', owner_id_number_plain: 'ID-123' })),
      upsertOwnership: vi.fn(async () => ({})),
      replaceBeneficialOwners: vi.fn(async () => ({})),
      updateMembershipRole: vi.fn(async () => ({})),
      updateApplication,
      writeAudit: vi.fn(async () => { }),
      withTransaction: async (work) => work({}),
    });

    await expect(service.saveStep({
      userId: seller.id,
      user: seller,
      step: 3,
      data: {
        version: 0,
        isOwner: true,
        role: 'OWNER',
        ownerRepresentativeName: 'Test Seller',
        ownerIdNumber: 'ID-123',
        contactNumber: '0917',
        authorizationType: 'Ownership Declaration',
        authorizationDocumentId: 'doc-1',
        beneficialOwners: [{ fullName: 'Test Seller', ownershipPercentage: 100 }],
      },
    })).resolves.toBeTruthy();
    expect(updateApplication).toHaveBeenCalled();
  });

  it('does not let a non-owner attach another seller document as authorization', async () => {
    const service = createService({
      findApplicationBySellerId: vi.fn(async () => ({ id: 'app-1', version: 0, overall_status: 'BUSINESS_CREATED' })),
      findBusinessBySellerId: vi.fn(async () => ({ id: 'business-1', business_type: 'CORPORATION' })),
      findMembership: vi.fn(async () => ({ business_id: 'business-1', business_role: 'STAFF' })),
      updateMembershipRole: vi.fn(async () => ({ business_id: 'business-1', business_role: 'MANAGER' })),
      findDocumentByIdForSeller: vi.fn(async () => null),
      withTransaction: async (work) => work({}),
    });

    await expect(service.saveStep({
      userId: seller.id,
      user: seller,
      step: 3,
      data: {
        version: 0,
        isOwner: false,
        role: 'AUTHORIZED_REPRESENTATIVE',
        ownerRepresentativeName: 'Business Owner',
        ownerIdNumber: 'ID-123',
        contactNumber: '0917',
        authorizationType: 'Authorization Letter',
        authorizationDocumentId: 'document-from-someone-else',
        beneficialOwners: [],
      },
    })).rejects.toBeInstanceOf(SellerOnboardingServiceError);
  });

  it('returns only masked/non-sensitive onboarding data to the seller', async () => {
    const service = createService({
      findApplicationBySellerId: vi.fn(async () => ({
        id: 'app-1', current_step: 4, account_status: 'ACCOUNT_CREATED', business_status: 'SUBMITTED',
        ownership_status: 'SUBMITTED', compliance_status: 'INCOMPLETE', payout_status: 'NOT_STARTED',
        overall_status: 'COMPLIANCE_INCOMPLETE', seller_activated: false, version: 1,
        government_id_type: 'Passport', government_id_number_encrypted: 'not-plaintext',
        registration_number: null, registration_number_encrypted: 'not-plaintext',
        tax_identification_number: null, tax_identification_number_encrypted: 'not-plaintext',
      })),
    });
    const result = await service.getOnboarding(seller.id, seller);

    expect(result.currency).toBe('PHP');
    expect(JSON.stringify(result)).not.toContain('not-plaintext');
    expect(result.compliance.governmentIdNumber).toBe('');
    expect(result.compliance.governmentIdNumberMasked).toBeNull();
    expect(result).not.toHaveProperty('governmentIdNumber');
  });
});
