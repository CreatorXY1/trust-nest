require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        console.log('=== Test Seller Removal Validation ===\n');

        // Load deletion log
        const deletionLogPath = path.join(__dirname, '../test_sellers_deletion_log.json');
        if (!fs.existsSync(deletionLogPath)) {
            console.log('❌ Deletion log not found. Run delete_test_sellers.cjs first.');
            process.exit(1);
        }

        const deletionLog = JSON.parse(fs.readFileSync(deletionLogPath, 'utf8'));
        console.log(`Validating removal of ${deletionLog.length} sellers...\n`);

        let allValid = true;
        const validationResults = [];

        for (const logEntry of deletionLog) {
            const result = {
                sellerId: logEntry.sellerId,
                email: logEntry.email,
                name: logEntry.name,
                checks: {}
            };

            // Check 1: Seller no longer exists
            const userRes = await pool.query('SELECT COUNT(*) AS count FROM users WHERE id = $1', [logEntry.sellerId]);
            result.checks.sellerDeleted = userRes.rows[0].count === 0;
            if (!result.checks.sellerDeleted) {
                allValid = false;
                console.log(`❌ Seller ${logEntry.email} still exists!`);
            }

            // Check 2: No products from this seller
            const productsRes = await pool.query('SELECT COUNT(*) AS count FROM products WHERE seller_id = $1', [logEntry.sellerId]);
            result.checks.productsDeleted = productsRes.rows[0].count === 0;
            if (!result.checks.productsDeleted) {
                allValid = false;
                console.log(`❌ Products still exist for seller ${logEntry.email}!`);
            }

            // Check 3: No wallet
            const walletRes = await pool.query('SELECT COUNT(*) AS count FROM seller_wallets WHERE seller_id = $1', [logEntry.sellerId]);
            result.checks.walletDeleted = walletRes.rows[0].count === 0;
            if (!result.checks.walletDeleted) {
                allValid = false;
                console.log(`❌ Seller wallet still exists for ${logEntry.email}!`);
            }

            // Check 4: No verifications
            const verifRes = await pool.query('SELECT COUNT(*) AS count FROM seller_verifications WHERE seller_id = $1', [logEntry.sellerId]);
            result.checks.verificationsDeleted = verifRes.rows[0].count === 0;
            if (!result.checks.verificationsDeleted) {
                allValid = false;
                console.log(`❌ Seller verifications still exist for ${logEntry.email}!`);
            }

            validationResults.push(result);
        }

        // Check 5: No orphaned data (general check)
        console.log('\nChecking for orphaned data...');
        const orphanChecks = await Promise.all([
            pool.query('SELECT COUNT(*) AS count FROM products WHERE seller_id NOT IN (SELECT id FROM users)'),
            pool.query('SELECT COUNT(*) AS count FROM seller_wallets WHERE seller_id NOT IN (SELECT id FROM users)'),
            pool.query('SELECT COUNT(*) AS count FROM seller_verifications WHERE seller_id NOT IN (SELECT id FROM users)')
        ]);

        const orphanedProducts = orphanChecks[0].rows[0].count;
        const orphanedWallets = orphanChecks[1].rows[0].count;
        const orphanedVerifs = orphanChecks[2].rows[0].count;

        if (orphanedProducts > 0 || orphanedWallets > 0 || orphanedVerifs > 0) {
            allValid = false;
            console.log(`❌ Found orphaned data: ${orphanedProducts} products, ${orphanedWallets} wallets, ${orphanedVerifs} verifications`);
        }

        // Write validation report
        const validationReportPath = path.join(__dirname, '../test_sellers_validation_report.json');
        fs.writeFileSync(validationReportPath, JSON.stringify({
            validationResults,
            orphanChecks: { orphanedProducts, orphanedWallets, orphanedVerifs },
            allValid,
            validatedAt: new Date().toISOString()
        }, null, 2));

        console.log(`\nValidation report written to ${validationReportPath}`);

        if (allValid) {
            console.log('\n✅ All validations passed! Test sellers and their data have been successfully removed.');
        } else {
            console.log('\n❌ Some validations failed. Please check the report for details.');
            process.exit(1);
        }

    } catch (e) {
        console.error('❌ VALIDATION_ERR', e.message);
        process.exit(1);
    } finally {
        await pool.end();
    }
})();