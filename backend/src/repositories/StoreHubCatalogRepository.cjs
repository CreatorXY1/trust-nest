'use strict';

class StoreHubCatalogRepository {
    constructor({ db }) { this.db = db; }

    async withManagerTransaction({ businessId, actorId }, work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const auth = await client.query(
                `SELECT bm.id
                   FROM business_memberships bm
                   JOIN businesses b ON b.id=bm.business_id
                  WHERE bm.business_id=$1 AND bm.user_id=$2
                    AND bm.authority_model='STORE_HUB' AND bm.business_role='MANAGER'
                    AND bm.status='ACTIVE' AND b.status='ACTIVE'
                    AND b.verification_status='VERIFIED'
                  FOR SHARE OF bm,b`,
                [businessId, actorId]
            );
            if (!auth.rowCount) {
                const error = new Error('Active Manager authority for this verified Business is required.');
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

    async list(businessId, { includeInactive = false } = {}) {
        const result = await this.db.query(
            `SELECT id,business_id,sku,name,description,category,barcode,gtin,status,images,specifications,variants,
                    stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent,created_at,updated_at
               FROM store_hub_product_catalog
              WHERE business_id=$1 AND ($2::boolean OR status='ACTIVE')
              ORDER BY LOWER(name),id`,
            [businessId, includeInactive]
        );
        return result.rows;
    }

    async create({ businessId, actorId, product }) {
        return this.withManagerTransaction({ businessId, actorId }, async (client) => {
            const feePolicy = await client.query('SELECT fee_percent FROM platform_escrow_fee_policy WHERE id=1 FOR SHARE');
            if (!feePolicy.rowCount) throw new Error('Platform escrow fee policy is not configured.');
            const result = await client.query(
                `INSERT INTO store_hub_product_catalog
                    (business_id,sku,name,description,category,barcode,gtin,images,specifications,variants,
                     stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent,status,created_by,updated_by)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15,'ACTIVE',$16,$16)
                 RETURNING id,business_id,sku,name,description,category,barcode,gtin,status,images,specifications,variants,
                    stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent,created_at,updated_at`,
                [businessId,product.sku,product.name,product.description,product.category,product.barcode,product.gtin,
                    product.images,JSON.stringify(product.specifications),JSON.stringify(product.variants),product.stockQuantity,
                    product.originalPrice,product.discountPercent,product.finalPrice,feePolicy.rows[0].fee_percent,actorId]
            );
            const row = result.rows[0];
            await this.writeAudit(client,{businessId,actorId,action:'STORE_HUB_CATALOG_PRODUCT_CREATED',row,
                metadata:{sku:row.sku,status:row.status}});
            return row;
        });
    }

    async update({ businessId, actorId, productId, product }) {
        return this.withManagerTransaction({ businessId, actorId }, async (client) => {
            const feePolicy = await client.query('SELECT fee_percent FROM platform_escrow_fee_policy WHERE id=1 FOR SHARE');
            if (!feePolicy.rowCount) throw new Error('Platform escrow fee policy is not configured.');
            const result = await client.query(
                `UPDATE store_hub_product_catalog
                    SET name=$1,description=$2,category=$3,barcode=$4,gtin=$5,images=$6,specifications=$7::jsonb,
                        variants=$8::jsonb,stock_quantity=$9,original_price=$10,discount_percent=$11,final_price=$12,
                        escrow_fee_percent=$13,updated_by=$14
                  WHERE id=$15 AND business_id=$16
                  RETURNING id,business_id,sku,name,description,category,barcode,gtin,status,images,specifications,variants,
                    stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent,created_at,updated_at`,
                [product.name,product.description,product.category,product.barcode,product.gtin,product.images,
                    JSON.stringify(product.specifications),JSON.stringify(product.variants),product.stockQuantity,
                    product.originalPrice,product.discountPercent,product.finalPrice,feePolicy.rows[0].fee_percent,actorId,productId,businessId]
            );
            const row=result.rows[0];
            if (!row) return null;
            await this.writeAudit(client,{businessId,actorId,action:'STORE_HUB_CATALOG_PRODUCT_UPDATED',row,
                metadata:{sku:row.sku}});
            return row;
        });
    }

    async setStatus({ businessId, actorId, productId, status }) {
        return this.withManagerTransaction({ businessId, actorId }, async (client) => {
            const result = await client.query(
                `UPDATE store_hub_product_catalog
                    SET status=$1,updated_by=$2
                  WHERE id=$3 AND business_id=$4
                  RETURNING id,business_id,sku,name,description,category,barcode,gtin,status,created_at,updated_at`,
                [status,actorId,productId,businessId]
            );
            const row=result.rows[0];
            if (!row) return null;
            await this.writeAudit(client,{businessId,actorId,action:'STORE_HUB_CATALOG_PRODUCT_STATUS_CHANGED',row,
                metadata:{sku:row.sku,status:row.status}});
            return row;
        });
    }

    async addImages({ businessId, actorId, productId, images }) {
        return this.withManagerTransaction({ businessId, actorId }, async (client) => {
            const result = await client.query(
                `UPDATE store_hub_product_catalog
                    SET images = images || $1::text[], updated_by = $2
                  WHERE id = $3 AND business_id = $4
                  RETURNING id,business_id,sku,name,description,category,barcode,gtin,status,images,specifications,variants,
                    stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent,created_at,updated_at`,
                [images, actorId, productId, businessId]
            );
            const row = result.rows[0];
            if (!row) return null;
            await this.writeAudit(client, {
                businessId, actorId, action: 'STORE_HUB_CATALOG_PRODUCT_MEDIA_UPDATED', row,
                metadata: { imageCount: images.length },
            });
            return row;
        });
    }

    async writeAudit(client,{businessId,actorId,action,row,metadata}) {
        await client.query(
            `INSERT INTO store_hub_audit_events
                (business_id,actor_user_id,action,target_type,target_id,metadata)
             VALUES ($1,$2,$3,'CATALOG_PRODUCT',$4,$5::jsonb)`,
            [businessId,actorId,action,row.id,JSON.stringify(metadata)]
        );
    }
}

module.exports={StoreHubCatalogRepository};
