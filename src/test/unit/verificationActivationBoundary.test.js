import { describe, expect, it, vi } from 'vitest';
import { VerificationService } from '../../../backend/src/services/VerificationService.cjs';

function createService() {
  const repository = {
    withTransaction: vi.fn(async (work) => work({})),
    findVerificationById: vi.fn(async () => ({
      id: 'verification-1',
      seller_id: 'seller-1',
      status: 'SUBMITTED',
    })),
    updateVerificationStatus: vi.fn(async () => ({
      id: 'verification-1',
      seller_id: 'seller-1',
      status: 'VERIFIED',
    })),
    insertVerificationLog: vi.fn(async () => ({})),
    updateVerificationDocumentsStatus: vi.fn(async () => {}),
    updateUserVerificationStatus: vi.fn(async () => ({})),
  };
  const onboardingRepository = {
    findApplicationBySellerId: vi.fn(async () => ({
      id: 'application-1',
      overall_status: 'COMPLIANCE_SUBMITTED',
    })),
    syncComplianceReview: vi.fn(async () => ({})),
    syncSellerActivation: vi.fn(async () => ({
      previous_seller_activated: false,
      seller_activated: false,
    })),
    writeAudit: vi.fn(async () => ({})),
  };
  const service = new VerificationService({
    verificationRepository: repository,
    onboardingRepository,
    businessRepository: { syncBusinessVerificationStatus: vi.fn(async () => ({})) },
    uuid: vi.fn(() => 'audit-id'),
    createNotification: vi.fn(async () => {}),
    formatError: (error) => error?.message ?? 'error',
  });
  service.calculateTrustScore = vi.fn(async () => null);
  return { service, repository, onboardingRepository };
}

describe('five-step verification activation boundary', () => {
  it('reviews compliance without directly granting selling privileges before payout verification', async () => {
    const { service, repository, onboardingRepository } = createService();

    await expect(service.reviewVerification({
      verificationId: 'verification-1',
      adminId: 'admin-1',
      status: 'VERIFIED',
    })).resolves.toMatchObject({ status: 'VERIFIED' });

    expect(repository.updateUserVerificationStatus).toHaveBeenCalledWith(
      'seller-1', 'VERIFIED', false, expect.anything()
    );
    expect(repository.updateVerificationDocumentsStatus).toHaveBeenCalledWith(
      'verification-1', 'VERIFIED', null, expect.anything()
    );
    expect(onboardingRepository.syncComplianceReview).toHaveBeenCalledWith(
      'seller-1', 'VERIFIED', null, expect.anything()
    );
    expect(onboardingRepository.syncSellerActivation).toHaveBeenCalledWith(
      'seller-1', expect.anything()
    );
    expect(onboardingRepository.writeAudit).not.toHaveBeenCalled();
  });
});
