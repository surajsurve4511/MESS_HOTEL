/** Owner-only directory and transactional location-role administration. Codex, 2026-10-02. */
import { Router } from 'express';
import { z } from 'zod';
import supabaseAdmin from '../data/supabase.js';
import { requireProductOwner } from '../subscriptions/products.js';
import { validate } from '../security/validate.js';
import { logger } from '../observability/logger.js';
import { invitationHash,invitationToken } from './invitations.js';
import { requireRecentMfa } from '../security/recentMfa.js';

const router=Router();
router.use(requireProductOwner);
router.use(requireRecentMfa);
router.get('/security-status',(req,res)=>res.json({ ...req.privilegedAuth,actorId:req.user.id,organizationId:req.user.org_id }));
async function data(query) { const result=await query;if(result.error) throw result.error;return result.data || []; }
const handle=action=>async(req,res)=>{
    try { await action(req,res); } catch(error) {
        const conflicts={ OWNER_ROLE_PROTECTED:'The account owner role cannot be changed here',MEMBER_NOT_FOUND:'Member not found',
            LOCATION_NOT_FOUND:'Location not found',ROLE_NOT_ALLOWED:'Role is not available for this account',OWNER_REQUIRED:'Only the account owner can assign roles',
            INVITATION_INVALID:'Invitation expired, accepted or unavailable',INVITATION_LIMIT:'Revoke unused invitations before creating more',ACCOUNT_INACTIVE:'The business account is not active',
            TRANSFER_TO_SELF:'You are already the owner of this business',TRANSFER_REQUIRES_ACTIVE_ROLE:'The new owner must have an active staff role at a location',
            ORGANIZATION_NOT_FOUND:'Business not found',OWNER_PROFILE_PROTECTED:'The owner profile cannot be removed while they own the business' };
        const match=Object.entries(conflicts).find(([code])=>error?.message?.includes(code));
        if(match) return res.status(403).json({ error:match[1] });
        logger.error({ category:'TEAM_UNAVAILABLE' },'Team administration failed');
        return res.status(503).json({ error:'Team administration is unavailable. Verify the team migration.' });
    }
};
router.get('/',handle(async(req,res)=>{
    const org=req.user.org_id;
    const [members,locations,ownedRoles,systemRoles,assignments,events]=await Promise.all([
        data(supabaseAdmin.from('profiles').select('id,name,email').eq('org_id',org).order('name').limit(500)),
        data(supabaseAdmin.from('messes').select('id,name').eq('org_id',org).order('name').limit(100)),
        data(supabaseAdmin.from('roles').select('id,name').eq('org_id',org).order('name').limit(100)),
        data(supabaseAdmin.from('roles').select('id,name').is('org_id',null).eq('is_system',true).order('name').limit(100)),
        data(supabaseAdmin.from('user_mess_roles').select('user_id,mess_id,role_id,messes!inner(org_id),profiles!user_id!inner(org_id)')
            .eq('messes.org_id',org).eq('profiles.org_id',org).limit(2000)),
        data(supabaseAdmin.from('team_role_events').select('id,actor_id,subject_id,mess_id,role_id,created_at').eq('org_id',org).order('created_at',{ascending:false}).limit(100)),
    ]);
    const roles=[...ownedRoles,...systemRoles].filter(role=>!['owner','super_admin','superadmin','super admin'].includes(role.name.toLowerCase()));
    res.set('Cache-Control','no-store').json({ members,locations,roles,assignments,events,limits:{ members:500,events:100 } });
}));
router.post('/roles',validate({ body:z.object({ memberId:z.string().uuid(),messId:z.string().uuid(),roleId:z.string().uuid() }).strict() }),handle(async(req,res)=>{
    const {data:result,error}=await supabaseAdmin.rpc('assign_team_role',{ p_org:req.user.org_id,p_actor:req.user.id,
        p_subject:req.body.memberId,p_mess:req.body.messId,p_role:req.body.roleId });
    if(error) throw error;
    res.json(result);
}));
router.get('/invitations',handle(async(req,res)=>{
    const invitations=await data(supabaseAdmin.from('staff_invitations').select('id,email,name,mess_id,role_id,status,expires_at,created_at')
        .eq('org_id',req.user.org_id).order('created_at',{ascending:false}).limit(100));
    res.set('Cache-Control','no-store').json({invitations});
}));
router.post('/invitations',validate({body:z.object({email:z.email().max(254).transform(value=>value.trim().toLowerCase()),name:z.string().trim().min(1).max(100),
    messId:z.string().uuid(),roleId:z.string().uuid()}).strict()}),handle(async(req,res)=>{
    const token=invitationToken();
    const {data:invitation,error}=await supabaseAdmin.rpc('create_staff_invitation',{p_org:req.user.org_id,p_actor:req.user.id,
        p_mess:req.body.messId,p_role:req.body.roleId,p_email:req.body.email,p_name:req.body.name,p_hash:invitationHash(token)});
    if(error?.code==='23505') return res.status(409).json({error:'An invitation is already pending for this email. Revoke it before issuing a new link.'});
    if(error) throw error;
    res.set('Cache-Control','no-store').status(201).json({...invitation,joinPath:`/join#${token}`});
}));
router.post('/invitations/:id/revoke',validate({params:z.object({id:z.string().uuid()}),body:z.object({}).strict()}),handle(async(req,res)=>{
    const {data:result,error}=await supabaseAdmin.rpc('revoke_staff_invitation',{p_org:req.user.org_id,p_actor:req.user.id,p_id:req.params.id});
    if(error) throw error;
    res.json(result);
}));
/** Revoke all roles at a specific location for a staff member. IMP-02 / ACC-05. */
router.post('/roles/revoke',validate({ body:z.object({ memberId:z.string().uuid(),messId:z.string().uuid() }).strict() }),handle(async(req,res)=>{
    const {data:result,error}=await supabaseAdmin.rpc('revoke_team_role',{ p_org:req.user.org_id,p_actor:req.user.id,
        p_subject:req.body.memberId,p_mess:req.body.messId });
    if(error) throw error;
    res.json(result);
}));
/** Transfer business ownership to an existing staff member. IMP-02 / ACC-05 / sole-owner. */
router.post('/transfer-ownership',validate({ body:z.object({ newOwnerId:z.string().uuid() }).strict() }),handle(async(req,res)=>{
    const {data:result,error}=await supabaseAdmin.rpc('transfer_business_ownership',{ p_org:req.user.org_id,p_actor:req.user.id,
        p_new_owner:req.body.newOwnerId });
    if(error) throw error;
    res.json(result);
}));
export default router;
