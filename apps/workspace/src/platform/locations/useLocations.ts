import { useQuery } from '@tanstack/react-query'
import { messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

/** Scope location lists by identity and business; abort obsolete requests on navigation/logout. */
export function useLocations() {
  const { user, organization } = useAuthStore()
  return useQuery({
    queryKey: ['messes', organization?.id, user?.id],
    queryFn: messesApi.list,
    enabled: !!user && ['active', 'pending'].includes(organization?.approval_status ?? ''),
    staleTime: 0,
  })
}

