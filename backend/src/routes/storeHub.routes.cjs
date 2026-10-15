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
const { PlatformEscrowFeePolicyRepository } = require('../repositories/PlatformEscrowFeePolicyRepository.cjs');
const { PlatformEscrowFeePolicyController } = require('../controllers/PlatformEscrowFeePolicyController.cjs');
const { StoreHubAccountTransitionRepository } = require('../repositories/StoreHubAccountTransitionRepository.cjs');
const { StoreHubAccountTransitionService } = require('../services/StoreHubAccountTransitionService.cjs');
const { StoreHubAccountTransitionController } = require('../controllers/StoreHubAccountTransitionController.cjs');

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
        allowTestDocumentPurge: deps.allowTestDocumentPurge === true,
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
    const catalogService = new StoreHubCatalogService({
        repository:catalogRepository,
        uploadFile:deps.uploadFile,
        uuid:deps.uuid,
    });
    const catalogController = new StoreHubCatalogController({service:catalogService,formatError:deps.formatError});
    const feePolicyRepository = new PlatformEscrowFeePolicyRepository({db:deps.db});
    const feePolicyController = new PlatformEscrowFeePolicyController({repository:feePolicyRepository,formatError:deps.formatError});
    const transitionRepository=new StoreHubAccountTransitionRepository({db:deps.db});
    const transitionService=new StoreHubAccountTransitionService({repository:transitionRepository,uuid:deps.uuid});
    const transitionController=new StoreHubAccountTransitionController({service:transitionService,formatError:deps.formatError});
    const limiter = deps.createRateLimiter
        ? deps.createRateLimiter({
            redis: deps.redis,
            logger: deps.securityLogger,
            namespace: 'store_hub_business_registration',
            windowMs: 60 * 60 * 1000,
            max: 5,
            keyGenerator: (req) => `ip:${req.ip ?? req.socket?.remoteAddress ?? 'unknown'}`,
            message: 'Too many business registration attempts. Please try again later.',
        })
        : (_req, _res, next) => next();

    const readinessGate = deps.requireFeatureReadiness
        ?? (() => (_req, res) => res.status(503).json({ code: 'FEATURE_NOT_READY', retryable: true, message: 'This feature is temporarily unavailable. Please try again later.' }));
    const ownerApplicationUpload=deps.storeHubOwnerApplicationUpload?.any?.()
        ??((_req,res)=>res.status(503).json({message:'Secure Owner application upload is unavailable.'}));
    app.post('/api/store-hub/business-registration', limiter, readinessGate('REGISTRATION'), ownerApplicationUpload, controller.registerBusiness);
    app.post('/api/store-hub/business-registration/:businessId/owner-verification',
        deps.createRateLimiter?.({redis:deps.redis,logger:deps.securityLogger,namespace:'store_hub_owner_public_verification',windowMs:60*60*1000,max:4,
            keyGenerator:(req)=>`ip:${req.ip??req.socket?.remoteAddress??'unknown'}`,
            message:'Too many verification requests. Please try again later.'})??((_req,_res,next)=>next()),
        readinessGate('REGISTRATION'),controller.resendOwnerVerification);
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
    app.get('/api/store-hub/workforce',requireAuth,managerSetup,readinessGate('WORKFORCE'),workforceController.list);
    app.post('/api/store-hub/workforce/invitations',requireAuth,managerSetup,workforceManagerLimiter,readinessGate('WORKFORCE'),workforceController.invite);
    app.patch('/api/store-hub/workforce/:relationshipId/status',requireAuth,managerSetup,workforceManagerLimiter,readinessGate('WORKFORCE'),workforceController.setStatus);
    app.delete('/api/store-hub/workforce/:relationshipId',requireAuth,managerSetup,workforceManagerLimiter,readinessGate('WORKFORCE'),workforceController.revoke);
    app.post('/api/store-hub/setup/redeem',workforceSetupLimiter,readinessGate('WORKFORCE'),workforceController.redeemNew);
    app.post('/api/store-hub/setup/redeem-existing',requireAuth,workforceSetupLimiter,readinessGate('WORKFORCE'),workforceController.redeemExisting);
    const requireStoreHubRole=deps.requireStoreHubRole??(()=>((_req,res)=>res.status(503).json({message:'Store Hub authorization is unavailable.'})));
    app.get('/api/store-hub/catalog/fee-policy',requireAuth,requireStoreHubRole('MANAGER'),readinessGate('CATALOG'),feePolicyController.get);
    app.get('/api/store-hub/catalog',requireAuth,requireStoreHubRole('MANAGER','SELLER'),readinessGate('CATALOG'),catalogController.list);
    const catalogCreateUpload = deps.productImageUpload?.array?.('images', 15)
        ?? ((_req,res)=>res.status(503).json({message:'Catalog image upload is unavailable.'}));
    app.post('/api/store-hub/catalog',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,
        readinessGate('CATALOG'),catalogCreateUpload,catalogController.create);
    app.put('/api/store-hub/catalog/:catalogProductId',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,readinessGate('CATALOG'),catalogController.update);
    app.patch('/api/store-hub/catalog/:catalogProductId/status',requireAuth,requireStoreHubRole('MANAGER'),workforceManagerLimiter,readinessGate('CATALOG'),catalogController.setStatus);
    const catalogImageUpload = deps.productImageUpload?.array?.('images', 15)
        ?? ((_req,res)=>res.status(503).json({message:'Catalog image upload is unavailable.'}));
    app.post('/api/store-hub/catalog/:catalogProductId/images',requireAuth,requireStoreHubRole('MANAGER'),
        workforceManagerLimiter,readinessGate('CATALOG'),catalogImageUpload,catalogController.uploadImages);
    app.get('/api/store-hub/payout',requireAuth,requireStoreHubRole('MANAGER','SELLER'),readinessGate('PAYOUT'),payoutController.getOverview);
    app.post('/api/store-hub/payout-change-requests',requireAuth,requireStoreHubRole('SELLER'),readinessGate('PAYOUT'),payoutController.requestChange);
    app.get('/api/store-hub/payout-change-requests',requireAuth,requireStoreHubRole('MANAGER'),readinessGate('PAYOUT'),payoutController.listRequests);
    app.patch('/api/store-hub/payout-change-requests/:requestId',requireAuth,requireStoreHubRole('MANAGER'),readinessGate('PAYOUT'),payoutController.reviewRequest);
    app.post('/api/store-hub/payout-destinations',requireAuth,requireStoreHubRole('MANAGER'),readinessGate('PAYOUT'),payoutController.submitDestination);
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
    app.get('/api/store-hub/businesses/:businessId/registration',deps.auth,managerSetup,readinessGate('REGISTRATION'),controller.getManagerRegistration);
    app.put('/api/store-hub/businesses/:businessId/registration/legal-details',deps.auth,managerSetup,readinessGate('REGISTRATION'),controller.saveLegalDetails);
    app.post('/api/store-hub/businesses/:businessId/registration/owner-verification',deps.auth,managerSetup,ownerEmailLimiter,readinessGate('REGISTRATION'),controller.sendOwnerVerification);
    app.post('/api/store-hub/owner-email/confirm',publicOwnerConfirmLimiter,readinessGate('REGISTRATION'),controller.confirmOwnerEmail);
    app.post('/api/store-hub/businesses/:businessId/registration/documents',deps.auth,managerSetup,readinessGate('REGISTRATION'),documentUpload,controller.uploadDocument);
    app.put('/api/store-hub/businesses/:businessId/registration/documents/:documentId',deps.auth,managerSetup,readinessGate('REGISTRATION'),documentUpload,controller.replaceDocument);
    app.delete('/api/store-hub/businesses/:businessId/registration/documents/:documentId',deps.auth,managerSetup,readinessGate('REGISTRATION'),controller.deleteDocumentManager);
    app.post('/api/store-hub/businesses/:businessId/registration/submit',deps.auth,managerSetup,readinessGate('REGISTRATION'),controller.submitForReview);

    const requireModuleAccess=deps.requireModuleAccess??((_module)=>((_req,res)=>res.status(503).json({message:'Admin authorization is unavailable.'})));
    const requirePermissionCheck=deps.requirePermissionCheck??((_permission)=>((_req,res)=>res.status(503).json({message:'Admin authorization is unavailable.'})));
    const adminView=[deps.auth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.business_verification.view','STORE_HUB_AND_ACCOUNT_OPERATIONS')];
    const adminReview=[deps.auth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.business_verification.review','STORE_HUB_AND_ACCOUNT_OPERATIONS')];
    const recoveryView=[deps.auth,requireModuleAccess('store_hub_recovery'),requirePermissionCheck('storehub.manager_recovery.view','TRUST_SAFETY_AND_RESOLUTION')];
    const recoveryDecision=[deps.auth,requireModuleAccess('store_hub_recovery'),requirePermissionCheck('storehub.manager_recovery.decide','TRUST_SAFETY_AND_RESOLUTION')];
    const payoutAdminReview=[deps.auth,requireModuleAccess('payments'),requirePermissionCheck('store_hub.payout_destinations.review','FINANCE_AND_ESCROW')];
    const payoutAdminView=[deps.auth,requireModuleAccess('payments'),requirePermissionCheck('store_hub.payout_destinations.view','FINANCE_AND_ESCROW')];
    app.get('/api/admin/store-hub/payout-destinations',...payoutAdminView,readinessGate('PAYOUT'),payoutController.listAdminSubmittedDestinations);
    // No default Phase C authorization provider exists. Until an accountable authority
    // supplies an explicit scoped authorization, every transition-case route is closed.
    const phaseCAuthorization=deps.requirePhaseCAuthorization
        ??((_req,res)=>res.status(503).json({code:'PHASE_C_NOT_READY',message:'Phase C account-transition review is not authorized or ready.'}));
    const transitionReadiness=readinessGate('ACCOUNT_TRANSITIONS');
    const transitionView=[requireAuth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.account_transitions.view','STORE_HUB_AND_ACCOUNT_OPERATIONS'),phaseCAuthorization,transitionReadiness];
    const transitionIntake=[requireAuth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.account_transitions.intake','STORE_HUB_AND_ACCOUNT_OPERATIONS'),phaseCAuthorization,transitionReadiness];
    const transitionDecision=[requireAuth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.account_transitions.decide','STORE_HUB_AND_ACCOUNT_OPERATIONS'),phaseCAuthorization,transitionReadiness];
    const transitionAppeal=[requireAuth,phaseCAuthorization,transitionReadiness];
    const transitionAppealDecision=[requireAuth,requireModuleAccess('store_hub'),requirePermissionCheck('store_hub.account_transitions.appeal','STORE_HUB_AND_ACCOUNT_OPERATIONS'),phaseCAuthorization,transitionReadiness];
    app.get('/api/admin/store-hub/account-transition-cases',...transitionView,transitionController.list);
    app.get('/api/admin/store-hub/account-transition-cases/reconciliation-closeout',...transitionView,transitionController.closeout);
    app.get('/api/admin/store-hub/account-transition-cases/:caseId',...transitionView,transitionController.get);
    app.post('/api/admin/store-hub/account-transition-cases',...transitionIntake,transitionController.create);
    app.patch('/api/admin/store-hub/account-transition-cases/:caseId/decision',...transitionDecision,transitionController.decidePrimary);
    app.post('/api/admin/store-hub/account-transition-cases/:caseId/recuse',...transitionDecision,transitionController.recuse);
    app.post('/api/store-hub/account-transition-cases/:caseId/appeal',...transitionAppeal,transitionController.requestAppeal);
    app.get('/api/account/transition-cases',...transitionAppeal,transitionController.listSubject);
    app.post('/api/account/transition-cases/:caseId/appeal',...transitionAppeal,transitionController.requestAppeal);
    app.patch('/api/admin/store-hub/account-transition-cases/:caseId/appeal-decision',...transitionAppealDecision,transitionController.decideAppeal);
    app.get('/api/admin/store-hub/business-registrations',...adminView,readinessGate('REGISTRATION'),controller.listAdminRegistrations);
    app.get('/api/admin/store-hub/business-registrations/:businessId',...adminView,readinessGate('REGISTRATION'),controller.getAdminRegistration);
    app.get('/api/admin/store-hub/business-registrations/:businessId/documents/:documentId',...adminView,readinessGate('REGISTRATION'),controller.getAdminDocument);
    app.patch('/api/admin/store-hub/business-registrations/:businessId/documents/:documentId/review',...adminReview,readinessGate('REGISTRATION'),controller.reviewDocument);
    app.delete('/api/admin/store-hub/business-registrations/:businessId/documents/:documentId',...adminReview,readinessGate('REGISTRATION'),controller.deleteDocumentAdmin);
    app.post('/api/admin/store-hub/business-registrations/:businessId/documents/:documentId/purge',...adminReview,readinessGate('REGISTRATION'),controller.purgeDeletedDocumentAdmin);
    app.patch('/api/admin/store-hub/business-registrations/:businessId/review',...adminReview,readinessGate('REGISTRATION'),controller.reviewRegistration);
    app.post('/api/admin/store-hub/business-registrations/:businessId/provision-manager',...adminReview,readinessGate('WORKFORCE'),controller.provisionDesignatedManager);
    app.patch('/api/admin/store-hub/payout-destinations/:destinationId/review',...payoutAdminReview,readinessGate('PAYOUT'),payoutController.reviewDestination);
    app.post('/api/admin/store-hub/business-registrations/:businessId/recovery-code',...adminReview,adminRecoveryLimiter,readinessGate('WORKFORCE'),controller.issueRecoveryCode);
    app.get('/api/admin/store-hub/manager-recovery',...recoveryView,readinessGate('WORKFORCE'),controller.listRecoveryCases);
    app.get('/api/admin/store-hub/manager-recovery/:caseId',...recoveryView,readinessGate('WORKFORCE'),controller.getRecoveryCase);
    app.post('/api/store-hub/businesses/:businessId/manager-recovery',recoveryCodeLimiter,readinessGate('WORKFORCE'),controller.openOwnerRecovery);
    app.post('/api/admin/store-hub/business-registrations/:businessId/manager-recovery',...recoveryDecision,readinessGate('WORKFORCE'),controller.openAdminRecovery);
    app.patch('/api/admin/store-hub/manager-recovery/:caseId',...recoveryDecision,readinessGate('WORKFORCE'),controller.decideRecovery);
    return { repository, service, controller, workforceRepository, workforceService, workforceController, payoutRepository, payoutService, payoutController, catalogRepository, catalogService, catalogController, transitionRepository, transitionService, transitionController };
}

module.exports = { registerStoreHubRoutes };
