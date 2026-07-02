require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        console.log('=== Starting Test Sellers Audit ===\n');

        // Step 1: Identify potential test sellers (customize these criteria as needed
        const testSellerRes = await pool.query(`
            SELECT 
                id,
                email,
                name,
                store_name,
                business_type,
                seller_type,
                role,
                seller_can_sell,
                created_at,
                is_verified
            FROM users 
            WHERE 
                role = 'seller'
                AND (
                    email ILIKE '%test%' OR 
                    name ILIKE '%test%' OR 
                    store_name ILIKE '%test%'
                )
                AND deleted_at IS NULL
        `);

        const testSellers = testSellerRes.rows;
        console.log(`Found ${testSellers.length} potential test sellers:\n`);
        console.table(testSellers);

        // Step 2: For each test seller, gather related data
        const auditData = [];

        for (const seller of testSellers) {
            const [
                productsRes,
                ordersRes,
                reviewsRes,
                conversationsRes,
                disputesRes,
                sellerWalletRes,
                escrowPaymentsRes,
                sellerVerificationsRes,
                trustScoresRes,
                sellerBadgesRes,
                sellerRiskFlagsRes,
                adminSellerActionsRes
            ] = await Promise.all([
                pool.query('SELECT COUNT(*) AS count FROM products WHERE seller_id = $1', [seller.id]),
                pool.query(`
                    SELECT COUNT(DISTINCT o.id) AS count 
                    FROM orders o 
                    JOIN order_items oi ON o.id = oi.order_id 
                    WHERE oi.seller_id = $1
                `, [seller.id]),
                pool.query(`
                    SELECT COUNT(r.*) AS count 
                    FROM reviews r 
                    JOIN products p ON r.product_id = p.id 
                    WHERE p.seller_id = $1
                `, [seller.id]),
                pool.query('SELECT COUNT(*) AS count FROM conversations WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT COUNT(*) AS count FROM disputes WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM seller_wallets WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT COUNT(*) AS count FROM escrow_payments WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM seller_verifications WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM trust_scores WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM seller_badges WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM seller_risk_flags WHERE seller_id = $1', [seller.id]),
                pool.query('SELECT * FROM admin_seller_actions WHERE seller_id = $1', [seller.id])
            ]);

            auditData.push({
                seller,
                productsCount: productsRes.rows[0].count,
                ordersCount: ordersRes.rows[0].count,
                reviewsCount: reviewsRes.rows[0].count,
                conversationsCount: conversationsRes.rows[0].count,
                disputesCount: disputesRes.rows[0].count,
                hasWallet: sellerWalletRes.rows.length > 0,
                escrowPaymentsCount: escrowPaymentsRes.rows[0].count,
                hasVerification: sellerVerificationsRes.rows.length > 0,
                hasTrustScore: trustScoresRes.rows.length > 0,
                badgesCount: sellerBadgesRes.rows.length,
                riskFlagsCount: sellerRiskFlagsRes.rows.length,
                adminActionsCount: adminSellerActionsRes.rows.length
            });
        }

        // Step 3: Write audit log to file
        const auditLogPath = path.join(__dirname, '../test_sellers_audit_log.json');
        fs.writeFileSync(auditLogPath, JSON.stringify(auditData, null, 2));
        console.log(`\n✅ Audit log written to ${auditLogPath}`);

        console.log('\n=== Audit Complete ===');
        console.log('Please review the audit log carefully before proceeding with deletion');
        console.log('Customize test seller criteria in the script if needed');
    } catch (e) {
        console.error('❌ AUDIT_ERR', e.message);
        process.exit(1);
    } finally {
        await pool.end();
    }
})();