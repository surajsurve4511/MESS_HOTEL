/** Typed inventory requests and durable same-tab retry drafts. Codex, 2026-10-14. */
import { z } from 'zod'
import { platformRequest, PlatformRequestError } from '@/features/products/api'

const base = { messId: z.string().uuid() }
export const ingredientInput = z.object({ ...base, id: z.string().uuid(), name: z.string().trim().min(1).max(100),
  unit: z.enum(['kg','g','L','ml','piece']), category: z.string().trim().min(1).max(50) }).strict()
export const movementInput = z.object({ ...base, requestId: z.string().uuid(), ingredientId: z.string().uuid(),
  qty: z.number().finite().positive().max(1000000).refine(value => Math.abs(value * 1000 - Math.round(value * 1000)) < 0.0000001), type: z.enum(['in','out','waste']) }).strict()
export const inventoryDraft = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ingredient'), body: ingredientInput }).strict(),
  z.object({ kind: z.literal('movement'), body: movementInput }).strict(),
])
export type InventoryDraft = z.infer<typeof inventoryDraft>
const item = z.object({ id: z.string().uuid(), name: z.string(), unit: z.string().nullable(), category: z.string().nullable(),
  current_stock: z.coerce.number().finite().nonnegative().nullable(), last_updated: z.string().nullable() })
export const inventoryResponse = z.object({ items: z.array(item) })
/** Validate response data; no automatic writes or retries are issued. */
export const loadInventory = (messId: string, signal?: AbortSignal) =>
  platformRequest(`/restaurant-inventory?messId=${encodeURIComponent(messId)}`, inventoryResponse, undefined, undefined, undefined, signal)
export async function sendInventoryDraft(draft: InventoryDraft) {
  const input = inventoryDraft.parse(draft)
  if (input.kind === 'ingredient') return platformRequest('/restaurant-inventory/ingredients',
    z.object({ id: z.string().uuid(), name: z.string(), unit: z.string(), category: z.string() }), input.body)
  return platformRequest('/restaurant-inventory/movements', z.object({ request_id: z.string().uuid(), transaction_id: z.string().uuid(),
    current_stock: z.number().finite().nonnegative(), deduplicated: z.boolean() }), input.body)
}
/** A persisted and verified exact draft is required before sending a stock-changing request. */
export function saveInventoryDraft(storage: Pick<Storage, 'getItem'|'setItem'>, key: string, draft: InventoryDraft) {
  const serialized = JSON.stringify(inventoryDraft.parse(draft))
  storage.setItem(key, serialized)
  if (storage.getItem(key) !== serialized) throw Error('Retry draft could not be saved. No change was sent.')
}
/** Invalid or wrong-location persisted data never becomes a new stock request. */
export function readInventoryDraft(storage: Pick<Storage, 'getItem'>, key: string, messId: string): InventoryDraft | null {
  const serialized = storage.getItem(key)
  if (serialized === null) return null
  const draft = inventoryDraft.parse(JSON.parse(serialized))
  if (draft.body.messId !== messId) throw Error('Saved request belongs to another location.')
  return draft
}

/** Only an explicit atomic rejection permits replacing a saved stock request. */
export function inventoryNotRecorded(error: unknown): boolean {
  return error instanceof PlatformRequestError && error.status === 409
    && error.code === 'INVENTORY_INSUFFICIENT' && error.outcome === 'not_recorded'
}
