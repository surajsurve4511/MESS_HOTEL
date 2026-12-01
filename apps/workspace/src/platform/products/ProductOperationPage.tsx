/** Compatibility entry; real operations live under product-owned URLs. Codex, 2026-10-03. */
import { Navigate } from 'react-router-dom'
import { productHome, type ProductId } from './productNavigation'

export default function ProductOperationPage({ productId }: { productId: ProductId }) {
  return <Navigate to={productHome(productId)} replace />
}
