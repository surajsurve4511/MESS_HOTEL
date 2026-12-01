/** Atomic manual member collections; no legacy insert fallback. Codex, 2026-10-03. */
import supabaseAdmin from '../../platform/data/supabase.js';
import { collectionInputSchema,collectionReceiptSchema,rupeesToPaise } from '@hospitalityos/contracts/collections';
import { logger } from '../../platform/observability/logger.js';
import {adjustedInvoiceBalance} from '@hospitalityos/contracts/credit-notes';
import {refundInvoiceBalance} from '@hospitalityos/contracts/member-refunds';
export const collectionInput={body:collectionInputSchema};
const rejected={AMOUNT_EXCEEDS_BALANCE:'Amount exceeds the remaining invoice balance. Refresh the invoice.',
    BALANCE_REVIEW_REQUIRED:'Existing invoice or receipts require balance review. No new collection was recorded.',
    INVOICE_NOT_COLLECTIBLE:'This invoice is not open for collection.',REFERENCE_REQUIRED:'Enter the payment reference.'};
/** Return only checked receipts; an unknown outcome must be retried with the SAME key. */
export async function recordCollection(req,res) {
    try {
        const body=req.body;
        const {data,error}=await supabaseAdmin.rpc('record_member_collection',{p_org:req.user.org_id,p_actor:req.user.id,
            p_invoice:body.invoiceId,p_key:body.key,p_amount_paise:body.amountPaise,p_method:body.method,p_reference:body.reference});
        const parsed=collectionReceiptSchema.safeParse(data);
        if (!error && parsed.success && parsed.data.invoiceId===body.invoiceId && parsed.data.key===body.key && parsed.data.amountPaise===body.amountPaise) return res.json({data:parsed.data,error:null});
        const code=error?.message;
        if(Object.hasOwn(rejected,code)) return res.status(409).json({error:rejected[code],code,outcome:'not_recorded'});
        if(code==='IDEMPOTENCY_CONFLICT') return res.status(409).json({error:'This retry key belongs to another collection. Review the original request.',code});
        if(code==='COLLECTION_ACCESS_DENIED') return res.status(403).json({error:'Collection permission is required at this location.',code});
        if(code==='INVOICE_NOT_FOUND') return res.status(404).json({error:'Invoice unavailable.',code});
        if(code==='PRODUCT_INACTIVE') return res.status(402).json({error:'Active MessMaster access is required.',code});
    } catch { /* A response may be lost AFTER commit; never invent a fresh retry key. */ }
    logger.warn({event:'COLLECTION_UNVERIFIED'},'Member collection outcome unavailable');
    return res.status(503).json({error:'Collection outcome could not be verified. Retry the same request; do not collect again.',code:'COLLECTION_UNVERIFIED'});
}
/** Derive balances from all receipts, including partial collections; flag legacy inconsistencies. */
export function invoiceBalance(invoice) {
    try {
        const billedPaise=rupeesToPaise(invoice.amount_due);
        const paidPaise=(invoice.payments??[]).reduce((sum,payment)=>{
            const amount=rupeesToPaise(payment.amount);if(amount<=0)throw new Error('Invalid receipt');return sum+amount;
        },0);
        const creditPaise=(invoice.member_invoice_credit_notes??[]).reduce((sum,note)=>{
            const raw=note.amount_paise;
            if(typeof raw!=='number'&&(typeof raw!=='string'||!/^\d+$/.test(raw)))throw Error('Invalid credit note');
            const amount=Number(raw);if(!Number.isSafeInteger(amount)||amount<=0)throw Error('Invalid credit note');return sum+amount;
        },0);
        if(invoice.member_refund_cases===undefined)return {...adjustedInvoiceBalance(billedPaise,paidPaise,creditPaise),balanceReviewRequired:false};
        let returned=0,reserved=0;
        for(const entry of invoice.member_refund_cases) {
            const amount=Number(entry.amount_paise);
            if(!Number.isSafeInteger(amount)||amount<=0||!Array.isArray(entry.member_refund_events)||!entry.member_refund_events.length)throw Error('Invalid refund');
            const events=entry.member_refund_events;
            if(events.some(event=>!Number.isInteger(event.version)||event.version<1)||new Set(events.map(event=>event.version)).size!==events.length)throw Error('Invalid refund versions');
            const latest=events.reduce((previous,event)=>event.version>previous.version?event:previous);
            if(!['requested','approved','rejected','withdrawn','dispatched','returned','failed_reconciled'].includes(latest.state))throw Error('Invalid refund state');
            if(latest.state==='returned')returned+=amount;
            if(['approved','dispatched'].includes(latest.state))reserved+=amount;
        }
        return {...refundInvoiceBalance(billedPaise,paidPaise,creditPaise,returned,reserved),balanceReviewRequired:false};
    } catch { return {billedPaise:null,paidPaise:null,creditPaise:null,netBilledPaise:null,remainingPaise:null,memberCreditPaise:null,balanceReviewRequired:true}; }
}
