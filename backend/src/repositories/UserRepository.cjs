'use strict';

class UserRepository {
    constructor({ db }) {
        this.db = db;
    }

    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    /**
     * Find user by email including password_hash for authentication
     * @param {string} email - normalized email
     * @param {string} userPublicSelect - USER_PUBLIC_SELECT columns
     */
    async findByEmailWithPassword(email, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT password_hash, ${userPublicSelect},
                    COALESCE((to_jsonb(users)->>'auth_token_version')::INTEGER,0) AS auth_token_version
               FROM users
              WHERE LOWER(email) = LOWER($1)`,
            [email]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Find user by ID (public columns only)
     * @param {string} userId
     * @param {string} userPublicSelect - USER_PUBLIC_SELECT columns
     */
    async findById(userId, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT ${userPublicSelect},
                    COALESCE((to_jsonb(users)->>'auth_token_version')::INTEGER,0) AS auth_token_version
               FROM users
              WHERE id = $1`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Check if email already exists
     * @param {string} email
     */
    async emailExists(email) {
        const result = await this.db.query(
            'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
            [email]
        );
        return result.rows.length > 0;
    }

    /**
     * Create a new user (registration)
     * @param {Object} data - user data
     * @param {string} userPublicSelect - USER_PUBLIC_SELECT columns
     */
    async createUser(data, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `INSERT INTO users (
              id,
              name,
              first_name,
              middle_name,
              last_name,
              email,
              password_hash,
              phone,
              role,
              seller_type,
              seller_onboarding_step,
              seller_onboarding_completed,
              seller_can_sell,
              business_type,
              store_name,
              business_address,
              business_city,
              business_country,
              government_id_number,
              business_registration_number,
              tax_identification_number,
              payout_method,
              payout_account,
              preferred_currency,
              verification_status,
              email_verification_status,
              phone_verification_status
           )
           VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
              $12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
              $22,$23,$24,$25,$26,$27
           )
           RETURNING ${userPublicSelect}`,
            [
                data.id,
                data.name,
                data.firstName ?? null,
                data.middleName ?? null,
                data.lastName ?? null,
                data.email,
                data.passwordHash,
                data.phone,
                data.role,
                data.sellerType,
                data.sellerOnboardingStep,
                data.sellerOnboardingCompleted,
                data.sellerCanSell,
                data.businessType,
                data.storeName,
                data.businessAddress,
                data.businessCity,
                data.businessCountry,
                data.governmentIdNumber,
                data.businessRegistrationNumber,
                data.taxIdentificationNumber,
                data.payoutMethod,
                data.payoutAccount,
                data.preferredCurrency,
                data.verificationStatus,
                data.emailVerificationStatus ?? 'PENDING',
                data.phoneVerificationStatus ?? 'UNVERIFIED',
            ]
        );
        return result.rows[0];
    }

    /**
     * Create bootstrap admin user (first admin, inside transaction)
     * @param {Object} data
     * @param {string} userPublicSelect
     * @param {Object} client - transaction client
     */
    async createBootstrapAdmin(data, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `INSERT INTO users (
              id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department, is_verified
           )
           VALUES ($1,$2,$3,$4,'admin','ADMIN',$5,$6,TRUE)
           RETURNING ${userPublicSelect}`,
            [
                data.id,
                data.name,
                data.email,
                data.passwordHash,
                data.employeeId,
                data.department,
            ]
        );
        return result.rows[0];
    }

    /**
     * Create admin user from invite code (inside transaction)
     * @param {Object} data
     * @param {string} userPublicSelect
     * @param {Object} client
     */
    async createAdminUser(data, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `INSERT INTO users (
              id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department, birthdate, age, sex, lives_in, is_verified
           )
           VALUES ($1,$2,$3,$4,'admin',$5,$6,$7,$8,$9,$10,$11,TRUE)
           RETURNING ${userPublicSelect}`,
            [
                data.id,
                data.name,
                data.email,
                data.passwordHash,
                data.adminRole,
                data.employeeId,
                data.department,
                data.birthdate,
                data.age,
                data.sex,
                data.livesIn,
            ]
        );
        return result.rows[0];
    }

    /**
     * Count existing admin users (inside optional transaction)
     * @param {Object} [client]
     */
    async countAdmins(client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT COUNT(*)::int AS count
               FROM users
              WHERE role='admin'
                AND deleted_at IS NULL`
        );
        return parseInt(result.rows[0]?.count ?? 0, 10);
    }

    /**
     * Check if email exists (inside optional transaction)
     * @param {string} email
     * @param {Object} [client]
     */
    async emailExistsInTransaction(email, client) {
        const q = client || this.db;
        const result = await q.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
        return result.rows.length > 0;
    }

    /**
     * Find admin invite by email + code hash
     * @param {string} email
     * @param {string} inviteHash
     * @param {Object} [client]
     */
    async findInviteCode(email, inviteHash, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT id, email, admin_role, invite_department, assigned_employee_id
               FROM admin_invites
              WHERE email = $1
                AND invite_code_hash = $2
                AND used_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > NOW()
              ORDER BY created_at DESC
              LIMIT 1`,
            [email, inviteHash]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Find standalone admin access code by hash
     * @param {string} inviteHash
     * @param {Object} [client]
     */
    async findAccessCode(inviteHash, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT id, admin_role, code_department AS invite_department, assigned_employee_id
               FROM admin_codes
              WHERE access_code_hash = $1
                AND used_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > NOW()
              ORDER BY created_at DESC
              LIMIT 1`,
            [inviteHash]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Mark invite or access code as used
     * @param {string} id
     * @param {string} userId
     * @param {string} source - 'admin_invites' or 'admin_codes'
     * @param {Object} [client]
     */
    async markInviteUsed(id, userId, source, client) {
        const q = client || this.db;
        const table = source === 'admin_invites' ? 'admin_invites' : 'admin_codes';
        const hashCol = source === 'admin_invites' ? 'id' : 'id';
        await q.query(
            `UPDATE ${table}
                SET used_at = NOW(),
                    used_by = $2
              WHERE id = $1`,
            [id, userId]
        );
    }

    /**
     * Update user password hash
     * @param {string} userId
     * @param {string} passwordHash
     */
    async updatePasswordHash(userId, passwordHash) {
        const result = await this.db.query(
            'UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING id',
            [passwordHash, userId]
        );
        return result.rows.length > 0;
    }

    /**
     * Get password hash for a user
     * @param {string} userId
     */
    async getPasswordHash(userId) {
        const result = await this.db.query(
            'SELECT password_hash FROM users WHERE id=$1',
            [userId]
        );
        return result.rows[0]?.password_hash ?? null;
    }

    /**
     * Find user by ID with password_hash (for deletion/password verification)
     * @param {string} userId
     * @param {string} userPublicSelect
     */
    async findByIdWithPassword(userId, userPublicSelect) {
        const result = await this.db.query(
            `SELECT password_hash, ${userPublicSelect}
               FROM users
              WHERE id = $1`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Find admin user by employee ID with password_hash for Employee ID login
     * @param {string} employeeId - 6-digit employee ID
     * @param {string} userPublicSelect
     */
    async findByEmployeeIdWithPassword(employeeId, userPublicSelect) {
        const result = await this.db.query(
            `SELECT password_hash, ${userPublicSelect},
                    COALESCE((to_jsonb(users)->>'auth_token_version')::INTEGER,0) AS auth_token_version
               FROM users
              WHERE admin_employee_id = $1
                AND role = 'admin'
                AND deleted_at IS NULL`,
            [employeeId]
        );
        return result.rows[0] ?? null;
    }

    async findByStoreHubEmployeeIdWithPassword(employeeId, userPublicSelect) {
        const result = await this.db.query(
            `SELECT password_hash, ${userPublicSelect},
                    COALESCE((to_jsonb(users)->>'auth_token_version')::INTEGER,0) AS auth_token_version
               FROM users
              WHERE store_hub_employee_id = $1
                AND role = 'store_hub'
                AND deleted_at IS NULL`,
            [employeeId]
        );
        return result.rows[0] ?? null;
    }

    async markEmailVerified(userId, userPublicSelect) {
        const result = await this.db.query(
            `UPDATE users
                SET email_verification_status='VERIFIED', email_verified_at=NOW(), updated_at=NOW()
              WHERE id=$1
              RETURNING ${userPublicSelect}`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Get existing profile fields for merge-update
     * @param {string} userId
     */
    async getProfileFields(userId) {
        const result = await this.db.query(
            'SELECT id, name, role, phone, birthdate::text AS birthdate, age, sex, marital_status, lives_in, preferred_currency FROM users WHERE id=$1',
            [userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Update profile fields
     * @param {string} userId
     * @param {Object} fields
     * @param {string} userPublicSelect
     */
    async updateProfile(userId, fields, userPublicSelect) {
        const result = await this.db.query(
            `UPDATE users
       SET name=$1, phone=$2, birthdate=$3, age=$4, sex=$5, marital_status=$6, lives_in=$7, preferred_currency=$8
       WHERE id=$9
       RETURNING ${userPublicSelect}`,
            [fields.name, fields.phone, fields.birthdate, fields.age, fields.sex, fields.maritalStatus, fields.livesIn, fields.preferredCurrency, userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Update avatar URL
     * @param {string} userId
     * @param {string|null} avatarUrl
     * @param {string} userPublicSelect
     */
    async updateAvatarUrl(userId, avatarUrl, userPublicSelect) {
        const result = await this.db.query(
            `UPDATE users
                SET avatar_url = $1,
                    updated_at = NOW()
              WHERE id = $2
              RETURNING ${userPublicSelect}`,
            [avatarUrl, userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Schedule account deletion
     * @param {string} userId
     * @param {string} scheduledFor - ISO date string
     * @param {string} userPublicSelect
     */
    async scheduleDeletion(userId, scheduledFor, userPublicSelect) {
        const result = await this.db.query(
            `UPDATE users
                SET deletion_requested_at = NOW(),
                    deletion_scheduled_for = $2,
                    updated_at = NOW()
              WHERE id = $1
              RETURNING ${userPublicSelect}`,
            [userId, scheduledFor]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Cancel scheduled account deletion
     * @param {string} userId
     * @param {string} userPublicSelect
     */
    async cancelDeletion(userId, userPublicSelect) {
        const result = await this.db.query(
            `UPDATE users
                SET deletion_requested_at = NULL,
                    deletion_scheduled_for = NULL,
                    updated_at = NOW()
              WHERE id = $1
              RETURNING ${userPublicSelect}`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Update seller onboarding fields
     * @param {string} userId
     * @param {Object} data
     * @param {string} userPublicSelect
     */
    async updateSellerOnboarding(userId, data, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `UPDATE users
          SET role=$1,
              seller_type=$2,
              seller_onboarding_step=$3,
              seller_onboarding_completed=$4,
              seller_can_sell=$5,
              business_type=$6,
              store_name=$7,
              business_address=$8,
              business_city=$9,
              business_country=$10,
              government_id_number=$11,
              business_registration_number=$12,
              tax_identification_number=$13,
              payout_method=$14,
              payout_account=$15,
              preferred_currency=$16,
              auth_token_version=COALESCE(auth_token_version,0)
                  + CASE WHEN role IS DISTINCT FROM $1 THEN 1 ELSE 0 END
        WHERE id=$17
          AND deleted_at IS NULL
          AND role IN ('buyer','seller','admin')
          AND NOT EXISTS (
                SELECT 1 FROM business_memberships bm
                 WHERE bm.user_id=users.id AND bm.authority_model='STORE_HUB'
          )
          AND NOT EXISTS (
                SELECT 1 FROM delivery_worker_memberships dw
                 WHERE dw.user_id=users.id
          )
        RETURNING ${userPublicSelect}, auth_token_version`,
            [
                data.role,
                data.sellerType,
                data.onboardingStep,
                data.onboardingCompleted,
                data.canSell,
                data.businessType,
                data.storeName,
                data.businessAddress,
                data.businessCity,
                data.businessCountry,
                data.governmentIdNumber,
                data.businessRegistrationNumber,
                data.taxIdentificationNumber,
                data.payoutMethod,
                data.payoutAccount,
                data.preferredCurrency,
                userId,
            ]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Promote an existing buyer account only after a verified seller
     * invitation has been matched to the user's normalized email.
     */
    async promoteToSeller(userId, userPublicSelect, client) {
        const q = client || this.db;
        const result = await q.query(
            `UPDATE users
                SET role = 'seller',
                    seller_type = 'business',
                    seller_onboarding_step = 1,
                    seller_onboarding_completed = FALSE,
                    seller_can_sell = FALSE,
                    auth_token_version = COALESCE(auth_token_version,0) + 1,
                    updated_at = NOW()
              WHERE id = $1
                AND deleted_at IS NULL
                AND role = 'buyer'
                AND NOT EXISTS (
                    SELECT 1 FROM business_memberships bm
                     WHERE bm.user_id=users.id AND bm.authority_model='STORE_HUB'
                )
                AND NOT EXISTS (
                    SELECT 1 FROM delivery_worker_memberships dw
                     WHERE dw.user_id=users.id
                )
              RETURNING ${userPublicSelect}, auth_token_version`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    // ── Google OAuth Queries ──────────────────────────────

    /**
     * Find user by email for OAuth (inside transaction)
     * @param {string} email
     * @param {Object} [client]
     */
    async findByEmailForOAuth(email, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT id, email, role, seller_type, google_id, avatar_url, name, 
                    seller_can_sell, seller_onboarding_completed, is_verified,
                    deletion_scheduled_for, deleted_at,
                    COALESCE((to_jsonb(users)->>'auth_token_version')::INTEGER,0) AS auth_token_version
             FROM users 
             WHERE LOWER(email) = LOWER($1)`,
            [email]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Link Google ID to existing user
     * @param {string} userId
     * @param {string} googleId
     * @param {Object} [client]
     */
    async linkGoogleId(userId, googleId, client) {
        const q = client || this.db;
        await q.query(
            `UPDATE users 
             SET google_id = $1, updated_at = NOW()
             WHERE id = $2`,
            [googleId, userId]
        );
    }

    /**
     * Create new Google OAuth user
     * @param {Object} data
     * @param {Object} [client]
     */
    async createGoogleUser(data, client) {
        const q = client || this.db;
        const result = await q.query(`
            INSERT INTO users (
                id, name, email, password_hash, role, seller_type, 
                google_id, is_verified, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW(), NOW())
            RETURNING id, name, email, role, seller_type, google_id, avatar_url, 
                      is_verified, seller_can_sell, seller_onboarding_completed,
                      created_at, updated_at
        `, [
            data.id,
            data.name,
            data.email,
            'google_oauth', // No actual password stored
            data.role,
            data.sellerType,
            data.googleId
        ]);
        return result.rows[0];
    }

    /**
     * Update profile picture (avatar_url) inside transaction
     * @param {string} userId
     * @param {string} avatarUrl
     * @param {Object} [client]
     */
    async updateProfilePicture(userId, avatarUrl, client) {
        const q = client || this.db;
        await q.query(
            'UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2',
            [avatarUrl, userId]
        );
    }
}

module.exports = { UserRepository };
