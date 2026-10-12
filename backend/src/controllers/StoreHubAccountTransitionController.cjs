'use strict';

const { StoreHubAccountTransitionError } = require('../services/StoreHubAccountTransitionService.cjs');

class StoreHubAccountTransitionController {
    constructor({service,formatError=(error)=>error?.message}) { this.service=service;this.formatError=formatError; }

    async run(req,res,label,operation,successStatus=200) {
        try { return res.status(successStatus).json(await operation()); }
        catch(error) {
            if(error instanceof StoreHubAccountTransitionError) return res.status(error.status).json({code:error.code,message:error.message});
            console.error(`[${label}]`,this.formatError(error));
            return res.status(500).json({message:'Account-transition case operation failed.'});
        }
    }

    list = (req,res) => this.run(req,res,'StoreHubTransitionCaseList',()=>this.service.listCases({
        actorId:req.user.id,authorization:req.phaseCAuthorization,status:req.query.status??null,
    }));

    listSubject = (req,res) => this.run(req,res,'StoreHubTransitionSubjectCaseList',()=>this.service.listSubjectCases({
        actorId:req.user.id,authorization:req.phaseCAuthorization,
    }));

    closeout = (req,res) => this.run(req,res,'StoreHubTransitionCloseout',()=>this.service.getCloseoutReport({
        actorId:req.user.id,authorization:req.phaseCAuthorization,
    }));

    get = (req,res) => this.run(req,res,'StoreHubTransitionCaseGet',()=>this.service.getCase({
        caseId:req.params.caseId,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }));

    create = (req,res) => this.run(req,res,'StoreHubTransitionCaseCreate',()=>this.service.createCase({
        body:req.body,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }),201);

    decidePrimary = (req,res) => this.run(req,res,'StoreHubTransitionPrimaryDecision',()=>this.service.decidePrimary({
        caseId:req.params.caseId,body:req.body,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }));

    requestAppeal = (req,res) => this.run(req,res,'StoreHubTransitionAppealRequest',()=>this.service.requestAppeal({
        caseId:req.params.caseId,body:req.body,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }),201);

    decideAppeal = (req,res) => this.run(req,res,'StoreHubTransitionAppealDecision',()=>this.service.decideAppeal({
        caseId:req.params.caseId,body:req.body,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }));

    recuse = (req,res) => this.run(req,res,'StoreHubTransitionReviewerRecusal',()=>this.service.recuse({
        caseId:req.params.caseId,body:req.body,actorId:req.user.id,authorization:req.phaseCAuthorization,
    }),201);
}

module.exports={StoreHubAccountTransitionController};
