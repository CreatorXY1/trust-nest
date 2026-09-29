'use strict';

class StoreHubCatalogError extends Error {
    constructor(message,status=500,code=null) { super(message); this.status=status; this.code=code; }
}

function validGtin(value) {
    if (value == null || value === '') return true;
    if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
    const body=value.slice(0,-1);
    let sum=0,weight=3;
    for(let index=body.length-1;index>=0;index-=1){sum+=Number(body[index])*weight;weight=weight===3?1:3;}
    return (10-(sum%10))%10===Number(value.at(-1));
}

class StoreHubCatalogService {
    constructor({repository}) { this.repository=repository; }

    validate(input,{creating=false}={}) {
        const product={
            sku:creating?String(input?.sku??'').trim():undefined,
            name:String(input?.name??'').trim(),
            description:String(input?.description??'').trim()||null,
            category:String(input?.category??'').trim(),
            barcode:String(input?.barcode??'').trim()||null,
            gtin:String(input?.gtin??'').trim()||null,
        };
        if(creating&&(!product.sku||product.sku.length>64))throw new StoreHubCatalogError('A Business SKU of 1 to 64 characters is required.',400,'INVALID_SKU');
        if(!product.name||product.name.length>200)throw new StoreHubCatalogError('Catalog product name must be between 1 and 200 characters.',400,'INVALID_NAME');
        if(!product.category||product.category.length>100)throw new StoreHubCatalogError('Catalog category must be between 1 and 100 characters.',400,'INVALID_CATEGORY');
        if(product.description&&product.description.length>4000)throw new StoreHubCatalogError('Catalog description cannot exceed 4,000 characters.',400,'INVALID_DESCRIPTION');
        if(product.barcode&&product.barcode.length>128)throw new StoreHubCatalogError('Barcode cannot exceed 128 characters.',400,'INVALID_BARCODE');
        if(product.gtin&&!validGtin(product.gtin))throw new StoreHubCatalogError('GTIN must be a valid 8, 12, 13, or 14 digit check-digit value.',400,'INVALID_GTIN');
        return product;
    }

    async list({businessId,includeInactive=false}) {
        if(!businessId)throw new StoreHubCatalogError('Business context is required.',403,'BUSINESS_REQUIRED');
        return {products:await this.repository.list(businessId,{includeInactive})};
    }

    async create({businessId,actorId,body}) {
        const product=this.validate(body,{creating:true});
        try{return {product:await this.repository.create({businessId,actorId,product})};}
        catch(error){if(error?.code==='23505')throw new StoreHubCatalogError('This SKU, barcode, or GTIN is already used by a catalog product in this Business.',409,'CATALOG_IDENTIFIER_CONFLICT');throw error;}
    }

    async update({businessId,actorId,productId,body}) {
        const product=this.validate(body);
        const updated=await this.repository.update({businessId,actorId,productId,product});
        if(!updated)throw new StoreHubCatalogError('Catalog product not found in this Business.',404,'CATALOG_PRODUCT_NOT_FOUND');
        return {product:updated};
    }

    async setStatus({businessId,actorId,productId,status}) {
        const normalized=String(status??'').toUpperCase();
        if(!['ACTIVE','INACTIVE'].includes(normalized))throw new StoreHubCatalogError('Catalog status must be ACTIVE or INACTIVE.',400,'INVALID_STATUS');
        const product=await this.repository.setStatus({businessId,actorId,productId,status:normalized});
        if(!product)throw new StoreHubCatalogError('Catalog product not found in this Business.',404,'CATALOG_PRODUCT_NOT_FOUND');
        return {product};
    }
}

module.exports={StoreHubCatalogError,StoreHubCatalogService,validGtin};
