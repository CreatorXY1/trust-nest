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
            const result = await this.service.register({
                userId: req.user.id,
                body: req.body ?? {},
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
            console.error('[StoreHubRegistration]', this.formatError(error));
            return res.status(500).json({ message: 'Business registration could not be completed.' });
        }
    };

    saveLegalDetails = async (req,res) => this.run(req,res,()=>this.service.saveLegalDetails({businessId:req.params.businessId,userId:req.user.id,body:req.body??{},requestId:req.id}));
    getManagerRegistration = async (req,res) => this.run(req,res,()=>this.service.getManagerRegistration({businessId:req.params.businessId,userId:req.user.id}));
    sendOwnerVerification = async (req,res) => this.run(req,res,()=>this.service.sendOwnerVerification({businessId:req.params.businessId,userId:req.user.id,requestId:req.id}));
    confirmOwnerEmail = async (req,res) => this.run(req,res,()=>this.service.confirmOwnerEmail(req.body?.token,req.id));
    uploadDocument = async (req,res) => this.run(req,res,()=>this.service.uploadDocument({businessId:req.params.businessId,userId:req.user.id,file:req.file,documentType:req.body?.documentType,requestId:req.id}),201);
    submitForReview = async (req,res) => this.run(req,res,()=>this.service.submitForReview({businessId:req.params.businessId,userId:req.user.id,requestId:req.id}));
    listAdminRegistrations = async (req,res) => this.run(req,res,()=>this.service.listAdminRegistrations(req.query.status??null).then((registrations)=>({registrations})));
    listRecoveryCases = async (req,res) => this.run(req,res,()=>this.service.listRecoveryCases(req.query.status??'OPEN').then((cases)=>({cases})));
    getAdminRegistration = async (req,res) => this.run(req,res,()=>this.service.getAdminRegistration(req.params.businessId));
    getAdminDocument = async (req,res) => this.run(req,res,async()=>{
        const doc=await this.service.getAdminDocument(req.params.businessId,req.params.documentId);
        const file=doc.content;
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('Content-Type',doc.mime_type);
        res.setHeader('Content-Disposition',`attachment; filename="${String(doc.file_name).replace(/[\r\n"\\]/g,'_')}"`);
        return res.send(file?.Body??file?.body??file);
    });
    reviewRegistration = async (req,res) => this.run(req,res,()=>this.service.reviewRegistration({businessId:req.params.businessId,adminId:req.user.id,status:req.body?.status,reason:req.body?.reason??req.body?.rejectionReason,requestId:req.id}));
    issueRecoveryCode = async (req,res) => this.run(req,res,()=>this.service.issueOwnerRecoveryCode({businessId:req.params.businessId,adminId:req.user.id,requestId:req.id}));
    openOwnerRecovery = async (req,res) => this.run(req,res,()=>this.service.openOwnerCodeRecoveryCase({businessId:req.params.businessId,requestedManagerUserId:req.body?.requestedManagerUserId,requestedManagerEmail:req.body?.requestedManagerEmail,code:req.body?.code,requestId:req.id}),202);
    openAdminRecovery = async (req,res) => this.run(req,res,()=>this.service.openAdminVerifiedRecoveryCase({businessId:req.params.businessId,requestedManagerUserId:req.body?.requestedManagerUserId,adminId:req.user.id,proofReference:req.body?.proofReference,requestId:req.id}),201);
    decideRecovery = async (req,res) => this.run(req,res,()=>this.service.decideRecoveryCase({caseId:req.params.caseId,adminId:req.user.id,status:req.body?.status,reason:req.body?.reason,requestId:req.id}));

    run = async (req,res,operation,successStatus=200) => {
        try {
            const result=await operation();
            return res.status(successStatus).json(result);
        } catch(error) {
            if (error instanceof StoreHubRegistrationError) return res.status(error.status).json({message:error.message});
            console.error('[StoreHubRegistration]',this.formatError(error));
            return res.status(500).json({message:'Store Hub verification operation could not be completed.'});
        }
    };
}

module.exports = { StoreHubRegistrationController };
