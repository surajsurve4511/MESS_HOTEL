/** Request-local, persisted location grants; no role borrowing across sites. Codex, 2026-10-03. */
import supabaseAdmin from '../data/supabase.js';
const cache = new WeakMap();

/** Load authority once per HTTP request; a failed lookup never becomes owner access. */
export function locationAuthority(req) {
    if (!cache.has(req)) cache.set(req, loadAuthority(req.user));
    return cache.get(req);
}
async function loadAuthority(user) {
    const { data: org, error } = await supabaseAdmin.from('organizations').select('owner_id').eq('id', user.org_id).single();
    if (error || !org) throw new Error('LOCATION_AUTHORITY_UNAVAILABLE');
    if (org.owner_id === user.id) return { owner: true, grants: [] };
    const result = await supabaseAdmin.from('user_mess_roles')
        .select('mess_id, roles!inner(org_id,is_system,name,permissions), messes!inner(org_id)')
        .eq('user_id', user.id).eq('messes.org_id', user.org_id);
    if (result.error) throw new Error('LOCATION_AUTHORITY_UNAVAILABLE');
    const grants = (result.data ?? []).filter(grant => grant.mess_id &&
        (grant.roles?.org_id === user.org_id || (grant.roles?.org_id === null && grant.roles?.is_system === true)));
    return { owner: false, grants };
}
/** A location role is valid only at that location; owner authority comes from organizations.owner_id. */
export function permitsLocation(authority, locationId, allowedRoles, policy) {
    return authority.owner || authority.grants.some(grant => grant.mess_id === locationId &&
        typeof grant.roles?.name === 'string' && grant.roles.name.trim().length > 0 &&
        (allowedRoles ? allowedRoles.includes(grant.roles.name.trim().toLowerCase()) : !['subscriber','member','customer'].includes(grant.roles.name.trim().toLowerCase())) &&
        (!policy || [policy, `${policy.split(':')[0]}:*`, '*', 'all'].some(key =>
            Object.hasOwn(grant.roles.permissions ?? {}, key) && grant.roles.permissions[key] === true)));
}
