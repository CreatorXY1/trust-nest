'use strict';

const { StoreHubRegistrationRepository } = require('../repositories/StoreHubRegistrationRepository.cjs');
const { StoreHubRegistrationService } = require('../services/StoreHubRegistrationService.cjs');
const { StoreHubRegistrationController } = require('../controllers/StoreHubRegistrationController.cjs');
const { StoreHubWorkforceRepository } = require('../repositories/StoreHubWorkforceRepository.cjs');
const { StoreHubWorkforceService } = require('../services/StoreHubWorkforceService.cjs');
const { StoreHubWorkforceController } = require('../controllers/StoreHubWorkforceController.cjs');
const { StoreHubPayoutRepository } = require('../repositories/StoreHubPayoutRepository.cjs');
const { StoreHubPayoutService } = require('../services/StoreHubPayoutService.cjs');
const { StoreHubPayoutController } = require('../controllers/StoreHubPayoutController.cjs');
const { StoreHubCatalogRepository } = require('../repositories/StoreHubCatalogRepository.cjs');
const { StoreHubCatalogService } = require('../services/StoreHubCatalogService.cjs');
const { StoreHubCatalogController } = require('../controllers/StoreHubCatalogController.cjs');

function registerStoreHubRoutes(app, deps) {
    const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    for (const param of ['businessId','documentId','caseId','relationshipId','requestId','destinationId','catalogProductId']) {
        app.param(param,(req,res,next,value)=>uuidPattern.test(String(value))
            ? next() : res.status(400).json({message:`Invalid ${param}.`}));
    }
    const repository = new StoreHubRegistrationRepository({ db: deps.db, uuid: deps.uuid });
    const service = new StoreHubRegistrationService({
        repository,
        uuid: deps.uuid,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        deleteSensitiveFile: deps.deleteSensitiveFile,
        sensitiveDataKey: deps.sensitiveDataKey,
        authService: deps.authService,
        securityLogger: deps.securityLogger,
    });
    const controller = new StoreHubRegistrationController({
        service,
        formatError: deps.formatError,
        securityLogger: deps.securityLogger,
    });
    const workforceRepository = new StoreHubWorkforceRepository({db:deps.db});
    const workforceService = new StoreHubWorkforceService({
        repository:workforceRepository,
        bcrypt:deps.bcrypt,
        crypto:deps.crypto,
        uuid:deps.uuid,
        saltRounds:deps.SALT_ROUNDS,
    });
    const workforceController = new StoreHubWorkforceController({service:workforceService,formatError:deps.formatError});
    const payoutRepository = new StoreHubPayoutRepository({db:deps.db});
    const payoutService = new StoreHubPayoutService({repository:payoutRepository,uuid:deps.uuid,sensitiveDataKey:deps.sensitiveDataKey});
    const payoutController = new StoreHubPayoutController({service:payoutService,formatError:deps.formatError});
    const catalogRepository = new StoreHubCatalogRepository({db:deps.db});
    const catalogService = new StoreHubCatalogService({repository:catalogRepository});
    const catalogController = new StoreHubCatalogController({service:catalogService,formatError:deps.formatError});
    const limiter = deps.createRateLimiter
        ? deps.createRateLimiter({
            redis: deps.redis,
            logger: deps.securityLogger,
            namespace: 'store_hub_business_registration',
            windowMs: 60 * 60 * 1000,
            max: 5,
            keyGenerator: (req) => `user:${req.user?.id ?? 'anonymous'}`,
            message: 'Too many business registration attempts. Please try again later.',
        })
        : (_req, _res, next) => next();

    app.post('/api/store-hub/business-registration', deps.auth, limiter, controller.registerBusiness);
    const managerSetup = deps.requireStoreHubManagerSetup ?? ((_req,res)=>res.status(503).json({message:'Store Hub Manager authorization is unavailable.'}));
    const requireAuth=deps.auth??((_req,res)=>res.status(503).json({message:'Authentication is unavailable.'}));
    const workforceSetupLimiter=deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_workforce_setup',windowMs:60*60*1000,max:10,
            keyGenerator:(req)=>`ip:${req.ip??req.socket?.remoteAddress??'unknown'}`,
            message:'Too many account setup attempts. Please try again later.'})
        : (_req,_res,next)=>next();
    const workforceManagerLimiter=deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_workforce_manager',windowMs:60*60*1000,max:20,
            keyGenerator:(req)=>`manager:${req.user?.id??'anonymous'}:business:${req.storeHubContext?.businessId??'unknown'}`,
            message:'Too many workforce changes. Please try again later.'})
        : (_req,_res,next)=>next();
    app.get('/api/store-hub/workforce',requireAuth,managerSetup,workforceController.list);
    app.post('/api/store-hub/workforce/invitations',requireAuth,managerSetup,workforceManagerLimiter,workforceController.invite);
    app.delete('/api/store-hub/workforce/:relationshipId',requireAuth,managerSetup,workforceManagerLimiter,workforceController.revoke);
    app.post('/api/store-hub/setup/redeem',workforceSetupLimiter,workforceController.redeemNew);
    app.post('/api/store-hub/setup/redeem-existing',requireAuth,workforceSetupLimiter,workforceController.redeemExisting);
    const requireStoreHubRole=deps.requireStoreHubRole??(()=>((_req,res)=>res.status(503).json({message:'Store Hub authorization is unavailable.'})));
    app.get('/api/store-hub/catalog',requireAuth,requireStoreHubRole('MANAGER','SELLER'),catalogController.list);
    app.post('/api/store-hub/catalog',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,catalogController.create);
    app.put('/api/store-hub/catalog/:catalogProductId',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,catalogController.update);
    app.patch('/api/store-hub/catalog/:catalogProductId/status',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,catalogController.setStatus);
    app.get('/api/store-hub/payout',requireAuth,requireStoreHubRole('MANAGER','SELLER'),payoutController.getOverview);
    app.post('/api/store-hub/payout-change-requests',requireAuth,requireStoreHubRole('SELLER'),payoutController.requestChange);
    app.get('/api/store-hub/payout-change-requests',requireAuth,requireStoreHubRole('MANAGER'),payoutController.listRequests);
    app.patch('/api/store-hub/payout-change-requests/:requestId',requireAuth,requireStoreHubRole('MANAGER'),payoutController.reviewRequest);
    app.post('/api/store-hub/payout-destinations',requireAuth,requireStoreHubRole('MANAGER'),payoutController.submitDestination);
    const documentUpload = deps.sellerOnboardingDocumentUpload
        ? deps.sellerOnboardingDocumentUpload.single('file')
        : (_req,_res,next)=>next();
    const ownerEmailLimiter = deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_owner_email_verify',windowMs:15*60*1000,max:4,
            keyGenerator:(req)=>`business:${req.params.businessId}:user:${req.user?.id??'anonymous'}`,
            message:'Too many owner verification requests. Please try again later.'})
        : (_req,_res,next)=>next();
    const publicOwnerConfirmLimiter=deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_owner_email_confirm',windowMs:15*60*1000,max:8,
            keyGenerator:(req)=>`ip:${req.ip??req.socket?.remoteAddress??'unknown'}`,
            message:'Too many verification attempts. Please try again later.'})
        : (_req,_res,next)=>next();
    const recoveryCodeLimiter = deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_recovery_code',windowMs:60*60*1000,max:5,
            keyGenerator:(req)=>`ip:${req.ip??req.socket?.remoteAddress??'unknown'}:business:${req.params.businessId}`,
            message:'Too many recovery attempts. Please try again later.'})
        : (_req,_res,next)=>next();
    const adminRecoveryLimiter = deps.createRateLimiter
        ? deps.createRateLimiter({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_recovery_code_issue',windowMs:60*60*1000,max:5,
            keyGenerator:(req)=>`admin:${req.user?.id??'anonymous'}:business:${req.params.businessId}`,
            message:'Too many recovery code issuance attempts. Please try again later.'})
        : (_req,_res,next)=>next();
    app.get('/api/store-hub/businesses/:businessId/registration',deps.auth,managerSetup,controller.getManagerRegistration);
    app.put('/api/store-hub/businesses/:businessId/registration/legal-details',deps.auth,managerSetup,controller.saveLegalDetails);
    app.post('/api/store-hub/businesses/:businessId/registration/owner-verification',deps.auth,managerSetup,ownerEmailLimiter,controller.sendOwnerVerification);
    app.post('/api/store-hub/owner-email/confirm',publicOwnerConfirmLimiter,controller.confirmOwnerEmail);
    app.post('/api/store-hub/businesses/:businessId/registration/documents',deps.auth,managerSetup,documentUpload,controller.uploadDocument);
    app.post('/api/store-hub/businesses/:businessId/registration/submit',deps.auth,managerSetup,controller.submitForReview);

    const requireModuleAccess=deps.requireModuleAccess??((_module)=>((_req,res)=>res.status(503).json({message:'Admin authorization is unavailable.'})));
    const requirePermissionCheck=deps.requirePermissionCheck??((_permission)=>((_req,res)=>res.status(503).json({message:'Admin authorization is unavailable.'})));
    const adminView=[deps.auth,requireModuleAccess('sellers'),requirePermissionCheck('sellers.view','MERCHANT_AND_CATALOG')];
    const adminReview=[deps.auth,requireModuleAccess('sellers'),requirePermissionCheck('sellers.review_verification','MERCHANT_AND_CATALOG')];
    const payoutAdminReview=[deps.auth,requireModuleAccess('payments'),requirePermissionCheck('payments.view','FINANCE_AND_ESCROW')];
    app.get('/api/admin/store-hub/business-registrations',...adminView,controller.listAdminRegistrations);
    app.get('/api/admin/store-hub/business-registrations/:businessId',...adminView,controller.getAdminRegistration);
    app.get('/api/admin/store-hub/business-registrations/:businessId/documents/:documentId',...adminView,controller.getAdminDocument);
    app.patch('/api/admin/store-hub/business-registrations/:businessId/review',...adminReview,controller.reviewRegistration);
    app.patch('/api/admin/store-hub/payout-destinations/:destinationId/review',...payoutAdminReview,payoutController.reviewDestination);
    app.post('/api/admin/store-hub/business-registrations/:businessId/recovery-code',...adminReview,adminRecoveryLimiter,controller.issueRecoveryCode);
    app.get('/api/admin/store-hub/manager-recovery',...adminView,controller.listRecoveryCases);
    app.post('/api/store-hub/businesses/:businessId/manager-recovery',recoveryCodeLimiter,controller.openOwnerRecovery);
    app.post('/api/admin/store-hub/business-registrations/:businessId/manager-recovery',...adminReview,controller.openAdminRecovery);
    app.patch('/api/admin/store-hub/manager-recovery/:caseId',...adminReview,controller.decideRecovery);
    return { repository, service, controller, workforceRepository, workforceService, workforceController, payoutRepository, payoutService, payoutController, catalogRepository, catalogService, catalogController };
}

module.exports = { registerStoreHubRoutes };
