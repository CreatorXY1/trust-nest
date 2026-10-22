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
    constructor({ repository, userRepository, bcrypt, crypto, uuid, saltRounds, createNotification }) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.bcrypt = bcrypt;
        this.crypto = crypto;
        this.uuid = uuid;
        this.saltRounds = saltRounds;
        this.createNotification = createNotification;
    }

    normalizeEmail(value) { return String(value ?? '').trim().toLowerCase(); }

    validateInvite(body = {}) {
        const accountType = String(body.accountType ?? '').trim().toUpperCase();
        const employeeName = cleanText(body.employeeName,120);
        const email = this.normalizeEmail(body.email);
        const contactPhone = cleanText(body.contactPhone,40);
        if (!VALID_TYPES.has(accountType)) throw new StoreHubWorkforceError('Choose Seller or Delivery Worker.',400);
        if (employeeName.length < 2) throw new StoreHubWorkforceError('Enter the employee name that should be recorded on the account.',400);
        if (!EMAIL_PATTERN.test(email) || email.length > 254) throw new StoreHubWorkforceError('Enter a valid work email.',400);
        if (accountType === 'DELIVERY_WORKER' && contactPhone.length < 5) {
            throw new StoreHubWorkforceError('A Delivery Worker contact phone of at least 5 characters is required.',400);
        }
        return { accountType,employeeName,email,contactPhone:accountType==='DELIVERY_WORKER'?contactPhone:null };
    }

    async createInvitation({ managerId,businessId,body,requestId }) {
        if (!businessId) throw new StoreHubWorkforceError('A Store Hub business is required.',403);
        const { accountType,employeeName,email,contactPhone } = this.validateInvite(body);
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
            if(user) throw new StoreHubWorkforceError('Store Hub employee setup creates a new account. Existing TrustNest accounts cannot be invited into Seller or Delivery roles.',409,'EXISTING_ACCOUNT_NOT_ELIGIBLE');
            if(await this.repository.hasPendingInvitation(email,businessId,client)) {
                throw new StoreHubWorkforceError('This email already has a pending Store Hub invitation. Revoke it before issuing another role or code.',409,'INVITATION_ALREADY_PENDING');
            }
            const revoked=await this.repository.revokePendingForRecipient(businessId,email,client);
            for(const old of revoked) await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_INVITATION_REVOKED',targetType:'INVITATION',targetId:old.id,requestId,metadata:{reason:'Replaced by a new one-time setup code'}},client);
            const employeeId=await this.repository.allocateEmployeeId(client);
            const created=await this.repository.createInvitation({id:this.uuid(),businessId,accountType,employeeId,employeeName,email,contactPhone,tokenHash,invitedBy:managerId,expiresAt},client);
            await this.repository.writeAudit({businessId,actorId:managerId,action:'WORKFORCE_INVITATION_CREATED',targetType:'INVITATION',targetId:created.id,requestId,metadata:{accountType,email}},client);
            return created;
        });
        return { invitation, employeeId:invitation.employee_id, setupCode:rawCode, deliveryInstruction:'Give the Employee ID and one-time setup code directly to the named employee. The Manager-assigned name and role are recorded on the account. The Employee ID is the Store Hub sign-in identifier; email is used for contact and recovery.' };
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
        if(invitation.account_type==='MANAGER'&&status!=='VERIFIED') {
            throw new StoreHubWorkforceError('A Manager account can be activated only after business verification.',409,'BUSINESS_NOT_VERIFIED');
        }
    }

    async redeemNewAccount({ body={},requestId }) {
        const email=this.normalizeEmail(body.email);
        const requestedName=cleanText(body.name,120);
        const password=String(body.password??'');
        if(!EMAIL_PATTERN.test(email)||email.length>254) throw new StoreHubWorkforceError('Enter the email address that received the invitation.',400);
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
            const assignedName=cleanText(invitation.employee_name,120);
            if(assignedName&&requestedName&&requestedName.replace(/\s+/g,' ').toLowerCase()!==assignedName.replace(/\s+/g,' ').toLowerCase()) {
                throw new StoreHubWorkforceError('The name must match the employee name recorded by the Manager. Contact the Manager if it is incorrect.',409,'INVITATION_NAME_MISMATCH');
            }
            const name=assignedName || requestedName;
            if(String(name??'').length<2) throw new StoreHubWorkforceError('The setup invitation is missing the employee name. Contact the business Manager or TrustNest Admin.',409,'INVITATION_NAME_MISSING');
            const existing=await this.repository.findUserByEmail(email,client);
            if(existing) throw new StoreHubWorkforceError('This email already has a TrustNest account. A Manager must create a new Store Hub employee account for this workforce role.',409,'EXISTING_ACCOUNT_NOT_ELIGIBLE');
            const user=await this.repository.createUser({id:this.uuid(),email,name,phone:['DELIVERY_WORKER','MANAGER'].includes(invitation.account_type)?invitation.contact_phone:null,passwordHash,employeeId:invitation.employee_id},client);
            await this.activateInvitationRelationship(invitation,user.id,client);
            const redeemed=await this.repository.redeemInvitation(invitation.id,user.id,client);
            if(!redeemed) throw new StoreHubWorkforceError('This invitation is no longer available.',409);
            await this.repository.writeAudit({businessId:invitation.business_id,actorId:user.id,action:'WORKFORCE_INVITATION_REDEEMED',targetType:'INVITATION',targetId:invitation.id,requestId,metadata:{accountType:invitation.account_type,invitedBy:invitation.invited_by}},client);
            const managerUserId = await this.repository.findActiveManagerUserId?.(invitation.business_id, client) ?? null;
            return {
                accountType:invitation.account_type,
                businessName:invitation.display_name,
                employeeId:user.store_hub_employee_id,
                managerUserId,
                businessId: invitation.business_id,
            };
        });
        if (result.managerUserId && this.createNotification) {
            await this.createNotification(
                result.managerUserId,
                'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
                'Workforce invitation accepted',
                `A ${result.accountType === 'SELLER' ? 'Seller' : 'Delivery Worker'} completed Store Hub account setup.`,
                { eventType: 'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED', businessId: result.businessId }
            );
        }
        return {
            success:true,
            accountType:result.accountType,
            businessName:result.businessName,
            employeeId:result.employeeId,
            message:'Account setup is complete. Sign in through Store Hub to continue.',
        };
    }

    async redeemExistingAccount() {
        throw new StoreHubWorkforceError('Existing TrustNest accounts cannot be attached to a new Store Hub workforce role. Manager provisioning is for newly created employee accounts.',410,'EXISTING_ACCOUNT_SETUP_RETIRED');
    }

    async activateInvitationRelationship(invitation,userId,client) {
        if(invitation.account_type==='MANAGER') return this.repository.createManagerRelationship({id:this.uuid(),businessId:invitation.business_id,userId,email:invitation.email,invitedBy:invitation.invited_by},client);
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

    async setStatus({managerId,businessId,relationshipId,status,requestId}) {
        const nextStatus=String(status??'').trim().toUpperCase();
        if(!['ACTIVE','SUSPENDED'].includes(nextStatus)) throw new StoreHubWorkforceError('Choose ACTIVE or SUSPENDED.',400,'INVALID_WORKFORCE_STATUS');
        if(!businessId) throw new StoreHubWorkforceError('A Store Hub business is required.',403);
        return this.repository.withTransaction(async(client)=>{
            const business=await this.repository.findManagerBusiness(managerId,businessId,client);
            if(!business||business.business_status!=='ACTIVE') throw new StoreHubWorkforceError('This account cannot manage workforce for the requested business.',403);
            const relationship=await this.repository.setWorkforceStatus(businessId,relationshipId,nextStatus,client);
            if(!relationship) throw new StoreHubWorkforceError('Active or suspended Seller or Delivery Worker account not found.',404);
            await this.repository.revokeUserSessions(relationship.user_id,client);
            await this.repository.writeAudit({businessId,actorId:managerId,action:nextStatus==='ACTIVE'?'WORKFORCE_ACCOUNT_ACTIVATED':'WORKFORCE_ACCOUNT_SUSPENDED',targetType:relationship.business_role,targetId:relationshipId,requestId,metadata:{userId:relationship.user_id,employeeId:relationship.store_hub_employee_id,status:nextStatus}},client);
            return {updated:true,status:nextStatus,employeeId:relationship.store_hub_employee_id};
        });
    }
}

module.exports={StoreHubWorkforceError,StoreHubWorkforceService};
