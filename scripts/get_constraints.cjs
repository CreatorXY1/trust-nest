require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            `SELECT conname, pg_get_constraintdef(oid) 
             FROM pg_constraint 
             WHERE conrelid = 'users'::regclass`
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
