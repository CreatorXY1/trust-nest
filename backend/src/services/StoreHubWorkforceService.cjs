'use strict';

class StoreHubWorkforceError extends Error {
    constructor(message, status = 500, code = null) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_TYPES = new Set(['SELLER','DELIVERY_WORKER']);

function cleanText(value, max) {
    return String(value ?? '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0,max);
}

class StoreHubWorkforceService {
    constructor({ repository, userRepository, bcrypt, crypto, uuid, saltRounds }) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.bcrypt = bcrypt;
        this.crypto = crypto;
        this.uuid = uuid;
        this.saltRounds = saltRounds;
    }

    normalizeEmail(value) { return String(value ?? '').trim().toLowerCase(); }

    validateInvite(body = {}) {
        const accountType = String(body.accountType ?? '').trim().toUpperCase();
        const email = this.normalizeEmail(body.email);
        const contactPhone = cleanText(body.contactPhone,40);
        if (!VALID_TYPES.has(accountType)) throw new StoreHubWorkforceError('Choose Seller or Delivery Worker.',400);
        if (!EMAIL_PATTERN.test(email) || email.length > 254) throw new StoreHubWorkforceError('Enter a valid work email.',400);
        if (accountType === 'DELIVERY_WORKER' && contactPhone.length < 5) {
            throw new StoreHubWorkforceError('A Delivery Worker contact phone of at least 5 characters is required.',400);
        }
        return { accountType,email,contactPhone:accountType==='DELIVERY_WORKER'?contactPhone:null };
    }

    async createInvitation({ managerId,businessId,body,requestId }) {
        if (!businessId) throw new StoreHubWorkforceError('A Store Hub business is required.',403);
        const { accountType,email,contactPhone } = this.validateInvite(body);
        const rawCode=this.crypto.randomBytes(32).toString('base64url');
        const tokenHash=this.crypto.createHash('sha256').update(rawCode).digest('hex');
        const expiresAt=new Date(Date.now()+7*24*60*60*1000).toISOString();
        const invitation=await this.repository.withTransaction(async(client)=>{
            await this.repository.lockEmail(email,client);
            const business=await this.repository.findManagerBusiness(managerId,businessId,client);
            if(!business||business.business_status!=='ACTIVE') throw new StoreHubWorkforceError('This account cannot manage workforce for the requested business.',403);
            const status=String(business.verification_status??'UNVERIFIED').toUpperCase();
            if(['REJECTED','SUSPENDED'].includes(status)) throw new StoreHubWorkforceError('Workforce setup is unavailable while this business is rejected or suspended.',409);
            const user=await this.repository.findUserByEmail(email,client);
            if(user?.deleted_at) throw new StoreHubWorkforceError('This email belongs to an unavailable account.',409);
            if(user&&await this.repository.hasStoreHubRelationship(user.id,client)) {
                throw new StoreHubWorkforceError('This account is already bound to a Store Hub business and cannot be added to another.',409,'ACCOUNT_ALREADY_BOUND');
            }
            if(user&&await this.repository.hasLegacyBusinessMembership(user.id,businessId,client)) {
                throw new StoreHubWorkforceError('This account has a legacy relationship at this business that requires reviewed resolution before Store Hub setup.',409,'LEGACY_RELATIONSHIP_REQUIRES_REVIEW');
            }
            if(await this.repository.hasPendingInvitation(email,businessId,client)) {
                throw new StoreHubWorkforceError('This email already has a pending Store Hub invitation. Revoke it before issuing another role or code.',409,'INVITATION_ALREADY_PENDING');
            }
            const revoked=await this.repository.revokePendingForRecipient(businessId,email,client);
            for(const old of revoked) await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_INVITATION_REVOKED',targetType:'INVITATION',targetId:old.id,requestId,metadata:{reason:'Replaced by a new one-time setup code'}},client);
            const created=await this.repository.createInvitation({id:this.uuid(),businessId,accountType,email,contactPhone,tokenHash,invitedBy:managerId,expiresAt},client);
            await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_INVITATION_CREATED',targetType:'INVITATION',targetId:created.id,requestId,metadata:{accountType,email}},client);
            return created;
        });
        return { invitation, setupCode:rawCode, deliveryInstruction:'Show or deliver this one-time code to the invited employee now. It will not be returned again.' };
    }

    async listWorkforce({ managerId,businessId }) {
        if(!businessId) throw new StoreHubWorkforceError('A Store Hub business is required.',403);
        const rows=await this.repository.withTransaction(async(client)=>{
            const business=await this.repository.findManagerBusiness(managerId,businessId,client);
            if(!business||business.business_status!=='ACTIVE') throw new StoreHubWorkforceError('This account cannot manage workforce for the requested business.',403);
            return this.repository.listWorkforce(businessId,client);
        });
        return { workforce:rows };
    }

    hashCode(rawCode) {
        const code=String(rawCode??'').trim();
        if(code.length<30||code.length>100) throw new StoreHubWorkforceError('The setup code is invalid or expired.',400,'INVALID_SETUP_CODE');
        return this.crypto.createHash('sha256').update(code).digest('hex');
    }

    assertBusinessMayRedeem(invitation) {
        const status=String(invitation.business_verification_status??'UNVERIFIED').toUpperCase();
        if(invitation.business_status!=='ACTIVE'||['REJECTED','SUSPENDED'].includes(status)) {
            throw new StoreHubWorkforceError('This business cannot activate workforce accounts in its current state.',409,'BUSINESS_UNAVAILABLE');
        }
    }

    async redeemNewAccount({ body={},requestId }) {
        const email=this.normalizeEmail(body.email);
        const name=cleanText(body.name,120);
        const password=String(body.password??'');
        if(!EMAIL_PATTERN.test(email)||email.length>254) throw new StoreHubWorkforceError('Enter the email address that received the invitation.',400);
        if(name.length<2) throw new StoreHubWorkforceError('Enter your name.',400);
        if(password.length<9||password.length>128
            ||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[^A-Za-z0-9]/.test(password)) {
            throw new StoreHubWorkforceError('Choose a password longer than 8 characters with uppercase, lowercase, number, and symbol characters.',400);
        }
        const tokenHash=this.hashCode(body.setupCode);
        const passwordHash=await this.bcrypt.hash(password,this.saltRounds);
        const result=await this.repository.withTransaction(async(client)=>{
            await this.repository.lockEmail(email,client);
            const invitation=await this.repository.findInvitationByHash(tokenHash,client);
            if(!invitation||invitation.status!=='PENDING'||new Date(invitation.expires_at)<=new Date()
                ||this.normalizeEmail(invitation.email)!==email) {
                throw new StoreHubWorkforceError('The setup code is invalid, expired, or does not match this email.',400,'INVALID_SETUP_CODE');
            }
            this.assertBusinessMayRedeem(invitation);
            const existing=await this.repository.findUserByEmail(email,client);
            if(existing) throw new StoreHubWorkforceError('This email already has a TrustNest account. Sign in to that account and accept the invitation without changing its password.',409,'EXISTING_ACCOUNT_REQUIRES_LOGIN');
            const user=await this.repository.createUser({id:this.uuid(),email,name,phone:invitation.account_type==='DELIVERY_WORKER'?invitation.contact_phone:null,passwordHash},client);
            await this.activateInvitationRelationship(invitation,user.id,client);
            const redeemed=await this.repository.redeemInvitation(invitation.id,user.id,client);
            if(!redeemed) throw new StoreHubWorkforceError('This invitation is no longer available.',409);
            await this.repository.writeAudit({businessId:invitation.business_id,actorId:user.id,action:'WORKFORCE_INVITATION_REDEEMED',targetType:'INVITATION',targetId:invitation.id,requestId,metadata:{accountType:invitation.account_type,invitedBy:invitation.invited_by}},client);
            return {accountType:invitation.account_type,businessName:invitation.display_name};
        });
        return {success:true,...result,message:'Account setup is complete. Sign in through Store Hub to continue.'};
    }

    async redeemExistingAccount({ userId,setupCode,requestId }) {
        if(!userId) throw new StoreHubWorkforceError('Sign in to the existing TrustNest account first.',401);
        const tokenHash=this.hashCode(setupCode);
        return this.repository.withTransaction(async(client)=>{
            const identity=await client.query('SELECT id,email FROM users WHERE id=$1',[userId]);
            if(!identity.rowCount) throw new StoreHubWorkforceError('This account is unavailable.',403);
            const email=this.normalizeEmail(identity.rows[0].email);
            await this.repository.lockEmail(email,client);
            const lockedIdentity=await client.query('SELECT id,email,name,deleted_at FROM users WHERE id=$1 FOR UPDATE',[userId]);
            const user=lockedIdentity.rows[0];
            if(!user||user.deleted_at||this.normalizeEmail(user.email)!==email) throw new StoreHubWorkforceError('This account is unavailable.',403);
            const invitation=await this.repository.findInvitationByHash(tokenHash,client);
            if(!invitation||invitation.status!=='PENDING'||new Date(invitation.expires_at)<=new Date()
                ||this.normalizeEmail(invitation.email)!==email) {
                throw new StoreHubWorkforceError('The setup code is invalid, expired, or does not match the signed-in account.',400,'INVALID_SETUP_CODE');
            }
            this.assertBusinessMayRedeem(invitation);
            if(await this.repository.hasStoreHubRelationship(userId,client)) throw new StoreHubWorkforceError('This account is already bound to a Store Hub business.',409,'ACCOUNT_ALREADY_BOUND');
            if(await this.repository.hasLegacyBusinessMembership(userId,invitation.business_id,client)) throw new StoreHubWorkforceError('This account has a legacy relationship at this business that requires reviewed resolution before Store Hub setup.',409,'LEGACY_RELATIONSHIP_REQUIRES_REVIEW');
            await this.repository.updateUserPhone(userId,invitation.account_type==='DELIVERY_WORKER'?invitation.contact_phone:null,client);
            const relationship=await this.activateInvitationRelationship(invitation,userId,client);
            const redeemed=await this.repository.redeemInvitation(invitation.id,userId,client);
            if(!redeemed) throw new StoreHubWorkforceError('This invitation is no longer available.',409);
            await this.repository.writeAudit({businessId:invitation.business_id,actorId:userId,action:'WORKFORCE_INVITATION_REDEEMED',targetType:'INVITATION',targetId:invitation.id,requestId,metadata:{accountType:invitation.account_type,invitedBy:invitation.invited_by,existingIdentity:true}},client);
            return {success:true,relationship,accountType:invitation.account_type,businessName:invitation.display_name,message:'The invitation was accepted. Sign in through Store Hub to open your assigned interface.'};
        });
    }

    async activateInvitationRelationship(invitation,userId,client) {
        if(invitation.account_type==='SELLER') return this.repository.createSellerRelationship({id:this.uuid(),businessId:invitation.business_id,userId,email:invitation.email,invitedBy:invitation.invited_by},client);
        return this.repository.createDeliveryRelationship({id:this.uuid(),businessId:invitation.business_id,userId,email:invitation.email,contactPhone:invitation.contact_phone,invitedBy:invitation.invited_by},client);
    }

    async revoke({managerId,businessId,relationshipId,requestId}) {
        if(!businessId) throw new StoreHubWorkforceError('A Store Hub business is required.',403);
        return this.repository.withTransaction(async(client)=>{
            const business=await this.repository.findManagerBusiness(managerId,businessId,client);
            if(!business||business.business_status!=='ACTIVE') throw new StoreHubWorkforceError('This account cannot manage workforce for the requested business.',403);
            const invitation=await this.repository.revokeInvitation(businessId,relationshipId,client);
            if(invitation) {
                await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_INVITATION_REVOKED',targetType:'INVITATION',targetId:invitation.id,requestId,metadata:{email:invitation.email,accountType:invitation.account_type}},client);
                return {revoked:true,type:'INVITATION'};
            }
            const relationship=await this.repository.revokeRelationship(businessId,relationshipId,client);
            if(!relationship) throw new StoreHubWorkforceError('Active workforce account or invitation not found.',404);
            await this.repository.revokeUserSessions(relationship.user_id,client);
            await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_RELATIONSHIP_REVOKED',targetType:relationship.business_role,targetId:relationshipId,requestId,metadata:{userId:relationship.user_id}},client);
            return {revoked:true,type:relationship.business_role};
        });
    }
}

module.exports={StoreHubWorkforceError,StoreHubWorkforceService};
