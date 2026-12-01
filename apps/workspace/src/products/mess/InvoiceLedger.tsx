import TelegramInvoiceShare from './TelegramInvoiceShare'
/** Separate the bill, fee reductions, received money and member liability. Codex, 2026-10-07. */
export interface CreditInvoice {
  id:string;mess_id:string;subscriber_name?:string;billedPaise:number|null;paidPaise:number|null;creditPaise:number|null;
  returnedPaise?:number|null;reservedPaise?:number|null;netBilledPaise:number|null;remainingPaise:number|null;memberCreditPaise:number|null;balanceReviewRequired:boolean;
  member_fixed_contracts?:{id:string;member_contract_cancellations?:{effective_on:string}|{effective_on:string}[]|null}|null;
  member_invoice_credit_notes?:{id:string;amount_paise:number|string;reason:string;created_at:string;actor_id:string}[];
}
/** Existing storage status is not proof of adjusted settlement or returned funds. */
/** Show the arithmetic and immutable decisions; never label a credit note as cash or bank evidence. */
export default function InvoiceLedger({invoice}:{invoice:CreditInvoice}) {
  if(invoice.balanceReviewRequired||invoice.billedPaise==null||invoice.paidPaise==null||invoice.creditPaise==null||invoice.netBilledPaise==null||invoice.memberCreditPaise==null)return <p role="alert">Balance needs review. Do not collect or adjust this bill yet.</p>
  return <details><summary>Bill and adjustments</summary>
    <p>Original fee ₹{(invoice.billedPaise/100).toFixed(2)} − credit notes ₹{(invoice.creditPaise/100).toFixed(2)} = adjusted charge ₹{(invoice.netBilledPaise/100).toFixed(2)}.</p>
    <p>Received ₹{(invoice.paidPaise/100).toFixed(2)}. Owed back to member ₹{(invoice.memberCreditPaise/100).toFixed(2)}.</p>
    <p>Returned — staff recorded: {invoice.returnedPaise==null?'Review refund records':`₹${(invoice.returnedPaise/100).toFixed(2)}`}. Reserved for return: {invoice.reservedPaise==null?'Review refund records':`₹${(invoice.reservedPaise/100).toFixed(2)}`}. Bank/provider confirmation is not implied.</p>
    <ul>{(invoice.member_invoice_credit_notes??[]).map(note=><li key={note.id}>Credit note {note.id}: ₹{(Number(note.amount_paise)/100).toFixed(2)} · {note.reason} · {note.created_at} · owner {note.actor_id}</li>)}</ul>
    <p>Credit notes reduce the fee, not the original receipt. Use Refund review to inspect requests, reservations and recorded returns.</p>
    <TelegramInvoiceShare invoice={invoice}/>
  </details>
}
