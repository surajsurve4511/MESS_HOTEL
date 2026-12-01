import {mealSessionSchema,mealSessionsSchema,mealRedemptionSchema,mealParticipationSchema} from '@hospitalityos/contracts/fixed-pilot';
/** Staff-assisted fixed meal sessions and consumption. Codex, 2026-10-16. */
import {Router} from 'express';
import {z} from 'zod';
import db from '../../platform/data/supabase.js';
import {validate} from '../../platform/security/validate.js';
import {logger} from '../../platform/observability/logger.js';
const router=Router();
const uuid=z.uuid();
const scope={messId:uuid};
const day={...scope,date:z.iso.date()};
const session={...scope,sessionId:uuid};
const conflicts={
 SESSION_TERMS_CONFLICT:'This meal already has a different schedule. Refresh its saved times.',
 SESSION_WINDOW_CLOSED:'This meal is outside its service window or has been closed.',
 SESSION_CUTOFF_PENDING:'Preparation cutoff has not passed. Wait until cutoff before closing.',
 FIXED_ENTITLEMENT_REQUIRED:'No funded, uncancelled contract covers this member, meal and date.',
 EXISTING_ATTENDANCE_REVIEW_REQUIRED:'Earlier attendance already exists. Review that history before serving again.',
 IDEMPOTENCY_CONFLICT:'This request key belongs to different terms. Review the saved request.',
 MEMBER_SKIPPED_SESSION:'This member has skipped this meal. Record participation before cutoff to restore the place.',
 SESSION_CUTOFF_PASSED:'Cutoff has passed. Participation can no longer change preparation quantity.',
 MEAL_ALREADY_REDEEMED:'This meal was already served. A skip cannot undo consumption.',
 LATE_ADMISSION_REASON_REQUIRED:'Record a reason for admitting this member outside the preparation roster.',
 LATE_CAPACITY_EXHAUSTED:'No configured extra meal places remain. Do not serve another outside-roster meal.',
};
/** Unknown commit outcomes require the caller to retain the request key. */
export async function mealRpc(req,res,name,args) {
    try {
        const {data,error}=await db.rpc(name,{p_org:req.user.org_id,p_actor:req.user.id,...args});
        const schema={read_fixed_meal_sessions:mealSessionsSchema,configure_fixed_meal_session:mealSessionSchema,close_fixed_meal_session:mealSessionSchema,redeem_fixed_member_meal:mealRedemptionSchema,set_fixed_meal_participation:mealParticipationSchema}[name];
        const parsed=schema.safeParse(data);
        if(!error&&!parsed.success&&name!=='read_fixed_meal_sessions') {
            logger.error({event:'POST_COMMIT_VALIDATION_FAILED',priority:'critical',operation:name},'Committed meal receipt requires schema review');
            return res.json({data,error:null,warning:'COMMITTED_RECEIPT_SCHEMA_MISMATCH'});
        }
        const scoped=parsed.success && (name==='read_fixed_meal_sessions'
            ? parsed.data.every(row=>row.org_id===req.user.org_id&&row.mess_id===args.p_mess&&row.service_date===args.p_date)
            : name==='redeem_fixed_member_meal' ? parsed.data.sessionId===args.p_session&&parsed.data.subscriberId===args.p_subscriber
            : name==='set_fixed_meal_participation' ? parsed.data.session_id===args.p_session&&parsed.data.subscriber_id===args.p_subscriber
            : parsed.data.org_id===req.user.org_id&&parsed.data.mess_id===args.p_mess);
        if(!error&&scoped)return res.json({data:parsed.data,error:null});
        const code=error?.message;
        if(Object.hasOwn(conflicts,code))return res.status(409).json({error:conflicts[code],code});
        if(code==='MEAL_ACCESS_DENIED')return res.status(403).json({error:'Location role required.',code});
        if(code==='SESSION_NOT_FOUND')return res.status(404).json({error:'Session not found.',code});
        if(code==='PRODUCT_INACTIVE')return res.status(402).json({error:'Active MessMaster access required.',code});
        if(code==='MEAL_LOCATION_UNAVAILABLE')return res.status(409).json({error:'Location is unavailable for meal service.',code});
        if(code==='SESSION_INPUT_INVALID')return res.status(400).json({error:'Review session dates and times.',code});
    } catch { /* A retry must preserve its key after a transport failure. */ }
    logger.warn({event:'FIXED_MEAL_UNVERIFIED'},'Meal operation unavailable');
    return res.status(503).json({error:'Outcome unavailable. Retry the same request.',code:'FIXED_MEAL_UNVERIFIED'});
}
router.get('/',validate({query:z.object(day).strict()}),(req,res)=>mealRpc(req,res,'read_fixed_meal_sessions',{p_mess:req.query.messId,p_date:req.query.date}));
router.post('/',validate({body:z.object({...day,mealType:z.enum(['breakfast','lunch','snacks','dinner']),opensAt:z.iso.datetime({offset:true}),cutoffAt:z.iso.datetime({offset:true}),closesAt:z.iso.datetime({offset:true}),lateCapacity:z.number().int().min(0).max(100000).default(0)}).strict()}),
 (req,res)=>mealRpc(req,res,'configure_fixed_meal_session',{p_mess:req.body.messId,p_date:req.body.date,p_meal:req.body.mealType,p_open:req.body.opensAt,p_cutoff:req.body.cutoffAt,p_close:req.body.closesAt,p_late_capacity:req.body.lateCapacity}));
router.post('/close',validate({body:z.object(session).strict()}),(req,res)=>mealRpc(req,res,'close_fixed_meal_session',{p_mess:req.body.messId,p_session:req.body.sessionId}));
router.post('/redemptions',validate({body:z.object({...session,subscriberId:uuid,key:uuid,lateReason:z.string().trim().min(5).max(500).nullable().default(null)}).strict()}),
 (req,res)=>mealRpc(req,res,'redeem_fixed_member_meal',{p_mess:req.body.messId,p_session:req.body.sessionId,p_subscriber:req.body.subscriberId,p_key:req.body.key,p_late_reason:req.body.lateReason}));
router.post('/participation',validate({body:z.object({...session,subscriberId:uuid,key:uuid,participating:z.boolean()}).strict()}),
 (req,res)=>mealRpc(req,res,'set_fixed_meal_participation',{p_mess:req.body.messId,p_session:req.body.sessionId,p_subscriber:req.body.subscriberId,p_key:req.body.key,p_participating:req.body.participating}));
export default router;
