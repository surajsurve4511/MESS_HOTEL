/** Location setup and selector authorization; Codex, 2026-10-02. */
import supabaseAdmin from '../data/supabase.js';

/** Keep only organization-owned locations with an explicit staff grant (owners see all). */
export function accessibleLocations(locations, organization, userId, roles) {
    const owner = organization.owner_id === userId;
    const assigned = new Set(roles.map(role => role.mess_id));
    return locations.filter(location => location.org_id === organization.id && (owner || assigned.has(location.id)));
}

/** Verify setup eligibility independently from operational approval/product access. */
export async function requireLocationSetup(req, res, next) {
    if (!['active', 'pending'].includes(req.user.approval_status)) return res.status(403).json({ error: 'Location setup is unavailable for this business status' });
    try {
        const { data, error } = await supabaseAdmin.from('organizations').select('id, owner_id').eq('id', req.user.org_id).single();
        if (error || !data) return res.status(503).json({ error: 'Location permissions could not be verified' });
        req.locationOrganization = data;
        if (req.user.approval_status === 'pending' && data.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can set up a pending business' });
        return next();
    } catch { return res.status(503).json({ error: 'Location permissions could not be verified' }); }
}

/** Require explicit owner authority for location configuration, never just a role label. */
export function requireLocationOwner(req, res, next) {
    if (req.locationOrganization.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the business owner can configure locations' });
    return next();
}

/** Load canonical organization-scoped location grants; failed reads never imply all-location access. */
export async function locationGrants(req) {
    if (req.locationOrganization.owner_id === req.user.id) return [];
    const { data, error } = await supabaseAdmin.from('user_mess_roles').select('mess_id, roles!inner(org_id)')
        .eq('user_id', req.user.id).eq('roles.org_id', req.user.org_id);
    if (error) throw error;
    return data ?? [];
}
