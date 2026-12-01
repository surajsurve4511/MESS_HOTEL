/** One scoped SQL snapshot supplies matching page, total and cross-status counts. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';
import { adminDirectoryResultSchema } from '@hospitalityos/contracts/admin-transitions';

export async function businessDirectory(req, res) {
    try {
        const { search, status, page, limit } = req.query;
        const { data, error } = await supabaseAdmin.rpc('admin_business_directory', {
            p_actor: req.user.id, p_search: search, p_status: status, p_page: page, p_limit: limit,
        });
        if (error?.message === 'PLATFORM_ADMIN_REQUIRED') return res.status(403).json({ error: 'Platform access is no longer available.', code: 'PLATFORM_ADMIN_REQUIRED' });
        const result = adminDirectoryResultSchema.safeParse(data);
        if (error || !result.success || data.page !== page || data.limit !== limit || data.clients.length > limit
            || data.total < data.clients.length || data.total !== data.counts[status]
            || data.counts.all < data.counts.pending + data.counts.pending_approval + data.counts.active + data.counts.suspended + data.counts.rejected) return unavailable(res);
        res.set?.('Cache-Control', 'no-store');
        return res.json(data);
    } catch { return unavailable(res); }
}
function unavailable(res) {
    logger.warn({ event: 'ADMIN_DIRECTORY_UNAVAILABLE' }, 'Business directory unavailable');
    return res.status(503).json({ error: 'Business directory unavailable. Please retry.', code: 'DIRECTORY_UNAVAILABLE' });
}
