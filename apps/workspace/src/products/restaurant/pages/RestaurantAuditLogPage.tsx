import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import { OrderStatusBadge } from '@/components/restaurant/OrderStatusComponents'
import { ClipboardList, Calendar, Filter, ArrowRight, Clock, User, AlertTriangle } from 'lucide-react'

// ════════════════════════════════════════════════════════════
// STATUS COLORS — reused by timeline + table badges
// ════════════════════════════════════════════════════════════

const STATUS_COLORS: Record<string, string> = {
    pending: '#FF9800', confirmed: '#1565C0', preparing: '#E65100',
    partially_ready: '#F57C00', ready: '#2E7D32', served: '#4CAF50',
    billed: '#FF9800', paid: '#2E7D32', completed: '#9E9E9E',
    cancelled: '#D32F2F', rejected: '#D32F2F', voided: '#9E9E9E',
}

const ALL_STATUSES = [
    'pending', 'confirmed', 'preparing', 'partially_ready', 'ready',
    'served', 'billed', 'paid', 'completed', 'cancelled', 'rejected', 'voided',
]

// ════════════════════════════════════════════════════════════
// OrderAuditTimeline — vertical timeline for an individual order
// ════════════════════════════════════════════════════════════

interface AuditEntry {
    id: string
    fromStatus: string | null
    toStatus: string
    changedBy: string
    reason: string | null
    createdAt: string
}

export function OrderAuditTimeline({ orderId }: { orderId: string }) {
    const [attempt, setAttempt] = useState(0)
    return <OrderAuditTimelineContent key={`${orderId}:${attempt}`} orderId={orderId} retry={() => setAttempt(value => value + 1)} />
}

function OrderAuditTimelineContent({ orderId, retry }: { orderId: string; retry: () => void }) {
    const [entries, setEntries] = useState<AuditEntry[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(false)

    useEffect(() => {
        if (!orderId) return
        let current = true
        restaurantApi.getOrderAuditLog(orderId)
            .then(data => { if (current) setEntries(data || []) })
            .catch(() => { if (current) setError(true) })
            .finally(() => { if (current) setLoading(false) })
        return () => { current = false }
    }, [orderId])

    if (loading) {
        return (
            <div className="ro-audit-timeline">
                {[1, 2, 3].map(i => (
                    <div key={i} className="ro-audit-entry skeleton">
                        <div className="ro-audit-dot-col">
                            <div className="ro-audit-dot" style={{ background: '#e0e0e0' }} />
                            {i < 3 && <div className="ro-audit-line" />}
                        </div>
                        <div className="ro-audit-content">
                            <div style={{ width: 120, height: 12, background: '#eee', borderRadius: 4, marginBottom: 6 }} />
                            <div style={{ width: 180, height: 10, background: '#f5f5f5', borderRadius: 4 }} />
                        </div>
                    </div>
                ))}
            </div>
        )
    }

    if (error) return <div role="alert">Order history could not be loaded. <button onClick={retry}>Retry</button></div>

    if (entries.length === 0) {
        return (
            <div className="ro-audit-empty">
                <ClipboardList size={32} style={{ color: '#ccc' }} />
                <p>No status changes recorded yet.</p>
            </div>
        )
    }

    return (
        <div className="ro-audit-timeline">
            {entries.map((entry, idx) => {
                const isLast = idx === entries.length - 1
                const dotColor = STATUS_COLORS[entry.toStatus] || '#9E9E9E'
                const time = new Date(entry.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })

                return (
                    <div key={entry.id} className="ro-audit-entry">
                        <div className="ro-audit-dot-col">
                            <div className="ro-audit-dot" style={{ background: dotColor, boxShadow: `0 0 6px ${dotColor}44` }} />
                            {!isLast && <div className="ro-audit-line" />}
                        </div>
                        <div className="ro-audit-content">
                            <div className="ro-audit-time"><Clock size={11} /> {time}</div>
                            <div className="ro-audit-transition">
                                {entry.fromStatus ? (
                                    <>
                                        <span className="ro-audit-status from">{entry.fromStatus}</span>
                                        <ArrowRight size={12} style={{ color: '#999', flexShrink: 0 }} />
                                        <span className="ro-audit-status to">{entry.toStatus}</span>
                                    </>
                                ) : (
                                    <span className="ro-audit-status to">Order Created</span>
                                )}
                            </div>
                            <div className="ro-audit-actor"><User size={11} /> {entry.changedBy}</div>
                            {entry.reason && (
                                <div className="ro-audit-reason"><AlertTriangle size={11} /> {entry.reason}</div>
                            )}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

// ════════════════════════════════════════════════════════════
// RestaurantAuditLogPage — standalone mess-level view
// ════════════════════════════════════════════════════════════

interface MessAuditEntry extends AuditEntry {
    orderId: string
    orderNumber: string
    tableNumber: string
}

export default function RestaurantAuditLogPage() {
    const { activeMess } = useAuthStore()
    const messId = activeMess?.id

    const today = new Date().toISOString().slice(0, 10)
    const [date, setDate] = useState(today)
    const [statusFilter, setStatusFilter] = useState('')
    const [entries, setEntries] = useState<MessAuditEntry[]>([])
    const [loading, setLoading] = useState(true)

    const [error, setError] = useState(false)
    const generation = useRef(0)
    const fetchLog = useCallback(async () => {
        const run = ++generation.current
        if (!messId) { setLoading(false); setError(true); setEntries([]); return }
        setLoading(true); setError(false); setEntries([])
        try {
            const data = await restaurantApi.getAuditLog({
                mess_id: messId,
                date,
                status_filter: statusFilter || undefined,
                limit: 100,
            })
            if (run === generation.current) setEntries(data || [])
        } catch { if (run === generation.current) setError(true) }
        finally { if (run === generation.current) setLoading(false) }
    }, [messId, date, statusFilter])

    const invalidateLog = useCallback(() => { generation.current++ }, [])
    useEffect(() => { void fetchLog(); return invalidateLog }, [fetchLog, invalidateLog])

    return (
        <div className="ro-page">
            {/* Header */}
            <div className="ro-header">
                <div className="ro-header-left">
                    <h1><ClipboardList size={24} /> Audit Log</h1>
                    <span className="ro-header-outlet">{activeMess?.name || 'All Outlets'}</span>
                </div>
                <div className="ro-audit-controls">
                    <div className="ro-audit-date-wrap">
                        <Calendar size={14} />
                        <input aria-label="Audit date (UTC)" type="date" value={date} onChange={e => setDate(e.target.value)}
                            className="ro-audit-date-input" />
                    </div>
                    <div className="ro-audit-filter-wrap">
                        <Filter size={14} />
                        <select aria-label="Audit status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                            className="ro-audit-filter-select">
                            <option value="">All Statuses</option>
                            {ALL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            {/* Table */}
            {loading ? (
                <div className="ro-loading" role="status">Loading audit log...</div>
            ) : error ? (
                <div role="alert">Audit log could not be loaded. <button onClick={() => void fetchLog()}>Retry</button></div>
            ) : entries.length === 0 ? (
                <div className="ro-audit-empty">
                    <ClipboardList size={48} style={{ color: '#E0E0E0' }} />
                    <p>No activity on {new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.</p>
                </div>
            ) : (
                <div className="ro-audit-table-wrap">
                    <table className="ro-audit-table">
                        <thead>
                            <tr>
                                <th>Time</th>
                                <th>Order</th>
                                <th>Table</th>
                                <th>Transition</th>
                                <th>By</th>
                                <th>Reason</th>
                            </tr>
                        </thead>
                        <tbody>
                            {entries.map(e => (
                                <tr key={e.id} className="ro-audit-row">
                                    <td className="ro-audit-cell-time">
                                        {new Date(e.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                                    </td>
                                    <td><strong>{e.orderNumber}</strong></td>
                                    <td>{e.tableNumber}</td>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            {e.fromStatus && <OrderStatusBadge status={e.fromStatus} size="sm" />}
                                            {e.fromStatus && <ArrowRight size={12} style={{ color: '#999' }} />}
                                            <OrderStatusBadge status={e.toStatus} size="sm" />
                                        </div>
                                    </td>
                                    <td style={{ color: '#666' }}>{e.changedBy}</td>
                                    <td>
                                        {e.reason && <span className="ro-audit-reason-cell">{e.reason}</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
