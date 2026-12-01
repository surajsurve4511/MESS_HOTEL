/** Independent, identity-scoped workspace reads. Codex, 2026-10-07. */
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { subscriptionSchema } from '@/features/products/catalog'
import { platformRequest } from '@/features/products/api'

const subscriptionsSchema = z.object({ subscriptions: z.array(subscriptionSchema) })
const availabilitySchema = z.object({ allowed: z.boolean(), mode: z.enum(['disabled', 'test', 'live']), reason: z.string() })
const checkoutSchema = z.object({ checkout: z.object({ mess: availabilitySchema, restaurant: availabilitySchema, room_service: availabilitySchema }) })
const historySchema = z.object({ data: z.array(z.object({ id: z.string(), event_type: z.string(), amount_paise: z.number().nullable(), occurred_at: z.string() })) })

/** Keep read failures independent: unavailable payment history must not blank operational entry. */
export function useWorkspaceOverview(userId: string | undefined, organizationId: string | undefined) {
  const options = { enabled: Boolean(userId && organizationId), retry: false as const }
  const products = useQuery({ ...options, queryKey: ['workspace-products', userId, organizationId],
    queryFn: ({ signal }) => platformRequest('/products', subscriptionsSchema, undefined, undefined, undefined, signal) })
  const history = useQuery({ ...options, queryKey: ['workspace-payment-history', userId, organizationId],
    queryFn: ({ signal }) => platformRequest('/saas-billing/history', historySchema, undefined, undefined, undefined, signal) })
  const checkout = useQuery({ ...options, queryKey: ['workspace-checkout-status', userId, organizationId],
    queryFn: ({ signal }) => platformRequest('/saas-billing/checkout-status', checkoutSchema, undefined, undefined, undefined, signal) })
  const refresh = () => Promise.all([products.refetch(), history.refetch(), checkout.refetch()])
  return { products, history, checkout, refresh }
}
