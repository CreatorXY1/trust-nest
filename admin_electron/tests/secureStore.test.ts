import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SecureSessionStore } from '../main/secureStore';
import fs from 'fs';
import path from 'path';
import os from 'os';

const { mockState } = vi.hoisted(() => ({
  mockState: { isEncryptionAvailable: true },
}));

vi.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir(),
  },
  safeStorage: {
    isEncryptionAvailable: () => mockState.isEncryptionAvailable,
    encryptString: (plaintext: string) => {
      if (!mockState.isEncryptionAvailable) {
        throw new Error('safeStorage encryption unavailable');
      }
      // Simple reversible mock encryption (base64 prefix)
      return Buffer.from(`ENC:${Buffer.from(plaintext).toString('base64')}`);
    },
    decryptString: (buffer: Buffer) => {
      if (!mockState.isEncryptionAvailable) {
        throw new Error('safeStorage decryption unavailable');
      }
      const str = buffer.toString('utf8');
      if (!str.startsWith('ENC:')) {
        throw new Error('Ciphertext corrupt or invalid format');
      }
      const base64 = str.slice(4);
      return Buffer.from(base64, 'base64').toString('utf8');
    },
  },
}));

describe('SecureSessionStore (OS safeStorage & Fail-Closed Behavior)', () => {
  let tempDir: string;
  let testFilePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnest-secstore-test-'));
    testFilePath = path.join(tempDir, 'session.enc');
    mockState.isEncryptionAvailable = true;
  });

  afterEach(() => {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {
      // Cleanup
    }
  });

  it('reports ready when safeStorage encryption is available', () => {
    const store = new SecureSessionStore(testFilePath);
    expect(store.isReady()).toBe(true);
  });

  it('saves session as encrypted binary (no plaintext on disk)', () => {
    const store = new SecureSessionStore(testFilePath);
    const secretToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.super-secret-admin-token';

    store.saveSession(secretToken);

    expect(fs.existsSync(testFilePath)).toBe(true);
    const rawDiskContent = fs.readFileSync(testFilePath, 'utf8');

    // Confirm secret token is NOT plaintext on disk
    expect(rawDiskContent).not.toContain(secretToken);
    expect(rawDiskContent).toContain('ENC:');
  });

  it('decrypts and returns stored session successfully', () => {
    const store = new SecureSessionStore(testFilePath);
    const secretToken = 'admin-jwt-token-xyz';

    store.saveSession(secretToken);
    expect(store.hasStoredSession()).toBe(true);

    const session = store.getSession();
    expect(session).not.toBeNull();
    expect(session?.token).toBe(secretToken);
    expect(session?.savedAt).toBeDefined();
  });

  it('FAILS CLOSED when OS encryption is unavailable (zero plaintext fallback)', () => {
    mockState.isEncryptionAvailable = false;
    const store = new SecureSessionStore(testFilePath);

    expect(store.isReady()).toBe(false);

    // Attempting to save MUST throw StorageError and NOT write unencrypted credentials
    expect(() => store.saveSession('sensitive-token')).toThrow(
      'OS safeStorage encryption is unavailable. Plaintext credential persistence is prohibited.'
    );

    // Verify no file was created on disk
    expect(fs.existsSync(testFilePath)).toBe(false);
  });

  it('handles corrupt or tampered session files safely without crashing', () => {
    // Write corrupt unencrypted data to file
    fs.writeFileSync(testFilePath, Buffer.from('NOT_ENCRYPTED_CORRUPT_BYTES'));

    const store = new SecureSessionStore(testFilePath);
    expect(store.hasStoredSession()).toBe(true);

    // Reading should safely return null and clear the corrupted file
    const session = store.getSession();
    expect(session).toBeNull();
    expect(fs.existsSync(testFilePath)).toBe(false);
  });

  it('clears session successfully', () => {
    const store = new SecureSessionStore(testFilePath);
    store.saveSession('token-to-delete');
    expect(store.hasStoredSession()).toBe(true);

    store.clearSession();
    expect(store.hasStoredSession()).toBe(false);
    expect(store.getSession()).toBeNull();
  });

  it('does NOT determine authentication validity (Job 2.3 handles auth)', () => {
    const store = new SecureSessionStore(testFilePath);
    store.saveSession('any-raw-string');
    const session = store.getSession();

    // Store returns token payload only, NEVER sets authenticated = true
    expect(session).toHaveProperty('token');
    expect(session).toHaveProperty('savedAt');
    expect((session as any).authenticated).toBeUndefined();
    expect((session as any).role).toBeUndefined();
  });
});
