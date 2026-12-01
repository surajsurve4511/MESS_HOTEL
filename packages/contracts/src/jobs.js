/**
 * API Contracts, Durable Jobs, and Event Delivery (IMP-12 / INT-01 / INT-02 / INT-03 / OPS-11 / NFR-04).
 * Enforces structured correlation, stable error codes, outbox events, job leases, and idempotency schemas.
 */
import { z } from 'zod';
import { createHash } from 'node:crypto';

export const OUTBOX_STATUSES = ['pending', 'leased', 'dispatched', 'failed', 'dead_letter'];
export const SCHEDULED_JOB_STATUSES = ['idle', 'leased', 'failed', 'dead_letter'];
export const IDEMPOTENCY_STATUSES = ['in_flight', 'completed', 'failed'];

export const STABLE_ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'CONCURRENT_REQUEST',
  'IDEMPOTENCY_PAYLOAD_MISMATCH',
  'VALIDATION_FAILED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
  'INVALID_OR_EXPIRED_LEASE',
  'JOB_DEAD_LETTERED',
  'RECEIPT_IMMUTABLE'
];

/**
 * Standardized API Error Response Schema (INT-01 / INT-02 / ACC-30).
 * Errors expose no SQL, secrets, internal database codes, or unrelated tenant data.
 */
export const apiErrorResponseSchema = z.object({
  error: z.string().min(1),
  code: z.string().min(1),
  correlationId: z.string().min(1),
  timestamp: z.string().datetime(),
  details: z.any().optional()
});

/**
 * Transactional Outbox Event Schema (OPS-11 / INT-01 / NFR-04).
 */
export const outboxEventSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  locationId: z.string().uuid().nullable().optional(),
  eventType: z.string().regex(/^[a-z]+(\.[a-z0-9_-]+)+$/),
  aggregateType: z.string().min(1),
  aggregateId: z.string().min(1),
  payload: z.record(z.any()).default({}),
  idempotencyKey: z.string().nullable().optional(),
  correlationId: z.string().min(1),
  status: z.enum(OUTBOX_STATUSES).default('pending'),
  attempts: z.number().int().min(0).default(0),
  maxAttempts: z.number().int().min(1).default(5),
  leaseToken: z.string().uuid().nullable().optional(),
  leaseUntil: z.string().datetime().nullable().optional(),
  lastError: z.string().nullable().optional(),
  reconciliationRef: z.string().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
  dispatchedAt: z.string().datetime().nullable().optional()
});

/**
 * Publish Outbox Event Input Schema.
 */
export const publishOutboxEventInputSchema = z.object({
  orgId: z.string().uuid(),
  locationId: z.string().uuid().nullable().optional(),
  eventType: z.string().regex(/^[a-z]+(\.[a-z0-9_-]+)+$/),
  aggregateType: z.string().min(1),
  aggregateId: z.string().min(1),
  payload: z.record(z.any()).default({}),
  idempotencyKey: z.string().max(255).optional(),
  correlationId: z.string().min(1)
});

/**
 * Scheduled Job Schema (INT-03 / ACC-31).
 */
export const scheduledJobSchema = z.object({
  id: z.string().uuid(),
  jobName: z.string().min(1),
  status: z.enum(SCHEDULED_JOB_STATUSES).default('idle'),
  leaseToken: z.string().uuid().nullable().optional(),
  leaseUntil: z.string().datetime().nullable().optional(),
  workerId: z.string().nullable().optional(),
  attempts: z.number().int().min(0).default(0),
  maxAttempts: z.number().int().min(1).default(5),
  intervalSeconds: z.number().int().min(1).default(60),
  nextRunAt: z.string().datetime(),
  lastRunAt: z.string().datetime().nullable().optional(),
  lastSuccessAt: z.string().datetime().nullable().optional(),
  lastError: z.string().nullable().optional(),
  metadata: z.record(z.any()).default({})
});

/**
 * Idempotency Key Record Schema.
 */
export const idempotencyRecordSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  userId: z.string().uuid().nullable().optional(),
  idempotencyKey: z.string().min(1).max(255),
  requestPath: z.string().min(1),
  requestHash: z.string().length(64),
  responseStatus: z.number().int().nullable().optional(),
  responseBody: z.any().nullable().optional(),
  status: z.enum(IDEMPOTENCY_STATUSES).default('in_flight'),
  createdAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional()
});

/**
 * Computes deterministic SHA-256 hash of a JSON-serializable request payload.
 * Normalizes object key ordering recursively to guarantee idempotency hash reproducibility.
 */
export function computePayloadHash(payload) {
  function sortKeys(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(sortKeys);
    return Object.keys(obj)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortKeys(obj[key]);
        return acc;
      }, {});
  }
  const canonicalString = JSON.stringify(sortKeys(payload ?? {}));
  return createHash('sha256').update(canonicalString).digest('hex');
}

/**
 * Sanitizes an error to produce a safe user-facing API error envelope.
 * Exposes no SQL, table names, Postgres internal errors, credentials, or unrelated tenant information.
 * Maps known PostgreSQL / business error codes into stable application error codes.
 */
export function sanitizeError(err, correlationId = 'corr_unknown') {
  const rawMessage = typeof err === 'string' ? err : err?.message || 'An unexpected error occurred';
  const correlation = correlationId || 'corr_unknown';
  const timestamp = new Date().toISOString();

  // Strip Postgres internal prefix details (e.g., 'ERROR: 23505: ...' or 'db error: ...')
  const messageUpper = rawMessage.toUpperCase();

  // 1. Conflict / Idempotency Mismatch
  if (messageUpper.includes('IDEMPOTENCY_PAYLOAD_MISMATCH')) {
    return {
      error: 'Idempotency key payload mismatch. The provided key was previously used with different parameters.',
      code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
      correlationId: correlation,
      timestamp
    };
  }
  if (messageUpper.includes('STAFF_ORDER_REQUEST_CONFLICT') || messageUpper.includes('IDEMPOTENCY_CONFLICT')) {
    return {
      error: 'Request conflict. A conflicting transaction has already been recorded for this key.',
      code: 'CONFLICT',
      correlationId: correlation,
      timestamp
    };
  }
  if (messageUpper.includes('INVALID_OR_EXPIRED_LEASE')) {
    return {
      error: 'Worker lease is invalid or has expired.',
      code: 'INVALID_OR_EXPIRED_LEASE',
      correlationId: correlation,
      timestamp
    };
  }

  // 2. Capacity Exceeded
  if (messageUpper.includes('MEMBER_CAPACITY_EXCEEDED') || messageUpper.includes('TABLE_CAPACITY_EXCEEDED') || messageUpper.includes('LOCATION_CAPACITY_EXCEEDED')) {
    return {
      error: 'Operation exceeds authorized package capacity limit.',
      code: 'CONFLICT',
      correlationId: correlation,
      timestamp
    };
  }

  // 3. Immutability / Financial rules
  if (messageUpper.includes('RECEIPT_IMMUTABLE') || messageUpper.includes('PAYMENT_ALREADY_REVERSED')) {
    return {
      error: 'Financial ledger entry is immutable or already reconciled.',
      code: 'CONFLICT',
      correlationId: correlation,
      timestamp
    };
  }

  // 4. Validation errors
  if (messageUpper.includes('INVALID_ORDER') || messageUpper.includes('INVALID_REQUEST_ID') || messageUpper.includes('VALIDATION_FAILED')) {
    return {
      error: 'Invalid request payload or malformed identifiers.',
      code: 'VALIDATION_FAILED',
      correlationId: correlation,
      timestamp
    };
  }

  // 5. Auth / Access errors
  if (messageUpper.includes('UNAUTHORIZED') || messageUpper.includes('AUTH_REQUIRED')) {
    return {
      error: 'Authentication required.',
      code: 'UNAUTHORIZED',
      correlationId: correlation,
      timestamp
    };
  }
  if (messageUpper.includes('FORBIDDEN') || messageUpper.includes('INSUFFICIENT_PERMISSIONS') || messageUpper.includes('OWNER_REQUIRED')) {
    return {
      error: 'Insufficient permissions for this action.',
      code: 'FORBIDDEN',
      correlationId: correlation,
      timestamp
    };
  }

  // 6. SQL / DB internal errors — scrub them completely!
  const isInternalDbError = /syntax error|relation ".*"|column ".*"|violates|duplicate key|foreign key|null value in column|statement timeout|lock timeout/i.test(rawMessage);
  if (isInternalDbError) {
    return {
      error: 'A database error occurred while processing the request.',
      code: 'INTERNAL_ERROR',
      correlationId: correlation,
      timestamp
    };
  }

  // Generic fallback: scrub sensitive substrings
  const safeText = rawMessage
    .replace(/bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/password\s*=\s*'[^']*'/gi, 'password=[REDACTED]')
    .replace(/postgres:\/\/[^@]+@/gi, 'postgres://[REDACTED]@')
    .slice(0, 300);

  return {
    error: safeText,
    code: 'BAD_REQUEST',
    correlationId: correlation,
    timestamp
  };
}
