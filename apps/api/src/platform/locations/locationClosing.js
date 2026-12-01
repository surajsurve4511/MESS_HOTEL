/** Owner-only, replay-safe location closing. Codex, 2026-10-02. */
import { z } from 'zod';
import supabaseAdmin from '../data/supabase.js';
import { locationClosingSchema } from '@hospitalityos/contracts/locations';
import { logger } from '../observability/logger.js';

export const closingInput = {
    params: z.object({ id: z.string().uuid() }),
    body: z.object({ key: z.string().uuid(), reason: z.string().trim().min(5).max(500) }).strict(),
};
const conflicts = {
    LOCATION_INACTIVE: 'This location is inactive and requires operator review.',
    LOCATION_ALREADY_CLOSING: 'This location is already closing. Refresh its status.',
    IDEMPOTENCY_CONFLICT: 'This retry key belongs to a different closure request.',
    ORDER_SNAPSHOT_INCOMPLETE: 'An order is still being saved or its items do not match its recorded total. Complete or review that order before starting closure.',
};

/** Scope the transaction to verified identity; unknown responses never imply success. */
export async function beginClosing(req, res) {
    try {
        const { data, error } = await supabaseAdmin.rpc('begin_location_closing', {
            p_org: req.user.org_id, p_actor: req.user.id, p_mess: req.params.id,
            p_key: req.body.key, p_reason: req.body.reason,
        });
        const parsed = locationClosingSchema.safeParse(data);
        if (!error && parsed.success && parsed.data.locationId === req.params.id) return res.json(parsed.data);
        const code = error?.message;
        if (Object.hasOwn(conflicts, code)) return res.status(409).json({ error: conflicts[code], code });
        if (code === 'OWNER_REQUIRED') return res.status(403).json({ error: 'Owner access required', code });
        if (code === 'LOCATION_NOT_FOUND') return res.status(404).json({ error: 'Location not found', code });
    } catch { /* Transport failures can follow a commit: keep the same key for a safe retry. */ }
    logger.warn({ event: 'LOCATION_CLOSING_UNAVAILABLE' }, 'Closure outcome could not be verified');
    return res.status(503).json({ error: 'Closure could not be verified. Refresh or retry the same request; do not assume its status.', code: 'CLOSURE_UNAVAILABLE' });
}
