import type { CreditInvoice } from './InvoiceLedger'

export function invoiceSettlementLabel(invoice:Pick<CreditInvoice,'balanceReviewRequired'|'remainingPaise'|'memberCreditPaise'|'creditPaise'>) {
  if(invoice.balanceReviewRequired||invoice.remainingPaise==null||invoice.memberCreditPaise==null)return 'Needs review'
  if(invoice.memberCreditPaise>0)return 'Money owed back — not refunded'
  if(invoice.remainingPaise>0)return 'Balance due'
  return (invoice.creditPaise??0)>0?'Settled with credit note':'Fully collected'
}
