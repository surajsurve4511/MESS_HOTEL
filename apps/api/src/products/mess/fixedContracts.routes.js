/** Transactional new fixed-period membership API. Author: Codex, 2026-10-05. */
import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import {validate} from '../../platform/security/validate.js';
import {fixedContractInputSchema,fixedRenewalInputSchema,fixedContractReceiptSchema} from '@hospitalityos/contracts/fixed-contracts';
import {cancellationInputSchema} from '@hospitalityos/contracts/cancellations';
import {cancelFixedContract} from './cancellations.js';
import {creditNoteInputSchema} from '@hospitalityos/contracts/credit-notes';
import {issueCreditNote} from './creditNotes.js';
import {requireRecentMfa} from '../../platform/security/recentMfa.js';
import {requireProductOwner, requireProduct} from '../../platform/subscriptions/products.js';
import {logger} from '../../platform/observability/logger.js';
const router=express.Router();
const rejected={PLAN_CHANGED:'The plan changed. Review its current terms before submitting again.',
    FIXED_PLAN_REQUIRED:'Choose a fixed-fee plan without automatic absence credits or per-meal billing.',
    LOCATION_NOT_ACTIVE:'New contracts require an active location.',CONTRACT_INPUT_INVALID:'Review the contract fields.',
    CONTRACT_PERIOD_OVERLAP:'Renewal must start after the last purchased period ends. Refresh the member history.',
    RENEWAL_MEMBER_REQUIRED:'Renewal requires an existing fixed-period member at this location. Legacy conversion is not supported.'};
/** Only known rolled-back requests permit correction; unknown outcomes retain the request key. */
function failure(res,code) {
    if(Object.hasOwn(rejected,code))return res.status(409).json({data:null,error:rejected[code],code,outcome:'not_created'});
    if(code==='IDEMPOTENCY_CONFLICT')return res.status(409).json({data:null,error:'Retry key already used with different terms.',code});
    if(code==='CONTRACT_ACCESS_DENIED')return res.status(403).json({data:null,error:'Manager access at this location is required.',code});
    if(code==='PRODUCT_INACTIVE' || code==='PRODUCT_EXPIRED')return res.status(402).json({data:null,error:'Active MessMaster access required.',code});
    return res.status(503).json({data:null,error:'Contract outcome unknown. Retry the same saved request.',code:'CONTRACT_UNVERIFIED'});
}
/** Create profile, member, frozen contract and bill together; no legacy fallback. */
export async function createFixedContract(req,res) {
    try {
        const {data,error}=await supabaseAdmin.rpc('create_fixed_member_contract',{p_org:req.user.org_id,p_actor:req.user.id,p_input:req.body});
        if(error)return failure(res,error.message);
        const result=fixedContractReceiptSchema.safeParse(data);
        if(!result.success) {
            logger.error({event:'POST_COMMIT_VALIDATION_FAILED',priority:'critical',operation:'create_fixed_member_contract'},'Committed contract receipt requires schema review');
            return res.json({data,error:null,warning:'COMMITTED_RECEIPT_SCHEMA_MISMATCH'});
        }
        if( (req.body.subscriberId && result.data.subscriberId!==req.body.subscriberId)
            || result.data.key!==req.body.key || result.data.pricePaise!==req.body.expectedTerms.pricePaise
            || result.data.startsOn!==req.body.startsOn || result.data.endsOn!==req.body.endsOn
            || result.data.planName!==req.body.expectedTerms.name || JSON.stringify(result.data.meals)!==JSON.stringify(req.body.expectedTerms.meals)
            || result.data.creditApproved!==(req.body.creditReason!==null))return failure(res,'CONTRACT_UNVERIFIED');
        return res.json({data:result.data,error:null});
    } catch {return failure(res,'CONTRACT_UNVERIFIED');}
}
router.post('/', requireProduct('mess'), validate({body:fixedContractInputSchema}), createFixedContract);
router.post('/renewals', requireProduct('mess'), validate({body:fixedRenewalInputSchema}), createFixedContract);
router.post('/cancellations',requireProductOwner,requireRecentMfa,validate({body:cancellationInputSchema}),cancelFixedContract);
router.post('/credit-notes',requireProductOwner,requireRecentMfa,validate({body:creditNoteInputSchema}),issueCreditNote);
export default router;
