import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, Link } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import supabase from '@/lib/supabase'
import { authApi, setToken, ApiError } from '@/lib/api'
import { createWorkspaceSessionWatcher } from '@/platform/identity/workspaceSession'
import { businessAccessView } from '@hospitalityos/contracts/business-access'

import Sidebar from '@/components/layout/Sidebar'
import LocationBoundary from '@/platform/locations/LocationBoundary'
import ProductBoundary from '@/platform/products/ProductBoundary'
import ErrorBoundary from '@/components/common/ErrorBoundary'
import NetworkStatusBanner from '@/components/common/NetworkStatusBanner'
import { legacyProductRedirects, productForPath } from '@/platform/products/productNavigation'
import { products } from '@/features/products/catalog'
import RegisterPage from '@/pages/RegisterPage'
import LoginPage from '@/pages/LoginPage'
import RestaurantDashboardPage from '@/products/restaurant/pages/RestaurantDashboardPage'
import RestaurantOrdersPage from '@/products/restaurant/pages/RestaurantOrdersPage'
import RestaurantAuditLogPage from '@/products/restaurant/pages/RestaurantAuditLogPage'
import RestaurantTablesPage from '@/products/restaurant/pages/RestaurantTablesPage'
import RestaurantCustomersPage from '@/products/restaurant/pages/RestaurantCustomersPage'
import RestaurantReservationsPage from '@/products/restaurant/pages/RestaurantReservationsPage'
import RestaurantExpensesPage from '@/products/restaurant/pages/RestaurantExpensesPage'
import RestaurantKDSPage from '@/products/restaurant/pages/RestaurantKDSPage'
import RestaurantFinancePage from '@/products/restaurant/pages/RestaurantFinancePage'
import DashboardPage from '@/pages/DashboardPage'
import MessesPage from '@/platform/locations/MessesPage'
import DishesPage from '@/pages/DishesPage'
import MenuPlannerPage from '@/products/mess/pages/MenuPlannerPage'
import SubscribersPage from '@/products/mess/pages/SubscribersPage'
import POSPage from '@/pages/POSPage'
import TabsPage from '@/pages/TabsPage'
import SettingsPage from '@/pages/SettingsPage'
import MessReportsPage from '@/products/mess/pages/MessReportsPage'
import AttendancePage from '@/products/mess/pages/AttendancePage'
import PublicMenuPage from '@/pages/PublicMenuPage'
import QRMenuPage from '@/pages/customer/QRMenuPage'
import PendingApprovalPage from '@/pages/PendingApprovalPage'
import ProductsPage from '@/platform/products/ProductsPage'
import RestaurantInventoryPage from '@/products/restaurant/pages/RestaurantInventoryPage'
import { useAuthStore } from '@/stores/authStore'



import './index.css'
import '@/features/products/platform.css'

const GuestExperiencePage = lazy(() => import('@/pages/GuestExperiencePage'))
const ProductWorkspacePage = lazy(() => import('@/platform/products/ProductWorkspacePage'))
const RoomServicePage = lazy(() => import('@/products/room-service/pages/RoomServicePage'))
const TeamPage = lazy(() => import('@/platform/team/TeamPage'))
const JoinTeamPage = lazy(() => import('@/platform/team/JoinTeamPage'))
const StayGuestPage = lazy(() => import('@/products/room-service/pages/StayGuestPage'))

/** Each identity/product owns a cache; the label is diagnostic, never authorization. */
function scopedQueryClient(scope: string, staleTime: number) {
  return new QueryClient({ defaultOptions: { queries: { meta: { scope }, staleTime, retry: 1 } } })
}

// Layout wrapper with sidebar
function AppLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation()
  const product = productForPath(pathname)
  const { user, organization, activeMess } = useAuthStore()
  const scope = `${user?.id ?? 'public'}:${organization?.id ?? 'none'}:${activeMess?.id ?? 'none'}:${product ?? 'account'}`
  const client = useMemo(() => scopedQueryClient(scope, 30_000), [scope])
  useEffect(() => () => { void client.cancelQueries(); client.clear() }, [client])
  useEffect(() => { document.title = `${products.find(item => item.id === product)?.name ?? 'HospitalityOS'} · Workspace` }, [product])
  const operation = <LocationBoundary>{children ?? <Outlet />}</LocationBoundary>
  return (
    <QueryClientProvider client={client} key={`${product ?? 'account'}:${activeMess?.id ?? 'none'}`}>
    <div className="hos-app-layout">
      <Sidebar />
      <div className="hos-app-main">
        <NetworkStatusBanner />
        <ErrorBoundary key={`${product ?? 'account'}:${activeMess?.id ?? 'none'}`}>
          {product ? <ProductBoundary product={product}>{operation}</ProductBoundary> : operation}
        </ErrorBoundary>
      </div>
    </div>
    </QueryClientProvider>
  )
}

function App() {
  const { isAuthenticated, isGuest, organization, user, activeMess, setAuth, logout, setIsLoading, isLoading } = useAuthStore()
  const scope = `${user?.id ?? 'public'}:${organization?.id ?? 'none'}:${activeMess?.id ?? 'none'}`
  const queryClient = useMemo(() => scopedQueryClient(scope, 5 * 60 * 1000), [scope])
  const access = businessAccessView(organization?.approval_status)
  const isPending = !access.operational
  const [sessionProblem, setSessionProblem] = useState<string | null>(null)


  useEffect(() => () => {
    // Each identity/business owns a separate cache; obsolete requests cannot fill its replacement.
    void queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  // Listen for Supabase auth state changes (official pattern)
  useEffect(() => {
    let live = true, observedEvent = false
    const watcher = createWorkspaceSessionWatcher<Awaited<ReturnType<typeof authApi.me>>>(supabase.auth, {
      currentActor: () => useAuthStore.getState().user?.id ?? null,
      clear: () => useAuthStore.getState().logout(), loading: setIsLoading,
      saveToken: setToken, load: authApi.me, adopt: setAuth,
      failure: error => {
        setSessionProblem(error instanceof Error ? error.message : error ? 'Account context unavailable. Please retry.' : null)
        if (error instanceof ApiError && ['BUSINESS_SETUP_REQUIRED', 'BUSINESS_TAG_TAKEN'].includes(error.code ?? '')) window.location.assign('/setup-business')
      },
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!live) return
      observedEvent = true
      watcher.update(event === 'SIGNED_OUT' ? null : session)
    })
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!live || observedEvent) return
      watcher.update(error ? null : data.session)
      if (error) setSessionProblem('Session verification unavailable. Please retry.')
    }).catch(() => {
      if (live && !observedEvent) { watcher.update(null); setSessionProblem('Session verification unavailable. Please retry.') }
    })
    return () => {
      live = false
      watcher.dispose()
      subscription.unsubscribe()
    }
  }, [logout, setIsLoading, setAuth])

  if (isLoading) {
    return (
      <div role="status" aria-label="Verifying account access" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--color-bg-primary, #F5F5F5)' }}>
        <div className="spinner" style={{ width: '40px', height: '40px', borderWidth: '3px' }} />
      </div>
    )
  }
  if (sessionProblem) return <main className="hos-platform"><div className="hos-content"><section className="hos-panel hos-account">
    <h1>Account context unavailable</h1><p role="alert">{sessionProblem}</p><p>Private business screens stay hidden until your account is verified.</p>
    <div className="hos-controls"><button className="hos-button" onClick={() => window.location.reload()}>Retry verification</button><a href="/login">Sign in</a><a href="/products">Explore products</a></div>
  </section></div></main>

  return (
    <ErrorBoundary title="Workspace temporarily unavailable">
      <QueryClientProvider key={`${user?.id ?? 'public'}:${organization?.id ?? 'none'}:${activeMess?.id ?? 'none'}`} client={queryClient}>
        <BrowserRouter>
          <Routes>
          {/* Public Routes */}
          <Route path="/join" element={<Suspense fallback={<p role="status">Loading invitation…</p>}><JoinTeamPage /></Suspense>} />
          <Route path="/team" element={isAuthenticated && !isGuest && !isPending ? <AppLayout><Suspense fallback={<p role="status">Loading team…</p>}><TeamPage /></Suspense></AppLayout> : <Navigate to="/platform" replace />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/stay" element={<Suspense fallback={<p role="status">Loading guest menu…</p>}><StayGuestPage /></Suspense>} />
          <Route path="/platform" element={isAuthenticated && !isGuest ? access.operational ? <AppLayout><Suspense fallback={<p role="status">Loading workspace…</p>}><ProductWorkspacePage /></Suspense></AppLayout> : <Navigate to="/pending-approval" replace /> : <Navigate to="/login" replace />} />
          <Route path="/messes" element={isAuthenticated && !isGuest ? access.setup ? <AppLayout><MessesPage /></AppLayout> : <Navigate to="/pending-approval" replace /> : <Navigate to="/login" replace />} />
          <Route path="/settings" element={isAuthenticated && !isGuest ? <AppLayout><SettingsPage /></AppLayout> : <Navigate to="/login" replace />} />
          <Route path="/experience" element={<Suspense fallback={<p role="status">Loading experience…</p>}><GuestExperiencePage /></Suspense>} />
          <Route path="/" element={<Navigate to="/products" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/restaurant/login" element={<Navigate to="/login" replace />} />
          <Route path="/restaurant/register" element={<Navigate to="/register?product=restaurant" replace />} />
          <Route path="/m/:messId" element={<PublicMenuPage />} />
          <Route path="/qr/:tableId" element={<QRMenuPage />} />

          {/* Pending Approval */}
          <Route path="/pending-approval" element={isAuthenticated && !isGuest ? <PendingApprovalPage /> : <Navigate to="/login" replace />} />

          {/* Protected Routes */}
          {isAuthenticated && !isGuest ? (
            isPending ? (
              <Route path="*" element={<Navigate to="/pending-approval" replace />} />
            ) : (
              <Route element={<AppLayout />}>
                {/* Each URL owns one product; a business can use all three independently. */}
                <Route path="/mess/today" element={<DashboardPage />} />
                <Route path="/mess/members" element={<SubscribersPage key="members" section="members" />} />
                <Route path="/mess/plans" element={<SubscribersPage key="plans" section="plans" />} />
                <Route path="/mess/meals" element={<MenuPlannerPage />} />
                <Route path="/mess/dishes" element={<DishesPage />} />
                <Route path="/mess/attendance" element={<AttendancePage />} />
                <Route path="/mess/dues" element={<SubscribersPage key="dues" section="billing" />} />
                <Route path="/mess/reports" element={<MessReportsPage />} />
                <Route path="/restaurant/today" element={<RestaurantDashboardPage />} />
                <Route path="/restaurant/orders" element={<RestaurantOrdersPage />} />
                <Route path="/restaurant/tables" element={<RestaurantTablesPage />} />
                <Route path="/restaurant/menu" element={<DishesPage />} />
                <Route path="/restaurant/inventory" element={<RestaurantInventoryPage />} />
                <Route path="/restaurant/kds" element={<RestaurantKDSPage />} />
                <Route path="/restaurant/finance" element={<RestaurantFinancePage />} />
                <Route path="/restaurant/reports" element={<RestaurantAuditLogPage />} />
                <Route path="/restaurant/pos" element={<POSPage />} />
                <Route path="/restaurant/tabs" element={<TabsPage />} />
                <Route path="/restaurant/customers" element={<RestaurantCustomersPage />} />
                <Route path="/restaurant/reservations" element={<RestaurantReservationsPage />} />
                <Route path="/restaurant/expenses" element={<RestaurantExpensesPage />} />
                <Route path="/restaurant/audit" element={<Navigate to="/restaurant/reports" replace />} />
                {(['today', 'rooms', 'orders', 'menu', 'delivery', 'folios'] as const).map(section =>
                  <Route key={section} path={`/room-service/${section}`} element={<Suspense fallback={<p role="status">Loading StayServe…</p>}><RoomServicePage key={section} section={section} /></Suspense>} />
                )}
                <Route path="/global" element={<Navigate to="/platform" replace />} />
                {Object.entries(legacyProductRedirects).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
                <Route path="*" element={<section className="page-container"><h1>Page not found</h1><p>This address does not match an available workspace page.</p><Link to="/platform">Choose your product</Link></section>} />
              </Route>
            )
          ) : (
            <Route path="*" element={<Navigate to="/login" replace />} />
          )}
        </Routes>
      </BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#FFFFFF',
            color: '#1A1A1A',
            border: '1px solid #E8E5DF',
            borderRadius: '12px',
            fontSize: '0.875rem',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
          },
        }}
      />
    </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
