/** Types for the shared runtime closure-checklist contract. Codex, 2026-10-02. */
import type { ZodType } from 'zod';

export type ClosureCountKey = 'active_members' | 'member_credit_balances' | 'invoice_balances' | 'open_pos_orders'
  | 'unsettled_tabs' | 'open_restaurant_orders' | 'unpaid_restaurant_orders' | 'active_table_sessions'
  | 'active_stays' | 'room_folio_balances' | 'open_service_orders' | 'open_reservations'
  | 'pending_dispatches' | 'inventory_balances';
export interface ClosureChecklist {
  locationId: string
  generatedAt: string
  canArchive: false
  coverage: 'legacy_readiness_only'
  counts: Record<ClosureCountKey, number>
}
export const closureCountKeys: readonly ClosureCountKey[];
export const closureChecklistSchema: ZodType<ClosureChecklist>;
export interface LocationClosing {
  locationId: string
  state: 'closing'
  eventId: string
  closedAt: string
  replayed: boolean
  canArchive: false
}
export const locationClosingSchema: ZodType<LocationClosing>;
