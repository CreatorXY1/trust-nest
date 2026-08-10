# Test Seller Cleanup Guide

This guide describes the process to permanently remove test seller accounts and their associated data from the TrustNest platform.

## Prerequisites

- Node.js installed
- Database connection configured in `.env` file (`DATABASE_URL`)

## Step 1: Audit Test Sellers

First, run the audit script to identify potential test sellers and gather related data:

```bash
node scripts/audit_test_sellers.cjs
```

This script:
1. Identifies test sellers by email/name/store_name containing "test"
2. Gathers related data counts (products, orders, reviews, etc.)
3. Writes an audit log to `test_sellers_audit_log.json`

**Customization**: You can modify the test seller identification criteria in `scripts/audit_test_sellers.cjs` if needed.

## Step 2: Review Audit Log

Open `test_sellers_audit_log.json` and verify the sellers listed are indeed test accounts that should be deleted.

## Step 3: Delete Test Sellers

Run the deletion script:

```bash
node scripts/delete_test_sellers.cjs
```

This script:
1. Loads sellers from the audit log (or accepts comma-separated seller IDs if no audit log exists)
2. Displays the list of sellers to delete
3. Requires manual confirmation (type "DELETE" to proceed)
4. Uses database transactions to ensure atomicity
5. Leverages existing foreign key `ON DELETE CASCADE` constraints for cascading deletion
6. Writes a deletion log to `test_sellers_deletion_log.json`

## Step 4: Validate Removal

Run the validation script to confirm all test seller data has been removed:

```bash
node scripts/validate_test_seller_removal.cjs
```

This script:
1. Verifies sellers no longer exist
2. Checks for orphaned data
3. Writes a validation report to `test_sellers_validation_report.json`

## Log Files

All operations produce JSON log files for audit and compliance purposes:

- `test_sellers_audit_log.json`: Initial audit data
- `test_sellers_deletion_log.json`: Record of deleted sellers
- `test_sellers_validation_report.json`: Post-deletion validation results

## Safety Features

- **Manual confirmation**: Requires typing "DELETE" to proceed
- **Transactions**: All deletions are atomic - if any error occurs, everything is rolled back
- **Cascading deletes**: Uses database foreign keys to ensure no orphaned records
- **Validation**: Post-deletion checks confirm everything is removed
