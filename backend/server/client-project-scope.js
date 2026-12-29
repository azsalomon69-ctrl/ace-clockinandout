const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const unavailable=()=>Object.assign(new Error('Project access could not be verified. Please refresh and try again.'),{status:503,expose:true});
const denied=()=>Object.assign(new Error('You can only view projects assigned to your account.'),{status:403,expose:true});

// Read current grants on every request; never accept a client-supplied actor or
// use a cached/global project directory as an authorization source.
export async function assignedClientProjects(db,profile){
 if(!uuid(profile?.id)||!['CLIENT','USER'].includes(profile.role)||profile.status!=='ACTIVE'||profile.permanently_deleted_at)throw denied();
 let result;
 try{result=await db.from('client_project_access')
  .select('user_id,project_id,access_level,revoked_at,projects(id,name,is_active,status,start_date,end_date,color)')
  .eq('user_id',profile.id).is('revoked_at',null);
 }catch{throw unavailable();}
 if(result?.error||!Array.isArray(result?.data))throw unavailable();
 const projects=new Map();
 for(const grant of result.data){
  const project=grant.projects;
  if(grant.user_id?.toLowerCase()!==profile.id.toLowerCase()||grant.revoked_at!==null||!uuid(project?.id)||project.id!==grant.project_id)continue;
  projects.set(project.id,{id:project.id,name:project.name,is_active:project.is_active,status:project.status,start_date:project.start_date,end_date:project.end_date,color:project.color,access_level:grant.access_level==='VIEW_PLAN'?'VIEW_PLAN':'VIEW'});
 }
 return [...projects.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
}

export async function clientProjectIds(db,profile,requested){
 const allowed=(await assignedClientProjects(db,profile)).map(project=>project.id);
 if(requested==null)return allowed;
 if(!Array.isArray(requested)||requested.some(id=>!uuid(id)||!allowed.includes(id.toLowerCase())))throw denied();
 return [...new Set(requested.map(id=>id.toLowerCase()))];
}
