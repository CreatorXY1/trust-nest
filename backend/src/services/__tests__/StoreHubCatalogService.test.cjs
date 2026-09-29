'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {StoreHubCatalogService,StoreHubCatalogError,validGtin}=require('../StoreHubCatalogService.cjs');

function harness(){
    const calls=[];
    return {calls,service:new StoreHubCatalogService({repository:{
        list:async(businessId,options)=>({businessId,options}),
        create:async(input)=>{calls.push(input);return {id:'catalog-id',...input.product};},
    }})};
}

test('catalog requires business SKU and keeps barcode and GTIN optional',async()=>{
    const {service,calls}=harness();
    await assert.rejects(()=>service.create({businessId:'business-a',actorId:'manager-a',body:{name:'Table',category:'Furniture'}}),
        (error)=>error instanceof StoreHubCatalogError&&error.status===400&&error.code==='INVALID_SKU');
    const result=await service.create({businessId:'business-a',actorId:'manager-a',body:{sku:'CHAIR-001',name:'Chair',category:'Furniture'}});
    assert.equal(result.product.sku,'CHAIR-001');
    assert.equal(result.product.barcode,null);
    assert.equal(result.product.gtin,null);
    assert.equal(calls[0].businessId,'business-a');
});

test('optional GTIN accepts valid check digits and rejects invalid values',async()=>{
    assert.equal(validGtin('96385074'),true);
    assert.equal(validGtin('96385075'),false);
    const {service}=harness();
    await assert.rejects(()=>service.create({businessId:'business-a',actorId:'manager-a',body:{sku:'A-1',name:'Item',category:'Other',gtin:'96385075'}}),
        (error)=>error instanceof StoreHubCatalogError&&error.status===400&&error.code==='INVALID_GTIN');
});

test('catalog listing scopes by server-provided Business context and include-inactive choice',async()=>{
    const {service}=harness();
    const result=await service.list({businessId:'business-a',includeInactive:true});
    assert.deepEqual(result.products,{businessId:'business-a',options:{includeInactive:true}});
    await assert.rejects(()=>service.list({businessId:null}),
        (error)=>error instanceof StoreHubCatalogError&&error.status===403);
});
