import type { RestaurantTable } from '@/types/operations'
import { errorMessage } from '@/lib/errorMessage'
import { API_BASE } from '@/lib/apiBase'
import { useState, useCallback, useEffect } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import supabase from '@/lib/supabase'
import toast from 'react-hot-toast'
import {
    Clock, Plus, Users, Phone, Calendar,
    Check, ChevronLeft, ChevronRight, MessageSquare,
} from 'lucide-react'


interface Reservation {
    id: string
    customer_name: string
    customer_phone: string
    party_size: number
    date: string
    time_slot: string
    duration_mins: number
    table_id: string | null
    status: string
    special_requests: string | null
    source: string
    created_at: string
}

export default function RestaurantReservationsPage() {
    const { activeMess } = useAuthStore()
    const messId = activeMess?.id

    const [reservations, setReservations] = useState<Reservation[]>([])
    const [tables, setTables] = useState<RestaurantTable[]>([])
    const [loading, setLoading] = useState(true)
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
    const [filterStatus, setFilterStatus] = useState<string>('')
    const [showAddModal, setShowAddModal] = useState(false)

    // Form
    const [custName, setCustName] = useState('')
    const [custPhone, setCustPhone] = useState('')
    const [partySize, setPartySize] = useState(2)
    const [resDate, setResDate] = useState(new Date().toISOString().split('T')[0])
    const [resTime, setResTime] = useState('19:00')
    const [duration, setDuration] = useState(90)
    const [tableId, setTableId] = useState('')
    const [specialReqs, setSpecialReqs] = useState('')
    const [source, setSource] = useState('phone')

    const fetchReservations = useCallback(async () => {
        if (!messId) return
        try {
            setLoading(true)
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch(`${API_BASE}/restaurant/reservations?messId=${messId}&date=${selectedDate}`, {
                headers: { Authorization: `Bearer ${session?.access_token}` }
            })
            if (res.ok) setReservations(await res.json())
        } catch { /* ignore */ }
        finally { setLoading(false) }
    }, [messId, selectedDate])

    const fetchTables = useCallback(async () => {
        if (!messId) return
        try {
            const data = await restaurantApi.getTables(messId)
            setTables(data.tables || [])


        } catch { /* ignore */ }
    }, [messId])

    useEffect(() => {
        if (messId) { fetchReservations(); fetchTables() }
    }, [messId, fetchReservations, fetchTables])


    const handleAdd = async () => {
        if (!custName.trim() || !custPhone.trim()) { toast.error('Name and phone required'); return }
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch(`${API_BASE}/restaurant/reservations`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
                body: JSON.stringify({
                    messId, customerName: custName, customerPhone: custPhone,
                    partySize, date: resDate, timeSlot: resTime, durationMins: duration,
                    tableId: tableId || null, specialRequests: specialReqs || null, source,
                }),
            })
            if (!res.ok) { const e = await res.json(); throw new Error(e.error) }
            toast.success('Reservation booked!')
            resetForm()
            fetchReservations()
        } catch (err) { toast.error(errorMessage(err, 'Failed to book')) }
    }

    const resetForm = () => {
        setShowAddModal(false)
        setCustName(''); setCustPhone(''); setPartySize(2)
        setResDate(new Date().toISOString().split('T')[0])
        setResTime('19:00'); setDuration(90); setTableId(''); setSpecialReqs(''); setSource('phone')
    }

    const changeDate = (offset: number) => {
        const d = new Date(selectedDate)
        d.setDate(d.getDate() + offset)
        setSelectedDate(d.toISOString().split('T')[0])
    }

    const isToday = selectedDate === new Date().toISOString().split('T')[0]
    const filtered = filterStatus
        ? reservations.filter(r => r.status === filterStatus)
        : reservations

    // Group by time
    const timeSlots = ['11:00', '12:00', '13:00', '14:00', '18:00', '19:00', '19:30', '20:00', '20:30', '21:00']
    const grouped = timeSlots.map(slot => ({
        time: slot,
        items: filtered.filter(r => r.time_slot?.startsWith(slot.split(':')[0]) || r.time_slot === slot),
    })).filter(g => g.items.length > 0)

    const totalGuests = filtered.reduce((s, r) => s + (r.party_size || 0), 0)

    const statusConfig: Record<string, { color: string; bg: string; label: string }> = {
        confirmed: { color: '#2E7D32', bg: '#E8F5E9', label: 'Confirmed' },
        pending: { color: '#E65100', bg: '#FFF3E0', label: 'Pending' },
        seated: { color: '#1565C0', bg: '#E3F2FD', label: 'Seated' },
        completed: { color: '#616161', bg: '#F5F5F5', label: 'Completed' },
        cancelled: { color: '#D32F2F', bg: '#FFEBEE', label: 'Cancelled' },
        no_show: { color: '#6D4C41', bg: '#EFEBE9', label: 'No Show' },
    }

    return (
        <div className="rr-page">
            <div className="rr-header">
                <div>
                    <h1><Clock size={24} /> Reservations</h1>
                    <p className="rr-sub">{activeMess?.name || 'All Outlets'}</p>
                </div>
                <button className="btn rr-add-btn" onClick={() => setShowAddModal(true)}>
                    <Plus size={16} /> New Reservation
                </button>
            </div>

            {/* Date Nav + Stats */}
            <div className="rr-date-nav">
                <button onClick={() => changeDate(-1)}><ChevronLeft size={18} /></button>
                <div className="rr-date-label">
                    <span className="rr-date-text">
                        {isToday ? 'Today' : new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                    </span>
                    <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} className="rr-date-input" />
                </div>
                <button onClick={() => changeDate(1)}><ChevronRight size={18} /></button>
                <div className="rr-date-stats">
                    <span><Calendar size={13} /> {filtered.length} bookings</span>
                    <span><Users size={13} /> {totalGuests} guests</span>
                </div>
            </div>

            {/* Filters */}
            <div className="rr-filters">
                {['', 'confirmed', 'pending', 'seated', 'completed', 'cancelled', 'no_show'].map(s => (
                    <button key={s || 'all'} className={`rr-filter ${filterStatus === s ? 'active' : ''}`}
                        onClick={() => setFilterStatus(s)}>
                        {s === '' ? 'All' : statusConfig[s]?.label || s}
                    </button>
                ))}
            </div>

            {/* Reservations */}
            {loading ? (
                <div className="rr-empty">Loading...</div>
            ) : filtered.length === 0 ? (
                <div className="rr-empty">
                    <Clock size={48} style={{ color: '#E0E0E0' }} />
                    <p>No reservations for this date</p>
                    <button className="btn rr-add-btn" onClick={() => setShowAddModal(true)}>
                        <Plus size={16} /> Book a Table
                    </button>
                </div>
            ) : (
                <div className="rr-timeline">
                    {grouped.map(group => (
                        <div key={group.time} className="rr-time-group">
                            <div className="rr-time-label">{group.time}</div>
                            <div className="rr-time-cards">
                                {group.items.map(res => {
                                    const sc = statusConfig[res.status] || statusConfig.pending
                                    return (
                                        <div key={res.id} className="rr-res-card" style={{ borderLeftColor: sc.color }}>
                                            <div className="rr-res-top">
                                                <strong>{res.customer_name}</strong>
                                                <span className="rr-res-status" style={{ color: sc.color, background: sc.bg }}>{sc.label}</span>
                                            </div>
                                            <div className="rr-res-meta">
                                                <span><Phone size={12} /> {res.customer_phone}</span>
                                                <span><Users size={12} /> {res.party_size} guests</span>
                                                <span><Clock size={12} /> {res.time_slot} ({res.duration_mins}m)</span>
                                            </div>
                                            {res.special_requests && (
                                                <div className="rr-res-notes"><MessageSquare size={12} /> {res.special_requests}</div>
                                            )}
                                            <div className="rr-res-footer">
                                                <span className="rr-source">{res.source}</span>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Add Modal */}
            {showAddModal && (
                <div className="ro-modal-overlay" onClick={resetForm}>
                    <div className="ro-modal" onClick={e => e.stopPropagation()}>
                        <h3>New Reservation</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Name *</label>
                                    <input className="input" value={custName} onChange={e => setCustName(e.target.value)} placeholder="Guest name" /></div>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Phone *</label>
                                    <input className="input" value={custPhone} onChange={e => setCustPhone(e.target.value)} placeholder="+91 98765 43210" /></div>
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Date</label>
                                    <input type="date" className="input" value={resDate} onChange={e => setResDate(e.target.value)} /></div>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Time</label>
                                    <input type="time" className="input" value={resTime} onChange={e => setResTime(e.target.value)} /></div>
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Party Size</label>
                                    <input type="number" className="input" value={partySize} min={1} onChange={e => setPartySize(Number(e.target.value))} /></div>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Duration (min)</label>
                                    <select className="input" value={duration} onChange={e => setDuration(Number(e.target.value))}>
                                        <option value={60}>60 min</option><option value={90}>90 min</option>
                                        <option value={120}>120 min</option><option value={150}>150 min</option>
                                    </select></div>
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Table</label>
                                    <select className="input" value={tableId} onChange={e => setTableId(e.target.value)}>
                                        <option value="">Auto-assign</option>
                                        {tables.map((t) => <option key={t.id} value={t.id}>{t.table_number} ({t.capacity} seats)</option>)}
                                    </select></div>
                                <div className="form-group" style={{ flex: 1 }}><label className="label">Source</label>
                                    <select className="input" value={source} onChange={e => setSource(e.target.value)}>
                                        <option value="phone">Phone</option><option value="walk_in">Walk-in</option>
                                        <option value="online">Online</option><option value="app">App</option>
                                    </select></div>
                            </div>
                            <div className="form-group"><label className="label">Special Requests</label>
                                <textarea className="input" rows={2} value={specialReqs} onChange={e => setSpecialReqs(e.target.value)}
                                    placeholder="Birthday cake, high chair, window seat..." /></div>
                        </div>
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={resetForm}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handleAdd}><Check size={16} /> Book Table</button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .rr-page { padding: 24px 28px; max-width: 1200px; margin: 0 auto; }
                .rr-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
                .rr-header h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
                .rr-sub { font-size: 0.8125rem; color: var(--color-text-muted); }
                .rr-add-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; background: #D32F2F; color: white; border: none; cursor: pointer; font-family: inherit; }

                .rr-date-nav { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding: 12px 16px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); }
                .rr-date-nav > button { width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; }
                .rr-date-label { display: flex; align-items: center; gap: 8px; }
                .rr-date-text { font-weight: 700; font-size: 1rem; min-width: 80px; }
                .rr-date-input { font-size: 0.8125rem; border: 1px solid var(--color-border-light); border-radius: 6px; padding: 4px 8px; font-family: inherit; }
                .rr-date-stats { margin-left: auto; display: flex; gap: 16px; font-size: 0.8125rem; color: var(--color-text-muted); font-weight: 600; }
                .rr-date-stats span { display: flex; align-items: center; gap: 4px; }

                .rr-filters { display: flex; gap: 6px; margin-bottom: 20px; flex-wrap: wrap; }
                .rr-filter { padding: 5px 14px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); transition: all 0.2s; }
                .rr-filter.active { background: #FBE9E7; color: #D32F2F; border-color: #FFCDD2; }

                .rr-timeline { display: flex; flex-direction: column; gap: 16px; }
                .rr-time-group { display: flex; gap: 16px; }
                .rr-time-label { width: 60px; min-width: 60px; font-size: 0.875rem; font-weight: 700; color: var(--color-text-secondary); padding-top: 12px; text-align: right; }
                .rr-time-cards { flex: 1; display: flex; flex-direction: column; gap: 8px; }

                .rr-res-card { background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-left: 4px solid; border-radius: var(--radius-md); padding: 14px 16px; transition: all 0.2s; }
                .rr-res-card:hover { box-shadow: var(--shadow-card); }
                .rr-res-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
                .rr-res-top strong { font-size: 0.9375rem; }
                .rr-res-status { font-size: 0.625rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px; }
                .rr-res-meta { display: flex; gap: 14px; font-size: 0.8125rem; color: var(--color-text-muted); margin-bottom: 6px; flex-wrap: wrap; }
                .rr-res-meta span { display: flex; align-items: center; gap: 4px; }
                .rr-res-notes { font-size: 0.75rem; color: var(--color-text-secondary); background: var(--color-bg-elevated); padding: 6px 10px; border-radius: 6px; margin-top: 6px; display: flex; align-items: center; gap: 6px; }
                .rr-res-footer { display: flex; justify-content: space-between; margin-top: 8px; }
                .rr-source { font-size: 0.6875rem; font-weight: 600; color: var(--color-text-muted); text-transform: uppercase; background: var(--color-bg-elevated); padding: 2px 8px; border-radius: 4px; }

                .rr-empty { display: flex; flex-direction: column; align-items: center; padding: 60px; gap: 12px; text-align: center; }
                .rr-empty p { font-weight: 600; color: var(--color-text-muted); }

                .ro-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
                .ro-modal { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: 28px; width: 520px; max-width: 90vw; }
                .ro-modal h3 { font-size: 1.125rem; font-weight: 700; margin-bottom: 16px; }
                .ro-modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
                .ro-modal-actions .btn { padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-family: inherit; border: 1px solid var(--color-border); background: var(--color-bg-elevated); font-size: 0.875rem; }
                .ro-confirm-pay { background: #2E7D32 !important; color: white !important; border-color: #2E7D32 !important; display: flex; align-items: center; gap: 6px; }
            `}</style>
        </div>
    )
}
