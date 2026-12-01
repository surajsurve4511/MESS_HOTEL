/** Date-specific fixed entitlement; subscriber status is not proof a period was paid. Codex, 2026-10-05. */
export const fixedContractSelection='member_fixed_contracts(id,invoice_id,plan_name,price_paise,meals,starts_on,ends_on,policy_version,credit_reason,credit_approved_by,invoices(status),member_contract_cancellations(effective_on,reason,created_at,actor_id))';
/** Service stops on the first excluded date; funding never overrides a cancellation. */
export function contractCancelled(contract,date) {
    const raw=contract.member_contract_cancellations;
    const rows=Array.isArray(raw)?raw:raw?[raw]:[];
    return rows.some(row=>!row?.effective_on || row.effective_on<=date);
}
/** Normalize PostgREST's old one-to-one and new one-to-many relation without mutating input. */
export function fixedHistory(subscriber) {
    const raw=subscriber.member_fixed_contracts;
    const rows=Array.isArray(raw)?raw:raw?[raw]:[];
    return rows.filter(row=>row && typeof row.starts_on==='string' && typeof row.ends_on==='string')
        .slice().sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
}
/** True only for this contract's explicit credit approval or its own settled bill. */
export function contractFunded(contract) {return Boolean(contract.credit_approved_by) || contract.invoices?.status==='paid';}
/** Resolve allowed windows for the requested date, or null. Never borrow another period's funding. */
export function serviceEntitlement(subscriber,date) {
    if(subscriber.billing_mode==='fixed_period_v1') {
        const matches=fixedHistory(subscriber).filter(contract=>contract.starts_on<=date && date<=contract.ends_on);
        if(matches.length!==1 || contractCancelled(matches[0],date) || !contractFunded(matches[0]) || !Array.isArray(matches[0].meals))return null;
        return {name:matches[0].plan_name,meals:matches[0].meals};
    }
    if(subscriber.status!=='active' || !subscriber.start_date || date<subscriber.start_date || (subscriber.end_date && date>subscriber.end_date))return null;
    return {name:subscriber.subscription_plans?.name,meals:subscriber.subscription_plans?.meals_included??[]};
}
/** Display a current/upcoming/latest contract separately from today's eligible-access status. */
export function fixedSummary(subscriber,date) {
    const history=fixedHistory(subscriber);
    const current=history.find(contract=>contract.starts_on<=date && date<=contract.ends_on);
    const upcoming=history.find(contract=>contract.starts_on>date);
    const selected=current??upcoming??history.at(-1);
    const status=current?(contractCancelled(current,date)?'cancelled':serviceEntitlement(subscriber,date)?'active':'awaiting_payment'):upcoming?'scheduled':history.length?'expired':'unavailable';
    return {contracts:history,selected,status,last_contract_end:history.at(-1)?.ends_on??null};
}
