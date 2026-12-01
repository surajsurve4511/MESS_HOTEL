/** Reconcile location preferences with server-owned records. Codex, 2026-10-02. */
import type { Mess } from '../../types/database.ts'
export type { Mess } from '../../types/database.ts'

export interface LocationPreference {
  organizationId: string
  locationId: string
}

/**
 * Return a fresh active location, never a persisted object.
 * @param messes Authorized server records; inactive/foreign records are ignored.
 * @param organizationId Current owning business, or null before verification.
 * @param preference Identifier-only preference; a different business's preference is ignored.
 * @returns A current active record, or null when none exists. Does not throw.
 */
export function reconcileLocation(messes: Mess[], organizationId: string | null, preference: LocationPreference | null): Mess | null {
  const available = messes.filter(mess => mess.org_id === organizationId && mess.is_active)
  const preferredId = preference?.organizationId === organizationId ? preference.locationId : null
  return available.find(mess => mess.id === preferredId) ?? available[0] ?? null
}

/**
 * Decode identifier preferences and discard legacy persisted location objects.
 * @param value Untrusted persisted state.
 * @returns Valid identifier preferences, otherwise null. Does not throw.
 */
export function readLocationPreference(value: unknown): LocationPreference | null {
  if (!value || typeof value !== 'object' || !('locationPreference' in value)) return null
  const preference = value.locationPreference
  if (!preference || typeof preference !== 'object') return null
  if (!('organizationId' in preference) || !('locationId' in preference)) return null
  return typeof preference.organizationId === 'string' && typeof preference.locationId === 'string'
    ? { organizationId: preference.organizationId, locationId: preference.locationId } : null
}
