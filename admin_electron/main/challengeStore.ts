import { randomBytes } from 'crypto';

/** Duration in ms before an OTP challenge expires. Default: 10 minutes. */
export const OTP_CHALLENGE_TTL_MS = 10 * 60 * 1000;

export interface OtpChallenge {
  /** The backend otpSessionId — never leaves this module or the main process. */
  backendOtpSessionId: string;
  maskedEmail?: string;
  expiresIn?: number;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

/**
 * In-memory, main-process-only OTP challenge store.
 *
 * Security invariants:
 * - challengeId is a cryptographically random 32-byte hex nonce.
 * - backendOtpSessionId is stored ONLY in this map — never sent to the renderer.
 * - Each challenge is single-use: consume() deletes it immediately after resolution.
 * - Expired challenges are rejected and deleted on access.
 * - The entire map is destroyed on application exit (never written to disk).
 */
export class OtpChallengeStore {
  private readonly challenges = new Map<string, OtpChallenge>();
  private readonly ttlMs: number;

  constructor(ttlMs = OTP_CHALLENGE_TTL_MS) {
    this.ttlMs = ttlMs;
  }

  /**
   * Stores a new OTP challenge and returns a cryptographically random challengeId.
   * Any previously stored challenge is cleared first (superseded login attempt).
   *
   * @param backendOtpSessionId - The backend-issued OTP session UUID (never returned to renderer).
   * @param maskedEmail - Safe to return to renderer.
   * @param expiresIn - Hint from backend (seconds).
   * @returns Opaque challengeId safe to send to the renderer.
   */
  public create(
    backendOtpSessionId: string,
    maskedEmail?: string,
    expiresIn?: number
  ): string {
    // Clear all existing challenges when a new login supersedes them
    this.challenges.clear();

    const challengeId = randomBytes(32).toString('hex');
    const now = Date.now();

    this.challenges.set(challengeId, {
      backendOtpSessionId,
      maskedEmail,
      expiresIn,
      createdAt: now,
      expiresAt: now + this.ttlMs,
      used: false,
    });

    return challengeId;
  }

  /**
   * Consumes and returns the backend otpSessionId for a given challengeId.
   *
   * - Returns null if the challenge does not exist.
   * - Throws 'OTP_EXPIRED' if the challenge has expired.
   * - Throws 'OTP_INVALID' if the challenge has already been used.
   * - Deletes the challenge immediately after successful retrieval (single-use).
   */
  public consume(challengeId: string): string | null {
    const challenge = this.challenges.get(challengeId);

    if (!challenge) {
      return null;
    }

    // Delete expired challenge and report
    if (Date.now() > challenge.expiresAt) {
      this.challenges.delete(challengeId);
      throw new OtpChallengeExpiredError('OTP challenge has expired. Please sign in again.');
    }

    // Guard against double-use (belt-and-suspenders; map deletion is the primary guard)
    if (challenge.used) {
      this.challenges.delete(challengeId);
      throw new OtpChallengeInvalidError('OTP challenge has already been used.');
    }

    // Single-use: delete immediately
    this.challenges.delete(challengeId);

    return challenge.backendOtpSessionId;
  }

  /**
   * Clears all active challenges.
   * Called on logout and application shutdown.
   */
  public clearAll(): void {
    this.challenges.clear();
  }

  /** Returns number of active (non-expired) challenges. For testing only. */
  public activeCount(): number {
    const now = Date.now();
    let count = 0;
    for (const challenge of this.challenges.values()) {
      if (!challenge.used && Date.now() <= challenge.expiresAt) {
        count++;
      }
    }
    return count;
  }

  /** Returns true if a challengeId is currently stored (used for tests). */
  public has(challengeId: string): boolean {
    return this.challenges.has(challengeId);
  }
}

export class OtpChallengeExpiredError extends Error {
  readonly code = 'OTP_EXPIRED' as const;
  constructor(message: string) {
    super(message);
    this.name = 'OtpChallengeExpiredError';
  }
}

export class OtpChallengeInvalidError extends Error {
  readonly code = 'OTP_INVALID' as const;
  constructor(message: string) {
    super(message);
    this.name = 'OtpChallengeInvalidError';
  }
}
