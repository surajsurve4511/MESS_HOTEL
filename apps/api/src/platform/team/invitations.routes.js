/** Confirmed-user invitation acceptance, independent of profile auto-provisioning. Codex, 2026-10-02. */
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../security/validate.js';
import { requireConfirmedIdentity,invitationHash } from './invitations.js';
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';

const router=Router();
router.post('/accept',requireConfirmedIdentity,validate({body:z.object({token:z.string().regex(/^[a-f0-9]{64}$/)}).strict()}),async(req,res)=>{
    try {
        const {data,error}=await supabaseAdmin.rpc('accept_staff_invitation',{p_hash:invitationHash(req.body.token),p_auth_user:req.invitedIdentity});
        if(error) {
            const messages={ INVITED_EMAIL_REQUIRED:'Sign in with the confirmed email the owner invited',INVITATION_INVALID:'Invitation expired, revoked or unavailable',
                ACCOUNT_ALREADY_ATTACHED:'This account already belongs to another business. Contact the owner.',DIRECTORY_IDENTITY_CONFLICT:'An older directory record uses this email. Contact the owner to reconcile it.' };
            const match=Object.entries(messages).find(([code])=>error.message?.includes(code));
            if(match) return res.status(409).json({error:match[1]});
            throw error;
        }
        res.set('Cache-Control','no-store').json(data);
    } catch {
        logger.error({category:'INVITATION_UNAVAILABLE'},'Staff activation failed');
        res.status(503).json({error:'Staff activation is unavailable. Please retry later.'});
    }
});
export default router;
