/** Verified subscriptions and roles gate product entry; organization type is never authority. Codex, 2026-10-03. */
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useProductAccess } from './useProductAccess'
import { activeSubscription, products } from '@/features/products/catalog'
import { useAuthStore } from '@/stores/authStore'
import { isPathAllowedForRole, productHome, type ProductId } from './productNavigation'

/** Existing expired subscriptions retain history; unactivated products do not mount operations. */
export default function ProductBoundary({ product, children }: { product: ProductId; children: ReactNode }) {
  const { pathname } = useLocation()
  const { organization, user, roles, activeMess } = useAuthStore()
  const access = useProductAccess()
  const name = products.find(item => item.id === product)?.name

  if (organization?.approval_status !== 'active') return <section className="page-container"><h1>Business approval required</h1><Link to="/platform">View account status</Link></section>
  if (access.isError) return <section className="page-container" role="alert"><h1>Product access could not be verified</h1><button className="btn-primary" onClick={() => void access.refetch()}>Retry</button><Link to="/platform">Products & billing</Link></section>
  if (access.isPending) return <p className="page-container" role="status">Verifying {name} access…</p>
  const subscription = access.data?.subscriptions.find(item => item.product_id === product)
  if (!subscription) return <section className="page-container"><h1>{name} is not activated</h1><p>This is a separate product. Your other subscriptions do not enable its operations.</p><Link className="btn-primary" to="/platform">Choose a trial or subscription</Link></section>

  // Verify role permission for deep-link paths
  const owner = organization?.owner_id === user?.id
  const role = roles?.find(item => item.mess_id === activeMess?.id)
  const roleName = (role?.roles?.name ?? role?.role_name ?? '').toLowerCase()
  const isOwnerOrAdmin = owner || roleName === 'admin' || roleName === 'owner'

  if (!isPathAllowedForRole(pathname, roleName, isOwnerOrAdmin)) {
    return (
      <section className="page-container" role="alert">
        <h1>Access Restricted</h1>
        <p>The {roleName || 'staff'} role does not have permission to view this screen.</p>
        <Link className="btn-primary" to={productHome(product)}>
          Return to {name || 'workspace'}
        </Link>
      </section>
    )
  }

  return (
    <>
      {!activeSubscription(subscription) && (
        <div className="product-status-banner-container" role="status">
          <div className="product-status-banner">
            <div className="product-status-banner-content">
              <span className="product-status-banner-icon">⚠️</span>
              <span>
                <strong>{name} access has ended.</strong> Existing records remain readable; operational changes require renewal.
              </span>
            </div>
            <Link className="product-status-banner-link" to="/platform">
              Manage subscription &rarr;
            </Link>
          </div>
        </div>
      )}
      {children}
    </>
  )
}
