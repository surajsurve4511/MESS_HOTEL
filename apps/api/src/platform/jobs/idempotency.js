/**
 * API Idempotency Middleware (INT-01 / INT-02 / NFR-04).
 * Checks and records request idempotency keys to prevent duplicate execution.
 */
import { computePayloadHash } from '@hospitalityos/contracts/jobs';
import supabaseAdmin from '../data/supabase.js';

export function idempotencyMiddleware(options = {}) {
    return async (req, res, next) => {
        // Only enforce on mutating methods (POST, PUT, PATCH, DELETE)
        if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
            return next();
        }

        const key = req.headers['idempotency-key'] ||
                    req.headers['x-idempotency-key'] ||
                    req.body?.idempotencyKey;

        if (!key || typeof key !== 'string' || key.trim().length === 0) {
            return next();
        }

        const orgId = req.user?.orgId || req.user?.org_id || req.body?.orgId || req.body?.org_id;
        if (!orgId) {
            // Cannot bind idempotency without organization scope
            return next();
        }

        const trimmedKey = key.trim();
        const requestPath = req.originalUrl || req.url;
        const payloadHash = computePayloadHash(req.body);
        const correlationId = req.correlationId || 'corr_unknown';

        try {
            const { data, error } = await supabaseAdmin.rpc('check_or_record_idempotency', {
                p_org_id: orgId,
                p_user_id: req.user?.id || null,
                p_key: trimmedKey,
                p_path: requestPath,
                p_hash: payloadHash
            });

            if (error) {
                if (error.message?.includes('IDEMPOTENCY_PAYLOAD_MISMATCH')) {
                    return res.status(422).json({
                        error: 'Idempotency key payload mismatch. The provided key was previously used with different parameters.',
                        code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
                        correlationId,
                        timestamp: new Date().toISOString()
                    });
                }
                throw error;
            }

            if (data?.state === 'completed') {
                res.setHeader('X-Idempotency-Replay', 'true');
                return res.status(data.statusCode || 200).json(data.body);
            }

            if (data?.state === 'in_flight') {
                return res.status(409).json({
                    error: 'A concurrent request with this idempotency key is currently processing. Retry with exponential backoff.',
                    code: 'CONCURRENT_REQUEST',
                    correlationId,
                    timestamp: new Date().toISOString()
                });
            }

            // Hook res.send / res.json to mark idempotency as completed once response finishes
            const originalJson = res.json.bind(res);
            res.json = (body) => {
                const statusCode = res.statusCode;
                // Async complete in background without blocking response
                supabaseAdmin.rpc('complete_idempotency', {
                    p_org_id: orgId,
                    p_key: trimmedKey,
                    p_status: statusCode,
                    p_body: body
                }).catch(() => {
                    // Ignore background completion failures
                });
                return originalJson(body);
            };

            next();
        } catch (err) {
            next(err);
        }
    };
}
