require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            `SELECT column_name, data_type 
             FROM information_schema.columns 
             WHERE table_name = 'users'`
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
