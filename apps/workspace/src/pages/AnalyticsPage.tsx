import type { AttendanceTrend, RevenueTrend, ChannelBreakdown } from '@/types/operations'
import type { LucideProps } from 'lucide-react'
import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, TrendingUp, TrendingDown, Users, CalendarDays, CheckCircle, Clock, AlertTriangle, IndianRupee, Sparkles, RefreshCw, ShoppingBag } from 'lucide-react'
import { ComposedChart, Line, Area, Bar, BarChart, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { analyticsApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function AnalyticsPage() {
    const { activeMess } = useAuthStore()
    const [timeline, setTimeline] = React.useState('30d')
    
    const messIdToUse = activeMess?.id ?? ''

    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ['analytics', messIdToUse, timeline],
        queryFn: () => analyticsApi.dashboard(messIdToUse!, timeline),
        enabled: !!messIdToUse,
    })

    if (isLoading) {
        return (
            <div className="page-container" style={{ display: 'flex', justifyContent: 'center', paddingTop: 100 }}>
                <div className="spinner spinner-dark spinner-lg" />
            </div>
        )
    }

    if (error || !data) {
        return (
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 16 }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-danger-50)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <AlertTriangle size={32} style={{ color: 'var(--color-danger)' }} />
                </div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                    {!messIdToUse ? 'No Mess Selected' : 'Failed to Load Analytics'}
                </h2>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', textAlign: 'center', maxWidth: 400 }}>
                    {!messIdToUse
                        ? 'Please select or create a mess to view analytics.'
                        : error?.message || 'Could not fetch dashboard data. Check your connection and try again.'}
                </p>
                {messIdToUse && (
                    <button className="btn-primary" onClick={() => refetch()} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <RefreshCw size={16} /> Retry
                    </button>
                )}
            </div>
        )
    }

    // Detect if this outlet is restaurant-focused (has orders but no/few subscribers)
    const isRestaurant = (data.restaurant?.lifetimeOrders ?? 0) > 0 || (data.restaurant?.totalTables ?? 0) > 0 || (data.restaurant?.todayOrders ?? 0) > 0 || ((data.subscribers?.total ?? 0) === 0 && (data.revenue?.restaurantRevenue ?? 0) > 0)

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
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <select 
                        className="analytics-timeline-select" 
                        value={timeline} 
                        onChange={e => setTimeline(e.target.value)}
                    >
                        <option value="7d">Last 7 Days</option>
                        <option value="30d">Last 30 Days</option>
                        <option value="90d">Last 90 Days</option>
                        <option value="1y">Last 1 Year</option>
                    </select>
                    <button className="btn-secondary">Export Report</button>
                </div>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20, marginBottom: 24 }}>
                {isRestaurant ? (
                    <MetricCard title={`Orders (${timeline})`} value={data.revenue?.currentPeriodOrders ?? 0} growth={data.revenue?.ordersGrowth} subtitle={`${data.restaurant?.activeOrders ?? 0} active now`} icon={<ShoppingBag style={{ color: '#1976D2' }} />} bg="#E3F2FD" />
                ) : (
                    <MetricCard title="Active Subscribers" value={data.subscribers?.active ?? 0} subtitle={`Out of ${data.subscribers?.total ?? 0} total`} icon={<Users style={{ color: '#1976D2' }} />} bg="#E3F2FD" />
                )}
                
                <MetricCard 
                    title={`Revenue (${timeline})`} 
                    value={`₹${(data.revenue?.currentPeriodRevenue ?? 0).toLocaleString()}`} 
                    growth={data.revenue?.revenueGrowth}
                    subtitle={
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            {isRestaurant ? (
                                <span style={{ color: '#1A237E', fontWeight: 700 }}>Avg: ₹{Math.round(data.revenue?.currentAOV ?? 0)}</span>
                            ) : (<>
                                <span style={{ color: '#1A237E', fontWeight: 700 }}>POS: ₹{(data.revenue?.posRevenue ?? 0).toLocaleString()}</span>
                                <span style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--color-text-muted)' }} />
                                <span style={{ color: '#004D40', fontWeight: 700 }}>SUB: ₹{(data.revenue?.subRevenue ?? 0).toLocaleString()}</span>
                            </>)}
                        </div>
                    }
                    icon={<IndianRupee style={{ color: '#2E7D32' }} />} bg="#E8F5E9" 
                />
                
                {isRestaurant ? (
                    <MetricCard title="Average Order Value" value={`₹${Math.round(data.revenue?.currentAOV ?? 0)}`} growth={data.revenue?.aovGrowth} subtitle="Revenue per order" icon={<Sparkles style={{ color: '#F57F17' }} />} bg="#FFFDE7" />
                ) : (
                    <MetricCard title="Worker Count" value={data.workers ?? 0} subtitle="Currently active" icon={<CheckCircle style={{ color: '#F57F17' }} />} bg="#FFFDE7" />
                )}
                
                {isRestaurant ? (
                    <MetricCard 
                        title="Peak Hour" 
                        value={data.restaurant?.peakHours ? (() => {
                            const maxVal = Math.max(...data.restaurant.peakHours);
                            if (maxVal === 0) return 'N/A';
                            const peakHourIndex = data.restaurant.peakHours.indexOf(maxVal);
                            return `${peakHourIndex % 12 || 12}${peakHourIndex < 12 ? 'AM' : 'PM'}`;
                        })() : 'N/A'} 
                        subtitle="Busiest time of day" 
                        icon={<Clock style={{ color: '#7B1FA2' }} />} 
                        bg="#F3E5F5" 
                    />
                ) : (
                    <MetricCard title="Task Completion" value={`${(data.tasks?.total ?? 0) > 0 ? Math.round(((data.tasks?.completed ?? 0) / data.tasks.total) * 100) : 0}%`} subtitle={`${data.tasks?.completed ?? 0} done, ${data.tasks?.inProgress ?? 0} in progress`} icon={<Clock style={{ color: '#7B1FA2' }} />} bg="#F3E5F5" />
                )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginBottom: 24 }}>
                <div className="glass-card animate-fade-in" style={{ padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <TrendingUp size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                            {isRestaurant ? 'Order Volume Trend' : 'Attendance Trend'}
                            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text-muted)', marginLeft: 8 }}>
                                ({timeline === '7d' ? 'Last 7 Days' : timeline === '30d' ? 'Last 30 Days' : timeline === '90d' ? 'Last 90 Days' : 'Last 1 Year'})
                            </span>
                        </h2>
                    </div>
                    
                    <div style={{ position: 'relative', width: '100%', height: 240, paddingTop: 10 }}>
                        <TrendChart data={data.timelineTrend || []} isRestaurant={isRestaurant} timeline={timeline} />
                    </div>
                </div>

                <div className="glass-card animate-fade-in" style={{ display: 'flex', flexDirection: 'column', padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <ShoppingBag size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Channel Breakdown</h2>
                    </div>
                    
                    <div style={{ position: 'relative', width: '100%', height: 240, paddingTop: 10 }}>
                        {isRestaurant ? (
                            <ChannelBreakdownChart data={data.restaurant?.timelineBreakdown} />
                        ) : (
                            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>Only available for restaurants</div>
                        )}
                    </div>
                </div>
            </div>
            
            {isRestaurant && data.revenue?.revenueTrend && (
                <div className="glass-card animate-fade-in" style={{ padding: '24px', marginBottom: 24 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <IndianRupee size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                            Daily Revenue Heatmap 
                            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text-muted)', marginLeft: 8 }}>
                                ({timeline === '7d' ? 'Last 7 Days' : timeline === '30d' ? 'Last 30 Days' : timeline === '90d' ? 'Last 90 Days' : 'Last 1 Year'})
                            </span>
                        </h2>
                    </div>
                    
                    <div className="heatmap-wrapper">
                        <Heatmap data={data.revenue.revenueTrend} timeline={timeline} />
                    </div>
                </div>
            )}

            {isRestaurant && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
                    <div className="glass-card animate-fade-in" style={{ padding: '24px', height: 320, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                            <div style={{ background: '#F3E5F5', padding: '8px', borderRadius: '8px', color: '#7B1FA2' }}>
                                <Clock size={20} />
                            </div>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Peak Hour Activity</h2>
                        </div>
                        <div style={{ flex: 1, position: 'relative' }}>
                            <PeakHourChart data={data.restaurant?.peakHours ?? []} />
                        </div>
                    </div>
                    
                    <div className="glass-card animate-fade-in" style={{ padding: '24px', height: 320, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                            <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                                <TrendingUp size={20} />
                            </div>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Revenue by Day of Week</h2>
                        </div>
                        <div style={{ flex: 1, position: 'relative' }}>
                            <DayOfWeekChart data={data.restaurant?.revenueByDayOfWeek ?? []} />
                        </div>
                    </div>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginBottom: 24 }}>
                <div className="glass-card animate-fade-in" style={{ padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                        <div style={{ background: 'var(--color-primary-50)', padding: '8px', borderRadius: '8px', color: 'var(--color-primary)' }}>
                            <CalendarDays size={20} />
                        </div>
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Today's Meal Attendance</h2>
                    </div>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20 }}>
                        {(data.attendance?.byMeal?.length ?? 0) > 0 ? data.attendance.byMeal.map((meal) => (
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

                <BusinessInsightsNotice />
            </div>
        </div>
    )
}

function MetricCard({ title, value, subtitle, icon, bg, growth }: { title: string; value: React.ReactNode; subtitle: React.ReactNode; icon: React.ReactElement<LucideProps>; bg: string; growth?: number }) {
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
                {React.cloneElement(icon, { color: iconColor })}
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <div style={{ background: bg, width: 44, height: 44, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                    {React.cloneElement(icon, { size: 22 })}
                </div>
                <div style={{ color: 'var(--color-text-secondary)', fontWeight: 700, fontSize: '0.8125rem', textTransform: 'uppercase', letterSpacing: '0.5px', flex: 1 }}>{title}</div>
                {growth !== undefined && (
                    <div style={{ 
                        display: 'flex', alignItems: 'center', gap: 4, 
                        background: growth >= 0 ? '#E8F5E9' : '#FFEBEE', 
                        color: growth >= 0 ? '#2E7D32' : '#C62828', 
                        padding: '4px 8px', borderRadius: 12, fontSize: '0.75rem', fontWeight: 700 
                    }}>
                        {growth >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                        {Math.abs(growth)}%
                    </div>
                )}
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

function TrendChart({ data, isRestaurant, timeline }: { data: AttendanceTrend[], isRestaurant: boolean, timeline: string }) {
    if (!data || data.length === 0) {
        return <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>No data available for this period.</div>
    }

    const chartData = data.map(day => ({
        name: new Date(day.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        value: isRestaurant ? (Number(day.present) || 0) : ((Number(day.present) || 0) / Math.max(1, (Number(day.present) || 0) + (Number(day.absent) || 0)) * 100)
    }));

    return (
        <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                    <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                    </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} minTickGap={20} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} />
                <Tooltip 
                    contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    itemStyle={{ color: 'var(--color-primary)', fontWeight: 700 }}
                    formatter={(val) => [isRestaurant ? val : `${Math.round(Number(val))}%`, isRestaurant ? 'Orders' : 'Attendance']}
                    cursor={{ fill: 'rgba(230, 81, 0, 0.05)' }}
                />
                <Bar dataKey="value" barSize={timeline === '7d' ? 32 : timeline === '30d' ? 8 : 2} fill="var(--color-primary)" radius={[4, 4, 0, 0]} opacity={0.8} />
                <Line type="monotone" dataKey="value" stroke="var(--color-primary)" strokeWidth={3} dot={false} activeDot={{ r: 6 }} />
                <Area type="monotone" dataKey="value" fill="url(#colorValue)" stroke="none" />
            </ComposedChart>
        </ResponsiveContainer>
    )
}

function Heatmap({ data }: { data: RevenueTrend[], timeline: string }) {
    if (!data || data.length === 0) return null;

    const maxRev = Math.max(...data.map(d => d.revenue), 1);
    
    // Get day of week (0-6) of the first element.
    const firstDate = new Date(data[0].date);
    const startDay = firstDate.getDay(); // 0 is Sunday
    
    // Pad the start with empty cells to align the grid properly
    const cells: (RevenueTrend | null)[] = Array.from({ length: startDay }).map(() => null);
    cells.push(...data);
    
    return (
        <div>
            <div className="heatmap-grid">
                {cells.map((cell, i) => {
                    if (!cell) {
                        return <div key={`empty-${i}`} style={{ width: 14, height: 14 }} />;
                    }
                    const isZero = cell.revenue === 0;
                    const intensity = isZero ? 0 : Math.max(0.25, cell.revenue / maxRev);
                    
                    return (
                        <div 
                            key={cell.date}
                            className="heatmap-cell"
                            title={`${new Date(cell.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}: ₹${cell.revenue.toLocaleString()}`}
                            style={{
                                background: isZero ? 'var(--color-border-light)' : `rgba(230, 81, 0, ${intensity})`
                            }}
                        />
                    );
                })}
            </div>
            
            <div className="heatmap-legend" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
                <span style={{ fontWeight: 600 }}>Less</span>
                <div style={{ width: 12, height: 12, borderRadius: 2, background: 'var(--color-border-light)' }} />
                <div style={{ width: 12, height: 12, borderRadius: 2, background: 'rgba(230, 81, 0, 0.3)' }} />
                <div style={{ width: 12, height: 12, borderRadius: 2, background: 'rgba(230, 81, 0, 0.6)' }} />
                <div style={{ width: 12, height: 12, borderRadius: 2, background: 'rgba(230, 81, 0, 1)' }} />
                <span style={{ fontWeight: 600 }}>More</span>
            </div>
        </div>
    )
}

function ChannelBreakdownChart({ data }: { data?: ChannelBreakdown }) {
    if (!data) return <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>No breakdown data</div>;
    
    const chartData = [
        { name: 'Dine-In', value: data.dineIn || 0, color: '#1565C0' },
        { name: 'Takeaway', value: data.takeaway || 0, color: '#2E7D32' },
        { name: 'Delivery', value: data.delivery || 0, color: '#F57F17' },
        { name: 'QR Orders', value: data.qrOrders || 0, color: '#7B1FA2' }
    ].filter(d => d.value > 0);
    
    if (chartData.length === 0) {
        return <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>No orders in this period</div>;
    }

    return (
        <ResponsiveContainer width="100%" height="100%">
            <PieChart>
                <Pie data={chartData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                    {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                </Pie>
                <Tooltip 
                    contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    itemStyle={{ fontWeight: 700 }}
                />
                <Legend verticalAlign="bottom" height={36} iconType="circle" />
            </PieChart>
        </ResponsiveContainer>
    );
}

function PeakHourChart({ data }: { data: number[] }) {
    if (!data || data.length === 0) return null;
    
    const chartData = data.map((orders, hour) => {
        const displayHour = hour % 12 || 12;
        const ampm = hour < 12 ? 'AM' : 'PM';
        return { name: `${displayHour}${ampm}`, orders };
    });

    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} minTickGap={10} interval="preserveStartEnd" />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} />
                <Tooltip 
                    contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    itemStyle={{ color: 'var(--color-primary)', fontWeight: 700 }}
                    cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                />
                <Bar dataKey="orders" fill="#7B1FA2" radius={[4, 4, 0, 0]} opacity={0.8} />
            </BarChart>
        </ResponsiveContainer>
    );
}

function DayOfWeekChart({ data }: { data: number[] }) {
    if (!data || data.length === 0) return null;
    
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const chartData = data.map((revenue, i) => ({ name: days[i], revenue }));

    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} tickFormatter={v => `₹${v}`} />
                <Tooltip 
                    contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    itemStyle={{ color: 'var(--color-primary)', fontWeight: 700 }}
                    formatter={(val) => [`₹${val}`, 'Revenue']}
                    cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                />
                <Bar dataKey="revenue" fill="#E65100" radius={[4, 4, 0, 0]} opacity={0.8} />
            </BarChart>
        </ResponsiveContainer>
    );
}

/** Provider analysis stays unavailable until a server-side integration is configured. */
function BusinessInsightsNotice() {
    return <section className="glass-card" style={{ padding: 24 }}>
        <h2>Business insights</h2>
        <p>Automated analysis is currently unavailable. Use the verified reports above to review your business.</p>
    </section>
}
