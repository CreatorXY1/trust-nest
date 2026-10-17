'use strict';

class SellerRepository {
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

    async withBusinessProductAudit({ businessId, actorId, action, targetId, requestId }, work) {
        if (!businessId) return work(this.db);
        return this.withTransaction(async (client) => {
            const row = await work(client);
            if (row) {
                await client.query(`INSERT INTO store_hub_audit_events
                    (business_id,actor_user_id,action,target_type,target_id,request_id,metadata)
                    VALUES ($1,$2,$3,'PRODUCT',$4,$5,$6::jsonb)`,
                [businessId,actorId,action,targetId ?? row.id,requestId ?? null,JSON.stringify({ productOrigin: 'STORE_HUB_BUSINESS' })]);
            }
            return row;
        });
    }


    async getUserById(userId, userPublicSelect) {
        const result = await this.db.query(
            `SELECT ${userPublicSelect}
               FROM users
              WHERE id = $1`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async activateBusinessSeller({ userId, onboarding, userPublicSelect }) {
        const result = await this.db.query(
            `UPDATE users
                SET role='seller',
                    seller_type=$2,
                    seller_onboarding_step=$3,
                    seller_onboarding_completed=$4,
                    seller_can_sell=$5,
                    auth_token_version=COALESCE(auth_token_version,0)
                        + CASE WHEN role IS DISTINCT FROM 'seller' THEN 1 ELSE 0 END
              WHERE id=$1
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
            [userId, 'business', onboarding.step, onboarding.completed, onboarding.canSell]
        );
        return result.rows[0] ?? null;
    }

    async loadDashboard(scope, { rangeDays, monthsBack }) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const ownerId = businessId || sellerId;
        const productScope = businessId
            ? "business_id = $1 AND product_origin = 'STORE_HUB_BUSINESS'"
            : "seller_id = $1 AND product_origin IN ('LEGACY_SELLER','UNRESOLVED')";
        const itemScope = businessId ? 'oi.business_id = $1' : 'oi.seller_id = $1';
        const [
            metricsRes,
            ordersRes,
            productCategoryRes,
            orderTrendRes,
            orderStatusRes,
            lowStockRes,
            revenueTrendRes,
            completedMonthlyRes,
        ] = await Promise.all([
            this.db.query(
                `SELECT
          (SELECT COUNT(*)::int FROM products WHERE ${productScope} AND purged_at IS NULL AND archived_at IS NULL) AS total_products,
          (SELECT COUNT(*)::int FROM products WHERE ${productScope} AND is_active=true AND purged_at IS NULL AND archived_at IS NULL) AS active_products,
          (SELECT COUNT(*)::int FROM products WHERE ${productScope} AND is_active=true AND stock <= 5 AND purged_at IS NULL AND archived_at IS NULL) AS low_stock_products,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE ${itemScope}
              AND o.status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY')) AS active_orders,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE ${itemScope}
              AND o.status='COMPLETED') AS completed_orders,
          (SELECT COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2)
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE ${itemScope}
              AND o.status='COMPLETED') AS gross_revenue`,
                [ownerId]
            ),
            this.db.query(
                `SELECT o.id, o.status, o.total, o.created_at,
                b.name AS buyer_name,
                SUM(oi.quantity)::int AS item_count,
                COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_subtotal
           FROM orders o
           JOIN order_items oi ON oi.order_id = o.id
           JOIN users b ON b.id = o.buyer_id
          WHERE ${itemScope}
          GROUP BY o.id, b.name
          ORDER BY o.created_at DESC
          LIMIT 8`,
                [ownerId]
            ),
            this.db.query(
                `SELECT
                  COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS label,
                  COUNT(*)::int AS value
             FROM products
            WHERE ${productScope}
              AND purged_at IS NULL
              AND archived_at IS NULL
            GROUP BY COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized')
            ORDER BY value DESC, label ASC
            LIMIT 8`,
                [ownerId]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND ${itemScope}
            GROUP BY day
            ORDER BY day`,
                [ownerId, rangeDays]
            ),
            this.db.query(
                `SELECT
                  o.status AS label,
                  COUNT(DISTINCT o.id)::int AS value
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE ${itemScope}
            GROUP BY o.status
            ORDER BY value DESC, label ASC`,
                [ownerId]
            ),
            this.db.query(
                `SELECT
                  name AS label,
                  category,
                  stock::int AS value
             FROM products
            WHERE ${productScope}
              AND is_active = true
              AND stock <= 5
              AND purged_at IS NULL
              AND archived_at IS NULL
            ORDER BY stock ASC, name ASC
            LIMIT 8`,
                [ownerId]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COALESCE(SUM(CASE WHEN oi.id IS NOT NULL AND o.status = 'COMPLETED' THEN oi.quantity * oi.price ELSE 0 END), 0)::numeric(14,2) AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND ${itemScope}
            GROUP BY day
            ORDER BY day`,
                [ownerId, rangeDays]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(month::date, 'Mon') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(DATE_TRUNC('month', CURRENT_DATE) - ($2::int) * INTERVAL '1 month', DATE_TRUNC('month', CURRENT_DATE), INTERVAL '1 month') AS month
             LEFT JOIN orders o
               ON o.created_at >= month
              AND o.created_at < month + INTERVAL '1 month'
              AND o.status = 'COMPLETED'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND ${itemScope}
            GROUP BY month
            ORDER BY month`,
                [ownerId, monthsBack]
            ),
        ]);

        return {
            metrics: metricsRes.rows[0] ?? {},
            orders: ordersRes.rows,
            productCategories: productCategoryRes.rows,
            orderTrend: orderTrendRes.rows,
            orderStatuses: orderStatusRes.rows,
            lowStock: lowStockRes.rows,
            revenueTrend: revenueTrendRes.rows,
            completedMonthly: completedMonthlyRes.rows,
        };
    }

    async listProducts(scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = await this.db.query(
            `SELECT p.*,cp.sku AS catalog_sku,cp.name AS catalog_name,cp.description AS catalog_description,cp.category AS catalog_category
               FROM products p
               LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
              WHERE ${businessId ? "p.business_id = $1 AND p.product_origin = 'STORE_HUB_BUSINESS'" : "p.seller_id = $1 AND p.product_origin IN ('LEGACY_SELLER','UNRESOLVED')"}
                AND p.purged_at IS NULL
              ORDER BY
                CASE WHEN p.archived_at IS NULL THEN 0 ELSE 1 END,
                p.updated_at DESC,
                p.created_at DESC`,
            [businessId || sellerId]
        );
        return result.rows;
    }

    async listActiveStoreHubCatalog(businessId) {
        const result=await this.db.query(
            `SELECT id,business_id,sku,name,description,category,barcode,gtin,status,images,specifications,variants,
                    stock_quantity,original_price,discount_percent,final_price,escrow_fee_percent
               FROM store_hub_product_catalog
              WHERE business_id=$1 AND status='ACTIVE'
              ORDER BY LOWER(name),id`,[businessId]);
        return result.rows;
    }

    async findAuthorizedCatalogProduct({businessId,sellerId,catalogProductId},client=this.db) {
        const result=await client.query(
            `SELECT cp.id,cp.business_id,cp.sku,cp.name,cp.description,cp.category,cp.barcode,cp.gtin,cp.images,
                    cp.specifications,cp.variants,cp.stock_quantity,cp.original_price,cp.discount_percent,
                    cp.final_price,cp.escrow_fee_percent
               FROM store_hub_product_catalog cp
               JOIN business_memberships bm ON bm.business_id=cp.business_id
                 AND bm.user_id=$2 AND bm.authority_model='STORE_HUB'
                 AND bm.business_role='SELLER' AND bm.status='ACTIVE'
              WHERE cp.id=$1 AND cp.business_id=$3 AND cp.status='ACTIVE'`,
            [catalogProductId,sellerId,businessId]);
        return result.rows[0]??null;
    }

    async findEditableProduct(productId, scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = await this.db.query(
            `SELECT p.*,cp.sku AS catalog_sku,cp.name AS catalog_name,cp.description AS catalog_description,cp.category AS catalog_category,cp.status AS catalog_status,
                    cp.images AS catalog_images,cp.specifications AS catalog_specifications,cp.variants AS catalog_variants,
                    cp.stock_quantity AS catalog_stock_quantity,cp.original_price AS catalog_original_price,
                    cp.discount_percent AS catalog_discount_percent,cp.final_price AS catalog_final_price,
                    cp.escrow_fee_percent AS catalog_escrow_fee_percent
               FROM products p LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
              WHERE p.id=$1 AND ${businessId ? "p.business_id=$2 AND p.product_origin='STORE_HUB_BUSINESS'" : "p.seller_id=$2 AND p.product_origin IN ('LEGACY_SELLER','UNRESOLVED')"} AND p.archived_at IS NULL AND p.purged_at IS NULL`,
            [productId, businessId || sellerId]
        );
        return result.rows[0] ?? null;
    }

    async createProduct(product) {
        return this.withBusinessProductAudit({ businessId: product.businessId, actorId: product.actorId,
            action: 'SELLER_PRODUCT_CREATED', targetId: product.id, requestId: product.requestId }, async (executor) => {
        if (product.businessId) {
            const result = await executor.query(
                `WITH authorized AS (
                    SELECT cp.id,cp.name,cp.description,cp.category
                      FROM store_hub_product_catalog cp
                      JOIN business_memberships bm ON bm.business_id=cp.business_id
                        AND bm.user_id=$3 AND bm.authority_model='STORE_HUB'
                        AND bm.business_role='SELLER' AND bm.status='ACTIVE'
                     WHERE cp.id=$4 AND cp.business_id=$2 AND cp.status='ACTIVE'
                     FOR SHARE OF cp,bm
                 )
                 INSERT INTO products (
                    id,seller_id,business_id,catalog_product_id,product_origin,name,description,category,condition,condition_note,
                    price,original_price,seller_currency,seller_price,seller_original_price,discount,stock,images,specs,variants,escrow_fee,is_active
                 )
                 SELECT $1,$3,$2,authorized.id,'STORE_HUB_BUSINESS',authorized.name,authorized.description,authorized.category,'NEW',$5,
                    $6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17
                   FROM authorized
                 RETURNING *`,
                [product.id,product.businessId,product.sellerId,product.catalogProductId,product.conditionNote,
                    product.price,product.originalPrice,product.sellerCurrency,product.sellerPrice,product.sellerOriginalPrice,
                    product.discount,product.stock,product.images,JSON.stringify(product.specs),JSON.stringify(product.variants),
                    product.escrowFee,product.isActive]
            );
            if (!result.rows[0]) {
                const error=new Error('An active Business catalog product and Seller membership are required.');
                error.status=409;
                throw error;
            }
            return result.rows[0];
        }
        const result = await executor.query(
            `INSERT INTO products (
          id, seller_id, business_id, catalog_product_id, product_origin, name, description, category, condition, condition_note,
          price, original_price, seller_currency, seller_price, seller_original_price, discount,
          stock, images, specs, variants, escrow_fee, is_active
       ) VALUES ($1,$2,$3,NULL,$4,$5,$6,$7,'NEW',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20)
       RETURNING *`,
            [
                product.id,
                product.sellerId,
                product.businessId ?? null,
                'LEGACY_SELLER',
                product.name,
                product.description,
                product.category,
                product.conditionNote,
                product.price,
                product.originalPrice,
                product.sellerCurrency,
                product.sellerPrice,
                product.sellerOriginalPrice,
                product.discount,
                product.stock,
                product.images,
                JSON.stringify(product.specs),
                JSON.stringify(product.variants),
                product.escrowFee,
                product.isActive,
            ]
        );
        return result.rows[0];
        });
    }

    async updateProduct(product) {
        return this.withBusinessProductAudit({ businessId: product.businessId, actorId: product.actorId,
            action: 'SELLER_PRODUCT_UPDATED', targetId: product.productId, requestId: product.requestId }, async (executor) => {
        if(product.businessId){
            const result=await executor.query(
                `UPDATE products p
                    SET condition='NEW',condition_note=$1,price=$2,original_price=$3,seller_currency=$4,
                        seller_price=$5,seller_original_price=$6,discount=$7,stock=$8,images=$9,
                        specs=$10::jsonb,variants=$11::jsonb,escrow_fee=$12,is_active=$13
                  WHERE p.id=$14 AND p.business_id=$15 AND p.product_origin='STORE_HUB_BUSINESS'
                    AND p.catalog_product_id IS NOT NULL AND p.archived_at IS NULL AND p.purged_at IS NULL
                    AND ($13=FALSE OR (
                        EXISTS (SELECT 1 FROM store_hub_product_catalog cp WHERE cp.id=p.catalog_product_id
                            AND cp.business_id=p.business_id AND cp.status='ACTIVE')
                        AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                            AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                            AND bm.business_role='SELLER' AND bm.status='ACTIVE')
                    ))
                  RETURNING p.*`,
                [product.conditionNote,product.price,product.originalPrice,product.sellerCurrency,product.sellerPrice,
                    product.sellerOriginalPrice,product.discount,product.stock,product.images,JSON.stringify(product.specs),
                    JSON.stringify(product.variants),product.escrowFee,product.isActive,product.productId,product.businessId]
            );
            return result.rows[0]??null;
        }
        const result = await executor.query(
            `UPDATE products
                SET name=$1,
                    description=$2,
                    category=$3,
                    condition='NEW',
                    condition_note=$4,
                    price=$5,
                    original_price=$6,
                    seller_currency=$7,
                    seller_price=$8,
                    seller_original_price=$9,
                    discount=$10,
                    stock=$11,
                    images=$12,
                    specs=$13::jsonb,
                    variants=$14::jsonb,
                    escrow_fee=$15,
                    is_active=$16
              WHERE id=$17
                AND ${product.businessId ? "business_id=$18 AND product_origin='STORE_HUB_BUSINESS'" : "seller_id=$18 AND product_origin IN ('LEGACY_SELLER','UNRESOLVED')"}
                AND archived_at IS NULL
                AND purged_at IS NULL
              RETURNING *`,
            [
                product.name,
                product.description,
                product.category,
                product.conditionNote,
                product.price,
                product.originalPrice,
                product.sellerCurrency,
                product.sellerPrice,
                product.sellerOriginalPrice,
                product.discount,
                product.stock,
                product.images,
                JSON.stringify(product.specs),
                JSON.stringify(product.variants),
                product.escrowFee,
                product.isActive,
                product.productId,
                product.businessId || product.sellerId,
            ]
        );
        return result.rows[0] ?? null;
        });
    }

    async updateProductActive(productId, scope, isActive, actorId, requestId) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        return this.withBusinessProductAudit({ businessId, actorId, action: 'SELLER_PRODUCT_VISIBILITY_CHANGED',
            targetId: productId, requestId }, async (executor) => {
        if(businessId){
            const result=await executor.query(
                `UPDATE products p SET is_active=$1
                  WHERE p.id=$2 AND p.business_id=$3 AND p.product_origin='STORE_HUB_BUSINESS'
                    AND p.archived_at IS NULL AND p.purged_at IS NULL
                    AND ($1=FALSE OR (
                        p.catalog_product_id IS NOT NULL
                        AND EXISTS (SELECT 1 FROM store_hub_product_catalog cp WHERE cp.id=p.catalog_product_id
                            AND cp.business_id=p.business_id AND cp.status='ACTIVE')
                        AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                            AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                            AND bm.business_role='SELLER' AND bm.status='ACTIVE')
                    ))
                  RETURNING p.*`,[isActive,productId,businessId]);
            return result.rows[0]??null;
        }
        const result = await executor.query(
            `UPDATE products SET is_active=$1 WHERE id=$2 AND ${businessId ? "business_id=$3 AND product_origin='STORE_HUB_BUSINESS'" : "seller_id=$3 AND product_origin IN ('LEGACY_SELLER','UNRESOLVED')"} AND archived_at IS NULL AND purged_at IS NULL RETURNING *`,
            [isActive, productId, businessId || sellerId]
        );
        return result.rows[0] ?? null;
        });
    }

    async archiveProduct(productId, scope, archiveExpiresAt, actorId, requestId) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        return this.withBusinessProductAudit({ businessId, actorId, action: 'SELLER_PRODUCT_ARCHIVED',
            targetId: productId, requestId }, async (executor) => {
        const result = await executor.query(
            `UPDATE products
                SET archived_at = NOW(),
                    archive_expires_at = $1,
                    is_active = FALSE
              WHERE id = $2
                AND ${businessId ? "business_id = $3 AND product_origin = 'STORE_HUB_BUSINESS'" : "seller_id = $3 AND product_origin IN ('LEGACY_SELLER','UNRESOLVED')"}
                AND archived_at IS NULL
                AND purged_at IS NULL
              RETURNING *`,
            [archiveExpiresAt, productId, businessId || sellerId]
        );
        return result.rows[0] ?? null;
        });
    }

    async restoreProduct(productId, scope, actorId, requestId) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        return this.withBusinessProductAudit({ businessId, actorId, action: 'SELLER_PRODUCT_RESTORED',
            targetId: productId, requestId }, async (executor) => {
        const result = await executor.query(
            `UPDATE products
                SET archived_at = NULL,
                    archive_expires_at = NULL,
                    is_active = TRUE
              WHERE id = $1
                AND ${businessId ? "business_id = $2 AND product_origin = 'STORE_HUB_BUSINESS'" : "seller_id = $2 AND product_origin IN ('LEGACY_SELLER','UNRESOLVED')"}
                AND archived_at IS NOT NULL
                AND purged_at IS NULL
                AND archive_expires_at > NOW()
              RETURNING *`,
            [productId, businessId || sellerId]
        );
        return result.rows[0] ?? null;
        });
    }

    async listCustomers(scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = await this.db.query(
            `SELECT 
                u.id, 
                u.name, 
                u.email, 
                u.phone, 
                u.avatar_url, 
                COUNT(o.id)::int AS orders_count, 
                SUM(oi.price * oi.quantity)::numeric(12,2) AS total_spent, 
                MAX(o.created_at) AS last_order_date
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            JOIN users u ON u.id = o.buyer_id
            WHERE ${businessId ? 'oi.business_id = $1' : 'oi.seller_id = $1'}
            GROUP BY u.id, u.name, u.email, u.phone, u.avatar_url
            ORDER BY last_order_date DESC`,
            [businessId || sellerId]
        );
        return result.rows;
    }

    async listReviews(scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = await this.db.query(
            `SELECT 
                r.id, 
                r.rating, 
                r.body, 
                r.created_at, 
                p.name AS product_name, 
                p.id AS product_id, 
                u.name AS buyer_name, 
                u.avatar_url AS buyer_avatar
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            JOIN users u ON u.id = r.buyer_id
            WHERE ${businessId ? "p.business_id = $1 AND p.product_origin = 'STORE_HUB_BUSINESS'" : "p.seller_id = $1 AND p.product_origin IN ('LEGACY_SELLER','UNRESOLVED')"}
            ORDER BY r.created_at DESC`,
            [businessId || sellerId]
        );
        return result.rows;
    }

    async updateSellerOnboarding(client, {
        userId,
        role,
        sellerType,
        onboardingStep,
        onboardingCompleted,
        canSell,
        businessType,
        storeName,
        businessAddress,
        businessCity,
        businessCountry,
        governmentIdNumber,
        businessRegistrationNumber,
        taxIdentificationNumber,
        payoutMethod,
        payoutAccount,
        preferredCurrency,
        userPublicSelect,
    }) {
        const result = await client.query(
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
                        + CASE WHEN role IS DISTINCT FROM $1 THEN 1 ELSE 0 END,
                    verification_status = CASE
                      WHEN verification_status IN ('VERIFIED','SUSPENDED') THEN verification_status
                      ELSE 'PENDING'
                    END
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
                role,
                sellerType,
                onboardingStep,
                onboardingCompleted,
                canSell,
                businessType,
                storeName,
                businessAddress,
                businessCity,
                businessCountry,
                governmentIdNumber,
                businessRegistrationNumber,
                taxIdentificationNumber,
                payoutMethod,
                payoutAccount,
                preferredCurrency,
                userId,
            ]
        );
        return result.rows[0] ?? null;
    }

    async findExistingVerification(client, sellerId) {
        const result = await client.query(
            `SELECT id FROM seller_verifications
              WHERE seller_id = $1 AND status IN ('PENDING','VERIFIED','SUSPENDED')
              ORDER BY submission_date DESC
              LIMIT 1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async createSellerVerification(client, {
        id,
        sellerId,
        governmentIdType,
        storeName,
        contactPhone,
        contactEmail,
        bankName,
        bankAccountNumber,
        gcashNumber,
    }) {
        await client.query(
            `INSERT INTO seller_verifications (
                id, seller_id, status, government_id_type, store_name, contact_phone,
                contact_email, bank_name, bank_account_number, gcash_number
             ) VALUES ($1, $2, 'PENDING', $3, $4, $5, $6, $7, $8, $9)`,
            [
                id,
                sellerId,
                governmentIdType,
                storeName,
                contactPhone,
                contactEmail,
                bankName,
                bankAccountNumber,
                gcashNumber,
            ]
        );
    }

    async createVerificationLog(client, { id, verificationId, action, note, newStatus }) {
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, new_status)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, verificationId, action, note, newStatus]
        );
    }

    async getPublicSellerProfile(sellerId) {
        const result = await this.db.query(
            `SELECT id, name, avatar_url, created_at, is_verified, verification_status, trust_score, trust_category, response_time_avg, avg_rating, total_orders
               FROM users WHERE id = $1 AND role = 'seller' AND deleted_at IS NULL`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async listPublicStoreDirectory() {
        const result = await this.db.query(
            `SELECT b.id,
                    b.display_name AS name,
                    COALESCE(NULLIF(b.barangay, ''), NULLIF(b.business_city, ''), 'Davao City') AS district,
                    COALESCE(NULLIF(b.business_type, ''), 'Local business') AS specialty,
                    COALESCE(owner.avg_rating, 0)::numeric(3,2) AS rating,
                    NULLIF(to_jsonb(b)->>'latitude', '')::numeric AS latitude,
                    NULLIF(to_jsonb(b)->>'longitude', '')::numeric AS longitude
               FROM businesses b
               JOIN users owner ON owner.id = b.seller_account_id
              WHERE b.status = 'ACTIVE'
                AND b.verification_status = 'VERIFIED'
                AND owner.role = 'seller'
                AND owner.deleted_at IS NULL
                AND owner.account_status = 'ACTIVE'
                AND owner.verification_status = 'VERIFIED'
                AND LOWER(COALESCE(b.business_city, owner.business_city, '')) IN ('davao city', 'davao')
              ORDER BY b.display_name ASC, b.id ASC`
        );
        return result.rows;
    }

    async getSellerActiveBadges(sellerId) {
        const result = await this.db.query(
            `SELECT badge_type FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [sellerId]
        );
        return result.rows;
    }

    async getSellerRecentProducts(sellerId, limit) {
        const result = await this.db.query(
            `SELECT id, name, price, original_price, images, category, avg_rating FROM products 
              WHERE seller_id = $1 AND is_active = TRUE AND archived_at IS NULL LIMIT $2`,
            [sellerId, limit]
        );
        return result.rows;
    }
}


module.exports = { SellerRepository };
