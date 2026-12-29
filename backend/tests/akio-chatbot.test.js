import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createConversationManager} from '../server/akio-chatbot.js';
import {memoryAkioDb} from './helpers/akio-db.mjs';

function fixture(){const h=memoryAkioDb(),owner=randomUUID(),id=randomUUID();h.tables.akio_conversations.push({id,owner_id:owner,archived:false,next_message_order:0});return {...h,owner,id,manager:createConversationManager(h.db)};}
test('predefined replies save both roles in order and deduplicate retries',async()=>{
 const h=fixture(),request=randomUUID();const result=await h.manager.reply(h.owner,h.id,request,'How do I clock in?');
 assert.equal(result.intent,'clock_in');assert.match(result.messages[1].content,/Dashboard/);
 await h.manager.reply(h.owner,h.id,request,'How do I clock in?');assert.equal(h.tables.akio_messages.length,2);
 assert.deepEqual(h.tables.akio_messages.map(m=>m.role),['user','assistant']);assert.deepEqual(h.tables.akio_messages.map(m=>m.position),[1,2]);
 await assert.rejects(h.manager.reply(h.owner,h.id,request,'Changed request'));
});
test('another owner and archived conversations cannot receive saved replies',async()=>{
 const h=fixture();await assert.rejects(h.manager.reply(randomUUID(),h.id,randomUUID(),'Hello'));
 h.tables.akio_conversations[0].archived=true;await assert.rejects(h.manager.reply(h.owner,h.id,randomUUID(),'Hello'));assert.equal(h.tables.akio_messages.length,0);
});
test('unsupported questions persist an honest fixed fallback',async()=>{
 const h=fixture();const result=await h.manager.reply(h.owner,h.id,randomUUID(),'What is my salary?');assert.equal(result.intent,'unsupported');assert.match(result.messages[1].content,/predefined ACE help/);
});
