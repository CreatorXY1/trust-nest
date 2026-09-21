import { describe, expect, it } from 'vitest';
import {
  ADMIN_CHANNELS,
  CASE_TYPES,
  CreateGrantIpcSchema,
  CreateRfiIpcSchema,
  RFI_PRIORITIES,
  RFI_STATUSES,
  UploadRfiAttachmentIpcSchema,
} from '../shared/ipc-contracts';

describe('Job 2.8 — Governed Case Dockets & RFIs', () => {
  it('exposes exactly the 18 explicit collaboration channels', () => {
    const channels = Object.entries(ADMIN_CHANNELS)
      .filter(([key]) => key.startsWith('COLLABORATION_'))
      .map(([, value]) => value)
      .sort();

    expect(channels).toHaveLength(18);
    expect(new Set(channels).size).toBe(18);
    expect(channels.every((channel) => channel.startsWith('collaboration:'))).toBe(true);
  });

  it('keeps the case and RFI enums closed', () => {
    expect(CASE_TYPES).toEqual([
      'ORDER_EXCEPTION',
      'HANDOVER_FAILURE',
      'DISPUTE_INVESTIGATION',
      'MERCHANT_CATALOG_INVESTIGATION',
    ]);
    expect(RFI_PRIORITIES).toEqual(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
    expect(RFI_STATUSES).toEqual(['OPEN', 'ACKNOWLEDGED', 'RESPONDED', 'RESOLVED', 'REJECTED', 'CANCELLED']);
  });

  it('enforces the 14-day grant TTL at the IPC boundary', () => {
    const base = {
      adminId: '00000000-0000-4000-8000-000000000001',
      caseType: 'ORDER_EXCEPTION',
      caseId: 'order-1',
      reason: 'Need read-only docket context for an active investigation',
    };

    expect(CreateGrantIpcSchema.safeParse({ ...base, ttlHours: 336 }).success).toBe(true);
    expect(CreateGrantIpcSchema.safeParse({ ...base, ttlHours: 337 }).success).toBe(false);
    expect(CreateGrantIpcSchema.safeParse({ ...base, ttlHours: 0 }).success).toBe(false);
  });

  it('enforces RFI subject, question, priority, and due-hour bounds', () => {
    const base = {
      caseType: 'ORDER_EXCEPTION',
      caseId: 'order-1',
      targetTeam: 'FINANCE_AND_ESCROW',
      subject: 'Confirm held-payment state',
      question: 'Please confirm the current held-payment state and related audit event.',
    };

    expect(CreateRfiIpcSchema.safeParse({ ...base, priority: 'URGENT', dueHours: 24 }).success).toBe(true);
    expect(CreateRfiIpcSchema.safeParse({ ...base, priority: 'INVALID' }).success).toBe(false);
    expect(CreateRfiIpcSchema.safeParse({ ...base, dueHours: 23 }).success).toBe(false);
    expect(CreateRfiIpcSchema.safeParse({ ...base, dueHours: 337 }).success).toBe(false);
  });

  it('rejects client-supplied attachment phase and non-ArrayBuffer payloads', () => {
    const base = {
      rfiId: '00000000-0000-4000-8000-000000000002',
      fileName: 'evidence.pdf',
      mimeType: 'application/pdf',
      fileBuffer: new ArrayBuffer(4),
    };

    expect(UploadRfiAttachmentIpcSchema.safeParse(base).success).toBe(true);
    expect(UploadRfiAttachmentIpcSchema.safeParse({ ...base, phase: 'RESPONSE' }).success).toBe(false);
    expect(UploadRfiAttachmentIpcSchema.safeParse({ ...base, fileBuffer: Buffer.from('x') }).success).toBe(false);
  });

  it('does not define a generic HTTP or storage-capability channel', () => {
    const values = Object.values(ADMIN_CHANNELS);
    expect(values.some((channel) => /api-request|http-request|generic|storage|signed-url/i.test(channel))).toBe(false);
  });
});
