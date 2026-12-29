// Native, searchable multi-selection using ACE's existing shadcn-style controls.
(() => {
 const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function selection(){
  let ids=[];return {values:()=>[...ids].sort(),set(values){ids=[...new Set((values||[]).filter(uuid).map(id=>id.toLowerCase()))].slice(0,100);},toggle(id,checked){if(!uuid(id))return false;id=id.toLowerCase();if(checked&&!ids.includes(id)){if(ids.length>=100)return false;ids.push(id);}if(!checked)ids=ids.filter(value=>value!==id);return true;}};
 }
 function mount({projects,changed,request}){
  const $=id=>document.getElementById(id),field=$('clientEmployeeMulti');if(!field)return null;
  const details=$('clientEmployeesPicker'),summary=$('clientEmployeesLabel'),panel=$('clientEmployeePanel'),search=$('clientEmployeeSearch'),choices=$('clientEmployeeChoices'),message=$('clientEmployeePickerMessage'),selected=$('clientSelectedEmployees');
  const state=selection(),names=new Map();let page=1,total=0,turn=0,timer,rows=[];
  function position(){const rect=summary.getBoundingClientRect(),width=Math.min(360,innerWidth-24);panel.style.width=width+'px';panel.style.left=Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px';panel.style.top=Math.max(12,Math.min(rect.bottom+6,innerHeight-panel.offsetHeight-12))+'px';}
  function close(focus=false){details.open=false;summary.setAttribute('aria-expanded','false');if(panel.matches(':popover-open'))panel.hidePopover();if(focus)summary.focus();}
  function update(){
   const ids=state.values(),labels=ids.map(id=>names.get(id)||'Selected employee');summary.textContent=ids.length===1?labels[0]:ids.length?ids.length+' employees selected':'All employees';summary.title=labels.join(', ')||'All authorized employees';
   $('clientEmployeeSelection').textContent=labels.join(', ');selected.innerHTML=ids.map(id=>'<button type="button" class="btn btn-outline btn-sm" data-remove-employee="'+id+'" aria-label="Remove '+escape(names.get(id)||'selected employee')+'">'+escape(names.get(id)||'Selected employee')+' <span aria-hidden="true">×</span></button>').join('');
  }
  async function load(){
   const current=++turn;message.textContent='Loading employees…';choices.setAttribute('aria-busy','true');choices.innerHTML='';$('clientEmployeesPrevious').disabled=$('clientEmployeesNext').disabled=true;
   try{const data=await request('/v1/client/employees/search',{method:'POST',body:JSON.stringify({projectIds:projects().length?projects():undefined,search:search.value.trim(),page,history:true})});
    if(current!==turn)return;rows=data.items||[];total=Number(data.total)||0;for(const row of rows)if(uuid(row.user_id))names.set(row.user_id.toLowerCase(),row.employee_name||'Employee');
    const ids=state.values();choices.innerHTML=rows.filter(row=>uuid(row.user_id)).map(row=>'<label class="client-employee-choice"><input type="checkbox" value="'+row.user_id+'"'+(ids.includes(row.user_id.toLowerCase())?' checked':'')+'><span>'+escape(row.employee_name||'Employee')+'</span></label>').join('');
    message.textContent=total?((page-1)*25+1)+'–'+Math.min(page*25,total)+' of '+total+' employees':'No matching employees. Try another name.';
    $('clientEmployeesPrevious').disabled=page<=1;$('clientEmployeesNext').disabled=page*25>=total;update();
   }catch(error){if(current===turn)message.textContent=error.message||'Could not load employees. Use Search or Retry.';}
   finally{if(current===turn){choices.setAttribute('aria-busy','false');if(details.open)position();}}
  }
  details.addEventListener('toggle',()=>{summary.setAttribute('aria-expanded',String(details.open));if(details.open){panel.showPopover();position();search.focus();page=1;void load();}else close();});
  panel.addEventListener('toggle',event=>{if(event.newState==='closed')details.open=false;});
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}});
  search.addEventListener('input',()=>{turn++;rows=[];choices.innerHTML='';message.textContent='Searching employees…';clearTimeout(timer);page=1;timer=setTimeout(()=>void load(),250);});
  search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(timer);page=1;void load();}});
  choices.addEventListener('change',event=>{const input=event.target;if(input.type!=='checkbox'||!rows.some(row=>row.user_id===input.value))return;if(!state.toggle(input.value,input.checked)){input.checked=false;message.textContent='Select up to 100 employees.';return;}update();changed();});
  selected.addEventListener('click',event=>{const button=event.target.closest('[data-remove-employee]');if(!button)return;state.toggle(button.dataset.removeEmployee,false);for(const input of choices.querySelectorAll('input'))input.checked=state.values().includes(input.value);update();changed();search.focus();});
  $('clientEmployeesAll').addEventListener('click',()=>{state.set([]);for(const input of choices.querySelectorAll('input'))input.checked=false;update();changed();});
  $('clientEmployeesDone').addEventListener('click',()=>close(true));$('clientEmployeesRetry').addEventListener('click',()=>void load());
  $('clientEmployeesPrevious').addEventListener('click',()=>{if(page>1){page--;void load();}});$('clientEmployeesNext').addEventListener('click',()=>{if(page*25<total){page++;void load();}});
  window.addEventListener('resize',()=>{if(details.open)position();});window.addEventListener('pagehide',()=>{turn++;clearTimeout(timer);close();});
  update();return {values:state.values,set(ids){state.set(ids);update();},names(options){for(const option of options||[])if(uuid(option.id))names.set(option.id.toLowerCase(),option.name||'Employee');update();},reset(){turn++;clearTimeout(timer);state.set([]);names.clear();rows=[];choices.innerHTML='';search.value='';close();update();},close};
 }
 window.ACEClientEmployeePicker=Object.freeze({selection,mount});
})();
