/** Task-assignee directory scope; grants still come only from team administration. Codex, 2026-10-08. */
import { z } from 'zod';
import supabaseAdmin from '../../platform/data/supabase.js';
const workerProfileId = z.string().uuid();

/** Allow clearing an assignment, or require an active worker belonging to this business/location. */
export async function requireTaskAssignee(req, res, messId, assignedTo) {
    if (assignedTo === undefined || assignedTo === null) return true;
    if (!workerProfileId.safeParse(assignedTo).success) {
        res.status(400).json({ error: 'assignedTo must be a worker profile ID or null.', code: 'INVALID_ASSIGNEE' });
        return false;
    }
    const { data, error } = await supabaseAdmin.from('workers').select('id, profiles!profile_id!inner(org_id)')
        .eq('profile_id', assignedTo).eq('mess_id', messId).eq('status', 'active')
        .eq('profiles.org_id', req.user.org_id).limit(1).maybeSingle();
    if (error) throw error;
    if (data) return true;
    res.status(403).json({ error: 'Assignee is unavailable at this location.', code: 'ASSIGNEE_ACCESS_DENIED' });
    return false;
}
