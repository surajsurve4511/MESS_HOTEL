import { cancellationOf } from './contractHistory'
/** Purchased history and per-bill funding, not an aggregate member-paid flag. Codex, 2026-10-05. */
interface Cancellation {effective_on:string;reason:string;created_at:string;actor_id:string}
export interface ContractHistoryEntry {id:string;plan_name:string;price_paise:number;starts_on:string;ends_on:string;meals:string[];credit_approved_by:string|null;invoices:{status:string}|null;member_contract_cancellations?:Cancellation|Cancellation[]|null}
/** Normalize the unique relationship for older/newer PostgREST relation encodings. */
/** Display immutable terms for each period. Outstanding balances remain in Dues. */
export default function FixedContractHistory({contracts,onCancel}:{contracts:ContractHistoryEntry[];onCancel?:(contract:ContractHistoryEntry)=>void}) {
  return <details><summary>Purchased contracts ({contracts.length})</summary><ul>
    {contracts.map(contract=><li key={contract.id}>{contract.plan_name} · ₹{(contract.price_paise/100).toFixed(2)} · {contract.starts_on} to {contract.ends_on} (inclusive) · {contract.meals.join(', ')}.
      {' '}{contract.invoices?.status==='paid'?'Fully collected.':cancellationOf(contract)?'Service cancellation recorded; see Dues for the adjusted balance.':contract.credit_approved_by?'Access was approved on credit; see Dues for the current balance.':'Awaiting full collection; no access for this period.'}
      {cancellationOf(contract)&&<p>Cancelled from {cancellationOf(contract)?.effective_on} (first day without service). Reason: {cancellationOf(contract)?.reason}. Cancellation preserves the bill and receipts. See Dues for later fee credits and recorded returns.</p>}
      {onCancel&&<button type="button" className="btn-secondary" onClick={()=>onCancel(contract)}>{cancellationOf(contract)?'Review cancellation':'Cancel service'}</button>}</li>)}
  </ul><p>Terms are locked. Each period has its own bill in Dues.</p></details>
}
