/** Product isolation checks in Node memory; never control a browser. Codex, 2026-10-03. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { accountNavigation, legacyProductRedirects, productForPath, productHome, productNavigation } from './productNavigation'
import { scopeRoomBoard, type RoomBoard } from '@/features/products/roomService'
const fixtures = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, query: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => fixtures.auth }))
vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn(() => fixtures.query) }))
vi.mock('@/lib/supabase', () => ({ default: { auth: {} } }))
import ProductBoundary from './ProductBoundary'
import Sidebar from '@/components/layout/Sidebar'

const subscription = { id: 'subscription', product_id: 'mess', status: 'trial', current_period_end: '2099-01-01', plan_id: 'starter' }
function render(product: 'mess' | 'restaurant' | 'room_service') {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ProductBoundary, { product, children: 'OPERATION' })))
}
beforeEach(() => {
  fixtures.auth = { user: { id: 'owner' }, organization: { id: 'business', owner_id: 'owner', approval_status: 'active' }, roles: [], messes: [], orgType: 'restaurant' }
  fixtures.query = { data: { subscriptions: [subscription] }, isSuccess: true, isPending: false, isError: false, refetch: vi.fn() }
})
it('SRS product menus have distinct jobs and keep account administration separate', () => {
  expect(productNavigation.mess.map(item => item.label)).toEqual(['Today', 'Members', 'Plans', 'Meals', 'Attendance', 'Dues', 'Reports'])
  expect(productNavigation.restaurant.map(item => item.label)).toEqual(['Today', 'Orders', 'Tables', 'Menu', 'Ingredients & Stock', 'Kitchen', 'Payments', 'Reports'])
  expect(productNavigation.room_service.map(item => item.label)).toEqual(['Today', 'Rooms & Stays', 'Guest Orders', 'Service Menu', 'Delivery', 'Folios'])
  expect(accountNavigation.every(item => productForPath(item.path) === null)).toBe(true)
})
it('all operational menu links resolve only to their owning product', () => {
  for (const [product, items] of Object.entries(productNavigation)) for (const item of items) expect(productForPath(item.path)).toBe(product)
  expect(productHome('mess')).toBe('/mess/today')
  expect(productForPath('/messes')).toBeNull(); expect(productForPath('/restaurant/login')).toBeNull()
  expect(productForPath('/room-service-fake')).toBeNull()
})
it('ambiguous old dashboards select a product instead of guessing from organization type', () => {
  expect(legacyProductRedirects['/dashboard']).toBe('/platform')
  expect(legacyProductRedirects['/pos']).toBe('/restaurant/pos')
  expect(legacyProductRedirects['/subscribers']).toBe('/mess/members')
})
it('a restaurant-type business with only MessMaster cannot mount DineMaster or StayServe', () => {
  expect(render('mess')).toContain('OPERATION')
  for (const product of ['restaurant', 'room_service'] as const) {
    expect(render(product)).toContain('is not activated'); expect(render(product)).not.toContain('OPERATION')
  }
})
it('StayServe operates without a DineMaster subscription', () => {
  fixtures.query.data = { subscriptions: [{ ...subscription, product_id: 'room_service' }] }
  expect(render('room_service')).toContain('OPERATION'); expect(render('restaurant')).not.toContain('OPERATION')
})
it('an expired owned product retains a visible history-only notice', () => {
  fixtures.query.data = { subscriptions: [{ ...subscription, current_period_end: '2000-01-01' }] }
  expect(render('mess')).toContain('Existing records remain readable'); expect(render('mess')).toContain('OPERATION')
})
it('loading and verification errors never mount operational content even with stale data', () => {
  fixtures.query.isPending = true; expect(render('mess')).not.toContain('OPERATION')
  fixtures.query.isPending = false; fixtures.query.isError = true
  expect(render('mess')).toContain('could not be verified'); expect(render('mess')).not.toContain('OPERATION')
})
it('unapproved businesses cannot mount an otherwise subscribed product', () => {
  fixtures.auth.organization = { approval_status: 'pending' }; expect(render('mess')).not.toContain('OPERATION')
})
it.each(['mess', 'restaurant', 'room_service'] as const)('sidebar uses the %s URL, never organization type', product => {
  fixtures.query.data = { subscriptions: [{ ...subscription, product_id: product }] }
  const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [productHome(product)] }, createElement(Sidebar)))
  for (const item of productNavigation[product]) expect(html).toContain(`href="${item.path}"`)
  for (const [other, items] of Object.entries(productNavigation)) if (other !== product) for (const item of items) expect(html).not.toContain(`href="${item.path}"`)
  expect(html).not.toContain('href="/transport"'); expect(html).not.toContain('href="/workers"')
})
it('StayServe filters property records and keeps historical orders after checkout', () => {
  const board: RoomBoard = { rooms: [{ id:'r1',mess_id:'a',room_number:'101' },{id:'r2',mess_id:'b',room_number:'101'}],
    stays: [{id:'s1',room_id:'r1',guest_name:'A',status:'active',expires_at:'2099-01-01'},{id:'s2',room_id:'r2',guest_name:'B',status:'active',expires_at:'2099-01-01'}],
    orders: ['a','b'].map(mess_id => ({id:mess_id,mess_id,stay_id:'checked-out-stay',status:'delivered',total_paise:100,created_at:'2026-10-03',service_order_items:[]})),
    menu: [],payments: [],balances: [{stay_id:'s1',due_paise:0,pending_orders:0},{stay_id:'s2',due_paise:0,pending_orders:0}],locations:[{id:'a',name:'A'},{id:'b',name:'B'}],subscription:null,limit:500 }
  const result=scopeRoomBoard(board,'a')
  expect(result.rooms.map(room=>room.id)).toEqual(['r1']); expect(result.stays.map(stay=>stay.id)).toEqual(['s1'])
  expect(result.orders.map(order=>order.id)).toEqual(['a']); expect(result.balances.map(balance=>balance.stay_id)).toEqual(['s1'])
  expect(scopeRoomBoard(board,'removed').rooms).toEqual([]); expect(scopeRoomBoard(board,'removed').orders).toEqual([])
})
