import {randomUUID} from 'node:crypto';
export function memoryAkioDb(){
 const tables={akio_conversations:[],akio_messages:[],akio_voice_sessions:[],profiles:[]};let failure=null;
 class Query{
  constructor(table){this.table=table;this.filters=[];this.sorts=[];this.action='select';}
  select(){return this;}eq(key,value){this.filters.push(row=>row[key]===value);return this;}gt(key,value){this.filters.push(row=>row[key]>value);return this;}
  is(key,value){this.filters.push(row=>(row[key]??null)===value);return this;}lt(key,value){this.filters.push(row=>row[key]<value);return this;}
  order(key,{ascending=true}={}){this.sorts.push({key,ascending});return this;}range(a,b){this.start=a;this.end=b+1;return this;}limit(n){this.end=n;return this;}
  maybeSingle(){this.one=true;return this;}single(){this.one=true;return this;}insert(values){this.action='insert';this.values=values;return this;}update(values){this.action='update';this.values=values;return this;}
  then(resolve,reject){try{if(failure)return Promise.resolve({error:failure}).then(resolve,reject);let rows=tables[this.table].filter(row=>this.filters.every(fn=>fn(row)));
   if(this.action==='insert'){if(tables[this.table].some(row=>row.id===this.values.id))return Promise.resolve({error:{code:'23505'}}).then(resolve,reject);const now=new Date().toISOString();const row={archived:false,next_message_order:0,created_at:now,updated_at:now,...this.values};tables[this.table].push(row);rows=[row];}
   if(this.action==='update')rows.forEach(row=>Object.assign(row,this.values,{updated_at:new Date().toISOString()}));
   rows=[...rows].sort((a,b)=>{for(const {key,ascending} of this.sorts){const order=a[key]<b[key]?-1:a[key]>b[key]?1:0;if(order)return ascending?order:-order;}return 0;}).slice(this.start||0,this.end);
   return Promise.resolve({data:structuredClone(this.one?(rows[0]||null):rows)}).then(resolve,reject);
  }catch(error){return Promise.reject(error).then(resolve,reject);}}
 }
 const db={from:table=>new Query(table),async rpc(name,args){if(failure)return {error:failure};if(!['akio_append_user_message','akio_append_provider_message'].includes(name))throw Error('Unexpected RPC');
  const conversation=tables.akio_conversations.find(row=>row.id===args.p_conversation&&row.owner_id===args.p_owner);if(!conversation)return {error:{message:'AKIO_NOT_FOUND'}};
  const old=tables.akio_messages.find(row=>row.conversation_id===conversation.id&&row.client_message_id===args.p_request);if(old)return old.content===args.p_content?{data:{message:structuredClone(old),inserted:false}}:{error:{message:'AKIO_REQUEST_CONFLICT'}};
  if(conversation.archived)return {error:{message:'AKIO_ARCHIVED'}};
  const row={id:randomUUID(),conversation_id:conversation.id,client_message_id:args.p_request,role:args.p_role||'user',content:args.p_content,position:++conversation.next_message_order,metadata:{input_source:'text'},created_at:new Date().toISOString()};tables.akio_messages.push(row);return {data:{message:structuredClone(row),inserted:true}};
 }};
 return {db,tables,fail(error){failure=error;}};
}
