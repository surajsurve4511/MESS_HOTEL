/** Durable leased webhook replay; provider verification precedes atomic DB completion. Codex, 2026-10-16. */
import db from '../data/supabase.js';
import {logger} from '../observability/logger.js';
let running=false;
/** A lost lease or process restart leaves an event eligible for replay. */
export async function drainPaymentInbox(verify) {
    if(running)return true;
    running=true;
    try {
        const {data,error}=await db.rpc('claim_payment_webhooks');
        if(error)throw error;
        const groups=new Map();
        for(const row of data??[]) {
            let event;
            try { event=JSON.parse(row.raw_payload); } catch { /* Saved malformed payload still follows retry policy. */ }
            const key=event?.payload?.subscription?.entity?.id ?? row.id;
            const group=groups.get(key) ?? [];
            group.push({row,time:Number(event?.created_at) || Date.parse(row.created_at)});
            groups.set(key,group);
        }
        const outcomes=await Promise.all([...groups.values()].map(async group=>{
            group.sort((a,b)=>a.time-b.time || Date.parse(a.row.created_at)-Date.parse(b.row.created_at) || a.row.id.localeCompare(b.row.id));
            let success=true;
            for(const {row} of group) {
                if(!await processEvent(row,verify))success=false;
            }
            return success;
        }));
        return outcomes.every(Boolean);
    } catch {
        logger.error({event:'PAYMENT_INBOX_UNAVAILABLE'},'Payment inbox replay unavailable');
        return false;
    } finally { running=false; }
}
/** Failure logs contain no signed body, customer details or provider exceptions. */
async function processEvent(row,verify) {
    try {
        const verified=await verify(JSON.parse(row.raw_payload));
        const {error}=await db.rpc('complete_payment_webhook',{p_id:row.id,p_lease:row.lease_token,p_verified:verified});
        if(error)throw error;
        return true;
    } catch {
        const {error}=await db.rpc('fail_payment_webhook',{p_id:row.id,p_lease:row.lease_token});
        logger.error({event:'PAYMENT_WEBHOOK_RETRY',attempt:row.attempts,retrySaved:!error},'Payment event requires retry or operator reconciliation');
        return false;
    }
}
/** Run in every API instance; SKIP LOCKED and fencing prevent overlapping application. */
export function startPaymentInboxWorker(verify) {
    void drainPaymentInbox(verify);
    const timer=setInterval(()=>void drainPaymentInbox(verify),15000);
    timer.unref();
    return ()=>clearInterval(timer);
}
