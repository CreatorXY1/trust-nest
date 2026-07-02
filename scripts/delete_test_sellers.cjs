require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function question(query) {
    return new Promise(resolve => rl.question(query, resolve));
}

async function main() {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        console.log('=== Test Seller Deletion Tool ===\n');

        // Step 1: Get sellers to delete
        let sellersToDelete = [];
        
        // Check if audit log exists
        const auditLogPath = path.join(__dirname, '../test_sellers_audit_log.json');
        if (fs.existsSync(auditLogPath)) {
            const auditData = JSON.parse(fs.readFileSync(auditLogPath, 'utf8'));
            sellersToDelete = auditData.map(item => item.seller);
            console.log(`Loaded ${sellersToDelete.length} sellers from audit log: ${auditLogPath}`);
        } else {
            console.log('No audit log found. Please provide seller IDs (comma-separated):');
            const idsInput = await question('Seller IDs: ');
            const ids = idsInput.split(',').map(id => id.trim()).filter(id => id);
            
            if (ids.length === 0) {
                console.log('No seller IDs provided. Exiting.');
                process.exit(1);
            }
            
            // Fetch seller details
            const res = await pool.query(
                'SELECT id, email, name, store_name, role FROM users WHERE id = ANY($1) AND deleted_at IS NULL',
                [ids]
            );
            sellersToDelete = res.rows;
            
            if (sellersToDelete.length === 0) {
                console.log('No valid sellers found with provided IDs. Exiting.');
                process.exit(1);
            }
        }

        console.log('\nSellers to delete:');
        console.table(sellersToDelete);

        // Step 2: Confirm deletion
        const confirm = await question('\n⚠️  Are you sure you want to PERMANENTLY DELETE these sellers and ALL related data? (Type "DELETE" to confirm): ');
        
        if (confirm !== 'DELETE') {
            console.log('Deletion cancelled.');
            process.exit(0);
        }

        // Step 3: Start transaction and delete
        console.log('\nStarting deletion process...');
        const client = await pool.connect();
        
        try {
            await client.query('BEGIN');

            const deletionLog = [];
            for (const seller of sellersToDelete) {
                console.log(`\nProcessing seller: ${seller.name} (${seller.email})`);
                
                // Step 1: Get all product IDs from this seller
                const productsRes = await client.query('SELECT id FROM products WHERE seller_id = $1', [seller.id]);
                const productIds = productsRes.rows.map(p => p.id);
                
                // Step 2: Delete order items that reference these products or this seller
                if (productIds.length > 0) {
                    await client.query('DELETE FROM order_items WHERE product_id = ANY($1)', [productIds]);
                }
                await client.query('DELETE FROM order_items WHERE seller_id = $1', [seller.id]);
                
                // Step 3: Handle other constraints (set to NULL or delete if needed)
                // For admin_invites.created_by - if test seller created any, delete them
                await client.query('DELETE FROM admin_invites WHERE created_by = $1', [seller.id]);
                // For dispute_resolutions.resolved_by - set to NULL if test seller resolved any
                await client.query('UPDATE dispute_resolutions SET resolved_by = NULL WHERE resolved_by = $1', [seller.id]);
                
                // Step 4: Delete the seller (ON DELETE CASCADE will handle remaining related data)
                const deleteRes = await client.query(
                    'DELETE FROM users WHERE id = $1 RETURNING id, email, name, store_name',
                    [seller.id]
                );

                if (deleteRes.rows.length > 0) {
                    console.log(`✅ Deleted seller: ${seller.name} (${productIds.length} products removed)`);
                    deletionLog.push({
                        sellerId: seller.id,
                        email: seller.email,
                        name: seller.name,
                        storeName: seller.store_name,
                        productsDeleted: productIds.length,
                        deletedAt: new Date().toISOString()
                    });
                }
            }

            await client.query('COMMIT');
            console.log('\n✅ All deletions committed successfully!');

            // Step 4: Write deletion log
            const deletionLogPath = path.join(__dirname, '../test_sellers_deletion_log.json');
            fs.writeFileSync(deletionLogPath, JSON.stringify(deletionLog, null, 2));
            console.log(`\nDeletion log written to ${deletionLogPath}`);

        } catch (err) {
            await client.query('ROLLBACK');
            console.error('\n❌ Error during deletion. Transaction rolled back.', err);
            process.exit(1);
        } finally {
            client.release();
        }

    } catch (e) {
        console.error('❌ ERROR', e.message);
        process.exit(1);
    } finally {
        await pool.end();
        rl.close();
    }
}

main();