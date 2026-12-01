import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { businessDate } from '@hospitalityos/contracts/business-date'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import {
    IndianRupee, TrendingUp, TrendingDown,
    ChevronLeft, ChevronRight, Receipt, CreditCard,
    ShoppingBag, Banknote, ArrowRight,
} from 'lucide-react'

export default function RestaurantFinancePage() {
    const { activeMess, user, organization } = useAuthStore()
    const messId = activeMess?.id

    const [selectedDate, setSelectedDate] = useState(() => businessDate(activeMess?.timezone || 'Asia/Kolkata'))
    const { data, isPending: loading, isError, refetch } = useQuery({
        queryKey: ['restaurant-finance', user?.id, organization?.id, messId, selectedDate],
        enabled: !!messId && !!user && !!organization,
        queryFn: async () => {
            const [dashboard, expenses] = await Promise.all([
                restaurantApi.dashboard(messId, selectedDate),
                restaurantApi.getExpenses({ messId, date: selectedDate }),
            ])
            return { dashboard, expenses }
        },
    })
    const dashboard = data?.dashboard
    const expenses = data?.expenses ?? []

    const changeDate = (offset: number) => {
        const d = new Date(selectedDate)
        d.setDate(d.getDate() + offset)
        setSelectedDate(d.toISOString().split('T')[0])
    }

    const isToday = selectedDate === businessDate(activeMess?.timezone || 'Asia/Kolkata')
    const totalExpenses = expenses.reduce((s: number, e) => s + (e.amount || 0), 0)
    const revenue = dashboard?.todayRevenue || 0
    const netProfit = revenue - totalExpenses
    const profitMargin = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0

    // Category expense breakdown
    const catMap: Record<string, number> = {}
    expenses.forEach((e) => { catMap[e.category] = (catMap[e.category] || 0) + (e.amount || 0) })
    const catBreakdown = Object.entries(catMap).sort((a, b) => b[1] - a[1])

    return (
        <div className="rf-page">
            <div className="rf-header">
                <div>
                    <h1><IndianRupee size={24} /> Finance & P&L</h1>
                    <p className="rf-sub">{activeMess?.name || 'All Outlets'}</p>
                </div>
            </div>

            {/* Date Nav */}
            <div className="rf-date-nav">
                <button onClick={() => changeDate(-1)}><ChevronLeft size={18} /></button>
                <span className="rf-date-text">
                    {isToday ? "Today's P&L" : new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </span>
                <button onClick={() => changeDate(1)}><ChevronRight size={18} /></button>
                <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                    className="rf-date-pick" />
            </div>

            {isError ? <p role="alert">Financial totals could not be verified. <button onClick={() => void refetch()}>Retry financial totals</button></p> : loading ? (
                <div style={{ textAlign: 'center', padding: 60, color: 'var(--color-text-muted)' }}>Loading...</div>
            ) : (
                <>
                    {/* P&L Summary */}
                    <div className="rf-pl-row">
                        <div className="rf-pl-card revenue">
                            <div className="rf-pl-icon"><TrendingUp size={20} /></div>
                            <div>
                                <span className="rf-pl-label">Revenue</span>
                                <span className="rf-pl-val">₹{revenue.toLocaleString()}</span>
                                <span className="rf-pl-detail">{dashboard?.totalOrders || 0} orders</span>
                            </div>
                        </div>
                        <div className="rf-pl-arrow"><ArrowRight size={20} /></div>
                        <div className="rf-pl-card expense">
                            <div className="rf-pl-icon"><TrendingDown size={20} /></div>
                            <div>
                                <span className="rf-pl-label">Expenses</span>
                                <span className="rf-pl-val">₹{totalExpenses.toLocaleString()}</span>
                                <span className="rf-pl-detail">{expenses.length} entries</span>
                            </div>
                        </div>
                        <div className="rf-pl-arrow"><ArrowRight size={20} /></div>
                        <div className={`rf-pl-card ${netProfit >= 0 ? 'profit' : 'loss'}`}>
                            <div className="rf-pl-icon">{netProfit >= 0 ? <TrendingUp size={20} /> : <TrendingDown size={20} />}</div>
                            <div>
                                <span className="rf-pl-label">Net {netProfit >= 0 ? 'Profit' : 'Loss'}</span>
                                <span className="rf-pl-val">₹{Math.abs(netProfit).toLocaleString()}</span>
                                <span className="rf-pl-detail">{profitMargin}% margin</span>
                            </div>
                        </div>
                    </div>

                    {/* Stats grid */}
                    <div className="rf-stats">
                        <div className="rf-stat">
                            <ShoppingBag size={16} />
                            <div><strong>{dashboard?.totalOrders || 0}</strong><span>Orders</span></div>
                        </div>
                        <div className="rf-stat">
                            <Receipt size={16} />
                            <div><strong>₹{(dashboard?.avgOrderValue || 0).toLocaleString()}</strong><span>Avg Order</span></div>
                        </div>
                        <div className="rf-stat">
                            <Banknote size={16} />
                            <div><strong>₹{(dashboard?.tipsCollected || 0).toLocaleString()}</strong><span>Tips</span></div>
                        </div>
                        <div className="rf-stat">
                            <CreditCard size={16} />
                            <div><strong>{dashboard?.activeOrders || 0}</strong><span>Active</span></div>
                        </div>
                    </div>

                    {/* Two-column: Order Type + Expense breakdown */}
                    <div className="rf-details">
                        {/* Order type breakdown */}
                        <div className="rf-detail-card">
                            <h3>Revenue by Order Type</h3>
                            <div className="rf-breakdown">
                                {[
                                    { label: 'Dine-in', count: dashboard?.breakdown?.dineIn || 0, color: '#D32F2F' },
                                    { label: 'Takeaway', count: dashboard?.breakdown?.takeaway || 0, color: '#E65100' },
                                    { label: 'Delivery', count: dashboard?.breakdown?.delivery || 0, color: '#1565C0' },
                                ].map(item => {
                                    const total = (dashboard?.totalOrders || 1)
                                    const pct = Math.round((item.count / total) * 100) || 0
                                    return (
                                        <div key={item.label} className="rf-bd-row">
                                            <div className="rf-bd-label">
                                                <span className="rf-bd-dot" style={{ background: item.color }} />
                                                <span>{item.label}</span>
                                            </div>
                                            <div className="rf-bd-bar-wrap">
                                                <div className="rf-bd-bar" style={{ width: `${pct}%`, background: item.color }} />
                                            </div>
                                            <span className="rf-bd-count">{item.count} ({pct}%)</span>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Expense breakdown */}
                        <div className="rf-detail-card">
                            <h3>Expense Breakdown</h3>
                            {catBreakdown.length === 0 ? (
                                <p className="rf-empty-text">No expenses recorded today</p>
                            ) : (
                                <div className="rf-breakdown">
                                    {catBreakdown.map(([cat, amt]) => {
                                        const pct = totalExpenses > 0 ? Math.round((amt / totalExpenses) * 100) : 0
                                        return (
                                            <div key={cat} className="rf-bd-row">
                                                <div className="rf-bd-label">
                                                    <span>{cat}</span>
                                                </div>
                                                <div className="rf-bd-bar-wrap">
                                                    <div className="rf-bd-bar" style={{ width: `${pct}%`, background: '#E65100' }} />
                                                </div>
                                                <span className="rf-bd-count">₹{amt.toLocaleString()}</span>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
