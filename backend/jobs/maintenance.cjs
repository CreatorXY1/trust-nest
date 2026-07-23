'use strict';

function createMaintenanceJobs({ db, finalizeAccountDeletion, formatError }) {
    async function processDueAccountDeletions() {
        try {
            const dueRes = await db.query(
                `SELECT id
                   FROM users
                  WHERE deleted_at IS NULL
                    AND deletion_scheduled_for IS NOT NULL
                    AND deletion_scheduled_for <= NOW()
                  LIMIT 200`
            );

            for (const row of dueRes.rows) {
                try {
                    await finalizeAccountDeletion(row.id);
                } catch (err) {
                    console.error('[AccountDeletionPurge]', `Failed for user ${row.id}:`, formatError(err));
                }
            }
            if (dueRes.rows.length) {
                console.log(`[AccountDeletionPurge] Processed ${dueRes.rows.length} account(s).`);
            }
        } catch (err) {
            console.error('[AccountDeletionPurge]', formatError(err));
        }
    }

    async function processExpiredArchivedProducts() {
        try {
            const result = await db.query(
                `SELECT COUNT(*)::int AS count
                   FROM products
                  WHERE archived_at IS NOT NULL
                    AND archive_expires_at <= NOW()
                    AND purged_at IS NULL`
            );
            const count = Number.parseInt(result.rows[0]?.count ?? 0, 10);
            if (count > 0) {
                console.log(`[ProductArchivePurge] ${count} product(s) eligible for purge (manual purge required).`);
            }
        } catch (err) {
            console.error('[ProductArchivePurge]', formatError(err));
        }
    }

    return { processDueAccountDeletions, processExpiredArchivedProducts };
}

module.exports = { createMaintenanceJobs };
