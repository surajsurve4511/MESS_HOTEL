/** Shared commercial catalogue and subscription schemas. Codex, 2026-10-01. */
import { z } from 'zod'
import { products as definitions, hasProductAccess } from '@hospitalityos/product-catalogue'
import { productSchema, type ProductSubscription } from '@hospitalityos/contracts'

export { productIdSchema, productSchema, subscriptionSchema } from '@hospitalityos/contracts'
export type { Product, ProductSubscription } from '@hospitalityos/contracts'
export const products = z.array(productSchema).parse(definitions)
export const rupees = (paise:number) => new Intl.NumberFormat('en-IN',{ style:'currency',currency:'INR',maximumFractionDigits:2 }).format(paise/100)
/** Display mirrors server access; the server remains authoritative. */
export function activeSubscription(subscription:ProductSubscription | null | undefined,now=Date.now()) {
  return hasProductAccess(subscription, now)
}
