// Shared People directories. Uses the existing authenticated endpoints and dialogs.
(() => {
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icon=name=>'<img src="assets/icons/'+name+'.svg" width="18" height="18" alt="">';
 const roles={USER:'Employee',ADMIN:'Administrator',CLIENT:'Client'};
 const date=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',dateStyle:'medium'}).format(new Date(value)):'Not available';
 const avatar=(row,department=false)=>{let photo='';try{const url=new URL(row.profile_picture_url);if(['http:','https:'].includes(url.protocol))photo=url.href;}catch{}const initials=String(row.full_name||row.email||'?').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();return '<span class="access-avatar'+(department?' people-department-icon':'')+'">'+(department?icon('building'):esc(initials)+(photo?'<img src="'+esc(photo)+'" alt="" loading="lazy">':''))+'</span>';};
 const photos=node=>node.querySelectorAll('.access-avatar img').forEach(img=>img.addEventListener('error',()=>{if(!img.closest('.people-department-icon'))img.remove();},{once:true}));
 const empty=(title,copy,action='')=>'<div class="access-directory-empty people-empty">'+icon('users')+'<strong>'+esc(title)+'</strong><p>'+esc(copy)+'</p>'+action+'</div>';
 window.mountPeopleDirectories=async function(){
  const root=document.getElementById('peopleDirectoryWorkspace');
  if(!root||typeof AppState==='undefined'||!AppState.isAuthenticated||AppState.currentUser?.Role!=='ADMIN')return;
  if(root._peopleDirectory)return root._peopleDirectory.load();
  const department=root.dataset.directoryKind==='departments';
  const $=id=>document.getElementById(id),list=$('peopleDirectoryList'),panel=$('peopleDetailsPanel'),search=$('peopleSearch'),notice=$('peopleDirectoryNotice');
  const state={page:1,size:25,q:'',role:'',rows:[],total:0,selected:'',loaded:false,busy:false};let version=0,memberVersion=0,timer,inflight,inflightKey,inflightVersion;
  const current=()=>root.isConnected&&document.getElementById('peopleDirectoryWorkspace')===root;
  function message(text=''){if(!current())return;notice.textContent=text;notice.hidden=!text;}
  function controls(){if(!current())return;const pages=Math.max(1,Math.ceil(state.total/state.size));$('peoplePrevious').disabled=state.busy||state.page<=1;$('peopleNext').disabled=state.busy||state.page>=pages;$('peopleRefresh').disabled=state.busy;$('peoplePageSize').disabled=state.busy;$('peoplePage').textContent=state.loaded?'Page '+state.page+' of '+pages:'';root.querySelectorAll('[data-archive-role]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.archiveRole===state.role));button.disabled=state.busy;});search.disabled=state.busy;list.querySelectorAll('[data-person-id]').forEach(button=>button.disabled=state.busy);const selected=state.rows.find(row=>row.id===state.selected);for(const id of ['peopleRestore','peoplePermanent','peopleEditDepartment','peopleDeleteDepartment']){const button=$(id);if(button)button.disabled=state.busy||Boolean(selected?.is_head_admin&&!AppState.currentUser.IsHeadAdmin);}}
  function drawList(){
   $('peopleDirectoryCount').textContent=String(state.total);
   const filtered=state.q||state.role;
   list.innerHTML=state.rows.length?state.rows.map(row=>'<button class="access-client-row'+(row.id===state.selected?' is-selected':'')+'" type="button" data-person-id="'+esc(row.id)+'" aria-pressed="'+(row.id===state.selected)+'">'+avatar(row,department)+'<span class="access-client-row-info"><strong>'+esc(department?row.name:row.full_name||row.email||'Unnamed account')+'</strong><span>'+esc(department?row.description||'No description added':row.email)+'</span>'+(!department?'<small>'+esc(roles[row.role]||row.role)+'<span>·</span>Archived</small>':'')+'</span>'+icon('chevron-right')+'</button>').join(''):empty(filtered?'No matching '+(department?'departments':'accounts'):department?'No departments yet':'No archived users',filtered?'Try another search or clear the filters.':department?'Add a department to organize people.':'Accounts will appear here when they are archived.','<button type="button" class="btn btn-outline btn-sm" id="peopleEmptyAction">'+(filtered?'Clear filters':department?'Add department':'View users')+'</button>');
   photos(list);
   list.querySelectorAll('[data-person-id]').forEach(button=>button.addEventListener('click',()=>{if(state.busy)return;state.selected=button.dataset.personId;drawList();drawPanel();if(matchMedia('(max-width:900px)').matches)panel.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});}));
   $('peopleEmptyAction')?.addEventListener('click',event=>{if(filtered){state.q=state.role='';state.page=1;search.value='';void load();}else if(department)openDepartment(null,event.currentTarget);else window.ACEDashboardNavigate?.('/users')||location.assign('/users');});
  }
  function openDepartment(row,trigger){if(state.busy)return;if(typeof window.ACEOpenDepartmentEditor!=='function'){message('The department editor could not be loaded. Refresh this page and try again.');return;}window.ACEOpenDepartmentEditor(row,{trigger,onSaved:async(saved)=>{if(!row&&saved?.id){state.selected=saved.id;state.q=saved.name;state.page=1;search.value=state.q;}await load();}});}
  async function members(row){
   const token=++memberVersion;const box=$('peopleDepartmentMembers');if(!box)return;
   try{const params=new URLSearchParams({departmentId:row.id,page:1,pageSize:5});const response=await window.ACEAuth.request('/v1/users?'+params);if(!current()||token!==memberVersion||state.selected!==row.id)return;const users=response.items||response;const total=response.total??users.length;
    $('peopleMemberCount').textContent=String(total);
    box.innerHTML=users.length?'<ul class="people-member-preview">'+users.map(user=>'<li>'+avatar(user)+'<div><strong>'+esc(user.full_name||user.email)+'</strong><span>'+esc(roles[user.role]||user.role)+' · '+esc(user.email)+'</span></div></li>').join('')+'</ul>'+(total>users.length?'<p class="people-muted">Showing '+users.length+' of '+total+' people.</p>':''):empty('No people assigned','Edit this department to add employees.');photos(box);
   }catch(error){if(!current()||token!==memberVersion)return;box.innerHTML=empty('People unavailable','The department is still available. Try loading its people again.','<button type="button" class="btn btn-outline btn-sm" id="peopleMembersRetry">Try again</button>');$('peopleMemberCount').textContent='';$('peopleMembersRetry')?.addEventListener('click',()=>members(row));}
  }
  function drawPanel(){
   ++memberVersion;const row=state.rows.find(item=>item.id===state.selected);
   if(!row){panel.innerHTML=empty(department?'Select a department':'Select an archived account',department?'Department details and assignments appear here.':'Account details and recovery options appear here.');return;}
   if(department){
    panel.innerHTML='<header class="people-detail-heading">'+avatar(row,true)+'<div><p class="admin-section-kicker">DEPARTMENT</p><h2>'+esc(row.name)+'</h2><span>Created '+esc(date(row.created_at))+'</span></div><button type="button" class="btn btn-outline btn-sm" id="peopleEditDepartment">'+icon('square-pen')+'Edit</button></header><section class="people-detail-section"><h3>Description</h3><p class="people-description">'+esc(row.description||'No description added.')+'</p></section><section class="people-detail-section"><div class="people-section-heading"><h3>People <span class="access-count" id="peopleMemberCount"><span class="skeleton users-count-skeleton"></span></span></h3></div><div id="peopleDepartmentMembers"><div class="access-client-skeleton" aria-hidden="true"><span class="skeleton"></span><div><span class="skeleton"></span><span class="skeleton"></span></div></div></div></section><footer class="people-detail-footer"><span>Assignments are optional.</span><button type="button" class="btn btn-outline people-danger" id="peopleDeleteDepartment">'+icon('trash')+'Delete department</button></footer>';
    $('peopleEditDepartment').addEventListener('click',event=>openDepartment(row,event.currentTarget));$('peopleDeleteDepartment').addEventListener('click',event=>mutate(row,'department',event.currentTarget));void members(row);
   }else{
    const departmentName=AppState.departments?.find(item=>(item.DepartmentId||item.id)===row.department_id);const name=row.full_name||row.email||'Unnamed account';const restricted=row.is_head_admin&&!AppState.currentUser.IsHeadAdmin;
    panel.innerHTML='<header class="people-detail-heading">'+avatar(row)+'<div><p class="admin-section-kicker">ARCHIVED ACCOUNT</p><h2>'+esc(name)+'</h2><span>'+esc(row.email)+'</span></div><span class="badge">Archived</span></header><section class="people-detail-section"><dl class="people-account-facts"><div><dt>Role</dt><dd>'+esc(row.is_head_admin?'Head administrator':roles[row.role]||row.role)+'</dd></div><div><dt>Department</dt><dd>'+esc(departmentName?.DepartmentName||departmentName?.name||(row.department_id?'Unavailable department':'No department'))+'</dd></div><div><dt>Account created</dt><dd>'+esc(date(row.created_at))+'</dd></div><div><dt>Sign-in access</dt><dd>Blocked</dd></div></dl></section><section class="people-detail-section people-recovery"><span class="people-recovery-icon">'+icon('log-in')+'</span><div><h3>Restore access</h3><p>This account can sign in again after it is restored. Existing attendance and company records stay in place.</p><button type="button" class="btn btn-primary" id="peopleRestore" '+(restricted?'disabled title="Only the head administrator can manage this account."':'')+'>'+icon('log-in')+'Restore access</button></div></section><details class="people-permanent-section"><summary>Permanent login removal</summary><p>Remove the Google login permanently. Attendance, remarks, reports and audit history are kept. This cannot be undone.</p><button type="button" class="btn btn-outline people-danger" id="peoplePermanent" '+(restricted?'disabled title="Only the head administrator can manage this account."':'')+'>'+icon('trash')+'Delete Google login</button></details>';
    $('peopleRestore').addEventListener('click',event=>mutate(row,'restore',event.currentTarget));$('peoplePermanent').addEventListener('click',event=>mutate(row,'permanent',event.currentTarget));
   }
   photos(panel);
  }
  async function mutate(row,action,button){
   if(state.busy)return;
   const name=department?row.name:row.full_name||row.email;
   const options=action==='restore'?{title:'Restore access?',message:name+' will be able to sign in again.',confirmLabel:'Restore access'}:action==='permanent'?{title:'Delete Google login?',message:'Remove the login for '+name+' permanently? Company records are kept. This cannot be undone.',confirmLabel:'Delete login',danger:true}:{title:'Delete department?',message:'Delete '+name+'? Existing attendance records are kept.',confirmLabel:'Delete department',danger:true};
   if(!await window.ACEUI.confirm(options)||!current()||state.busy)return;
   state.busy=true;controls();button.disabled=true;button.setAttribute('aria-busy','true');
   try{const path=action==='department'?'/v1/departments/'+row.id:'/v1/users/'+row.id+(action==='restore'?'/restore':'/permanent');await window.ACEAuth.request(path,{method:action==='restore'?'PATCH':'DELETE'});if(!current())return;showToast(action==='restore'?'Account restored.':action==='permanent'?'Google login removed. Company records were kept.':'Department deleted.','success');state.busy=false;state.selected='';await load();}
   catch(error){if(current()){showToast(error.message||'Could not save the change.','error');button.disabled=false;button.removeAttribute('aria-busy');}}finally{state.busy=false;if(current())controls();}
  }
  function load(){
   if(!current())return Promise.resolve();const params=new URLSearchParams({page:state.page,pageSize:state.size});if(state.q)params.set('q',state.q);if(!department){params.set('removed','true');if(state.role)params.set('role',state.role);}
   const path=(department?'/v1/departments':'/v1/users')+'?'+params;
   if(inflight&&inflightKey===path&&inflightVersion===version)return inflight;
   const token=++version;inflightVersion=token;inflightKey=path;if(!state.loaded){list.innerHTML='<div class="access-client-skeleton" aria-hidden="true"><span class="skeleton"></span><div><span class="skeleton"></span><span class="skeleton"></span></div></div>'.repeat(4);panel.innerHTML='<div class="access-editor-placeholder" aria-hidden="true"><span class="skeleton"></span><span class="skeleton"></span><div class="access-project-skeletons"><span class="skeleton"></span><span class="skeleton"></span></div></div>';}list.setAttribute('aria-busy','true');$('peopleRefresh').setAttribute('aria-busy','true');message();
   inflight=(async()=>{try{const response=await window.ACEAuth.request(path);if(!current()||token!==version)return;state.rows=response.items||response;state.total=response.total??state.rows.length;state.loaded=true;const pages=Math.max(1,Math.ceil(state.total/state.size));if(state.page>pages){state.page=pages;inflight=null;return load();}if(!state.rows.some(row=>row.id===state.selected))state.selected=state.rows[0]?.id||'';drawList();drawPanel();controls();}
    catch(error){if(!current()||token!==version)return;message(error.message||'Could not load this directory.');if(!state.loaded){$('peopleDirectoryCount').textContent='—';list.innerHTML=empty('Directory unavailable','Try loading it again.','<button type="button" class="btn btn-outline btn-sm" id="peopleRetry">Try again</button>');panel.innerHTML=empty('Details unavailable','Load the directory to see details.');$('peopleRetry')?.addEventListener('click',()=>load());}}
    finally{if(current()&&token===version){inflight=null;list.setAttribute('aria-busy','false');$('peopleRefresh').removeAttribute('aria-busy');controls();}}})();return inflight;
  }
  root._peopleDirectory={load};
  search.addEventListener('input',()=>{state.q=search.value.trim();state.page=1;++version;clearTimeout(timer);timer=setTimeout(()=>load(),250);});
  root.querySelectorAll('[data-archive-role]').forEach(button=>button.addEventListener('click',()=>{if(state.busy)return;state.role=button.dataset.archiveRole;state.page=1;void load();controls();}));
  $('peoplePrevious').addEventListener('click',()=>{if(state.page>1){state.page--;void load();}});$('peopleNext').addEventListener('click',()=>{if(state.page*state.size<state.total){state.page++;void load();}});$('peoplePageSize').addEventListener('change',()=>{state.size=Number($('peoplePageSize').value);state.page=1;void load();});$('peopleRefresh').addEventListener('click',()=>load());
  $('sectionAction')?.addEventListener('click',event=>openDepartment(null,event.currentTarget));
  window.ACEMountRelatedPageTabs?.();await load();
 };
 // Bind controls when authentication finishes, even if a search already has focus.
 // The shared refresher skips focused fields; first mount must not.
 const mountUninitializedDirectory=()=>{const root=document.getElementById('peopleDirectoryWorkspace');if(root&&!root._peopleDirectory)void window.mountPeopleDirectories();};
 window.addEventListener('ace:verified-profile-ready',mountUninitializedDirectory);
 window.addEventListener('ace:route-ready',mountUninitializedDirectory);
 window.addEventListener('ace:live-data',event=>{mountUninitializedDirectory();if(!event.detail?.background&&!document.body.dataset.adminView&&!document.querySelector('.modal.active'))void window.mountPeopleDirectories();});
 document.addEventListener('DOMContentLoaded',()=>void window.mountPeopleDirectories());
})();
