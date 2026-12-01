/** Backend-independent public subscription product catalogue. Codex, 2026-10-01. */
import { ArrowUpRight, Building2, ChefHat, Hotel, Utensils } from 'lucide-react'
import { products } from '@/features/products/catalog'
import '@/features/products/platform.css'

const icons={ mess:Utensils,restaurant:ChefHat,room_service:Hotel }
export default function ProductsPage() {
  return <div className="hos-platform">
    <header className="hos-topbar"><a className="hos-brand" href="/products"><Building2 size={22}/> HospitalityOS<span>INDIA</span></a><nav><a href="/login">Sign in</a><a className="hos-button" href="/platform">My workspace <ArrowUpRight size={16}/></a></nav></header>
    <main className="hos-content">
      <section className="hos-hero"><p className="hos-eyebrow">THREE PRODUCTS. DISTINCT OPERATING WORKFLOWS.</p><h1>Less daily chaos.<br/><em>More clarity.</em></h1><p>Fixed-period MessMaster is our first pilot scope. DineMaster and StayServe are previews, not available for new paid subscriptions.</p><div className="hos-pills"><span>Guided demonstrations</span><span>Explicit product activation</span><span>AR deferred</span></div></section>
      <div className="hos-section-label"><h2>Choose your operation</h2><span>Commercial terms require agreement before sale</span></div>
      <section className="hos-grid">{products.map((product,index) => {
        const Icon=icons[product.id]
        return <article key={product.id} className={`hos-product hos-${product.id}`}><div className="hos-card-top"><Icon size={28}/><span>0{index+1}</span></div><h2>{product.name}</h2><p>{product.audience}</p><p>{product.id==='mess' ? 'Fixed-period memberships, sequential renewals, attendance and manual collections. Meal packs and automated refunds are excluded.' : 'Explore the separate product workspace in a guided preview. Production workflow acceptance remains pending.'}</p><p className="hos-small">A demo does not establish production readiness. Agree scope, capacity, fees and support before a paid pilot.</p><a className="hos-button" href={`/register?product=${product.id}&plan=starter`}>{product.id==='mess' ? 'Create a pilot account' : 'Create a preview account'} <ArrowUpRight size={16}/></a></article>
      })}</section>
      <section className="hos-principle"><div><p className="hos-eyebrow">BUILT AROUND YOUR WORK</p><h2>Sell outcomes.<br/>Keep the technology simple.</h2></div><div><p>Mess operators need predictable meal counts and dues. Restaurants need reliable kitchen orders and settlement. Hotels need a clear route from the guest’s room to the food-service bill.</p><p>Each product has separate subscription access. Shared account and location setup keeps the business connected without paying for modules you do not need.</p></div></section>
      <aside className="hos-notice">Pilot release under development. The catalogue describes the intended product scope—not a promise that every feature is production-ready. Subscription activation requires an approved account and configured billing. Applicable taxes and onboarding terms must be confirmed before sale.</aside>
    </main><footer className="hos-footer">HospitalityOS · MessMaster / DineMaster / StayServe <a href="/platform">Open workspace →</a></footer>
  </div>
}
