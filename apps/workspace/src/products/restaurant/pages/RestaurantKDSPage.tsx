import type { LucideIcon } from 'lucide-react'
import { errorMessage } from '@/lib/errorMessage'
/** Scoped kitchen tickets with verified server action hints. Codex, 2026-10-08. */
import { useState, useCallback, useEffect } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import { restaurantContextKey, useRestaurantFeed } from '@/hooks/useRestaurantFeed'
import RestaurantFeedStatus from '@/hooks/RestaurantFeedStatus'
import toast from 'react-hot-toast'
import {
    ChefHat, Flame, Bell, Eye, Timer, Truck,
    ShoppingCart, UtensilsCrossed, RefreshCw,
} from 'lucide-react'

interface KOTItem {
    dishName: string
    quantity: number
    variant?: string
    modifiers?: { name: string; price: number }[]
    notes?: string
}

interface KOT {
    can_update_status?: boolean
    mess_id: string
    id: string
    kot_number: number
    status: string
    station: string
    items: KOTItem[]
    created_at: string
    acknowledged_at: string | null
    ready_at: string | null
    order?: {
        order_number: string
        order_type: string
        table_id?: string
        restaurant_tables?: { table_number: string }
    }
}

/** Location/actor changes clear retained kitchen display state before adopting new responses. */
export default function RestaurantKDSPage() {
    const { user, organization, activeMess } = useAuthStore()
    if (!user || !organization || !activeMess) return <div role="status">Select a location to view kitchen tickets.</div>
    return <RestaurantKitchenWorkspace key={restaurantContextKey()} />
}

function RestaurantKitchenWorkspace() {
    const { activeMess } = useAuthStore()
    const messId = activeMess?.id

    const [filterStation, setFilterStation] = useState('')
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30_000)
        return () => clearInterval(timer)
    }, [])
    const loadTickets = useCallback((signal: AbortSignal) => restaurantApi.getKOTs(messId!, signal), [messId])
    const { data: tickets, loading, unavailable, lastRefresh, refresh: fetchKOTs } = useRestaurantFeed<KOT>(messId, '', loadTickets)

    const handleStatusUpdate = async (kotId: string, status: string) => {
        try {
            await restaurantApi.updateKOTStatus(kotId, status)
            const label = status === 'acknowledged' ? 'Acknowledged' : status === 'preparing' ? 'Preparing' : 'Ready!'
            toast.success(`KOT ${label}`)
            fetchKOTs()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const getElapsedMinutes = (createdAt: string) => {
        return Math.round((now - new Date(createdAt).getTime()) / 60000)
    }

    const getUrgencyClass = (mins: number) => {
        if (mins >= 20) return 'critical'
        if (mins >= 12) return 'warning'
        return 'normal'
    }

    const orderTypeIcon = (type: string) => {
        if (type === 'dine_in') return UtensilsCrossed
        if (type === 'takeaway') return ShoppingCart
        return Truck
    }

    const statusConfig: Record<string, { color: string; bg: string; next: string; nextLabel: string; icon: LucideIcon }> = {
        new: { color: '#D32F2F', bg: '#FFEBEE', next: 'acknowledged', nextLabel: 'Accept', icon: Bell },
        acknowledged: { color: '#E65100', bg: '#FFF3E0', next: 'preparing', nextLabel: 'Start Cooking', icon: Eye },
        preparing: { color: '#1565C0', bg: '#E3F2FD', next: 'ready', nextLabel: 'Ready!', icon: Flame },
    }

    const filtered = filterStation ? tickets.filter(t => t.station === filterStation) : tickets
    const stations = [...new Set(tickets.map(t => t.station))]

    // Stats
    const newCount = tickets.filter(t => t.status === 'new').length
    const cookingCount = tickets.filter(t => t.status === 'preparing').length
    const avgWait = tickets.length > 0
        ? Math.round(tickets.reduce((s, t) => s + getElapsedMinutes(t.created_at), 0) / tickets.length)
        : 0

    if (unavailable) return <div role="alert">Kitchen tickets could not be verified. <button onClick={fetchKOTs}>Retry</button></div>

    return (
        <div className="kds-page">
            {/* Header */}
            <div className="kds-header">
                <div className="kds-header-left">
                    <h1><ChefHat size={26} /> Kitchen Display</h1>
                    <span className="kds-outlet">{activeMess?.name || 'Kitchen'}</span>
                </div>
                <div className="kds-header-right">
                    <div className="kds-live-stats">
                        <span className="kds-live-stat new"><Bell size={14} /> {newCount} new</span>
                        <span className="kds-live-stat cooking"><Flame size={14} /> {cookingCount} cooking</span>
                        <span className="kds-live-stat avg"><Timer size={14} /> {avgWait}m avg</span>
                    </div>
                    <RestaurantFeedStatus loading={loading} unavailable={unavailable} />
                    <button className="kds-refresh-btn" aria-label="Refresh kitchen tickets" onClick={fetchKOTs}><RefreshCw size={14} /></button>
                    <span className="kds-last-refresh">
                        {lastRefresh?.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) || 'Not refreshed'}
                    </span>
                </div>
            </div>

            {/* Station filter */}
            {stations.length > 1 && (
                <div className="kds-stations">
                    <button className={`kds-station-tab ${filterStation === '' ? 'active' : ''}`} onClick={() => setFilterStation('')}>
                        All Stations ({tickets.length})
                    </button>
                    {stations.map(s => (
                        <button key={s} className={`kds-station-tab ${filterStation === s ? 'active' : ''}`}
                            onClick={() => setFilterStation(s)}>
                            {s} ({tickets.filter(t => t.station === s).length})
                        </button>
                    ))}
                </div>
            )}

            {/* KOT Grid */}
            {loading ? (
                <div className="kds-empty">Loading kitchen tickets...</div>
            ) : filtered.length === 0 ? (
                <div className="kds-empty">
                    <ChefHat size={56} style={{ color: '#E0E0E0' }} />
                    <p>No active orders in kitchen</p>
                    <span>New orders will appear here automatically</span>
                </div>
            ) : (
                <div className="kds-grid">
                    {filtered.map(kot => {
                        const elapsed = getElapsedMinutes(kot.created_at)
                        const urgency = getUrgencyClass(elapsed)
                        const sc = statusConfig[kot.status] || statusConfig.new
                        const OrderIcon = orderTypeIcon(kot.order?.order_type || 'dine_in')

                        return (
                            <div key={kot.id} className={`kds-ticket ${kot.status} ${urgency}`}>
                                {/* Ticket header */}
                                <div className="kds-ticket-header" style={{ background: sc.bg }}>
                                    <div className="kds-ticket-num">
                                        <strong>KOT #{kot.kot_number}</strong>
                                        <span className="kds-ticket-order">{kot.order?.order_number}</span>
                                    </div>
                                    <div className="kds-ticket-meta">
                                        <span className="kds-ticket-type">
                                            <OrderIcon size={13} />
                                            {kot.order?.order_type === 'dine_in' ? kot.order?.restaurant_tables?.table_number || 'Dine' :
                                                kot.order?.order_type === 'takeaway' ? 'Takeaway' : 'Delivery'}
                                        </span>
                                        <span className={`kds-ticket-timer ${urgency}`}>
                                            <Timer size={13} /> {elapsed}m
                                        </span>
                                    </div>
                                </div>

                                {/* Items */}
                                <div className="kds-ticket-items">
                                    {(kot.items || []).map((item, idx) => (
                                        <div key={idx} className="kds-item">
                                            <div className="kds-item-main">
                                                <span className="kds-item-qty">{item.quantity}×</span>
                                                <span className="kds-item-name">{item.dishName}</span>
                                            </div>
                                            {item.variant && <span className="kds-item-variant">{item.variant}</span>}
                                            {item.modifiers && item.modifiers.length > 0 && (
                                                <div className="kds-item-mods">
                                                    {item.modifiers.map((m, i) => <span key={i}>+ {m.name}</span>)}
                                                </div>
                                            )}
                                            {item.notes && (
                                                <div className="kds-item-notes">📝 {item.notes}</div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {/* Action */}
                                <div className="kds-ticket-action">
                                    <button disabled={kot.can_update_status !== true} className="kds-action-btn" style={{ background: sc.color }}
                                        onClick={() => handleStatusUpdate(kot.id, sc.next)}>
                                        <sc.icon size={16} /> {sc.nextLabel}
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            <style>{`
                .kds-page { padding: 20px 24px; max-width: 1600px; margin: 0 auto; background: var(--color-bg-main); min-height: 100vh; }

                .kds-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
                .kds-header-left { display: flex; align-items: center; gap: 14px; }
                .kds-header-left h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; }
                .kds-outlet { font-size: 0.8125rem; color: var(--color-text-muted); background: var(--color-bg-elevated); padding: 4px 12px; border-radius: 20px; font-weight: 600; }
                .kds-header-right { display: flex; align-items: center; gap: 10px; }

                .kds-live-stats { display: flex; gap: 8px; }
                .kds-live-stat { display: flex; align-items: center; gap: 4px; font-size: 0.75rem; font-weight: 700; padding: 4px 10px; border-radius: 8px; }
                .kds-live-stat.new { background: #FFEBEE; color: #D32F2F; }
                .kds-live-stat.cooking { background: #E3F2FD; color: #1565C0; }
                .kds-live-stat.avg { background: var(--color-bg-elevated); color: var(--color-text-secondary); }

                .kds-auto-btn { display: flex; align-items: center; gap: 4px; padding: 6px 12px; border-radius: 8px; font-size: 0.75rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-muted); }
                .kds-auto-btn.on { background: #E8F5E9; color: #2E7D32; border-color: #A5D6A7; }
                .kds-refresh-btn { width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; }
                .kds-last-refresh { font-size: 0.6875rem; color: var(--color-text-muted); }

                .kds-stations { display: flex; gap: 6px; margin-bottom: 16px; }
                .kds-station-tab { padding: 6px 14px; border-radius: 8px; font-size: 0.8125rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); }
                .kds-station-tab.active { background: #FBE9E7; color: #D32F2F; border-color: #FFCDD2; }

                .kds-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }

                .kds-ticket { background: var(--color-bg-card); border: 2px solid var(--color-border-light); border-radius: var(--radius-lg); overflow: hidden; transition: all 0.2s; display: flex; flex-direction: column; }
                .kds-ticket.new { border-color: #EF5350; animation: kds-pulse 2s infinite; }
                .kds-ticket.acknowledged { border-color: #FFA726; }
                .kds-ticket.preparing { border-color: #42A5F5; }
                .kds-ticket.critical { box-shadow: 0 0 0 3px rgba(211, 47, 47, 0.2); }
                .kds-ticket.warning { box-shadow: 0 0 0 2px rgba(255, 152, 0, 0.15); }

                @keyframes kds-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.92; } }

                .kds-ticket-header { padding: 12px 14px; display: flex; justify-content: space-between; align-items: flex-start; }
                .kds-ticket-num { display: flex; flex-direction: column; }
                .kds-ticket-num strong { font-size: 1rem; font-weight: 800; }
                .kds-ticket-order { font-size: 0.6875rem; color: var(--color-text-muted); font-weight: 600; }
                .kds-ticket-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
                .kds-ticket-type { display: flex; align-items: center; gap: 4px; font-size: 0.6875rem; font-weight: 700; background: rgba(255,255,255,0.6); padding: 2px 8px; border-radius: 4px; }
                .kds-ticket-timer { display: flex; align-items: center; gap: 3px; font-size: 0.75rem; font-weight: 800; }
                .kds-ticket-timer.normal { color: #2E7D32; }
                .kds-ticket-timer.warning { color: #E65100; }
                .kds-ticket-timer.critical { color: #D32F2F; }

                .kds-ticket-items { padding: 10px 14px; flex: 1; display: flex; flex-direction: column; gap: 8px; }
                .kds-item { padding: 6px 0; border-bottom: 1px dashed var(--color-border-light); }
                .kds-item:last-child { border-bottom: none; }
                .kds-item-main { display: flex; align-items: center; gap: 8px; }
                .kds-item-qty { font-size: 1rem; font-weight: 800; color: #D32F2F; min-width: 28px; }
                .kds-item-name { font-size: 0.9375rem; font-weight: 700; }
                .kds-item-variant { font-size: 0.75rem; color: var(--color-text-secondary); margin-left: 36px; font-weight: 600; }
                .kds-item-mods { margin-left: 36px; display: flex; gap: 6px; flex-wrap: wrap; }
                .kds-item-mods span { font-size: 0.6875rem; color: #6A1B9A; background: #F3E5F5; padding: 1px 6px; border-radius: 3px; font-weight: 600; }
                .kds-item-notes { margin-left: 36px; margin-top: 4px; font-size: 0.75rem; color: #E65100; font-weight: 600; background: #FFF3E0; padding: 3px 8px; border-radius: 4px; }

                .kds-ticket-action { padding: 10px 14px; }
                .kds-action-btn { width: 100%; padding: 10px; border: none; border-radius: 8px; color: white; font-weight: 700; font-size: 0.875rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; font-family: inherit; transition: all 0.15s; }
                .kds-action-btn:hover { opacity: 0.9; transform: translateY(-1px); }

                .kds-empty { display: flex; flex-direction: column; align-items: center; padding: 80px; gap: 12px; text-align: center; }
                .kds-empty p { font-weight: 700; font-size: 1.125rem; color: var(--color-text-muted); }
                .kds-empty span { font-size: 0.875rem; color: var(--color-text-muted); }
            `}</style>
        </div>
    )
}
