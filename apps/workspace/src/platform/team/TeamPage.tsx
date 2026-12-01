/** Owner-only existing team directory, location roles and audit history. Codex, 2026-10-02. */
import { useCallback,useEffect,useState } from 'react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { platformRequest } from '@/features/products/api'
import { useAuthStore } from '@/stores/authStore'
import '@/features/products/platform.css'
import OwnerSecurityGate from '@/platform/identity/OwnerSecurityGate'

const teamSchema=z.object({ members:z.array(z.object({ id:z.string(),name:z.string(),email:z.string().nullable() })),
  locations:z.array(z.object({id:z.string(),name:z.string()})),roles:z.array(z.object({id:z.string(),name:z.string()})),
  assignments:z.array(z.object({user_id:z.string(),mess_id:z.string(),role_id:z.string()})),
  events:z.array(z.object({id:z.string(),actor_id:z.string(),subject_id:z.string(),mess_id:z.string(),role_id:z.string(),created_at:z.string()})) })
type Team=z.infer<typeof teamSchema>
const invitationsSchema=z.object({invitations:z.array(z.object({id:z.string(),email:z.string(),name:z.string(),status:z.string(),expires_at:z.string()}))})
type Invitations=z.infer<typeof invitationsSchema>['invitations']
export default function TeamPage() {
  return <OwnerSecurityGate><VerifiedTeamPage /></OwnerSecurityGate>
}
function VerifiedTeamPage() {
  const { organization }=useAuthStore()
  const [team,setTeam]=useState<Team>()
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [member,setMember]=useState('')
  const [location,setLocation]=useState('')
  const [role,setRole]=useState('')
  const [invitations,setInvitations]=useState<Invitations>([])
  const [inviteName,setInviteName]=useState('')
  const [inviteEmail,setInviteEmail]=useState('')
  const [inviteLink,setInviteLink]=useState('')
  const refresh=useCallback(async()=>{
    setLoading(true)
    try {
      const [directory,list]=await Promise.all([platformRequest('/team',teamSchema),platformRequest('/team/invitations',invitationsSchema)])
      setTeam(directory);setInvitations(list.invitations);setError('')
    }
    catch(error) { setError(error instanceof Error ? error.message:'Team unavailable') }
    finally { setLoading(false) }
  },[])
  useEffect(()=>{ void refresh() },[refresh])
  async function assign() {
    setBusy(true);setError('');setNotice('')
    try {
      await platformRequest('/team/roles',z.unknown(),{memberId:member,messId:location,roleId:role})
      setNotice('Location role assigned. Existing roles at this location were replaced and the change was audited.')
      await refresh()
    } catch(error) {setError(error instanceof Error ? error.message:'Role assignment failed')}
    finally {setBusy(false)}
  }
  async function invite() {
    setBusy(true);setError('');setNotice('')
    try {
      const response=await platformRequest('/team/invitations',z.object({joinPath:z.string()}),{name:inviteName,email:inviteEmail,messId:location,roleId:role})
      setInviteLink(`${window.location.origin}${response.joinPath}`);setInviteName('');setInviteEmail('')
      setNotice('Invitation created. Share this private link with the intended recipient. No invitation email was sent.')
      await refresh()
    } catch(error){setError(error instanceof Error ? error.message:'Invitation failed')}
    finally{setBusy(false)}
  }
  async function revoke(id:string) {
    setBusy(true);setError('')
    try{await platformRequest(`/team/invitations/${id}/revoke`,z.unknown(),{});setInviteLink('');await refresh()}
    catch(error){setError(error instanceof Error ? error.message:'Could not revoke invitation')}
    finally{setBusy(false)}
  }
  return <div className="hos-platform"><header className="hos-topbar"><Link className="hos-brand" to="/platform">HospitalityOS · Team</Link><button className="hos-button hos-secondary" disabled={loading || busy} onClick={()=>void refresh()}>Refresh</button></header><main className="hos-content"><div className="hos-heading"><p className="hos-eyebrow">OWNER ADMINISTRATION</p><h1>Your people & access</h1><p>Assign a location role to an existing directory member. Account ownership and platform-administrator privileges cannot be changed here.</p></div>
    {loading && <p role="status">Loading team…</p>}{error && <p className="hos-alert" role="alert">{error}</p>}{notice && <p className="hos-notice" role="status">{notice}</p>}
    <p className="hos-notice">Directory entries may be worker records without a login account. Use an invitation for new staff; they must confirm the invited email before activating a role. Existing directory records with a different identity need reconciliation—not automatic account reassignment.</p>
    {team && <><section className="hos-panel"><h2>Assign location access</h2><form className="hos-form" onSubmit={event=>{ event.preventDefault();if(window.confirm('Replace this member’s existing roles at the selected location?')) void assign() }}>
      <label>Member<select required value={member} onChange={event=>setMember(event.target.value)}><option value="">Choose member</option>{team.members.filter(item=>item.id!==organization?.owner_id).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Location<select required value={location} onChange={event=>setLocation(event.target.value)}><option value="">Choose location</option>{team.locations.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Role<select required value={role} onChange={event=>setRole(event.target.value)}><option value="">Choose role</option>{team.roles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="hos-button" disabled={busy || loading}>Assign role</button>
    </form><p className="hos-muted">Role scope follows the existing permission system. Some operational permissions are organisation-wide; location assignments do not yet guarantee location-only isolation on every legacy endpoint.</p></section>
    <section className="hos-panel"><h2>Invite new staff</h2><p className="hos-muted">Select a location and role above, then create a seven-day, email-bound invitation. Share the resulting link manually.</p><form className="hos-form" onSubmit={event=>{event.preventDefault();void invite()}}><label>Staff name<input required maxLength={100} value={inviteName} onChange={event=>setInviteName(event.target.value)}/></label><label>Invited email<input required type="email" maxLength={254} value={inviteEmail} onChange={event=>setInviteEmail(event.target.value)}/></label><button className="hos-button" disabled={busy || loading || !location || !role}>Create invitation link</button></form>
      {inviteLink && <div className="hos-notice"><a className="hos-stay-link" href={inviteLink} target="_blank" rel="noreferrer">{inviteLink}</a><p>This link is shown once and is not stored in plaintext on the server.</p><div className="hos-controls"><button className="hos-button hos-secondary" onClick={()=>{void navigator.clipboard.writeText(inviteLink).then(()=>setNotice('Invitation copied.')).catch(()=>setError('Copy unavailable. Select and copy the link.'))}}>Copy link</button><button className="hos-button hos-secondary" onClick={()=>setInviteLink('')}>Hide link</button></div></div>}
      {invitations.map(invitation=><div className="hos-row" key={invitation.id}><div><strong>{invitation.name}</strong><p className="hos-muted">{invitation.email} · {invitation.status==='pending' && Date.parse(invitation.expires_at)<=Date.now() ? 'expired':invitation.status} · expires {new Date(invitation.expires_at).toLocaleDateString('en-IN')}</p></div>{invitation.status==='pending' && <button className="hos-button hos-secondary" disabled={busy} onClick={()=>{if(window.confirm('Revoke this private invitation link?')) void revoke(invitation.id)}}>Revoke</button>}</div>)}
    </section>
    <section className="hos-panel"><h2>Existing directory</h2><p className="hos-muted">Up to 500 directory members. Only the owner can access this screen.</p>{team.members.map(item=><div className="hos-row" key={item.id}><div><strong>{item.name}</strong><p className="hos-muted">{item.email || 'No directory email'}{item.id===organization?.owner_id ? ' · Account owner':''}</p></div><div>{team.assignments.filter(assignment=>assignment.user_id===item.id).map(assignment=><p key={`${assignment.mess_id}-${assignment.role_id}`} className="hos-muted">{team.locations.find(location=>location.id===assignment.mess_id)?.name || 'Location'} · {team.roles.find(role=>role.id===assignment.role_id)?.name || 'Protected / unavailable role'}</p>)}</div></div>)}</section>
    <section className="hos-panel"><h2>Recent role changes</h2>{team.events.length===0 ? <p className="hos-empty">No role changes recorded yet.</p>:team.events.map(event=><div className="hos-row" key={event.id}><div><strong>{team.members.find(member=>member.id===event.subject_id)?.name || 'Member'}</strong><p className="hos-muted">{team.locations.find(location=>location.id===event.mess_id)?.name} · {team.roles.find(role=>role.id===event.role_id)?.name}</p></div><span className="hos-muted">{new Date(event.created_at).toLocaleString('en-IN')}</span></div>)}</section></>}
  </main></div>
}
