'use strict';

class PlatformEscrowFeePolicyController {
    constructor({repository,formatError=(error)=>error?.message}) {
        this.repository=repository;
        this.formatError=formatError;
    }

    get=async(_req,res)=>{
        try{return res.json({policy:await this.repository.get(),canUpdate:_req.effectivePermissions?.has('escrow.settings.update')===true});}
        catch(error){return this.sendError(res,error,'read');}
    };

    update=async(req,res)=>{
        const feePercent=Number(req.body?.feePercent);
        if(!Number.isFinite(feePercent)||feePercent<0||feePercent>100||Math.round(feePercent*100)!==feePercent*100){
            return res.status(400).json({message:'Escrow fee must be between 0 and 100 with at most two decimal places.',code:'INVALID_ESCROW_FEE'});
        }
        try{return res.json({policy:await this.repository.update({actorId:req.user.id,feePercent})});}
        catch(error){return this.sendError(res,error,'update');}
    };

    sendError(res,error,operation){
        if(error?.code==='ESCROW_FEE_POLICY_NOT_CONFIGURED')return res.status(503).json({message:'Platform escrow fee policy is not configured.',code:error.code});
        console.error(`[PlatformEscrowFeePolicy:${operation}]`,this.formatError(error));
        return res.status(500).json({message:'Platform escrow fee policy could not be loaded.'});
    }
}

module.exports={PlatformEscrowFeePolicyController};
