require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
        const email = 'soworthymarketingcorp@gmail.com';
        
        // Check if user already exists
        const checkRes = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
        if (checkRes.rows.length > 0) {
            console.log(`User ${email} already exists with ID: ${checkRes.rows[0].id}`);
            return;
        }

        // Generate password hash
        const salt = await bcrypt.genSalt(10);
        const hash = await bcrypt.hash('Soworthy123!', salt);

        const insertQuery = `
            INSERT INTO users (
                id, name, email, password_hash, role, seller_type, 
                seller_onboarding_step, seller_onboarding_completed, seller_can_sell, 
                business_type, store_name, is_verified, verification_status, trust_score, trust_category,
                created_at, updated_at
            ) VALUES (
                gen_random_uuid(), 'Soworthy Marketing Corporation', $1, $2, 'seller', 'business',
                5, true, true,
                'company', 'Soworthy Marketing Corporation', true, 'PENDING', 50, 'MODERATE',
                NOW(), NOW()
            ) RETURNING id, email, name, store_name;
        `;
        
        const res = await pool.query(insertQuery, [email, hash]);
        console.log("Registered seller successfully:");
        console.log(JSON.stringify(res.rows[0], null, 2));
    } catch (e) {
        console.error('REGISTRATION_ERR', e.message);
    } finally {
        await pool.end();
    }
})();
