import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import {
    ShoppingBag,
    Users,
    IndianRupee,
    TrendingUp,
    Flame,
    ArrowUpRight,
    ArrowDownRight,
    Star,
    Zap,
} from 'lucide-react'

interface DashboardStats {
    totalOrders: number
    todayRevenue: number
    activeOrders: number
    avgOrderValue: number
    tablesOccupied: number
    totalTables: number
    staffOnDuty: number
    tipsCollected: number
    totalExpenses: number
    netProfit: number
    breakdown: { dineIn: number; takeaway: number; delivery: number }
    recentFeedbacks: { rating: number, comments: string, createdAt: string, orderNumber: string }[]
}

interface LiveOrder {
    id: string
    order_number: string
    order_type: string
    status: string
    total_amount: number
    restaurant_tables?: { table_number?: string } | null
}

const LIVE_ORDER_STATUSES = ['active', 'confirmed', 'preparing', 'ready', 'bill_requested', 'billed']

export default function RestaurantDashboardPage() {
    const { activeMess } = useAuthStore()
    const [currentTime, setCurrentTime] = useState(new Date())

    // Live clock
    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 1000)
        return () => clearInterval(timer)
    }, [])

    // Fetch dashboard data with polling every 10 seconds
    const { data: dashboardData, isLoading, isError, refetch } = useQuery({
        queryKey: ['restaurant-dashboard', activeMess?.id],
        queryFn: async () => {
            const statsRes = await restaurantApi.dashboard(activeMess?.id)
            const ordersRes = await restaurantApi.getOrders({ messId: activeMess?.id })
            if (!Array.isArray(ordersRes)) throw new Error('Invalid restaurant order response')
            
            const activeOrders = (ordersRes || []).filter((order: LiveOrder) => LIVE_ORDER_STATUSES.includes(order.status))
            
            return {
                stats: {
                    totalOrders: statsRes.totalOrders || 0,
                    todayRevenue: statsRes.todayRevenue || 0,
                    activeOrders: statsRes.activeOrders || 0,
                    avgOrderValue: statsRes.avgOrderValue || 0,
                    tablesOccupied: statsRes.occupiedTables || 0,
                    totalTables: statsRes.totalTables || 0,
                    staffOnDuty: statsRes.staffOnDuty || 0,
                    tipsCollected: statsRes.tipsCollected || 0,
                    totalExpenses: statsRes.totalExpenses || 0,
                    netProfit: statsRes.netProfit || 0,
                    breakdown: statsRes.breakdown || { dineIn: 0, takeaway: 0, delivery: 0 },
                    recentFeedbacks: statsRes.recentFeedbacks || [],
                },
                liveOrders: activeOrders.slice(0, 5)
            }
        },
        enabled: !!activeMess,
        refetchInterval: 10000, // Poll every 10 seconds
    })

    const stats: DashboardStats = dashboardData?.stats || {
        totalOrders: 0, todayRevenue: 0, activeOrders: 0, avgOrderValue: 0,
        tablesOccupied: 0, totalTables: 0, staffOnDuty: 0, tipsCollected: 0,
        totalExpenses: 0, netProfit: 0, breakdown: { dineIn: 0, takeaway: 0, delivery: 0 },
        recentFeedbacks: []
    }
    const liveOrders = dashboardData?.liveOrders || []
    const loading = isLoading

    const outletName = activeMess?.name || 'All Outlets'


    const quickStats = [
        {
            label: "Today's Orders",
            value: stats.totalOrders.toString(),
            icon: ShoppingBag,
            color: '#D32F2F',
            bg: 'rgba(211, 47, 47, 0.08)',
            trend: '',
            trendUp: true,
        },
        {
            label: "Today's Revenue",
            value: `₹${stats.todayRevenue.toLocaleString()}`,
            icon: IndianRupee,
            color: '#2E7D32',
            bg: 'rgba(46, 125, 50, 0.08)',
            trend: '',
            trendUp: true,
        },
        {
            label: 'Active Orders',
            value: stats.activeOrders.toString(),
            icon: Flame,
            color: '#E65100',
            bg: 'rgba(230, 81, 0, 0.08)',
            trend: '',
            trendUp: true,
        },
        {
            label: 'Staff On Duty',
            value: stats.staffOnDuty.toString(),
            icon: Users,
            color: '#1565C0',
            bg: 'rgba(21, 101, 192, 0.08)',
            trend: '',
            trendUp: true,
        },
    ]

    const serviceStatus = (() => {
        const hour = currentTime.getHours()
        if (hour >= 7 && hour < 11) return { label: 'Breakfast', color: '#FF9800', icon: '☀️' }
        if (hour >= 11 && hour < 15) return { label: 'Lunch Rush', color: '#D32F2F', icon: '🔥' }
        if (hour >= 15 && hour < 18) return { label: 'Afternoon', color: '#2196F3', icon: '☕' }
        if (hour >= 18 && hour < 23) return { label: 'Dinner Service', color: '#7B1FA2', icon: '🌙' }
        return { label: 'Closed', color: '#757575', icon: '🔒' }
    })()

    if (isError) return <section className="page-container" role="alert"><h1>DineMaster could not be loaded</h1><p>Dashboard data is unavailable, not zero sales.</p><button className="btn-primary" onClick={() => void refetch()}>Retry</button></section>
    return (
        <div className="rd-page">
            {/* Header */}
            <div className="rd-header">
                <div>
                    <h1 className="rd-title">DineMaster · Today</h1>
                    <p className="rd-subtitle">
                        <span className="rd-outlet-badge">
                            <span className="rd-outlet-dot" />
                            {outletName}
                        </span>
                        <span className="rd-time">{currentTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="rd-service-badge" style={{ color: serviceStatus.color, background: `${serviceStatus.color}15` }}>
                            {serviceStatus.icon} {serviceStatus.label}
                        </span>
                    </p>
                </div>
            </div>

            {/* Quick Stats */}
            <div className="rd-stats-grid">
                {quickStats.map((stat) => (
                    <div key={stat.label} className="rd-stat-card">
                        <div className="rd-stat-icon" style={{ background: stat.bg, color: stat.color }}>
                            <stat.icon size={20} />
                        </div>
                        <div className="rd-stat-content">
                            <span className="rd-stat-label">{stat.label}</span>
                            <span className="rd-stat-value">{loading ? '—' : stat.value}</span>
                            {stat.trend && (
                                <span className={`rd-stat-trend ${stat.trendUp ? 'up' : 'down'}`}>
                                    {stat.trendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                    {stat.trend}
                                </span>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            {/* Main Grid */}
            <div className="rd-main-grid">
                {/* Live Orders Panel */}
                <div className="rd-card rd-live-orders" style={{ gridColumn: 'span 2' }}>
                    <div className="rd-card-header">
                        <h3><Flame size={18} /> Live Orders</h3>
                        <div className="rd-card-actions">
                            <span className="rd-badge-pulse">● LIVE</span>
                            <Link to="/restaurant/orders" className="rd-link-btn">View All</Link>
                        </div>
                    </div>
                    {liveOrders.length === 0 ? (
                        <div className="rd-empty-state">
                            <Zap size={40} style={{ color: '#E0E0E0' }} />
                            <p>No active orders right now</p>
                            <span>Orders will appear here in real-time</span>
                        </div>
                    ) : (
                        <div className="rd-live-list">
                            {liveOrders.map((order) => (
                                <div key={order.id} className="rd-live-order">
                                    <div className="rd-live-order-main">
                                        <span className="rd-live-order-number">{order.order_number}</span>
                                        <span className="rd-live-order-meta">
                                            {order.order_type === 'dine_in' ? 'Dine-in' : order.order_type === 'takeaway' ? 'Takeaway' : 'Delivery'}
                                            {order.restaurant_tables?.table_number ? ` • Table ${order.restaurant_tables.table_number}` : ''}
                                        </span>
                                    </div>
                                    <div className="rd-live-order-side">
                                        <span className="rd-status-badge">
                                            {order.status.replace('_', ' ')}
                                        </span>
                                        <span className="rd-live-order-total">
                                            ₹{(order.total_amount || 0).toLocaleString()}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Today's Summary */}
                <div className="rd-card">
                    <div className="rd-card-header">
                        <h3><TrendingUp size={18} /> Today's Summary</h3>
                        <span className="rd-card-tag">{currentTime.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    </div>
                    <div className="rd-summary-rows">
                        <div className="rd-summary-row">
                            <span>Dine-in Orders</span>
                            <strong>{stats.breakdown.dineIn}</strong>
                        </div>
                        <div className="rd-summary-row">
                            <span>Takeaway Orders</span>
                            <strong>{stats.breakdown.takeaway}</strong>
                        </div>
                        <div className="rd-summary-row">
                            <span>Delivery Orders</span>
                            <strong>{stats.breakdown.delivery}</strong>
                        </div>
                        <div className="rd-summary-row divider">
                            <span>Total Revenue</span>
                            <strong style={{ color: '#2E7D32' }}>₹{stats.todayRevenue.toLocaleString()}</strong>
                        </div>
                        <div className="rd-summary-row">
                            <span>Total Expenses</span>
                            <strong style={{ color: '#D32F2F' }}>₹{stats.totalExpenses.toLocaleString()}</strong>
                        </div>
                        <div className="rd-summary-row highlight">
                            <span>Sales less recorded expenses (not net profit)</span>
                            <strong style={{ color: stats.netProfit >= 0 ? '#1565C0' : '#D32F2F', fontSize: '1.125rem' }}>₹{stats.netProfit.toLocaleString()}</strong>
                        </div>
                    </div>
                </div>

                {/* Recent Feedbacks */}
                <div className="rd-card" style={{ gridColumn: '1 / -1' }}>
                    <div className="rd-card-header">
                        <h3><Star size={18} style={{ color: '#F59E0B' }}/> Recent Feedback</h3>
                    </div>
                    {stats.recentFeedbacks.length === 0 ? (
                        <div className="rd-empty-state" style={{ padding: '20px' }}>
                            <Star size={30} style={{ color: '#E0E0E0' }} />
                            <p>No feedback received today</p>
                        </div>
                    ) : (
                        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                            {stats.recentFeedbacks.map((fb, idx: number) => (
                                <div key={idx} style={{ background: '#f9f9f9', padding: 16, borderRadius: 12, border: '1px solid #eee' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                        <span style={{ fontWeight: 700 }}>Order #{fb.orderNumber}</span>
                                        <div style={{ display: 'flex', gap: 2, color: '#F59E0B' }}>
                                            {Array.from({ length: 5 }).map((_, i) => (
                                                <Star key={i} size={14} fill={i < fb.rating ? '#F59E0B' : 'transparent'} />
                                            ))}
                                        </div>
                                    </div>
                                    {fb.comments && <div style={{ fontSize: '0.875rem', color: '#555', fontStyle: 'italic' }}>"{fb.comments}"</div>}
                                    <div style={{ fontSize: '0.75rem', color: '#999', marginTop: 8 }}>
                                        {new Date(fb.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            <style>{`
                .rd-page {
                    padding: 28px 32px;
                    max-width: 1440px;
                    margin: 0 auto;
                }

                .rd-header { margin-bottom: 28px; }
                .rd-title {
                    font-size: 1.75rem;
                    font-weight: 800;
                    letter-spacing: -0.3px;
                    margin-bottom: 8px;
                }
                .rd-subtitle {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                    flex-wrap: wrap;
                }
                .rd-outlet-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.875rem;
                    font-weight: 600;
                    color: var(--color-text-secondary);
                    background: var(--color-bg-elevated);
                    padding: 4px 12px;
                    border-radius: 20px;
                }
                .rd-outlet-dot {
                    width: 7px; height: 7px; border-radius: 50%;
                    background: #4CAF50;
                    box-shadow: 0 0 6px rgba(76, 175, 80, 0.5);
                }
                .rd-time {
                    font-size: 0.875rem;
                    color: var(--color-text-muted);
                    font-weight: 500;
                    font-variant-numeric: tabular-nums;
                }
                .rd-service-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    font-size: 0.8125rem;
                    font-weight: 600;
                    padding: 4px 12px;
                    border-radius: 20px;
                }

                /* Stats Grid */
                .rd-stats-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
                    gap: 16px;
                    margin-bottom: 24px;
                }
                .rd-stat-card {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                    padding: 20px;
                    background: var(--color-bg-card);
                    border-radius: var(--radius-lg);
                    border: 1px solid var(--color-border-light);
                    transition: all 0.2s;
                }
                .rd-stat-card:hover {
                    transform: translateY(-2px);
                    box-shadow: var(--shadow-card);
                }
                .rd-stat-icon {
                    width: 48px; height: 48px; min-width: 48px;
                    border-radius: 14px;
                    display: flex; align-items: center; justify-content: center;
                }
                .rd-stat-content {
                    display: flex; flex-direction: column; gap: 2px;
                }
                .rd-stat-label {
                    font-size: 0.75rem; font-weight: 600;
                    color: var(--color-text-muted); text-transform: uppercase;
                    letter-spacing: 0.5px;
                }
                .rd-stat-value {
                    font-size: 1.5rem; font-weight: 800;
                    letter-spacing: -0.5px; line-height: 1.2;
                }
                .rd-stat-trend {
                    display: inline-flex; align-items: center; gap: 2px;
                    font-size: 0.75rem; font-weight: 700;
                }
                .rd-stat-trend.up { color: #2E7D32; }
                .rd-stat-trend.down { color: #D32F2F; }

                /* Main Grid */
                .rd-main-grid {
                    display: grid;
                    grid-template-columns: repeat(2, 1fr);
                    gap: 20px;
                }

                /* Cards */
                .rd-card {
                    background: var(--color-bg-card);
                    border-radius: var(--radius-lg);
                    border: 1px solid var(--color-border-light);
                    padding: 24px;
                }
                .rd-card-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 20px;
                }
                .rd-card-header h3 {
                    font-size: 1rem;
                    font-weight: 700;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                .rd-card-tag {
                    font-size: 0.75rem;
                    font-weight: 600;
                    color: var(--color-text-muted);
                    background: var(--color-bg-elevated);
                    padding: 4px 10px;
                    border-radius: 6px;
                }
                .rd-badge-pulse {
                    font-size: 0.6875rem;
                    font-weight: 700;
                    color: #D32F2F;
                    animation: pulse-text 2s ease-in-out infinite;
                }
                @keyframes pulse-text {
                    0%, 100% { opacity: 1; }
                    50% { opacity: 0.4; }
                }

                /* Empty state */
                .rd-empty-state {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 40px 20px;
                    text-align: center;
                }
                .rd-empty-state p {
                    font-weight: 600;
                    color: var(--color-text-secondary);
                    margin-top: 12px;
                    margin-bottom: 4px;
                }
                .rd-empty-state span {
                    font-size: 0.8125rem;
                    color: var(--color-text-muted);
                }

                .rd-card-actions {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                }
                .rd-link-btn {
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: #1565C0;
                    text-decoration: none;
                    background: rgba(21, 101, 192, 0.08);
                    border-radius: 6px;
                    padding: 5px 10px;
                }
                .rd-link-btn:hover {
                    background: rgba(21, 101, 192, 0.14);
                }
                .rd-live-list {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                    margin-top: 16px;
                }
                .rd-live-order {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 16px;
                    padding: 12px 16px;
                    background: var(--color-bg-elevated);
                    border-radius: var(--radius-sm);
                    border: 1px solid var(--color-border-light);
                }
                .rd-live-order-main {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    min-width: 0;
                }
                .rd-live-order-number {
                    font-weight: 800;
                    font-size: 0.875rem;
                }
                .rd-live-order-meta {
                    font-size: 0.75rem;
                    color: var(--color-text-muted);
                }
                .rd-live-order-side {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    flex-shrink: 0;
                }
                .rd-status-badge {
                    font-size: 0.6875rem;
                    font-weight: 700;
                    padding: 4px 8px;
                    border-radius: 6px;
                    background: rgba(211, 47, 47, 0.1);
                    color: #D32F2F;
                    text-transform: uppercase;
                }
                .rd-live-order-total {
                    font-weight: 800;
                    font-size: 0.9375rem;
                    color: #2E7D32;
                    min-width: 60px;
                    text-align: right;
                }

                /* Summary rows */
                .rd-summary-rows {
                    display: flex;
                    flex-direction: column;
                    gap: 0;
                }
                .rd-summary-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 10px 0;
                    border-bottom: 1px solid var(--color-border-light);
                    font-size: 0.875rem;
                }
                .rd-summary-row span {
                    color: var(--color-text-secondary);
                }
                .rd-summary-row strong {
                    font-weight: 700;
                }
                .rd-summary-row.divider {
                    border-top: 2px solid var(--color-border);
                    margin-top: 4px;
                    padding-top: 12px;
                }
                .rd-summary-row.highlight {
                    border-bottom: none;
                    padding: 12px;
                    background: var(--color-bg-elevated);
                    border-radius: var(--radius-md);
                    margin-top: 8px;
                }

                @media (max-width: 1024px) {
                    .rd-main-grid { grid-template-columns: 1fr; }
                    .rd-live-orders { grid-column: 1 / -1 !important; }
                }
                @media (max-width: 768px) {
                    .rd-page { padding: 16px; }
                    .rd-stats-grid { grid-template-columns: repeat(2, 1fr); }
                    .rd-live-order {
                        align-items: flex-start;
                        flex-direction: column;
                    }
                    .rd-live-order-side {
                        justify-content: space-between;
                        width: 100%;
                    }
                }
            `}</style>
        </div>
    )
}
