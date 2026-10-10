# Database fingerprint comparison

- Before: C:\Users\Jeffrey Autentico\trust-nest\scripts\release\.e2e-output\invalid-t0.json (captured 2026-10-01T12:26:59.800Z)
- After: C:\Users\Jeffrey Autentico\trust-nest\scripts\release\.e2e-output\invalid-t1.json (captured 2026-10-01T12:27:05.062Z)
- Manifest: store-hub-stage6-s603-v1 (sha cb6ac26d3bc24da4...) vs store-hub-stage6-s603-v1 (sha cb6ac26d3bc24da4...)
- Manifest checksum: MATCH
- Target: MATCH

## Table fingerprints

- Added tables (0): none
- Removed tables (0): none
- Unchanged: 82
- Changed: 0

## Schema inventory

- tables: added=0 removed=0 changed=0
- columns: added=0 removed=0 changed=0
- constraints: added=0 removed=0 changed=0
- indexes: added=0 removed=0 changed=0
- triggers: added=0 removed=0 changed=0
- functions: added=0 removed=0 changed=0
## Ledgers

- release: before=error(relation "release_migration_history" does not exist) after=error(relation "release_migration_history" does not exist) added=[-] removed=[-]
- delivery: before=2 after=2 added=[-] removed=[-]

## Runtime gates

- Before: CAPABILITY_MANAGEMENT=CLOSED, DELIVERY_COMPLETION=CLOSED, EVIDENCE_RETENTION=CLOSED, EXTERNAL_PROVIDER_AUTHENTICATION=CLOSED, MULTI_SELLER_DELIVERY=CLOSED
- After: CAPABILITY_MANAGEMENT=CLOSED, DELIVERY_COMPLETION=CLOSED, EVIDENCE_RETENTION=CLOSED, EXTERNAL_PROVIDER_AUTHENTICATION=CLOSED, MULTI_SELLER_DELIVERY=CLOSED

## Declared mutations (candidate counts)

| Mutation | Before | After |
|---|---|---|
| users-seller-type | 0 | 0 |
| users-preferred-currency | 0 | 0 |
| users-admin-role | 0 | 0 |
| products-currency-price | 0 | 0 |
| memberships-legacy-label | 0 | 0 |

## Check outcome changes

- None.

Unexplained differences are stop conditions (S6-03 R2/R3). Expected differences must be
attributed to the release expected-diff declaration before sign-off.

## Control failures

- release ledger is unreadable after release

**Comparison control result: FAIL.**
