import { randomUUID } from 'node:crypto';
export const akioUuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const columns='id,title,archived,created_at,updated_at';
const messageColumns='id,conversation_id,client_message_id,role,content,position,metadata,created_at';
export const akioError=(status,message)=>Object.assign(new Error(message),{status,akio:true});
export function akioText(value,max){return typeof value==='string'&&value.trim()&&!value.includes('\0')&&Array.from(value.trim()).length<=max?value.trim():null;}
export function createAkioConversations(db){
 const checked=async request=>{const result=await request;if(result.error)throw result.error;return result.data;};
 const owned=async(owner,id)=>{
  const row=await checked(db.from('akio_conversations').select(columns).eq('id',id).eq('owner_id',owner).maybeSingle());
  if(!row)throw akioError(404,'Conversation not found.');return row;
 };
 const messages=async(owner,id,after=0)=>{
  await owned(owner,id);
  const rows=await checked(db.from('akio_messages').select(messageColumns).eq('conversation_id',id).gt('position',after).order('position',{ascending:true}).limit(51));
  const items=rows.slice(0,50);return {items,nextAfter:rows.length>50?items.at(-1).position:null};
 };
 return {
  owned,messages,
  async create(owner,{id=randomUUID(),title='New conversation'}={}){
   const result=await db.from('akio_conversations').insert({id,owner_id:owner,title}).select(columns).single();
   if(result.error?.code==='23505')return {conversation:await owned(owner,id),created:false};
   if(result.error)throw result.error;return {conversation:result.data,created:true};
  },
  async list(owner,page=1,archived=false){
   const rows=await checked(db.from('akio_conversations').select(columns).eq('owner_id',owner).eq('archived',archived).order('updated_at',{ascending:false}).order('id',{ascending:true}).range((page-1)*25,page*25));
   return {items:rows.slice(0,25),nextPage:rows.length>25?page+1:null};
  },
  async retrieve(owner,id){const conversation=await owned(owner,id);return {conversation,...await messages(owner,id)};},
  async patch(owner,id,changes){
   await owned(owner,id);const row=await checked(db.from('akio_conversations').update(changes).eq('id',id).eq('owner_id',owner).select(columns).maybeSingle());
   if(!row)throw akioError(404,'Conversation not found.');return row;
  },
  async append(owner,id,requestId,content){
   await owned(owner,id);
   return checked(db.rpc('akio_append_user_message',{p_owner:owner,p_conversation:id,p_request:requestId,p_content:content}));
  }
 };
}
