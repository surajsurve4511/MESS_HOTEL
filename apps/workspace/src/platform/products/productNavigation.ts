/** URL-owned product workspaces, independent of organization type. Codex, 2026-10-03. */
import type { Product } from '@/features/products/catalog'

export type ProductId = Product['id']
export interface WorkspaceLink { path: string; label: string }
export const productNavigation: Record<ProductId, WorkspaceLink[]> = {
  mess: [
    { path: '/mess/today', label: 'Today' },
    { path: '/mess/members', label: 'Members' },
    { path: '/mess/plans', label: 'Plans' },
    { path: '/mess/meals', label: 'Meals' },
    { path: '/mess/attendance', label: 'Attendance' },
    { path: '/mess/dues', label: 'Dues' },
    { path: '/mess/reports', label: 'Reports' },
  ],
  restaurant: [
    { path: '/restaurant/today', label: 'Today' },
    { path: '/restaurant/orders', label: 'Orders' },
    { path: '/restaurant/tables', label: 'Tables' },
    { path: '/restaurant/menu', label: 'Menu' },
    { path: '/restaurant/inventory', label: 'Ingredients & Stock' },
    { path: '/restaurant/kds', label: 'Kitchen' },
    { path: '/restaurant/finance', label: 'Payments' },
    { path: '/restaurant/reports', label: 'Reports' },
  ],
  room_service: [
    { path: '/room-service/today', label: 'Today' },
    { path: '/room-service/rooms', label: 'Rooms & Stays' },
    { path: '/room-service/orders', label: 'Guest Orders' },
    { path: '/room-service/menu', label: 'Service Menu' },
    { path: '/room-service/delivery', label: 'Delivery' },
    { path: '/room-service/folios', label: 'Folios' },
  ],
}
export const accountNavigation: WorkspaceLink[] = [
  { path: '/platform', label: 'Products & Billing' },
  { path: '/messes', label: 'Business Locations' },
  { path: '/team', label: 'Team & Access' },
  { path: '/settings', label: 'Settings' },
]

/** Exact path segments prevent a similarly named public URL from inheriting a product. */
export function productForPath(pathname: string): ProductId | null {
  const segment = pathname.split('/')[1]
  if (segment === 'mess') return 'mess'
  if (segment === 'restaurant' && !['/restaurant/login', '/restaurant/register'].includes(pathname)) return 'restaurant'
  return segment === 'room-service' ? 'room_service' : null
}

/** Canonical entry is a real product dashboard, never a generic list of module links. */
export function productHome(product: ProductId): string { return productNavigation[product][0].path }

/**
 * Filters operational links by assigned location role to enforce job separation:
 * - Kitchen: chef, cook, kitchen
 * - Cashier: cashier, billing
 * - Reception: reception, frontdesk
 * - Staff: waiter, floor, delivery
 * - Owner / Admin / Manager: full access
 */
export function filterNavigationByRole(
  product: ProductId,
  roleName: string | null | undefined,
  isOwnerOrAdmin: boolean
): WorkspaceLink[] {
  const items = productNavigation[product] || []
  const normRole = (roleName || '').trim().toLowerCase()
  if (isOwnerOrAdmin || normRole === 'owner' || normRole === 'admin' || normRole === 'manager') {
    return items
  }

  if (product === 'restaurant') {
    if (['chef', 'cook', 'kitchen'].includes(normRole)) {
      return items.filter(item => ['Today', 'Kitchen'].includes(item.label))
    }
    if (['cashier', 'billing'].includes(normRole)) {
      return items.filter(item => ['Today', 'Orders', 'Tables', 'Payments'].includes(item.label))
    }
    if (['staff', 'waiter', 'floor'].includes(normRole)) {
      return items.filter(item => ['Today', 'Orders', 'Tables'].includes(item.label))
    }
    return items.filter(item => ['Today'].includes(item.label))
  }

  if (product === 'mess') {
    if (['chef', 'cook', 'kitchen'].includes(normRole)) {
      return items.filter(item => ['Today', 'Meals', 'Attendance'].includes(item.label))
    }
    if (['cashier', 'billing'].includes(normRole)) {
      return items.filter(item => ['Today', 'Members', 'Dues'].includes(item.label))
    }
    if (['staff', 'floor'].includes(normRole)) {
      return items.filter(item => ['Today', 'Attendance'].includes(item.label))
    }
    return items.filter(item => ['Today'].includes(item.label))
  }

  if (product === 'room_service') {
    if (['chef', 'cook', 'kitchen'].includes(normRole)) {
      return items.filter(item => ['Today', 'Guest Orders', 'Delivery'].includes(item.label))
    }
    if (['reception', 'frontdesk'].includes(normRole)) {
      return items.filter(item => ['Today', 'Rooms & Stays', 'Guest Orders', 'Folios'].includes(item.label))
    }
    if (['cashier', 'billing'].includes(normRole)) {
      return items.filter(item => ['Today', 'Rooms & Stays', 'Folios'].includes(item.label))
    }
    if (['staff', 'delivery', 'floor'].includes(normRole)) {
      return items.filter(item => ['Today', 'Guest Orders', 'Delivery'].includes(item.label))
    }
    return items.filter(item => ['Today'].includes(item.label))
  }

  return items
}

/**
 * Checks whether an operational pathname is permitted for the active role.
 * Owner and Admin have full access; specialized staff roles are constrained.
 */
export function isPathAllowedForRole(
  pathname: string,
  roleName: string | null | undefined,
  isOwnerOrAdmin: boolean
): boolean {
  const normRole = (roleName || '').trim().toLowerCase()
  if (isOwnerOrAdmin || normRole === 'owner' || normRole === 'admin' || normRole === 'manager') {
    return true
  }

  const product = productForPath(pathname)
  if (!product) return true

  const allowed = filterNavigationByRole(product, roleName, isOwnerOrAdmin)
  if (pathname === '/restaurant/pos') {
    return ['cashier', 'billing', 'staff', 'waiter'].includes(normRole)
  }
  if (pathname === '/restaurant/tabs') {
    return ['cashier', 'billing'].includes(normRole)
  }
  return allowed.some(link => link.path === pathname)
}

/** Old bookmarks have an explicit owner; ambiguous shared dashboards return to product selection. */
export const legacyProductRedirects: Record<string, string> = {
  '/dashboard': '/platform', '/mess-operations': '/mess/today', '/restaurant-operations': '/restaurant/today',
  '/restaurant/dashboard': '/restaurant/today', '/room-service': '/room-service/today',
  '/subscribers': '/mess/members', '/menu': '/mess/meals', '/attendance': '/mess/attendance',
  '/finance': '/mess/dues', '/analytics': '/mess/reports',
  '/dishes': '/platform', '/pos': '/restaurant/pos', '/kds': '/restaurant/kds', '/tabs': '/restaurant/tabs',
}
