import type { RestaurantFloor, RestaurantTable } from '@/types/operations'
import { errorMessage } from '@/lib/errorMessage'
import { API_BASE, tableGuestUrl } from '@/lib/apiBase'
import { useState, useCallback, useEffect } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import toast from 'react-hot-toast'
import {
    Armchair, Plus, X, Edit2, Trash2, Users, Clock, Check, Layers, LayoutGrid, QrCode, Printer
} from 'lucide-react'

export default function RestaurantTablesPage() {
    const { activeMess } = useAuthStore()
    const messId = activeMess?.id

    const [floors, setFloors] = useState<RestaurantFloor[]>([])
    const [tables, setTables] = useState<RestaurantTable[]>([])
    const [loading, setLoading] = useState(true)
    const [activeFloor, setActiveFloor] = useState<string>('all')

    // Add modal state
    const [showFloorModal, setShowFloorModal] = useState(false)
    const [showTableModal, setShowTableModal] = useState(false)
    const [tableNumber, setTableNumber] = useState('')
    const [tableCapacity, setTableCapacity] = useState(4)
    const [tableShape, setTableShape] = useState('square')
    const [tableFloorId, setTableFloorId] = useState('')
    const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null)
    const [floorName, setFloorName] = useState('')
    const [serverIp, setServerIp] = useState('')
    const [viewingQR, setViewingQR] = useState<RestaurantTable | null>(null)

    const fetchTables = useCallback(async () => {
        if (!messId) return
        try {
            setLoading(true)
            const data = await restaurantApi.getTables(messId)
            setFloors(data.floors || [])


            setTables(data.tables || [])
        } catch { /* ignore */ }
        finally { setLoading(false) }
    }, [messId])

    useEffect(() => {
        if (messId) fetchTables()
        
        // Fetch real IP for QR code generation
        if (import.meta.env.PROD) return;
        fetch(`${API_BASE}/config`)
            .then(res => res.json())
            .then(data => data.networkIp && setServerIp(data.networkIp))
            .catch(() => {})
    }, [messId, fetchTables])


    const handleAddFloor = async () => {
        if (!floorName.trim()) { toast.error('Enter floor name'); return }
        try {
            await restaurantApi.createFloor({ messId, name: floorName, sortOrder: floors.length })
            toast.success('Section added!')
            setFloorName('')
            setShowFloorModal(false)
            fetchTables()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const handleAddTable = async () => {
        if (!tableNumber.trim()) { toast.error('Enter table number'); return }
        try {
            if (editingTable) {
                await restaurantApi.updateTable(editingTable.id, {
                    tableNumber, capacity: tableCapacity, shape: tableShape, floorId: tableFloorId || null,
                })
                toast.success('Table updated!')
            } else {
                await restaurantApi.createTable({
                    messId, floorId: tableFloorId || null,
                    tableNumber, capacity: tableCapacity, shape: tableShape,
                })
                toast.success('Table added!')
            }
            resetTableModal()
            fetchTables()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const handleDeleteTable = async (id: string) => {
        if (!confirm('Delete this table?')) return
        try {
            await restaurantApi.deleteTable(id)
            toast.success('Table deleted')
            fetchTables()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const handleUpdateStatus = async (id: string, status: string) => {
        try {
            await restaurantApi.updateTable(id, { status })
            toast.success(`Table marked as ${status}`)
            fetchTables()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const resetTableModal = () => {
        setShowTableModal(false)
        setEditingTable(null)
        setTableNumber('')
        setTableCapacity(4)
        setTableShape('square')
        setTableFloorId('')
    }

    const openEditTable = (table: RestaurantTable) => {
        setEditingTable(table)
        setTableNumber(table.table_number)
        setTableCapacity(table.capacity)
        setTableShape(table.shape)
        setTableFloorId(table.floor_id || '')
        setShowTableModal(true)
    }

    // Filter tables by floor
    const filteredTables = activeFloor === 'all'
        ? tables
        : tables.filter((t) => t.floor_id === activeFloor)

    // Stats
    const totalTables = tables.length
    const available = tables.filter((t) => t.status === 'available').length
    const occupied = tables.filter((t) => t.status === 'occupied').length
    const dirty = tables.filter((t) => t.status === 'dirty').length
    const totalCapacity = tables.reduce((sum: number, t) => sum + (t.capacity || 0), 0)

    const statusColors: Record<string, { bg: string; border: string; text: string; label: string }> = {
        available: { bg: '#E8F5E9', border: '#66BB6A', text: '#2E7D32', label: 'Available' },
        occupied: { bg: '#FFEBEE', border: '#EF5350', text: '#C62828', label: 'Occupied' },
        reserved: { bg: '#FFF3E0', border: '#FFA726', text: '#E65100', label: 'Reserved' },
        dirty: { bg: '#EFEBE9', border: '#8D6E63', text: '#4E342E', label: 'Needs Cleaning' },
        blocked: { bg: '#F5F5F5', border: '#BDBDBD', text: '#616161', label: 'Blocked' },
    }

    return (
        <div className="rt-page">
            <div className="rt-header">
                <div>
                    <h1><Armchair size={24} /> Table Management</h1>
                    <p className="rt-subtitle">{activeMess?.name || 'All Outlets'}</p>
                </div>
                <div className="rt-header-actions">
                    <button className="btn rt-add-btn" onClick={() => setShowFloorModal(true)}>
                        <Layers size={16} /> Add Section
                    </button>
                    <button className="btn rt-add-btn primary" onClick={() => { resetTableModal(); setShowTableModal(true); }}>
                        <Plus size={16} /> Add Table
                    </button>
                </div>
            </div>

            {/* Stats */}
            <div className="rt-stats">
                <div className="rt-stat"><span className="rt-stat-num">{totalTables}</span><span>Total</span></div>
                <div className="rt-stat green"><span className="rt-stat-num">{available}</span><span>Available</span></div>
                <div className="rt-stat red"><span className="rt-stat-num">{occupied}</span><span>Occupied</span></div>
                <div className="rt-stat brown"><span className="rt-stat-num">{dirty}</span><span>Dirty</span></div>
                <div className="rt-stat"><span className="rt-stat-num">{totalCapacity}</span><span>Total Seats</span></div>
            </div>

            {/* Floor tabs */}
            <div className="rt-floor-tabs">
                <button className={`rt-floor-tab ${activeFloor === 'all' ? 'active' : ''}`}
                    onClick={() => setActiveFloor('all')}>
                    <LayoutGrid size={14} /> All ({tables.length})
                </button>
                {floors.map((f) => {
                    const count = tables.filter((t) => t.floor_id === f.id).length
                    return (
                        <button key={f.id} className={`rt-floor-tab ${activeFloor === f.id ? 'active' : ''}`}
                            onClick={() => setActiveFloor(f.id)}>
                            {f.name} ({count})
                        </button>
                    )
                })}
                {tables.filter((t) => !t.floor_id).length > 0 && (
                    <button className={`rt-floor-tab ${activeFloor === 'unassigned' ? 'active' : ''}`}
                        onClick={() => setActiveFloor('unassigned')}>
                        Unassigned ({tables.filter((t) => !t.floor_id).length})
                    </button>
                )}
            </div>

            {/* Table Grid */}
            {loading ? (
                <div className="rt-loading">Loading tables...</div>
            ) : filteredTables.length === 0 ? (
                <div className="rt-empty">
                    <Armchair size={48} style={{ color: '#E0E0E0' }} />
                    <p>No tables yet</p>
                    <span>Add sections and tables to get started</span>
                </div>
            ) : (
                <div className="rt-grid">
                    {filteredTables.map((table) => {
                        const sc = statusColors[table.status] || statusColors.available
                        const elapsed = table.current_order?.created_at
                            ? Math.round((Date.now() - new Date(table.current_order.created_at).getTime()) / 60000)
                            : null

                        return (
                            <div key={table.id} className="rt-table-card"
                                style={{ borderColor: sc.border, background: sc.bg }}>
                                <div className="rt-table-top">
                                    <span className="rt-table-num" style={{ color: sc.text }}>{table.table_number}</span>
                                    <span className="rt-table-status" style={{ color: sc.text, background: `${sc.text}15` }}>{sc.label}</span>
                                </div>

                                <div className="rt-table-detail">
                                    <span><Users size={13} /> {table.capacity} seats</span>
                                    {elapsed !== null && <span><Clock size={13} /> {elapsed}m</span>}
                                </div>

                                {table.current_order && (
                                    <div className="rt-table-order">
                                        <span>{table.current_order.order_number}</span>
                                        <strong>₹{(table.current_order.total_amount || 0).toLocaleString()}</strong>
                                    </div>
                                )}

                                <div className="rt-table-actions">
                                    {table.status === 'dirty' && (
                                        <button className="rt-action-btn green" onClick={() => handleUpdateStatus(table.id, 'available')}>
                                            <Check size={13} /> Clean
                                        </button>
                                    )}
                                    {table.status === 'available' && (
                                        <button className="rt-action-btn orange" onClick={() => handleUpdateStatus(table.id, 'blocked')}>
                                            Block
                                        </button>
                                    )}
                                    {table.status === 'blocked' && (
                                        <button className="rt-action-btn green" onClick={() => handleUpdateStatus(table.id, 'available')}>
                                            Unblock
                                        </button>
                                    )}
                                    <button className="rt-action-btn" onClick={() => setViewingQR(table)} title="QR Code">
                                        <QrCode size={13} />
                                    </button>
                                    <button className="rt-action-btn" onClick={() => openEditTable(table)}>
                                        <Edit2 size={13} />
                                    </button>
                                    <button className="rt-action-btn red" onClick={() => handleDeleteTable(table.id)}>
                                        <Trash2 size={13} />
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* === FLOOR MODAL === */}
            {showFloorModal && (
                <div className="ro-modal-overlay" onClick={() => setShowFloorModal(false)}>
                    <div className="ro-modal small" onClick={e => e.stopPropagation()}>
                        <h3>Add Section / Floor</h3>
                        <div className="form-group">
                            <label className="label">Section Name</label>
                            <input className="input" placeholder="e.g. Main Hall, Rooftop, AC Section" value={floorName}
                                onChange={e => setFloorName(e.target.value)} />
                        </div>
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={() => setShowFloorModal(false)}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handleAddFloor}><Check size={16} /> Add</button>
                        </div>
                    </div>
                </div>
            )}

            {/* === TABLE MODAL === */}
            {showTableModal && (
                <div className="ro-modal-overlay" onClick={resetTableModal}>
                    <div className="ro-modal" onClick={e => e.stopPropagation()}>
                        <h3>{editingTable ? 'Edit Table' : 'Add Table'}</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div className="form-group">
                                <label className="label">Table Number</label>
                                <input className="input" placeholder="e.g. T1, A3, Booth-2" value={tableNumber}
                                    onChange={e => setTableNumber(e.target.value)} />
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Capacity</label>
                                    <input type="number" className="input" value={tableCapacity} min={1}
                                        onChange={e => setTableCapacity(Number(e.target.value))} />
                                </div>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Shape</label>
                                    <select className="input" value={tableShape} onChange={e => setTableShape(e.target.value)}>
                                        <option value="square">Square</option>
                                        <option value="round">Round</option>
                                        <option value="rectangular">Rectangular</option>
                                        <option value="booth">Booth</option>
                                    </select>
                                </div>
                            </div>
                            <div className="form-group">
                                <label className="label">Section</label>
                                <select className="input" value={tableFloorId} onChange={e => setTableFloorId(e.target.value)}>
                                    <option value="">None</option>
                                    {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                                </select>
                            </div>
                        </div>
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={resetTableModal}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handleAddTable}>
                                <Check size={16} /> {editingTable ? 'Update' : 'Add Table'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* === QR CODE MODAL === */}
            {viewingQR && (
                <div className="ro-modal-overlay" onClick={() => setViewingQR(null)}>
                    <div className="ro-modal small" onClick={e => e.stopPropagation()} style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h3 style={{ margin: 0 }}>Table {viewingQR.table_number} QR Menu</h3>
                            <button onClick={() => setViewingQR(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} /></button>
                        </div>
                        
                        <div style={{ padding: '24px', background: '#fff', borderRadius: 16, border: '1px dashed #ccc', marginBottom: 20 }}>
                            <img 
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(tableGuestUrl(window.location.origin, import.meta.env.PROD, serverIp, messId!, viewingQR.id))}`}
                                alt={`QR for Table ${viewingQR.table_number}`} 
                                style={{ width: 200, height: 200 }} 
                            />
                        </div>
                        <p style={{ fontSize: '0.8125rem', color: '#666', marginBottom: 24 }}>Customers scan this to view the menu and order automatically to Table {viewingQR.table_number}.</p>
                        
                        <div className="ro-modal-actions" style={{ justifyContent: 'center' }}>
                            <button className="btn" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#111', color: '#fff', border: 'none' }} onClick={() => window.print()}>
                                <Printer size={16} /> Print QR
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .rt-page { padding: 24px 28px; max-width: 1400px; margin: 0 auto; }
                .rt-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
                .rt-header h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
                .rt-subtitle { font-size: 0.8125rem; color: var(--color-text-muted); }
                .rt-header-actions { display: flex; gap: 8px; }
                .rt-add-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); }
                .rt-add-btn.primary { background: #D32F2F; color: white; border-color: #D32F2F; }

                .rt-stats { display: flex; gap: 12px; margin-bottom: 20px; }
                .rt-stat { display: flex; flex-direction: column; align-items: center; padding: 12px 20px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); min-width: 80px; }
                .rt-stat-num { font-size: 1.25rem; font-weight: 800; }
                .rt-stat span:last-child { font-size: 0.6875rem; color: var(--color-text-muted); font-weight: 600; text-transform: uppercase; }
                .rt-stat.green .rt-stat-num { color: #2E7D32; }
                .rt-stat.red .rt-stat-num { color: #D32F2F; }
                .rt-stat.brown .rt-stat-num { color: #6D4C41; }

                .rt-floor-tabs { display: flex; gap: 6px; margin-bottom: 20px; overflow-x: auto; }
                .rt-floor-tab { padding: 7px 16px; border-radius: 20px; font-size: 0.8125rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); display: flex; align-items: center; gap: 6px; white-space: nowrap; transition: all 0.2s; }
                .rt-floor-tab.active { background: var(--color-bg-card); border-color: #D32F2F; color: #D32F2F; box-shadow: var(--shadow-card); }

                .rt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
                .rt-table-card { border: 2px solid; border-radius: var(--radius-lg); padding: 16px; transition: all 0.2s; }
                .rt-table-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,0.08); }
                .rt-table-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
                .rt-table-num { font-size: 1.25rem; font-weight: 800; }
                .rt-table-status { font-size: 0.6875rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px; }
                .rt-table-detail { display: flex; gap: 12px; font-size: 0.8125rem; color: var(--color-text-secondary); margin-bottom: 8px; }
                .rt-table-detail span { display: flex; align-items: center; gap: 4px; }
                .rt-table-order { display: flex; justify-content: space-between; font-size: 0.8125rem; padding: 6px 0; border-top: 1px dashed rgba(0,0,0,0.1); margin: 6px 0; }
                .rt-table-actions { display: flex; gap: 6px; margin-top: 8px; }
                .rt-action-btn { padding: 4px 10px; border-radius: 6px; font-size: 0.6875rem; font-weight: 600; border: 1px solid rgba(0,0,0,0.1); background: rgba(255,255,255,0.6); cursor: pointer; display: flex; align-items: center; gap: 4px; font-family: inherit; }
                .rt-action-btn.green { color: #2E7D32; }
                .rt-action-btn.orange { color: #E65100; }
                .rt-action-btn.red { color: #D32F2F; }

                .rt-empty, .rt-loading { display: flex; flex-direction: column; align-items: center; padding: 60px; gap: 8px; text-align: center; }
                .rt-empty p { font-weight: 600; color: var(--color-text-muted); }
                .rt-empty span { font-size: 0.8125rem; color: var(--color-text-muted); }

                /* Reuse modal styles from orders page */
                .ro-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
                .ro-modal { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: 28px; width: 420px; max-width: 90vw; }
                .ro-modal.small { width: 360px; }
                .ro-modal h3 { font-size: 1.125rem; font-weight: 700; margin-bottom: 16px; }
                .ro-modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
                .ro-modal-actions .btn { padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-family: inherit; border: 1px solid var(--color-border); background: var(--color-bg-elevated); font-size: 0.875rem; }
                .ro-confirm-pay { background: #2E7D32 !important; color: white !important; border-color: #2E7D32 !important; display: flex; align-items: center; gap: 6px; }
            `}</style>
        </div>
    )
}
