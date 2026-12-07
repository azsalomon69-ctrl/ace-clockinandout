import rateLimit from 'express-rate-limit';

// No account activation, role updates, invitation extension or new invitation.
export function registerInvitationResendRoutes(app, {db, authenticate, adminOnly, query, fail, sendInvitationEmail, invitationMailIssue}) {
  const perAdmin = rateLimit({windowMs:15*60*1000,limit:10,keyGenerator:req=>req.profile.id,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many resend requests. Please wait 15 minutes and try again.'}});
  const perInvitation = rateLimit({windowMs:60*1000,limit:1,keyGenerator:req=>req.params.id.toLowerCase(),standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Please wait one minute before resending this invitation email.'}});
  const validId=(req,res,next)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)?next():fail(res,400,'Choose a valid invitation.');
  app.post('/v1/invitations/:id/resend',authenticate,adminOnly,validId,perAdmin,perInvitation,async(req,res,next)=>{try{
    const invitation=await query(db.from('invitations').select('*').eq('id',req.params.id).maybeSingle());
    if(!invitation)return fail(res,404,'Invitation not found.');
    if(!['PENDING','ACCEPTED'].includes(invitation.status)||invitation.status==='PENDING'&&(!Number.isFinite(Date.parse(invitation.expires_at))||Date.parse(invitation.expires_at)<=Date.now()))return fail(res,409,'This invitation has expired or is no longer active. Create a new invitation instead.');
    const profile=await query(db.from('profiles').select('id,role,status,permanently_deleted_at').eq('email',invitation.email).maybeSingle());
    if(profile&&(profile.permanently_deleted_at||profile.status==='DENIED'||profile.role!==invitation.role)||invitation.status==='ACCEPTED'&&(!profile||profile.status!=='ACTIVE'))return fail(res,409,'Account access has changed. Review the account before sending another invitation.');
    // Write the attempt before the external send. Never retry mail automatically.
    await query(db.from('audit_logs').insert({user_id:req.profile.id,action:'RESEND_INVITATION_EMAIL',entity_type:'INVITATION',entity_id:invitation.id,description:'Requested invitation email resend',request_id:req.requestId}).select('id').single());
    let emailSent=false,emailIssue=null;
    try{emailSent=await sendInvitationEmail({email:invitation.email,role:invitation.role,invitedBy:req.profile.full_name||req.profile.email});}
    catch(error){console.error('Invitation email resend failed:',error.message);emailIssue=invitationMailIssue(error);}
    res.set('Cache-Control','no-store').json({id:invitation.id,email:invitation.email,email_sent:emailSent,email_issue:emailSent?null:(emailIssue||invitationMailIssue()),retry_after_seconds:60});
  }catch(error){next(error);}});
}
