/** Telegram drafts disclose only selected reviewed amounts, never credentials or member details. */
import { expect, it } from 'vitest';
import { telegramInvoiceShare } from './telegramInvoice';
const invoice = { id: '10000000-0000-4000-8000-000000000001', balanceReviewRequired: false, netBilledPaise: 300000,
    paidPaise: 100000, remainingPaise: 200000, memberCreditPaise: 0 };
it('prepares exact paise-derived amounts without including names, phone numbers or private URL fragments', () => {
    const href = telegramInvoiceShare({ ...invoice, subscriber_name: 'Private Name', phone: 'secret-phone' }, 'https://app.test/path?token=secret#guest')!;
    const url = new URL(href); expect(url.origin).toBe('https://t.me'); expect(url.pathname).toBe('/share/url');
    expect(url.searchParams.get('url')).toBe('https://app.test');
    expect(url.searchParams.get('text')).toContain('Balance due: INR 2000.00');
    expect(decodeURIComponent(href)).not.toMatch(/Private Name|secret-phone|token=|#guest/);
});
it.each([{ balanceReviewRequired: true }, { paidPaise: null }, { remainingPaise: -1 }, { netBilledPaise: 1.5 }, { id: 'invalid' }])('refuses unverified or malformed summary %j', changes => {
    expect(telegramInvoiceShare({ ...invoice, ...changes }, 'https://app.test')).toBeNull();
});
it.each(['javascript:alert(1)', 'https://user:password@app.test', 'not-a-url'])('rejects unsafe origin %s', origin => {
    expect(telegramInvoiceShare(invoice, origin)).toBeNull();
});
