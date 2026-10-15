'use strict';

const {StoreHubCatalogError}=require('../services/StoreHubCatalogService.cjs');

class StoreHubCatalogController {
    constructor({service,formatError=(error)=>error?.message}){this.service=service;this.formatError=formatError;}

    sendError(res,error,operation){
        if(error instanceof StoreHubCatalogError)return res.status(error.status).json({message:error.message,code:error.code});
        if(error?.status)return res.status(error.status).json({message:error.message});
        if(error?.code==='23505')return res.status(409).json({message:'This SKU, barcode, or GTIN is already used by this Business.'});
        console.error(`[StoreHubCatalog:${operation}]`,this.formatError(error));
        return res.status(500).json({message:'Store Hub product catalog operation failed.'});
    }

    list=async(req,res)=>{
        try{return res.json(await this.service.list({businessId:req.storeHubContext.businessId,includeInactive:req.storeHubContext.relationshipType==='MANAGER'}));}
        catch(error){return this.sendError(res,error,'list');}
    };
    create=async(req,res)=>{
        try{
            let body=req.body;
            if(typeof req.body?.product==='string'){
                try{body=JSON.parse(req.body.product);}
                catch{return res.status(400).json({message:'Catalog product details are invalid.',code:'INVALID_PRODUCT_PAYLOAD'});}
            }
            return res.status(201).json(await this.service.create({
                businessId:req.storeHubContext.businessId,actorId:req.user.id,body,files:req.files??[],
            }));
        }
        catch(error){return this.sendError(res,error,'create');}
    };
    update=async(req,res)=>{
        try{return res.json(await this.service.update({businessId:req.storeHubContext.businessId,actorId:req.user.id,productId:req.params.catalogProductId,body:req.body}));}
        catch(error){return this.sendError(res,error,'update');}
    };
    setStatus=async(req,res)=>{
        try{return res.json(await this.service.setStatus({businessId:req.storeHubContext.businessId,actorId:req.user.id,productId:req.params.catalogProductId,status:req.body?.status}));}
        catch(error){return this.sendError(res,error,'status');}
    };
    uploadImages=async(req,res)=>{
        try{return res.json(await this.service.uploadImages({
            businessId:req.storeHubContext.businessId,
            actorId:req.user.id,
            productId:req.params.catalogProductId,
            files:req.files??[],
        }));}
        catch(error){return this.sendError(res,error,'media');}
    };
}

module.exports={StoreHubCatalogController};
