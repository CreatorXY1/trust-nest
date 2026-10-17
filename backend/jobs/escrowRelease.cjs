function createReleaseEscrowJob(deps) {
    const { db, io, appendOrderTrackingEvent, formatError, ESCROW_AUTO_RELEASE_HOURS } = deps;

    return async function releaseEscrowFundsJob() {
        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const orders = await client.query(
                `SELECT o.*
                   FROM orders o
                  WHERE o.status = 'DELIVERED'
                    AND COALESCE(
                          (SELECT MAX(ot.created_at)
                             FROM order_tracking ot
                            WHERE ot.order_id = o.id
                              AND ot.status = 'DELIVERED'),
                          o.updated_at
                        ) <= NOW() - ($1::text || ' hours')::interval
                    AND UPPER(COALESCE(o.payment_method, '')) <> 'COD'
                    AND EXISTS (
                      SELECT 1
                        FROM escrow_payments ep
                       WHERE ep.order_id = o.id
                         AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED', 'FROZEN')
                    )
                  ORDER BY o.updated_at ASC
                  LIMIT 200
                  FOR UPDATE OF o SKIP LOCKED`,
                [String(ESCROW_AUTO_RELEASE_HOURS)]
            );

            let reviewCount = 0;
            const reviewedOrderIds = [];
            for (const order of orders.rows) {
                const transitioned = await client.query(
                    `UPDATE orders
                        SET status = 'HANDOVER_VERIFIED',
                            version = version + 1,
                            updated_at = NOW()
                      WHERE id = $1
                        AND status = 'DELIVERED'
                      RETURNING id`,
                    [order.id]
                );
                if (!transitioned.rows[0]) continue;

                await appendOrderTrackingEvent(client, {
                    orderId: order.id,
                    status: 'HANDOVER_VERIFIED',
                    note: `Automatically verified after the ${ESCROW_AUTO_RELEASE_HOURS}-hour delivery review window; Finance & Escrow release is pending.`,
                });
                reviewCount += 1;
                reviewedOrderIds.push(order.id);
            }

            await client.query('COMMIT');
            for (const orderId of reviewedOrderIds) {
                io?.to(`order:${orderId}`).emit('order:updated', { orderId, status: 'HANDOVER_VERIFIED' });
            }
            if (reviewCount) {
                console.log(`[EscrowReviewJob] ${reviewCount} delivered order(s) moved to Finance review; no funds were released.`);
            }
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[EscrowReviewJob]', formatError(err));
        } finally {
            client.release();
        }
    };
}

module.exports = { createReleaseEscrowJob };
