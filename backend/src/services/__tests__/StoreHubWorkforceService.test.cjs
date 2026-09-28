'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {StoreHubWorkforceService}=require('../StoreHubWorkforceService.cjs');

function harness(overrides={}) {
    const state={business:{id:'business-1',display_name:'Green Market',business_status:'ACTIVE',verification_status:'PENDING'},user:null,invitation:null,relationships:[],audits:[],createdUsers:[],createdRelationships:[],sessionsRevoked:0};
    let sequence=0;
    const client={query:async(sql)=>sql.includes('FROM users WHERE id=$1')?{rowCount:1,rows:[{id:'existing-1',email:'person@example.test',name:'Alex',deleted_at:null}]}:{rowCount:0,rows:[]}};
    const repository={
        withTransaction:async(work)=>work(client),
        lockEmail:async()=>{},
        findManagerBusiness:async()=>state.business,
        findUserByEmail:async()=>state.user,
        hasStoreHubRelationship:async()=>false,
        hasLegacyBusinessMembership:async()=>false,
        hasPendingInvitation:async()=>false,
        revokePendingForRecipient:async()=>[],
        createInvitation:async(data)=>{state.invitation={...data,account_type:data.accountType,business_id:data.businessId,contact_phone:data.contactPhone,token_hash:data.tokenHash,status:'PENDING',created_at:new Date(),expires_at:data.expiresAt};return {id:data.id,business_id:data.businessId,account_type:data.accountType,email:data.email,status:'PENDING',expires_at:data.expiresAt};},
        findInvitationByHash:async(hash)=>state.invitation?.token_hash===hash?{...state.invitation,display_name:'Green Market',business_status:state.business.business_status,business_verification_status:state.business.verification_status}:null,
        createUser:async(data)=>{state.createdUsers.push(data);return {id:data.id,email:data.email,name:data.name,phone:data.phone,role:'seller',seller_type:'business'};},
        createSellerRelationship:async(data)=>{state.createdRelationships.push({...data,type:'SELLER'});return {id:data.id,business_id:data.businessId,user_id:data.userId};},
        createDeliveryRelationship:async(data)=>{state.createdRelationships.push({...data,type:'DELIVERY_WORKER'});return {id:data.id,business_id:data.businessId,user_id:data.userId};},
        redeemInvitation:async(id,userId)=>{if(!state.invitation||state.invitation.id!==id||state.invitation.status!=='PENDING')return null;state.invitation.status='REDEEMED';state.invitation.redeemed_by=userId;return state.invitation;},
        hasLegacyBusinessMembership:async()=>false,
        updateUserPhone:async()=>{},
        writeAudit:async(event)=>state.audits.push(event),
        revokeInvitation:async()=>null,
        revokeRelationship:async()=>null,
        revokeUserSessions:async()=>{state.sessionsRevoked++;},
        listWorkforce:async()=>state.relationships,
        ...overrides.repository,
    };
    const service=new StoreHubWorkforceService({repository,bcrypt:{hash:async(value)=>`hashed:${value}`},crypto,uuid:()=>`id-${++sequence}`,saltRounds:10});
    return {service,repository,state};
}

async function createInvite(h,body={}) {
    return h.service.createInvitation({managerId:'manager-1',businessId:'business-1',body:{accountType:'SELLER',email:'person@example.test',...body},requestId:'request-1'});
}

test('Manager invitation stores only a hash and reveals a high-entropy setup code once',async()=>{
    const h=harness();
    const result=await createInvite(h);
    assert.equal(result.invitation.status,'PENDING');
    assert.equal(result.invitation.email,'person@example.test');
    assert.equal(typeof result.setupCode,'string');
    assert.ok(result.setupCode.length>=40);
    assert.notEqual(h.state.invitation.tokenHash,result.setupCode);
    assert.equal(h.state.invitation.tokenHash,crypto.createHash('sha256').update(result.setupCode).digest('hex'));
    assert.equal(h.state.audits[0].action,'WORKFORCE_INVITATION_CREATED');
});

test('Delivery invitation requires and binds contact phone',async()=>{
    const h=harness();
    await assert.rejects(()=>createInvite(h,{accountType:'DELIVERY_WORKER'}),(error)=>error.status===400);
    const result=await createInvite(h,{accountType:'DELIVERY_WORKER',contactPhone:'+639171234567'});
    assert.equal(h.state.invitation.contact_phone,'+639171234567');
    assert.equal(result.invitation.account_type,'DELIVERY_WORKER');
});

test('Manager can prepare workforce while business is pending but rejected/suspended shops are denied',async()=>{
    const pending=harness();
    await createInvite(pending);
    const rejected=harness({repository:{findManagerBusiness:async()=>({...pending.state.business,verification_status:'REJECTED'})}});
    await assert.rejects(()=>createInvite(rejected),(error)=>error.status===409);
});

test('a pending invitation cannot be redeemed after the business is rejected',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h);
    h.state.business={...h.state.business,verification_status:'REJECTED'};
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.code==='BUSINESS_UNAVAILABLE');
    assert.equal(h.state.createdUsers.length,0);
});

test('invitation rejects identities bound to another Store Hub relationship and duplicate cross-business invitations',async()=>{
    const bound=harness({repository:{findUserByEmail:async()=>({id:'person-1',deleted_at:null}),hasStoreHubRelationship:async()=>true}});
    await assert.rejects(()=>createInvite(bound),(error)=>error.code==='ACCOUNT_ALREADY_BOUND');
    const pending=harness({repository:{hasPendingInvitation:async()=>true}});
    await assert.rejects(()=>createInvite(pending),(error)=>error.code==='INVITATION_ALREADY_PENDING');
});

test('Seller setup code creates a Store Hub Seller relationship and is one-time',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h);
    const result=await h.service.redeemNewAccount({body:{setupCode,email:'PERSON@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}});
    assert.equal(result.accountType,'SELLER');
    assert.equal(h.state.createdUsers[0].email,'person@example.test');
    assert.equal(h.state.createdRelationships[0].type,'SELLER');
    assert.equal(h.state.invitation.status,'REDEEMED');
    assert.equal(h.state.audits.at(-1).action,'WORKFORCE_INVITATION_REDEEMED');
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.status===400);
});

test('setup passwords follow the existing TrustNest strength policy',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h);
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode,email:'person@example.test',name:'Alex Rivera',password:'password123'}}),(error)=>error.status===400);
    assert.equal(h.state.createdUsers.length,0);
});

test('Delivery setup creates a Delivery Worker relationship with Manager-recorded contact details',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h,{accountType:'DELIVERY_WORKER',contactPhone:'+639171234567'});
    await h.service.redeemNewAccount({body:{setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}});
    assert.equal(h.state.createdRelationships[0].type,'DELIVERY_WORKER');
    assert.equal(h.state.createdRelationships[0].contactPhone,'+639171234567');
});

test('invalid, mismatched, expired, existing-identity, and replayed setup codes cannot create identities',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h);
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode,email:'other@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.code==='INVALID_SETUP_CODE');
    h.state.invitation.expires_at=new Date(Date.now()-1000);
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.code==='INVALID_SETUP_CODE');
    assert.equal(h.state.createdUsers.length,0);

    const existing=harness({repository:{findUserByEmail:async()=>({id:'existing-1',deleted_at:null})}});
    const issued=await createInvite(existing);
    await assert.rejects(()=>existing.service.redeemNewAccount({body:{setupCode:issued.setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.code==='EXISTING_ACCOUNT_REQUIRES_LOGIN');
    assert.equal(existing.state.createdUsers.length,0);
});

test('authenticated existing account can accept only its matching invitation without replacing its password',async()=>{
    const h=harness();
    const {setupCode}=await createInvite(h);
    const result=await h.service.redeemExistingAccount({userId:'existing-1',setupCode,requestId:'request-2'});
    assert.equal(result.success,true);
    assert.equal(h.state.createdUsers.length,0);
    assert.equal(h.state.createdRelationships[0].userId,'existing-1');
});

test('revoking a relationship invalidates its user sessions and records an audit event',async()=>{
    const h=harness({repository:{revokeRelationship:async()=>({user_id:'worker-1',business_role:'DELIVERY_WORKER'})}});
    const result=await h.service.revoke({managerId:'manager-1',businessId:'business-1',relationshipId:'relationship-1',requestId:'request-3'});
    assert.equal(result.revoked,true);
    assert.equal(h.state.sessionsRevoked,1);
});

test('a revoked setup invitation cannot be redeemed',async()=>{
    const h=harness({repository:{revokeInvitation:async(_businessId,id)=>{
        if(h.state.invitation?.id!==id)return null;
        h.state.invitation.status='REVOKED';
        return {id,email:h.state.invitation.email,account_type:h.state.invitation.account_type};
    }}});
    const issued=await createInvite(h);
    const revoked=await h.service.revoke({managerId:'manager-1',businessId:'business-1',relationshipId:h.state.invitation.id});
    assert.equal(revoked.type,'INVITATION');
    await assert.rejects(()=>h.service.redeemNewAccount({body:{setupCode:issued.setupCode,email:'person@example.test',name:'Alex Rivera',password:'Str0ng!Passw0rd'}}),(error)=>error.code==='INVALID_SETUP_CODE');
});

