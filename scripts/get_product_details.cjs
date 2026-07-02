require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            `SELECT name, price, original_price, discount, images, specs, category, condition 
             FROM products 
             WHERE seller_id IN ('3eb6d3c4-26fd-4dbb-b400-dbc87ba55080', 'faf73697-7a59-40bd-aa80-64d8a71f0552')`
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
