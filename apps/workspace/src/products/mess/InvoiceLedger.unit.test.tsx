import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import InvoiceLedger, { type CreditInvoice } from './InvoiceLedger'

const invoice: CreditInvoice = {
  id: '10000000-0000-4000-8000-000000000001', mess_id: '10000000-0000-4000-8000-000000000002',
  billedPaise: 10000, paidPaise: 10000, creditPaise: 4000, netBilledPaise: 6000,
  remainingPaise: 0, memberCreditPaise: 0, returnedPaise: 4000, reservedPaise: 0, balanceReviewRequired: false,
}
it('renders original receipts separately from completed returns and remaining liability', () => {
  const html = renderToStaticMarkup(createElement(InvoiceLedger, { invoice }))
  for (const text of ['Original fee ₹100.00', 'adjusted charge ₹60.00', 'Received ₹100.00',
    'Owed back to member ₹0.00', 'Returned — staff recorded: ₹40.00', 'Reserved for return: ₹0.00']) expect(html).toContain(text)
  expect(html).not.toContain('no refund recorded')
  expect(html).not.toContain('Refund recording is not available')
})
it('does not invent zero returned amounts when refund totals are missing', () => {
  const html = renderToStaticMarkup(createElement(InvoiceLedger, { invoice: { ...invoice, returnedPaise: undefined, reservedPaise: undefined } }))
  expect(html).toContain('Returned — staff recorded: Review refund records')
  expect(html).toContain('Reserved for return: Review refund records')
})
it('shows a pending reservation without presenting it as returned money', () => {
  const html = renderToStaticMarkup(createElement(InvoiceLedger, { invoice: { ...invoice, memberCreditPaise: 4000, returnedPaise: 0, reservedPaise: 4000 } }))
  expect(html).toContain('Owed back to member ₹40.00')
  expect(html).toContain('Returned — staff recorded: ₹0.00')
  expect(html).toContain('Reserved for return: ₹40.00')
})
