/** Audited owner fee credits; no direct-write fallback or refund assertion. Codex, 2026-10-07. */
import supabaseAdmin from '../../platform/data/supabase.js';
import {creditNoteReceiptSchema,creditNoteMatches} from '@hospitalityos/contracts/credit-notes';
import {logger} from '../../platform/observability/logger.js';
const rejected={CREDIT_INPUT_INVALID:'Review the credit-note fields.',CREDIT_BALANCE_CHANGED:'The balance changed. Refresh and review before approving a new request.',
    CREDIT_EXCEEDS_BILL:'Credit exceeds the uncredited original fee.',EFFECTIVE_CANCELLATION_REQUIRED:'Cancel service first. Credit notes are available once the cancellation date has arrived (India time).',
    CREDIT_LOCATION_UNAVAILABLE:'An active or closing location is required.',CREDIT_BILL_UNAVAILABLE:'This bill cannot receive a credit note.',
    BALANCE_REVIEW_REQUIRED:'Existing financial records require review before adjustment.'};
/** An explicit rollback can release a saved request; unknown outcomes cannot. */
function failure(res,code) {
    if(Object.hasOwn(rejected,code))return res.status(409).json({data:null,error:rejected[code],code,outcome:'not_issued'});
    if(code==='CREDIT_ACCESS_DENIED')return res.status(403).json({data:null,error:'Only the business owner may credit this bill.',code});
    if(code==='PRODUCT_INACTIVE')return res.status(402).json({data:null,error:'Active MessMaster access required.',code});
    if(code==='IDEMPOTENCY_CONFLICT')return res.status(409).json({data:null,error:'Retry key belongs to another decision. Reconcile the original request.',code});
    logger.warn({event:'CREDIT_NOTE_UNVERIFIED'},'Credit-note outcome unavailable');
    return res.status(503).json({data:null,error:'Credit-note outcome unknown. Retry the same saved request.',code:'CREDIT_NOTE_UNVERIFIED'});
}
/** Authenticate the owner in PostgreSQL and verify the complete approved balance before acknowledging. */
export async function issueCreditNote(req,res) {
    try {
        const {data,error}=await supabaseAdmin.rpc('issue_member_credit_note',{p_org:req.user.org_id,p_actor:req.user.id,p_input:req.body});
        if(error)return failure(res,error.message);
        const parsed=creditNoteReceiptSchema.safeParse(data);
        if(!parsed.success||!creditNoteMatches(parsed.data,req.body,req.user.id))return failure(res,'CREDIT_NOTE_UNVERIFIED');
        return res.json({data:parsed.data,error:null});
    }catch{return failure(res,'CREDIT_NOTE_UNVERIFIED');}
}
