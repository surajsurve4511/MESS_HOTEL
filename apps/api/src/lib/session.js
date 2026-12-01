/** Stable configured QR session signing, with development-only fallback. Codex, 2026-10-10. */
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

// ================================================================
// TABLE SESSION MODULE
//
// Provides JWT-based session tokens for QR ordering.
// Sessions are created when a customer scans a QR code and
// are required for all subsequent order placements.
//
// Security model:
//   - Session token is a signed JWT containing session_id + table_id + mess_id
//   - Token expires in 4 hours (matches DB session expiry)
//   - Each session has a max order count (default 20)
//   - Sessions are automatically invalidated when order is paid
// ================================================================

const SESSION_DURATION_HOURS = 4;
const MAX_ORDERS_PER_SESSION = 20;

const MINIMUM_SESSION_SECRET_BYTES = 32;

/** Return a configured signing key; reject missing/short production keys before serving requests. */
function sessionSecret() {
    const configured = process.env.JWT_SESSION_SECRET;
    const hosted = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    const configuredBytes = Buffer.byteLength(configured?.trim() || '', 'utf8');
    if (hosted && configuredBytes < MINIMUM_SESSION_SECRET_BYTES) {
        throw new Error('JWT_SESSION_SECRET must contain at least 32 bytes in production or serverless environments.');
    }
    if (configuredBytes > 0) return configured;
    console.warn(
        '⚠️  JWT_SESSION_SECRET not set in .env — using random secret.',
        'Sessions will NOT survive server restarts. Set JWT_SESSION_SECRET for production.'
    );
    return crypto.randomBytes(MINIMUM_SESSION_SECRET_BYTES).toString('hex');
}

const JWT_SECRET = sessionSecret();

/**
 * Sign a session token (JWT).
 * Contains the session ID, table ID, and mess ID.
 * Expires at the same time as the DB session.
 */
export function signSessionToken(sessionId, tableId, messId, expiresAt) {
    return jwt.sign(
        {
            sid: sessionId,
            tid: tableId,
            mid: messId,
            type: 'qr_session',
        },
        JWT_SECRET,
        {
            expiresIn: `${SESSION_DURATION_HOURS}h`,
            issuer: 'messmaster',
            subject: sessionId,
        }
    );
}

/**
 * Verify and decode a session token.
 * Returns the decoded payload or throws on invalid/expired tokens.
 */
export function verifySessionToken(token) {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            issuer: 'messmaster',
        });

        if (decoded.type !== 'qr_session') {
            throw new Error('Invalid token type');
        }

        return {
            sessionId: decoded.sid,
            tableId: decoded.tid,
            messId: decoded.mid,
        };
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            throw new Error('SESSION_EXPIRED');
        }
        if (err.name === 'JsonWebTokenError') {
            throw new Error('SESSION_INVALID');
        }
        throw err;
    }
}

export { SESSION_DURATION_HOURS, MAX_ORDERS_PER_SESSION };
