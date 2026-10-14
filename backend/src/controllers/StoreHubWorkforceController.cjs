'use strict';

const { StoreHubWorkforceError } = require('../services/StoreHubWorkforceService.cjs');

class StoreHubWorkforceController {
    constructor({ service, formatError }) { this.service=service; this.formatError=formatError; }

    async run(res,operation,status=200) {
        try { return res.status(status).json(await operation()); }
        catch(error) {
            if(error instanceof StoreHubWorkforceError) return res.status(error.status).json({message:error.message, ...(error.code?{code:error.code}:{})});
            if (error?.code === '55P03' || error?.code === '57014') {
                return res.status(503).json({
                    code: 'WORKFORCE_SETUP_BUSY',
                    retryable: true,
                    message: 'Account setup is temporarily busy. Please wait a moment and try again.',
                });
            }
            if(error?.code==='23505') return res.status(409).json({message:'This email already has a Store Hub relationship or pending invitation.'});
            console.error('[StoreHubWorkforce]',this.formatError?.(error)??error?.message);
            return res.status(500).json({message:'Store Hub workforce operation could not be completed.'});
        }
    }

    list=(req,res)=>this.run(res,()=>this.service.listWorkforce({managerId:req.user.id,businessId:req.storeHubContext?.businessId}));
    invite=(req,res)=>this.run(res,()=>this.service.createInvitation({managerId:req.user.id,businessId:req.storeHubContext?.businessId,body:req.body??{},requestId:req.id}),201);
    revoke=(req,res)=>this.run(res,()=>this.service.revoke({managerId:req.user.id,businessId:req.storeHubContext?.businessId,relationshipId:req.params.relationshipId,requestId:req.id}));
    setStatus=(req,res)=>this.run(res,()=>this.service.setStatus({managerId:req.user.id,businessId:req.storeHubContext?.businessId,relationshipId:req.params.relationshipId,status:req.body?.status,requestId:req.id}));
    redeemNew=(req,res)=>this.run(res,()=>this.service.redeemNewAccount({body:req.body??{},requestId:req.id}),201);
    redeemExisting=(req,res)=>this.run(res,()=>this.service.redeemExistingAccount({userId:req.user?.id,setupCode:req.body?.setupCode,requestId:req.id}));
}

module.exports={StoreHubWorkforceController};
