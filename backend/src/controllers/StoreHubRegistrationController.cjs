'use strict';

const { StoreHubRegistrationError } = require('../services/StoreHubRegistrationService.cjs');

class StoreHubRegistrationController {
    constructor({ service, formatError, securityLogger }) {
        this.service = service;
        this.formatError = formatError;
        this.securityLogger = securityLogger;
    }

    registerBusiness = async (req, res) => {
        try {
            let body=req.body??{};
            if (typeof body.application==='string') {
                try { body=JSON.parse(body.application); }
                catch { return res.status(400).json({message:'The business application payload is invalid.'}); }
            }
            const result = await this.service.register({
                body,
                files:Array.isArray(req.files)?req.files:[],
                idempotencyKey: req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
                requestId: req.id ?? null,
            });
            this.securityLogger?.info('store_hub_business_registered', req, {
                businessId: result.businessId,
                registrationId: result.registrationId,
                replayed: result.replayed,
            });
            return res.status(result.replayed ? 200 : 201).json(result);
        } catch (error) {
            if (error instanceof StoreHubRegistrationError) {
                return res.status(error.status).json({ message: error.message });
            }
            if (error?.code === 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE' && error?.status === 503) {
                return res.status(503).json({
                    code: error.code,
                    retryable: true,
                    message: 'Private verification document storage is temporarily unavailable.',
                });
            }
            if (error?.code === '55P03' || error?.code === '57014') {
                return res.status(503).json({
                    code: 'BUSINESS_REGISTRATION_BUSY',
                    retryable: true,
                    message: 'Business registration is temporarily busy. Please wait a moment and try again.',
                });
            }
            console.error('[StoreHubRegistration]', this.formatError(error));
            return res.status(500).json({ message: 'Business registration could not be completed.' });
        }
    };

    resendOwnerVerification = async (req,res) => this.run(req,res,()=>this.service.resendPublicOwnerVerification({
        businessId:req.params.businessId,email:req.body?.email,requestId:req.id,
    }));

    saveLegalDetails = async (req,res) => this.run(req,res,()=>this.service.saveLegalDetails({businessId:req.params.businessId,userId:req.user.id,body:req.body??{},requestId:req.id}));
    getManagerRegistration = async (req,res) => this.run(req,res,()=>this.service.getManagerRegistration({businessId:req.params.businessId,userId:req.user.id}));
    sendOwnerVerification = async (req,res) => this.run(req,res,()=>this.service.sendOwnerVerification({businessId:req.params.businessId,userId:req.user.id,requestId:req.id}));
    confirmOwnerEmail = async (req,res) => this.run(req,res,()=>this.service.confirmOwnerEmail(req.body?.token,req.id));
    uploadDocument = async (req,res) => this.run(req,res,()=>this.service.uploadDocument({businessId:req.params.businessId,userId:req.user.id,file:req.file,documentType:req.body?.documentType,requestId:req.id}),201);
    submitForReview = async (req,res) => this.run(req,res,()=>this.service.submitForReview({businessId:req.params.businessId,userId:req.user.id,requestId:req.id}));
    listAdminRegistrations = async (req,res) => this.run(req,res,()=>this.service.listAdminRegistrations(req.query.status??null,{adminId:req.user.id,requestId:req.id}).then((registrations)=>({registrations})));
    getAdminRegistration = async (req,res) => this.run(req,res,()=>this.service.getAdminRegistration(req.params.businessId,{adminId:req.user.id,requestId:req.id}));
    getAdminDocument = async (req,res) => this.run(req,res,async()=>{
        const doc=await this.service.getAdminDocument(req.params.businessId,req.params.documentId,{adminId:req.user.id,requestId:req.id});
        const file=doc.content;
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('Content-Type',doc.mime_type);
        res.setHeader('Content-Disposition',`attachment; filename="${String(doc.file_name).replace(/[\r\n"\\]/g,'_')}"`);
        return res.send(file?.Body??file?.body??file);
    });
    reviewDocument = async (req,res) => this.run(req,res,()=>this.service.reviewDocument({businessId:req.params.businessId,documentId:req.params.documentId,adminId:req.user.id,status:req.body?.status,reason:req.body?.reason??req.body?.rejectionNote,requestId:req.id}));
    replaceDocument = async (req,res) => this.run(req,res,()=>this.service.replaceDocument({businessId:req.params.businessId,userId:req.user.id,documentId:req.params.documentId,file:req.file,requestId:req.id}));
    deleteDocumentManager = async (req,res) => this.run(req,res,()=>this.service.deleteDocument({businessId:req.params.businessId,userId:req.user.id,documentId:req.params.documentId,reason:req.body?.reason,requestId:req.id}));
    deleteDocumentAdmin = async (req,res) => this.run(req,res,()=>this.service.deleteDocument({businessId:req.params.businessId,adminId:req.user.id,documentId:req.params.documentId,reason:req.body?.reason,requestId:req.id}));
    purgeDeletedDocumentAdmin = async (req,res) => this.run(req,res,()=>this.service.purgeDeletedDocument({businessId:req.params.businessId,adminId:req.user.id,documentId:req.params.documentId,reason:req.body?.reason,confirmation:req.body?.confirmation,requestId:req.id}));
    reviewRegistration = async (req,res) => this.run(req,res,()=>this.service.reviewRegistration({businessId:req.params.businessId,adminId:req.user.id,status:req.body?.status,reason:req.body?.reason??req.body?.rejectionReason,requestId:req.id}));
    provisionDesignatedManager = async (req,res) => this.run(req,res,()=>this.service.provisionDesignatedManager({businessId:req.params.businessId,adminId:req.user.id,requestId:req.id}),201);
    issueRecoveryCode = async (req,res) => this.run(req,res,()=>this.service.issueOwnerRecoveryCode({businessId:req.params.businessId,adminId:req.user.id,requestId:req.id}));
    listRecoveryCases = async (req,res) => this.run(req,res,()=>this.service.listRecoveryCases({status:req.query.status??'OPEN',adminId:req.user.id,requestId:req.id}).then((cases)=>({cases})));
    getRecoveryCase = async (req,res) => this.run(req,res,()=>this.service.getRecoveryCase({caseId:req.params.storeHubRecoveryCaseId,adminId:req.user.id,requestId:req.id}));
    openOwnerRecovery = async (req,res) => this.run(req,res,()=>this.service.openOwnerCodeRecoveryCase({businessId:req.params.businessId,requestedManagerUserId:req.body?.requestedManagerUserId,requestedManagerEmail:req.body?.requestedManagerEmail,code:req.body?.code,requestId:req.id}),202);
    openAdminRecovery = async (req,res) => this.run(req,res,()=>this.service.openAdminVerifiedRecoveryCase({businessId:req.params.businessId,requestedManagerUserId:req.body?.requestedManagerUserId,adminId:req.user.id,proofReference:req.body?.proofReference,requestId:req.id}),201);
    decideRecovery = async (req,res) => this.run(req,res,()=>this.service.decideRecoveryCase({caseId:req.params.storeHubRecoveryCaseId,adminId:req.user.id,status:req.body?.status,reason:req.body?.reason,requestId:req.id}));

    run = async (req,res,operation,successStatus=200) => {
        try {
            const result=await operation();
            return res.status(successStatus).json(result);
        } catch(error) {
            if (error instanceof StoreHubRegistrationError) return res.status(error.status).json({message:error.message});
            if (error?.code === '55P03' || error?.code === '57014') {
                return res.status(503).json({
                    code: 'BUSINESS_REGISTRATION_BUSY',
                    retryable: true,
                    message: 'Business registration is temporarily busy. Please wait a moment and try again.',
                });
            }
            console.error('[StoreHubRegistration]',this.formatError(error));
            return res.status(500).json({message:'Store Hub verification operation could not be completed.'});
        }
    };
}

module.exports = { StoreHubRegistrationController };
