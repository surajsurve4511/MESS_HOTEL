/** Verify location context before mounting operational screens. Codex, 2026-10-02. */
import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useLocations } from './useLocations'
import { useAuthStore } from '@/stores/authStore'
import { reconcileLocation } from './locationSelection.ts'

const ACCOUNT_PATHS = new Set(['/platform', '/team', '/settings', '/global', '/messes'])

/** Render setup/error states instead of mounting a screen with unverified location data. */
export default function LocationBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { organization, user, locationPreference, setMesses, activeMess } = useAuthStore()
  const locations = useLocations()
  const selected = reconcileLocation(locations.data ?? [], organization?.id ?? null, locationPreference)
  useEffect(() => {
    if (locations.isSuccess && !locations.isFetching) setMesses(locations.data)
    else if (locations.isError) setMesses([])
  }, [locations.data, locations.isSuccess, locations.isError, locations.isFetching, setMesses])
  if (ACCOUNT_PATHS.has(pathname)) return children
  if (organization?.approval_status !== 'active') return <section className="page-container"><h1>Business operations unavailable</h1><p>Organization approval is required before using operational screens.</p><Link className="btn-primary" to="/pending-approval">View account status</Link></section>
  if (locations.isError) return <section className="page-container" role="alert"><h1>Locations could not be loaded</h1><p>Your saved selection cannot be used until access is verified.</p><button className="btn-primary" onClick={() => void locations.refetch()}>Retry</button></section>
  if (locations.isPending || locations.isFetching || selected?.id !== activeMess?.id) return <p className="page-container" role="status">Verifying location access…</p>
  if (!selected && locations.data?.some(location => location.org_id === organization?.id)) return <section className="page-container"><h1>No active location available</h1><p>Your existing locations are still recorded, but none is available for operations. {organization?.owner_id === user?.id ? 'Review their status in Business locations.' : 'Ask your business owner to review location status and access.'}</p>{organization?.owner_id === user?.id && <Link className="btn-primary" to="/messes">Review business locations</Link>}</section>
  if (!selected) return <section className="page-container"><h1>No location selected</h1><p>{organization?.owner_id === user?.id ? 'Create your first real business location to begin. No sample data has been added.' : 'Ask your business owner to set up a location and grant you access.'}</p>{organization?.owner_id === user?.id && <Link className="btn-primary" to="/messes">Set up your first location</Link>}</section>
  return <>{selected.lifecycle_state === 'closing' && <p className="page-container" role="status">This location is closing. Complete existing obligations only; new commitments are blocked.</p>}{children}</>
}
