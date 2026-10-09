'use strict';

require('dotenv').config();
const { Pool } = require('pg');
const crypto = require('crypto');

const PLATFORM_GOVERNANCE_TEAM = 'PLATFORM_GOVERNANCE';
const PLATFORM_ADMINISTRATOR_ROLE = 'PLATFORM_ADMINISTRATOR';

const CANONICAL_PA_MODULES = [
    'users',
    'admin_team',
    'dashboard',
    'platform_governance',
    'risk_review',
    'cases',
];

const CANONICAL_PA_PERMISSIONS = [
    'dashboard.view',
    'users.view',
    'users.verify',
    'admin_team.view',
    'admin.invite.generate',
    'admin.invite.revoke',
    'admin.enrollment.provision',
    'admin.enrollment.revoke',
    'admin.assignment.manage',
    'cases.docket.view',
    'cases.rfi.view',
    'cases.grant.manage',
];

function normalizeEmail(value = '') {
    return String(value).trim().toLowerCase();
}

function generateCredential() {
    return String(crypto.randomInt(0, 10_000_000_000)).padStart(10, '0');
}

function hashCredential(credential) {
    return crypto.createHash('sha256').update(credential).digest('hex');
}

async function isEmployeeIdUnique(client, employeeId) {
    const res = await client.query(
        `SELECT 1 FROM users WHERE admin_employee_id = $1`,
        [employeeId]
    );
    return res.rows.length === 0;
}

async function isEnrollmentConflict(client, employeeId) {
    const res = await client.query(
        `SELECT 1 FROM admin_enrollments 
         WHERE employee_id = $1 
           AND consumed_at IS NULL 
           AND revoked_at IS NULL`,
        [employeeId]
    );
    return res.rows.length > 0;
}

async function isEnrollmentRedeemable(client, employeeId) {
    const res = await client.query(
        `SELECT 1 FROM admin_enrollments 
         WHERE employee_id = $1 
           AND consumed_at IS NULL 
           AND revoked_at IS NULL 
           AND expires_at > NOW()`,
        [employeeId]
    );
    return res.rows.length > 0;
}

async function findActivePAAssignment(client) {
    const res = await client.query(
        `SELECT id, user_id FROM admin_assignments 
         WHERE team = $1 AND functional_role = $2 AND status = 'ACTIVE'`,
        [PLATFORM_GOVERNANCE_TEAM, PLATFORM_ADMINISTRATOR_ROLE]
    );
    return res.rows[0] || null;
}

async function main() {
    const args = process.argv.slice(2);
    const employeeIdArg = args.find(a => !a.startsWith('--'));
    const expiresHoursArg = args.find(a => a.startsWith('--expires-hours='));
    const expiresHours = expiresHoursArg ? parseInt(expiresHoursArg.split('=')[1], 10) : 168;

    if (!employeeIdArg) {
        console.error('Usage: node scripts/provision-pa-enrollment.cjs <employeeId> [--expires-hours N]');
        process.exit(1);
    }

    const employeeId = employeeIdArg.trim();
    if (!/^[0-9]{6}$/.test(employeeId)) {
        console.error('Error: Employee ID must be exactly 6 digits.');
        process.exit(1);
    }

    const dbUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
    if (!dbUrl) {
        console.error('Error: DATABASE_URL or TEST_DATABASE_URL is not set.');
        process.exit(1);
    }

    const isProduction = process.env.NODE_ENV === 'production';
    const pool = new Pool({
        connectionString: dbUrl,
        ssl: dbUrl.includes('neon.tech') || isProduction ? { rejectUnauthorized: false } : false,
    });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const existingPA = await findActivePAAssignment(client);
        if (existingPA) {
            console.error('Error: An active Platform Administrator assignment already exists.');
            console.error('Refusing to create a second PA enrollment (singleton constraint).');
            console.error('Use a controlled revocation/replacement procedure if a PA must be replaced.');
            await client.query('ROLLBACK');
            process.exit(1);
        }

        const conflictCheck = await isEnrollmentConflict(client, employeeId);
        if (conflictCheck) {
            const redeemable = await isEnrollmentRedeemable(client, employeeId);
            const state = redeemable ? 'REDEEMABLE' : 'PROVISIONING_CONFLICT (expired but unconsumed/unrevoked)';
            console.error(`Error: An enrollment for Employee ID ${employeeId} already exists and is ${state}.`);
            console.error('Refusing to create a conflicting enrollment.');
            await client.query('ROLLBACK');
            process.exit(1);
        }

        const uniqueCheck = await isEmployeeIdUnique(client, employeeId);
        if (!uniqueCheck) {
            console.error(`Error: Employee ID ${employeeId} is already assigned to a user.`);
            await client.query('ROLLBACK');
            process.exit(1);
        }

        const credential = generateCredential();
        const credentialHash = hashCredential(credential);
        const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000);

        const enrollmentRes = await client.query(
            `INSERT INTO admin_enrollments (
                employee_id,
                target_team,
                target_functional_role,
                target_modules,
                target_permissions,
                credential_hash,
                expires_at,
                created_by,
                created_by_team,
                created_by_role
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8, $9)
            RETURNING id, employee_id, target_team, target_functional_role, expires_at`,
            [
                employeeId,
                PLATFORM_GOVERNANCE_TEAM,
                PLATFORM_ADMINISTRATOR_ROLE,
                CANONICAL_PA_MODULES,
                JSON.stringify(CANONICAL_PA_PERMISSIONS),
                credentialHash,
                expiresAt,
                PLATFORM_GOVERNANCE_TEAM,
                PLATFORM_ADMINISTRATOR_ROLE,
            ]
        );

        await client.query('COMMIT');

        const enrollment = enrollmentRes.rows[0];
        console.log('Platform Administrator enrollment successfully provisioned:');
        console.log(`- Enrollment ID:   ${enrollment.id}`);
        console.log(`- Employee ID:     ${enrollment.employee_id}`);
        console.log(`- Target Team:     ${enrollment.target_team}`);
        console.log(`- Target Role:     ${enrollment.target_functional_role}`);
        console.log(`- Expires At:      ${enrollment.expires_at.toISOString()}`);
        console.log(`- Credential:      ${credential}`);
        console.log('');
        console.log('IMPORTANT: Save the credential above. It will not be shown again.');
        console.log('The enrollment is REDEEMABLE until expiration or consumption.');
        console.log('');
        console.log('Register this administrator in the Admin app using "Register with Enrollment Credential".');
        console.log('Enter the employee ID and 10-digit credential above; do not use the legacy invite registration flow.');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Failed to provision PA enrollment:', err.message);
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
}

main();