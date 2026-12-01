import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { superAdminApi } from '@/lib/api'
import { ShieldAlert, CheckCircle, Clock, Search, Building2, Crown } from 'lucide-react'
import toast from 'react-hot-toast'

export default function SuperAdminDashboard() {

    const queryClient = useQueryClient()
    const [search, setSearch] = useState('')

    const { data: orgs, isLoading } = useQuery({
        queryKey: ['admin-orgs'],
        queryFn: superAdminApi.organizations,
        retry: false
    })

    const approveMutation = useMutation({
        mutationFn: (id: string) => superAdminApi.approve(id),
        onSuccess: () => {
            toast.success('Organization approved!')
            queryClient.invalidateQueries({ queryKey: ['admin-orgs'] })
        },
        onError: (error) => {
            toast.error(error.message || 'Failed to approve organization')
        }
    })

    if (isLoading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
                <div className="spinner spinner-dark" style={{ width: 40, height: 40 }} />
            </div>
        )
    }

    if (!orgs && !isLoading) {
        return (
            <div style={{ padding: 40, textAlign: 'center' }}>
                <ShieldAlert size={64} style={{ color: '#D32F2F', margin: '0 auto 16px' }} />
                <h2>Access Denied</h2>
                <p>You do not have super admin privileges.</p>
            </div>
        )
    }

    const filteredOrgs = orgs?.filter(org => 
        org.name.toLowerCase().includes(search.toLowerCase()) ||
        org.owner?.email?.toLowerCase().includes(search.toLowerCase())
    ) || []

    return (
        <div style={{ padding: '24px 32px', maxWidth: 1400, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32, paddingBottom: 24, borderBottom: '1px solid var(--color-border-light)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #1A1A2E, #D32F2F)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 16px rgba(211,47,47,0.2)' }}>
                        <Crown size={28} />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.875rem', fontWeight: 900, color: '#111827', margin: 0, letterSpacing: '-0.03em' }}>Super Admin</h1>
                        <p style={{ color: '#6B7280', fontSize: '0.9375rem', margin: '4px 0 0', fontWeight: 500 }}>Manage startups, approvals, and platform billing</p>
                    </div>
                </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <div className="input-wrapper" style={{ width: 320 }}>
                    <Search size={18} className="input-icon" />
                    <input 
                        type="text" 
                        className="input input-with-icon" 
                        placeholder="Search organizations or emails..." 
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            <div style={{ background: 'white', borderRadius: 20, border: '1px solid #E5E7EB', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.03)' }}>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                        <thead>
                            <tr style={{ borderBottom: '2px solid #E5E7EB', background: '#F9FAFB' }}>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase' }}>Organization</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase' }}>Owner Email</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase' }}>Type</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase' }}>Status</th>
                                <th style={{ padding: '16px 24px', fontSize: '0.75rem', fontWeight: 800, color: '#6B7280', textTransform: 'uppercase' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredOrgs.map((org) => (
                                <tr key={org.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                                    <td style={{ padding: '20px 24px' }}>
                                        <div style={{ fontWeight: 800, color: '#111827', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <Building2 size={18} style={{ color: '#9CA3AF' }} /> {org.name}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: 4 }}>Joined {new Date(org.created_at).toLocaleDateString()}</div>
                                    </td>
                                    <td style={{ padding: '20px 24px', color: '#4B5563', fontSize: '0.875rem', fontWeight: 500 }}>
                                        {org.owner?.email || 'N/A'}
                                    </td>
                                    <td style={{ padding: '20px 24px' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: 12, background: org.type === 'restaurant' ? '#FFF7ED' : '#EFF6FF', color: org.type === 'restaurant' ? '#C2410C' : '#1D4ED8', textTransform: 'uppercase' }}>
                                            {org.type}
                                        </span>
                                    </td>
                                    <td style={{ padding: '20px 24px' }}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 12, fontSize: '0.75rem', fontWeight: 800, background: org.approval_status === 'active' ? '#DEF7EC' : '#FEF3C7', color: org.approval_status === 'active' ? '#03543F' : '#92400E' }}>
                                            {org.approval_status === 'active' ? <CheckCircle size={14} /> : <Clock size={14} />}
                                            {org.approval_status.toUpperCase()}
                                        </span>
                                    </td>
                                    <td style={{ padding: '20px 24px' }}>
                                        {org.approval_status === 'pending' && (
                                            <button 
                                                className="btn" 
                                                style={{ padding: '6px 14px', fontSize: '0.8125rem', background: '#111827', color: 'white', border: 'none' }}
                                                onClick={() => approveMutation.mutate(org.id)}
                                                disabled={approveMutation.isPending}
                                            >
                                                {approveMutation.isPending ? 'Approving...' : 'Approve Account'}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                            {filteredOrgs.length === 0 && (
                                <tr>
                                    <td colSpan={5} style={{ padding: '40px 24px', textAlign: 'center', color: '#6B7280' }}>
                                        No organizations found
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
