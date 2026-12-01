/** Typed client records and local monitoring filters. Codex, 2026-10-02. */
export interface ClientOrganization {
  id: string
  name: string
  type: string | null
  approval_status: string
  business_tag: string | null
  created_at: string
  is_test?: boolean
  owner: { name: string; email: string | null; phone: string | null } | null
  products: { product_id: string; plan_id: string | null; status: string; current_period_end: string | null; cancel_at_period_end: boolean | null }[]
}
export interface ClientDirectory {
  page: number; limit: number; total: number;
  counts: { all: number; pending: number; pending_approval: number; active: number; suspended: number; rejected: number };
  clients: ClientOrganization[];
}
/** Filter displayed clients; no remote mutations or customer metadata logging. */
export function filterClients(clients: ClientOrganization[], search: string, status: string) {
  const term = search.trim().toLowerCase()
  return clients.filter(client => (status === 'all' || client.approval_status === status)
    && [client.name, client.business_tag, client.owner?.name, client.owner?.email]
      .some(value => value?.toLowerCase().includes(term)))
}
