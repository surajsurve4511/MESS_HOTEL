/** One-time owner setup request/result contracts. Codex, 2026-10-08. */
import { z } from 'zod';

export const businessSetupSchema = z.object({
    name: z.string().trim().min(1).max(100),
    businessName: z.string().trim().min(1).max(160),
    businessTag: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),
    product: z.enum(['mess', 'restaurant', 'room_service']),
    phone: z.string().trim().max(20),
    timezone: z.enum(['Asia/Kolkata', 'UTC']),
    billingEmail: z.string().trim().email().max(254),
}).strict();

export const businessSetupResultSchema = z.object({
    profileId: z.string().uuid(), organizationId: z.string().uuid(),
    created: z.boolean(),
    settings: z.object({ timezone: z.enum(['Asia/Kolkata', 'UTC']), billingEmail: z.string().email() }),
}).strict();
