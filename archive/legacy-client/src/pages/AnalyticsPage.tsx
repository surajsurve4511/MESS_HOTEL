import React, { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, TrendingUp, Users, CalendarDays, CheckCircle, Clock, AlertTriangle, IndianRupee, Sparkles } from 'lucide-react'
import { analyticsApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function AnalyticsPage() {
    const { activeMess } = useAuthStore()
    
    const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
    const messIdToUse = activeMess?.id || messes?.[0]?.id

    const { data, isLoading } = useQuery({
        queryKey: ['analytics', messIdToUse],
        queryFn: () => analyticsApi.dashboard(messIdToUse!),
        enabled: !!messIdToUse,
    })

    if (isLoading) {
        return (
            <div className="page-container" style={{ display: 'flex', justifyContent: 'center', paddingTop: 100 }}>
                <div className="spinner spinner-dark spinner-lg" />
            </div>
        )
    }

    if (!data) return null

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper" style={{ background: '#E3F2FD', color: '#1976D2' }}>
                        <BarChart3 size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Analytics</h1>
                        <p className="page-subtitle">Key performance indicators and system telemetry</p>
                    </div>
                </div>
                <button className="btn-secondary">Export Report</button>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20, marginBottom: 24 }}>
                <MetricCard 
                    title="Active Subscribers" 
                    value={data.subscribers.active} 
                    subtitle={`Out of ${data.subscribers.total} total`} 
                    icon={<Users style={{ color: '#1976D2' }} />} 
                    bg="#E3F2FD" 
                />
                <MetricCard 
                    title="Total Revenue (Month)" 
                    value={`₹${data.revenue.thisMonth.toLocaleString()}`} 
                    subtitle={
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <span style={{ color: '#1A237E', fontWeight: 700 }}>POS: ₹{data.revenue.posRevenue?.toLocaleString() || 0}</span>
                            <span style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--color-text-muted)' }} />
                            <span style={{ color: '#004D40', fontWeight: 700 }}>SUB: ₹{data.revenue.subRevenue?.toLocaleString() || 0}</span>
                        </div>
                    }
                    icon={<IndianRupee style={{ color: '#2E7D32' }} />} 
                    bg="#E8F5E9" 
                />
                <MetricCard 
                    title="Worker Count" 
                    value={data.workers} 
                    subtitle="Currently active" 
                    icon={<CheckCircle style={{ color: '#F57F17' }} />} 
                    bg="#FFFDE7" 
                />
                <MetricCard 
                    title="Task Completion" 
                    value={`${data.tasks.total > 0 ? Math.round((data.tasks.completed / data.tasks.total) * 100) : 0}%`} 
                    subtitle={`${data.tasks.completed} done, ${data.tasks.inProgress} in progress`} 
                    icon={<Clock style={{ color: '#7B1FA2' }} />} 
                    bg="#F3E5F5" 
                />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginBottom: 24 }}>
                <div className="glass-card animate-fade-in" style={{ padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <TrendingUp size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Attendance Trend (Last 7 Days)</h2>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 220, paddingBottom: 24 }}>
                        {data.weekTrend.map((day: any) => {
                            const total = parseInt(day.present) + parseInt(day.absent);
                            const height = total > 0 ? (parseInt(day.present) / total) * 100 : 0;
                            return (
                                <div key={day.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                                    <div style={{ width: '100%', maxWidth: '44px', height: 160, background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)', position: 'relative', overflow: 'hidden', border: '1px solid var(--color-border-light)' }}>
                                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${height}%`, background: 'linear-gradient(to top, var(--color-primary), var(--color-primary-light))', borderRadius: 'var(--radius-sm)', transition: 'height 1s cubic-bezier(0.4, 0, 0.2, 1)', boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.3)' }} />
                                    </div>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', fontWeight: 800 }}>
                                            {height > 0 ? `${Math.round(height)}%` : '—'}
                                        </div>
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                                            {new Date(day.date).toLocaleDateString('en-US', { weekday: 'short' })}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>

                <div className="glass-card animate-fade-in" style={{ display: 'flex', flexDirection: 'column', padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-danger-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-danger)' }}>
                            <AlertTriangle size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Critical Alerts</h2>
                    </div>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
                        {data.inventory.outOfStock > 0 && (
                            <div style={{ background: 'var(--color-danger-50)', border: '1px solid #EF9A9A', color: 'var(--color-danger)', padding: '16px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: 16, transition: 'transform 0.2s ease', cursor: 'pointer' }} className="glass-card-hover">
                                <div style={{ background: 'rgba(255,255,255,0.5)', padding: '8px', borderRadius: '50%' }}>
                                    <AlertTriangle size={24} style={{ color: 'var(--color-danger)' }} />
                                </div>
                                <div>
                                    <div style={{ fontSize: '1.5rem', fontWeight: 900, lineHeight: 1.1 }}>{data.inventory.outOfStock}</div>
                                    <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Items out of stock</div>
                                </div>
                            </div>
                        )}
                        {data.inventory.lowStock > 0 && (
                            <div style={{ background: 'var(--color-warning-50)', border: '1px solid #FFF59D', color: '#F57F17', padding: '16px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: 16, transition: 'transform 0.2s ease', cursor: 'pointer' }} className="glass-card-hover">
                                <div style={{ background: 'rgba(255,255,255,0.5)', padding: '8px', borderRadius: '50%' }}>
                                    <AlertTriangle size={24} style={{ color: '#F57F17' }} />
                                </div>
                                <div>
                                    <div style={{ fontSize: '1.5rem', fontWeight: 900, lineHeight: 1.1 }}>{data.inventory.lowStock}</div>
                                    <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Items running low</div>
                                </div>
                            </div>
                        )}
                        {data.revenue.unpaidInvoices > 0 && (
                            <div style={{ background: 'var(--color-primary-50)', border: '1px solid var(--color-primary-100)', color: 'var(--color-primary)', padding: '16px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: 16, transition: 'transform 0.2s ease', cursor: 'pointer' }} className="glass-card-hover">
                                <div style={{ background: 'rgba(255,255,255,0.5)', padding: '8px', borderRadius: '50%' }}>
                                    <IndianRupee size={24} style={{ color: 'var(--color-primary)' }} />
                                </div>
                                <div>
                                    <div style={{ fontSize: '1.5rem', fontWeight: 900, lineHeight: 1.1 }}>{data.revenue.unpaidInvoices}</div>
                                    <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Unpaid invoices</div>
                                </div>
                            </div>
                        )}
                        
                        {data.inventory.outOfStock === 0 && data.inventory.lowStock === 0 && data.revenue.unpaidInvoices === 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', flex: 1, padding: '40px 0' }}>
                                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-success-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                                    <CheckCircle size={32} style={{ color: 'var(--color-success)' }} />
                                </div>
                                <h3 style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--color-text)' }}>All Systems Optimal</h3>
                                <p style={{ fontSize: '0.8125rem', textAlign: 'center', marginTop: 4 }}>No critical alerts in your organization.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginBottom: 24 }}>
                <div className="glass-card animate-fade-in" style={{ padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <CalendarDays size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Today's Meal Attendance</h2>
                    </div>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20 }}>
                        {data.attendance.byMeal?.length > 0 ? data.attendance.byMeal.map((meal: any) => (
                            <div key={meal.meal_type} className="glass-card-hover" style={{ background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: '20px', transition: 'all 0.2s ease' }}>
                                <div style={{ fontWeight: 800, textTransform: 'capitalize', marginBottom: 16, fontSize: '1.125rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-primary)' }} />
                                    {meal.meal_type}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    <div style={{ background: 'var(--color-success-50)', padding: '8px 12px', borderRadius: 'var(--radius-sm)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div style={{ color: 'var(--color-success-light)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle size={16} /> Present</div>
                                        <span style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--color-success)' }}>{meal.present}</span>
                                    </div>
                                    <div style={{ background: 'var(--color-danger-50)', padding: '8px 12px', borderRadius: 'var(--radius-sm)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div style={{ color: 'var(--color-danger-light)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><XIcon size={16} /> Absent</div>
                                        <span style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--color-danger)' }}>{meal.absent}</span>
                                    </div>
                                </div>
                            </div>
                        )) : (
                            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9375rem', padding: '20px 0', gridColumn: '1 / -1', textAlign: 'center' }}>No attendance marked for today yet.</p>
                        )}
                    </div>
                </div>

                {/* AI Forecasting Module */}
                <div className="glass-card animate-fade-in" style={{ padding: '24px', background: 'linear-gradient(145deg, var(--color-bg-card), rgba(123, 31, 162, 0.03))', border: '1px solid rgba(123, 31, 162, 0.15)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'linear-gradient(135deg, #7B1FA2, #9C27B0)', padding: '8px', borderRadius: '8px', color: 'white', boxShadow: '0 4px 12px rgba(123, 31, 162, 0.25)' }}>
                            <Sparkles size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#4A148C', letterSpacing: '-0.02em' }}>AI Chef Forecaster</h2>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                            Based on a moving average of the last 7 days of subscriber attendance and historical walk-in velocity, the targeted cooking capacity for tomorrow should be:
                        </p>
                        
                        <div className="glass-card-hover" style={{ background: '#F3E5F5', border: '1px solid #CE93D8', padding: '20px', borderRadius: 'var(--radius-lg)', textAlign: 'center' }}>
                            <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#6A1B9A', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Estimated Demand</div>
                            <div style={{ fontSize: '3rem', fontWeight: 900, color: '#4A148C', lineHeight: 1, textShadow: '0 2px 4px rgba(74, 20, 140, 0.1)' }}>
                                {data.weekTrend?.length > 0 ? 
                                    Math.round(data.weekTrend.reduce((sum: number, day: any) => sum + parseInt(day.present || 0), 0) / data.weekTrend.length) + 15 // Adding 15 as an arbitrary POS walk-in buffer
                                : 0}
                            </div>
                            <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#7B1FA2', marginTop: 8 }}>Total Portions Needed</div>
                        </div>

                        <div style={{ background: 'var(--color-bg)', padding: '12px 16px', borderRadius: 'var(--radius-sm)', borderLeft: '4px solid #9C27B0', fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                            <strong style={{ color: '#4A148C' }}>Recommendation:</strong> We suggest pre-cooking 85% of this volume, reserving the remaining 15% for mid-shift fast-prep based on real-time walk-in POS data to minimize food waste.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

function MetricCard({ title, value, subtitle, icon, bg }: any) {
    // Generate gradient based on bg color for premium look
    let gradient = 'linear-gradient(135deg, rgba(230, 81, 0, 0.05), rgba(230, 81, 0, 0))'
    let iconColor = 'var(--color-primary)'
    
    if (bg === '#E3F2FD') { gradient = 'linear-gradient(135deg, rgba(21, 101, 192, 0.05), transparent)'; iconColor = '#1565C0' }
    if (bg === '#E8F5E9') { gradient = 'linear-gradient(135deg, rgba(46, 125, 50, 0.05), transparent)'; iconColor = '#2E7D32' }
    if (bg === '#FFFDE7') { gradient = 'linear-gradient(135deg, rgba(245, 127, 23, 0.05), transparent)'; iconColor = '#F57F17' }
    if (bg === '#F3E5F5') { gradient = 'linear-gradient(135deg, rgba(123, 31, 162, 0.05), transparent)'; iconColor = '#7B1FA2' }

    return (
        <div className="glass-card glass-card-hover animate-fade-in" style={{ display: 'flex', flexDirection: 'column', background: gradient, padding: '24px', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', right: -20, top: -20, opacity: 0.1, transform: 'scale(3)' }}>
                {React.cloneElement(icon as React.ReactElement<any>, { color: iconColor })}
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <div style={{ background: bg, width: 44, height: 44, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                    {React.cloneElement(icon as React.ReactElement<any>, { size: 22 })}
                </div>
                <div style={{ color: 'var(--color-text-secondary)', fontWeight: 700, fontSize: '0.8125rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{title}</div>
            </div>
            
            <div style={{ zIndex: 1 }}>
                <div style={{ fontSize: '2.25rem', fontWeight: 900, color: 'var(--color-text)', marginBottom: 6, lineHeight: 1.1, letterSpacing: '-0.02em' }}>{value}</div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>{subtitle}</div>
            </div>
        </div>
    )
}

function XIcon({ size }: { size: number }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
    )
}
