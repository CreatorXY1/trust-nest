require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            "SELECT id, email, name, role, store_name, business_type FROM users WHERE name ILIKE '%worthy%' OR store_name ILIKE '%worthy%' OR email ILIKE '%worthy%'"
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
