import type { KitchenTicket } from '@/types/operations'
import React, { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Flame, CheckCircle, ChefHat, Clock, CheckCircle2, MonitorSmartphone } from 'lucide-react'
import toast from 'react-hot-toast'
import { kdsApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

// Use the same deployment origin as authenticated and guest requests.

export default function KDSPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [currentTime, setCurrentTime] = useState(new Date())

    // Update clock every minute
    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 60000)
        return () => clearInterval(timer)
    }, [])

    const { data: tickets = [], isLoading } = useQuery({
        queryKey: ['kds', activeMess?.id],
        queryFn: () => kdsApi.list(activeMess!.id),
        enabled: !!activeMess,
        refetchInterval: 5000, // Auto-refresh every 5 seconds!
    })

    const updateStatusMutation = useMutation({
        mutationFn: ({ id, status }: { id: string, status: 'preparing'|'ready'|'completed' }) => kdsApi.updateStatus(id, status),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['kds'] })
        },
        onError: (err) => toast.error(err.message || 'Failed to update ticket')
    })

    if (!activeMess) {
        return (
            <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', background: '#0B0F19' }}>
                <div style={{ textAlign: 'center', color: 'white' }}>
                    <ChefHat size={64} style={{ opacity: 0.2, margin: '0 auto 16px' }} />
                    <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>No Mess Selected</h2>
                </div>
            </div>
        )
    }

    const preparingTickets = tickets.filter((t) => t.status === 'preparing')
    const readyTickets = tickets.filter((t) => t.status === 'ready')

    const getElapsedMinutes = (createdAt: string) => {
        const diff = new Date().getTime() - new Date(createdAt).getTime()
        return Math.floor(diff / 60000)
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px)', overflow: 'hidden', background: '#0B0F19', color: '#FFFFFF' }}>
            
            {/* KDS Header (Dark Mode) */}
            <header style={{ padding: '16px 24px', background: '#121A2F', borderBottom: '1px solid #1F2937', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 10, boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ background: 'linear-gradient(135deg, #FF6D00, #E65100)', padding: 10, borderRadius: 12, boxShadow: '0 0 15px rgba(230,81,0,0.4)' }}>
                        <MonitorSmartphone size={24} color="white" />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.5rem', fontWeight: 900, margin: 0, letterSpacing: 1, textTransform: 'uppercase' }}>Kitchen Display</h1>
                        <p style={{ fontSize: '0.875rem', color: '#9CA3AF', margin: 0, fontWeight: 600 }}>{activeMess.name}</p>
                    </div>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                    <div style={{ display: 'flex', gap: 16 }}>
                        <div style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#F97316', lineHeight: 1 }}>{preparingTickets.length}</div>
                            <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 1 }}>Preparing</div>
                        </div>
                        <div style={{ width: 1, background: '#374151' }} />
                        <div style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#22C55E', lineHeight: 1 }}>{readyTickets.length}</div>
                            <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 1 }}>Ready</div>
                        </div>
                    </div>
                    
                    <div style={{ fontSize: '2.5rem', fontWeight: 900, color: '#FFFFFF', fontVariantNumeric: 'tabular-nums', letterSpacing: 2, textShadow: '0 0 20px rgba(255,255,255,0.2)' }}>
                        {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                </div>
            </header>

            {/* Kanban Board */}
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden', padding: 24, gap: 24 }}>
                
                {/* Column 1: PREPARING */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'rgba(17, 24, 39, 0.6)', borderRadius: 16, border: '1px solid #1F2937', overflow: 'hidden' }}>
                    <div style={{ padding: '16px 20px', background: 'linear-gradient(to right, rgba(249, 115, 22, 0.1), transparent)', borderBottom: '1px solid #1F2937', display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Flame size={20} color="#F97316" />
                        <h2 style={{ fontSize: '1.125rem', fontWeight: 800, color: '#F97316', textTransform: 'uppercase', letterSpacing: 1 }}>Preparing</h2>
                    </div>
                    
                    <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
                        {isLoading ? (
                            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 60 }}><div className="spinner" style={{ borderColor: 'rgba(255,255,255,0.1)', borderTopColor: '#F97316' }} /></div>
                        ) : preparingTickets.length === 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#4B5563' }}>
                                <ChefHat size={48} style={{ marginBottom: 16, opacity: 0.5 }} />
                                <p style={{ fontWeight: 600, fontSize: '1.125rem' }}>No Active Orders</p>
                            </div>
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
                                {preparingTickets.map((ticket) => (
                                    <TicketCard 
                                        key={ticket.id} 
                                        ticket={ticket} 
                                        elapsed={getElapsedMinutes(ticket.created_at)}
                                        onAction={() => updateStatusMutation.mutate({ id: ticket.id, status: 'ready' })}
                                        actionText="MARK READY"
                                        actionColor="#22C55E"
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Column 2: READY TO SERVE */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'rgba(17, 24, 39, 0.6)', borderRadius: 16, border: '1px solid #1F2937', overflow: 'hidden' }}>
                    <div style={{ padding: '16px 20px', background: 'linear-gradient(to right, rgba(34, 197, 94, 0.1), transparent)', borderBottom: '1px solid #1F2937', display: 'flex', alignItems: 'center', gap: 12 }}>
                        <CheckCircle2 size={20} color="#22C55E" />
                        <h2 style={{ fontSize: '1.125rem', fontWeight: 800, color: '#22C55E', textTransform: 'uppercase', letterSpacing: 1 }}>Ready To Serve</h2>
                    </div>
                    
                    <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
                        {readyTickets.length === 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#4B5563' }}>
                                <MonitorSmartphone size={48} style={{ marginBottom: 16, opacity: 0.5 }} />
                                <p style={{ fontWeight: 600, fontSize: '1.125rem' }}>Nothing waiting for pickup</p>
                            </div>
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
                                {readyTickets.map((ticket) => (
                                    <TicketCard 
                                        key={ticket.id} 
                                        ticket={ticket} 
                                        elapsed={getElapsedMinutes(ticket.created_at)}
                                        onAction={() => updateStatusMutation.mutate({ id: ticket.id, status: 'completed' })}
                                        actionText="SERVED"
                                        actionColor="#6B7280"
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                
            </div>
        </div>
    )
}

function TicketCard({ ticket, elapsed, onAction, actionText, actionColor }: { ticket: KitchenTicket; elapsed: number; onAction: () => void; actionText: string; actionColor: string }) {
    const isLate = elapsed > 15 && ticket.status === 'preparing'
    
    return (
        <div style={{ 
            background: isLate ? '#450a0a' : '#1E293B', 
            borderRadius: 12, 
            border: `1px solid ${isLate ? '#7f1d1d' : '#334155'}`,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: isLate ? '0 0 20px rgba(127,29,29,0.4)' : '0 4px 6px rgba(0,0,0,0.3)',
            animation: 'fadeIn 0.3s ease-out'
        }}>
            {/* Ticket Header */}
            <div style={{ padding: '12px 16px', background: isLate ? '#7f1d1d' : '#0F172A', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${isLate ? '#991b1b' : '#334155'}` }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 800, color: 'white' }}>
                    #{ticket.id.split('-')[0].toUpperCase()}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: isLate ? '#FECACA' : (elapsed > 10 ? '#FCD34D' : '#9CA3AF'), fontWeight: 700, fontSize: '0.875rem' }}>
                    <Clock size={14} /> {elapsed}m
                </div>
            </div>

            {/* Customer Info */}
            {(ticket.customer_name && ticket.customer_name !== 'Walk-in') && (
                <div style={{ padding: '8px 16px', background: 'rgba(0,0,0,0.2)', fontSize: '0.8125rem', color: '#CBD5E1', fontWeight: 600, borderBottom: `1px solid ${isLate ? '#7f1d1d' : '#334155'}` }}>
                    Order for: <span style={{ color: 'white', fontWeight: 800 }}>{ticket.customer_name}</span>
                </div>
            )}

            {/* Items */}
            <div style={{ padding: 16, flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {ticket.items.map((item, idx: number) => (
                    <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <div style={{ width: 32, height: 32, borderRadius: 6, background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', fontWeight: 900, color: 'white' }}>
                            {item.qty}
                        </div>
                        <div style={{ flex: 1, fontSize: '1.0625rem', fontWeight: 700, color: 'white', lineHeight: 1.2 }}>
                            {item.dish_name}
                        </div>
                    </div>
                ))}
            </div>

            {/* Action Button */}
            <button 
                onClick={onAction}
                style={{
                    width: '100%',
                    padding: 16,
                    background: actionColor,
                    border: 'none',
                    color: 'white',
                    fontSize: '1rem',
                    fontWeight: 900,
                    letterSpacing: 1,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'opacity 0.2s',
                    fontFamily: 'inherit'
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.9'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}
            >
                <CheckCircle size={20} />
                {actionText}
            </button>
        </div>
    )
}
