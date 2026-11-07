/**
 * Centralized Role-Based Access Control (RBAC) for HET Portal frontend.
 *
 * Roles:  BUYER | SELLER | ADMIN
 *
 * Usage:
 *   import { hasPermission, PERMISSIONS } from '../utils/rbac';
 *   if (hasPermission(user, PERMISSIONS.VIEW_SELLER_DASHBOARD)) { ... }
 */

// ── Roles ──────────────────────────────────────────────────────
export const ROLES = Object.freeze({
  BUYER: 'buyer',
  SELLER: 'seller',
  ADMIN: 'admin',
});

// ── Permissions ────────────────────────────────────────────────
export const PERMISSIONS = Object.freeze({
  // Buyer
  BROWSE_PRODUCTS: 'browse_products',
  PLACE_ORDER: 'place_order',
  VIEW_ORDER_HISTORY: 'view_order_history',
  MANAGE_ADDRESSES: 'manage_addresses',
  LEAVE_REVIEW: 'leave_review',
  VIEW_BUYER_DASHBOARD: 'view_buyer_dashboard',

  // Seller
  VIEW_SELLER_DASHBOARD: 'view_seller_dashboard',
  MANAGE_PRODUCTS: 'manage_products',
  MANAGE_LISTINGS: 'manage_listings',
  MANAGE_ORDERS: 'manage_orders',
  MANAGE_INVENTORY: 'manage_inventory',
  VIEW_ANALYTICS: 'view_analytics',
  MANAGE_STORE_PROFILE: 'manage_store_profile',

  // Messaging (shared)
  SEND_MESSAGES: 'send_messages',
  VIEW_MESSAGES: 'view_messages',

  // Admin
  VIEW_ADMIN_DASHBOARD: 'view_admin_dashboard',
  MANAGE_USERS: 'manage_users',
  MANAGE_CATEGORIES: 'manage_categories',
  VIEW_PLATFORM_ANALYTICS: 'view_platform_analytics',
  MODERATE_CONTENT: 'moderate_content',
});

// ── Role → Permissions mapping ─────────────────────────────────
const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.BUYER]: new Set([
    PERMISSIONS.BROWSE_PRODUCTS,
    PERMISSIONS.PLACE_ORDER,
    PERMISSIONS.VIEW_ORDER_HISTORY,
    PERMISSIONS.MANAGE_ADDRESSES,
    PERMISSIONS.LEAVE_REVIEW,
    PERMISSIONS.VIEW_BUYER_DASHBOARD,
    PERMISSIONS.SEND_MESSAGES,
    PERMISSIONS.VIEW_MESSAGES,
  ]),

  [ROLES.SELLER]: new Set([
    PERMISSIONS.VIEW_SELLER_DASHBOARD,
    PERMISSIONS.MANAGE_PRODUCTS,
    PERMISSIONS.MANAGE_LISTINGS,
    PERMISSIONS.MANAGE_ORDERS,
    PERMISSIONS.MANAGE_INVENTORY,
    PERMISSIONS.VIEW_ANALYTICS,
    PERMISSIONS.MANAGE_STORE_PROFILE,
    PERMISSIONS.SEND_MESSAGES,
    PERMISSIONS.VIEW_MESSAGES,
  ]),

  [ROLES.ADMIN]: new Set([
    // Admin inherits all seller permissions
    PERMISSIONS.VIEW_SELLER_DASHBOARD,
    PERMISSIONS.MANAGE_PRODUCTS,
    PERMISSIONS.MANAGE_LISTINGS,
    PERMISSIONS.MANAGE_ORDERS,
    PERMISSIONS.MANAGE_INVENTORY,
    PERMISSIONS.VIEW_ANALYTICS,
    PERMISSIONS.MANAGE_STORE_PROFILE,
    PERMISSIONS.SEND_MESSAGES,
    PERMISSIONS.VIEW_MESSAGES,
    // Admin-only
    PERMISSIONS.VIEW_ADMIN_DASHBOARD,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.MANAGE_CATEGORIES,
    PERMISSIONS.VIEW_PLATFORM_ANALYTICS,
    PERMISSIONS.MODERATE_CONTENT,
  ]),
});

// ── Helpers ────────────────────────────────────────────────────

/**
 * Normalise the role string from a user object.
 * @param {object|null} user
 * @returns {string} lowercase role or empty string
 */
function normalizeRole(user) {
  return String(user?.role ?? '').toLowerCase();
}

/**
 * Check whether a user has a specific permission.
 * @param {object|null} user  – user object with at least `{ role }`.
 * @param {string} permission – one of PERMISSIONS values.
 * @returns {boolean}
 */
export function hasPermission(user, permission) {
  const role = normalizeRole(user);
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

/**
 * Check whether a user has **any** of the listed permissions.
 */
export function hasAnyPermission(user, permissions) {
  return permissions.some((p) => hasPermission(user, p));
}

/**
 * Check whether the user holds a specific role.
 * @param {object|null} user
 * @param {string} role – one of ROLES values.
 * @returns {boolean}
 */
export function hasRole(user, role) {
  return normalizeRole(user) === role;
}

/**
 * True when the user is a qualified business seller.
 */
export function isQualifiedSeller(user) {
  return (
    hasRole(user, ROLES.SELLER) &&
    String(user?.seller_type ?? '').toLowerCase() === 'business'
  );
}

/**
 * True when the user is an admin.
 */
export function isAdmin(user) {
  return hasRole(user, ROLES.ADMIN);
}

/**
 * True when the user may access the seller portal
 * (qualified seller or admin).
 */
export function canAccessSellerPortal(user) {
  return isAdmin(user) || isQualifiedSeller(user);
}
