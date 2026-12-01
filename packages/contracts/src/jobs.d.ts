import { z } from 'zod';

export declare const OUTBOX_STATUSES: readonly ['pending', 'leased', 'dispatched', 'failed', 'dead_letter'];
export declare const SCHEDULED_JOB_STATUSES: readonly ['idle', 'leased', 'failed', 'dead_letter'];
export declare const IDEMPOTENCY_STATUSES: readonly ['in_flight', 'completed', 'failed'];
export declare const STABLE_ERROR_CODES: readonly string[];

export declare const apiErrorResponseSchema: z.ZodObject<{
  error: z.ZodString;
  code: z.ZodString;
  correlationId: z.ZodString;
  timestamp: z.ZodString;
  details: z.ZodOptional<z.ZodAny>;
}>;

export declare const outboxEventSchema: z.ZodObject<any>;
export declare const publishOutboxEventInputSchema: z.ZodObject<any>;
export declare const scheduledJobSchema: z.ZodObject<any>;
export declare const idempotencyRecordSchema: z.ZodObject<any>;

export declare function computePayloadHash(payload: any): string;

export declare function sanitizeError(
  err: any,
  correlationId?: string
): {
  error: string;
  code: string;
  correlationId: string;
  timestamp: string;
};
