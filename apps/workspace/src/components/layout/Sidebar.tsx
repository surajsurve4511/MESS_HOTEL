import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import supabase from '@/lib/supabase'
import {
  LogOut, ChevronLeft, ChevronRight, ListChecks, Globe, LogIn,
  LayoutDashboard, ShoppingBag, LayoutGrid, UtensilsCrossed, Boxes, ChefHat, Receipt, BarChart3,
  Users, Ticket, Utensils, UserCheck, IndianRupee,
  BedDouble, BellRing, Truck, FileText,
  Sparkles, Building2, ShieldCheck, Settings,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useAuthStore } from '@/stores/authStore'
import toast from 'react-hot-toast'
import { products } from '@/features/products/catalog'
import { accountNavigation, productForPath, productHome, productNavigation, filterNavigationByRole } from '@/platform/products/productNavigation'
import { useProductAccess } from '@/platform/products/useProductAccess'

interface NavMeta {
  icon: LucideIcon
  emoji: string
}

const NAV_ITEM_META: Record<string, NavMeta> = {
  // Mess / MessMaster
  '/mess/today': { icon: LayoutDashboard, emoji: '📊' },
  '/mess/members': { icon: Users, emoji: '👥' },
  '/mess/plans': { icon: Ticket, emoji: '🎫' },
  '/mess/meals': { icon: Utensils, emoji: '🍲' },
  '/mess/attendance': { icon: UserCheck, emoji: '✅' },
  '/mess/dues': { icon: IndianRupee, emoji: '💰' },
  '/mess/reports': { icon: BarChart3, emoji: '📈' },

  // Restaurant / DineMaster
  '/restaurant/today': { icon: LayoutDashboard, emoji: '📊' },
  '/restaurant/orders': { icon: ShoppingBag, emoji: '🛍️' },
  '/restaurant/tables': { icon: LayoutGrid, emoji: '🪑' },
  '/restaurant/menu': { icon: UtensilsCrossed, emoji: '🍽️' },
  '/restaurant/inventory': { icon: Boxes, emoji: '📦' },
  '/restaurant/kds': { icon: ChefHat, emoji: '👨‍🍳' },
  '/restaurant/finance': { icon: Receipt, emoji: '💳' },
  '/restaurant/reports': { icon: BarChart3, emoji: '📈' },

  // Room Service / StayServe
  '/room-service/today': { icon: LayoutDashboard, emoji: '📊' },
  '/room-service/rooms': { icon: BedDouble, emoji: '🛏️' },
  '/room-service/orders': { icon: BellRing, emoji: '🛎️' },
  '/room-service/menu': { icon: UtensilsCrossed, emoji: '🍽️' },
  '/room-service/delivery': { icon: Truck, emoji: '🚚' },
  '/room-service/folios': { icon: FileText, emoji: '📄' },

  // Account
  '/platform': { icon: Sparkles, emoji: '✨' },
  '/messes': { icon: Building2, emoji: '🏢' },
  '/team': { icon: ShieldCheck, emoji: '🛡️' },
  '/settings': { icon: Settings, emoji: '⚙️' },
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const [showLogoutModal, setShowLogoutModal] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { activeMess, messes, setActiveMess, roles, isGuest, organization, user, logout } = useAuthStore()
  const productId = productForPath(location.pathname)
  const product = products.find(item => item.id === productId)
  const access = useProductAccess()
  const subscribed = access.isSuccess ? access.data.subscriptions : []
  const accessSuffix = access.isError ? ' · Access unverified' : access.isPending ? ' · Access not verified yet' : null
  const owner = organization?.owner_id === user?.id
  const role = roles?.find(item => item.mess_id === activeMess?.id)
  const roleName = (role?.roles?.name ?? role?.role_name ?? '').toLowerCase()
  const isOwnerOrAdmin = owner || roleName === 'admin' || roleName === 'owner'
  const isSubscribed = productId ? subscribed.some(item => item.product_id === productId) : false
  const navItems = productId && isSubscribed
    ? filterNavigationByRole(productId, roleName, isOwnerOrAdmin)
    : []

  const productEmoji = productId === 'restaurant' ? '🍽️' : productId === 'room_service' ? '🛎️' : productId === 'mess' ? '🍲' : '✨'

  const handleLogout = async () => {
    await supabase.auth.signOut()
    logout()
    toast.success('Logged out successfully')
    setShowLogoutModal(false)
    navigate('/login')
  }

  return (
    <>
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-inner" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden' }}>
        {/* Brand */}
        <div className="sidebar-brand">
          <div className={`sidebar-logo ${productId ?? ''}`}>
            <span className="sidebar-product-badge-emoji">{productEmoji}</span>
          </div>
          {!collapsed && (
            <div className="sidebar-brand-text">
              <span className="sidebar-brand-name">{product?.name ?? 'HospitalityOS'}</span>
              <span className={`sidebar-brand-tag ${productId ?? ''}`}>{product ? 'SUITE' : 'PLATFORM'}</span>
            </div>
          )}
        </div>

        {/* Guest Banner */}
        {isGuest && !collapsed && (
          <div className="sidebar-guest-badge">
            <span>👤 Guest Mode</span>
          </div>
        )}

        {/* Active Mess / Outlet */}
        {!collapsed && <div className="sidebar-mess-badge"><select className="sidebar-location-select" aria-label="Product workspace" value={productId ?? ''} onChange={event => {
          const selected = products.find(item => item.id === event.target.value)
          navigate(selected ? productHome(selected.id) : '/platform')
        }}><option value="">Products & Billing</option>{products.map(item => <option key={item.id} value={item.id}>{item.name}{accessSuffix ?? (subscribed.some(subscription => subscription.product_id === item.id) ? '' : ' · Not activated')}</option>)}</select></div>}
        {!isGuest && !collapsed && (
          <div className="sidebar-mess-badge">
            <div className="sidebar-mess-dot" />
            <select className="sidebar-location-select" aria-label="Selected business location" value={activeMess?.id || ''} onChange={event => setActiveMess(messes.find(mess => mess.id === event.target.value) ?? null)}>
              <option value="" disabled>No location selected</option>
              {messes.map(mess => (
                <option key={mess.id} value={mess.id}>
                  {mess.name}{!mess.is_active ? ' · Inactive (Paused)' : mess.lifecycle_state === 'closing' ? ' · Closing (closeout only)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Section Label */}
        {!collapsed && <div className="sidebar-section-label">{product?.name ? `${product.name.toUpperCase()} WORKSPACE` : 'BUSINESS ACCOUNT'}</div>}

        {/* Navigation */}
        <nav className="sidebar-nav">
          {navItems.map(({ path, label }) => {
            const meta = NAV_ITEM_META[path] || { icon: ListChecks, emoji: '📋' }
            const Icon = meta.icon
            return (
              <NavLink
                key={path}
                to={path}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''}`
                }
                title={collapsed ? `${meta.emoji} ${label}` : undefined}
              >
                <span className="sidebar-item-icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                {!collapsed && (
                  <span className="sidebar-item-label">
                    <span>{label}</span>
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Footer */}
        <div className="sidebar-footer">
          {!collapsed && <div className="sidebar-section-label">ACCOUNT</div>}
          {accountNavigation.filter(item => owner || item.path !== '/team').map(item => {
            const meta = NAV_ITEM_META[item.path] || { icon: Globe, emoji: '🌐' }
            const Icon = meta.icon
            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={collapsed ? `${meta.emoji} ${item.label}` : item.label}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <span className="sidebar-item-icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                {!collapsed && (
                  <span className="sidebar-item-label">
                    <span>{item.label}</span>
                  </span>
                )}
              </NavLink>
            )
          })}

          {isGuest ? (
            <button className="sidebar-link sidebar-signin-btn" title="Sign In" onClick={() => navigate('/login')}>
              <span className="sidebar-item-icon">
                <LogIn size={18} strokeWidth={1.9} />
              </span>
              {!collapsed && (
                <span className="sidebar-item-label">
                  <span>Sign In</span>
                </span>
              )}
            </button>
          ) : (
            <button className="sidebar-link" title="Logout" onClick={() => setShowLogoutModal(true)}>
              <span className="sidebar-item-icon">
                <LogOut size={18} strokeWidth={1.9} />
              </span>
              {!collapsed && (
                <span className="sidebar-item-label">
                  <span>Logout</span>
                </span>
              )}
            </button>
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
            background: linear-gradient(135deg, #1E88E5, #1565C0);
            border-radius: 12px;
            color: white;
            box-shadow: 0 4px 12px rgba(30, 136, 229, 0.35);
          }
          .sidebar-logo.mess {
            background: linear-gradient(135deg, #E65100, #FF6D00);
            box-shadow: 0 4px 12px rgba(230, 81, 0, 0.35);
          }
          .sidebar-logo.restaurant {
            background: linear-gradient(135deg, #C62828, #EF5350);
            box-shadow: 0 4px 12px rgba(211, 47, 47, 0.35);
          }
          .sidebar-logo.room_service {
            background: linear-gradient(135deg, #4A148C, #7B1FA2);
            box-shadow: 0 4px 12px rgba(123, 31, 162, 0.35);
          }
          .sidebar-product-badge-emoji {
            font-size: 22px;
            line-height: 1;
            display: flex;
            align-items: center;
            justify-content: center;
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
            color: #64B5F6;
            background: rgba(30, 136, 229, 0.15);
            padding: 2px 6px;
            border-radius: 4px;
            letter-spacing: 1px;
          }
          .sidebar-brand-tag.mess {
            color: #FF6D00;
            background: rgba(230, 81, 0, 0.15);
          }
          .sidebar-brand-tag.restaurant {
            color: #EF5350;
            background: rgba(211, 47, 47, 0.15);
          }
          .sidebar-brand-tag.room_service {
            color: #BA68C8;
            background: rgba(123, 31, 162, 0.15);
          }

          /* Guest Badge */
          .sidebar-guest-badge {
            display: flex;
            align-items: center;
            gap: 8px;
            margin: 0 16px 12px;
            padding: 8px 12px;
            background: rgba(255, 193, 7, 0.12);
            border: 1px solid rgba(255, 193, 7, 0.25);
            border-radius: 10px;
            font-size: 0.8125rem;
            font-weight: 600;
            color: #FFD54F;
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
          .sidebar-location-select {
            min-width: 0;
            width: 100%;
            border: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            cursor: pointer;
          }
          .sidebar-location-select option {
            color: var(--color-text);
            background: var(--color-bg);
          }
          .sidebar-location-select:focus-visible {
            outline: 2px solid var(--color-primary);
            outline-offset: 3px;
          }

          /* Section Labels */
          .sidebar-section-label {
            font-size: 0.6875rem;
            font-weight: 700;
            color: rgba(255, 255, 255, 0.35);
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
            gap: 10px;
            padding: 8px 12px;
            font-size: 0.875rem;
            font-weight: 500;
            color: var(--sidebar-text);
            text-decoration: none;
            border-radius: 8px;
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
            padding-left: 9px;
          }

          .sidebar-item-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            min-width: 28px;
            border-radius: 7px;
            background: rgba(255, 255, 255, 0.05);
            color: rgba(255, 255, 255, 0.7);
            transition: all 0.15s ease;
          }
          .sidebar-link:hover .sidebar-item-icon {
            background: rgba(255, 255, 255, 0.12);
            color: #FFFFFF;
          }
          .sidebar-link.active .sidebar-item-icon {
            background: rgba(230, 81, 0, 0.28);
            color: #FF8A50;
            box-shadow: 0 0 10px rgba(255, 109, 0, 0.25);
          }
          .sidebar-item-label {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          /* Sign In button for guests */
          .sidebar-signin-btn {
            color: #4CAF50 !important;
          }
          .sidebar-signin-btn:hover {
            background: rgba(76, 175, 80, 0.12) !important;
            color: #66BB6A !important;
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
            padding: 8px;
          }
          .collapsed .sidebar-link.active {
            padding-left: 8px;
            border-left: none;
          }
          .collapsed .sidebar-item-label {
            display: none !important;
          }
          .collapsed .sidebar-item-icon {
            margin: 0 auto;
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
            .sidebar-guest-badge,
            .sidebar-section-label,
            .sidebar-item-label {
              display: none !important;
            }
            .sidebar-link {
              justify-content: center;
              padding: 10px;
            }
            .sidebar-item-icon {
              margin: 0 auto;
            }
            .sidebar-brand {
              justify-content: center;
              padding: 24px 0 20px;
            }
            .sidebar-collapse-btn {
              display: none;
            }
          }

          /* Logout Confirmation Modal */
          .logout-modal-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.5);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            animation: fadeIn 0.15s ease;
          }
          .logout-modal {
            background: white;
            border-radius: 16px;
            padding: 32px;
            width: 400px;
            max-width: 90vw;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
            animation: slideUp 0.2s ease;
          }
          .logout-modal h3 {
            font-size: 1.25rem;
            font-weight: 700;
            margin-bottom: 8px;
            color: #1A1A1A;
          }
          .logout-modal p {
            font-size: 0.9375rem;
            color: #666;
            margin-bottom: 24px;
            line-height: 1.5;
          }
          .logout-modal-actions {
            display: flex;
            gap: 12px;
            justify-content: flex-end;
          }
          .logout-modal-actions button {
            padding: 10px 24px;
            border-radius: 10px;
            font-weight: 600;
            font-size: 0.875rem;
            cursor: pointer;
            border: none;
            font-family: inherit;
            transition: all 0.15s;
          }
          .btn-modal-cancel {
            background: #F5F5F5;
            color: #666;
          }
          .btn-modal-cancel:hover {
            background: #EEEEEE;
          }
          .btn-modal-logout {
            background: #EF5350;
            color: white;
          }
          .btn-modal-logout:hover {
            background: #E53935;
          }
          @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
          }
          @keyframes slideUp {
            from { opacity: 0; transform: translateY(10px) scale(0.98); }
            to { opacity: 1; transform: translateY(0) scale(1); }
          }
        `}</style>
      </aside>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className="logout-modal-overlay" onClick={() => setShowLogoutModal(false)}>
          <div className="logout-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Sign Out</h3>
            <p>Are you sure you want to sign out of your account? You'll need to sign in again to access your data.</p>
            <div className="logout-modal-actions">
              <button className="btn-modal-cancel" onClick={() => setShowLogoutModal(false)}>Cancel</button>
              <button className="btn-modal-logout" onClick={handleLogout}>Sign Out</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
