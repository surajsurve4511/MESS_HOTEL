/** Server-verified privileged MFA policy; no decoded/unverified claims. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { readBearerToken } from '../identity/verifiedIdentity.js';
import { logger } from '../observability/logger.js';

/** Reject invalid operator configuration rather than silently extending assurance. */
export function privilegedMfaSeconds(value = process.env.PRIVILEGED_MFA_MINUTES) {
    if (value === undefined) return 3600;
    if (!/^[0-9]+$/.test(value) || Number(value) < 15 || Number(value) > 60) {
        throw new Error('PRIVILEGED_MFA_MINUTES must be an integer from 15 to 60.');
    }
    return Number(value) * 60;
}
export const PRIVILEGED_MFA_SECONDS = privilegedMfaSeconds();
const methods = new Set(['totp', 'mfa/totp', 'mfa/phone', 'mfa/webauthn']);

/** Reject wrong actors, stale MFA, future timestamps and malformed authentication evidence. */
export function recentMfaTimestamp(claims, actor, nowSeconds = Date.now() / 1000) {
    if (claims?.sub !== actor || claims.aal !== 'aal2' || !Array.isArray(claims.amr)) return null;
    const timestamps = claims.amr.filter(entry => methods.has(entry?.method) && Number.isInteger(entry.timestamp)
        && entry.timestamp <= nowSeconds && entry.timestamp > nowSeconds - PRIVILEGED_MFA_SECONDS).map(entry => entry.timestamp);
    return timestamps.length ? Math.max(...timestamps) : null;
}

/** Require the current actor and at least one currently verified factor. */
function privilegedToken(req, res) {
    const token = readBearerToken(req);
    if (!token || !req.user?.id || req.identity?.id !== req.user.id) {
        res.status(401).json({ error: 'Sign in again before performing this action.', code: 'SESSION_INVALID' });
        return null;
    }
    if (!req.identity.factors?.some(factor => factor.status === 'verified')) {
        res.status(403).json({ error: 'Set up and verify an authenticator to continue.', code: 'RECENT_MFA_REQUIRED' });
        return null;
    }
    return token;
}

/** getUser establishes current identity; getClaims verifies this credential's signed AAL/AMR. */
export async function requireRecentMfa(req, res, next) {
    const token = privilegedToken(req, res);
    if (!token) return;
    try {
        const { data, error } = await supabaseAdmin.auth.getClaims(token);
        if (error) return claimsFailure(res, error);
        const at = recentMfaTimestamp(data?.claims, req.user.id);
        if (!at) return res.status(403).json({ error: `Verify an authenticator code to continue. Sensitive access lasts ${PRIVILEGED_MFA_SECONDS / 60} minutes.`, code: 'RECENT_MFA_REQUIRED' });
        req.privilegedAuth = { verifiedAt: new Date(at * 1000).toISOString(), expiresAt: new Date((at + PRIVILEGED_MFA_SECONDS) * 1000).toISOString() };
        res.set?.('Cache-Control', 'no-store');
        next();
    } catch { return unavailable(res); }
}

/** Transport failure never becomes an MFA success or a misleading invalid-code error. */
function claimsFailure(res, error) {
    if (!Number.isInteger(error.status) || error.status >= 500 || error.status === 429) return unavailable(res);
    return res.status(401).json({ error: 'Session could not be verified. Sign in again.', code: 'SESSION_INVALID' });
}
function unavailable(res) {
    logger.warn({ event: 'PRIVILEGED_AUTH_UNAVAILABLE' }, 'Privileged verification unavailable');
    return res.status(503).json({ error: 'Security verification is unavailable. Please retry.', code: 'AUTH_UNAVAILABLE' });
}
