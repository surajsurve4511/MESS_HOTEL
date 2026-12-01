/** Room-service runtime contracts and integer-paise money conversion. Codex, 2026-10-01. */
import { z } from 'zod'
import { subscriptionSchema } from './catalog'

export const menuItemSchema=z.object({ id:z.string(),name:z.string(),price_paise:z.number().int(),available_servings:z.number().int() })
export const serviceOrderSchema=z.object({ id:z.string(),status:z.enum(['submitted','accepted','preparing','out_for_delivery','delivered','cancelled']),
  total_paise:z.number(),created_at:z.string(),service_order_items:z.array(z.object({ name:z.string(),quantity:z.number(),unit_price_paise:z.number() })) })
export const roomBoardSchema=z.object({
  rooms:z.array(z.object({ id:z.string(),mess_id:z.string(),room_number:z.string() })),
  stays:z.array(z.object({ id:z.string(),room_id:z.string(),guest_name:z.string(),status:z.string(),expires_at:z.string() })),
  menu:z.array(menuItemSchema.extend({ mess_id:z.string(),revision:z.number().int().nonnegative() })),orders:z.array(serviceOrderSchema.extend({ stay_id:z.string(),mess_id:z.string() })),
  payments:z.array(z.object({ id:z.string(),stay_id:z.string(),amount_paise:z.number(),method:z.string() })),
  locations:z.array(z.object({ id:z.string(),name:z.string() })),
  balances:z.array(z.object({ stay_id:z.string(),due_paise:z.number(),pending_orders:z.number() })),subscription:subscriptionSchema.nullable(),limit:z.number(),
})
export const guestBoardSchema=z.object({ roomNumber:z.string(),menu:z.array(menuItemSchema),orders:z.array(serviceOrderSchema),
  payments:z.array(z.object({ amount_paise:z.number() })),orderingAvailable:z.boolean(),duePaise:z.number() })
export type RoomBoard=z.infer<typeof roomBoardSchema>
/** Select a property without mixing its active stays or historical orders with another site. */
export function scopeRoomBoard(board:RoomBoard,locationId:string):RoomBoard {
  const rooms=board.rooms.filter(room=>room.mess_id===locationId)
  const roomIds=new Set(rooms.map(room=>room.id))
  const stays=board.stays.filter(stay=>roomIds.has(stay.room_id))
  const stayIds=new Set(stays.map(stay=>stay.id))
  return { ...board,rooms,stays,menu:board.menu.filter(item=>item.mess_id===locationId),
    orders:board.orders.filter(order=>order.mess_id===locationId),
    payments:board.payments.filter(payment=>stayIds.has(payment.stay_id)),
    balances:board.balances.filter(balance=>stayIds.has(balance.stay_id)),
    locations:board.locations.filter(location=>location.id===locationId) }
}
export type GuestBoard=z.infer<typeof guestBoardSchema>
export type ServiceOrder=z.infer<typeof serviceOrderSchema>
/**
 * Convert a decimal rupee price to integer paise.
 * @param value - Decimal text with at most two fractional digits; surrounding spaces are ignored.
 * @returns Positive integer paise, at most 10,000,000 (₹1,00,000).
 * @throws Error when syntax, precision or range is invalid.
 * @example
 * priceToPaise('250.50') // 25050
 */
export function priceToPaise(value:string) {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value.trim())) throw new Error('Enter a price in rupees with at most two decimal places')
  const [whole,fraction='']=value.trim().split('.')
  const result=Number(whole)*100+Number(fraction.padEnd(2,'0'))
  if (result<1 || result>10000000) throw new Error('Price must be between ₹0.01 and ₹1,00,000')
  return result
}
export const nextStatus:Partial<Record<ServiceOrder['status'],ServiceOrder['status']>>={ submitted:'accepted',accepted:'preparing',preparing:'out_for_delivery',out_for_delivery:'delivered' }
