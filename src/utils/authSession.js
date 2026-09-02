export const AUTH_TOKEN_KEY = 'tn_token';
// Trusted-device tokens are stored in localStorage, keyed per user+portal so
// they are device-specific and customer/seller states stay isolated.
const DEVICE_TOKEN_PREFIX = 'tn_dt_';

function getSessionStorage() {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage;
}

function getLocalStorage() {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
}

function normalizeToken(token) {
  return typeof token === 'string' ? token.trim() : '';
}

// ── Session token (JWT) ──────────────────────────────────────────────────────

export function getAuthToken() {
  const ss = getSessionStorage();
  const sessionToken = normalizeToken(ss?.getItem(AUTH_TOKEN_KEY));
  if (sessionToken) return sessionToken;

  // Migrate any token that was previously stored in localStorage to sessionStorage.
  const ls = getLocalStorage();
  const legacyToken = normalizeToken(ls?.getItem(AUTH_TOKEN_KEY));
  if (legacyToken) {
    ss?.setItem(AUTH_TOKEN_KEY, legacyToken);
    ls?.removeItem(AUTH_TOKEN_KEY);
  }
  return legacyToken;
}

/**
 * Store the JWT.
 * @param {string} token
 * @param {boolean} [persistent=false] When true the token is also written to
 *   localStorage so the session survives browser restarts (used when the
 *   backend recognised a trusted device and skipped OTP).
 */
export function setAuthToken(token, persistent = false) {
  const nextToken = normalizeToken(token);
  const ss = getSessionStorage();
  const ls = getLocalStorage();

  if (!nextToken) {
    ss?.removeItem(AUTH_TOKEN_KEY);
    ls?.removeItem(AUTH_TOKEN_KEY);
    return;
  }

  ss?.setItem(AUTH_TOKEN_KEY, nextToken);

  if (persistent) {
    // Also persist in localStorage so a browser restart restores the session.
    ls?.setItem(AUTH_TOKEN_KEY, nextToken);
  } else {
    // Remove any previously-persisted copy so the session stays tab-scoped.
    ls?.removeItem(AUTH_TOKEN_KEY);
  }
}

export function clearAuthToken() {
  getSessionStorage()?.removeItem(AUTH_TOKEN_KEY);
  getLocalStorage()?.removeItem(AUTH_TOKEN_KEY);
}

// ── Trusted-device tokens ────────────────────────────────────────────────────
// These are long-lived (30 days) and stored in localStorage so they survive
// browser restarts.  They are keyed by userId+portal to ensure
// customer and seller trust states are completely isolated.

function deviceTokenKey(userId, portal) {
  return `${DEVICE_TOKEN_PREFIX}${portal}_${userId}`;
}

/**
 * Persist a plaintext trusted-device token returned by the backend after a
 * successful OTP+RememberMe login.
 */
export function setDeviceToken(userId, portal, token) {
  if (!userId || !portal || !token) return;
  getLocalStorage()?.setItem(deviceTokenKey(userId, portal), String(token).trim());
}

/**
 * Read the trusted-device token for a given user+portal combination.
 * Returns an empty string when none is stored.
 */
export function getDeviceToken(userId, portal) {
  if (!userId || !portal) return '';
  return normalizeToken(getLocalStorage()?.getItem(deviceTokenKey(userId, portal)));
}

/**
 * Remove the trusted-device token for a given user+portal.
 * Called on normal logout so the next login on this device goes through OTP
 * (the token will not survive a logout; only a Remember-Me re-login reinstates it).
 */
export function clearDeviceToken(userId, portal) {
  if (!userId || !portal) return;
  getLocalStorage()?.removeItem(deviceTokenKey(userId, portal));
}

/**
 * Remove ALL trusted-device tokens stored in this browser (all users, all
 * portals).  Used as a safety sweep — e.g. after a password change/reset.
 */
export function clearAllDeviceTokens() {
  const ls = getLocalStorage();
  if (!ls) return;
  const keysToRemove = [];
  for (let i = 0; i < ls.length; i++) {
    const key = ls.key(i);
    if (key && key.startsWith(DEVICE_TOKEN_PREFIX)) keysToRemove.push(key);
  }
  keysToRemove.forEach((k) => ls.removeItem(k));
}

// ── Portal / role helpers ────────────────────────────────────────────────────

export function getUserPortal(user) {
  const role = String(user?.role ?? '').toLowerCase();
  if (role === 'seller' || role === 'admin') return 'seller';
  return 'buyer';
}

export function getPortalHome(user) {
  const portal = getUserPortal(user);
  if (portal === 'seller') return '/seller/dashboard';
  return '/buyer/dashboard';
}

export function isBuyerUser(user) {
  return String(user?.role ?? '').toLowerCase() === 'buyer';
}
