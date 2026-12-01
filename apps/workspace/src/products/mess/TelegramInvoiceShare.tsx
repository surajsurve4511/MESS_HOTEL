/** Deliberate, minimal invoice sharing with recipient review. Codex, 2026-10-16. */
import { telegramInvoiceShare } from './telegramInvoice';
import type { CreditInvoice } from './InvoiceLedger';

/** Open Telegram for the operator to review the recipient and content; never report delivery. */
export default function TelegramInvoiceShare({ invoice }: { invoice: CreditInvoice }) {
    const href = telegramInvoiceShare(invoice, typeof window === 'undefined' ? 'https://synthetic.invalid' : window.location.origin);
    if (!href) return null;
    return <div><button type="button" className="btn-secondary" onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}>Review summary in Telegram</button>
        <p>Check the recipient and text before sending. This summary contains amounts and an invoice reference, not a private invoice link or payment request.</p></div>;
}
