# Fix Cross-Portal Authentication Bug

> **Workspace:** c:\Users\Jeffrey Autentico\trust-nest

---

**User**

Fix Critical Cross-Portal Authentication and Buyer Account Auto-Provisioning Bug

## Context

(Check the provided screenshots first.)

I found a critical authentication and portal-isolation bug in the TrustNest application.

TrustNest has separate Store Hub/business accounts and Buyer Portal accounts. Store Hub business employees include roles such as:

- Manager
- Seller
- Delivery

These Store Hub accounts must NOT automatically become Buyer Portal accounts simply because the authenticated user navigates to the Buyer Portal URL.

## Confirmed Bug

The bug can currently be reproduced approximately as follows:

1. Log in using a Store Hub Manager account.
2. The authenticated manager is correctly taken to:

   `http://localhost:5173/manager`

3. Without logging out, manually change the URL to:

   `http://localhost:5173/`

4. The application allows the Store Hub Manager session to enter the Buyer Portal.
5. The application displays the Buyer Portal landing page.
6. The system then appears to automatically create/provision a Buyer account from the Store Hub Manager's existing account information.
7. The resulting Buyer Portal profile shows the same person's information with:

   `Role: buyer`

This behavior is incorrect.

The same problem must be investigated and prevented for all Store Hub business employee roles, including Manager, Seller, and Delivery.

## Evidence From Screenshots

The screenshots show three important states:

1. A Manager is authenticated at `/manager`.
2. The same browser session is then at the Buyer Portal root `/`.
3. The Buyer Portal `/profile` page shows the authenticated business user as a Buyer and exposes Buyer Portal functionality.

This demonstrates that the application is not enforcing strict authentication/portal isolation between Store Hub and Buyer Portal.

## Required Security and Architecture Behavior

A Store Hub account must remain a Store Hub account.

A user authenticated as:

- `manager`
- `seller`
- `delivery`

must NOT be automatically converted, duplicated, provisioned, or registered as a Buyer merely because they access the Buyer Portal URL.

Changing the URL must never be treated as a valid mechanism for changing the user's portal or role.

The application must determine portal access from the authenticated user's actual server-side identity, role, account type, and authorized portal capabilities—not from the URL alone.

## Expected Behavior

When an authenticated Store Hub employee manually navigates from:

`/manager`

to:

`/`

the application must NOT:

- create a Buyer account;
- silently create a Buyer profile;
- assign `buyer` role;
- copy the Store Hub user's information into a Buyer account;
- mutate the user's existing role;
- create a second account representing the same person;
- grant Buyer Portal permissions;
- expose Buyer Portal pages;
- expose Buyer Portal API functionality;
- treat the Store Hub employee as a Buyer.

Instead, the application must detect that the authenticated session belongs to a Store Hub/business account and prevent unauthorized Buyer Portal access.

The user should be redirected to the appropriate Store Hub portal/dashboard for their authenticated role, or to another explicitly defined safe destination.

For example:

```text
Manager  -> /manager
Seller   -> /seller
Delivery -> /delivery
Buyer    -> / or Buyer Portal routes
````

The exact redirect destination must follow the existing TrustNest architecture rather than introducing a new routing convention unnecessarily.

## Important Requirement: Do Not Fix This With Frontend Routing Alone

Do NOT implement a superficial solution such as simply hiding Buyer Portal components or adding a frontend redirect.

Investigate the entire authentication and authorization flow.

Determine:

1. How the current authenticated session is identified.
2. How the application determines the user's role/account type.
3. How `/` decides whether to treat the authenticated user as a Buyer.
4. Where Buyer account/profile provisioning occurs.
5. Whether Buyer provisioning is triggered by:

   * frontend initialization;
   * route loading;
   * authentication context;
   * `/api/auth/me`;
   * Buyer profile initialization;
   * database lookup;
   * account creation API;
   * middleware;
   * another service.
6. Why a Store Hub account is currently eligible for Buyer provisioning.
7. Whether the backend has insufficient portal/role authorization checks.
8. Whether an existing Store Hub identity can be incorrectly reused as a Buyer identity.
9. Whether the same vulnerability affects Manager, Seller, and Delivery accounts.
10. Whether any API endpoint can be called directly to reproduce the same unauthorized provisioning behavior without using the browser UI.

## Security Requirements

Enforce portal isolation at the authorization boundary.

The backend must independently verify that the authenticated account is authorized to use Buyer Portal functionality before allowing Buyer-specific operations.

Do not trust:

* the URL;
* frontend route state;
* localStorage values;
* client-side role values;
* frontend navigation state;
* manually supplied role/account-type fields.

The server-side authenticated identity and persisted authorization model must be the source of truth.

If a Store Hub employee attempts to access Buyer Portal functionality, the request must fail closed or redirect to the correct Store Hub portal according to the existing architecture.

## Preserve Legitimate Buyer Registration

Do not break legitimate Buyer registration.

A new Buyer should still be able to register/authenticate through the intended Buyer Portal registration flow.

The fix must distinguish between:

```text
Legitimate Buyer account
        vs.
Store Hub business employee account
```

Do not solve the problem by globally disabling Buyer account creation.

Instead, identify why an already-authenticated Store Hub account is being incorrectly treated as eligible for Buyer provisioning.

## Investigate Existing Account/Role Model First

Before changing code, inspect the repository and determine the actual current architecture.

Identify:

* User/account model
* Buyer identity/profile model
* Store Hub employee/business membership model
* Manager role
* Seller role
* Delivery role
* Authentication/session model
* AuthContext or equivalent frontend authentication state
* `/api/auth/me`
* portal guards
* route guards
* Buyer provisioning logic
* Store Hub provisioning logic
* account creation endpoints
* role assignment logic
* middleware
* authorization helpers
* database constraints/relationships

Do not assume that the existing documentation accurately represents the current implementation. Treat the repository and database schema as the source of truth.

## Reproduction Tests Required

After implementing the fix, verify at minimum:

### Test 1 — Manager isolation

1. Log in as Manager.
2. Confirm access to `/manager`.
3. Manually navigate to `/`.
4. Confirm Buyer Portal is NOT displayed.
5. Confirm no Buyer account/profile is created.
6. Confirm Manager role/account remains unchanged.

### Test 2 — Seller isolation

1. Log in as Seller.
2. Manually navigate to `/`.
3. Confirm Buyer Portal is NOT displayed.
4. Confirm no Buyer account/profile is created.
5. Confirm Seller role/account remains unchanged.

### Test 3 — Delivery isolation

1. Log in as Delivery.
2. Manually navigate to `/`.
3. Confirm Buyer Portal is NOT displayed.
4. Confirm no Buyer account/profile is created.
5. Confirm Delivery role/account remains unchanged.

### Test 4 — Legitimate Buyer

1. Log in/register as a legitimate Buyer.
2. Navigate to `/`.
3. Confirm normal Buyer Portal functionality still works.
4. Confirm the Buyer account is not affected by the Store Hub isolation fix.

### Test 5 — Direct API access

Attempt to call Buyer-specific authenticated API endpoints while using:

* Manager session
* Seller session
* Delivery session

The backend must reject unauthorized access rather than relying solely on frontend routing.

### Test 6 — Existing accounts

Verify that the fix does not modify or corrupt existing:

* Manager accounts
* Seller accounts
* Delivery accounts
* Buyer accounts
* Business memberships

## Regression Checks

Also verify that:

* Store Hub login still works.
* Manager routing still works.
* Seller routing still works.
* Delivery routing still works.
* Buyer login still works.
* Buyer registration still works.
* `/api/auth/me` still returns the correct authenticated identity and authorization context.
* Logout still works correctly.
* Session persistence still works correctly.
* No cross-portal data becomes visible.
* No duplicate account is created.
* No role is silently changed.
* No Buyer profile is silently created for a Store Hub employee.

## Implementation Constraints

Do not introduce a temporary workaround that merely masks the symptom.

Find and fix the root cause of the unauthorized Buyer provisioning.

Keep the existing TrustNest authentication architecture intact unless a change is actually required for security.

Prefer the smallest correct architectural change that establishes strict portal/account isolation.

Do not weaken existing authorization checks.

Do not create duplicate authentication systems.

Do not rely exclusively on frontend checks.

## Deliverables

After investigating and fixing the issue, report:

1. Root cause.
2. Exact code path responsible for the unintended Buyer provisioning.
3. Why Store Hub accounts were being accepted as Buyers.
4. Files changed.
5. Database/schema changes, if any.
6. Authentication/authorization changes.
7. Portal-isolation behavior after the fix.
8. Tests performed.
9. Results for Manager, Seller, Delivery, and Buyer accounts.
10. Any additional security vulnerabilities discovered during the investigation.

Clearly distinguish:

* confirmed repository facts;
* implemented changes;
* test evidence;
* assumptions or remaining unknowns.

Do not claim the issue is fixed unless the reproduction scenario has been successfully retested.

```

One important improvement over the original prompt is that this treats the issue as a **cross-portal authorization/account-provisioning vulnerability**, not merely a routing bug. The critical requirement is that changing `/manager` to `/` must never cause the application to reinterpret a Store Hub identity as a Buyer identity.
```

**Assistant**

I'll investigate this critical cross-portal authentication vulnerability systematically. Let me start by understanding the project architecture and then trace the authentication/authorization flow to find the root cause.

Now let me read the critical authentication and buyer provisioning files to trace the vulnerability.

I can see the first problem. In `Layout.jsx`, `getAuthenticatedUserPortal` only checks for `seller` and `admin` roles, and defaults everything else (including manager, delivery) to `buyer`. Now let me trace the backend `getMe` and Buyer provisioning logic.

Excellent! Now I can see a key part of the puzzle. The `getMe` method at line 1121-1123 checks `storeHubClaims?.storeHub === true` and returns storeHubContext without further checks. Now let me trace the auth middleware, user role assignment, and where the role is set for Store Hub accounts.

Now let me check the Store Hub workforce/registration services to understand what role is assigned, and also check the ProfilePage and the USER_PUBLIC_SELECT constant.

Store Hub workforce accounts are created with `role='seller'`. But the screenshot shows `Role: buyer`. Let me check the Store Hub registration flow for business managers, USER_PUBLIC_SELECT, and how the Store Hub login signs tokens - and also look at more of the Profile page.

Now I have a clearer picture. Let me verify the key pieces: the Buyer route middleware checks, the hasStoreHubRelationshipForUser method, and whether any buyer profile records are auto-created.

Now I have a complete understanding of the root causes. Let me implement the fixes systematically, starting with the backend authorization layer (the security-critical foundation), then the frontend guards.

First, let me read the BusinessRepository query to replicate the Store Hub relationship check in the auth middleware, then implement Fix 1.

Now let me implement Fix 1: enhance the auth middleware with the Store Hub relationship check. Also enhance requireBuyerAccount to reject Store Hub accounts.

Now update the `requireBuyerAccount` function to reject Store Hub accounts, and also enhance the `requireRoles` check for buyer role.

Backend middleware is fixed. Now let me implement the frontend fixes. First, Fix 2 and 3: update the Layout guards.

Now let me update the authSession.js helpers to be Store Hub aware (Fix 4), then update the ProfilePage (Fixes 5 & 6).

Now let me also check and fix the feedback routes (which lack requireBuyerAccount), and then handle the ProfilePage defensive display. First, let me fix the buyer feedback routes:

Now let me update the ProfilePage with defensive Store Hub handling (Fixes 5 & 6). Let me first read more of the page to understand the complete structure.

---

