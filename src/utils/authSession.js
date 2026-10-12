export const AUTH_TOKEN_KEY = 'tn_token';
// Trusted-device tokens are stored in localStorage, keyed per user+portal so
// they are device-specific and customer/seller states stay isolated.
const DEVICE_TOKEN_PREFIX = 'tn_dt_';

function getLocalStorage() {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
}

function normalizeToken(token) {
  return typeof token === 'string' ? token.trim() : '';
}

// ── Session token (JWT) ──────────────────────────────────────────────────────
//
// The JWT is stored in localStorage so it is shared across all tabs in the
// same browser.  sessionStorage is tab-scoped — each new tab starts empty,
// which caused the AuthContext bootstrap to see no token and render the app
// as unauthenticated even when the user had an active session in another tab.
//
// Security trade-off (intentional, documented):
//   • localStorage is accessible to JavaScript on the same origin, so a
//     successful XSS attack could read the token.  This is the same risk
//     that already exists for the trusted-device tokens (separate key) which
//     have always lived in localStorage.
//   • The backend performs server-side token revocation via Redis on every
//     logout call (/api/auth/logout → revokeToken).  A stolen token cannot
//     be replayed after the user logs out.
//   • Helmet CSP is active on the backend, providing XSS mitigation.
//   • JWT TTL is 7 days (JWT_EXPIRES_IN env).  Short-lived tokens bound risk.
//
// Future: migrate to HttpOnly, SameSite=Strict cookies once the deployment
// topology moves client and API onto a shared apex domain (prerequisite for
// SameSite cookies across the Google OAuth server-side redirect flow).

/**
 * Read the current JWT session token.
 * Returns an empty string when no token is stored.
 */
export function getAuthToken() {
  return normalizeToken(getLocalStorage()?.getItem(AUTH_TOKEN_KEY));
}

/**
 * Store the JWT so it is accessible across all browser tabs.
 *
 * The `persistent` parameter is retained for API compatibility but no longer
 * changes the storage location — all sessions now live in localStorage.
 * It is kept so callers that distinguish trusted-device vs. normal logins
 * continue to compile without changes.
 *
 * @param {string}  token
 * @param {boolean} [persistent=false] Accepted but currently a no-op;
 *   retained for call-site compatibility.
 */
export function setAuthToken(token, persistent = false) {
  void persistent; // storage location is always localStorage; see module comment
  const nextToken = normalizeToken(token);
  const ls = getLocalStorage();
  if (!nextToken) {
    ls?.removeItem(AUTH_TOKEN_KEY);
    return;
  }
  ls?.setItem(AUTH_TOKEN_KEY, nextToken);
}

export function clearAuthToken() {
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
  if (!portal || !token) return;
  const cleanToken = String(token).trim();
  const ls = getLocalStorage();
  if (userId) {
    ls?.setItem(deviceTokenKey(userId, portal), cleanToken);
  }
  ls?.setItem(`${DEVICE_TOKEN_PREFIX}${portal}_latest`, cleanToken);
}

/**
 * Read the trusted-device token for a given user+portal combination.
 * If userId is not supplied, resolves the latest device token stored for the portal.
 * Returns an empty string when none is stored.
 */
export function getDeviceToken(userId, portal) {
  if (!portal) return '';
  const ls = getLocalStorage();
  if (userId) {
    const specific = normalizeToken(ls?.getItem(deviceTokenKey(userId, portal)));
    if (specific) return specific;
  }
  const latest = normalizeToken(ls?.getItem(`${DEVICE_TOKEN_PREFIX}${portal}_latest`));
  if (latest) return latest;

  if (!userId && ls) {
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (key && key.startsWith(`${DEVICE_TOKEN_PREFIX}${portal}_`)) {
        const val = normalizeToken(ls.getItem(key));
        if (val) return val;
      }
    }
  }
  return '';
}

/**
 * Remove the trusted-device token for a given user+portal.
 * Called on normal logout so the next login on this device goes through OTP
 * (the token will not survive a logout; only a Remember-Me re-login reinstates it).
 */
export function clearDeviceToken(userId, portal) {
  if (!portal) return;
  const ls = getLocalStorage();
  if (userId) {
    ls?.removeItem(deviceTokenKey(userId, portal));
  }
  ls?.removeItem(`${DEVICE_TOKEN_PREFIX}${portal}_latest`);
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

const STORE_HUB_INTERFACE_PORTAL = {
  manager: 'manager',
  seller: 'seller',
  delivery: 'delivery',
};

const STORE_HUB_PORTAL_HOME = {
  manager: '/manager',
  seller: '/seller/dashboard',
  delivery: '/delivery',
};

export function getUserPortal(user, storeHubContext = null) {
  if (storeHubContext) {
    const iface = String(storeHubContext.interface ?? '').toLowerCase();
    if (STORE_HUB_INTERFACE_PORTAL[iface]) {
      return STORE_HUB_INTERFACE_PORTAL[iface];
    }
    return 'store_hub';
  }
  const role = String(user?.role ?? '').toLowerCase();
  if (role === 'store_hub') return 'store_hub';
  if (role === 'seller') return 'seller';
  if (role === 'admin') return 'admin';
  if (role === 'buyer') return 'buyer';
  return 'unknown';
}

export function getPortalHome(user, storeHubContext = null) {
  if (storeHubContext) {
    const iface = String(storeHubContext.interface ?? '').toLowerCase();
    if (STORE_HUB_PORTAL_HOME[iface]) {
      return STORE_HUB_PORTAL_HOME[iface];
    }
    return '/store-hub/status';
  }
  const portal = getUserPortal(user, null);
  if (portal === 'store_hub') return '/store-hub/register-business';
  if (portal === 'seller') return '/seller/dashboard';
  if (portal === 'buyer') return '/buyer/dashboard';
  // Unknown or Admin identities must not be routed into a customer/seller
  // workspace. The public home route is safe while the backend rejects any
  // unsupported role at protected endpoints.
  return '/';
}

export function isBuyerUser(user, storeHubContext = null) {
  if (storeHubContext) {
    return false;
  }
  return String(user?.role ?? '').toLowerCase() === 'buyer';
}
