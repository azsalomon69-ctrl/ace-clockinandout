import {createHash} from 'node:crypto';
import {createAkioConversations,akioError} from './akio-conversations.js';
import {predefinedAnswer} from './akio-answers.js';
const busy=new Set();
export function answerId(request){const h=createHash('sha256').update('ace-script-answer:'+request).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export function createConversationManager(db){const store=createAkioConversations(db);const checked=async q=>{const r=await q;if(r.error)throw r.error;return r.data;};return {
 async reply(owner,id,request,content){
  const conversation=await store.owned(owner,id);if(conversation.archived)throw akioError(409,'Restore this conversation first.');
  if(busy.has(id))throw akioError(409,'A reply is being saved. Please retry in a moment.');busy.add(id);
  try{
   const rows=await checked(db.from('akio_messages').select('*').eq('conversation_id',id).order('position',{ascending:true}).limit(2001));if(rows.length>2000)throw akioError(409,'This conversation is too long. Start a new conversation.');
   const oldUser=rows.find(m=>m.client_message_id===request);if(oldUser&&(oldUser.role!=='user'||oldUser.content!==content))throw akioError(409,'This retry differs from the original message.');
   const saved=rows.find(m=>m.client_message_id===answerId(request));if(saved){if(saved.role!=='assistant'||!oldUser)throw akioError(409,'This message identifier conflicts with saved history.');return {messages:[oldUser,saved]};}
   const append=async(key,role,text)=>checked(db.rpc('akio_append_provider_message',{p_owner:owner,p_conversation:id,p_request:key,p_role:role,p_content:text}));
   const user=await append(request,'user',content);
   const answer=predefinedAnswer(content);
   const assistant=await append(answerId(request),'assistant',answer.text);
   return {messages:[user.message,assistant.message],intent:answer.intent};
  }finally{busy.delete(id);}
 }
};}
