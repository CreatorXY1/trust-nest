'use strict';

const { Pool } = require('pg');
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { BusinessRepository } = require('../backend/src/repositories/BusinessRepository.cjs');
const { StoreHubRegistrationRepository } = require('../backend/src/repositories/StoreHubRegistrationRepository.cjs');
const { StoreHubRegistrationService } = require('../backend/src/services/StoreHubRegistrationService.cjs');
const { StoreHubWorkforceRepository } = require('../backend/src/repositories/StoreHubWorkforceRepository.cjs');
const { StoreHubWorkforceService } = require('../backend/src/services/StoreHubWorkforceService.cjs');
const { SellerRepository } = require('../backend/src/repositories/SellerRepository.cjs');
const { OrderRepository } = require('../backend/src/repositories/OrderRepository.cjs');
const { ChatRepository } = require('../backend/src/repositories/ChatRepository.cjs');
const { StoreHubPayoutRepository } = require('../backend/src/repositories/StoreHubPayoutRepository.cjs');
const { StoreHubPayoutService } = require('../backend/src/services/StoreHubPayoutService.cjs');
const { BuyerRepository } = require('../backend/src/repositories/BuyerRepository.cjs');
const { BuyerService } = require('../backend/src/services/BuyerService.cjs');
const { createRequireStoreHubRole } = require('../backend/src/middleware/storeHubAccess.cjs');
const { registerStoreHubRoutes } = require('../backend/src/routes/storeHub.routes.cjs');
const { registerSellerCoreRoutes } = require('../backend/src/routes/seller.routes.cjs');
const { registerDeliveryTaskRoutes } = require('../backend/src/routes/deliveryTask.routes.cjs');
const { DeliveryTaskRepository } = require('../backend/src/repositories/DeliveryTaskRepository.cjs');
const { registerSellerEscrowRoutes, registerAdminEscrowRoutes } = require('../backend/src/routes/escrow.routes.cjs');
const { createRequireBuyerAccount, createRequireSellerType } = require('../backend/src/middleware/storeHubBusinessAccess.cjs');

const connectionString = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!connectionString) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
const parsed = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !new Set(['localhost', '127.0.0.1', '::1']).has(parsed.hostname)
    || !/trustnest[_-]test$/i.test(decodeURIComponent(parsed.pathname.slice(1)))) {
    throw new Error('Store Hub verification requires a local disposable trustnest_test PostgreSQL database.');
}
if (connectionString === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
}

const pool = new Pool({ connectionString, max: 4 });
const assert = (condition, message) => {
    if (!condition) throw new Error(message);
};
let internalTestPool=null;

async function main() {
    const client = await pool.connect();
    try {
        const migrationPath = path.resolve(__dirname, 'migrations/20260927_store_hub_workforce_foundation.sql');
        const migrationSql = fs.readFileSync(migrationPath, 'utf8');
        await client.query(migrationSql);
        await client.query(migrationSql);
        await verifyLegacySchemaMigration(client, migrationSql);
        const registrationMigrationPath = path.resolve(__dirname, 'migrations/20260927_store_hub_registration_stage2.sql');
        const registrationMigrationSql = fs.readFileSync(registrationMigrationPath, 'utf8');
        await client.query(registrationMigrationSql);
        await client.query(registrationMigrationSql);
        const verificationMigrationPath=path.resolve(__dirname,'migrations/20260927_store_hub_stage2_verification.sql');
        const verificationMigrationSql=fs.readFileSync(verificationMigrationPath,'utf8');
        await client.query(verificationMigrationSql);
        await client.query(verificationMigrationSql);
        const recoveryMigrationPath=path.resolve(__dirname,'migrations/20260927_store_hub_registration_verification_recovery.sql');
        const recoveryMigrationSql=fs.readFileSync(recoveryMigrationPath,'utf8');
        await client.query(recoveryMigrationSql);
        await client.query(recoveryMigrationSql);
        const workforceMigrationPath=path.resolve(__dirname,'migrations/20260927_store_hub_workforce_lifecycle.sql');
        const workforceMigrationSql=fs.readFileSync(workforceMigrationPath,'utf8');
        await client.query(workforceMigrationSql);
        await client.query(workforceMigrationSql);
        const stage4MigrationSql=fs.readFileSync(path.resolve(__dirname,'migrations/20260928_store_hub_business_data_stage4.sql'),'utf8');
        await client.query(stage4MigrationSql);
        await client.query(stage4MigrationSql);
        const catalogMigrationSql=fs.readFileSync(path.resolve(__dirname,'migrations/20260929_store_hub_product_catalog_stage4.sql'),'utf8');
        await client.query(catalogMigrationSql);
        await client.query(catalogMigrationSql);
        const deliveryDeclineMigrationSql=fs.readFileSync(path.resolve(__dirname,'migrations/20260929_delivery_decline_contact_stage5.sql'),'utf8');
        await client.query(deliveryDeclineMigrationSql);
        await client.query(deliveryDeclineMigrationSql);
        const declineContactSchema=await client.query(`
            SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema='public' AND table_name='delivery_assignments'
                  AND column_name='decline_contact_phone') AS has_contact_snapshot,
              EXISTS (SELECT 1 FROM pg_constraint
                WHERE conrelid='delivery_assignments'::regclass
                  AND conname='delivery_assignment_decline_contact_phone_check') AS has_contact_state_check`);
        assert(declineContactSchema.rows[0]?.has_contact_snapshot&&declineContactSchema.rows[0]?.has_contact_state_check,
            'The Stage 5 decline contact migration did not create its contact snapshot and state constraint.');
        const registrationTable = await client.query("SELECT to_regclass('store_hub_business_registrations') AS registration_table");
        assert(registrationTable.rows[0]?.registration_table, 'The Stage 2 migration did not create the business-registration authority table.');
        await verifyConcurrentRegistrationRetry();
        await verifyConcurrentManagerUniqueness();
        await client.query('BEGIN');
        await verifyStoreHubRegistrationService(client);
        const previousDatabaseUrl=process.env.DATABASE_URL;
        process.env.DATABASE_URL=connectionString;
        // AuthService loads the production auth middleware, which owns a
        // process-wide database pool. Require it only after DATABASE_URL has
        // been pointed at the guarded local TEST_DATABASE_URL above.
        let AuthService;
        try {
            ({AuthService}=require('../backend/src/services/AuthService.cjs'));
            internalTestPool=require('../backend/db.cjs').db;
        } finally {
            if(previousDatabaseUrl===undefined)delete process.env.DATABASE_URL;
            else process.env.DATABASE_URL=previousDatabaseUrl;
        }
        const businessRepository = new BusinessRepository({ db: client });
        const authService = new AuthService({
            businessRepository,
            USER_PUBLIC_SELECT: '*',
            userRepository: {
                findById: async (id) => {
                    const result = await client.query('SELECT id, deleted_at FROM users WHERE id = $1', [id]);
                    return result.rows[0] ?? null;
                },
            },
        });

        async function user(name, role = 'seller') {
            const result = await client.query(
                `INSERT INTO users (name,email,password_hash,role,seller_type)
                 VALUES ($1,$2,'store-hub-verification-only',$3,CASE WHEN $3='seller' THEN 'business' ELSE NULL END)
                 RETURNING id,email`,
                [name, `${name.toLowerCase().replaceAll(' ', '-')}-${crypto.randomUUID()}@store-hub.test.invalid`, role]
            );
            return result.rows[0];
        }

        async function business(name, account) {
            const result = await client.query(
                `INSERT INTO businesses (seller_account_id,display_name,verification_status,status)
                 VALUES ($1,$2,'VERIFIED','ACTIVE') RETURNING id`,
                [account.id, name]
            );
            return result.rows[0].id;
        }

        async function membership(businessId, account, role) {
            await client.query(
                `INSERT INTO business_memberships
                    (business_id,user_id,company_email,authority_model,business_role,status)
                 VALUES ($1,$2,$3,'STORE_HUB',$4,'ACTIVE')`,
                [businessId, account.id, account.email, role]
            );
        }

        const manager = await user('Store Hub Manager');
        const seller = await user('Store Hub Seller');
        const worker = await user('Store Hub Delivery Worker', 'buyer');
        const resourceOwner = await user('Store Hub Resource Owner');
        const businessId = await business('Store Hub Verification Shop', resourceOwner);
        await membership(businessId, manager, 'MANAGER');
        await membership(businessId, seller, 'SELLER');
        await client.query(
            `INSERT INTO delivery_worker_memberships (business_id,user_id,email,contact_phone,status,activated_at)
             VALUES ($1,$2,$3,'+639000000001','ACTIVE',NOW())`,
            [businessId, worker.id, worker.email]
        );

        const managerContext = await authService.getStoreHubContext(manager.id);
        const sellerContext = await authService.getStoreHubContext(seller.id);
        const workerContext = await authService.getStoreHubContext(worker.id);
        assert(managerContext.interface === 'manager', 'Manager relationship resolved to the wrong interface.');
        assert(sellerContext.interface === 'seller', 'Seller relationship resolved to the wrong interface.');
        assert(workerContext.interface === 'delivery', 'Delivery relationship resolved to the wrong interface.');
        assert([managerContext, sellerContext, workerContext].every((context) => context.businessId === businessId),
            'The relationship resolver returned a different business than the stored assignment.');

        await verifyStoreHubWorkforceLifecycle(client);

        const secondOwner = await user('Store Hub Second Resource Owner');
        const secondBusinessId = await business('Store Hub Second Shop', secondOwner);
        await membership(secondBusinessId, seller, 'SELLER');
        await assertRejectsStatus(
            () => authService.getStoreHubContext(seller.id), 409,
            'An account with multiple business relationships was not blocked.'
        );

        await client.query('SAVEPOINT duplicate_manager');
        let duplicateManagerRejected = false;
        try {
            await membership(businessId, await user('Store Hub Second Manager'), 'MANAGER');
        } catch (error) {
            duplicateManagerRejected = error.code === '23505';
            await client.query('ROLLBACK TO SAVEPOINT duplicate_manager');
        }
        assert(duplicateManagerRejected, 'The database did not enforce one active Manager per business.');

        await client.query(
            `UPDATE delivery_worker_memberships SET status='REVOKED', revoked_at=NOW()
              WHERE business_id=$1 AND user_id=$2`,
            [businessId, worker.id]
        );
        await assertRejectsStatus(
            () => authService.getStoreHubContext(worker.id), 403,
            'A revoked Delivery Worker relationship remained usable.'
        );

        await client.query('ROLLBACK');
        await verifyStage4BusinessData();
        await verifyStage4CheckoutSnapshot();
        const sessionCheck=spawnSync(process.execPath,[path.resolve(__dirname,'verify-store-hub-session-version.cjs')],{
            encoding:'utf8',env:{...process.env,DATABASE_URL:connectionString},timeout:15000,
        });
        assert(sessionCheck.status===0,`Manager session-version fencing failed: ${sessionCheck.stderr||sessionCheck.stdout||sessionCheck.error?.message||'unknown child-process error'}`);
        if(sessionCheck.stdout)process.stdout.write(sessionCheck.stdout);
        console.log('PASS: Stage 1 migration replay/rollback/recovery and concurrency; Stage 2 registration, verification, evidence, Owner contact verification, recovery cases/transfers/session fencing; Stage 3 workforce invite/redeem/revoke, email/business binding, pending business restrictions, role resolution, migration replay and unique identity enforcement; Stage 4 product-origin fail-closed behavior, Business catalog/SKU/GTIN, catalog-authorized Seller listing and role APIs, departure-safe held escrow with settlement/refund/dispute, business-scoped Seller reads, payout encryption/masking/versioning/review/audit, checkout snapshots, rollback/no-stock-decrement cases, and business isolation.');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
        await pool.end();
        if(internalTestPool)await internalTestPool.end();
    }
}

async function verifyStage4BusinessData() {
    const suffix=crypto.randomUUID();
    const ids={owner:crypto.randomUUID(),seller:crypto.randomUUID(),otherSeller:crypto.randomUUID(),manager:crypto.randomUUID(),otherManager:crypto.randomUUID(),finance:crypto.randomUUID(),financeAdmin:crypto.randomUUID(),wrongTeamAdmin:crypto.randomUUID(),unassignedAdmin:crypto.randomUUID(),worker:crypto.randomUUID(),stranger:crypto.randomUUID(),buyerPortal:crypto.randomUUID(),business:crypto.randomUUID(),otherBusiness:crypto.randomUUID(),catalogProduct:crypto.randomUUID(),otherCatalogProduct:crypto.randomUUID(),legacyProduct:crypto.randomUUID(),hubProduct:crypto.randomUUID(),unresolvedProduct:crypto.randomUUID(),conversation:crypto.randomUUID(),orderItem:crypto.randomUUID(),review:crypto.randomUUID(),deliveryTask:crypto.randomUUID(),deliveryAssignment:crypto.randomUUID(),order:`STAGE4-${crypto.randomUUID()}`};
    const createdUsers=[ids.owner,ids.seller,ids.otherSeller,ids.manager,ids.otherManager,ids.finance,ids.financeAdmin,ids.wrongTeamAdmin,ids.unassignedAdmin,ids.worker,ids.stranger,ids.buyerPortal];
    const cleanup=async()=>{
        await pool.query(`DELETE FROM store_hub_payout_events WHERE business_id=ANY($1::uuid[])`,[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query(`UPDATE store_hub_payout_change_requests SET completed_destination_id=NULL WHERE business_id=ANY($1::uuid[])`,[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query(`DELETE FROM store_hub_payout_destinations WHERE business_id=ANY($1::uuid[])`,[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query(`DELETE FROM store_hub_payout_change_requests WHERE business_id=ANY($1::uuid[])`,[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query(`DELETE FROM delivery_capabilities WHERE business_id=ANY($1::uuid[])`,[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query('DELETE FROM delivery_assignments WHERE id=$1',[ids.deliveryAssignment]).catch(()=>{});
        await pool.query('DELETE FROM delivery_tasks WHERE id=$1',[ids.deliveryTask]).catch(()=>{});
        await pool.query('DELETE FROM orders WHERE id=$1',[ids.order]).catch(()=>{});
        await pool.query('DELETE FROM conversations WHERE id=$1',[ids.conversation]).catch(()=>{});
        await pool.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[[ids.legacyProduct,ids.hubProduct,ids.unresolvedProduct]]).catch(()=>{});
        await pool.query('DELETE FROM store_hub_product_catalog WHERE business_id=ANY($1::uuid[])',[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query('DELETE FROM businesses WHERE id=ANY($1::uuid[])',[[ids.business,ids.otherBusiness]]).catch(()=>{});
        await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[createdUsers]).catch(()=>{});
    };
    try {
        for (const [id,label] of [[ids.owner,'origin-owner'],[ids.seller,'origin-seller'],[ids.otherSeller,'origin-other-seller'],[ids.manager,'origin-manager'],[ids.otherManager,'origin-other-manager'],[ids.finance,'origin-finance'],[ids.financeAdmin,'origin-finance-admin'],[ids.wrongTeamAdmin,'origin-wrong-team-admin'],[ids.unassignedAdmin,'origin-unassigned-admin'],[ids.worker,'origin-worker'],[ids.stranger,'origin-stranger'],[ids.buyerPortal,'origin-buyer-portal']]) {
            await pool.query(`INSERT INTO users(id,name,email,password_hash,role,seller_type)
                VALUES($1,$2,$3,'stage4-test-only','seller','business')`,[id,label,`${label}-${suffix}@stage4.test.invalid`]);
        }
        await pool.query(`INSERT INTO businesses(id,seller_account_id,display_name,status,verification_status)
            VALUES($1,$2,'Stage 4 business A','ACTIVE','VERIFIED'),($3,$4,'Stage 4 business B','ACTIVE','VERIFIED')`,
        [ids.business,ids.owner,ids.otherBusiness,ids.otherSeller]);
        await pool.query(`UPDATE users SET role='buyer',seller_type=NULL WHERE id=$1`,[ids.buyerPortal]);
        await pool.query(`UPDATE users SET role='admin',admin_role='ADMIN' WHERE id=ANY($1::uuid[])`,
            [[ids.financeAdmin,ids.wrongTeamAdmin,ids.unassignedAdmin]]);
        await pool.query(`INSERT INTO admin_assignments(id,user_id,team,functional_role,modules,permissions,status)
            VALUES($1,$2,'FINANCE_AND_ESCROW','TEAM_MEMBER',ARRAY['payments'],'["payments.view"]'::jsonb,'ACTIVE'),
                  ($3,$4,'MERCHANT_AND_CATALOG','TEAM_MEMBER',ARRAY['sellers'],'["sellers.view"]'::jsonb,'ACTIVE')`,
        [crypto.randomUUID(),ids.financeAdmin,crypto.randomUUID(),ids.wrongTeamAdmin]);
        for (const [businessId,userId,role] of [[ids.business,ids.manager,'MANAGER'],[ids.business,ids.seller,'SELLER'],[ids.otherBusiness,ids.otherSeller,'SELLER'],[ids.otherBusiness,ids.otherManager,'MANAGER']]) {
            const user=await pool.query('SELECT email FROM users WHERE id=$1',[userId]);
            await pool.query(`INSERT INTO business_memberships(business_id,user_id,company_email,authority_model,business_role,status,joined_at)
                VALUES($1,$2,$3,'STORE_HUB',$4,'ACTIVE',NOW())`,[businessId,userId,user.rows[0].email,role]);
        }
        await pool.query(`INSERT INTO store_hub_product_catalog(id,business_id,sku,name,category,created_by)
            VALUES($1,$2,'SKU-001','Stage 4 business product','Verification',$3),
                  ($4,$5,'SKU-001','Stage 4 product for other business','Verification',$6)`,
        [ids.catalogProduct,ids.business,ids.manager,ids.otherCatalogProduct,ids.otherBusiness,ids.otherManager]);
        const {StoreHubCatalogRepository}=require('../backend/src/repositories/StoreHubCatalogRepository.cjs');
        const {StoreHubCatalogService}=require('../backend/src/services/StoreHubCatalogService.cjs');
        const catalogService=new StoreHubCatalogService({repository:new StoreHubCatalogRepository({db:pool})});
        const optionalBarcodeResult=await catalogService.create({businessId:ids.business,actorId:ids.manager,body:{sku:`OPTIONAL-${suffix.slice(0,8)}`,name:'Optional barcode item',category:'Verification'}});
        const optionalBarcode=optionalBarcodeResult.product;
        assert(!optionalBarcode.barcode&&!optionalBarcode.gtin,'Optional barcode/GTIN unexpectedly became required.');
        await assertPgError(()=>pool.query(`INSERT INTO store_hub_product_catalog(business_id,sku,name,category)
            VALUES($1,'SKU-001','Duplicate same-business SKU','Verification')`,[ids.business]),
        '23505','The database did not enforce business-scoped SKU uniqueness.');
        await assertPgError(()=>pool.query(`INSERT INTO store_hub_product_catalog(business_id,name,category)
            VALUES($1,'Catalog item without SKU','Verification')`,[ids.business]),
        '23502','The database accepted a catalog product without a required SKU.');
        assert((await pool.query('SELECT id FROM store_hub_product_catalog WHERE id=$1 AND business_id=$2',[ids.otherCatalogProduct,ids.otherBusiness])).rowCount===1,
            'The same SKU was not allowed in a different business namespace.');
        const ownerEmail=await pool.query('SELECT email FROM users WHERE id=$1',[ids.owner]);
        await pool.query(`INSERT INTO business_memberships(business_id,user_id,company_email,authority_model,business_role,status,joined_at)
            VALUES($1,$2,$3,'LEGACY','OWNER','ACTIVE',NOW())`,[ids.business,ids.owner,ownerEmail.rows[0].email]);
        const worker=await pool.query('SELECT email FROM users WHERE id=$1',[ids.worker]);
        await pool.query(`INSERT INTO delivery_worker_memberships(business_id,user_id,email,contact_phone,status,created_by,activated_at)
            VALUES($1,$2,$3,'+639000000099','ACTIVE',$4,NOW())`,[ids.business,ids.worker,worker.rows[0].email,ids.manager]);
        await pool.query(`INSERT INTO delivery_capabilities(business_id,user_id,status,created_by,status_reason)
            VALUES($1,$2,'ACTIVE',$3,'Stage 5 disposable verification fixture')`,[ids.business,ids.worker,ids.owner]);
        const sellerRepository=new SellerRepository({db:pool});
        const authorizedCatalog=await sellerRepository.findAuthorizedCatalogProduct({businessId:ids.business,sellerId:ids.seller,catalogProductId:ids.catalogProduct});
        assert(authorizedCatalog?.business_id===ids.business,'An active Seller could not resolve the catalog product assigned to its business.');
        assert(!(await sellerRepository.findAuthorizedCatalogProduct({businessId:ids.business,sellerId:ids.seller,catalogProductId:ids.otherCatalogProduct})),
            'Seller authorization accepted a catalog product owned by another business.');
        await sellerRepository.createProduct({id:ids.hubProduct,sellerId:ids.seller,businessId:ids.business,catalogProductId:ids.catalogProduct,
            actorId:ids.seller,requestId:`stage4-catalog-listing-${suffix}`,conditionNote:null,price:100,originalPrice:100,sellerCurrency:'PHP',
            sellerPrice:100,sellerOriginalPrice:100,discount:0,stock:2,images:[],specs:[],variants:[],escrowFee:2.5,isActive:true});
        let foreignListingBlocked=false;
        try{await sellerRepository.createProduct({id:crypto.randomUUID(),sellerId:ids.seller,businessId:ids.business,catalogProductId:ids.otherCatalogProduct,
            actorId:ids.seller,requestId:`stage4-foreign-listing-${suffix}`,conditionNote:null,price:100,originalPrice:100,sellerCurrency:'PHP',
            sellerPrice:100,sellerOriginalPrice:100,discount:0,stock:1,images:[],specs:[],variants:[],escrowFee:2.5,isActive:true});}
        catch(error){foreignListingBlocked=error.status===409;}
        assert(foreignListingBlocked,'Seller listing creation accepted another Business catalog product.');
        const origin=await pool.query('SELECT product_origin,business_id FROM products WHERE id=$1',[ids.hubProduct]);
        assert(origin.rows[0]?.product_origin==='STORE_HUB_BUSINESS'&&origin.rows[0]?.business_id===ids.business,
            'A Store Hub product did not persist its business-origin proof.');
        await pool.query(`INSERT INTO conversations(id,buyer_id,seller_id,product_id)
            VALUES($1,$2,$3,$4)`,[ids.conversation,ids.finance,ids.seller,ids.hubProduct]);
        await pool.query(`INSERT INTO orders(id,buyer_id,status,subtotal,shipping,escrow_fee,total,shipping_address)
            VALUES($1,$2,'CONFIRMED',100,0,0,100,'{}'::jsonb)`,[ids.order,ids.finance]);
        await pool.query(`INSERT INTO delivery_tasks(id,business_id,order_id,obligation_key,created_by)
            VALUES($1,$2,$3,'standard_delivery',$4)`,[ids.deliveryTask,ids.business,ids.order,ids.manager]);
        await pool.query(`INSERT INTO delivery_assignments(id,task_id,business_id,actor_subject_type,actor_user_id,
                status,created_by,assigned_at)
            VALUES($1,$2,$3,'INTERNAL_USER',$4,'ASSIGNED',$5,NOW())`,
        [ids.deliveryAssignment,ids.deliveryTask,ids.business,ids.worker,ids.seller]);
        const deliveryTaskRepository=new DeliveryTaskRepository();
        const actorTasks=await deliveryTaskRepository.listActorTasks(pool,ids.worker);
        const workerTask=actorTasks.find((task)=>task.task_id===ids.deliveryTask);
        assert(workerTask?.business_name==='Stage 4 business A',
            'The Delivery Worker task queue did not return the business display_name from the declared schema.');
        const assignmentToDecline=await deliveryTaskRepository.findAssignment(pool,ids.deliveryAssignment);
        const membershipContact=await deliveryTaskRepository.findWorkerContact(pool,ids.business,ids.worker);
        assert(membershipContact==='+639000000099','The active Delivery Worker contact was not resolved from its own Business membership.');
        const declinedAssignment=await deliveryTaskRepository.transitionAssignment(pool,assignmentToDecline,{
            status:'DECLINED',reason:'Unable to complete route',declineContactPhone:membershipContact,
        });
        assert(declinedAssignment?.status==='DECLINED'
            &&declinedAssignment.reason==='Unable to complete route'
            &&declinedAssignment.decline_contact_phone===membershipContact,
        'The Stage 5 PostgreSQL assignment update did not atomically persist decline reason and server-sourced contact.');
        assert(await deliveryTaskRepository.findWorkerContact(pool,ids.otherBusiness,ids.worker)===null,
            'A Delivery Worker contact resolved outside its assigned Business.');
        await pool.query(`INSERT INTO order_items(id,order_id,product_id,seller_id,business_id,quantity,price)
            VALUES($1,$2,$3,$4,$5,1,100)`,[ids.orderItem,ids.order,ids.hubProduct,ids.seller,ids.business]);
        await pool.query(`INSERT INTO reviews(id,product_id,order_id,buyer_id,rating,body)
            VALUES($1,$2,$3,$4,5,'Stage 4 verification review')`,[ids.review,ids.hubProduct,ids.order,ids.finance]);
        await assertPgError(()=>pool.query(`INSERT INTO products(id,seller_id,business_id,name,price,product_origin)
            VALUES($1,$2,$3,'Store Hub product without catalog',100,'STORE_HUB_BUSINESS')`,[crypto.randomUUID(),ids.seller,ids.business]),
        '23514','The database accepted a Store Hub product without a Business catalog link.');
        await assertPgError(()=>pool.query(`INSERT INTO products(id,seller_id,business_id,catalog_product_id,name,price,product_origin)
            VALUES($1,$2,$3,$4,'Foreign catalog link',100,'STORE_HUB_BUSINESS')`,[crypto.randomUUID(),ids.seller,ids.business,ids.otherCatalogProduct]),
        '23514','The database accepted a catalog product belonging to another business.');
        const unresolved=await pool.query(`INSERT INTO products(id,seller_id,name,price)
            VALUES($1,$2,'Unclassified product',100) RETURNING product_origin,business_id`,[ids.unresolvedProduct,ids.owner]);
        assert(unresolved.rows[0]?.product_origin==='UNRESOLVED'&&unresolved.rows[0]?.business_id===null,
            'A product without authoritative origin evidence was not kept unresolved.');
        await assertPgError(()=>pool.query(`UPDATE products SET business_id=$1 WHERE id=$2`,[ids.otherBusiness,ids.hubProduct]),
            '23514','The product business-origin proof was mutable.');

        await pool.query(`INSERT INTO products(id,seller_id,name,price,product_origin)
            VALUES($1,$2,'Stage 4 legacy product',100,'LEGACY_SELLER')`,[ids.legacyProduct,ids.owner]);
        const businessProducts=await sellerRepository.listProducts({sellerId:ids.seller,businessId:ids.business});
        const foreignProducts=await sellerRepository.listProducts({sellerId:ids.seller,businessId:ids.otherBusiness});
        assert(businessProducts.some((product)=>product.id===ids.hubProduct),'The authorized business Seller could not read its product.');
        assert(!foreignProducts.some((product)=>product.id===ids.hubProduct),'Another business could read the Store Hub product.');
        assert(!businessProducts.some((product)=>[ids.legacyProduct,ids.unresolvedProduct].includes(product.id)),
            'A business Seller read a legacy/unresolved product by seller attribution.');
        const dashboard=await sellerRepository.loadDashboard({sellerId:ids.seller,businessId:ids.business},{rangeDays:14,monthsBack:5});
        assert(Number(dashboard.metrics.total_products)===1,'Seller dashboard was not scoped to the business product set.');
        const customers=await sellerRepository.listCustomers({sellerId:ids.seller,businessId:ids.business});
        assert(customers.some((customer)=>customer.id===ids.finance),'Business Seller could not see its order customer summary.');
        const reviews=await sellerRepository.listReviews({sellerId:ids.seller,businessId:ids.business});
        assert(reviews.some((review)=>review.id===ids.review),'Business Seller could not see its product review.');
        const chatRepository=new ChatRepository({db:pool});
        const businessChats=await chatRepository.listSellerConversations({businessId:ids.business});
        const foreignChats=await chatRepository.listSellerConversations({businessId:ids.otherBusiness});
        assert(businessChats.some((conversation)=>conversation.id===ids.conversation),'The authorized business Seller could not read its customer conversation.');
        assert(!foreignChats.some((conversation)=>conversation.id===ids.conversation),'Another business could read the conversation.');
        assert(await chatRepository.findSellerConversation(ids.conversation,{businessId:ids.business}),
            'The authorized business Seller could not open its conversation.');
        assert(!(await chatRepository.findSellerConversation(ids.conversation,{businessId:ids.otherBusiness})),
            'Another business could open the conversation by guessing its identifier.');
        const orderRepository=new OrderRepository({db:pool});
        const businessOrders=await orderRepository.listSellerOrders({sellerId:ids.seller,businessId:ids.business});
        const foreignOrders=await orderRepository.listSellerOrders({sellerId:ids.seller,businessId:ids.otherBusiness});
        assert(businessOrders.some((entry)=>entry.id===ids.order),'The authorized business Seller could not read its order.');
        assert(!foreignOrders.some((entry)=>entry.id===ids.order),'Another business could read the order.');
        const orderClient=await pool.connect();
        try {
            const ownership=await orderRepository.getSellerOrderOwnership(orderClient,{orderId:ids.order,businessId:ids.business});
            const foreignOwnership=await orderRepository.getSellerOrderOwnership(orderClient,{orderId:ids.order,businessId:ids.otherBusiness});
            assert(ownership.has_access===true&&foreignOwnership.has_access===false,
                'Seller order mutation authorization did not use business identity.');
        } finally { orderClient.release(); }

        const payoutRepository=new StoreHubPayoutRepository({db:pool});
        const payoutService=new StoreHubPayoutService({repository:payoutRepository,uuid:crypto.randomUUID,sensitiveDataKey:'local-stage4-verification-key'});
        const request=await payoutService.requestChange({businessId:ids.business,actorId:ids.seller,reason:'Set up the verified payout destination.',requestId:`stage4-${suffix}`});
        await payoutService.reviewChangeRequest({businessId:ids.business,requestId:request.id,actorId:ids.manager,decision:'APPROVED',traceId:`stage4-${suffix}`});
        const destination=await payoutService.submitDestination({businessId:ids.business,actorId:ids.manager,requestId:request.id,
            body:{method:'BANK_ACCOUNT',accountHolderName:'Stage Four Shop',provider:'Test Bank',accountIdentifier:'123456789012'},traceId:`stage4-${suffix}`});
        assert(destination.account_identifier_last4==='9012','The submitted destination did not return only its last four digits.');
        await payoutService.reviewDestination({destinationId:destination.id,actorId:ids.finance,status:'VERIFIED',traceId:`stage4-${suffix}`});
        const overview=await payoutService.getOverview(ids.business);
        assert(overview.ready&&overview.currentDestination?.id===destination.id,'Verified payout destination was not activated for the business.');
        assert(!Object.hasOwn(overview.currentDestination,'account_identifier_encrypted'),'Payout overview returned encrypted credentials.');
        const stored=await pool.query(`SELECT account_identifier_encrypted,account_identifier_last4,status,is_current
            FROM store_hub_payout_destinations WHERE id=$1`,[destination.id]);
        assert(!stored.rows[0].account_identifier_encrypted.includes('123456789012')&&stored.rows[0].account_identifier_last4==='9012',
            'Payout account identifier was stored in plaintext or masking metadata is wrong.');
        assert(stored.rows[0].status==='VERIFIED'&&stored.rows[0].is_current,'Finance review did not activate the destination version.');
        const isolated=await payoutService.getOverview(ids.otherBusiness);
        assert(!isolated.ready&&isolated.events.length===0,'Payout status leaked across business boundaries.');
        const requests=await payoutService.listChangeRequests(ids.business);
        assert(requests.some((entry)=>entry.id===request.id&&entry.status==='COMPLETED'),'Payout request/version history is incomplete.');
        await verifyStage4PayoutHttpMatrix(ids);
    } finally { await cleanup(); }
}

async function verifyStage4CheckoutSnapshot() {
    const suffix=crypto.randomUUID();
    const ids={buyer:crypto.randomUUID(),legacySeller:crypto.randomUUID(),hubEmployee:crypto.randomUUID(),hubManager:crypto.randomUUID(),legacyBusiness:crypto.randomUUID(),hubBusiness:crypto.randomUUID(),ineligibleBusiness:crypto.randomUUID(),ambiguousBusiness:crypto.randomUUID(),legacyProduct:crypto.randomUUID(),hubProduct:crypto.randomUUID(),unresolvedProduct:crypto.randomUUID(),ineligibleProduct:crypto.randomUUID(),hubCatalog:crypto.randomUUID(),ineligibleCatalog:crypto.randomUUID()};
    const orderIds=[];
    const productIds=[ids.legacyProduct,ids.hubProduct,ids.unresolvedProduct,ids.ineligibleProduct];
    const cleanup=async()=>{
        await pool.query(`DELETE FROM orders WHERE checkout_key LIKE $1`,[`stage4-checkout-${suffix}-%`]).catch(()=>{});
        await pool.query(`DELETE FROM orders WHERE checkout_key LIKE $1`,[`stage4-departure-${suffix}-%`]).catch(()=>{});
        await pool.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[productIds]).catch(()=>{});
        await pool.query('DELETE FROM store_hub_product_catalog WHERE id=ANY($1::uuid[])',[[ids.hubCatalog,ids.ineligibleCatalog]]).catch(()=>{});
        await pool.query('DELETE FROM businesses WHERE id=ANY($1::uuid[])',[[ids.legacyBusiness,ids.hubBusiness,ids.ineligibleBusiness,ids.ambiguousBusiness]]).catch(()=>{});
        await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[ids.buyer,ids.legacySeller,ids.hubEmployee,ids.hubManager]]).catch(()=>{});
    };
    try {
        await pool.query(`INSERT INTO users(id,name,email,password_hash,role,seller_type,seller_can_sell,verification_status)
            VALUES($1,'Stage 4 checkout buyer',$2,'test','buyer',NULL,FALSE,'UNVERIFIED'),
                  ($3,'Stage 4 legacy seller',$4,'test','seller','business',TRUE,'VERIFIED'),
                  ($5,'Stage 4 Store Hub employee',$6,'test','seller','business',FALSE,'UNVERIFIED'),
                  ($7,'Stage 4 Store Hub manager',$8,'test','seller','business',FALSE,'UNVERIFIED')`,
        [ids.buyer,`checkout-buyer-${suffix}@stage4.test.invalid`,ids.legacySeller,`checkout-legacy-${suffix}@stage4.test.invalid`,ids.hubEmployee,`checkout-hub-${suffix}@stage4.test.invalid`,ids.hubManager,`checkout-manager-${suffix}@stage4.test.invalid`]);
        await pool.query(`INSERT INTO businesses(id,seller_account_id,display_name,status,verification_status)
            VALUES($1,$2,'Stage 4 checkout legacy','ACTIVE','VERIFIED'),
                  ($3,NULL,'Stage 4 checkout Store Hub','ACTIVE','VERIFIED'),
                  ($4,NULL,'Stage 4 checkout ineligible','ACTIVE','PENDING')`,
        [ids.legacyBusiness,ids.legacySeller,ids.hubBusiness,ids.ineligibleBusiness]);
        await pool.query(`INSERT INTO business_memberships(business_id,user_id,company_email,authority_model,business_role,status)
            VALUES($1,$2,$3,'STORE_HUB','SELLER','ACTIVE'),($1,$4,$5,'STORE_HUB','MANAGER','ACTIVE')`,
        [ids.hubBusiness,ids.hubEmployee,`checkout-hub-${suffix}@stage4.test.invalid`,ids.hubManager,`checkout-manager-${suffix}@stage4.test.invalid`]);
        await pool.query(`INSERT INTO store_hub_product_catalog(id,business_id,sku,name,category)
            VALUES($1,$2,$3,'Stage 4 Store Hub checkout product','Verification'),($4,$5,$6,'Stage 4 pending business product','Verification')`,
        [ids.hubCatalog,ids.hubBusiness,`HUB-${suffix.slice(0,8)}`,ids.ineligibleCatalog,ids.ineligibleBusiness,`PENDING-${suffix.slice(0,8)}`]);
        await pool.query(`INSERT INTO products(id,seller_id,name,price,stock,product_origin,business_id,catalog_product_id)
            VALUES($1,$2,'Stage 4 legacy checkout product',20,5,'LEGACY_SELLER',NULL,NULL),
                  ($3,$4,'Stage 4 Store Hub checkout product',30,5,'STORE_HUB_BUSINESS',$5,$6),
                  ($7,$2,'Stage 4 unresolved checkout product',40,5,'UNRESOLVED',NULL,NULL),
                  ($8,$4,'Stage 4 pending business product',50,5,'STORE_HUB_BUSINESS',$9,$10)`,
        [ids.legacyProduct,ids.legacySeller,ids.hubProduct,ids.hubEmployee,ids.hubBusiness,ids.hubCatalog,ids.unresolvedProduct,ids.ineligibleProduct,ids.ineligibleBusiness,ids.ineligibleCatalog]);
        const repository=new BuyerRepository({db:pool});
        const service=new BuyerService({buyerRepository:repository,uuid:crypto.randomUUID,
            normalizeOrderPaymentMethod:(value)=>String(value).toUpperCase(),appendOrderTrackingEvent:async()=>{}});
        const checkout=async({products,key,paymentMethod='COD'})=>service.createOrder({userId:ids.buyer,
            checkoutKey:`stage4-checkout-${suffix}-${key}`,items:products.map((productId)=>({productId,quantity:1})),
            shippingAddress:{line1:'Stage 4 verification'},paymentMethod});

        const validOrder=await checkout({products:[ids.legacyProduct,ids.hubProduct],key:'valid'});
        orderIds.push(validOrder.orderId);
        const items=await pool.query(`SELECT oi.product_id,oi.seller_id,oi.business_id,p.product_origin
            FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=$1 ORDER BY p.product_origin`,[validOrder.orderId]);
        assert(items.rowCount===2,'Checkout did not persist both test order items.');
        const hubItem=items.rows.find((item)=>item.product_origin==='STORE_HUB_BUSINESS');
        const legacyItem=items.rows.find((item)=>item.product_origin==='LEGACY_SELLER');
        assert(hubItem?.business_id===ids.hubBusiness&&hubItem.seller_id===ids.hubEmployee,
            'Store Hub checkout did not snapshot product business identity while preserving seller actor attribution.');
        assert(legacyItem?.business_id===ids.legacyBusiness&&legacyItem.seller_id===ids.legacySeller,
            'Legacy checkout did not use the exact-one seller-account mapping.');
        await assertPgError(()=>pool.query('UPDATE order_items SET business_id=$1 WHERE order_id=$2 AND product_id=$3',
            [ids.legacyBusiness,validOrder.orderId,ids.hubProduct]),'23514',
        'The checkout order-item business snapshot was mutable after insertion.');

        const {EscrowService}=require('../backend/src/services/EscrowService.cjs');
        const {EscrowRepository}=require('../backend/src/repositories/EscrowRepository.cjs');
        const escrowRepository=new EscrowRepository({db:pool});
        const escrowService=new EscrowService({escrowRepository,uuid:crypto.randomUUID});
        const heldForRelease=await checkout({products:[ids.hubProduct],key:'departure-release',paymentMethod:'CARD'});
        const heldForRefund=await checkout({products:[ids.hubProduct],key:'departure-refund',paymentMethod:'CARD'});
        const heldForDispute=await checkout({products:[ids.hubProduct],key:'departure-dispute',paymentMethod:'CARD'});
        for(const held of [heldForRelease,heldForRefund,heldForDispute]){
            const order=(await pool.query('SELECT * FROM orders WHERE id=$1',[held.orderId])).rows[0];
            await escrowRepository.withTransaction((client)=>escrowService.recordPaymentHeld(client,order,{performedBy:ids.buyer}));
        }
        const sellerMembership=await pool.query(`SELECT id FROM business_memberships WHERE business_id=$1 AND user_id=$2
            AND authority_model='STORE_HUB' AND business_role='SELLER' AND status='ACTIVE'`,[ids.hubBusiness,ids.hubEmployee]);
        const workforceService=new StoreHubWorkforceService({repository:new StoreHubWorkforceRepository({db:pool}),bcrypt:{},crypto,uuid:crypto.randomUUID,saltRounds:10});
        await workforceService.revoke({managerId:ids.hubManager,businessId:ids.hubBusiness,relationshipId:sellerMembership.rows[0].id,requestId:`departure-${suffix}`});
        const historical=await pool.query(`SELECT ep.financial_state,ep.seller_id,oi.business_id,oi.seller_id AS item_seller_id
            FROM escrow_payments ep JOIN order_items oi ON oi.order_id=ep.order_id WHERE ep.order_id=$1`,[heldForRelease.orderId]);
        assert(historical.rows[0]?.financial_state==='HELD'&&historical.rows[0]?.seller_id===ids.hubEmployee
            &&historical.rows[0]?.item_seller_id===ids.hubEmployee&&historical.rows[0]?.business_id===ids.hubBusiness,
            'Seller departure changed historical Seller/Business identity or escrow state.');
        const {ProductRepository}=require('../backend/src/repositories/ProductRepository.cjs');
        const productRepository=new ProductRepository({db:pool});
        assert(!(await productRepository.findActiveProductById(ids.hubProduct)),
            'A revoked Seller listing remained published in the public product detail surface.');
        const heldWallet=await pool.query('SELECT held_balance FROM seller_wallets WHERE seller_id=$1',[ids.hubEmployee]);
        assert(Number(heldWallet.rows[0]?.held_balance)>0,'Seller departure did not leave the held funds in escrow.');
        let futureSaleBlocked=false;
        try{await checkout({products:[ids.hubProduct],key:'departure-new-sale'});}catch(error){futureSaleBlocked=[400,409].includes(error.status);}
        assert(futureSaleBlocked,'A revoked Store Hub Seller created a new transaction.');
        const releaseOrder=(await pool.query('SELECT * FROM orders WHERE id=$1',[heldForRelease.orderId])).rows[0];
        await escrowRepository.withTransaction((client)=>escrowService.releaseEscrowPayment(client,releaseOrder,ids.hubEmployee,null,'MANUAL',{performedBy:ids.buyer}));
        const released=await pool.query('SELECT financial_state FROM escrow_payments WHERE order_id=$1',[heldForRelease.orderId]);
        assert(released.rows[0]?.financial_state==='RELEASED','Normal settlement failed after Seller departure.');
        const refundOrder=(await pool.query('SELECT * FROM orders WHERE id=$1',[heldForRefund.orderId])).rows[0];
        await escrowRepository.withTransaction((client)=>escrowService.refundEscrowPayment(client,refundOrder,ids.hubEmployee,0,'FULL',{performedBy:ids.buyer,reason:'Stage 4 post-departure refund verification'}));
        const refunded=await pool.query('SELECT financial_state FROM escrow_payments WHERE order_id=$1',[heldForRefund.orderId]);
        assert(refunded.rows[0]?.financial_state==='REFUNDED','Normal refund failed after Seller departure.');
        const {DisputeRepository}=require('../backend/src/repositories/DisputeRepository.cjs');
        const {DisputeService}=require('../backend/src/services/DisputeService.cjs');
        const disputeRepository=new DisputeRepository({db:pool});
        const disputeService=new DisputeService({disputeRepository,escrowService,uuid:crypto.randomUUID,appendOrderTrackingEvent:async()=>{}});
        const createdDispute=await disputeService.createDispute({orderId:heldForDispute.orderId,category:'ITEM_NOT_RECEIVED',
            description:'Stage 4 post-departure dispute verification.',requestedResolution:'FULL_REFUND',userId:ids.buyer});
        await disputeService.resolveDispute({disputeId:createdDispute.disputeId,resolutionType:'BUYER_WINS',
            decisionSummary:'Existing dispute resolution remains available after Seller departure.',adminId:ids.hubManager,adminRole:'ADMIN'});
        const disputedResolution=await pool.query(`SELECT d.status,ep.financial_state,ep.seller_id,oi.business_id,oi.seller_id AS item_seller_id
            FROM disputes d JOIN escrow_payments ep ON ep.order_id=d.order_id
            JOIN order_items oi ON oi.order_id=d.order_id WHERE d.id=$1`,[createdDispute.disputeId]);
        assert(disputedResolution.rows[0]?.status==='RESOLVED'&&disputedResolution.rows[0]?.financial_state==='REFUNDED'
            &&disputedResolution.rows[0]?.seller_id===ids.hubEmployee&&disputedResolution.rows[0]?.item_seller_id===ids.hubEmployee
            &&disputedResolution.rows[0]?.business_id===ids.hubBusiness,
            'Normal dispute resolution could not refund the original Seller-keyed escrow after departure.');
        console.log('PASS: Store Hub Seller departure preserves historical seller/business attribution and held escrow; future sales are blocked while normal settlement, refund, and dispute resolution remain functional.');

        for(const [productId,key,message] of [
            [ids.unresolvedProduct,'unresolved','Checkout accepted a product with unresolved origin.'],
            [ids.ineligibleProduct,'ineligible','Checkout accepted a product whose Store Hub business is not verified.'],
        ]){
            const before=await pool.query('SELECT stock FROM products WHERE id=$1',[productId]);
            let rejected=false;
            try{await checkout({products:[productId],key});}catch(error){rejected=[400,409].includes(error.status);}
            assert(rejected,message);
            const [after,orders]=await Promise.all([
                pool.query('SELECT stock FROM products WHERE id=$1',[productId]),
                pool.query('SELECT id FROM orders WHERE checkout_key=$1',[`stage4-checkout-${suffix}-${key}`]),
            ]);
            assert(after.rows[0].stock===before.rows[0].stock&&orders.rowCount===0,
                'Rejected checkout committed an order or decremented product stock.');
        }

        await pool.query(`INSERT INTO businesses(id,seller_account_id,display_name,status,verification_status)
            VALUES($1,$2,'Stage 4 ambiguous legacy identity','ACTIVE','VERIFIED')`,[ids.ambiguousBusiness,ids.legacySeller]);
        let ambiguousRejected=false;
        try{await checkout({products:[ids.legacyProduct],key:'ambiguous'});}catch(error){ambiguousRejected=error.status===409;}
        const [ambiguousOrder,legacyStock]=await Promise.all([
            pool.query('SELECT id FROM orders WHERE checkout_key=$1',[`stage4-checkout-${suffix}-ambiguous`]),
            pool.query('SELECT stock FROM products WHERE id=$1',[ids.legacyProduct]),
        ]);
        assert(ambiguousRejected&&ambiguousOrder.rowCount===0&&legacyStock.rows[0].stock===4,
            'Ambiguous legacy identity did not fail closed without a second order or stock decrement.');
        console.log('PASS: Stage 4 checkout snapshots Store Hub and eligible legacy identity from locked repository rows; unresolved, ineligible, and ambiguous cases roll back without stock decrement; order-item identity is immutable.');
    } finally { await cleanup(); }
}

async function verifyStage4PayoutHttpMatrix(ids) {
    const taskRepository=new DeliveryTaskRepository();
    const eligibleWorkers=await taskRepository.listEligibleInternalActors(pool,ids.business);
    assert(eligibleWorkers.length===1&&eligibleWorkers[0].user_id===ids.worker,
        'The repository did not return exactly the active, same-business Delivery Worker with assignment capability.');
    assert((await taskRepository.listEligibleInternalActors(pool,ids.otherBusiness)).length===0,
        'An eligible Delivery Worker projection crossed a business boundary.');
    const {AuthService}=require('../backend/src/services/AuthService.cjs');
    const businessRepository=new BusinessRepository({db:pool});
    const authService=new AuthService({businessRepository,
        userRepository:{findById:async(id)=>{const result=await pool.query('SELECT * FROM users WHERE id=$1',[id]);return result.rows[0]??null;}},
        USER_PUBLIC_SELECT:'*'});
    const requireStoreHubRole=createRequireStoreHubRole({
        resolveStoreHubRelationship:(userId,claims)=>authService.getStoreHubContext(userId,claims),
        getUserById:async(id)=>{const result=await pool.query('SELECT id,deleted_at FROM users WHERE id=$1',[id]);return result.rows[0]??null;},
    });
    const productionMiddleware=require('../backend/middleware/auth.cjs');
    const {auth:productionAuth,requireModuleAccess,requirePermissionCheck}=productionMiddleware;
    const legacySellerOnly=require('../backend/src/middleware/storeHubAccess.cjs').createRequireLegacySellerOnly({businessRepository});
    const requireSellerType=createRequireSellerType({
        isAdminRole:(user)=>String(user?.role??'').toLowerCase()==='admin',
        getUserById:async(id)=>{const result=await pool.query('SELECT * FROM users WHERE id=$1',[id]);return result.rows[0]??null;},
        hasPermission:productionMiddleware.hasPermission,
        sellerPermission:productionMiddleware.PERMISSIONS.ACCESS_SELLER,
        businessRepository,
        requireStoreHubRole,
        formatError:(error)=>error?.message,
    });
    const requireBuyerAccount=createRequireBuyerAccount({businessRepository,
        requireBuyerAccountBase:productionMiddleware.requireBuyerAccount,formatError:(error)=>error?.message});
    const app=express();
    app.use(express.json());
    app.use(async(req,_res,next)=>{
        const userId=req.get('x-test-user');
        if(!userId)return next();
        const userResult=await pool.query('SELECT * FROM users WHERE id=$1',[userId]);
        const user=userResult.rows[0];
        if(!user)return next();
        req.user=user;
        const relationships=await businessRepository.findActiveStoreHubRelationshipsForUser(userId);
        if(relationships.length===1){
            const relationship=relationships[0];
            req.authTokenPayload={storeHub:true,storeHubRelationshipId:relationship.relationship_id,
                storeHubBusinessId:relationship.business_id,storeHubRelationshipType:relationship.relationship_type};
        }
        next();
    });
    const pass=(_req,_res,next)=>next();
    const routeAuth=(req,res,next)=>req.path.startsWith('/api/admin/')
        ? productionAuth(req,res,next) : pass(req,res,next);
    registerStoreHubRoutes(app,{db:pool,uuid:crypto.randomUUID,auth:routeAuth,
        requireStoreHubRole,requireStoreHubManagerSetup:pass,requireModuleAccess,requirePermissionCheck,
        requireFeatureReadiness:()=>pass,
        requireStoreHubFeatureReadiness:()=>pass,
        sensitiveDataKey:'local-stage4-http-verification-key',formatError:(error)=>error?.message});
    registerSellerCoreRoutes(app,{db:pool,uuid:crypto.randomUUID,auth:routeAuth,requireSellerType,
        requireStoreHubFeatureReadiness:()=>pass,
        requireStoreHubFeaturesReadiness:()=>pass,
        requireQualifiedSeller:pass,formatError:(error)=>error?.message,mapDbError:(_error,message)=>({status:500,message}),
        maxProductImages:8,normalizeCurrencyCode:(value)=>String(value??'').toUpperCase(),
        normalizeProductTextList:(value,fallback=[])=>Array.isArray(value)?value:fallback});
    registerDeliveryTaskRoutes(app,{db:pool,auth:routeAuth,requireSellerType,requireStoreHubRole,
        requireStoreHubFeatureReadiness:()=>pass,
        deliveryTaskService:{
            listActorTasks:async()=>[],listAssignmentOffers:async()=>[],getAssignmentOffer:async()=>null,
            listSellerTasks:async()=>[],listEligibleDeliveryWorkers:async()=>[
                {userId:ids.worker,displayName:'Stage 5 Delivery Worker'},
            ],
        }});
    const escrowService={
        loadSellerEscrow:async(sellerId)=>({sellerId}),
        loadSellerEscrowTransactions:async(sellerId)=>({sellerId,transactions:[]}),
        loadSellerEscrowSettlements:async(sellerId)=>({sellerId,settlements:[]}),
        loadSellerEscrowReports:async(sellerId)=>({sellerId,reports:[]}),
        loadAdminEscrowOverview:async()=>({}),
        loadAdminEscrowLedger:async()=>({ledger:[]}),
        loadAdminSettlements:async()=>({settlements:[]}),
        loadAdminEscrowMonitoring:async()=>({}),
        loadAdminEscrowAudit:async()=>({audit:[]}),
        loadAdminEscrowReports:async()=>({reports:[]}),
    };
    registerSellerEscrowRoutes(app,{auth:routeAuth,requireSellerType,requireLegacySellerOnly:legacySellerOnly,escrowService,formatError:(error)=>error?.message});
    registerAdminEscrowRoutes(app,{auth:routeAuth,requireModuleAccess,requirePermissionCheck,escrowService,
        formatError:(error)=>error?.message,toInteger:(value,fallback)=>Number(value??fallback)});
    app.get('/api/cart',routeAuth,requireBuyerAccount,(_req,res)=>res.json({items:[]}));
    const server=await new Promise((resolve,reject)=>{
        const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));
        instance.once('error',reject);
    });
    const base=`http://127.0.0.1:${server.address().port}`;
    const call=async(userId,pathName,options={})=>{
        const response=await fetch(`${base}${pathName}`,{...options,headers:{'content-type':'application/json','x-test-user':userId,...options.headers}});
        return {status:response.status,body:await response.json()};
    };
    const jwt=require('jsonwebtoken');
    const tokenFor=(userId)=>jwt.sign({id:userId,tokenVersion:0},process.env.JWT_SECRET??'dev-secret-change-in-prod');
    const callAdmin=async(userId,pathName,body)=>{
        const response=await fetch(`${base}${pathName}`,{method:'PATCH',headers:{'content-type':'application/json',authorization:`Bearer ${tokenFor(userId)}`},body:JSON.stringify(body)});
        return {status:response.status,body:await response.json()};
    };
    const callPortal=async(userId,pathName,method='GET',payload)=>{
        const response=await fetch(`${base}${pathName}`,{method,headers:{'content-type':'application/json','x-test-user':userId},body:payload===undefined?undefined:JSON.stringify(payload)});
        let body=null;
        try{body=await response.json();}catch{}
        return {status:response.status,body};
    };
    try {
        const catalog=await callPortal(ids.manager,'/api/store-hub/catalog');
        assert(catalog.status===200&&catalog.body.products.some((product)=>product.business_id===ids.business),
            'Manager could not read its own catalog.');
        const sellerCatalog=await callPortal(ids.seller,'/api/store-hub/catalog');
        assert(sellerCatalog.status===200&&sellerCatalog.body.products.every((product)=>product.business_id===ids.business),
            'Seller catalog projection crossed business boundaries.');
        assert((await callPortal(ids.seller,'/api/store-hub/catalog','POST')).status===403,
            'Seller was permitted to manage Business catalog entries.');
        assert((await callPortal(ids.worker,'/api/store-hub/catalog')).status===403,
            'Delivery Worker accessed Business catalog data.');
        const managedCatalog=await callPortal(ids.manager,'/api/store-hub/catalog','POST',{
            sku:`HTTP-${crypto.randomUUID().slice(0,8)}`,name:'Manager-created catalog entry',category:'Verification',description:'Created through the Manager route.'});
        assert(managedCatalog.status===201&&managedCatalog.body.product.business_id===ids.business,
            'Manager could not maintain its business catalog through the authorized API.');
        const sellerOverview=await call(ids.seller,'/api/store-hub/payout');
        assert(sellerOverview.status===200&&!Object.hasOwn(sellerOverview.body.currentDestination??{},'account_identifier_encrypted'),
            'A Seller could not read the masked business payout projection.');
        const managerOverview=await call(ids.manager,'/api/store-hub/payout');
        assert(managerOverview.status===200,'The business Manager could not read payout status.');
        assert((await call(ids.worker,'/api/store-hub/payout')).status===403,'A Delivery Worker accessed payout data.');
        assert((await call(ids.stranger,'/api/store-hub/payout')).status===403,'An unrelated account accessed payout data.');
        const otherBusinessOverview=await call(ids.otherSeller,'/api/store-hub/payout');
        assert(otherBusinessOverview.status===200&&!otherBusinessOverview.body.ready&&otherBusinessOverview.body.events.length===0,
            'Another business received payout state from the fixture business.');
        assert((await call(ids.seller,'/api/store-hub/payout-change-requests')).status===403,
            'A Seller accessed the Manager-only payout request list.');
        const requestResponse=await call(ids.seller,'/api/store-hub/payout-change-requests',{
            method:'POST',body:JSON.stringify({reason:'Please update the shop payout destination.'})});
        assert(requestResponse.status===201&&requestResponse.body.status==='OPEN','A Seller could not request a payout change.');
        const list=await call(ids.manager,'/api/store-hub/payout-change-requests');
        assert(list.status===200&&list.body.some((request)=>request.id===requestResponse.body.id),
            'The Manager could not review the Seller payout change request.');
        assert((await call(ids.manager,'/api/store-hub/payout-change-requests',{
            method:'POST',body:JSON.stringify({reason:'Manager must not create seller payout requests.'})})).status===403,
        'A Manager was allowed to submit the Seller-only payout change request.');
        assert((await call(ids.worker,'/api/store-hub/payout-change-requests',{
            method:'POST',body:JSON.stringify({reason:'Worker must not create payout requests.'})})).status===403,
        'A Delivery Worker was allowed to submit a payout change request.');
        const decision=await call(ids.manager,`/api/store-hub/payout-change-requests/${requestResponse.body.id}`,{
            method:'PATCH',body:JSON.stringify({decision:'DECLINED',reason:'Verification fixture closes this request.'})});
        assert(decision.status===200&&decision.body.status==='DECLINED','The Manager could not process the request.');
        const crossBusiness=await call(ids.otherManager,`/api/store-hub/payout-change-requests/${requestResponse.body.id}`,{
            method:'PATCH',body:JSON.stringify({decision:'APPROVED'})});
        assert(crossBusiness.status===404,'A Manager of another business could act on the payout request.');
        assert((await call(ids.otherSeller,'/api/store-hub/payout-change-requests',{
            method:'POST',body:JSON.stringify({reason:'Other business change request fixture.'})})).status===201,
        'The second business Seller could not make a request within its own business context.');

        const destinationClient=new StoreHubPayoutService({repository:new StoreHubPayoutRepository({db:pool}),uuid:crypto.randomUUID,
            sensitiveDataKey:'local-stage4-http-verification-key'});
        const createSubmittedDestination=async(requestSuffix)=>{
            const request=await destinationClient.requestChange({businessId:ids.business,actorId:ids.seller,
                reason:`Request payout destination ${requestSuffix}.`,requestId:`stage4-http-${requestSuffix}`});
            await destinationClient.reviewChangeRequest({businessId:ids.business,requestId:request.id,actorId:ids.manager,
                decision:'APPROVED',traceId:`stage4-http-${requestSuffix}`});
            return destinationClient.submitDestination({businessId:ids.business,actorId:ids.manager,requestId:request.id,
                body:{method:'BANK_ACCOUNT',accountHolderName:'Stage Four Shop',provider:'Test Bank',accountIdentifier:`1234567890${requestSuffix === 'finance' ? '11' : '22'}`},
                traceId:`stage4-http-${requestSuffix}`});
        };
        const acceptedDestination=await createSubmittedDestination('finance');
        const financeReview=await callAdmin(ids.financeAdmin,`/api/admin/store-hub/payout-destinations/${acceptedDestination.id}/review`,
            {status:'VERIFIED'});
        assert(financeReview.status===200&&financeReview.body.status==='VERIFIED',
            'An active Finance assignment with payments.view could not verify a Store Hub payout destination.');
        const deniedDestination=await createSubmittedDestination('denied');
        assert((await callAdmin(ids.wrongTeamAdmin,`/api/admin/store-hub/payout-destinations/${deniedDestination.id}/review`,
            {status:'VERIFIED'})).status===403,
        'An Admin assigned to the wrong team could review a Store Hub payout destination.');
        assert((await callAdmin(ids.unassignedAdmin,`/api/admin/store-hub/payout-destinations/${deniedDestination.id}/review`,
            {status:'VERIFIED'})).status===403,
        'An unassigned Admin could review a Store Hub payout destination.');
        assert((await callAdmin(ids.manager,`/api/admin/store-hub/payout-destinations/${deniedDestination.id}/review`,
            {status:'VERIFIED'})).status===403,
        'A Store Hub Manager without an Admin assignment could review a payout destination.');
        const deniedStatus=await pool.query('SELECT status FROM store_hub_payout_destinations WHERE id=$1',[deniedDestination.id]);
        assert(deniedStatus.rows[0]?.status==='SUBMITTED','A denied Finance review changed the destination state.');

        const sellerProduct=await callPortal(ids.seller,'/api/seller/products');
        const legacyProduct=await callPortal(ids.owner,'/api/seller/products');
        assert(sellerProduct.status===200&&legacyProduct.status===200,
            'Store Hub Seller or authorized legacy Seller could not reach the Seller product route.');
        const sellerForeignCatalogAttempt=await callPortal(ids.seller,'/api/seller/products','POST',{
            catalogProductId:ids.otherCatalogProduct,businessId:ids.otherBusiness,sku:'FABRICATED-SKU',name:'Unauthorized product',
            category:'Verification',price:1,originalPrice:1,stock:1,isActive:true,
        });
        assert(sellerForeignCatalogAttempt.status===409,
            'Seller API did not return a conflict when the requested catalog product was not authorized for its Business.');
        for(const userId of [ids.manager,ids.worker,ids.stranger,ids.buyerPortal]){
            assert((await callPortal(userId,'/api/seller/products')).status===403,
                `Non-Seller actor ${userId} reached the Seller product route.`);
        }
        assert((await callPortal(ids.seller,'/api/seller/activate','POST')).status===410,
            'An authorized Store Hub Seller did not reach the retired Seller activation response.');
        for(const userId of [ids.manager,ids.worker,ids.stranger,ids.buyerPortal]){
            const response=await callPortal(userId,'/api/seller/activate','POST');
            assert(response.status===410,
                `A retired public Seller activation endpoint unexpectedly became active for ${userId}: ${response.status} ${JSON.stringify(response.body)}.`);
        }

        const workerTasks=await callPortal(ids.worker,'/api/delivery/tasks');
        assert(workerTasks.status===200&&Array.isArray(workerTasks.body.tasks),
            'An active Delivery Worker could not reach the Delivery execution read route.');
        const forgedDeclineContact=await callPortal(ids.worker,`/api/delivery/tasks/${crypto.randomUUID()}/decline`,'POST',{
            expectedTaskVersion:1,expectedAssignmentVersion:1,idempotencyKey:`stage5-forged-contact-${crypto.randomUUID()}`,
            reason:'Unable to deliver',contactPhone:'+639999999999',
        });
        assert(forgedDeclineContact.status===422&&forgedDeclineContact.body.code==='VALIDATION_FAILED',
            'The Delivery decline route accepted client-supplied contact details.');
        for(const userId of [ids.seller,ids.manager,ids.stranger,ids.buyerPortal]){
            assert((await callPortal(userId,'/api/delivery/tasks')).status===403,
                'A non-Delivery Worker reached the Delivery execution route.');
        }
        assert((await callPortal(ids.seller,'/api/seller/delivery/tasks')).status===200,
            'The Store Hub Seller could not reach the business delivery-management read route.');
        const eligibleWorkers=await callPortal(ids.seller,'/api/seller/delivery/eligible-workers');
        assert(eligibleWorkers.status===200&&eligibleWorkers.body.workers.length===1,
            'The Store Hub Seller could not reach the eligible Delivery Worker projection.');
        for(const userId of [ids.manager,ids.worker,ids.stranger]){
            assert((await callPortal(userId,'/api/seller/delivery/tasks')).status===403,
                'A Manager, Worker, or unrelated account reached the Seller delivery-management route.');
            assert((await callPortal(userId,'/api/seller/delivery/eligible-workers')).status===403,
                'A Manager, Worker, or unrelated account reached the Seller eligible-worker projection.');
        }

        assert((await callPortal(ids.buyerPortal,'/api/cart')).status===200,
            'A non-Store Hub Buyer could not reach Buyer features.');
        for(const userId of [ids.manager,ids.seller,ids.worker]){
            assert((await callPortal(userId,'/api/cart')).status===403,
                'A Store Hub actor reached Buyer Portal features.');
        }
        assert((await callPortal(ids.owner,'/api/seller/escrow')).status===200,
            'A verified legacy Seller could not use the legacy escrow compatibility route.');
        for(const userId of [ids.manager,ids.seller,ids.worker]){
            assert((await callPortal(userId,'/api/seller/escrow')).status===403,
                'A Store Hub Manager, Seller, or Delivery Worker reached legacy seller escrow.');
        }
        const financeEscrow=await fetch(`${base}/api/admin/escrow`,{headers:{authorization:`Bearer ${tokenFor(ids.financeAdmin)}`}});
        assert(financeEscrow.status===200,'The active Finance assignment could not read the Admin escrow route.');
        for(const userId of [ids.wrongTeamAdmin,ids.unassignedAdmin,ids.manager]){
            const response=await fetch(`${base}/api/admin/escrow`,{headers:{authorization:`Bearer ${tokenFor(userId)}`}});
            assert(response.status===403,'Wrong-team, unassigned, or Store Hub Manager actor reached Admin escrow.');
        }
        console.log('PASS: Stage 4 live HTTP authorization matrix and Stage 5 decline-contact injection rejection: Store Hub/legacy Seller operations, Seller delivery management, Delivery Worker execution, Buyer isolation, legacy-only escrow, and assignment-backed Admin Finance routes.');
    } finally {
        await new Promise((resolve,reject)=>server.close((error)=>error?reject(error):resolve()));
    }
}

async function verifyStoreHubWorkforceLifecycle(client) {
    const db={
        query:(sql,params)=>client.query(sql,params),
        connect:async()=>({
            query:async(sql,params)=>{
                const normalized=String(sql).trim().toUpperCase();
                if(normalized==='BEGIN')return client.query('SAVEPOINT store_hub_workforce');
                if(normalized==='COMMIT')return client.query('RELEASE SAVEPOINT store_hub_workforce');
                if(normalized==='ROLLBACK'){
                    await client.query('ROLLBACK TO SAVEPOINT store_hub_workforce');
                    return client.query('RELEASE SAVEPOINT store_hub_workforce');
                }
                return client.query(sql,params);
            },
            release:()=>{},
        }),
    };
    const managerId=crypto.randomUUID();
    const businessId=crypto.randomUUID();
    const managerEmail=`${managerId}@workforce.test.invalid`;
    await client.query(`INSERT INTO users(id,name,email,password_hash,role,email_verification_status,email_verified_at)
        VALUES($1,'Stage 3 Manager',$2,'test-only-hash','buyer','VERIFIED',NOW())`,[managerId,managerEmail]);
    await client.query(`INSERT INTO businesses(id,seller_account_id,display_name,verification_status,status)
        VALUES($1,NULL,'Stage 3 Pending Shop','PENDING','ACTIVE')`,[businessId]);
    await client.query(`INSERT INTO business_memberships(business_id,user_id,company_email,authority_model,business_role,status,joined_at)
        VALUES($1,$2,$3,'STORE_HUB','MANAGER','ACTIVE',NOW())`,[businessId,managerId,managerEmail]);
    const repository=new StoreHubWorkforceRepository({db});
    const service=new StoreHubWorkforceService({repository,bcrypt:require('bcryptjs'),crypto,uuid:crypto.randomUUID,saltRounds:4});
    const sellerEmail=`seller-${crypto.randomUUID()}@workforce.test.invalid`;
    const sellerInvitation=await service.createInvitation({managerId,businessId,body:{accountType:'SELLER',email:sellerEmail}});
    assert(sellerInvitation.setupCode&&sellerInvitation.invitation.status==='PENDING',
        'Manager provisioning did not create a pending Seller invitation with one-time code.');
    await assertRejectsStatus(()=>service.createInvitation({managerId:crypto.randomUUID(),businessId,
        body:{accountType:'SELLER',email:`blocked-${crypto.randomUUID()}@workforce.test.invalid`}}),403,
    'A non-Manager provisioned a Store Hub account.');
    await assertRejectsStatus(()=>service.redeemNewAccount({body:{setupCode:sellerInvitation.setupCode,
        email:`wrong-${sellerEmail}`,name:'Wrong Recipient',password:'Strong!Password123'}}),400,
    'A setup code was redeemable by a different email.');
    const seller=await service.redeemNewAccount({body:{setupCode:sellerInvitation.setupCode,email:sellerEmail,
        name:'Stage 3 Seller',password:'Strong!Password123'}});
    assert(seller.success&&seller.accountType==='SELLER','The Seller invitation did not redeem successfully.');
    await assertRejectsStatus(()=>service.redeemNewAccount({body:{setupCode:sellerInvitation.setupCode,email:sellerEmail,
        name:'Stage 3 Seller',password:'Strong!Password123'}}),400,'A redeemed setup code was replayable.');
    const sellerIdentity=await client.query(`SELECT u.id,u.role,u.email_verification_status,bm.business_id,bm.business_role,bm.authority_model
        FROM users u JOIN business_memberships bm ON bm.user_id=u.id WHERE LOWER(u.email)=LOWER($1)`,[sellerEmail]);
    assert(sellerIdentity.rowCount===1&&sellerIdentity.rows[0].business_id===businessId
        &&sellerIdentity.rows[0].business_role==='SELLER'&&sellerIdentity.rows[0].authority_model==='STORE_HUB',
    'Seller redemption did not create the intended one-business Store Hub relationship.');

    const workerEmail=`worker-${crypto.randomUUID()}@workforce.test.invalid`;
    const workerInvite=await service.createInvitation({managerId,businessId,body:{accountType:'DELIVERY_WORKER',email:workerEmail,contactPhone:'+639171234567'}});
    const worker=await service.redeemNewAccount({body:{setupCode:workerInvite.setupCode,email:workerEmail,
        name:'Stage 3 Worker',password:'Strong!Password123'}});
    assert(worker.accountType==='DELIVERY_WORKER','Delivery Worker invitation redeemed as the wrong role.');
    const workerIdentity=await client.query(`SELECT u.id,dwm.id AS relationship_id,dwm.business_id,dwm.contact_phone,dwm.status
        FROM users u JOIN delivery_worker_memberships dwm ON dwm.user_id=u.id WHERE LOWER(u.email)=LOWER($1)`,[workerEmail]);
    assert(workerIdentity.rowCount===1&&workerIdentity.rows[0].business_id===businessId
        &&workerIdentity.rows[0].contact_phone==='+639171234567'&&workerIdentity.rows[0].status==='ACTIVE',
    'Delivery Worker redemption did not persist the business binding and Manager-recorded contact phone.');
    const workforceList=await service.listWorkforce({managerId,businessId});
    assert(workforceList.workforce.some((entry)=>entry.account_type==='SELLER'&&entry.email===sellerEmail)
        &&workforceList.workforce.some((entry)=>entry.account_type==='DELIVERY_WORKER'&&entry.email===workerEmail),
    'Manager workforce read did not show the business-bound Seller and Delivery Worker relationships.');

    const {AuthService}=require('../backend/src/services/AuthService.cjs');
    const authService=new AuthService({businessRepository:new BusinessRepository({db:client}),
        userRepository:{findById:async(id)=>{const result=await client.query('SELECT id,deleted_at FROM users WHERE id=$1',[id]);return result.rows[0]??null;}},
        USER_PUBLIC_SELECT:'*'});
    await assertRejectsStatus(()=>authService.register({accountType:'business_seller',portal:'seller',email:`self-${crypto.randomUUID()}@workforce.test.invalid`}),410,
        'The retired public Seller self-registration path still creates workforce accounts.');
    const sellerContext=await authService.getStoreHubContext(sellerIdentity.rows[0].id);
    const workerContext=await authService.getStoreHubContext(workerIdentity.rows[0].id);
    assert(sellerContext.interface==='seller'&&sellerContext.accessMode==='BUSINESS_REVIEW_REQUIRED'
        &&workerContext.interface==='delivery'&&workerContext.accessMode==='BUSINESS_REVIEW_REQUIRED',
    'A pending business did not server-route Seller and Delivery accounts to their distinct blocked contexts.');

    const otherManagerId=crypto.randomUUID();
    const otherBusinessId=crypto.randomUUID();
    const otherManagerEmail=`${otherManagerId}@workforce.test.invalid`;
    await client.query(`INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'Other Manager',$2,'test','buyer')`,[otherManagerId,otherManagerEmail]);
    await client.query(`INSERT INTO businesses(id,seller_account_id,display_name,verification_status,status)
        VALUES($1,NULL,'Stage 3 Other Shop','VERIFIED','ACTIVE')`,[otherBusinessId]);
    await client.query(`INSERT INTO business_memberships(business_id,user_id,company_email,authority_model,business_role,status,joined_at)
        VALUES($1,$2,$3,'STORE_HUB','MANAGER','ACTIVE',NOW())`,[otherBusinessId,otherManagerId,otherManagerEmail]);
    const otherInvitation=await service.createInvitation({managerId:otherManagerId,businessId:otherBusinessId,
        body:{accountType:'SELLER',email:sellerEmail}}).then(()=>null,(error)=>error);
    assert(otherInvitation?.code==='ACCOUNT_ALREADY_BOUND',
        'An identity with a Store Hub business relationship was invited to another business.');

    const revokeResult=await service.revoke({managerId,businessId,relationshipId:workerIdentity.rows[0].relationship_id,requestId:'stage3-revoke-test'});
    assert(revokeResult.revoked&&revokeResult.type==='DELIVERY_WORKER','Manager could not revoke Delivery Worker access.');
    await assertRejectsStatus(()=>authService.getStoreHubContext(workerIdentity.rows[0].id),403,
        'A revoked Delivery Worker relationship remained routable.');
    const audit=await client.query(`SELECT action FROM store_hub_audit_events WHERE business_id=$1`,[businessId]);
    const actions=new Set(audit.rows.map((row)=>row.action));
    for(const expected of ['WORKFORCE_INVITATION_CREATED','WORKFORCE_INVITATION_REDEEMED','WORKFORCE_RELATIONSHIP_REVOKED']) {
        assert(actions.has(expected),`Store Hub workforce audit is missing ${expected}.`);
    }
}

async function verifyStoreHubRegistrationService(client) {
    const userId = crypto.randomUUID();
    const email = `${userId}@registration.test.invalid`;
    await client.query(
        `INSERT INTO users (id,name,email,password_hash,role,email_verification_status,email_verified_at)
         VALUES ($1,'Stage 2 Registration Test',$2,'test-only-hash','buyer','VERIFIED',NOW())`,
        [userId, email]
    );
    const db = {
        query: (sql,params)=>client.query(sql,params),
        connect: async () => ({
            query: async (sql, params) => {
                const normalized = String(sql).trim().toUpperCase();
                if (normalized === 'BEGIN') return client.query('SAVEPOINT store_hub_registration_service');
                if (normalized === 'COMMIT') return client.query('RELEASE SAVEPOINT store_hub_registration_service');
                if (normalized === 'ROLLBACK') {
                    await client.query('ROLLBACK TO SAVEPOINT store_hub_registration_service');
                    return client.query('RELEASE SAVEPOINT store_hub_registration_service');
                }
                return client.query(sql, params);
            },
            release: () => {},
        }),
    };
    const repository = new StoreHubRegistrationRepository({ db });
    const mail={ownerVerificationToken:null,recoveryCode:null,
        sendStoreHubOwnerVerificationLink:async({token})=>{mail.ownerVerificationToken=token;return {provider:'sendgrid'};},
        sendStoreHubOwnerRecoveryCode:async({code})=>{mail.recoveryCode=code;return {provider:'sendgrid'};}};
    const service = new StoreHubRegistrationService({ repository, uuid: crypto.randomUUID,authService:mail,
        sensitiveDataKey:'disposable-stage2-verification-key',uploadSensitiveFile:async()=>({}),
        downloadSensitiveFile:async()=>Buffer.from('%PDF-test'),deleteSensitiveFile:async()=>{} });
    const body = {
        storeBrandName: 'Stage 2 Test Market', legalBusinessName: 'Stage 2 Test Market Inc.',
        businessType: 'CORPORATION', businessAddress: '1 Test Road', barangay: 'Poblacion',
        city: 'Davao City', region: 'Davao del Sur', postalCode: '8000', country: 'Philippines',
        businessContactNumber: '+63820000000', businessEmail: null, websiteSocial: null,
    };
    const first = await service.register({ userId, body, idempotencyKey: 'stage2-registration-0001' });
    const replay = await service.register({ userId, body, idempotencyKey: 'stage2-registration-0001' });
    assert(first.businessId === replay.businessId && replay.replayed,
        'An identical registration retry created a second business or Manager.');
    const binding = await client.query(
        `SELECT b.verification_status, bm.business_role, bm.authority_model,
                r.status AS registration_status
           FROM businesses b
           JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2
           JOIN store_hub_business_registrations r ON r.business_id=b.id
          WHERE b.id=$1`, [first.businessId, userId]
    );
    assert(binding.rowCount === 1 && binding.rows[0].verification_status === 'PENDING'
        && binding.rows[0].registration_status === 'PENDING'
        && binding.rows[0].business_role === 'MANAGER'
        && binding.rows[0].authority_model === 'STORE_HUB',
    'Registration did not atomically bind one Store Hub Manager to a pending business.');

    const rollbackUserId = crypto.randomUUID();
    const rollbackEmail = `${rollbackUserId}@registration.test.invalid`;
    await client.query(
        `INSERT INTO users (id,name,email,password_hash,role,email_verification_status,email_verified_at)
         VALUES ($1,'Stage 2 Rollback Test',$2,'test-only-hash','buyer','VERIFIED',NOW())`,
        [rollbackUserId, rollbackEmail]
    );
    const failingRepository = new StoreHubRegistrationRepository({ db });
    const writeAudit = failingRepository.writeAudit.bind(failingRepository);
    failingRepository.writeAudit = async (...args) => {
        await writeAudit(...args);
        throw new Error('Injected failure after audit write to verify transaction rollback.');
    };
    const failingService = new StoreHubRegistrationService({ repository: failingRepository, uuid: crypto.randomUUID });
    let injectedFailureSeen = false;
    try {
        await failingService.register({
            userId: rollbackUserId,
            body: { ...body, storeBrandName: 'Must Roll Back' },
            idempotencyKey: 'stage2-registration-rollback',
        });
    } catch (error) {
        injectedFailureSeen = /Injected failure/.test(error.message);
    }
    assert(injectedFailureSeen, 'The injected failure did not escape the registration transaction.');
    const rolledBack = await client.query(
        `SELECT (SELECT COUNT(*) FROM businesses WHERE display_name='Must Roll Back') AS businesses,
                (SELECT COUNT(*) FROM store_hub_business_registrations WHERE registrant_id=$1) AS registrations,
                (SELECT COUNT(*) FROM store_hub_audit_events WHERE actor_user_id=$1) AS audits`,
        [rollbackUserId]
    );
    assert(rolledBack.rows[0].businesses === '0' && rolledBack.rows[0].registrations === '0'
        && rolledBack.rows[0].audits === '0',
    'A failed registration left a partial business, Manager registration, or audit event.');

    const legal={legalOwnerName:'Test Legal Owner',legalOwnerEmail:`owner-${userId}@registration.test.invalid`,
        legalOwnerPhone:'+639171234567',governmentIdType:'PASSPORT',governmentIdNumber:'P1234567',
        registrationType:'CORPORATION',registrationNumber:'SEC-12345',taxIdentificationNumber:'TIN-12345',
        taxNotApplicable:false,proofOfAddressType:'UTILITY_BILL'};
    const saved=await service.saveLegalDetails({businessId:first.businessId,userId,body:legal});
    assert(saved.legal_owner_email===legal.legalOwnerEmail && !Object.hasOwn(saved,'government_id_number_encrypted'),
        'Legal details were not safely serialized after encrypted persistence.');
    await service.sendOwnerVerification({businessId:first.businessId,userId});
    assert(mail.ownerVerificationToken,'The Owner verification flow did not send a one-time email link.');
    await service.confirmOwnerEmail(mail.ownerVerificationToken);
    for (const type of ['GOVERNMENT_ID_FRONT','PROOF_OF_ADDRESS','BUSINESS_REGISTRATION']) {
        const bytes=Buffer.from('%PDF-1.7 test evidence');
        await service.uploadDocument({businessId:first.businessId,userId,documentType:type,
            file:{buffer:bytes,size:bytes.length,mimetype:'application/pdf',originalname:`${type}.pdf`}});
    }
    const submitted=await service.submitForReview({businessId:first.businessId,userId});
    assert(submitted.status==='SUBMITTED','The complete business registration did not enter Admin review.');
    const admin=crypto.randomUUID();
    await client.query(`INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,'Stage2 Admin',$2,'test','admin')`,[admin,`${admin}@admin.test.invalid`]);
    await service.reviewRegistration({businessId:first.businessId,adminId:admin,status:'UNDER_REVIEW'});
    await service.reviewRegistration({businessId:first.businessId,adminId:admin,status:'VERIFIED'});
    const verified=await client.query(`SELECT b.verification_status,r.status,r.legal_owner_email_verified_at
        FROM businesses b JOIN store_hub_business_registrations r ON r.business_id=b.id WHERE b.id=$1`,[first.businessId]);
    assert(verified.rows[0].verification_status==='VERIFIED' && verified.rows[0].status==='VERIFIED'
        && verified.rows[0].legal_owner_email_verified_at,'Admin review did not atomically approve the evidence-backed business.');
    await service.issueOwnerRecoveryCode({businessId:first.businessId,adminId:admin});
    assert(mail.recoveryCode,'The recovery credential was not delivered to the verified legal Owner contact.');
    const successor=crypto.randomUUID();
    const successorEmail=`${successor}@successor.test.invalid`;
    await client.query(`INSERT INTO users (id,name,email,password_hash,role,email_verification_status,email_verified_at)
        VALUES ($1,'Stage2 Successor',$2,'test','buyer','VERIFIED',NOW())`,[successor,successorEmail]);
    const opened=await service.openOwnerCodeRecoveryCase({businessId:first.businessId,requestedManagerEmail:successorEmail,code:mail.recoveryCode});
    assert(opened.accepted,'The valid single-use Owner code did not open a governed Admin case.');
    await assertRejectsStatus(()=>service.openOwnerCodeRecoveryCase({businessId:first.businessId,
        requestedManagerEmail:successorEmail,code:mail.recoveryCode}),400,'A consumed Owner recovery code was reusable.');
    await service.decideRecoveryCase({caseId:opened.caseId,adminId:admin,status:'APPROVED',reason:'Disposable verification proof reviewed.'});
    const transferred=await client.query(`SELECT bm.user_id,bm.business_role,bm.status,u.auth_token_version
        FROM business_memberships bm JOIN users u ON u.id=bm.user_id WHERE bm.business_id=$1 ORDER BY bm.created_at`,[first.businessId]);
    assert(transferred.rows.some((row)=>row.user_id===userId&&row.status==='REVOKED')
        && transferred.rows.some((row)=>row.user_id===successor&&row.business_role==='MANAGER'&&row.status==='ACTIVE')
        && transferred.rows.find((row)=>row.user_id===userId)?.auth_token_version===1,
    'Approved recovery did not atomically transfer the sole Manager and invalidate the former Manager sessions.');

    const successor2=crypto.randomUUID();
    await client.query(`INSERT INTO users (id,name,email,password_hash,role,email_verification_status,email_verified_at)
        VALUES ($1,'Stage2 Successor Two',$2,'test','buyer','VERIFIED',NOW())`,[successor2,`${successor2}@successor.test.invalid`]);
    const codeLossCase=await service.openAdminVerifiedRecoveryCase({businessId:first.businessId,requestedManagerUserId:successor2,
        adminId:admin,proofReference:'ADMIN-CASE-STORE-HUB-002'});
    await service.decideRecoveryCase({caseId:codeLossCase.id,adminId:admin,status:'APPROVED',reason:'Legal Owner identity independently reverified.'});
    const finalManager=await client.query(`SELECT user_id FROM business_memberships WHERE business_id=$1
        AND authority_model='STORE_HUB' AND business_role='MANAGER' AND status='ACTIVE'`,[first.businessId]);
    assert(finalManager.rowCount===1&&finalManager.rows[0].user_id===successor2,
        'The code-loss Admin proof path did not preserve one active Manager.');
    const stage2Audit=await client.query(`SELECT action FROM store_hub_audit_events WHERE business_id=$1`,[first.businessId]);
    const actions=new Set(stage2Audit.rows.map((row)=>row.action));
    for(const expected of ['BUSINESS_REGISTRATION_CREATED','BUSINESS_LEGAL_DETAILS_SAVED','LEGAL_OWNER_EMAIL_VERIFICATION_REQUESTED',
        'LEGAL_OWNER_EMAIL_VERIFIED','BUSINESS_VERIFICATION_SUBMITTED','BUSINESS_VERIFICATION_VERIFIED',
        'MANAGER_RECOVERY_CODE_ISSUED','MANAGER_RECOVERY_CASE_OPENED','MANAGER_RECOVERY_TRANSFER_APPROVED']) {
        assert(actions.has(expected),`Stage 2 audit is missing expected event ${expected}.`);
    }

    const rejectionManagerId=crypto.randomUUID();
    const rejectionEmail=`${rejectionManagerId}@rejection.test.invalid`;
    await client.query(`INSERT INTO users(id,name,email,password_hash,role,email_verification_status,email_verified_at)
        VALUES($1,'Stage 3 Rejection Manager',$2,'test-only-hash','buyer','VERIFIED',NOW())`,[rejectionManagerId,rejectionEmail]);
    const rejectedBusiness=await service.register({userId:rejectionManagerId,body:{...body,storeBrandName:'Stage 3 Rejected Shop'},idempotencyKey:'stage3-rejected-registration'});
    await client.query(`UPDATE store_hub_business_registrations SET status='SUBMITTED' WHERE business_id=$1`,[rejectedBusiness.businessId]);
    const workforceService=new StoreHubWorkforceService({
        repository:new StoreHubWorkforceRepository({db}),bcrypt:require('bcryptjs'),crypto,uuid:crypto.randomUUID,saltRounds:4,
    });
    const rejectedInvite=await workforceService.createInvitation({managerId:rejectionManagerId,businessId:rejectedBusiness.businessId,
        body:{accountType:'SELLER',email:`rejected-worker-${crypto.randomUUID()}@workforce.test.invalid`}});
    await service.reviewRegistration({businessId:rejectedBusiness.businessId,adminId:admin,status:'REJECTED',reason:'Disposable rejection-path verification.'});
    const revokedInvite=await client.query(`SELECT status FROM store_hub_setup_invitations WHERE id=$1`,[rejectedInvite.invitation.id]);
    assert(revokedInvite.rows[0]?.status==='REVOKED','Rejecting a business did not revoke its pending workforce invitation.');
}

async function verifyConcurrentRegistrationRetry() {
    const userId=crypto.randomUUID();
    await pool.query(`INSERT INTO users (id,name,email,password_hash,role,email_verification_status,email_verified_at)
        VALUES ($1,'Concurrent Registration',$2,'test-only-hash','buyer','VERIFIED',NOW())`,[userId,`${userId}@race.test.invalid`]);
    const repository=new StoreHubRegistrationRepository({db:pool});
    const service=new StoreHubRegistrationService({repository,uuid:crypto.randomUUID});
    const body={storeBrandName:'Concurrent Stage 2 Shop',legalBusinessName:'Concurrent Stage 2 Shop Inc.',
        businessType:'CORPORATION',businessAddress:'1 Test Road',barangay:'Poblacion',city:'Davao City',
        region:'Davao del Sur',postalCode:'8000',country:'Philippines',businessContactNumber:'+63820000000'};
    const key='stage2-concurrent-registration-0001';
    const results=await Promise.all([
        service.register({userId,body,idempotencyKey:key}),service.register({userId,body,idempotencyKey:key}),
    ]);
    assert(results[0].businessId===results[1].businessId&&results.filter((result)=>result.replayed).length===1,
        'Concurrent identical registration requests did not serialize to one registration and one replay.');
    const count=await pool.query(`SELECT COUNT(*)::int AS n FROM store_hub_business_registrations WHERE registrant_id=$1`,[userId]);
    assert(count.rows[0].n===1,'Concurrent registration retry created duplicate registration rows.');
    // This verifier is allowed to leave fixtures only inside the dedicated disposable database.
}

async function verifyLegacySchemaMigration(client, migrationSql) {
    const schema = `store_hub_migration_${crypto.randomUUID().replaceAll('-', '')}`;
    const quotedSchema = `"${schema}"`;
    await client.query(`CREATE SCHEMA ${quotedSchema}`);
    try {
        await client.query(`SET search_path TO ${quotedSchema}, public`);
        await client.query(`
            CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
            BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
            $$ LANGUAGE plpgsql;
            CREATE TABLE users (
                id UUID PRIMARY KEY,
                email TEXT NOT NULL UNIQUE,
                deleted_at TIMESTAMPTZ
            );
            CREATE TABLE products (
                id UUID PRIMARY KEY,
                seller_id UUID NOT NULL REFERENCES users(id),
                name TEXT NOT NULL,
                price NUMERIC(12,2) NOT NULL,
                archived_at TIMESTAMPTZ,
                purged_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE businesses (
                id UUID PRIMARY KEY,
                seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
                legacy_source_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
                display_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
                migration_status TEXT NOT NULL DEFAULT 'READY',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE business_memberships (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
                user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                company_email TEXT NOT NULL,
                business_role TEXT NOT NULL DEFAULT 'STAFF'
                    CONSTRAINT business_memberships_business_role_check
                    CHECK (business_role IN ('OWNER','MANAGER','STAFF')),
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (business_id, user_id)
            );
        `);
        const accountId = crypto.randomUUID();
        const businessId = crypto.randomUUID();
        await client.query('INSERT INTO users (id,email) VALUES ($1,$2)', [accountId, `${accountId}@legacy.test.invalid`]);
        const preExistingProductId=crypto.randomUUID();
        await client.query(`INSERT INTO products(id,seller_id,name,price) VALUES($1,$2,'Existing product without origin proof',50)`,
            [preExistingProductId,accountId]);
        await client.query(`INSERT INTO businesses
            (id,seller_account_id,legacy_source_user_id,display_name,verification_status)
            VALUES ($1,$2,$2,$3,$4)`, [businessId, accountId, 'Pre-existing legacy business', 'VERIFIED']);
        await client.query(
            `INSERT INTO business_memberships (business_id,user_id,company_email,business_role)
             VALUES ($1,$2,$3,'OWNER')`,
            [businessId, accountId, `${accountId}@legacy.test.invalid`]
        );

        const migrationPath = path.resolve(__dirname, 'migrations/20260927_store_hub_workforce_foundation.sql');
        await client.query(fs.readFileSync(migrationPath, 'utf8'));
        const result = await client.query(
            `SELECT authority_model, business_role FROM business_memberships WHERE user_id=$1`, [accountId]
        );
        assert(result.rowCount === 1 && result.rows[0].authority_model === 'LEGACY'
            && result.rows[0].business_role === 'OWNER',
        'The migration changed or lost an existing legacy membership.');
        const created = await client.query(
            `SELECT to_regclass('store_hub_setup_invitations') AS invitations,
                    to_regclass('delivery_worker_memberships') AS workers,
                    to_regclass('business_manager_recovery_credentials') AS recovery`
        );
        assert(created.rows[0].invitations && created.rows[0].workers && created.rows[0].recovery,
            'The legacy upgrade did not create the required Store Hub relationship tables.');

        const preflightPath = path.resolve(__dirname, '../Delivery/Store_Hub_Legacy_Migration_Preflight.sql');
        const preflightResults = await client.query(fs.readFileSync(preflightPath, 'utf8'));
        const preflight = (Array.isArray(preflightResults) ? preflightResults : [preflightResults])
            .find((result) => result.fields?.some((field) => field.name === 'migration_disposition'));
        assert(preflight?.rows?.some((row) => row.business_id === businessId
            && row.migration_disposition === 'REGISTRANT_CANDIDATE_ONLY_REGISTRATION_PROOF_REQUIRED'),
        'The legacy preflight did not report a candidate for manual proof review.');

        let foreignKeyRejected = false;
        try {
            await client.query(
                `INSERT INTO delivery_worker_memberships (business_id,user_id,email,contact_phone)
                 VALUES ($1,$2,'missing@invalid.test','+639000000099')`,
                [crypto.randomUUID(), crypto.randomUUID()]
            );
        } catch (error) {
            foreignKeyRejected = error.code === '23503';
        }
        assert(foreignKeyRejected, 'The new workforce relationship table did not enforce its foreign keys.');

        const inviteEmail = `${crypto.randomUUID()}@invite.test.invalid`;
        const inviteToken = crypto.randomUUID();
        const firstInvite = await client.query(
            `INSERT INTO store_hub_setup_invitations
                (business_id,account_type,email,token_hash,invited_by,expires_at)
             VALUES ($1,'SELLER',$2,$3,$4,NOW()+INTERVAL '1 day') RETURNING id`,
            [businessId, inviteEmail, inviteToken, accountId]
        );
        await assertPgError(() => client.query(
            `INSERT INTO store_hub_setup_invitations
                (business_id,account_type,email,token_hash,invited_by,expires_at)
             VALUES ($1,'SELLER',$2,$3,$4,NOW()+INTERVAL '1 day')`,
            [businessId, inviteEmail.toUpperCase(), crypto.randomUUID(), accountId]
        ), '23505', 'Duplicate pending workforce invitations were not rejected.');
        await client.query('DELETE FROM store_hub_setup_invitations WHERE id=$1', [firstInvite.rows[0].id]);

        const workerA = crypto.randomUUID();
        const workerB = crypto.randomUUID();
        const workerEmail = `${crypto.randomUUID()}@worker.test.invalid`;
        await client.query('INSERT INTO users (id,email) VALUES ($1,$2),($3,$4)',
            [workerA, `${workerA}@worker.test.invalid`, workerB, `${workerB}@worker.test.invalid`]);
        await client.query(
            `INSERT INTO delivery_worker_memberships (business_id,user_id,email,contact_phone)
             VALUES ($1,$2,$3,'+639000000001')`, [businessId, workerA, workerEmail]
        );
        await assertPgError(() => client.query(
            `INSERT INTO delivery_worker_memberships (business_id,user_id,email,contact_phone)
             VALUES ($1,$2,$3,'+639000000002')`, [businessId, workerB, workerEmail.toUpperCase()]
        ), '23505', 'A business accepted duplicate delivery worker email addresses.');
        await client.query('DELETE FROM delivery_worker_memberships WHERE business_id=$1', [businessId]);

        await client.query(
            `INSERT INTO business_manager_recovery_credentials
                (business_id,code_hash,code_version,expires_at)
             VALUES ($1,$2,1,NOW()+INTERVAL '1 day')`, [businessId, crypto.randomUUID()]
        );
        await assertPgError(() => client.query(
            `INSERT INTO business_manager_recovery_credentials
                (business_id,code_hash,code_version,expires_at)
             VALUES ($1,$2,2,NOW()+INTERVAL '1 day')`, [businessId, crypto.randomUUID()]
        ), '23505', 'A business accepted multiple active recovery credentials.');
        await client.query('DELETE FROM business_manager_recovery_credentials WHERE business_id=$1', [businessId]);

        await client.query('BEGIN');
        await client.query('INSERT INTO store_hub_audit_events (business_id,action) VALUES ($1,$2)',
            [businessId, 'STAGE1_APPEND_ONLY_CHECK']);
        await client.query('SAVEPOINT update_audit');
        await assertPgError(() => client.query(
            `UPDATE store_hub_audit_events SET action='MUTATED' WHERE business_id=$1`, [businessId]
        ), '23514', 'Store Hub audit records allowed mutation.');
        await client.query('ROLLBACK TO SAVEPOINT update_audit');
        await client.query('ROLLBACK');

        const hubUserId = crypto.randomUUID();
        await client.query('INSERT INTO users (id,email) VALUES ($1,$2)',
            [hubUserId, `${hubUserId}@store-hub.test.invalid`]);
        await client.query(
            `INSERT INTO business_memberships
                (business_id,user_id,company_email,authority_model,business_role,status)
             VALUES ($1,$2,$3,'STORE_HUB','MANAGER','ACTIVE')`,
            [businessId, hubUserId, `${hubUserId}@store-hub.test.invalid`]
        );
        const downPath = path.resolve(__dirname, 'migrations/20260927_store_hub_workforce_foundation.down.sql');
        let populatedRollbackRejected = false;
        try {
            await client.query(fs.readFileSync(downPath, 'utf8'));
        } catch (error) {
            populatedRollbackRejected = error.code === '55000';
            await client.query('ROLLBACK');
        }
        assert(populatedRollbackRejected, 'Rollback did not fail closed when Store Hub data existed.');
        const retained = await client.query(
            `SELECT authority_model FROM business_memberships WHERE user_id=$1`, [hubUserId]
        );
        assert(retained.rows[0]?.authority_model === 'STORE_HUB',
            'The refused rollback changed active Store Hub data.');

        await client.query('DELETE FROM business_memberships WHERE user_id=$1', [hubUserId]);
        await client.query(fs.readFileSync(downPath, 'utf8'));
        const rolledBack = await client.query(
            `SELECT business_role FROM business_memberships WHERE user_id=$1`, [accountId]
        );
        const authorityColumn = await client.query(
            `SELECT 1 FROM information_schema.columns
              WHERE table_schema=current_schema() AND table_name='business_memberships'
                AND column_name='authority_model'`
        );
        assert(rolledBack.rows[0]?.business_role === 'OWNER' && authorityColumn.rowCount === 0,
            'The empty foundation rollback did not restore the pre-migration schema and legacy row.');
        await client.query(migrationSql);
        const recovered = await client.query(
            `SELECT authority_model,business_role FROM business_memberships WHERE user_id=$1`, [accountId]
        );
        assert(recovered.rows[0]?.authority_model === 'LEGACY' && recovered.rows[0]?.business_role === 'OWNER',
            'Reapplying after rollback did not recover the preserved legacy data.');
        const stage4Path=path.resolve(__dirname,'migrations/20260928_store_hub_business_data_stage4.sql');
        const stage4Sql=fs.readFileSync(stage4Path,'utf8');
        await client.query(stage4Sql);
        const oldProduct=await client.query(`SELECT product_origin,business_id FROM products WHERE id=$1`,[preExistingProductId]);
        assert(oldProduct.rows[0]?.product_origin==='UNRESOLVED'&&oldProduct.rows[0]?.business_id===null,
            'The migration guessed the origin or business of an existing product without proof.');
    } finally {
        await client.query('SET search_path TO public');
        await client.query(`DROP SCHEMA ${quotedSchema} CASCADE`);
    }
}

async function verifyConcurrentManagerUniqueness() {
    const setup = await pool.connect();
    const first = await pool.connect();
    const second = await pool.connect();
    const ownerId = crypto.randomUUID();
    const firstManagerId = crypto.randomUUID();
    const secondManagerId = crypto.randomUUID();
    const businessId = crypto.randomUUID();
    const suffix = crypto.randomUUID();
    const secondAppName = `store_hub_manager_race_${suffix.replaceAll('-', '').slice(0, 16)}`;
    let firstBegan = false;
    let secondBegan = false;
    try {
        for (const [id, name] of [[ownerId, 'race-owner'], [firstManagerId, 'race-manager-a'], [secondManagerId, 'race-manager-b']]) {
            await setup.query(
                `INSERT INTO users (id,name,email,password_hash,role,seller_type)
                 VALUES ($1,$2,$3,'stage1-verification-only','seller','business')`,
                [id, name, `${name}-${suffix}@store-hub.test.invalid`]
            );
        }
        await setup.query(
            `INSERT INTO businesses (id,seller_account_id,display_name,verification_status,status)
             VALUES ($1,$2,$3,'VERIFIED','ACTIVE')`,
            [businessId, ownerId, `Store Hub concurrency ${suffix}`]
        );

        await first.query('BEGIN');
        firstBegan = true;
        await first.query(
            `INSERT INTO business_memberships (business_id,user_id,company_email,authority_model,business_role,status)
             VALUES ($1,$2,$3,'STORE_HUB','MANAGER','ACTIVE')`,
            [businessId, firstManagerId, `${firstManagerId}@store-hub.test.invalid`]
        );

        await second.query(`SET application_name = '${secondAppName}'`);
        await second.query('BEGIN');
        secondBegan = true;
        const losingInsert = second.query(
            `INSERT INTO business_memberships (business_id,user_id,company_email,authority_model,business_role,status)
             VALUES ($1,$2,$3,'STORE_HUB','MANAGER','ACTIVE')`,
            [businessId, secondManagerId, `${secondManagerId}@store-hub.test.invalid`]
        ).then(() => ({ rejected: false }), (error) => ({ rejected: true, code: error.code }));

        const deadline = Date.now() + 5000;
        let lockObserved = false;
        while (Date.now() < deadline) {
            const wait = await setup.query(
                `SELECT wait_event_type FROM pg_stat_activity
                  WHERE application_name=$1 AND wait_event_type='Lock'`, [secondAppName]
            );
            if (wait.rowCount) { lockObserved = true; break; }
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        assert(lockObserved, 'The second Manager insert did not wait on the uncommitted competing unique key.');
        await first.query('COMMIT');
        firstBegan = false;
        const contender = await losingInsert;
        assert(contender.rejected && contender.code === '23505',
            'Concurrent active Manager creation did not reject exactly one contender.');
        await second.query('ROLLBACK');
        secondBegan = false;
        const count = await setup.query(
            `SELECT COUNT(*)::INTEGER AS active_count FROM business_memberships
              WHERE business_id=$1 AND authority_model='STORE_HUB'
                AND business_role='MANAGER' AND status='ACTIVE'`, [businessId]
        );
        assert(count.rows[0].active_count === 1, 'Concurrent Manager creation left an invalid active count.');
    } finally {
        if (firstBegan) await first.query('ROLLBACK').catch(() => {});
        if (secondBegan) await second.query('ROLLBACK').catch(() => {});
        await setup.query('DELETE FROM businesses WHERE id=$1', [businessId]).catch(() => {});
        await setup.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[ownerId, firstManagerId, secondManagerId]]).catch(() => {});
        first.release();
        second.release();
        setup.release();
    }
}

async function assertRejectsStatus(operation, status, message) {
    try {
        await operation();
    } catch (error) {
        assert(error.status === status, `${message} (received ${error.status ?? 'no status'}).`);
        return;
    }
    throw new Error(message);
}

async function assertPgError(operation, code, message) {
    try {
        await operation();
    } catch (error) {
        assert(error.code === code, `${message} (received PostgreSQL code ${error.code ?? 'none'}).`);
        return;
    }
    throw new Error(message);
}

main().catch((error) => {
    console.error(`Store Hub PostgreSQL verification failed: ${error.message}`);
    process.exitCode = 1;
});
