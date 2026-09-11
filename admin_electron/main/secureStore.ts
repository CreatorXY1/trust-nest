import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { StorageError } from '../shared/ipc-contracts';

export interface StoredSession {
  token: string;
  savedAt: string;
}

export class SecureSessionStore {
  private readonly filePath: string;

  constructor(customPath?: string) {
    if (customPath) {
      this.filePath = customPath;
    } else {
      const userDataPath = app.getPath('userData');
      const dir = path.join(userDataPath, 'TrustNestAdminSystem');
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      this.filePath = path.join(dir, 'session.enc');
    }
  }

  /**
   * Checks if safeStorage OS-level encryption is available.
   */
  public isReady(): boolean {
    try {
      return typeof safeStorage?.isEncryptionAvailable === 'function' &&
        safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  /**
   * Checks if an encrypted session file exists on disk.
   * Does NOT decrypt and does NOT imply that the session is valid or authenticated.
   */
  public hasStoredSession(): boolean {
    try {
      return fs.existsSync(this.filePath) && fs.statSync(this.filePath).size > 0;
    } catch {
      return false;
    }
  }

  /**
   * Persists session token encrypted with OS-backed safeStorage.
   * FAILS CLOSED: Refuses to write if encryption is unavailable. No plaintext fallback.
   */
  public saveSession(token: string): void {
    if (!this.isReady()) {
      throw new StorageError(
        'OS safeStorage encryption is unavailable. Plaintext credential persistence is prohibited.'
      );
    }

    if (!token || typeof token !== 'string') {
      throw new StorageError('Invalid token provided for secure storage.');
    }

    const payload: StoredSession = {
      token,
      savedAt: new Date().toISOString(),
    };

    const serialized = JSON.stringify(payload);
    const encryptedBuffer = safeStorage.encryptString(serialized);

    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Write binary buffer to file
    fs.writeFileSync(this.filePath, encryptedBuffer);
  }

  /**
   * Decrypts and retrieves stored session.
   * If corrupt or invalid, clears corrupt file and returns null.
   * NOTE: A returned session is NOT validated; Job 2.3 handles /api/auth/me server validation.
   */
  public getSession(): StoredSession | null {
    if (!fs.existsSync(this.filePath)) {
      return null;
    }

    if (!this.isReady()) {
      throw new StorageError(
        'Cannot read session: OS safeStorage encryption is unavailable on this system.'
      );
    }

    try {
      const encryptedBuffer = fs.readFileSync(this.filePath);
      if (encryptedBuffer.length === 0) {
        return null;
      }

      const decryptedString = safeStorage.decryptString(encryptedBuffer);
      const parsed = JSON.parse(decryptedString) as StoredSession;

      if (!parsed || typeof parsed.token !== 'string') {
        this.clearSession();
        return null;
      }

      return parsed;
    } catch {
      // Corrupt or tampered file: fail-safe clear without leaking secrets
      this.clearSession();
      return null;
    }
  }

  /**
   * Removes session file safely.
   */
  public clearSession(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        fs.unlinkSync(this.filePath);
      }
    } catch {
      // Best effort removal
    }
  }

  /**
   * For testing purposes: returns store path.
   */
  public getStorePath(): string {
    return this.filePath;
  }
}
