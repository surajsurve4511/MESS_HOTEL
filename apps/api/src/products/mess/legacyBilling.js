/** Canonical periods and complete member scans for legacy invoices. Codex, 2026-10-12. */
import { z } from 'zod';

// A calendar bill must have one period identity; mid-month aliases would overlap other bills.
export const billingMonthSchema = z.string().regex(/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])(?:-01)?$/,
    'Use YYYY-MM or the first day YYYY-MM-01').transform(value => `${value.slice(0, 7)}-01`);
const PAGE_SIZE = 500;

/** Read every eligible member through keyset pages; a provider row cap is not end-of-list evidence. */
export async function legacySubscriberIds(database, messId) {
    const ids = [];
    let cursor = '';
    for (;;) {
        let query = database.from('subscribers').select('id').eq('mess_id', messId)
            .eq('billing_mode', 'legacy').eq('status', 'active').order('id', { ascending: true }).limit(PAGE_SIZE);
        if (cursor) query = query.gt('id', cursor);
        const { data, error } = await query;
        if (error || !Array.isArray(data)) throw Error('LEGACY_SUBSCRIBERS_UNAVAILABLE');
        if (!data.length) return ids;
        for (const row of data) {
            if (typeof row?.id !== 'string' || row.id <= cursor) throw Error('LEGACY_SUBSCRIBERS_UNAVAILABLE');
            ids.push(row.id); cursor = row.id;
        }
    }
}
