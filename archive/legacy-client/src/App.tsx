import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'

import Sidebar from '@/components/layout/Sidebar'
import LoginPage from '@/pages/LoginPage'
import DashboardPage from '@/pages/DashboardPage'
import MessesPage from '@/platform/locations/MessesPage'
import PlaceholderPage from '@/pages/PlaceholderPage'
import DishesPage from '@/pages/DishesPage'
import MenuPlannerPage from '@/products/mess/pages/MenuPlannerPage'
import TaskBoardPage from '@/pages/TaskBoardPage'
import WorkersPage from '@/pages/WorkersPage'
import MyTasksPage from '@/pages/MyTasksPage'
import InventoryPage from '@/pages/InventoryPage'
import TransportPage from '@/pages/TransportPage'
import SubscribersPage from '@/products/mess/pages/SubscribersPage'
import FinancePage from '@/products/mess/pages/FinancePage'
import POSPage from '@/pages/POSPage'
import KDSPage from '@/pages/KDSPage'
import TabsPage from '@/pages/TabsPage'
import GlobalHQPage from '@/pages/GlobalHQPage'
import SettingsPage from '@/pages/SettingsPage'
import AnalyticsPage from '@/pages/AnalyticsPage'
import AttendancePage from '@/products/mess/pages/AttendancePage'
import PublicMenuPage from '@/pages/PublicMenuPage'
import { useAuthStore } from '@/stores/authStore'

import {
  Store,
  CalendarDays,
  UtensilsCrossed,
  Users,
  ClipboardList,
  Warehouse,
  ChefHat,
  Truck,
  BarChart3,
  Settings,
} from 'lucide-react'

import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
})

// Layout wrapper with sidebar
function AppLayout() {
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <Sidebar />
      <main style={{
        flex: 1,
        marginLeft: 'var(--sidebar-width)',
        minHeight: '100vh',
        transition: 'margin-left 0.25s ease',
      }}>
        <Outlet />
      </main>
    </div>
  )
}

function App() {
  const { token, user } = useAuthStore()
  const isAuthenticated = !!token && !!user

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/m/:messId" element={<PublicMenuPage />} />

          {/* Protected routes */}
          {isAuthenticated ? (
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/messes" element={<MessesPage />} />
              <Route path="/menu" element={<MenuPlannerPage />} />
              <Route path="/dishes" element={<DishesPage />} />
              <Route path="/subscribers" element={<SubscribersPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/workers" element={<WorkersPage />} />
              <Route path="/tasks" element={<TaskBoardPage />} />
              <Route path="/my-tasks" element={<MyTasksPage />} />
              <Route path="/transport" element={<TransportPage />} />
              <Route path="/finance" element={<FinancePage />} />
              <Route path="/pos" element={<POSPage />} />
              <Route path="/kds" element={<KDSPage />} />
              <Route path="/tabs" element={<TabsPage />} />
              <Route path="/global" element={<GlobalHQPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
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
  )
}

export default App
