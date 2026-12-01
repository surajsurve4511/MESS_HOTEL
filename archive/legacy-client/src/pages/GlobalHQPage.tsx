import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Globe, Building2, Users, IndianRupee, Activity, AlertTriangle, ChevronRight, TrendingUp } from 'lucide-react'
import { globalApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import { Navigate } from 'react-router-dom'

export default function GlobalHQPage() {
    const { profile } = useAuthStore()

    // Restrict access to Admins/Owners
    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        return <Navigate to="/dashboard" replace />
    }

    const { data: stats, isLoading } = useQuery({
        queryKey: ['global-stats'],
        queryFn: globalApi.stats,
    })

    if (isLoading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
                <div className="spinner spinner-dark" style={{ width: 40, height: 40 }} />
            </div>
        )
    }

    if (!stats) return null

    const totalRevenue = stats.totalSubRevenue + stats.totalPOSRevenue

    return (
        <div style={{ padding: '24px 32px', maxWidth: 1400, margin: '0 auto' }}>
            
            {/* HQ Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32, paddingBottom: 24, borderBottom: '1px solid var(--color-border-light)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ width: 56, height: 56, borderRadius: 16, background: '#111827', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 16px rgba(0,0,0,0.1)' }}>
                        <Globe size={28} />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.875rem', fontWeight: 900, color: '#111827', margin: 0, letterSpacing: '-0.03em' }}>Global HQ</h1>
                        <p style={{ color: '#6B7280', fontSize: '0.9375rem', margin: '4px 0 0', fontWeight: 500 }}>Organization-wide telemetry and multi-branch revenue</p>
                    </div>
                </div>
                
                <div style={{ display: 'flex', gap: 12 }}>
                    <div style={{ background: '#F3F4F6', padding: '12px 20px', borderRadius: 12, border: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Building2 size={20} style={{ color: '#4B5563' }} />
                        <div>
                            <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Active Branches</div>
                            <div style={{ fontSize: '1.125rem', fontWeight: 800, color: '#111827', lineHeight: 1 }}>{stats.branchData.filter((b: any) => b.isActive).length}</div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Top Level Metric Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24, marginBottom: 32 }}>
                
                {/* Global Revenue */}
                <div style={{ background: 'linear-gradient(135deg, #111827, #1F2937)', borderRadius: 20, padding: 24, color: 'white', position: 'relative', overflow: 'hidden', boxShadow: '0 10px 25px rgba(17,24,39,0.15)' }}>
                    <div style={{ position: 'absolute', right: -20, top: -20, opacity: 0.1, transform: 'scale(1.5)' }}>
                        <IndianRupee size={120} />
                    </div>
                    <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <TrendingUp size={16} /> Global Revenue (MTD)
                    </h3>
                    <div style={{ fontSize: '2.5rem', fontWeight: 900, lineHeight: 1, marginBottom: 12 }}>
                        ₹{totalRevenue.toLocaleString()}
                    </div>
                    <div style={{ display: 'flex', gap: 16, fontSize: '0.8125rem', fontWeight: 600 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#4ADE80' }} />
                            Subs: ₹{stats.totalSubRevenue.toLocaleString()}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#F97316' }} />
                            Walk-in POS: ₹{stats.totalPOSRevenue.toLocaleString()}
                        </div>
                    </div>
                </div>

                {/* Subscriptions */}
                <div style={{ background: 'white', border: '1px solid #E5E7EB', borderRadius: 20, padding: 24, boxShadow: '0 4px 6px rgba(0,0,0,0.02)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                        <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Total Subscribers</h3>
                        <div style={{ background: '#EFF6FF', padding: 8, borderRadius: 10, color: '#3B82F6' }}>
                            <Users size={20} />
                        </div>
                    </div>
                    <div style={{ fontSize: '2.5rem', fontWeight: 900, color: '#111827', lineHeight: 1, marginBottom: 8 }}>
                        {stats.totalActiveSubs.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.875rem', color: '#10B981', fontWeight: 600 }}>Active across all branches</div>
                </div>

                {/* Today's Global Footfall */}
                <div style={{ background: 'white', border: '1px solid #E5E7EB', borderRadius: 20, padding: 24, boxShadow: '0 4px 6px rgba(0,0,0,0.02)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                        <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Global Footfall Today</h3>
                        <div style={{ background: '#FEF3C7', padding: 8, borderRadius: 10, color: '#D97706' }}>
                            <Activity size={20} />
                        </div>
                    </div>
                    <div style={{ fontSize: '2.5rem', fontWeight: 900, color: '#111827', lineHeight: 1, marginBottom: 8 }}>
                        {stats.globalAttendanceToday.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.875rem', color: '#6B7280', fontWeight: 600 }}>Scanned check-ins today</div>
                </div>

            </div>

            {/* Branch Performance Table */}
            <div style={{ background: 'white', borderRadius: 20, border: '1px solid #E5E7EB', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.03)' }}>
                <div style={{ padding: '20px 24px', borderBottom: '1px solid #E5E7EB', background: '#F9FAFB', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', margin: 0 }}>Branch Performance Breakdown</h2>
                    <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#6B7280', background: '#E5E7EB', padding: '4px 12px', borderRadius: 12 }}>
                        {stats.branchData.length} Locations
                    </span>
                </div>
                
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                        <thead>
                            <tr style={{ borderBottom: '2px solid #E5E7EB', background: '#FFFFFF' }}>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Branch Name</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Status</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Active Subs</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Today's Scans</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>MTD POS Revenue</th>
                            </tr>
                        </thead>
                        <tbody>
                            {stats.branchData.map((branch: any) => (
                                <tr key={branch.id} style={{ borderBottom: '1px solid #E5E7EB', transition: 'background 0.2s', cursor: 'pointer' }} className="hover:bg-gray-50">
                                    <td style={{ padding: '20px 24px' }}>
                                        <div style={{ fontWeight: 800, color: '#111827', fontSize: '1rem', marginBottom: 4 }}>{branch.name}</div>
                                        <div style={{ fontSize: '0.8125rem', color: '#6B7280', fontWeight: 500 }}>Max Capacity: {branch.capacity}</div>
                                    </td>
                                    <td style={{ padding: '20px 24px' }}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 12, fontSize: '0.75rem', fontWeight: 800, background: branch.isActive ? '#DEF7EC' : '#FDE8E8', color: branch.isActive ? '#03543F' : '#9B1C1C' }}>
                                            <div style={{ width: 6, height: 6, borderRadius: '50%', background: branch.isActive ? '#31C48D' : '#F05252' }} />
                                            {branch.isActive ? 'ACTIVE' : 'INACTIVE'}
                                        </span>
                                    </td>
                                    <td style={{ padding: '20px 24px', fontWeight: 700, color: '#111827' }}>
                                        {branch.activeSubs} <span style={{ color: '#9CA3AF', fontSize: '0.8125rem', fontWeight: 500 }}>subs</span>
                                    </td>
                                    <td style={{ padding: '20px 24px', fontWeight: 700, color: '#111827' }}>
                                        {branch.presentToday}
                                    </td>
                                    <td style={{ padding: '20px 24px' }}>
                                        <div style={{ fontWeight: 800, color: '#059669', fontSize: '1.0625rem' }}>
                                            ₹{parseFloat(branch.posRevenueMonth).toLocaleString()}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
