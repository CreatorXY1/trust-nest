export const AUTH_TOKEN_KEY = 'tn_token';

function getSessionStorage() {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage;
}

function getLegacyStorage() {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
}

function normalizeToken(token) {
  return typeof token === 'string' ? token.trim() : '';
}

export function getAuthToken() {
  const sessionStorage = getSessionStorage();
  const sessionToken = normalizeToken(sessionStorage?.getItem(AUTH_TOKEN_KEY));
  if (sessionToken) return sessionToken;

  const legacyStorage = getLegacyStorage();
  const legacyToken = normalizeToken(legacyStorage?.getItem(AUTH_TOKEN_KEY));
  if (!legacyToken) return '';

  sessionStorage?.setItem(AUTH_TOKEN_KEY, legacyToken);
  legacyStorage?.removeItem(AUTH_TOKEN_KEY);
  return legacyToken;
}

export function setAuthToken(token) {
  const nextToken = normalizeToken(token);
  const sessionStorage = getSessionStorage();
  const legacyStorage = getLegacyStorage();

  if (!nextToken) {
    sessionStorage?.removeItem(AUTH_TOKEN_KEY);
    legacyStorage?.removeItem(AUTH_TOKEN_KEY);
    return;
  }

  sessionStorage?.setItem(AUTH_TOKEN_KEY, nextToken);
  legacyStorage?.removeItem(AUTH_TOKEN_KEY);
}

export function clearAuthToken() {
  getSessionStorage()?.removeItem(AUTH_TOKEN_KEY);
  getLegacyStorage()?.removeItem(AUTH_TOKEN_KEY);
}

export function getUserPortal(user) {
  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role === 'seller' && sellerType === 'reseller') return 'reseller';
  if (role === 'seller' || role === 'admin') return 'seller';
  return 'buyer';
}

export function getPortalHome(user) {
  const portal = getUserPortal(user);
  if (portal === 'reseller') return '/reseller/dashboard';
  if (portal === 'seller') return '/seller/dashboard';
  return '/';
}

export function isBuyerUser(user) {
  return String(user?.role ?? '').toLowerCase() === 'buyer';
}
