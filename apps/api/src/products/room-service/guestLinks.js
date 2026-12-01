/** Replace a stay capability with a scoped compare-and-set. Codex, 2026-10-16. */
import { createHash, randomBytes } from 'node:crypto';
import supabaseAdmin from '../../platform/data/supabase.js';
import { logger } from '../../platform/observability/logger.js';

/** Rotate only a current owned stay; a concurrent replacement returns a conflict, never a stale link. */
export async function rotateStayGuestLink(req, res) {
    const now = new Date().toISOString();
    const { data: stay, error } = await supabaseAdmin.from('hotel_stays').select('id,guest_token_hash')
        .eq('id', req.params.id).eq('org_id', req.user.org_id).eq('status', 'active').gt('expires_at', now).maybeSingle();
    if (error) throw error;
    if (!stay) return res.status(404).json({ error: 'Active stay not found' });
    const token = randomBytes(32).toString('hex');
    const { data: changed, error: writeError } = await supabaseAdmin.from('hotel_stays')
        .update({ guest_token_hash: createHash('sha256').update(token).digest('hex') })
        .eq('id', stay.id).eq('org_id', req.user.org_id).eq('guest_token_hash', stay.guest_token_hash)
        .eq('status', 'active').gt('expires_at', now).select('id').maybeSingle();
    if (writeError) throw writeError;
    if (!changed) return res.status(409).json({ error: 'The stay or guest link changed. Refresh before issuing another link.' });
    logger.info({ event: 'STAY_LINK_ROTATED', stayId: stay.id, actorId: req.user.id }, 'Stay guest capability replaced');
    return res.set('Cache-Control', 'no-store').json({ id: changed.id, guestPath: `/stay#${token}` });
}
