/** Private guest room-service menu and replay-safe order submission. Codex, 2026-10-01. */
import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { platformRequest } from '@/features/products/api'
import { rupees } from '@/features/products/catalog'
import { guestBoardSchema } from '@/features/products/roomService'
import type { GuestBoard } from '@/features/products/roomService'
import '@/features/products/platform.css'

const pendingSchema=z.object({ key:z.string().uuid(),items:z.array(z.object({ id:z.string().uuid(),quantity:z.number().int().positive() })) })
type Pending=z.infer<typeof pendingSchema>
const token=window.location.hash.slice(1)
const storageKey=`stayserve-pending-${token}`
function storedPending():Pending | null {
  try { const stored=sessionStorage.getItem(storageKey);return stored ? pendingSchema.parse(JSON.parse(stored)):null }
  catch { return null }
}
export default function StayGuestPage() {
  const [board,setBoard]=useState<GuestBoard>()
  const [pending,setPending]=useState<Pending | null>(storedPending)
  const [cart,setCart]=useState<Record<string,number>>(()=>Object.fromEntries(storedPending()?.items.map(item=>[item.id,item.quantity]) || []))
  const [loading,setLoading]=useState(true)
  const [submitting,setSubmitting]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const refresh=useCallback(async()=>{
    setLoading(true)
    try { setBoard(await platformRequest('/stay',guestBoardSchema,undefined,token));setError('') }
    catch(error) { setError(error instanceof Error ? error.message:'The hotel menu is unavailable') }
    finally { setLoading(false) }
  },[])
  useEffect(()=>{ void refresh() },[refresh])
  const total=board?.menu.reduce((sum,item)=>sum+(cart[item.id] || 0)*item.price_paise,0) || 0
  const quantity=Object.values(cart).reduce((sum,item)=>sum+item,0)
  async function submit() {
    setSubmitting(true);setError('');setNotice('')
    const request=pending || { key:crypto.randomUUID(),items:Object.entries(cart).filter(([,quantity])=>quantity>0).map(([id,quantity])=>({ id,quantity })).sort((a,b)=>a.id.localeCompare(b.id)) }
    try {
      // Persist before the network request. A lost response must retry the same immutable cart/key.
      sessionStorage.setItem(storageKey,JSON.stringify(request));setPending(request)
      const order=await platformRequest('/stay/orders',z.object({ id:z.string(),status:z.string(),total_paise:z.number() }),request,token)
      sessionStorage.removeItem(storageKey);setPending(null);setCart({})
      setNotice(`Order ${order.id.slice(0,8)} received · ${rupees(order.total_paise)} added to your food-service folio.`)
      await refresh()
    } catch(error) { setError(error instanceof Error ? error.message:'Order confirmation unavailable. Retry the same request.') }
    finally { setSubmitting(false) }
  }
  return <div className="hos-platform"><header className="hos-topbar"><span className="hos-brand">StayServe<span>GUEST DINING</span></span><button className="hos-button hos-secondary" disabled={loading || submitting} onClick={()=>void refresh()}>Refresh</button></header><main className="hos-content">
    <div className="hos-heading"><p className="hos-eyebrow">PRIVATE ROOM-SERVICE MENU</p><h1>{board ? `Dining in room ${board.roomNumber}`:'Welcome to guest dining'}</h1><p>Choose your meal. The hotel confirms availability, prepares it and delivers it to your room. No app download required.</p></div>
    {loading && <p role="status">Loading your guest menu…</p>}{error && <p role="alert" className="hos-alert">{error}</p>}{notice && <p role="status" className="hos-notice">{notice}</p>}
    {pending && <p className="hos-notice">An order request is awaiting confirmation. The cart is locked so a retry cannot submit a different order. Use “Retry confirmation”. If an item is unavailable, contact reception to reconcile or clear the request.</p>}
    {board && <>
      {!board.orderingAvailable && <p className="hos-notice">Online room ordering is temporarily unavailable. Please contact reception. Your existing food-service folio remains visible.</p>}
      <div className="hos-menu-grid"><section className="hos-panel"><h2>Available from the kitchen</h2>{board.menu.length===0 && <p className="hos-empty">The hotel has not published its service menu yet.</p>}{board.menu.map(item=><div className="hos-row" key={item.id}><div><strong>{item.name}</strong><p className="hos-inline-price">{rupees(item.price_paise)}</p><p className="hos-muted">{item.available_servings>0 ? 'Available today':'Currently unavailable'} · inclusive selling price</p></div><div className="hos-quantity"><button aria-label={`Remove one ${item.name}`} disabled={submitting || !!pending || !(cart[item.id]>0)} onClick={()=>setCart({...cart,[item.id]:Math.max(0,(cart[item.id] || 0)-1)})}>−</button><span aria-live="polite">{cart[item.id] || 0}</span><button aria-label={`Add one ${item.name}`} disabled={submitting || !!pending || !board.orderingAvailable || (cart[item.id] || 0)>=Math.min(20,item.available_servings)} onClick={()=>setCart({...cart,[item.id]:(cart[item.id] || 0)+1})}>+</button></div></div>)}</section>
        <section className="hos-panel"><h2>Your selection</h2>{quantity>0 ? <><p>{quantity} item{quantity===1 ? '':'s'}</p><p className="hos-guest-total">{rupees(total)}</p><p className="hos-muted">The server confirms the current price and serving allocation. The accepted order total is added to your food-service folio.</p></>:<p className="hos-empty">Add a dish to place a room-service order.</p>}<button className="hos-button" disabled={submitting || loading || (!pending && (quantity===0 || !board.orderingAvailable))} onClick={()=>void submit()}>{submitting ? 'Confirming…':pending ? 'Retry confirmation':'Send to the kitchen'}</button><p className="hos-small">Your private link identifies this stay. Keep it private. No online payment is collected here.</p></section>
      </div>
      <section className="hos-panel"><h2>Food-service folio</h2><p className="hos-guest-total">{rupees(board.duePaise)} due</p><p className="hos-muted">Food and beverages only, not your accommodation bill. Settle with hotel staff after delivery.</p>{board.orders.map(order=><div className="hos-row" key={order.id}><div><strong>Order {order.id.slice(0,8)}</strong><p>{order.service_order_items.map(item=>`${item.quantity} × ${item.name}`).join(', ')}</p><p className="hos-muted">{new Date(order.created_at).toLocaleString('en-IN')} · {order.status.replaceAll('_',' ')}</p></div><strong>{rupees(order.total_paise)}{order.status==='cancelled' ? ' (void)':''}</strong></div>)}{board.orders.length===0 && <p className="hos-empty">No room-service orders yet.</p>}</section>
    </>}
  </main></div>
}
