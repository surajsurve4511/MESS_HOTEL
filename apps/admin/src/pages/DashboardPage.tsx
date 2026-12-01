/** Existing business-admin panel, expanded for client approvals and product monitoring. Codex, 2026-10-02. */
import { useState, useEffect, useRef, useCallback } from 'react'
import { Building2, RefreshCw, LogOut, Search } from 'lucide-react'
import { getProduct } from '@hospitalityos/product-catalogue'
import { adminApi, type TelemetryResponse } from '@/lib/api'
import type { ClientOrganization, ClientDirectory } from '@/lib/clients'
import type { AdminDirectoryQuery, AdminPlatformReporting } from '@hospitalityos/contracts/admin-transitions'
import { businessAccessActions } from '@hospitalityos/contracts/admin-transitions'
import supabase from '@/lib/supabase'
import BusinessAccessDialog, { type AccessAction } from '@/components/BusinessAccessDialog'
import BusinessAccessHistory from '@/components/BusinessAccessHistory'
import '../styles/admin.css'

const statuses = ['all','pending','pending_approval','active','suspended','rejected'] as const
const statusNames = ['Matching clients','Awaiting approval','Legacy pending approval','Approved','Suspended','Rejected']
const actionNames = { approve: 'Approve account', reject: 'Reject application', suspend: 'Suspend', restore: 'Restore access' }
type BillingStatus = Awaited<ReturnType<typeof adminApi.billingStatus>>
export default function DashboardPage() {
  const [directory, setDirectory] = useState<ClientDirectory | null>(null)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [telemetry, setTelemetry] = useState<TelemetryResponse | null>(null)
  const [reporting, setReporting] = useState<AdminPlatformReporting | null>(null)
  const [loading, setLoading] = useState(true)
  const [review, setReview] = useState<{ client: ClientOrganization; action: AccessAction } | null>(null)
  const [history, setHistory] = useState<ClientOrganization | null>(null)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<AdminDirectoryQuery['status']>('all')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const generation = useRef(0)
  const invalidate = useCallback(() => { ++generation.current }, [])
  const refresh = useCallback(async () => {
    const run = ++generation.current
    setLoading(true); setError(''); setDirectory(null); setBilling(null); setTelemetry(null); setReporting(null)
    try {
      const [data, configuration, tele, repo] = await Promise.all([
        adminApi.listOrganizations({search:term,status,page,limit:25}),
        adminApi.billingStatus(),
        adminApi.telemetry().catch(() => null),
        adminApi.reporting().catch(() => null),
      ])
      if (run !== generation.current) return
      setDirectory(data); setBilling(configuration); setTelemetry(tele); setReporting(repo)
    } catch (error: unknown) { if (run === generation.current) setError(error instanceof Error ? error.message : 'Unable to load clients') }
    finally { if (run === generation.current) setLoading(false) }
  }, [term, status, page])
  useEffect(() => {
    let live = true; queueMicrotask(() => { if (live) void refresh() })
    return () => { live = false; invalidate() }
  }, [refresh, invalidate])
  function finishReview(saved = false) {
    setReview(null); if (saved) setNotice('Business access change saved. Payment and product periods are unchanged.');
    void refresh();
  }
  async function signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) setError('Could not sign out. Please retry.')
  }
  const clients = directory?.clients ?? []
  function filterStatus(value: AdminDirectoryQuery['status']) { setPage(1); setStatus(value) }
  return <div className="admin-shell">
    <header className="admin-header"><div className="admin-brand"><img src="/brand/hospitalityos-mark.webp" alt="" width={32} height={32}/><div><strong>HospitalityOS</strong><span>Business control centre</span></div></div>
      <nav aria-label="Admin actions"><button disabled={loading || !!review} onClick={() => void refresh()}><RefreshCw size={16}/>Refresh</button><button onClick={() => void signOut()}><LogOut size={16}/>Sign out</button></nav>
    </header>
    <main className="admin-content">
      <div className="admin-heading"><p>PLATFORM OPERATOR</p><h1>Your clients, in one place.</h1><span>Review applications, approve business access and monitor each product subscription.</span></div>
      <section className="admin-stats" aria-label="All search-matched clients, not just this page">
        {statuses.map((value, index) => <button key={value} className="admin-stat" disabled={loading || !!review} onClick={() => filterStatus(value)}><span>{statusNames[index]}</span><strong>{directory ? directory.counts[value] : '—'}</strong></button>)}
      </section>
      {error && <p className="admin-alert" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {review && <BusinessAccessDialog key={`${review.client.id}:${review.action}`} client={review.client} action={review.action} close={() => finishReview()} saved={() => finishReview(true)}/>}
      {history && <BusinessAccessHistory key={history.id} id={history.id} name={history.name} close={() => setHistory(null)}/>}

      {/* Operational Health & Telemetry. IMP-11 / ADM-03 / ADM-06 */}
      <section className="admin-panel" aria-label="Operations and telemetry">
        <h2>Platform Operations & Integration Health</h2>
        <div className="admin-billing">
          <span>Database: <strong>{telemetry?.database.status || 'Checking…'}</strong></span>
          <span>Gateway: <strong>{billing?.mode === 'test' ? 'Razorpay TEST' : billing?.mode === 'live' ? 'Razorpay LIVE' : 'Not configured'}</strong></span>
          <span>Provider Integration: <strong>{telemetry?.billing.providerHealth.verifiedWorking ? 'Verified active integration' : 'Unverified with live traffic'}</strong></span>
          <span>Webhook Backlog: <strong>{telemetry ? `${telemetry.backlog.paymentWebhooks.failed || 0} failed (${telemetry.backlog.oldestUnresolvedIssueAgeMinutes ? `${telemetry.backlog.oldestUnresolvedIssueAgeMinutes}m old` : 'no backlog'})` : '—'}</strong></span>
          <span>Backup Status: <strong>{telemetry?.backupEvidence.status === 'verified' ? 'Verified snapshot' : 'Unknown'}</strong></span>
          <span>Incident Status: <strong>{telemetry?.incidentStatus.message || 'Operational'}</strong></span>
        </div>
        <p className="admin-muted">Configured API credentials and webhook secrets do not constitute verified operational health. Integration health requires captured transaction verification.</p>
      </section>

      {/* Subscription & Business Reporting. IMP-11 / ADM-07 / ACC-28 */}
      {reporting && (
        <section className="admin-panel" aria-label="Subscription reporting">
          <h2>Platform Subscription & Growth Metrics</h2>
          <div className="admin-stats" style={{ marginBottom: 16 }}>
            <div className="admin-stat">
              <span>Activation Rate</span>
              <strong>{reporting.activation.ratePercentage}%</strong>
              <span className="admin-muted">{reporting.activation.numerator} / {reporting.activation.denominator} approved non-test merchants</span>
            </div>
            <div className="admin-stat">
              <span>Paid Conversion</span>
              <strong>{reporting.paidConversion.ratePercentage}%</strong>
              <span className="admin-muted">{reporting.paidConversion.numerator} / {reporting.paidConversion.denominator} approved merchants</span>
            </div>
            <div className="admin-stat">
              <span>Monthly Recurring Revenue (MRR)</span>
              <strong>₹{reporting.mrr.paidMrrRupees.toLocaleString('en-IN')}</strong>
              <span className="admin-muted">{reporting.mrr.activePaidSubscriptionsCount} paid subscriptions · excludes {reporting.mrr.excludedTestOrDemoCount} test/demo orgs & {reporting.mrr.courtesyGrantsCount} courtesy grants</span>
            </div>
            <div className="admin-stat">
              <span>Overdue Collections</span>
              <strong>₹{(reporting.overdueCollections.overduePaise / 100).toLocaleString('en-IN')}</strong>
              <span className="admin-muted">{reporting.overdueCollections.count} past-due invoices</span>
            </div>
            <div className="admin-stat">
              <span>Ending Subscriptions</span>
              <strong>{reporting.cancellations.activeCancellationsCount}</strong>
              <span className="admin-muted">Subscriptions cancelling at cycle end</span>
            </div>
            <div className="admin-stat">
              <span>Support Access Load</span>
              <strong>{reporting.supportEffort.activeGrantsCount} grants</strong>
              <span className="admin-muted">{reporting.supportEffort.totalDurationHours} hrs cumulative active support</span>
            </div>
          </div>
          <p className="admin-muted">All subscription revenue strictly excludes test accounts, demo fixtures, and courtesy/troubleshooting access grants (ACC-28). Denominators are reported for all ratios.</p>
        </section>
      )}

      <section className="admin-panel"><h2>Subscription billing readiness</h2><div className="admin-billing"><span>Gateway configuration: <strong>{billing?.mode === 'test' ? 'Razorpay TEST — no real money' : 'Not verified'}</strong></span><span>Product plans: <strong>{billing ? `${billing.plansConfigured}/6` : 'Unknown'}</strong></span><span>Webhook secret: <strong>{billing ? billing.webhookConfigured ? 'Configured' : 'Setup required' : 'Unknown'}</strong></span></div><p className="admin-muted">A configured secret does not prove webhook delivery. Paid access requires a verified captured charge. Approval is not payment; legacy manual plan activation is not shown here.</p></section>
      <section className="admin-panel"><div className="admin-toolbar"><h2>Client directory</h2><form className="admin-search" onSubmit={event => {event.preventDefault();setPage(1);setTerm(search.trim())}}><Search size={16} aria-hidden="true"/><input aria-label="Search clients" maxLength={100} placeholder="Business, ID, owner or email" value={search} onChange={event => setSearch(event.target.value)}/><button disabled={loading || !!review}>Search</button></form><label>Status<select disabled={!!review} value={status} onChange={event => filterStatus(event.target.value as AdminDirectoryQuery['status'])}>{statuses.map((value,index)=><option key={value} value={value}>{statusNames[index]}</option>)}</select></label></div>
        <p className="admin-muted">Search and counts cover every matching business. Status filters affect the directory; overview counts include all statuses matching the search.</p>
        {loading && <p role="status">Refreshing clients…</p>}
        <div className="admin-table-scroll"><table><thead><tr><th>Business</th><th>Owner</th><th>Approval</th><th>Products & subscriptions</th><th>Actions</th></tr></thead><tbody>{clients.map(client => <tr key={client.id}>
          <td><strong className="admin-business"><Building2 size={16}/>{client.name}{client.is_test && <span style={{ marginLeft: 6, fontSize: 10, background: 'var(--hos-border)', padding: '2px 6px', borderRadius: 4 }}>TEST / DEMO</span>}</strong><span className="admin-muted">{client.business_tag || 'No business ID'} · {client.type}</span><span className="admin-muted">Joined {new Date(client.created_at).toLocaleDateString('en-IN')}</span></td>

          <td><strong>{client.owner?.name || 'Owner unavailable'}</strong><span className="admin-muted">{client.owner?.email || 'No email'}</span></td>
          <td><span className={`admin-status admin-status-${statuses.includes(client.approval_status as typeof statuses[number]) ? client.approval_status : 'unknown'}`}>{client.approval_status}</span></td>
          <td>{client.products?.length ? client.products.map(product => <div className="admin-subscription" key={product.product_id}><strong>{getProduct(product.product_id)?.name || product.product_id}</strong><span>{product.plan_id} · {product.status}</span>{product.current_period_end && <span className="admin-muted">Until {new Date(product.current_period_end).toLocaleDateString('en-IN')}{product.cancel_at_period_end ? ' · renewal cancelled' : ''}</span>}</div>) : <span className="admin-muted">No product subscriptions yet</span>}</td>
          <td><div className="admin-actions">{businessAccessActions(client.approval_status).map(action=><button key={action} className={action === 'approve' || action === 'restore' ? 'admin-primary' : undefined} disabled={!!review || loading} onClick={() => setReview({client,action})}>{actionNames[action]}</button>)}<button disabled={!!review || loading} onClick={() => setHistory(client)}>Access history</button></div></td>
        </tr>)}</tbody></table></div>
        {directory && !loading && !clients.length && <p className="admin-empty">No clients on this page match the search or status.</p>}
        {directory && <nav className="admin-actions" aria-label="Client directory pages"><button disabled={loading || !!review || page === 1} onClick={() => setPage(value => value-1)}>Previous</button><span>Page {page} of {Math.max(1,Math.ceil(directory.total/directory.limit))} · {directory.total} matching this status</span><button disabled={loading || !!review || page*directory.limit >= directory.total} onClick={() => setPage(value => value+1)}>Next</button></nav>}
      </section>
    </main>
  </div>
}
