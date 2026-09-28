'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ChatRepository } = require('../ChatRepository.cjs');

test('Store Hub Seller conversations are selected by product business and Store Hub origin', async () => {
    const calls=[];
    const repository=new ChatRepository({db:{query:async(sql,params)=>{calls.push({sql,params});return {rows:[]};}}});
    await repository.listSellerConversations({businessId:'business-a'});
    assert.match(calls[0].sql,/p\.business_id = \$1 AND p\.product_origin = 'STORE_HUB_BUSINESS'/);
    assert.deepEqual(calls[0].params,['business-a']);
});

test('Store Hub conversation access is checked against the persisted product business', async () => {
    const calls=[];
    const repository=new ChatRepository({db:{query:async(sql,params)=>{calls.push({sql,params});return {rows:[]};}}});
    await repository.findSellerConversation('conversation-id',{businessId:'business-b'});
    assert.match(calls[0].sql,/p\.business_id=\$2 AND p\.product_origin='STORE_HUB_BUSINESS'/);
    assert.deepEqual(calls[0].params,['conversation-id','business-b']);
});
