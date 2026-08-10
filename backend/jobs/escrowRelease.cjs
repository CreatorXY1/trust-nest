function createReleaseEscrowJob(deps) {
    const { db, releaseOrderEscrow, formatError, ESCROW_AUTO_RELEASE_HOURS } = deps;

    return async function releaseEscrowFundsJob() {
        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const orders = await client.query(
                `SELECT o.*
                   FROM orders o
                  WHERE o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')
                    AND o.updated_at <= NOW() - ($1::text || ' hours')::interval
                    AND EXISTS (
                      SELECT 1
                        FROM escrow_payments ep
                       WHERE ep.order_id = o.id
                         AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED')
                    )
                  ORDER BY o.updated_at ASC
                  LIMIT 200`,
                [String(ESCROW_AUTO_RELEASE_HOURS)]
            );

            let releasedCount = 0;
            for (const order of orders.rows) {
                const releases = await releaseOrderEscrow(client, order, 'AUTO', {
                    performedBy: null,
                    ip: null,
                    userAgent: 'releaseEscrowFundsJob',
                });
                releasedCount += releases.length;
            }

            await client.query('COMMIT');
            if (releasedCount) {
                console.log(`[EscrowReleaseJob] Released ${releasedCount} escrow payment(s).`);
            }
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[EscrowReleaseJob]', formatError(err));
        } finally {
            client.release();
        }
    };
}

module.exports = { createReleaseEscrowJob };
