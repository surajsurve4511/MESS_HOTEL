import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { platformRequest } from '@/features/products/api'
import { subscriptionSchema } from '@/features/products/catalog'
import { useAuthStore } from '@/stores/authStore'

const productAccessSchema = z.object({ subscriptions: z.array(subscriptionSchema) })
/** Identity/business scoped, abortable verification; errors never unlock cached access. */
export function useProductAccess() {
  const { user, organization } = useAuthStore()
  return useQuery({
    queryKey: ['product-access', user?.id, organization?.id],
    queryFn: ({ signal }) => platformRequest('/products', productAccessSchema, undefined, undefined, undefined, signal),
    enabled: !!user && organization?.approval_status === 'active',
    staleTime: 0, refetchInterval: 60_000,
  })
}

