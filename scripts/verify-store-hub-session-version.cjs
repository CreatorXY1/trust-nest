'use strict';

const crypto=require('node:crypto');
const {db}=require('../backend/db.cjs');
const {auth,signToken}=require('../backend/middleware/auth.cjs');

async function invoke(token) {
    let statusCode=200;
    let payload=null;
    let authorized=false;
    const req={headers:{authorization:`Bearer ${token}`},method:'GET',originalUrl:'/stage2/session-version',ip:'127.0.0.1'};
    const res={
        status(code){statusCode=code;return this;},
        json(value){payload=value;return this;},
    };
    await auth(req,res,()=>{authorized=true;});
    return {statusCode,payload,authorized,req};
}

async function main() {
    const id=crypto.randomUUID();
    try {
        await db.query(`INSERT INTO users (id,name,email,password_hash,role,auth_token_version)
            VALUES ($1,'Session Fence Test',$2,'test-only','buyer',1)`,[id,`${id}@session-test.invalid`]);
        const stale=await invoke(signToken({id,email:`${id}@session-test.invalid`,role:'buyer',auth_token_version:0}));
        if(stale.statusCode!==401||stale.authorized)throw new Error('Former-version session was not rejected after Manager transfer.');
        const current=await invoke(signToken({id,email:`${id}@session-test.invalid`,role:'buyer',auth_token_version:1}));
        if(!current.authorized||current.statusCode!==200||current.req.user.id!==id)throw new Error('Current-version session was incorrectly rejected.');
        console.log('PASS: Auth middleware rejected the former token version and accepted the current version.');
    } finally {
        await db.query('DELETE FROM users WHERE id=$1',[id]).catch(()=>{});
        await db.end();
    }
}

main().catch(async(error)=>{
    console.error(`Store Hub session version verification failed: ${error.message}`);
    await db.end().catch(()=>{});
    process.exitCode=1;
});
