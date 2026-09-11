import { describe, it, expect } from 'vitest';
import { maskSensitive } from '../main/apiClient';

describe('Safe Logging & Sensitive Credential Masking', () => {
  it('masks JWT format tokens from log output', () => {
    const rawLog = 'User login token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEyMyJ9.signaturePart123';
    const masked = maskSensitive(rawLog);

    expect(masked).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(masked).toContain('[REDACTED_JWT]');
  });

  it('masks Authorization Bearer header tokens', () => {
    const rawLog = 'Outgoing header: Authorization: Bearer custom_secret_session_token_12345';
    const masked = maskSensitive(rawLog);

    expect(masked).not.toContain('custom_secret_session_token_12345');
    expect(masked).toContain('Bearer [REDACTED_TOKEN]');
  });

  it('masks passwords in JSON formatted logs', () => {
    const rawLog = '{"email":"admin@trustnest.com","password":"SuperSecretPassword!","action":"login"}';
    const masked = maskSensitive(rawLog);

    expect(masked).not.toContain('SuperSecretPassword!');
    expect(masked).toContain('"password":"[REDACTED]"');
    expect(masked).toContain('"email":"admin@trustnest.com"');
  });

  it('masks access codes, secrets, and api keys in logs', () => {
    const rawLog = 'Provided code: access_code="ADM-9988-CODE" and secret="internal-shared-secret"';
    const masked = maskSensitive(rawLog);

    expect(masked).not.toContain('ADM-9988-CODE');
    expect(masked).not.toContain('internal-shared-secret');
    expect(masked).toContain('access_code="[REDACTED]"');
    expect(masked).toContain('secret="[REDACTED]"');
  });

  it('leaves standard non-sensitive diagnostic logs unchanged', () => {
    const safeLog = 'Main window initialized at 1200x780. Electron sandbox active.';
    expect(maskSensitive(safeLog)).toBe(safeLog);
  });
});
