/**
 * Global Error Sanitizer Middleware (INT-01 / INT-02 / ACC-30).
 * Prevents leakage of SQL snippets, database internals, credentials, or unrelated tenant data.
 */
import { sanitizeError } from '@hospitalityos/contracts/jobs';
import { logger } from '../observability/logger.js';

export function errorSanitizerMiddleware(err, req, res, next) {
    const correlationId = req.correlationId || 'corr_unknown';
    
    // Log full error internally for operational telemetry
    logger.error({
        event: 'API_ERROR',
        correlationId,
        route: req.originalUrl || req.url,
        method: req.method,
        error: err?.message || String(err),
        stack: err?.stack
    }, 'Handled API error');

    const sanitized = sanitizeError(err, correlationId);

    // Map stable error code to HTTP status code
    let status = 400;
    switch (sanitized.code) {
        case 'UNAUTHORIZED':
            status = 401;
            break;
        case 'FORBIDDEN':
            status = 403;
            break;
        case 'NOT_FOUND':
            status = 404;
            break;
        case 'CONFLICT':
        case 'CONCURRENT_REQUEST':
            status = 409;
            break;
        case 'IDEMPOTENCY_PAYLOAD_MISMATCH':
        case 'VALIDATION_FAILED':
            status = 422;
            break;
        case 'RATE_LIMITED':
            status = 429;
            break;
        case 'INTERNAL_ERROR':
            status = 500;
            break;
        case 'INVALID_OR_EXPIRED_LEASE':
        case 'SERVICE_UNAVAILABLE':
            status = 503;
            break;
        default:
            status = err.status || err.statusCode || 400;
            break;
    }

    res.status(status).json(sanitized);
}
