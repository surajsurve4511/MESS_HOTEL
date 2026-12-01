/** Explicit obligation resolution, audited archive, and safe restore. Codex, 2026-10-16. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

interface Closeout { locationId: string; canArchive: boolean; counts: Record<string, number> }

const BLOCKER_LINKS: Record<string, { to: string; text: string }> = {
  active_members: { to: '/mess/members', text: 'Manage members →' },
  member_credit_balances: { to: '/mess/dues', text: 'Resolve balances →' },
  invoice_balances: { to: '/mess/dues', text: 'Settle invoices →' },
  open_meal_sessions: { to: '/mess/attendance', text: 'Close sessions →' },
  open_restaurant_orders: { to: '/restaurant/orders', text: 'Review orders →' },
  unpaid_restaurant_orders: { to: '/restaurant/orders', text: 'Settle unpaid →' },
  open_pos_orders: { to: '/restaurant/orders', text: 'Review POS →' },
  unsettled_tabs: { to: '/restaurant/tabs', text: 'Settle tabs →' },
  active_table_sessions: { to: '/restaurant/tables', text: 'Clear tables →' },
  active_stays: { to: '/room-service/rooms', text: 'Check out stays →' },
  room_folio_balances: { to: '/room-service/folios', text: 'Settle folios →' },
  open_service_orders: { to: '/room-service/orders', text: 'Complete orders →' },
}

/** Staff access is revoked only by an explicit owner action, after fulfilment is complete. */
export default function LocationArchiveControls({ locationId, lifecycleState }: { locationId: string; lifecycleState?: string }) {
  const { user, organization } = useAuthStore()
  const cache = useQueryClient()
  const [reason, setReason] = useState('')
  const [saved, setSaved] = useState<{ path: string; key: string; reason: string } | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const isArchived = lifecycleState === 'archived'

  const query = useQuery({
    queryKey: ['fixed-closeout', organization?.id, user?.id, locationId],
    queryFn: () => apiRequest<Closeout>(`/v1/locations/${locationId}/closeout`),
    enabled: !isArchived,
  })

  const mutation = useMutation({
    mutationFn: async (path: string) => {
      const request = saved ?? { path, key: crypto.randomUUID(), reason: reason.trim() }
      setSaved(request)
      return apiRequest(`/v1/locations/${locationId}/${request.path}`, {
        method: 'POST',
        body: JSON.stringify({ key: request.key, reason: request.reason }),
      })
    },
    onSuccess: () => {
      setSaved(null)
      setReason('')
      setConfirmed(false)
      void cache.invalidateQueries({ queryKey: ['messes'] })
      void cache.invalidateQueries({ queryKey: ['fixed-closeout'] })
      void cache.invalidateQueries({ queryKey: ['closure-checklist'] })
    },
  })

  if (isArchived) {
    return (
      <section className="hos-location-restore" style={{ marginTop: '24px', padding: '16px', background: 'var(--color-bg-elevated, #F8F9FA)', border: '1px solid var(--color-border, #E5E7EB)', borderRadius: '8px' }}>
        <h3>Reopen location availability</h3>
        <p>Restoring a location reopens availability for new operations only. It does <strong>not</strong> resurrect expired member contracts, checked-out stays, or revoked guest tokens.</p>
        <label>
          Reason for reopening
          <input
            value={saved?.reason ?? reason}
            disabled={!!saved}
            onChange={e => setReason(e.target.value)}
            minLength={5}
            maxLength={500}
            placeholder="Reason for reopening availability (min 5 chars)"
            style={{ width: '100%', minHeight: '44px', margin: '8px 0', padding: '8px 12px' }}
          />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0' }}>
          <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          I understand this restores operational availability only and does not reactivate historical commitments.
        </label>
        <button
          className="btn-primary"
          disabled={!confirmed || reason.trim().length < 5 || mutation.isPending}
          onClick={() => mutation.mutate('restore')}
          style={{ minHeight: '44px', marginTop: '12px' }}
        >
          {mutation.isPending ? 'Restoring availability…' : 'Restore location'}
        </button>
        {mutation.isError && <p role="alert" style={{ color: '#DC2626', marginTop: '8px' }}>{mutation.error.message}</p>}
      </section>
    )
  }

  return (
    <section style={{ marginTop: '24px' }}>
      <h3>Resolve obligations and archive</h3>
      <p>Finish contract cancellations, collections, fee credits and returned refunds in Members and Finance. Close meal sessions in Attendance. Resolve every listed blocker before archival.</p>
      {query.isLoading && <p role="status">Checking obligations…</p>}
      {query.error && <p role="alert">{query.error.message}</p>}
      <button className="btn-secondary" onClick={() => void query.refetch()} style={{ minHeight: '44px', marginBottom: '12px' }}>
        Refresh obligations
      </button>
      {query.data && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0', display: 'grid', gap: '8px' }}>
          {Object.entries(query.data.counts).map(([name, count]) => {
            const link = BLOCKER_LINKS[name]
            const hasBlocker = count > 0
            return (
              <li
                key={name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  background: hasBlocker ? 'rgba(239, 68, 68, 0.08)' : 'var(--color-bg-elevated, #F8F9FA)',
                  border: `1px solid ${hasBlocker ? '#FCA5A5' : 'var(--color-border-light, #E5E7EB)'}`,
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                }}
              >
                <span>
                  <strong style={{ color: hasBlocker ? '#DC2626' : 'inherit' }}>
                    {count > 0 ? '⚠️' : '✓'} {name.replaceAll('_', ' ')}:
                  </strong>{' '}
                  {count}
                </span>
                {hasBlocker && link && (
                  <Link
                    to={link.to}
                    style={{
                      color: 'var(--color-primary, #E65100)',
                      fontWeight: 600,
                      textDecoration: 'underline',
                      textUnderlineOffset: '2px',
                      fontSize: '0.8rem',
                    }}
                  >
                    {link.text}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <label>
        Reason{' '}
        <input
          value={saved?.reason ?? reason}
          disabled={!!saved}
          onChange={e => setReason(e.target.value)}
          minLength={5}
          maxLength={500}
          style={{ width: '100%', minHeight: '44px', margin: '8px 0', padding: '8px 12px' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0' }}>
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        I have reviewed the obligations and intend this action.
      </label>
      <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary, #666)' }}>
        Resolve staff access revokes this location’s staff assignments and pending invitations. Archive preserves history and revokes guest links. Recent owner MFA is required.
      </p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '12px' }}>
        <button
          className="btn-secondary"
          disabled={!confirmed || reason.trim().length < 5 || mutation.isPending || (!!saved && saved.path !== 'resolve-access')}
          onClick={() => mutation.mutate('resolve-access')}
          style={{ minHeight: '44px' }}
        >
          Resolve staff access
        </button>
        <button
          className="btn-primary"
          disabled={!confirmed || reason.trim().length < 5 || mutation.isPending || !query.data?.canArchive || (!!saved && saved.path !== 'archive')}
          onClick={() => mutation.mutate('archive')}
          style={{ minHeight: '44px' }}
        >
          Archive location
        </button>
      </div>
      {mutation.error && <p role="alert" style={{ color: '#DC2626', marginTop: '8px' }}>{mutation.error.message} Retry the same action after resolving the issue.</p>}
    </section>
  )
}
