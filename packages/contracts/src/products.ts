/** Existing product payload schemas; Codex, 2026-10-02. */
import { z } from 'zod'

/** Stable product IDs; a business type is not an entitlement. */
export const productIdSchema = z.enum(['mess', 'restaurant', 'room_service'])

/** Validates catalogue payloads used by the current client. */
export const productSchema = z.object({ id: productIdSchema, name:z.string(),tagline:z.string(),audience:z.string(),
  outcome:z.string(),route:z.string(),unit:z.string(),trialDays:z.number(),features:z.array(z.string()),
  plans:z.array(z.object({ id:z.enum(['starter','pro']),name:z.string(),monthlyPaise:z.number().int(),capacity:z.number().int(),locations:z.number().int() })) })

/** Validates the current subscription response, not the proposed future state machine. */
export const subscriptionSchema = z.object({ id:z.string(),product_id:productIdSchema,plan_id:z.enum(['starter','pro']),status:z.string(),
  current_period_end:z.string().nullable(),provider_subscription_id:z.string().nullable(),cancel_at_period_end:z.boolean(),
  entitlement:z.unknown().optional() })

/** Product metadata and version-zero pilot plan allowances. */
export type Product = z.infer<typeof productSchema>
/** Current product subscription payload returned to the client. */
export type ProductSubscription = z.infer<typeof subscriptionSchema>
