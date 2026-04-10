require('dotenv').config();
const { Pool } = require('pg');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const res = await pool.query(
            "SELECT id,email,name,role,admin_department,admin_employee_id,birthdate,age,sex,lives_in,created_at FROM users WHERE email='jeffreyautentico7@trustnest.com' LIMIT 1"
        );
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('QUERY_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
