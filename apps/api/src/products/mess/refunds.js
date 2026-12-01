import supabaseAdmin from '../../platform/data/supabase.js';
import { refundReceiptSchema,refundReadSchema,refundMatches,refundAmountsSchema } from '@hospitalityos/contracts/member-refunds';
import { z } from 'zod';
import { logger } from '../../platform/observability/logger.js';
const rejected={REFUND_INPUT_INVALID:'Review the refund fields and evidence.',REFUND_STATE_CONFLICT:'The refund state changed. Refresh and review its history.',
    REFUND_BALANCE_CHANGED:'The balance changed. Refresh and review before approving.',REFUND_EXCEEDS_AVAILABLE:'Amount exceeds available liability-backed funds.',
    REFUND_CANCELLED_CONTRACT_REQUIRED:'This workflow requires an effectively cancelled fixed contract.',BALANCE_REVIEW_REQUIRED:'Existing money records require review.'};
function failure(res,code,write=true) {
    if(Object.hasOwn(rejected,code))return res.status(409).json({error:rejected[code],code,...(write?{outcome:'not_posted'}:{})});
    if(code==='IDEMPOTENCY_CONFLICT')return res.status(409).json({error:'Retry identity belongs to a different refund decision.',code});
    if(code==='REFUND_ACCESS_DENIED')return res.status(403).json({error:'Current refund authority is required at the invoice location.',code});
    if(code==='REFUND_MFA_REQUIRED')return res.status(403).json({error:'Verify owner access again, then retry the original saved decision.',code:'RECENT_MFA_REQUIRED'});
    if(code==='PRODUCT_INACTIVE')return res.status(402).json({error:'Active MessMaster access is required.',code});
    logger.warn({event:'MEMBER_REFUND_UNVERIFIED'},'Member refund outcome unavailable');
    return res.status(503).json({error:write?'Refund outcome is unknown. Retry the saved decision; do not return money again.':'Refund records are unavailable. Verify the refund schema and retry.',code:'REFUND_UNVERIFIED'});
}
export async function transitionRefund(req,res) {
    try {
        const assurance=req.body.action==='request'?null:{actorId:req.user.id,...req.privilegedAuth};
        if(assurance&&req.privilegedAuth) {
            // The member-refund RPC enforces a fixed 900-second assurance window (memberRefunds.js member_refund_authority); mirror it from the verified factor time instead of the general privileged window.
            assurance.expiresAt=new Date(new Date(req.privilegedAuth.verifiedAt).getTime()+900_000);
        }
        const {data,error}=await supabaseAdmin.rpc('transition_member_refund',{p_org:req.user.org_id,p_actor:req.user.id,p_input:req.body,
            p_assurance:assurance});
        if(error)return failure(res,error.message);
        const parsed=refundReceiptSchema.safeParse(data);
        if(!parsed.success) {
            logger.error({event:'POST_COMMIT_VALIDATION_FAILED',priority:'critical',operation:'transition_member_refund'},'Committed refund receipt requires schema review');
            return res.set('Cache-Control','no-store').json({data,error:null,warning:'COMMITTED_RECEIPT_SCHEMA_MISMATCH'});
        }
        if(!refundMatches(parsed.data,req.body,req.user.id))return failure(res,'REFUND_UNVERIFIED');
        res.set('Cache-Control','no-store').json({data:parsed.data,error:null});
    }catch{return failure(res,'REFUND_UNVERIFIED');}
}
export async function readRefunds(req,res) {
    try {
        const {data,error}=await supabaseAdmin.rpc('read_member_refunds',{p_org:req.user.org_id,p_actor:req.user.id,p_invoice:req.params.invoiceId,p_page:req.query.page});
        if(error)return failure(res,error.message,false);
        const parsed=refundReadSchema.safeParse(data);
        if(!parsed.success||parsed.data.invoiceId!==req.params.invoiceId||parsed.data.page!==req.query.page)return failure(res,'REFUND_UNVERIFIED',false);
        res.set('Cache-Control','no-store').json({data:parsed.data,error:null});
    }catch{return failure(res,'REFUND_UNVERIFIED',false);}
}
/** Whole-invoice SQL sums, independent of paginated case/event reads and REST embed limits. */
export async function refundBalances(req,rows) {
    const result=new Map();
    const ids=[...new Set(rows.map(row=>row.id))];
    const schema=z.array(z.object({invoiceId:z.uuid(),amounts:refundAmountsSchema}).strict());
    for(let offset=0;offset<ids.length;offset+=100) {
        const chunk=ids.slice(offset,offset+100);
        const {data,error}=await supabaseAdmin.rpc('read_member_refund_balances',{p_org:req.user.org_id,p_actor:req.user.id,p_invoices:chunk});
        if(error)throw Error('Refund balances unavailable');
        const checked=schema.parse(data);
        if(checked.length!==chunk.length||new Set(checked.map(row=>row.invoiceId)).size!==chunk.length
            ||checked.some(row=>!chunk.includes(row.invoiceId)))throw Error('Refund balance scope mismatch');
        for(const row of checked)result.set(row.invoiceId,row.amounts);
    }
    return result;
}
