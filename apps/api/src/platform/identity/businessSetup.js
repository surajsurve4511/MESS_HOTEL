/** Safe resumable owner setup transaction boundary. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { businessSetupResultSchema } from '@hospitalityos/contracts/business-setup';
import { bootstrapFailure } from './ownerBootstrap.js';
import { logger } from '../observability/logger.js';

/** Complete setup for the verified actor; repeat identity returns the existing business. */
export async function completeBusinessSetup(identity, details, res) {
    try {
        const { data, error } = await supabaseAdmin.rpc('complete_owner_workspace_setup', { p_auth_user: identity.id, p_details: details });
        if (error) return rejectSetup(res, error);
        const result = businessSetupResultSchema.safeParse(data);
        if (!result.success || result.data.profileId !== identity.id) return rejectSetup(res, null);
        res.set?.('Cache-Control', 'no-store');
        return res.status(result.data.created ? 201 : 200).json({ data: result.data, error: null });
    } catch { return rejectSetup(res, null); }
}

/** Expose stable policy failures only; SQL and provider diagnostics remain private. */
function rejectSetup(res, error) {
    const failure = bootstrapFailure(error);
    logger.warn({ event: 'BUSINESS_SETUP_REJECTED', code: failure.body.code }, 'Business setup did not complete');
    return res.status(failure.status).json(failure.body);
}

/** Owner-only billing setup details, always tied to the currently authorized business. */
export async function readBusinessSetup(req, res) {
    try {
        const { data: org, error: orgError } = await supabaseAdmin.from('organizations').select('owner_id').eq('id', req.user.org_id).maybeSingle();
        if (orgError) return rejectSetup(res, null);
        if (!org || org.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the business owner can view billing setup.', code: 'OWNER_REQUIRED' });
        const { data, error } = await supabaseAdmin.from('organization_setup_settings').select('timezone,billing_email').eq('org_id', req.user.org_id).maybeSingle();
        if (error) return rejectSetup(res, null);
        res.set?.('Cache-Control', 'no-store');
        return res.json({ organizationId: req.user.org_id, settings: data ? { timezone: data.timezone, billingEmail: data.billing_email } : null });
    } catch { return rejectSetup(res, null); }
}
