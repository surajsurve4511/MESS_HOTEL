/** Inventory input and same-request persistence checks; no provider calls. Codex, 2026-10-14. */
import { expect, it, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { ingredientInput, movementInput, readInventoryDraft, saveInventoryDraft, type InventoryDraft } from './inventoryClient'
import ProductsPage from '@/platform/products/ProductsPage'
const site = '10000000-0000-4000-8000-000000000001'
const request = '10000000-0000-4000-8000-000000000002'
const ingredient = '10000000-0000-4000-8000-000000000003'
const draft: InventoryDraft = { kind: 'movement', body: { messId: site, ingredientId: ingredient, requestId: request, qty: 1.001, type: 'in' } }
afterEach(() => vi.unstubAllGlobals())
it('the public catalogue renders all products without account verification or loading text', () => {
  const html = renderToStaticMarkup(createElement(ProductsPage))
  for (const name of ['MessMaster','DineMaster','StayServe']) expect(html).toContain(name)
  expect(html).not.toContain('Loading products')
})
it('stock quantities reject zero, negatives, excessive precision and nonfinite values', () => {
  for (const qty of [0,-1,0.0001,1000001,NaN,Infinity]) expect(movementInput.safeParse({ ...draft.body, qty }).success).toBe(false)
  for (const qty of [0.001,1.001,1000000]) expect(movementInput.safeParse({ ...draft.body, qty }).success).toBe(true)
})
it('stock operations require location, request and ingredient identities', () => {
  for (const key of ['messId','requestId','ingredientId']) expect(movementInput.safeParse({ ...draft.body, [key]: '' }).success).toBe(false)
})
it('ingredients require explicit valid stock units and bounded names', () => {
  const input = { messId: site, id: ingredient, name: ' Rice ', unit: 'kg', category: 'Grain' }
  expect(ingredientInput.parse(input).name).toBe('Rice')
  expect(ingredientInput.safeParse({ ...input, name: '' }).success).toBe(false)
  expect(ingredientInput.safeParse({ ...input, unit: 'bag' }).success).toBe(false)
})
it('an exact persisted request survives reload with the same identity and quantity', () => {
  const map = new Map<string,string>()
  const storage = { getItem: (k:string) => map.get(k) ?? null, setItem: (k:string,v:string) => { map.set(k,v) } }
  saveInventoryDraft(storage, 'scope', draft)
  expect(readInventoryDraft(storage, 'scope', site)).toEqual(draft)
})
it('storage failure, altered readback and wrong-location drafts fail closed', () => {
  expect(() => saveInventoryDraft({ getItem: () => null, setItem: () => {} }, 'scope', draft)).toThrow()
  expect(() => saveInventoryDraft({ getItem: () => null, setItem: () => { throw Error('unavailable') } }, 'scope', draft)).toThrow()
  expect(() => readInventoryDraft({ getItem: () => JSON.stringify(draft) }, 'scope', request)).toThrow()
  expect(() => readInventoryDraft({ getItem: () => 'corrupt' }, 'scope', site)).toThrow()
})

it('only an explicit uncommitted shortage unlocks correction; ambiguous and conflicting writes retain their draft', async () => {
  const { inventoryNotRecorded } = await import('./inventoryClient')
  const { PlatformRequestError } = await import('@/features/products/api')
  expect(inventoryNotRecorded(new PlatformRequestError('Shortage', 409, 'INVENTORY_INSUFFICIENT', 'not_recorded'))).toBe(true)
  for (const error of [new Error('Network lost'), new PlatformRequestError('Shortage', 409, 'INVENTORY_INSUFFICIENT'),
    new PlatformRequestError('Conflict', 409, 'INVENTORY_REQUEST_CONFLICT', 'not_recorded'),
    new PlatformRequestError('Unknown', 503, 'INVENTORY_INSUFFICIENT', 'not_recorded')]) expect(inventoryNotRecorded(error)).toBe(false)
})
