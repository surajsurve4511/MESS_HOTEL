/** Account product selection, trials, recurring billing and operational entry points. Codex, 2026-10-01. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Building2, RefreshCw } from 'lucide-react'
import { z } from 'zod'
import { activeSubscription, products, rupees } from '@/features/products/catalog'
import { platformRequest } from '@/features/products/api'
import { startCheckout } from '@/features/products/checkout'
import { useAuthStore } from '@/stores/authStore'
import '@/features/products/platform.css'
import { productHome } from './productNavigation'
import { useWorkspaceOverview } from './useWorkspaceOverview'
import WorkspaceWelcome, { WorkspaceLoading } from './WorkspaceWelcome'

export default function ProductWorkspacePage() {
  const { organization,user,activeMess }=useAuthStore()
  const overview=useWorkspaceOverview(user?.id,organization?.id)
  const subscriptions=overview.products.data?.subscriptions ?? []
  const history=overview.history.data?.data ?? []
  const checkout=overview.checkout.isSuccess ? overview.checkout.data.checkout : null
  const loading=overview.products.isPending
  const verified=overview.products.isSuccess
  const refreshing=overview.products.isFetching || overview.history.isFetching || overview.checkout.isFetching
  const refresh=overview.refresh
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const owner=Boolean(organization?.owner_id===user?.id)
  const approved=organization?.approval_status==='active'
  async function act(key:string,action:()=>Promise<unknown>,message:string) {
    setBusy(key);setError('');setNotice('')
    try { await action();setNotice(message);await refresh() }
    catch(error) { setError(error instanceof Error ? error.message:'The operation failed') }
    finally { setBusy('') }
  }
  return <div className="hos-platform"><header className="hos-topbar"><Link className="hos-brand" to="/products"><Building2 size={22}/>HospitalityOS</Link><nav><Link to={owner ? "/team" : "/dashboard"}>{owner ? "Team & access" : "Dashboard"}</Link><button className="hos-button hos-secondary" onClick={()=>void refresh()} disabled={refreshing || !!busy}><RefreshCw size={15}/>Refresh</button></nav></header>
    <main className="hos-content"><div className="hos-heading"><p className="hos-eyebrow">YOUR BUSINESS WORKSPACE</p><h1>{organization?.name || 'Your products'}</h1><p>Three independently subscribed products. Keep your data readable after expiry; operational changes require active access.</p></div>
      <WorkspaceWelcome owner={owner} approved={approved} locationName={activeMess?.name ?? null} messActive={approved && verified && activeSubscription(subscriptions.find(item=>item.product_id==='mess'))} verified={verified} />
      {error && <p className="hos-alert" role="alert">{error}</p>}{notice && <p className="hos-notice" role="status">{notice}</p>}
      {loading && <WorkspaceLoading />}
      {overview.products.isError && <div className="hos-alert" role="alert"><strong>Product access could not be loaded.</strong><p>Your records have not been removed. Retry before starting a trial or opening a product.</p><button className="hos-button hos-secondary" disabled={refreshing} onClick={()=>void refresh()}>Retry workspace</button></div>}
      {overview.checkout.isError && <p className="hos-notice" role="status">Checkout availability is temporarily unavailable. Product access is shown separately; new checkout is disabled until verified.</p>}
      {!owner && <p className="hos-notice">Only your business owner can start trials, subscribe or cancel billing.</p>}
      {!approved && <p className="hos-notice">Your business is not approved for operations yet. You can <Link to="/messes">configure a real location</Link> while awaiting review. Trials and checkout remain unavailable until approval.</p>}
      {verified && <section className="hos-grid" aria-label="Your products">{products.map(product=>{
        const subscription=subscriptions.find(item=>item.product_id===product.id)
        const active=activeSubscription(subscription)
        const sale=checkout?.[product.id]
        return <article className="hos-product" key={product.id}><div className="hos-card-top"><span className="hos-badge">{active ? subscription?.status==='trial' ? 'Trial active':'Subscription active' : subscription ? 'Inactive / awaiting payment':'Not activated'}</span></div><h2>{product.name}</h2><p>{product.audience}</p>
          <p className="hos-notice">{product.id==='mess' ? 'Fixed-period MessMaster pilot; meal packs are excluded.' : 'Preview only — not available for new paid subscriptions.'}</p>
          {sale && <p className="hos-small">{sale.reason}</p>}
          {subscription?.current_period_end && <p className="hos-small">Access period ends {new Date(subscription.current_period_end).toLocaleDateString('en-IN')}{subscription.cancel_at_period_end ? ' · renewal cancelled':''}</p>}
          {approved && !loading && subscription && <Link className="hos-button" to={productHome(product.id)}>{active ? `Open ${product.name}`:'View existing records'} <ArrowUpRight size={16}/></Link>}
          {owner && approved && !loading && !subscription && <button className="hos-button hos-secondary" disabled={!!busy} onClick={()=>void act(product.id,()=>platformRequest('/products/trial',z.unknown(),{ product:product.id }),`${product.name} trial started.`)}>Start {product.trialDays}-day trial</button>}
          {owner && approved && (sale?.allowed || subscription?.provider_subscription_id) && <details className="hos-product-billing"><summary>Subscription options</summary>
          {owner && approved && !loading && sale?.allowed && !subscription?.provider_subscription_id && product.plans.map(plan=><button key={plan.id} className="hos-button hos-secondary" disabled={!!busy} onClick={()=>void act(product.id,async()=>{
            const verified=await startCheckout(product.id,plan.id)
            if (!verified) throw new Error('Checkout closed. No access has been granted.')
          },'Authorization verified. Refresh shortly: paid access begins after the verified charge webhook arrives.')}>
            {sale.mode==='test' ? 'Test checkout · ' : ''}{plan.name} · {rupees(plan.monthlyPaise)}/month</button>)}
          {owner && approved && !loading && sale?.allowed && subscription?.provider_subscription_id && !active && <button className="hos-button hos-secondary" disabled={!!busy} onClick={()=>void act(product.id,async()=>{
            if (!await startCheckout(product.id,subscription.plan_id)) throw new Error('Checkout closed')
          },'Authorization verified; waiting for the charge webhook.')}>{sale.mode==='test' ? 'Resume test checkout' : 'Resume checkout'}</button>}
          {owner && approved && subscription?.provider_subscription_id && !subscription.cancel_at_period_end && <button className="hos-button hos-secondary" disabled={!!busy} onClick={()=>{
            if (window.confirm('Cancel renewal at the end of the current billing period?')) void act(product.id,()=>platformRequest('/saas-billing/cancel',z.unknown(),{ subscriptionId:subscription.provider_subscription_id }),'Renewal cancellation requested.')
          }}>Cancel renewal</button>}
          </details>}
        </article>
      })}</section>}
      <details className="hos-panel hos-billing-details"><summary>Subscription event history <span>Account billing · separate from member receipts</span></summary><p className="hos-muted">Provider events, not guest meal payments. Latest 100 events. Amounts appear only for verified charges.</p>{overview.history.isPending ? <p role="status">Loading subscription events…</p> : overview.history.isError ? <p className="hos-alert" role="alert">Payment history could not be loaded. This is not an empty ledger. Use Refresh to retry.</p> : history.length===0 ? <p className="hos-empty">No subscription payment events yet.</p>:<div className="hos-table-scroll"><table><thead><tr><th>Date</th><th>Event</th><th>Captured amount</th></tr></thead><tbody>{history.map(event=><tr key={event.id}><td>{new Date(event.occurred_at).toLocaleString('en-IN')}</td><td>{event.event_type}</td><td>{event.amount_paise===null ? '—':rupees(event.amount_paise)}</td></tr>)}</tbody></table></div>}</details>
      <p className="hos-notice">Pilot software: database migrations and test-mode billing acceptance are required before onboarding paying customers. AR is on hold. Published pricing is a pilot hypothesis; statutory taxes and invoice terms need business review.</p>
    </main></div>
}
