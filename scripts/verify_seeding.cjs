require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        console.log("Verifying product counts in the database...");
        
        const res = await pool.query(`
            SELECT u.store_name, COUNT(p.id) as product_count
            FROM users u
            LEFT JOIN products p ON p.seller_id = u.id
            WHERE u.store_name IN ('Mandaue Foam', 'Soworthy Marketing Corporation', 'Fiesta Appliances')
            GROUP BY u.store_name
        `);
        
        console.log("Database results:");
        console.log(JSON.stringify(res.rows, null, 2));

        // Get detailed list of products for Soworthy to confirm
        const soworthyProducts = await pool.query(`
            SELECT p.name, p.category, p.seller_price, p.price, p.discount
            FROM products p
            JOIN users u ON p.seller_id = u.id
            WHERE u.store_name = 'Soworthy Marketing Corporation'
        `);
        console.log("\nSoworthy Products:");
        console.log(JSON.stringify(soworthyProducts.rows, null, 2));
    } catch (e) {
        console.error('VERIFICATION_ERR:', e.message);
    } finally {
        await pool.end();
    }
})();
