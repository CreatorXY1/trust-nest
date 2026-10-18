'use strict';

class StoreHubSettingsRepository {
    constructor({ db }) { this.db = db; }

    async withManagerBusiness({ businessId, actorId }, work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const authorization = await client.query(
                `SELECT b.id
                   FROM businesses b
                   JOIN business_memberships bm ON bm.business_id=b.id
                  WHERE b.id=$1 AND b.status='ACTIVE' AND b.verification_status='VERIFIED'
                    AND bm.user_id=$2 AND bm.authority_model='STORE_HUB'
                    AND bm.business_role='MANAGER' AND bm.status='ACTIVE'
                  FOR UPDATE OF b, bm`,
                [businessId, actorId]
            );
            if (!authorization.rowCount) {
                const error = new Error('An active Manager relationship for this verified business is required.');
                error.status = 403;
                throw error;
            }
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async getBusinessSettings({ businessId, actorId }) {
        return this.withManagerBusiness({ businessId, actorId }, async (client) => {
            const result = await client.query(
                `SELECT id, display_name, legal_name, business_type, business_address, barangay,
                        business_city, business_region, latitude, longitude, postal_code, business_country,
                        business_contact_number, business_email, website_social
                   FROM businesses WHERE id=$1`,
                [businessId]
            );
            return result.rows[0] ?? null;
        });
    }

    async updateBusinessSettings({ businessId, actorId, settings, requestId }) {
        return this.withManagerBusiness({ businessId, actorId }, async (client) => {
            const currentResult = await client.query(
                `SELECT display_name, business_address, barangay, latitude, longitude,
                        business_contact_number, business_email, website_social
                   FROM businesses WHERE id=$1 FOR UPDATE`,
                [businessId]
            );
            const current = currentResult.rows[0];
            if (!current) {
                const error = new Error('Business settings were not found.');
                error.status = 404;
                throw error;
            }
            const fieldMap = {
                display_name: ['displayName', settings.displayName],
                business_address: ['address', settings.address],
                barangay: ['barangay', settings.barangay],
                latitude: ['latitude', settings.latitude],
                longitude: ['longitude', settings.longitude],
                business_contact_number: ['contactNumber', settings.contactNumber],
                business_email: ['email', settings.email],
                website_social: ['website', settings.website],
            };
            const changedFields = Object.entries(fieldMap)
                .filter(([field, [, next]]) => String(current[field] ?? '') !== String(next ?? ''))
                .map(([, [name]]) => name);
            const result = await client.query(
                `UPDATE businesses
                    SET display_name=$1, business_address=$2, barangay=$3,
                        latitude=$4, longitude=$5, business_contact_number=$6,
                        business_email=$7, website_social=$8, updated_at=NOW()
                  WHERE id=$9 AND status='ACTIVE' AND verification_status='VERIFIED'
                  RETURNING id, display_name, legal_name, business_type, business_address, barangay,
                            business_city, business_region, latitude, longitude, postal_code, business_country,
                            business_contact_number, business_email, website_social`,
                [settings.displayName, settings.address, settings.barangay, settings.latitude,
                    settings.longitude, settings.contactNumber, settings.email, settings.website, businessId]
            );
            if (!result.rowCount) {
                const error = new Error('The verified business profile could not be updated.');
                error.status = 409;
                throw error;
            }
            await client.query(
                `INSERT INTO store_hub_audit_events
                    (business_id, actor_user_id, action, target_type, target_id, reason, request_id, metadata)
                 VALUES ($1,$2,'STORE_HUB_BUSINESS_SETTINGS_UPDATED','BUSINESS',$1,
                         'Manager updated business profile settings',$3,$4::jsonb)`,
                [businessId, actorId, requestId ?? null, JSON.stringify({ fields: changedFields })]
            );
            return result.rows[0];
        });
    }
}

module.exports = { StoreHubSettingsRepository };
