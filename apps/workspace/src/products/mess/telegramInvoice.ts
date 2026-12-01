/** Prepare a minimal, user-reviewed Telegram message; never send it. Codex, 2026-10-16. */
import { z } from 'zod';
const summary = z.object({ id: z.uuid(), balanceReviewRequired: z.literal(false),
    netBilledPaise: z.number().int().nonnegative().safe(), paidPaise: z.number().int().nonnegative().safe(),
    remainingPaise: z.number().int().nonnegative().safe(), memberCreditPaise: z.number().int().nonnegative().safe() });

/** Return a share URL only for reviewed balances and a credential-free workspace origin. */
export function telegramInvoiceShare(value: unknown, origin: string): string | null {
    const parsed = summary.safeParse(value);
    if (!parsed.success) return null;
    let base: URL;
    try { base = new URL(origin); } catch { return null; }
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) return null;
    const invoice = parsed.data;
    const text = `HospitalityOS invoice reference: ${invoice.id}\nAdjusted charge: INR ${(invoice.netBilledPaise / 100).toFixed(2)}\nRecorded receipts: INR ${(invoice.paidPaise / 100).toFixed(2)}\nBalance due: INR ${(invoice.remainingPaise / 100).toFixed(2)}\nOwed back: INR ${(invoice.memberCreditPaise / 100).toFixed(2)}\nStaff-recorded summary only; not a payment link, bank confirmation or refund receipt. Contact your merchant about the invoice.`;
    const share = new URL('https://t.me/share/url');
    share.searchParams.set('url', base.origin);
    share.searchParams.set('text', text);
    return share.href;
}
