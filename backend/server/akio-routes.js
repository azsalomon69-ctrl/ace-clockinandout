import {createConversationManager} from './akio-chatbot.js';
import {rateLimit} from 'express-rate-limit';
import {createAkioConversations,akioUuid,akioText,akioError} from './akio-conversations.js';
const bodyKeys=(body,allowed)=>body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).every(key=>allowed.includes(key));
export function registerAkioRoutes(app,{db,authenticate,activeOnly,fail}){
 const store=createAkioConversations(db);
 const engine=createConversationManager(db);
 const limiter=rateLimit({windowMs:60000,limit:60,keyGenerator:req=>req.profile.id,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many Akio requests. Please wait a moment.'}});
 const wrap=operation=>async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{
   if(req.params.id&&!akioUuid(req.params.id))throw akioError(400,'Choose a valid conversation.');
   await operation(req,res);
  }catch(error){
   if(error.akio)return fail(res,error.status,error.message);
   if(error.message==='AKIO_NOT_FOUND')return fail(res,404,'Conversation not found.');
   if(['AKIO_ARCHIVED','AKIO_REQUEST_CONFLICT'].includes(error.message))return fail(res,409,error.message==='AKIO_ARCHIVED'?'This conversation is archived.':'This message retry does not match the original message.');
   if(['42P01','42883','PGRST202','PGRST205'].includes(error.code))return fail(res,503,'Conversation storage is not ready yet. Please try again later.');
   return fail(res,503,'Akio history is unavailable. Please try again.');
  }
 };
 const add=(method,path,operation)=>app[method](path,authenticate,activeOnly,limiter,wrap(operation));
 add('post','/v1/akio/conversations/:id/reply',async(req,res)=>{
  if(!bodyKeys(req.body,['clientMessageId','content'])||!akioUuid(req.body.clientMessageId)||!akioText(req.body.content,4000))throw akioError(400,'Provide a message ID and a message of 1–4,000 characters.');
  res.json(await engine.reply(req.profile.id,req.params.id,req.body.clientMessageId,akioText(req.body.content,4000)));
 });
 add('post','/v1/akio/conversations',async(req,res)=>{
  if(!bodyKeys(req.body,['id','title'])||(req.body.id!==undefined&&!akioUuid(req.body.id))||(req.body.title!==undefined&&!akioText(req.body.title,120)))throw akioError(400,'Provide a valid conversation ID and a title up to 120 characters.');
  const result=await store.create(req.profile.id,{...(req.body.id?{id:req.body.id}:{}),...(req.body.title?{title:akioText(req.body.title,120)}:{})});res.status(result.created?201:200).json(result.conversation);
 });
 add('get','/v1/akio/conversations',async(req,res)=>{
  const page=req.query.page===undefined?1:Number(req.query.page);if(!Number.isInteger(page)||page<1||page>10000||(req.query.archived!==undefined&&!['true','false'].includes(req.query.archived)))throw akioError(400,'Choose a valid conversation page.');
  res.json(await store.list(req.profile.id,page,req.query.archived==='true'));
 });
 add('get','/v1/akio/conversations/:id',async(req,res)=>res.json(await store.retrieve(req.profile.id,req.params.id)));
 add('patch','/v1/akio/conversations/:id',async(req,res)=>{
  if(!bodyKeys(req.body,['title','archived'])||!Object.keys(req.body).length||(req.body.title!==undefined&&!akioText(req.body.title,120))||(req.body.archived!==undefined&&typeof req.body.archived!=='boolean'))throw akioError(400,'Use a title up to 120 characters or an archived flag.');
  const changes={...(req.body.title!==undefined?{title:akioText(req.body.title,120)}:{}),...(req.body.archived!==undefined?{archived:req.body.archived}:{})};res.json(await store.patch(req.profile.id,req.params.id,changes));
 });
 add('get','/v1/akio/conversations/:id/messages',async(req,res)=>{
  const after=req.query.after===undefined?0:Number(req.query.after);if(!Number.isSafeInteger(after)||after<0)throw akioError(400,'Choose a valid message position.');res.json(await store.messages(req.profile.id,req.params.id,after));
 });
 add('post','/v1/akio/conversations/:id/messages',async(req,res)=>{
  if(!bodyKeys(req.body,['clientMessageId','content'])||!akioUuid(req.body.clientMessageId)||!akioText(req.body.content,4000))throw akioError(400,'Provide a message ID and a message of 1–4,000 characters.');
  const result=await store.append(req.profile.id,req.params.id,req.body.clientMessageId,akioText(req.body.content,4000));res.status(result.inserted?201:200).json(result.message);
 });
}
