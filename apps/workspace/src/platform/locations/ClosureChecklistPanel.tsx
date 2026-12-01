import LocationArchiveControls from './LocationArchiveControls'
/** Read-only owner obligation discovery; no closing/archive action. Codex, 2026-10-02. */
import { useQuery } from '@tanstack/react-query'
import { closureChecklistSchema, closureCountKeys, type ClosureCountKey } from '@hospitalityos/contracts/locations'
import { messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import './locations.css'
import LocationClosingControls from './LocationClosingControls'

const LABELS: Record<ClosureCountKey, string> = {
  active_members: 'Active or paused members', member_credit_balances: 'Members with remaining/unknown credits',
  invoice_balances: 'Invoices with unmatched receipt balances', open_pos_orders: 'Open POS orders',
  unsettled_tabs: 'Unsettled tabs / unknown payment methods', open_restaurant_orders: 'Open restaurant orders',
  unpaid_restaurant_orders: 'Unpaid restaurant orders', active_table_sessions: 'Active table guest sessions',
  active_stays: 'Active room stays', room_folio_balances: 'Unsettled room folios',
  open_service_orders: 'Open room-service orders', open_reservations: 'Open reservations',
  pending_dispatches: 'Pending dispatches', inventory_balances: 'Inventory items with remaining/unknown stock',
}

/** Render complete, validated counts; an error or zero counts can never enable archival. */
export default function ClosureChecklistPanel({ locationId, locationName, lifecycleState, onClose }: { locationId: string; locationName: string; lifecycleState?: string; onClose: () => void }) {
  const { organization, user } = useAuthStore()
  const query = useQuery({
    queryKey: ['closure-checklist', organization?.id, user?.id, locationId],
    queryFn: async ({ signal }) => closureChecklistSchema.parse(await messesApi.closureChecklist(locationId, signal)),
    enabled: !!organization && !!user && organization.owner_id === user.id,
    staleTime: 0,
  })
  return <section className="card hos-location-checklist" aria-labelledby="closure-title">
    <header><h2 id="closure-title">Closure checklist · {locationName}</h2><button className="btn-secondary" onClick={onClose} aria-label="Close obligation checklist">Close checklist</button></header>
    <p>This is a read-only snapshot of existing obligations. Counts overlap and must not be added as a customer total. It does not close the location.</p>
    {query.isPending || query.isFetching ? <p role="status">Loading current obligations…</p> : query.isError ? <div role="alert"><p>The complete checklist could not be loaded. No location status was changed.</p><button className="btn-primary" onClick={() => void query.refetch()}>Retry checklist</button></div> : query.data && <>
      <p>Checked {new Date(query.data.generatedAt).toLocaleString('en-IN')} <button className="btn-secondary" onClick={() => void query.refetch()}>Refresh counts</button></p>
      <dl>{closureCountKeys.map(key => <div key={key}><dt>{LABELS[key]}</dt><dd>{query.data.counts[key]}</dd></div>)}</dl>
    </>}
    <p className="hos-location-warning">These counts are an initial review. After starting closure, use the closeout controls to resolve contract, refund, meal and staff obligations. Archive is available only when the authoritative closeout check permits it; history is retained and guest links are revoked.</p>
    <LocationClosingControls locationId={locationId} lifecycleState={lifecycleState} />
    {(lifecycleState === 'closing' || lifecycleState === 'archived') && (
      <LocationArchiveControls key={`${organization?.id}:${user?.id}:${locationId}:${lifecycleState}`} locationId={locationId} lifecycleState={lifecycleState} />
    )}
  </section>
}
