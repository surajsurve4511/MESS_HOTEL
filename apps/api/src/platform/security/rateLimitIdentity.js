import { isIP } from 'node:net';
import { ipKeyGenerator } from 'express-rate-limit';

/** Vercel overwrites X-Forwarded-For. Never trust that header in standalone mode. */
export function rateLimitIdentity(req, vercel = Boolean(process.env.VERCEL)) {
    const forwarded = req.headers?.['x-forwarded-for'];
    const address = vercel && typeof forwarded === 'string' && isIP(forwarded.trim())
        ? forwarded.trim() : req.socket?.remoteAddress || req.ip;
    return address && isIP(address) ? ipKeyGenerator(address) : 'unknown-client';
}
