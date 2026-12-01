import type { RoomTab } from '@/types/operations'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Receipt, Search, IndianRupee, Clock, Smartphone, CreditCard, ChevronRight, CheckCircle2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { tabsApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function TabsPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [searchTerm, setSearchTerm] = useState('')
    const [selectedTab, setSelectedTab] = useState<RoomTab | null>(null)
    const [settleMethod, setSettleMethod] = useState<'cash'|'upi'|'card'>('cash')

    const { data: tabs = [], isLoading } = useQuery({
        queryKey: ['tabs', activeMess?.id],
        queryFn: () => tabsApi.list(activeMess!.id),
        enabled: !!activeMess,
        refetchInterval: 10000 // auto-refresh every 10s
    })

    const settleMutation = useMutation({
        mutationFn: tabsApi.settle,
        onSuccess: (res) => {
            toast.success(`Cleared ${res.ordersCleared} orders for ₹${res.settledAmount}`)
            setSelectedTab(null)
            queryClient.invalidateQueries({ queryKey: ['tabs'] })
            queryClient.invalidateQueries({ queryKey: ['analytics'] }) // revenue goes up!
        },
        onError: (err) => toast.error(err.message || 'Failed to settle tab')
    })

    if (!activeMess) return null

    const filteredTabs = tabs.filter((t) => 
        t.room_number.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const getTotalUnpaid = () => tabs.reduce((sum: number, t) => sum + Number(t.total_due), 0)

    const handleSettle = () => {
        if (!selectedTab) return
        settleMutation.mutate({
            messId: activeMess.id,
            roomNumber: selectedTab.room_number,
            paymentMethod: settleMethod
        })
    }

    return (
        <div style={{ display: 'flex', height: 'calc(100vh - 64px)', overflow: 'hidden', background: 'var(--color-bg)' }}>
            
            {/* LEFT SIDE: Active Tabs List */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--color-border-light)' }}>
                <div style={{ padding: '24px', background: 'var(--color-bg-elevated)', borderBottom: '1px solid var(--color-border-light)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                        <div>
                            <h1 style={{ fontSize: '1.5rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                                <Receipt size={24} style={{ color: '#E65100' }} />
                                Active Room Tabs
                            </h1>
                            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', margin: 0 }}>Unpaid checkout tabs waiting for settlement</p>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Total Outstanding</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#E65100' }}>₹{getTotalUnpaid().toLocaleString()}</div>
                        </div>
                    </div>

                    <div style={{ position: 'relative' }}>
                        <Search size={18} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                        <input 
                            type="text" 
                            placeholder="Find by Room Number or Guest Name..." 
                            className="input-field" 
                            style={{ paddingLeft: 46, height: 44, borderRadius: 'var(--radius-lg)' }}
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />
                    </div>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
                    {isLoading ? (
                        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner spinner-dark" /></div>
                    ) : filteredTabs.length === 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--color-text-muted)', opacity: 0.7 }}>
                            <CheckCircle2 size={48} style={{ marginBottom: 16, color: 'var(--color-success)' }} />
                            <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>All Tabs Cleared</h3>
                            <p>No active running tabs found.</p>
                        </div>
                    ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
                            {filteredTabs.map((tab) => (
                                <div 
                                    key={tab.room_number} 
                                    className="glass-card glass-card-hover"
                                    style={{ 
                                        padding: 20, cursor: 'pointer', transition: 'all 0.2s',
                                        border: selectedTab?.room_number === tab.room_number ? '2px solid #E65100' : '1px solid var(--color-border-light)',
                                        boxShadow: selectedTab?.room_number === tab.room_number ? '0 4px 15px rgba(230,81,0,0.1)' : 'var(--shadow-sm)'
                                    }}
                                    onClick={() => setSelectedTab(tab)}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>ROOM / GUEST</div>
                                            <div style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--color-text)' }}>{tab.room_number}</div>
                                        </div>
                                        <div style={{ background: '#FFF3E0', color: '#E65100', padding: '4px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 800 }}>
                                            {tab.total_orders} Orders
                                        </div>
                                    </div>
                                    
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-text-muted)', fontSize: '0.8125rem', fontWeight: 600 }}>
                                            <Clock size={14} /> {new Date(tab.last_order_time).toLocaleTimeString([], { hour: '2-digit', minute:'2-digit' })}
                                        </div>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--color-text)' }}>
                                            ₹{tab.total_due}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* RIGHT SIDE: Settlement Panel */}
            <div style={{ width: 440, background: 'var(--color-bg-card)', display: 'flex', flexDirection: 'column' }}>
                {!selectedTab ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', opacity: 0.5 }}>
                        <Receipt size={64} style={{ marginBottom: 16 }} />
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Select a Tab</h3>
                        <p>Click on a room tab to view details and settle</p>
                    </div>
                ) : (
                    <>
                        <div style={{ padding: '24px', borderBottom: '1px solid var(--color-border-light)', background: 'linear-gradient(135deg, rgba(230,81,0,0.05), transparent)' }}>
                            <div style={{ fontSize: '0.8125rem', fontWeight: 800, color: '#E65100', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>Settling Tab For</div>
                            <h2 style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--color-text)', margin: 0 }}>{selectedTab.room_number}</h2>
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
                            <h4 style={{ fontSize: '0.9375rem', fontWeight: 800, marginBottom: 16, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                Order History
                                <span style={{ fontSize: '0.8125rem', fontWeight: 600, background: 'var(--color-primary-50)', color: 'var(--color-primary)', padding: '2px 8px', borderRadius: 12 }}>
                                    {selectedTab.orders.length} items
                                </span>
                            </h4>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                {selectedTab.orders.map((o) => (
                                    <div key={o.id} style={{ padding: 16, border: '1px solid var(--color-border-light)', borderRadius: 'var(--radius-md)', background: 'var(--color-bg)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                            <div style={{ fontSize: '0.875rem', fontWeight: 800, color: 'var(--color-text)', fontFamily: 'monospace' }}>
                                                #{o.id.split('-')[0].toUpperCase()}
                                            </div>
                                            <div style={{ fontSize: '1.0625rem', fontWeight: 800, color: 'var(--color-text)' }}>
                                                ₹{o.amount}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8125rem' }}>
                                            <span style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>{new Date(o.time).toLocaleString()}</span>
                                            <span style={{ color: '#E65100', fontWeight: 700, padding: '2px 8px', background: '#FFF3E0', borderRadius: 4, textTransform: 'uppercase', fontSize: '0.6875rem' }}>
                                                {o.status}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div style={{ padding: '24px', borderTop: '1px solid var(--color-border-light)', background: 'var(--color-bg-elevated)' }}>
                            <h4 style={{ fontSize: '0.9375rem', fontWeight: 700, marginBottom: 12, color: 'var(--color-text-secondary)' }}>Select Settlement Method</h4>
                            <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
                                <button onClick={() => setSettleMethod('cash')} style={{ flex: 1, padding: '12px 0', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, transition: 'all 0.2s', border: settleMethod === 'cash' ? '2px solid var(--color-success)' : '1px solid var(--color-border)', background: settleMethod === 'cash' ? 'var(--color-success-50)' : 'var(--color-bg-card)', color: settleMethod === 'cash' ? 'var(--color-success)' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                                    <IndianRupee size={20} /> Cash
                                </button>
                                <button onClick={() => setSettleMethod('upi')} style={{ flex: 1, padding: '12px 0', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, transition: 'all 0.2s', border: settleMethod === 'upi' ? '2px solid #1976D2' : '1px solid var(--color-border)', background: settleMethod === 'upi' ? '#E3F2FD' : 'var(--color-bg-card)', color: settleMethod === 'upi' ? '#1976D2' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                                    <Smartphone size={20} /> UPI
                                </button>
                                <button onClick={() => setSettleMethod('card')} style={{ flex: 1, padding: '12px 0', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, transition: 'all 0.2s', border: settleMethod === 'card' ? '2px solid #7B1FA2' : '1px solid var(--color-border)', background: settleMethod === 'card' ? '#F3E5F5' : 'var(--color-bg-card)', color: settleMethod === 'card' ? '#7B1FA2' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                                    <CreditCard size={20} /> Card
                                </button>
                            </div>

                            <button 
                                className="btn-primary"
                                style={{ width: '100%', padding: '16px', fontSize: '1.125rem', letterSpacing: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: 'var(--radius-md)' }}
                                disabled={settleMutation.isPending}
                                onClick={handleSettle}
                            >
                                {settleMutation.isPending ? 'Processing...' : (
                                    <>
                                        <span>RECEIVE ₹{selectedTab.total_due}</span>
                                        <ChevronRight size={20} />
                                    </>
                                )}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}
