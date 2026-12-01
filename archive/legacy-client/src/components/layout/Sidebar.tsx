import { NavLink, useLocation, Link } from 'react-router-dom'
import {
  LayoutDashboard,
  UtensilsCrossed,
  CalendarDays,
  Users,
  Warehouse,
  ClipboardList,
  Truck,
  BarChart3,
  Settings,
  ChefHat,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Store,
  ListChecks,
  IndianRupee,
  MonitorSmartphone,
  MonitorPlay,
  Receipt,
  Globe,
} from 'lucide-react'
import { useState } from 'react'
import { useAuthStore } from '@/stores/authStore'

const NAV_ITEMS = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/messes', label: 'Messes', icon: Store },
  { path: '/menu', label: 'Menu Planner', icon: CalendarDays },
  { path: '/dishes', label: 'Dish Library', icon: UtensilsCrossed },
  { path: '/subscribers', label: 'Subscribers', icon: Users },
  { path: '/attendance', label: 'Attendance', icon: ClipboardList },
  { path: '/inventory', label: 'Inventory', icon: Warehouse },
  { path: '/workers', label: 'Workers', icon: ChefHat },
  { path: '/transport', label: 'Transport', icon: Truck },
  { path: '/finance', label: 'Finance', icon: IndianRupee },
  { path: '/pos', label: 'Point of Sale', icon: MonitorSmartphone },
  { path: '/kds', label: 'Kitchen Display', icon: MonitorPlay },
  { path: '/tabs', label: 'Running Tabs', icon: Receipt },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()
  const { activeMess, profile } = useAuthStore()

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-inner" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden' }}>
      {/* Brand */}
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <ChefHat size={22} />
        </div>
        {!collapsed && (
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-name">MessMaster</span>
            <span className="sidebar-brand-tag">PRO</span>
          </div>
        )}
      </div>

      {/* Active Mess */}
      {!collapsed && (
        <div className="sidebar-mess-badge">
          <div className="sidebar-mess-dot" />
          <span>{activeMess?.name || 'All Messes'}</span>
        </div>
      )}

      {/* Section Label */}
      {!collapsed && <div className="sidebar-section-label">NAVIGATION</div>}

      {/* Navigation */}
      <nav className="sidebar-nav">
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `sidebar-link ${isActive || location.pathname.startsWith(path) ? 'active' : ''}`
            }
            title={collapsed ? label : undefined}
          >
            <Icon size={19} strokeWidth={1.8} />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        {!collapsed && <div className="sidebar-section-label">ACCOUNT</div>}
        <button className="sidebar-link" title="Logout" onClick={() => { }}>
          <LogOut size={19} strokeWidth={1.8} />
          {!collapsed && <span>Logout</span>}
        </button>

        {/* Admin Tier Links */}
        {(profile?.role === 'admin' || profile?.role === 'owner') && (
          <div style={{ padding: '0 16px', marginBottom: 24 }}>
            <div style={{ fontSize: '0.6875rem', fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 8, paddingLeft: 12 }}>Executive</div>
            <Link
              to="/global"
              className={`nav-link ${location.pathname === '/global' ? 'active' : ''}`}
              style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 2, background: location.pathname === '/global' ? 'rgba(230,81,0,0.08)' : 'transparent', color: location.pathname === '/global' ? '#E65100' : 'var(--color-text-secondary)', borderLeft: location.pathname === '/global' ? '3px solid #E65100' : '3px solid transparent' }}
            >
              <Globe size={18} style={{ opacity: location.pathname === '/global' ? 1 : 0.7 }} />
              Global HQ
            </Link>
          </div>
        )}

      </div>
      </div>

      {/* Collapse Toggle */}
      <button
        className="sidebar-collapse-btn"
        onClick={() => setCollapsed(!collapsed)}
        title={collapsed ? 'Expand' : 'Collapse'}
      >
        {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </button>

      <style>{`
        .sidebar {
          position: fixed;
          top: 0;
          left: 0;
          height: 100vh;
          width: var(--sidebar-width);
          display: flex;
          flex-direction: column;
          background: linear-gradient(180deg, #1B2A4A 0%, #152238 100%);
          z-index: 50;
          transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .sidebar.collapsed {
          width: var(--sidebar-collapsed-width);
        }

        /* Brand */
        .sidebar-brand {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 24px 20px 20px;
        }
        .sidebar-logo {
          width: 42px;
          height: 42px;
          min-width: 42px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(135deg, #E65100, #FF6D00);
          border-radius: 12px;
          color: white;
          box-shadow: 0 4px 12px rgba(230, 81, 0, 0.35);
        }
        .sidebar-brand-text {
          display: flex;
          align-items: baseline;
          gap: 6px;
        }
        .sidebar-brand-name {
          font-size: 1.125rem;
          font-weight: 800;
          color: #FFFFFF;
          letter-spacing: -0.3px;
        }
        .sidebar-brand-tag {
          font-size: 0.625rem;
          font-weight: 800;
          color: #FF6D00;
          background: rgba(230, 81, 0, 0.15);
          padding: 2px 6px;
          border-radius: 4px;
          letter-spacing: 1px;
        }

        /* Mess Badge */
        .sidebar-mess-badge {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 16px 12px;
          padding: 8px 12px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 10px;
          font-size: 0.8125rem;
          font-weight: 500;
          color: var(--sidebar-text);
          cursor: pointer;
          transition: all 0.2s;
        }
        .sidebar-mess-badge:hover {
          background: rgba(255, 255, 255, 0.08);
        }
        .sidebar-mess-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #4CAF50;
          box-shadow: 0 0 6px rgba(76, 175, 80, 0.5);
        }

        /* Section Labels */
        .sidebar-section-label {
          font-size: 0.6875rem;
          font-weight: 700;
          color: rgba(255, 255, 255, 0.25);
          letter-spacing: 1.2px;
          padding: 8px 20px 6px;
        }

        /* Nav */
        .sidebar-nav {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 2px;
          padding: 0 10px;
        }

        .sidebar-link {
          position: relative;
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 9px 14px;
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--sidebar-text);
          text-decoration: none;
          border-radius: 10px;
          cursor: pointer;
          border: none;
          background: none;
          width: 100%;
          text-align: left;
          transition: all 0.15s ease;
          font-family: inherit;
        }
        .sidebar-link:hover {
          color: #FFFFFF;
          background: var(--sidebar-hover);
        }
        .sidebar-link.active {
          color: #FFFFFF;
          background: var(--sidebar-active-bg);
          font-weight: 600;
          border-left: 3px solid var(--sidebar-active-border);
          padding-left: 11px;
        }

        /* Footer */
        .sidebar-footer {
          padding: 8px 0 16px;
          margin-top: 8px;
          border-top: 1px solid rgba(255, 255, 255, 0.06);
        }
        .sidebar-footer .sidebar-link {
          margin: 0 10px;
          color: rgba(255, 255, 255, 0.45);
        }
        .sidebar-footer .sidebar-link:hover {
          color: #EF5350;
          background: rgba(239, 83, 80, 0.1);
        }

        /* Collapse Button */
        .sidebar-collapse-btn {
          position: absolute;
          top: 32px;
          right: -14px;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #FFFFFF;
          border: 1px solid var(--color-border);
          box-shadow: 0 2px 8px rgba(0,0,0,0.1);
          border-radius: 50%;
          color: var(--color-text-secondary);
          cursor: pointer;
          z-index: 51;
          transition: all 0.2s;
        }
        .sidebar-collapse-btn:hover {
          background: var(--color-primary);
          color: white;
          border-color: var(--color-primary);
        }

        .collapsed .sidebar-link {
          justify-content: center;
          padding: 10px;
        }
        .collapsed .sidebar-link.active {
          padding-left: 10px;
          border-left: none;
        }
        .collapsed .sidebar-brand {
          justify-content: center;
          padding: 24px 0 20px;
        }

        @media (max-width: 768px) {
          .sidebar {
            width: var(--sidebar-collapsed-width);
          }
          .sidebar-brand-text,
          .sidebar-mess-badge,
          .sidebar-section-label,
          .sidebar-link span {
            display: none !important;
          }
          .sidebar-link {
            justify-content: center;
            padding: 10px;
          }
          .sidebar-brand {
            justify-content: center;
            padding: 24px 0 20px;
          }
          .sidebar-collapse-btn {
            display: none;
          }
        }
      `}</style>
    </aside>
  )
}
