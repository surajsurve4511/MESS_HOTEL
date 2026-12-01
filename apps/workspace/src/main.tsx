import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ProductsPage from './platform/products/ProductsPage'

// This public showcase works without backend credentials or authentication startup.
const App = lazy(() => {
  const path=window.location.pathname.replace(/\/$/, '')
  if (['/login','/forgot-password','/reset-password'].includes(path)) return import('./platform/identity/AccountAccessPage')
  if (path==='/setup-business') return import('./platform/identity/BusinessSetupPage')
  if (path==='/register') return import('./platform/identity/AccountRegistrationPage')
  if (path==='/stay') return import('./products/room-service/pages/StayGuestPage')
  if (path==='/join') return import('./platform/team/JoinTeamPage')
  if (path==='/experience') return import('./pages/GuestExperiencePage')
  return import('./App')
})

const publicCatalogue = ['/', '/products'].includes(window.location.pathname.replace(/\/$/, '') || '/')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {publicCatalogue ? <ProductsPage /> : <Suspense fallback={<main className="page-container" role="status"><h1>HospitalityOS</h1><p>Opening your workspace…</p></main>}><App /></Suspense>}
  </StrictMode>,
)
