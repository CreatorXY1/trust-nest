require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            `SELECT p.id, p.name as product_name, p.seller_id, u.name as seller_name, u.email as seller_email, u.store_name 
             FROM products p 
             JOIN users u ON p.seller_id = u.id`
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
