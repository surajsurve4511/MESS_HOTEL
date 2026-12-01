/** Audited business access RPC adapters. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { adminTransitionResultSchema, businessAccessActions, businessAccessTarget } from '@hospitalityos/contracts/admin-transitions';
import { logger } from '../observability/logger.js';

const failures = {
    PLATFORM_ADMIN_REQUIRED: [403, 'Platform administrator access is required.'],
    VERIFIED_IDENTITY_REQUIRED: [403, 'The administrator account is unavailable.'],
    ORGANIZATION_NOT_FOUND: [404, 'Business not found.'],
    ACCESS_STATE_CHANGED: [409, 'Business access changed. Refresh and review before submitting a new request.'],
    INVALID_ACCESS_TRANSITION: [409, 'This action is not allowed for the current business status.'],
    IDEMPOTENCY_CONFLICT: [409, 'This request key was already used for a different action.'],
};

/** The server supplies actor/action; a client supplies only its reviewed status/reason/request key. */
export async function transitionAccess(req, res, action) {
    if (!businessAccessActions(req.body.expectedStatus).includes(action)) return transitionFailure(res, { message: 'INVALID_ACCESS_TRANSITION' });
    try {
        const { data, error } = await supabaseAdmin.rpc('transition_business_access', {
            p_actor: req.user.id, p_organization: req.params.id, p_action: action, p_details: req.body,
        });
        if (error) return transitionFailure(res, error);
        const result = adminTransitionResultSchema.safeParse(data);
        if (!result.success || result.data.actorId !== req.user.id || result.data.organizationId !== req.params.id
            || result.data.key !== req.body.key || result.data.action !== action || result.data.previousStatus !== req.body.expectedStatus
            || result.data.status !== businessAccessTarget(action)) return transitionFailure(res, {});
        res.set?.('Cache-Control', 'no-store');
        return res.json(result.data);
    } catch { return transitionFailure(res, {}); }
}

/** Do not log free-text reasons, provider diagnostics or client identity details. */
function transitionFailure(res, error) {
    const code = Object.keys(failures).find(value => error.message === value);
    if (code) return res.status(failures[code][0]).json({ error: failures[code][1], code });
    logger.warn({ event: 'ADMIN_ACCESS_UNVERIFIED' }, 'Business access outcome unavailable');
    return res.status(503).json({ error: 'The outcome could not be verified. Retry with the same request key.', code: 'ACCESS_OUTCOME_UNVERIFIED' });
}

/** Read a bounded recent history; sensitive access is gated by the admin router. */
export async function accessHistory(req, res) {
    try {
        const { data, error } = await supabaseAdmin.from('business_access_events')
            .select('id,actor_id,action,previous_status,next_status,reason,created_at')
            .eq('org_id', req.params.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
        if (error || !Array.isArray(data)) return transitionFailure(res, {});
        res.set?.('Cache-Control', 'no-store');
        return res.json({ organizationId: req.params.id, events: data, limit: 50 });
    } catch { return transitionFailure(res, {}); }
}
