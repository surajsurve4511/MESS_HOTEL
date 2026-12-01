/** StayServe staff console: rooms, stays, menu, fulfilment and folio settlement. Codex, 2026-10-01. */
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { platformRequest } from '@/features/products/api'
import { activeSubscription, rupees } from '@/features/products/catalog'
import { nextStatus, priceToPaise, roomBoardSchema, scopeRoomBoard } from '@/features/products/roomService'
import type { RoomBoard } from '@/features/products/roomService'
import '@/features/products/platform.css'
import { useAuthStore } from '@/stores/authStore'

export type StaySection = 'today' | 'rooms' | 'orders' | 'menu' | 'delivery' | 'folios'
const titles: Record<StaySection,string> = { today:'Today at your property',rooms:'Rooms & stays',orders:'Guest orders',menu:'Service menu',delivery:'Kitchen & delivery',folios:'Food-service folios' }

export default function RoomServicePage({ section = 'today' }: { section?: StaySection }) {
  const { activeMess } = useAuthStore()
  const locationId = activeMess?.id ?? ''
  const [accountBoard,setBoard]=useState<RoomBoard>()
  const board=accountBoard ? scopeRoomBoard(accountBoard,locationId) : undefined
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [guestLink,setGuestLink]=useState('')
  const [roomNumber,setRoomNumber]=useState('')
  const [roomId,setRoomId]=useState('')
  const [guestName,setGuestName]=useState('')
  const [days,setDays]=useState('2')
  const [menuName,setMenuName]=useState('')
  const [menuPrice,setMenuPrice]=useState('')
  const [servings,setServings]=useState('20')
  const [editing,setEditing]=useState('')
  const [editingRevision,setEditingRevision]=useState(0)
  const [settleStay,setSettleStay]=useState('')
  const [method,setMethod]=useState('cash')
  const [reference,setReference]=useState('')
  const [settlementKey,setSettlementKey]=useState(()=>crypto.randomUUID())
  const refresh=useCallback(async()=>{
    setLoading(true)
    try { const value=await platformRequest(`/room-service?messId=${encodeURIComponent(locationId)}`,roomBoardSchema);setBoard(value);setError('') }
    catch(error) { setError(error instanceof Error ? error.message:'Room service unavailable') }
    finally { setLoading(false) }
  },[locationId])
  useEffect(()=>{ void refresh() },[refresh])
  const canWrite=activeSubscription(board?.subscription)
  const disabled=busy || loading || !!error || !canWrite
  async function run(action:()=>Promise<unknown>,message:string) {
    setBusy(true);setError('');setNotice('')
    try { await action();setNotice(message);await refresh() }
    catch(error) { setError(error instanceof Error ? error.message:'Operation failed') }
    finally { setBusy(false) }
  }
  function addRoom(event:FormEvent) { event.preventDefault();void run(async()=>{
    await platformRequest('/room-service/rooms',z.unknown(),{ messId:locationId,roomNumber });setRoomNumber('')
  },'Room added.') }
  function saveMenu(event:FormEvent) { event.preventDefault();void run(async()=>{
    const values={ name:menuName,pricePaise:priceToPaise(menuPrice),availableServings:Number(servings) }
    await platformRequest(editing ? `/room-service/menu/${editing}`:'/room-service/menu',z.unknown(),editing ? { ...values,expectedRevision:editingRevision }:{ ...values,messId:locationId },undefined,editing ? 'PATCH':'POST')
    setEditing('');setMenuName('');setMenuPrice('')
  },'Service menu saved. Prices include all charges; confirm tax treatment with your accountant.') }
  function rotateGuestLink(stayId: string) { void run(async () => {
    setGuestLink('')
    const value = await platformRequest(`/room-service/stays/${stayId}/guest-link`, z.object({ id: z.string(), guestPath: z.string().regex(/^\/stay#[a-f0-9]{64}$/) }), {})
    setGuestLink(`${window.location.origin}${value.guestPath}`)
  }, 'A new private link was issued. The previous link no longer works; share the new link with the verified guest.') }
  function checkIn(event:FormEvent) { event.preventDefault();void run(async()=>{
    const value=await platformRequest('/room-service/stays',z.object({ id:z.string(),guestPath:z.string() }),{
      roomId,guestName,expiresAt:new Date(Date.now()+Number(days)*86400000).toISOString(),
    });setGuestLink(`${window.location.origin}${value.guestPath}`);setGuestName('');setRoomId('')
  },'Guest checked in. Share the private link only with this room’s guest.') }
  const selectedBalance=board?.balances.find(balance=>balance.stay_id===settleStay)
  return <div className="hos-platform"><header className="hos-topbar"><Link className="hos-brand" to="/platform">StayServe<span>ROOM SERVICE</span></Link><button className="hos-button hos-secondary" disabled={busy || loading} onClick={()=>void refresh()}>Refresh</button></header>
    <main className="hos-content"><div className="hos-heading"><p className="hos-eyebrow">ROOM → KITCHEN → DELIVERY → FOOD-SERVICE FOLIO</p><h1>{titles[section]}</h1><p>{activeMess?.name}</p><p>Guest links expire at checkout. Orders reserve available servings atomically. Settlement is a staff-recorded collection, not an online payment.</p></div>
      {loading && <p role="status">Loading room-service operation…</p>}{error && <p role="alert" className="hos-alert">{error}</p>}{notice && <p role="status" className="hos-notice">{notice}</p>}
      {board && !canWrite && <p className="hos-notice">Your room-service access is inactive. <Link to="/platform">Start a trial or subscribe.</Link> Existing records remain viewable.</p>}
      {board && board.locations.length===0 && <p className="hos-notice">Create a property location in <Link to="/messes">location setup</Link> before adding rooms or dishes.</p>}
      {board && <>
        <section className="hos-panel"><h2>Selected property</h2><p>{activeMess?.name} · Use the sidebar to switch locations.</p><div className="hos-controls"><span className="hos-badge">{board.rooms.length} rooms</span><span className="hos-badge">{board.stays.length} active stays</span><span className="hos-badge">{board.orders.filter(order=>!['delivered','cancelled'].includes(order.status)).length} open orders in recent list</span></div>
          {section==='rooms' && <form className="hos-form" onSubmit={addRoom}><label>Room number<input value={roomNumber} onChange={event=>setRoomNumber(event.target.value)} required maxLength={20} placeholder="e.g. 204"/></label><button className="hos-button" disabled={disabled || !locationId}>Add room</button></form>}</section>
        {section==='today' && <section className="hos-panel"><h2>Run your room service</h2><p>Check in the guest, share a private ordering link, fulfil the order, then reconcile the food-service folio before checkout.</p><div className="hos-actions"><Link className="hos-button" to="/room-service/rooms">Rooms & stays</Link><Link className="hos-button" to="/room-service/orders">Guest orders</Link><Link className="hos-button" to="/room-service/delivery">Kitchen & delivery</Link><Link className="hos-button" to="/room-service/folios">Review folios</Link></div><p>Standalone food-service records only—not accommodation accounting or a live PMS integration.</p></section>}
        {section==='rooms' && <section className="hos-panel"><h2>Check in a guest</h2><form className="hos-form" onSubmit={checkIn}><label>Vacant room<select required value={roomId} onChange={event=>setRoomId(event.target.value)}><option value="">Choose room</option>{board.rooms.filter(room=>room.mess_id===locationId && !board.stays.some(stay=>stay.room_id===room.id)).map(room=><option key={room.id} value={room.id}>{room.room_number}</option>)}</select></label><label>Guest name<input required value={guestName} maxLength={100} onChange={event=>setGuestName(event.target.value)}/></label><label>Link lifetime (days)<input required type="number" min="1" max="30" value={days} onChange={event=>setDays(event.target.value)}/></label><button className="hos-button" disabled={disabled}>Check in</button></form>
          <div className="hos-actions">{board.stays.map(stay => <button key={stay.id} className="hos-button hos-secondary" disabled={disabled} onClick={() => rotateGuestLink(stay.id)}>Replace private link · {stay.guest_name}</button>)}</div>
          {guestLink && <div className="hos-notice"><p className="hos-stay-link"><a href={guestLink} target="_blank" rel="noreferrer">{guestLink}</a></p><p>This link is shown once. Keep it private. Its token is not stored in plaintext on the server.</p><button className="hos-button hos-secondary" onClick={()=>{ void navigator.clipboard.writeText(guestLink).then(()=>setNotice('Guest link copied.')).catch(()=>setError('Could not copy. Select and copy the link above.')) }}>Copy private link</button><button className="hos-button hos-secondary" onClick={()=>setGuestLink('')}>Hide link</button></div>}
        </section>}
        {section==='menu' && <section className="hos-panel"><h2>Service menu</h2><p className="hos-muted">Enter an inclusive selling price—not recipe cost. Available servings are a finite kitchen allocation, not ingredient inventory.</p><form className="hos-form" onSubmit={saveMenu}><label>Dish name<input required maxLength={100} value={menuName} onChange={event=>setMenuName(event.target.value)}/></label><label>Inclusive price ₹<input required inputMode="decimal" value={menuPrice} onChange={event=>setMenuPrice(event.target.value)} placeholder="250.00"/></label><label>Remaining servings<input required type="number" min="0" max="100000" step="1" value={servings} onChange={event=>setServings(event.target.value)}/></label><button className="hos-button" disabled={disabled || !locationId}>{editing ? 'Save item':'Add dish'}</button>{editing && <button type="button" className="hos-button hos-secondary" onClick={()=>{ setEditing('');setMenuName('');setMenuPrice('') }}>Cancel edit</button>}</form>
          {board.menu.filter(item=>item.mess_id===locationId).map(item=><div key={item.id} className="hos-row"><div>{item.name}<p className="hos-muted">{rupees(item.price_paise)} · {item.available_servings} remaining servings</p></div><button className="hos-button hos-secondary" disabled={disabled} onClick={()=>{ setEditing(item.id);setEditingRevision(item.revision);setMenuName(item.name);setMenuPrice(String(item.price_paise/100));setServings(String(item.available_servings)) }}>Edit / restock</button></div>)}
        </section>}
        {section==='delivery' && <section className="hos-panel"><h2>Kitchen & delivery</h2><p className="hos-muted">Selected property's orders from the latest {board.limit} property orders. Delivered and cancelled orders remain in <Link to="/room-service/orders">Guest Orders</Link>.</p>{board.orders.filter(order=>!['delivered','cancelled'].includes(order.status)).map(order=>{
          const stay=board.stays.find(stay=>stay.id===order.stay_id);const room=board.rooms.find(room=>room.id===stay?.room_id)
          return <div className="hos-row" key={order.id}><div><strong>Room {room?.room_number || '—'}</strong> · {order.status.replaceAll('_',' ')}<p>{order.service_order_items.map(item=>`${item.quantity} × ${item.name}`).join(', ')}</p><p className="hos-muted">{rupees(order.total_paise)} · {new Date(order.created_at).toLocaleTimeString('en-IN')}</p></div><div className="hos-actions"><button className="hos-button" disabled={disabled} onClick={()=>void run(()=>platformRequest(`/room-service/orders/${order.id}/status`,z.unknown(),{ status:nextStatus[order.status] }),'Order status updated.')}>{nextStatus[order.status]?.replaceAll('_',' ')}</button>{['submitted','accepted'].includes(order.status) && <button className="hos-button hos-secondary" disabled={disabled} onClick={()=>{ if(window.confirm('Cancel this order and restore its serving allocation?')) void run(()=>platformRequest(`/room-service/orders/${order.id}/status`,z.unknown(),{ status:'cancelled' }),'Order cancelled.') }}>Cancel</button>}</div></div>
        })}{board.orders.every(order=>['delivered','cancelled'].includes(order.status)) && <p className="hos-empty">No kitchen orders waiting.</p>}</section>}
        {(section==='rooms' || section==='folios') && <section className="hos-panel"><h2>Active stays & food-service balance</h2>{board.stays.map(stay=>{
          const balance=board.balances.find(item=>item.stay_id===stay.id);const room=board.rooms.find(room=>room.id===stay.room_id)
          return <div className="hos-row" key={stay.id}><div><strong>Room {room?.room_number} · {stay.guest_name}</strong><p className="hos-muted">Food-service due: {rupees(balance?.due_paise || 0)} · {balance?.pending_orders || 0} uncompleted orders · link expires {new Date(stay.expires_at).toLocaleString('en-IN')}</p></div><div className="hos-actions"><button className="hos-button hos-secondary" disabled={disabled || !balance || balance.due_paise<=0 || balance.pending_orders>0} onClick={()=>{ setSettleStay(stay.id);setSettlementKey(crypto.randomUUID());setReference('') }}>Record collection</button><button className="hos-button" disabled={disabled || !balance || balance.due_paise!==0 || balance.pending_orders>0} onClick={()=>{ if(window.confirm('Check out this guest and revoke their ordering link?')) void run(()=>platformRequest(`/room-service/stays/${stay.id}/checkout`,z.unknown(),{}),'Guest checked out.') }}>Check out</button></div></div>
        })}{board.stays.length===0 && <p className="hos-empty">No active stays. Add a room and check in your first guest.</p>}
          {settleStay && selectedBalance && <form className="hos-form" onSubmit={event=>{ event.preventDefault();void run(async()=>{
            await platformRequest(`/room-service/stays/${settleStay}/settle`,z.unknown(),{ key:settlementKey,amountPaise:selectedBalance.due_paise,method,reference:reference || null });setSettleStay('')
          },'Collection recorded. Verify actual receipt of cash or electronic payment before recording.') }}><p>Collect {rupees(selectedBalance.due_paise)}</p><label>Method<select value={method} onChange={event=>setMethod(event.target.value)}><option value="cash">Cash</option><option value="upi">UPI (received)</option><option value="card">Card (received)</option></select></label><label>Receipt / payment reference<input value={reference} maxLength={100} required={method!=='cash'} onChange={event=>setReference(event.target.value)}/></label><button className="hos-button" disabled={disabled}>Confirm received payment</button><button type="button" className="hos-button hos-secondary" onClick={()=>setSettleStay('')}>Close</button></form>}
        </section>}
        {section==='orders' && <section className="hos-panel"><h2>Recent guest orders</h2><p>Selected property's orders from the latest {board.limit} property orders. <Link to="/room-service/delivery">Open fulfilment controls</Link></p><div className="hos-table-scroll"><table><thead><tr><th>Reference</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>{board.orders.map(order=><tr key={order.id}><td>{order.id.slice(0,8)}</td><td>{new Date(order.created_at).toLocaleString('en-IN')}</td><td>{order.status.replaceAll('_',' ')}</td><td>{rupees(order.total_paise)}</td></tr>)}</tbody></table></div></section>}
      </>}
    </main></div>
}
