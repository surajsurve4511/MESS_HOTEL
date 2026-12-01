/** Explicit owner confirmation and replay-safe closing requests. Codex, 2026-10-02. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { locationClosingSchema } from '@hospitalityos/contracts/locations'
import { messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

/** Keep the submitted key/reason unchanged after a timeout; refresh verifies server-owned state. */
export default function LocationClosingControls({ locationId, lifecycleState }: { locationId: string; lifecycleState?: string }) {
  const { organization, user } = useAuthStore()
  const queryClient = useQueryClient()
  const [key] = useState(() => typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : null)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const mutation = useMutation({
    mutationFn: async () => {
      if (!key) throw new Error('Open the workspace over HTTPS or localhost to create a secure retry key.')
      const parsed = locationClosingSchema.safeParse(await messesApi.beginClosing(locationId, { key, reason: reason.trim() }))
      if (!parsed.success) throw new Error('Closure response could not be verified. Refresh or retry the same request.')
      return parsed.data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messes'] })
      void queryClient.invalidateQueries({ queryKey: ['closure-checklist'] })
    },
  })
  if (!organization || organization.owner_id !== user?.id) return null
  if (lifecycleState === 'closing' || mutation.isSuccess) return <p role="status" className="hos-location-warning">This location is closing. Finish existing obligations using its operational screens. New commitments are blocked; history is retained. Review the closeout checklist below before archival.</p>
  if (lifecycleState !== 'active') return <p>Closing controls are unavailable until the location lifecycle migration and active status are verified.</p>
  return <form className="hos-location-closing" onSubmit={event => { event.preventDefault(); if (confirmed && reason.trim().length >= 5) { setAttempted(true); mutation.mutate() } }}>
    <h3>Start closing this location</h3>
    {!key && <p role="alert">Open the workspace over HTTPS or localhost to enable secure closing requests.</p>}
    <p>This stops new memberships, renewals, orders, stay extensions and reservations. Existing fulfilment, attendance, receipts and stay checkout remain available under your current access. It does not erase records, refund customers or archive the site. Reopening is not available in this release.</p>
    <label htmlFor="closing-reason">Closure reason</label>
    <textarea id="closing-reason" required minLength={5} maxLength={500} value={reason} disabled={attempted} onChange={event => setReason(event.target.value)} />
    <label className="hos-location-confirm"><input type="checkbox" checked={confirmed} disabled={mutation.isPending} onChange={event => setConfirmed(event.target.checked)} />I understand new commitments will stop and this does not resolve existing obligations.</label>
    {mutation.isError && <p role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Closure could not be verified. Refresh or retry the same request.'}</p>}
    <button className="btn-primary" type="submit" disabled={!key || !confirmed || reason.trim().length < 5 || mutation.isPending}>{mutation.isPending ? 'Verifying closure…' : attempted ? 'Retry same closure request' : 'Start closing'}</button>
  </form>
}
