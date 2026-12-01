import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Users, AlertTriangle, ClipboardCheck, IndianRupee, TrendingUp,
  UtensilsCrossed, Clock, ChevronRight, CalendarDays, Flame,
  Package, Warehouse, ArrowUpRight, ArrowDownRight, CheckCircle2,
  XCircle, ShoppingCart, AlertCircle
} from 'lucide-react'
import { format } from 'date-fns'
import { MEAL_TIMINGS, type MealType } from '@/types/database'
import { analyticsApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

function getCurrentMeal(): { meal: MealType; label: string; isActive: boolean } | null {
  const now = new Date()
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  for (const [key, timing] of Object.entries(MEAL_TIMINGS)) {
    if (currentTime >= timing.start && currentTime <= timing.end) {
      return { meal: key as MealType, label: timing.label, isActive: true }
    }
  }
  for (const [key, timing] of Object.entries(MEAL_TIMINGS)) {
    if (currentTime < timing.start) {
      return { meal: key as MealType, label: timing.label, isActive: false }
    }
  }
  return null
}

export default function DashboardPage() {
  const currentMeal = getCurrentMeal()
  const { activeMess } = useAuthStore()
  const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
  const messId = activeMess?.id || messes?.[0]?.id

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-analytics', messId],
    queryFn: () => analyticsApi.dashboard(messId),
    enabled: !!messId,
    refetchInterval: 30000, // Refresh every 30 seconds
  })

  const mealTimings = Object.entries(MEAL_TIMINGS).map(([key, val]) => ({
    key: key as MealType,
    ...val,
    isCurrent: currentMeal?.meal === key && currentMeal.isActive,
    isNext: currentMeal?.meal === key && !currentMeal.isActive,
  }))

  const stats = data ? [
    {
      label: 'Active Subscribers', value: data.subscribers.active.toString(),
      icon: Users, gradient: 'linear-gradient(135deg, #E65100, #FF6D00)', iconBg: '#FFF3E0',
      sub: `${data.subscribers.total} total enrolled`,
    },
    {
      label: 'Today\'s Attendance', value: `${data.attendance.present}/${data.attendance.present + data.attendance.absent}`,
      icon: ClipboardCheck, gradient: 'linear-gradient(135deg, #1565C0, #1E88E5)', iconBg: '#E3F2FD',
      sub: `${data.attendance.absent} absent`,
    },
    {
      label: 'Revenue (This Month)', value: `₹${data.revenue.thisMonth.toLocaleString('en-IN')}`,
      icon: IndianRupee, gradient: 'linear-gradient(135deg, #2E7D32, #43A047)', iconBg: '#E8F5E9',
      sub: `${data.revenue.paidInvoices} invoices paid`,
    },
    {
      label: 'Outstanding Dues', value: `₹${data.revenue.outstandingDues.toLocaleString('en-IN')}`,
      icon: TrendingUp, gradient: 'linear-gradient(135deg, #C62828, #E53935)', iconBg: '#FFEBEE',
      sub: `${data.revenue.unpaidInvoices} unpaid invoices`,
    },
  ] : []

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="dash-header">
        <div>
          <p className="dash-greeting">
            {new Date().getHours() < 12 ? '☀️ Good Morning' : new Date().getHours() < 17 ? '🌤️ Good Afternoon' : '🌙 Good Evening'}
          </p>
          <h1 className="dash-title">Command Center</h1>
          <p className="dash-date">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
      </header>

      {/* Meal Banner */}
      {currentMeal && (
        <div className={`meal-banner ${currentMeal.isActive ? 'live' : 'next'}`}>
          <div className="meal-banner-icon">
            {currentMeal.isActive ? <Flame size={22} /> : <Clock size={22} />}
          </div>
          <div className="meal-banner-info">
            <span className="meal-banner-tag">{currentMeal.isActive ? '🔴 LIVE NOW' : 'UP NEXT'}</span>
            <span className="meal-banner-name">{currentMeal.label}</span>
          </div>
          <span className="meal-banner-time">
            {MEAL_TIMINGS[currentMeal.meal].start} – {MEAL_TIMINGS[currentMeal.meal].end}
          </span>
        </div>
      )}

      {isLoading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
          <div className="spinner spinner-dark spinner-lg" />
        </div>
      ) : data ? (
        <>
          {/* Stats Row */}
          <div className="stats-row">
            {stats.map((s) => (
              <div className="stat-card" key={s.label}>
                <div className="stat-icon-wrap" style={{ background: s.iconBg }}>
                  <s.icon size={20} style={{ color: s.gradient.includes('#E65100') ? '#E65100' : s.gradient.includes('#1565C0') ? '#1565C0' : s.gradient.includes('#2E7D32') ? '#2E7D32' : '#C62828' }} />
                </div>
                <div className="stat-info">
                  <span className="stat-label">{s.label}</span>
                  <span className="stat-value">{s.value}</span>
                  <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>{s.sub}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Grid: Quick Insights */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 20, marginTop: 24 }}>

            {/* Today's Attendance By Meal */}
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ClipboardCheck size={16} style={{ color: 'var(--color-primary)' }} /> Today's Attendance
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {mealTimings.map(m => {
                  const mealData = data.attendance.byMeal.find((a: any) => a.meal_type === m.key)
                  const present = mealData ? parseInt(mealData.present) : 0
                  const absent = mealData ? parseInt(mealData.absent) : 0
                  const total = present + absent
                  const pct = total > 0 ? Math.round((present / total) * 100) : 0
                  return (
                    <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, width: 70, color: m.isCurrent ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}>
                        {m.label}
                      </span>
                      <div style={{ flex: 1, height: 8, background: 'var(--color-bg-secondary)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: pct > 70 ? '#4CAF50' : pct > 40 ? '#FF9800' : '#EF5350', borderRadius: 4, transition: 'width 0.5s' }} />
                      </div>
                      <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-text-secondary)', minWidth: 50, textAlign: 'right' }}>
                        {total > 0 ? `${present}/${total}` : '—'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Task Progress */}
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} style={{ color: 'var(--color-primary)' }} /> Today's Tasks
              </h3>
              {data.tasks.total === 0 ? (
                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: '20px 0' }}>No tasks scheduled for today</p>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                    <div style={{ position: 'relative', width: 100, height: 100 }}>
                      <svg viewBox="0 0 100 100" style={{ width: 100, height: 100, transform: 'rotate(-90deg)' }}>
                        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--color-bg-secondary)" strokeWidth="10" />
                        <circle cx="50" cy="50" r="40" fill="none" stroke="#4CAF50" strokeWidth="10"
                          strokeDasharray={`${(data.tasks.completed / data.tasks.total) * 251.3} 251.3`}
                          strokeLinecap="round" />
                      </svg>
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: '1.25rem', fontWeight: 900 }}>{data.tasks.completed}</span>
                        <span style={{ fontSize: '0.5625rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>of {data.tasks.total}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 20 }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '0.625rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>Done</div>
                      <div style={{ fontSize: '0.875rem', fontWeight: 800, color: '#2E7D32' }}>{data.tasks.completed}</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '0.625rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>In Progress</div>
                      <div style={{ fontSize: '0.875rem', fontWeight: 800, color: '#1565C0' }}>{data.tasks.inProgress}</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '0.625rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>Pending</div>
                      <div style={{ fontSize: '0.875rem', fontWeight: 800, color: '#E65100' }}>{data.tasks.total - data.tasks.completed - data.tasks.inProgress}</div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Inventory Alerts */}
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Package size={16} style={{ color: 'var(--color-primary)' }} /> Inventory Status
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: data.inventory.outOfStock > 0 ? '#FFEBEE' : '#E8F5E9', borderRadius: 'var(--radius-sm)' }}>
                  <XCircle size={20} style={{ color: data.inventory.outOfStock > 0 ? '#C62828' : '#2E7D32' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.8125rem' }}>Out of Stock</div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>Items needing immediate reorder</div>
                  </div>
                  <span style={{ fontSize: '1.25rem', fontWeight: 900, color: data.inventory.outOfStock > 0 ? '#C62828' : '#2E7D32' }}>{data.inventory.outOfStock}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: data.inventory.lowStock > 0 ? '#FFF3E0' : '#E8F5E9', borderRadius: 'var(--radius-sm)' }}>
                  <AlertTriangle size={20} style={{ color: data.inventory.lowStock > 0 ? '#E65100' : '#2E7D32' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.8125rem' }}>Low Stock</div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>Items below reorder threshold</div>
                  </div>
                  <span style={{ fontSize: '1.25rem', fontWeight: 900, color: data.inventory.lowStock > 0 ? '#E65100' : '#2E7D32' }}>{data.inventory.lowStock}</span>
                </div>
              </div>
            </div>

            {/* Quick Summary */}
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Warehouse size={16} style={{ color: 'var(--color-primary)' }} /> Quick Summary
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[
                  { label: 'Workers', value: data.workers, icon: Users, color: '#1565C0' },
                  { label: 'Dishes', value: data.dishes, icon: UtensilsCrossed, color: '#E65100' },
                  { label: 'Active Plans', value: data.subscribers.active, icon: CalendarDays, color: '#2E7D32' },
                  { label: 'Low/Out Stock', value: data.inventory.lowStock + data.inventory.outOfStock, icon: AlertCircle, color: data.inventory.lowStock + data.inventory.outOfStock > 0 ? '#C62828' : '#2E7D32' },
                ].map(item => (
                  <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)' }}>
                    <item.icon size={16} style={{ color: item.color }} />
                    <div>
                      <div style={{ fontSize: '0.625rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>{item.label}</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900 }}>{item.value}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 7-Day Attendance Trend */}
            <div className="card" style={{ padding: '20px', gridColumn: 'span 2' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <TrendingUp size={16} style={{ color: 'var(--color-primary)' }} /> 7-Day Attendance Trend
              </h3>
              {data.weekTrend.length === 0 ? (
                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: '20px 0' }}>No attendance data yet</p>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 120 }}>
                  {data.weekTrend.map((day: any) => {
                    const p = parseInt(day.present)
                    const a = parseInt(day.absent)
                    const total = p + a
                    const maxTotal = Math.max(...data.weekTrend.map((d: any) => parseInt(d.present) + parseInt(d.absent)), 1)
                    const barH = total > 0 ? Math.max((total / maxTotal) * 100, 10) : 10
                    const pct = total > 0 ? Math.round((p / total) * 100) : 0
                    const dateLabel = format(new Date(day.date), 'EEE')
                    const dateNum = format(new Date(day.date), 'd')
                    return (
                      <div key={day.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: '0.5625rem', fontWeight: 700, color: pct > 70 ? '#2E7D32' : '#E65100' }}>
                          {total > 0 ? `${pct}%` : ''}
                        </span>
                        <div style={{ width: '100%', maxWidth: 40, height: barH, borderRadius: 'var(--radius-sm)', background: `linear-gradient(to top, ${pct > 70 ? '#4CAF50' : pct > 40 ? '#FF9800' : '#EF5350'}, ${pct > 70 ? '#81C784' : pct > 40 ? '#FFB74D' : '#EF9A9A'})`, transition: 'height 0.5s' }} />
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '0.625rem', fontWeight: 800 }}>{dateNum}</div>
                          <div style={{ fontSize: '0.5rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>{dateLabel}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Recent Inventory Activity */}
            <div className="card" style={{ padding: '20px', gridColumn: 'span 2' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShoppingCart size={16} style={{ color: 'var(--color-primary)' }} /> Recent Inventory Activity
              </h3>
              {data.recentTransactions.length === 0 ? (
                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: '20px 0' }}>No recent transactions</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {data.recentTransactions.map((txn: any, i: number) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-sm)' }}>
                      {txn.type === 'in' ? (
                        <ArrowDownRight size={16} style={{ color: '#2E7D32' }} />
                      ) : (
                        <ArrowUpRight size={16} style={{ color: '#C62828' }} />
                      )}
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 700, fontSize: '0.8125rem' }}>{txn.ingredient_name}</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginLeft: 6 }}>
                          {txn.type === 'in' ? '+' : '-'}{txn.qty} {txn.unit}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.625rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                        {format(new Date(txn.created_at), 'dd MMM, HH:mm')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Meal Schedule */}
          <div style={{ marginTop: 24 }}>
            <h3 style={{ fontSize: '0.875rem', fontWeight: 800, marginBottom: 12 }}>📅 Today's Meal Schedule</h3>
            <div className="meal-grid">
              {mealTimings.map(m => (
                <div key={m.key} className={`meal-card ${m.isCurrent ? 'current' : m.isNext ? 'next' : ''}`}>
                  <div className="meal-card-emoji">{{ breakfast: '🌅', lunch: '☀️', snacks: '🍪', dinner: '🌙' }[m.key] || '🍽️'}</div>
                  <div className="meal-card-details">
                    <span className="meal-card-name">{m.label}</span>
                    <span className="meal-card-time">{m.start} – {m.end}</span>
                  </div>
                  {m.isCurrent && <span className="meal-live-dot" />}
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="card" style={{ textAlign: 'center', padding: '60px 32px' }}>
          <AlertCircle size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No mess selected</h3>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Select a mess to view analytics</p>
        </div>
      )}
    </div>
  )
}
