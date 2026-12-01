/** Verified auth identity and non-plaintext invitation tokens. Codex, 2026-10-02. */
import { createHash,randomBytes } from 'node:crypto';
import { verifiedIdentity } from '../identity/verifiedIdentity.js';

export const invitationHash=token=>createHash('sha256').update(token).digest('hex');
export const invitationToken=()=>randomBytes(32).toString('hex');
/** Auth for not-yet-provisioned staff; unlike normal middleware, never maps by email. */
export async function requireConfirmedIdentity(req,res,next) {
    const identity = await verifiedIdentity(req, res);
    if (!identity) return;
    req.invitedIdentity = identity.id;
    next();
}
