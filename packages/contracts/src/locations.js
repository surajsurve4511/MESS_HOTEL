/** Shared read-only closure-checklist response validation. Codex, 2026-10-02. */
import { z } from 'zod';

/** Complete set of current legacy obligation counters; none is an archive authorization. */
export const closureCountKeys = Object.freeze([
    'active_members', 'member_credit_balances', 'invoice_balances', 'open_pos_orders',
    'unsettled_tabs', 'open_restaurant_orders', 'unpaid_restaurant_orders', 'active_table_sessions',
    'active_stays', 'room_folio_balances', 'open_service_orders', 'open_reservations',
    'pending_dispatches', 'inventory_balances',
]);

/** Reject incomplete/unsafe discovery responses, including a claimed archive entitlement. */
export const closureChecklistSchema = z.object({
    locationId: z.string().uuid(),
    generatedAt: z.string().datetime({ offset: true }),
    canArchive: z.literal(false),
    coverage: z.literal('legacy_readiness_only'),
    counts: z.object(Object.fromEntries(closureCountKeys.map(key => [key, z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)]))).strict(),
}).strict();

/** An audited closing receipt never grants archive permission. */
export const locationClosingSchema = z.object({
    locationId: z.string().uuid(), state: z.literal('closing'), eventId: z.string().uuid(),
    closedAt: z.string().datetime({ offset: true }), replayed: z.boolean(), canArchive: z.literal(false),
}).strict();
