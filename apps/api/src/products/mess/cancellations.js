/** Owner-only cancellation boundary; PostgreSQL is authority for identity, dates and history. Codex, 2026-10-06. */
import supabaseAdmin from '../../platform/data/supabase.js';
import {cancellationReceiptSchema,cancellationMatches} from '@hospitalityos/contracts/cancellations';
import {logger} from '../../platform/observability/logger.js';
const rejected={CANCELLATION_INPUT_INVALID:'Review the cancellation fields.',
    CANCELLATION_DATE_INVALID:'Choose today or a future date inside the purchased period (India time).',
    CANCELLATION_ATTENDANCE_CONFLICT:'Attendance already exists on or after that date. Choose a later date; history cannot be erased.',
    CONTRACT_ALREADY_CANCELLED:'This contract already has a cancellation. Refresh its history.',
    CANCELLATION_LOCATION_UNAVAILABLE:'Cancellation requires an active or closing location.'};
/** Only explicit transaction rollback permits editing a saved request. */
function failure(res,code) {
    if(Object.hasOwn(rejected,code))return res.status(409).json({data:null,error:rejected[code],code,outcome:'not_cancelled'});
    if(code==='CANCELLATION_ACCESS_DENIED')return res.status(403).json({data:null,error:'Only the business owner may cancel this contract.',code});
    if(code==='PRODUCT_INACTIVE')return res.status(402).json({data:null,error:'Active MessMaster access required.',code});
    if(code==='IDEMPOTENCY_CONFLICT')return res.status(409).json({data:null,error:'Retry key belongs to another decision. Reconcile the original request.',code});
    logger.warn({event:'CANCELLATION_UNVERIFIED'},'Cancellation outcome unavailable');
    return res.status(503).json({data:null,error:'Cancellation outcome unknown. Retry the same saved request.',code:'CANCELLATION_UNVERIFIED'});
}
/** Append the service decision without changing the contract, bill, collections or other periods. */
export async function cancelFixedContract(req,res) {
    try {
        const {data,error}=await supabaseAdmin.rpc('cancel_fixed_member_contract',{p_org:req.user.org_id,p_actor:req.user.id,p_input:req.body});
        if(error)return failure(res,error.message);
        const result=cancellationReceiptSchema.safeParse(data);
        if(!result.success || !cancellationMatches(result.data,req.body,req.user.id))return failure(res,'CANCELLATION_UNVERIFIED');
        return res.json({data:result.data,error:null});
    }catch{return failure(res,'CANCELLATION_UNVERIFIED');}
}
