# Database fingerprint comparison

- Before: _s603_T0.json (captured 2026-09-30T12:47:14.924Z)
- After: _s603_T1.json (captured 2026-09-30T12:47:31.138Z)
- Manifest: store-hub-stage6-s603-v1 (sha 64f9d20607f84ef3...) vs store-hub-stage6-s603-v1 (sha 64f9d20607f84ef3...)
- Manifest checksum: MATCH

## Table fingerprints

- Added tables (1): release_migration_history
- Removed tables (0): none
- Unchanged: 81
- Changed: 1

| Table | Rows before -> after | Content digest before -> after |
|---|---|---|
| delivery_migration_history | 0 -> 2 | ... -> 52548e17b214... |

## Ledgers

- release: before=error(relation "release_migration_history" does not exist) after=8 added=[2026093001:APPLIED, 2026093002:APPLIED, 2026093003:APPLIED, 2026093004:APPLIED, 2026093005:APPLIED, 2026093006:RECONCILED, 2026093007:RECONCILED, 2026093008:RECONCILED] removed=[-]
- delivery: before=0 after=2 added=[2026092501:LEDGERED, 2026092502:LEDGERED] removed=[-]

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
