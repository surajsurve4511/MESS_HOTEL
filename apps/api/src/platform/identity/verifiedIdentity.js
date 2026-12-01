/** Verified Supabase identity with safe outage classification. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';

const MAX_TOKEN_LENGTH = 8192;

/** Read a single bearer credential; malformed headers never reach the provider. */
export function readBearerToken(req) {
    const header = req.headers?.authorization ?? req.get?.('authorization');
    if (typeof header !== 'string' || header.length > MAX_TOKEN_LENGTH) return null;
    return /^Bearer ([^\s,]+)$/i.exec(header)?.[1] ?? null;
}

/** Respond without exposing Auth diagnostics, tokens or personal data. */
function identityFailure(res, status, code, error) {
    res.status(status).json({ error, code });
    return null;
}

/** Validate confirmed identity independently of business membership or approval. */
export async function verifiedIdentity(req, res) {
    const token = readBearerToken(req);
    if (!token) return identityFailure(res, 401, 'SIGNIN_REQUIRED', 'Sign in with a valid account session.');
    try {
        const { data, error } = await supabaseAdmin.auth.getUser(token);
        if (error) return providerFailure(res, error);
        const user = data?.user;
        if (!user?.id) return identityFailure(res, 401, 'SESSION_INVALID', 'Session invalid. Please sign in again.');
        if (user.deleted_at || Date.parse(user.banned_until ?? '') > Date.now()) {
            return identityFailure(res, 403, 'ACCOUNT_UNAVAILABLE', 'This account cannot access the application.');
        }
        if (!user.email || !user.email_confirmed_at) return identityFailure(res, 403, 'EMAIL_CONFIRMATION_REQUIRED', 'Confirm your email before opening the application.');
        return user;
    } catch { return unavailableIdentity(res); }
}

/** Provider transport failures are retryable; credential rejection is a signin error. */
function providerFailure(res, error) {
    if (!Number.isInteger(error.status) || error.status >= 500 || error.status === 429) return unavailableIdentity(res);
    return identityFailure(res, 401, 'SESSION_INVALID', 'Session invalid. Please sign in again.');
}

/** Log only a stable category, never the provider response containing identity details. */
function unavailableIdentity(res) {
    logger.warn({ event: 'IDENTITY_VERIFICATION_UNAVAILABLE' }, 'Account verification unavailable');
    return identityFailure(res, 503, 'AUTH_UNAVAILABLE', 'Account verification is unavailable. Please retry.');
}
