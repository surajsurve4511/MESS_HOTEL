/** Owner closeout discovery, atomic archive, and safe restore. Codex, 2026-10-16. */
import db from '../data/supabase.js';
import {logger} from '../observability/logger.js';

/** Database checks all obligations while holding the location lock. */
export async function locationArchive(req, res, mode = 'archive') {
    const args = { p_org: req.user.org_id, p_actor: req.user.id, p_mess: req.params.id };
    if (mode !== 'read') Object.assign(args, { p_key: req.body.key, p_reason: req.body.reason });
    try {
        const rpcName = mode === 'read'
            ? 'fixed_location_closeout'
            : mode === 'access'
                ? 'resolve_fixed_location_access'
                : mode === 'restore'
                    ? 'restore_archived_location'
                    : 'archive_fixed_location';
        const { data, error } = await db.rpc(rpcName, args);
        if (!error && data?.locationId === req.params.id) return res.json(data);
        if (['ARCHIVE_OBLIGATIONS_REMAIN', 'LOCATION_NOT_CLOSING', 'LOCATION_NOT_ARCHIVED', 'IDEMPOTENCY_CONFLICT'].includes(error?.message))
            return res.status(409).json({ error: error.message === 'LOCATION_NOT_ARCHIVED' ? 'Location is not in archived state.' : 'Resolve closure obligations and refresh before archiving.', code: error.message });
        if (error?.message === 'RESTORE_INPUT_INVALID' || error?.message === 'ARCHIVE_INPUT_INVALID')
            return res.status(400).json({ error: 'Invalid input parameters.', code: error.message });
        if (error?.message === 'OWNER_REQUIRED') return res.status(403).json({ error: 'Owner access required.' });
    } catch { /* Preserve the request key for unknown commit outcomes. */ }
    logger.warn({ event: mode === 'restore' ? 'LOCATION_RESTORE_UNVERIFIED' : 'LOCATION_ARCHIVE_UNVERIFIED' }, 'Location lifecycle transition unavailable');
    return res.status(503).json({ error: `${mode === 'restore' ? 'Restore' : 'Archive'} outcome unavailable. Retry the same request.`, code: `${mode === 'restore' ? 'RESTORE' : 'ARCHIVE'}_UNVERIFIED` });
}
