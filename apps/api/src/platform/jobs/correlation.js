/**
 * Request Correlation ID Middleware (INT-01 / INT-02 / ACC-30).
 * Attaches structured correlation token to every request and response.
 */
import crypto from 'node:crypto';

export function correlationMiddleware(req, res, next) {
    const correlationId = req.headers['x-correlation-id'] ||
                          req.headers['x-request-id'] ||
                          req.body?.requestId ||
                          `corr_${crypto.randomUUID()}`;
    req.correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);
    next();
}
