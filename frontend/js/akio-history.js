/* One owner-scoped history for future text and voice turns. Transport is injected. */
(() => {
 if(window.ACEAkioHistory)return;
 window.ACEAkioHistory={create(request,randomId=()=>crypto.randomUUID()){
  let state={list:[],conversation:null,messages:[],busy:false,error:'',loaded:false,nextPage:null,nextAfter:null,archived:false};
  let disposed=false,pendingCreate=null,pendingMessage=null;const listeners=new Set();
  const publish=changes=>{if(disposed)return;state={...state,...changes};listeners.forEach(fn=>fn(state));};
  const run=async task=>{if(disposed||state.busy)return false;publish({busy:true,error:''});try{await task();return !disposed;}catch(error){if(!disposed)publish({error:error.message||'Conversation history could not be loaded.'});return false;}finally{publish({busy:false});}};
  const post=(path,body,method='POST')=>request(path,{method,body:JSON.stringify(body)});
  const base='/v1/akio/conversations';
  const upsert=conversation=>publish({list:[conversation,...state.list.filter(item=>item.id!==conversation.id)]});
  const create=async()=>{pendingCreate||=randomId();const conversation=await post(base,{id:pendingCreate});if(disposed)return null;pendingCreate=null;pendingMessage=null;publish({conversation,messages:[],nextAfter:null,archived:false});upsert(conversation);return conversation;};
  const select=async id=>{const result=await request(base+'/'+id);if(disposed)return;if(pendingMessage?.conversation!==id)pendingMessage=null;publish({conversation:result.conversation,messages:result.items,nextAfter:result.nextAfter});};
  const list=async(archived,page=1)=>{const result=await request(base+'?archived='+archived+'&page='+page);if(disposed)return;const items=page===1?result.items:[...state.list,...result.items.filter(row=>!state.list.some(old=>old.id===row.id))];publish({list:items,nextPage:result.nextPage,loaded:true,archived});if(page===1){publish({conversation:null,messages:[],nextAfter:null});if(items.length)await select(items[0].id);}};
  return {
   get:()=>state,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
   load(archived=false){return run(()=>list(archived));},
   moreConversations(){return run(()=>state.nextPage?list(state.archived,state.nextPage):Promise.resolve());},
   select(id){return run(()=>select(id));},newConversation(){return run(create);},
   moreMessages(){return run(async()=>{if(!state.conversation||!state.nextAfter)return;const result=await request(base+'/'+state.conversation.id+'/messages?after='+state.nextAfter);publish({messages:[...state.messages,...result.items.filter(row=>!state.messages.some(old=>old.id===row.id))],nextAfter:result.nextAfter});});},
   rename(title){return run(async()=>{if(!state.conversation)return;const conversation=await post(base+'/'+state.conversation.id,{title},'PATCH');publish({conversation});upsert(conversation);});},
   archive(){return run(async()=>{if(!state.conversation)return;await post(base+'/'+state.conversation.id,{archived:!state.conversation.archived},'PATCH');await list(state.archived);});},
   send(content){return run(async()=>{
    if(!content.trim()||Array.from(content.trim()).length>4000)throw Error('Enter a message of 1–4,000 characters.');
    const conversation=state.conversation||await create();if(disposed||!conversation)return;
    if(conversation.archived)throw Error('Restore this conversation before adding messages.');
    if(state.nextAfter)throw Error('Load the remaining messages before adding a new one.');
    if(!pendingMessage||pendingMessage.content!==content.trim()||pendingMessage.conversation!==conversation.id)pendingMessage={id:randomId(),content:content.trim(),conversation:conversation.id};
    const message=await post(base+'/'+conversation.id+'/messages',{clientMessageId:pendingMessage.id,content:pendingMessage.content});
    if(disposed)return;pendingMessage=null;publish({messages:[...state.messages.filter(row=>row.id!==message.id),message].sort((a,b)=>Number(a.position)-Number(b.position)),conversation:{...conversation,updated_at:message.created_at}});upsert(state.conversation);
   });},
   ask(content){return run(async()=>{
    if(!content.trim()||Array.from(content.trim()).length>4000)throw Error('Enter a message of 1–4,000 characters.');
    const conversation=state.conversation||await create();if(disposed||!conversation)return;
    if(conversation.archived)throw Error('Restore this conversation before adding messages.');
    if(state.nextAfter)throw Error('Load the remaining messages before adding a new one.');
    if(!pendingMessage||pendingMessage.content!==content.trim()||pendingMessage.conversation!==conversation.id)pendingMessage={id:randomId(),content:content.trim(),conversation:conversation.id};
    const result=await post(base+'/'+conversation.id+'/reply',{clientMessageId:pendingMessage.id,content:pendingMessage.content});
    if(disposed)return;pendingMessage=null;const ids=new Set(result.messages.map(m=>m.id));
    publish({messages:[...state.messages.filter(m=>!ids.has(m.id)),...result.messages].sort((a,b)=>Number(a.position)-Number(b.position))});
   });},
   dispose(){disposed=true;listeners.clear();pendingCreate=null;pendingMessage=null;state={list:[],conversation:null,messages:[],busy:false,error:'',loaded:false};}
  };
 }};
})();
