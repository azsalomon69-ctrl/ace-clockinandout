(() => {
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icon=name=>'<img src="assets/icons/'+name+'.svg" width="16" height="16" alt="">';
 const avatar=client=>{const name=client.full_name||client.email||'Client';const initial=name.trim().split(/\s+/).slice(0,2).map(v=>v[0]||'').join('').toUpperCase();let photo='';try{const url=new URL(client.profile_picture_url);if(['https:','http:'].includes(url.protocol))photo=url.href;}catch{}return '<span class="access-avatar">'+escape(initial)+(photo?'<img src="'+escape(photo)+'" alt="" loading="lazy">':'')+'</span>';};
 window.mountClientAccess=async()=>{
  const form=document.getElementById('clientAccessForm');if(!form||form.dataset.mounted)return;form.dataset.mounted='true';
  const $=id=>document.getElementById(id),directory=$('accessClientList'),list=$('clientAccessProjects'),save=$('saveClientAccess'),discard=$('discardClientAccess'),message=$('clientAccessMessage');
  const drafts=new Map();let data={clients:[],projects:[],access:[]},selected='',filter='all',page=1,busy=false;const pageSize=8;
  const savedIds=id=>new Set(data.access.filter(a=>a.user_id===id).map(a=>a.project_id));
  const chosen=()=>{if(!drafts.has(selected))drafts.set(selected,savedIds(selected));return drafts.get(selected);};
  const dirty=id=>{const draft=drafts.get(id),saved=savedIds(id);return !!draft&&(draft.size!==saved.size||[...draft].some(x=>!saved.has(x)));};
  const status=client=>client.status==='ACTIVE'?'Active':client.status==='PENDING'?'Pending':'Inactive';
  const accountUrl=client=>'users.html?manage='+encodeURIComponent(client.id)+'&q='+encodeURIComponent(client.email||client.full_name||'');
  const toast=(text,type='success')=>window.showToast?.(text,type);
  function bindPhotos(root){root.querySelectorAll('.access-avatar img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));}
  function drawDirectory(){
   const query=$('accessClientSearch').value.trim().toLocaleLowerCase();const matches=data.clients.filter(c=>(c.full_name+' '+c.email).toLocaleLowerCase().includes(query)&&(filter==='all'||(filter==='assigned'?savedIds(c.id).size>0:savedIds(c.id).size===0)));
   const pages=Math.max(1,Math.ceil(matches.length/pageSize));page=Math.min(page,pages);$('accessClientCount').textContent=data.clients.length;
   directory.setAttribute('aria-busy','false');directory.innerHTML=matches.length?matches.slice((page-1)*pageSize,page*pageSize).map(c=>{const count=savedIds(c.id).size;return '<button type="button" class="access-client-row'+(c.id===selected?' is-selected':'')+'" data-client-id="'+escape(c.id)+'" aria-pressed="'+(c.id===selected)+'"'+(busy?' disabled':'')+'>'+avatar(c)+'<span class="access-client-row-info"><strong>'+escape(c.full_name||c.email)+'</strong><span>'+escape(c.email)+'</span><small><i class="access-status-dot'+(c.status==='ACTIVE'?' is-active':'')+'"></i>'+status(c)+'<span>·</span>'+count+' project'+(count===1?'':'s')+(dirty(c.id)?'<b>Unsaved</b>':'')+'</small></span>'+icon('chevron-right')+'</button>';}).join(''):'<div class="access-directory-empty">'+icon('search')+'<strong>'+(data.clients.length?'No matching clients':'No client accounts yet')+'</strong><p>'+(data.clients.length?'Try another name or email.':'Invite a client from Users. Their account appears after their first sign-in.')+'</p>'+(data.clients.length?'<button type="button" class="btn btn-outline btn-sm" id="accessClearSearch">Clear filters</button>':'<a class="btn btn-primary btn-sm" href="users.html?invite=CLIENT">Invite a client</a>')+'</div>';
   $('accessDirectoryPagination').hidden=matches.length<=pageSize;$('accessClientPage').textContent=page+' / '+pages;$('accessPrevious').disabled=page===1||busy;$('accessNext').disabled=page===pages||busy;
   $('accessClearSearch')?.addEventListener('click',()=>{$('accessClientSearch').value='';filter='all';page=1;drawFilter();drawDirectory();$('accessClientSearch').focus();});bindPhotos(directory);
  }
  function drawFilter(){document.querySelectorAll('[data-client-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.clientFilter===filter)));}
  function updateSaveState(){
   const changed=dirty(selected),count=chosen().size;save.disabled=busy||!changed||count>100;discard.disabled=busy||!changed;save.textContent=busy?'Saving…':'Save access';save.dataset.disabledReason=busy?'Access changes are being saved.':count>100?'Share up to 100 projects per client.':'No unsaved changes.';discard.dataset.disabledReason=busy?'Wait for the save to finish.':'No unsaved changes.';
   $('accessSaveState').textContent=busy?'Saving changes…':changed?'Unsaved changes':'All changes saved';$('accessSaveState').classList.toggle('is-dirty',changed);$('accessProjectCount').textContent=count+' shared · '+data.projects.length+' available';
  }
  function drawProjects(){
   const query=$('accessProjectSearch').value.trim().toLocaleLowerCase(),ids=chosen(),projects=data.projects.filter(p=>p.name.toLocaleLowerCase().includes(query));
   list.innerHTML=projects.length?projects.map(p=>{const grant=data.access.find(a=>a.user_id===selected&&a.project_id===p.id),planning=ids.has(p.id)&&grant?.access_level==='VIEW_PLAN';return '<label class="access-project-row"><input type="checkbox" value="'+escape(p.id)+'"'+(ids.has(p.id)?' checked':'')+(busy?' disabled':'')+'><span class="access-project-icon">'+icon('folder')+'</span><span class="access-project-copy"><strong>'+escape(p.name)+'</strong><small>'+(p.is_active?'Active':'Inactive · history only')+'</small></span><span class="access-project-level">'+(planning?'View & plan':'View only')+'</span></label>';}).join(''):'<div class="access-directory-empty">'+icon('folder')+'<strong>'+(data.projects.length?'No matching projects':'No projects yet')+'</strong><p>'+(data.projects.length?'Try another project name.':'Create a project before sharing attendance.')+'</p>'+(!data.projects.length?'<a class="btn btn-outline btn-sm" href="projects.html">Open projects</a>':'')+'</div>';
   updateSaveState();
  }
  function selectClient(id){if(busy)return;const client=data.clients.find(c=>c.id===id);if(!client)return;selected=id;$('accessClient').value=id;message.hidden=true;$('accessEditorPlaceholder').hidden=true;form.hidden=false;
   $('accessClientIdentity').innerHTML='<div class="access-identity-person">'+avatar(client)+'<div><h2>'+escape(client.full_name||'Client account')+'</h2><p>'+escape(client.email)+'</p><span class="access-account-status"><i class="access-status-dot'+(client.status==='ACTIVE'?' is-active':'')+'"></i>'+status(client)+' account</span></div></div><a class="btn btn-outline btn-sm" href="'+escape(accountUrl(client))+'">'+icon('settings')+'Manage account</a>';
   $('accessProjectSearch').value='';drawDirectory();drawProjects();bindPhotos($('accessClientIdentity'));
  }
  directory.addEventListener('click',event=>{const row=event.target.closest('[data-client-id]');if(row){selectClient(row.dataset.clientId);if(matchMedia('(max-width:760px)').matches)requestAnimationFrame(()=>form.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}));}});
  $('accessClientSearch').addEventListener('input',()=>{page=1;drawDirectory();});document.querySelectorAll('[data-client-filter]').forEach(button=>button.addEventListener('click',()=>{filter=button.dataset.clientFilter;page=1;drawFilter();drawDirectory();}));
  $('accessPrevious').onclick=()=>{page--;drawDirectory();};$('accessNext').onclick=()=>{page++;drawDirectory();};$('accessProjectSearch').addEventListener('input',drawProjects);
  list.addEventListener('change',event=>{if(!event.target.matches('input[type="checkbox"]')||busy)return;const ids=chosen();if(event.target.checked)ids.add(event.target.value);else ids.delete(event.target.value);message.hidden=true;updateSaveState();drawDirectory();});
  discard.onclick=()=>{drafts.delete(selected);message.hidden=true;drawProjects();drawDirectory();};
  form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!selected||!dirty(selected))return;const id=selected,projectIds=[...chosen()];if(projectIds.length>100){toast('Share up to 100 projects per client.','warning');return;}busy=true;message.hidden=true;drawProjects();drawDirectory();
   try{await window.ACEAuth.request('/v1/admin/client-access/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({projectIds})});const previous=data.access.filter(a=>a.user_id===id);data.access=data.access.filter(a=>a.user_id!==id).concat(projectIds.map(project_id=>({user_id:id,project_id,access_level:previous.find(a=>a.project_id===project_id)?.access_level||'VIEW'})));drafts.delete(id);toast('Access saved.');}
   catch(error){message.textContent=error.message||'Could not save access. Your changes are kept so you can retry.';message.hidden=false;toast('Could not save client access.','error');}
   finally{busy=false;if(form.isConnected){drawProjects();drawDirectory();}}
  });
  async function load(){try{data=await window.ACEAuth.request('/v1/admin/client-access');if(!form.isConnected)return;drawDirectory();if(data.clients.length){const requested=new URLSearchParams(location.search).get('client');selectClient(data.clients.some(c=>c.id===requested)?requested:data.clients[0].id);}else{$('accessEditorPlaceholder').hidden=true;$('accessPageError').hidden=false;$('accessPageError').innerHTML=icon('users')+'<strong>Client attendance access</strong><p>Invite a client to start sharing project hours and activities.</p>';}}catch(error){if(!form.isConnected)return;directory.setAttribute('aria-busy','false');directory.innerHTML='<div class="access-directory-empty"><strong>Clients could not be loaded</strong><p>Please try again.</p><button type="button" id="accessRetry" class="btn btn-outline btn-sm">Try again</button></div>';$('accessEditorPlaceholder').hidden=true;$('accessRetry').onclick=()=>{directory.setAttribute('aria-busy','true');void load();};}}
  await load();
 };
 document.addEventListener('DOMContentLoaded',()=>void window.mountClientAccess());
})();
