/** First-run guidance backed only by real account state. Codex, 2026-10-07. */
import { ArrowRight, MapPin, ShieldCheck, Utensils } from 'lucide-react'
import { Link } from 'react-router-dom'

export interface WelcomeState { owner: boolean; approved: boolean; locationName: string | null; messActive: boolean; verified: boolean }
const copy = {
  eyebrow: 'A CLEAR START TO YOUR WORKING DAY', title: 'Your operations, in one place.',
  intro: 'Set up your business once. Open the product that matches the work you need to do.',
  approval: 'Business approval', approved: 'Approved for operations', pending: 'Approval required',
  location: 'Operating location', choose: 'Choose or review a location', locationLink: 'Manage locations',
  product: 'MessMaster', active: 'Active access', activate: 'Choose your product below', verifying: 'Access not verified yet',
  open: 'Open MessMaster', staff: 'Your owner manages product activation. Your assigned location and role still control access.',
  pendingNote: 'Your platform operator must approve this business. Approval does not charge you or automatically start a trial.',
}

/** Describe setup without inventing sample locations or pretending pending access is active. */
export default function WorkspaceWelcome({ owner, approved, locationName, messActive, verified }: WelcomeState) {
  return <section className="hos-welcome" aria-label="Workspace setup">
    <div className="hos-welcome-heading"><div><p className="hos-eyebrow">{copy.eyebrow}</p><h2>{copy.title}</h2><p>{copy.intro}</p></div>
      {approved && verified && messActive && <Link className="hos-button" to="/mess/today">{copy.open}<ArrowRight size={16} aria-hidden="true" /></Link>}</div>
    <div className="hos-setup-grid">
      <div><ShieldCheck size={20} aria-hidden="true" /><p>{copy.approval}</p><strong>{approved ? copy.approved : copy.pending}</strong></div>
      <div><MapPin size={20} aria-hidden="true" /><p>{copy.location}</p><strong>{locationName || copy.choose}</strong>{owner && <Link to="/messes">{copy.locationLink}<ArrowRight size={13} aria-hidden="true" /></Link>}</div>
      <div><Utensils size={20} aria-hidden="true" /><p>{copy.product}</p><strong>{!approved ? copy.pending : !verified ? copy.verifying : messActive ? copy.active : copy.activate}</strong></div>
    </div>
    {!approved && <p className="hos-small">{copy.pendingNote}</p>}{!owner && <p className="hos-small">{copy.staff}</p>}
  </section>
}

/** Loading placeholders are structural only; no fabricated stats or record counts. */
export function WorkspaceLoading() {
  return <section className="hos-grid hos-loading-grid" role="status" aria-label="Loading product access">
    {[0, 1, 2].map(index => <div className="hos-loading-card" key={index} aria-hidden="true"><span /><span /><span /></div>)}
    <p className="hos-small">Loading product access…</p>
  </section>
}
