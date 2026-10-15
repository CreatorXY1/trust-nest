'use strict';

class PlatformEscrowFeePolicyRepository {
    constructor({db}) { this.db=db; }

    async get(client=this.db) {
        const result=await client.query('SELECT fee_percent,updated_at FROM platform_escrow_fee_policy WHERE id=1');
        if(!result.rowCount) {
            const error=new Error('Platform escrow fee policy is not configured.');
            error.code='ESCROW_FEE_POLICY_NOT_CONFIGURED';
            throw error;
        }
        return result.rows[0];
    }

    async update({actorId,feePercent}) {
        const client=await this.db.connect();
        try {
            await client.query('BEGIN');
            const current=await client.query('SELECT fee_percent FROM platform_escrow_fee_policy WHERE id=1 FOR UPDATE');
            if(!current.rowCount) {
                const error=new Error('Platform escrow fee policy is not configured.');
                error.code='ESCROW_FEE_POLICY_NOT_CONFIGURED';
                throw error;
            }
            const previousFeePercent=Number(current.rows[0].fee_percent);
            const updated=await client.query('UPDATE platform_escrow_fee_policy SET fee_percent=$1,updated_by=$2,updated_at=NOW() WHERE id=1 RETURNING fee_percent,updated_at',[feePercent,actorId]);
            await client.query('UPDATE store_hub_product_catalog SET escrow_fee_percent=$1,updated_by=$2,updated_at=NOW()',[feePercent,actorId]);
            await client.query("UPDATE products p SET escrow_fee=$1 FROM store_hub_product_catalog cp WHERE p.product_origin='STORE_HUB_BUSINESS' AND p.catalog_product_id=cp.id AND p.business_id=cp.business_id",[feePercent]);
            await client.query('INSERT INTO platform_escrow_fee_audit (actor_user_id,previous_fee_percent,new_fee_percent) VALUES($1,$2,$3)',[actorId,previousFeePercent,feePercent]);
            await client.query('COMMIT');
            return updated.rows[0];
        } catch(error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }
}

module.exports={PlatformEscrowFeePolicyRepository};
