/** Unit tests for job separation across kitchen, cashier, reception, staff, and owner roles. */
import { describe, it, expect } from 'vitest'
import { filterNavigationByRole, isPathAllowedForRole, productNavigation } from './productNavigation'

describe('Job Separation in Product Navigation', () => {
  it('owner and admin have full navigation across all products', () => {
    for (const product of ['mess', 'restaurant', 'room_service'] as const) {
      const ownerItems = filterNavigationByRole(product, 'Owner', true)
      expect(ownerItems.map(i => i.label)).toEqual(productNavigation[product].map(i => i.label))

      const adminItems = filterNavigationByRole(product, 'admin', false)
      expect(adminItems.map(i => i.label)).toEqual(productNavigation[product].map(i => i.label))

      const managerItems = filterNavigationByRole(product, 'manager', false)
      expect(managerItems.map(i => i.label)).toEqual(productNavigation[product].map(i => i.label))
    }
  })

  describe('DineMaster (restaurant) role separation', () => {
    it('kitchen / chef sees only Today and Kitchen (KDS)', () => {
      const items = filterNavigationByRole('restaurant', 'chef', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Kitchen'])

      const cookItems = filterNavigationByRole('restaurant', 'cook', false)
      expect(cookItems.map(i => i.label)).toEqual(['Today', 'Kitchen'])
    })

    it('cashier sees Today, Orders, Tables, and Payments', () => {
      const items = filterNavigationByRole('restaurant', 'cashier', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Orders', 'Tables', 'Payments'])
    })

    it('floor staff / waiter sees Today, Orders, and Tables', () => {
      const items = filterNavigationByRole('restaurant', 'waiter', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Orders', 'Tables'])

      const staffItems = filterNavigationByRole('restaurant', 'staff', false)
      expect(staffItems.map(i => i.label)).toEqual(['Today', 'Orders', 'Tables'])
    })
  })

  describe('MessMaster (mess) role separation', () => {
    it('kitchen / cook sees Today, Meals, and Attendance', () => {
      const items = filterNavigationByRole('mess', 'cook', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Meals', 'Attendance'])

      const chefItems = filterNavigationByRole('mess', 'chef', false)
      expect(chefItems.map(i => i.label)).toEqual(['Today', 'Meals', 'Attendance'])
    })

    it('cashier / billing sees Today, Members, and Dues', () => {
      const items = filterNavigationByRole('mess', 'cashier', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Members', 'Dues'])
    })

    it('floor staff sees Today and Attendance', () => {
      const items = filterNavigationByRole('mess', 'staff', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Attendance'])
    })
  })

  describe('StayServe (room_service) role separation', () => {
    it('reception / frontdesk sees Today, Rooms & Stays, Guest Orders, and Folios', () => {
      const items = filterNavigationByRole('room_service', 'reception', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Rooms & Stays', 'Guest Orders', 'Folios'])

      const frontdeskItems = filterNavigationByRole('room_service', 'frontdesk', false)
      expect(frontdeskItems.map(i => i.label)).toEqual(['Today', 'Rooms & Stays', 'Guest Orders', 'Folios'])
    })

    it('kitchen sees Today, Guest Orders, and Delivery', () => {
      const items = filterNavigationByRole('room_service', 'chef', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Guest Orders', 'Delivery'])
    })

    it('delivery / staff sees Today, Guest Orders, and Delivery', () => {
      const items = filterNavigationByRole('room_service', 'delivery', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Guest Orders', 'Delivery'])
    })

    it('cashier sees Today, Rooms & Stays, and Folios', () => {
      const items = filterNavigationByRole('room_service', 'cashier', false)
      expect(items.map(i => i.label)).toEqual(['Today', 'Rooms & Stays', 'Folios'])
    })
  })

  describe('Deep-link role checking (isPathAllowedForRole)', () => {
    it('grants owner/admin access to any path', () => {
      expect(isPathAllowedForRole('/restaurant/finance', 'Owner', true)).toBe(true)
      expect(isPathAllowedForRole('/restaurant/reports', 'admin', false)).toBe(true)
      expect(isPathAllowedForRole('/mess/dues', 'manager', false)).toBe(true)
    })

    it('denies chef from accessing financial, reporting, and administrative pages', () => {
      expect(isPathAllowedForRole('/restaurant/finance', 'chef', false)).toBe(false)
      expect(isPathAllowedForRole('/restaurant/reports', 'chef', false)).toBe(false)
      expect(isPathAllowedForRole('/restaurant/inventory', 'chef', false)).toBe(false)
      expect(isPathAllowedForRole('/mess/dues', 'cook', false)).toBe(false)
      expect(isPathAllowedForRole('/mess/reports', 'chef', false)).toBe(false)
    })

    it('allows chef to access kitchen-specific operational paths', () => {
      expect(isPathAllowedForRole('/restaurant/kds', 'chef', false)).toBe(true)
      expect(isPathAllowedForRole('/restaurant/today', 'chef', false)).toBe(true)
      expect(isPathAllowedForRole('/mess/meals', 'cook', false)).toBe(true)
      expect(isPathAllowedForRole('/mess/attendance', 'chef', false)).toBe(true)
    })

    it('allows cashier to access billing and collection paths', () => {
      expect(isPathAllowedForRole('/restaurant/finance', 'cashier', false)).toBe(true)
      expect(isPathAllowedForRole('/restaurant/pos', 'cashier', false)).toBe(true)
      expect(isPathAllowedForRole('/mess/dues', 'cashier', false)).toBe(true)
      expect(isPathAllowedForRole('/mess/members', 'cashier', false)).toBe(true)
    })

    it('allows reception to access stay management and folios', () => {
      expect(isPathAllowedForRole('/room-service/rooms', 'reception', false)).toBe(true)
      expect(isPathAllowedForRole('/room-service/folios', 'reception', false)).toBe(true)
      expect(isPathAllowedForRole('/room-service/today', 'reception', false)).toBe(true)
    })
  })
})
