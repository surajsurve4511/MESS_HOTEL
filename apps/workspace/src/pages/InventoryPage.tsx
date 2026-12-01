import type { LucideIcon } from 'lucide-react'
import type { StockItem, StockTransaction, Supplier } from '@/types/operations'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
    Warehouse, Package, ShoppingCart, ScrollText, Truck,
    Plus, ArrowDownToLine, ArrowUpFromLine, Trash2, AlertTriangle,
    CheckCircle2, XCircle, X, Search, Pencil, Phone, Calendar
} from 'lucide-react'
import toast from 'react-hot-toast'
import { format, startOfWeek, addDays, addWeeks, subWeeks } from 'date-fns'
import { inventoryApi, ingredientsApi, suppliersApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const TABS = [
    { key: 'stock', label: 'Stock Levels', icon: Package },
    { key: 'shopping', label: 'Shopping List', icon: ShoppingCart },
    { key: 'transactions', label: 'Transactions', icon: ScrollText },
    { key: 'suppliers', label: 'Suppliers', icon: Truck },
] as const
type TabKey = typeof TABS[number]['key']

const CATEGORIES = ['Dry', 'Fresh', 'Dairy', 'Spice', 'Oil', 'Grain', 'Other']
const STATUS_CONFIG: Record<string, { label: string; bg: string; color: string; icon: LucideIcon }> = {
    ok: { label: 'In Stock', bg: '#E8F5E9', color: '#2E7D32', icon: CheckCircle2 },
    low: { label: 'Low Stock', bg: '#FFF3E0', color: '#E65100', icon: AlertTriangle },
    out: { label: 'Out of Stock', bg: '#FFEBEE', color: '#C62828', icon: XCircle },
}

export default function InventoryPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [activeTab, setActiveTab] = useState<TabKey>('stock')
    const [searchTerm, setSearchTerm] = useState('')
    const [modalState, setModalState] = useState<null | { type: 'addIngredient' | 'addSupplier' } | { type: 'stockIn' | 'stockOut'; ingredient?: StockItem } | { type: 'editSupplier'; supplier: Supplier }>(null) // { type: 'addIngredient' | 'stockIn' | 'stockOut' | 'addSupplier' | 'editSupplier', ...data }

    const messId = activeMess?.id ?? ''

    const { data: stock = [], isLoading: stockLoading } = useQuery({
        queryKey: ['inventory', messId],
        queryFn: () => inventoryApi.getStock(messId),
        enabled: !!messId,
    })

    const { data: transactions = [] } = useQuery({
        queryKey: ['inventory-txns', messId],
        queryFn: () => inventoryApi.transactions(messId),
        enabled: !!messId && activeTab === 'transactions',
    })

    const { data: suppliers = [] } = useQuery({
        queryKey: ['suppliers'],
        queryFn: suppliersApi.list,
        enabled: activeTab === 'suppliers',
    })

    const deleteIngredientMutation = useMutation({
        mutationFn: ingredientsApi.delete,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['inventory'] })
            queryClient.invalidateQueries({ queryKey: ['ingredients'] })
            toast.success(data.message)
        },
        onError: (err) => toast.error(err.message || 'Failed to delete ingredient'),
    })

    if (!messId) {
        return (
            <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
                <div className="spinner spinner-dark spinner-lg" />
            </div>
        )
    }

    const filteredStock = stock.filter((item) =>
        item.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.category?.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const lowStockCount = stock.filter((i) => i.status === 'low').length
    const outStockCount = stock.filter((i) => i.status === 'out').length

    return (
        <div className="page-container">
            {/* Header */}
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <Warehouse size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Inventory</h1>
                        <p className="page-subtitle">
                            Stock management for {activeMess?.name || 'your mess'}
                            {(lowStockCount > 0 || outStockCount > 0) && (
                                <span style={{ marginLeft: 12 }}>
                                    {lowStockCount > 0 && <span style={{ color: '#E65100', fontWeight: 700 }}>⚠ {lowStockCount} low</span>}
                                    {outStockCount > 0 && <span style={{ color: '#C62828', fontWeight: 700, marginLeft: 8 }}>❌ {outStockCount} out</span>}
                                </span>
                            )}
                        </p>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    {activeTab === 'stock' && (
                        <>
                            <button className="btn-secondary" onClick={() => setModalState({ type: 'stockIn' })} style={{ gap: 6 }}>
                                <ArrowDownToLine size={16} /> Stock In
                            </button>
                            <button className="btn-primary" onClick={() => setModalState({ type: 'addIngredient' })} style={{ gap: 6 }}>
                                <Plus size={16} /> Add Ingredient
                            </button>
                        </>
                    )}
                    {activeTab === 'suppliers' && (
                        <button className="btn-primary" onClick={() => setModalState({ type: 'addSupplier' })} style={{ gap: 6 }}>
                            <Plus size={16} /> Add Supplier
                        </button>
                    )}
                </div>
            </header>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 24, background: 'var(--color-bg-secondary)', padding: 4, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-light)' }}>
                {TABS.map(tab => {
                    const Icon = tab.icon
                    const isActive = activeTab === tab.key
                    return (
                        <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                            style={{
                                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                padding: '10px 16px', borderRadius: 'var(--radius-sm)', border: 'none', cursor: 'pointer',
                                fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: isActive ? 700 : 600,
                                background: isActive ? 'var(--color-bg-card)' : 'transparent',
                                color: isActive ? 'var(--color-primary)' : 'var(--color-text-muted)',
                                boxShadow: isActive ? 'var(--shadow-xs)' : 'none',
                                transition: 'all 0.15s',
                            }}>
                            <Icon size={16} /> {tab.label}
                        </button>
                    )
                })}
            </div>

            {/* Search (for Stock & Suppliers) */}
            {(activeTab === 'stock' || activeTab === 'suppliers') && (
                <div style={{ marginBottom: 20, maxWidth: 420, position: 'relative' }}>
                    <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
                    <input className="input-field" style={{ paddingLeft: 38, fontSize: '0.8125rem' }}
                        placeholder={activeTab === 'stock' ? 'Search ingredients...' : 'Search suppliers...'}
                        value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                </div>
            )}

            {/* Tab Content */}
            {activeTab === 'stock' && <StockTab items={filteredStock} loading={stockLoading} onStockIn={(item) => setModalState({ type: 'stockIn', ingredient: item })} onStockOut={(item) => setModalState({ type: 'stockOut', ingredient: item })} onDelete={(item) => { if (window.confirm(`Are you sure you want to delete ${item.name}? This will remove it entirely.`)) deleteIngredientMutation.mutate(item.id) }} />}
            {activeTab === 'shopping' && <ShoppingListTab messId={messId} />}
            {activeTab === 'transactions' && <TransactionsTab transactions={transactions} />}
            {activeTab === 'suppliers' && <SuppliersTab suppliers={suppliers} search={searchTerm} onEdit={(s) => setModalState({ type: 'editSupplier', supplier: s })} />}

            {/* Modals */}
            {modalState?.type === 'addIngredient' && <AddIngredientModal messId={messId} onClose={() => setModalState(null)} />}
            {modalState?.type === 'stockIn' && <StockModal mode="in" messId={messId} stock={stock} preselected={modalState.ingredient} onClose={() => setModalState(null)} />}
            {modalState?.type === 'stockOut' && <StockModal mode="out" messId={messId} stock={stock} preselected={modalState.ingredient} onClose={() => setModalState(null)} />}
            {modalState?.type === 'addSupplier' && <SupplierModal onClose={() => setModalState(null)} />}
            {modalState?.type === 'editSupplier' && <SupplierModal editData={modalState.supplier} onClose={() => setModalState(null)} />}
        </div>
    )
}

/* ===== Stock Levels Tab ===== */
function StockTab({ items, loading, onStockIn, onStockOut, onDelete }: { items: StockItem[]; loading: boolean; onStockIn: (item: StockItem) => void; onStockOut: (item: StockItem) => void; onDelete: (item: StockItem) => void }) {
    if (loading) {
        return <div style={{ textAlign: 'center', padding: 60 }}><div className="spinner spinner-dark spinner-lg" /></div>
    }

    if (items.length === 0) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                <Package size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No ingredients added</h3>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Add ingredients to start tracking your inventory.</p>
            </div>
        )
    }

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
            {items.map((item) => {
                const st = STATUS_CONFIG[item.status] || STATUS_CONFIG.ok
                const Icon = st.icon
                return (
                    <div className="card" key={item.id} style={{ padding: '18px 20px', position: 'relative' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                            <div>
                                <h4 style={{ fontWeight: 700, fontSize: '0.9375rem', marginBottom: 2 }}>{item.name}</h4>
                                <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}>{item.category || 'General'}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <span style={{ fontSize: '0.625rem', fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: st.bg, color: st.color, display: 'flex', alignItems: 'center', gap: 3, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                    <Icon size={10} /> {st.label}
                                </span>
                                <button onClick={() => onDelete(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
                            <span style={{ fontSize: '1.75rem', fontWeight: 800, color: st.color }}>{item.current_stock}</span>
                            <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>{item.unit}</span>
                        </div>
                        <p style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', marginBottom: 14 }}>
                            Reorder at: {item.reorder_threshold} {item.unit}
                        </p>

                        <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={() => onStockIn(item)}
                                style={{ flex: 1, padding: '6px 0', background: '#E8F5E9', border: '1px solid #A5D6A7', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: '#2E7D32', fontWeight: 700, fontSize: '0.6875rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                                <ArrowDownToLine size={12} /> Stock In
                            </button>
                            <button onClick={() => onStockOut(item)}
                                style={{ flex: 1, padding: '6px 0', background: '#FFF3E0', border: '1px solid #FFCC80', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: '#E65100', fontWeight: 700, fontSize: '0.6875rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                                <ArrowUpFromLine size={12} /> Use / Waste
                            </button>
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

/* ===== Shopping List Tab ===== */
function ShoppingListTab({ messId }: { messId: string }) {
    const [weekStart, setWeekStart] = useState<Date>(startOfWeek(new Date(), { weekStartsOn: 1 }))
    const weekKey = format(weekStart, 'yyyy-MM-dd')

    const { data, isLoading } = useQuery({
        queryKey: ['shopping-list', messId, weekKey],
        queryFn: () => inventoryApi.shoppingList(messId, weekKey),
        enabled: !!messId,
    })

    return (
        <div>
            {/* Week Nav */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <button className="btn-secondary" onClick={() => setWeekStart(prev => subWeeks(prev, 1))} style={{ padding: '6px 12px' }}>←</button>
                <div style={{ fontWeight: 700, fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calendar size={16} style={{ color: 'var(--color-primary)' }} />
                    {format(weekStart, 'MMM d')} – {format(addDays(weekStart, 6), 'MMM d, yyyy')}
                </div>
                <button className="btn-secondary" onClick={() => setWeekStart(prev => addWeeks(prev, 1))} style={{ padding: '6px 12px' }}>→</button>
                {data?.weekStatus && (
                    <span className={`badge ${data.weekStatus === 'published' ? 'badge-accent' : 'badge-primary'}`}>
                        {data.weekStatus}
                    </span>
                )}
            </div>

            {isLoading ? (
                <div style={{ textAlign: 'center', padding: 60 }}><div className="spinner spinner-dark spinner-lg" /></div>
            ) : !data?.items?.length ? (
                <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                    <ShoppingCart size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                    <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No shopping list</h3>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', maxWidth: 420, margin: '0 auto' }}>
                        {data?.weekStatus ? 'No recipes linked to menu dishes yet. Add ingredients to your dish recipes to auto-generate shopping lists.' : 'No menu published for this week. Publish a menu for the auto-shopping list to appear.'}
                    </p>
                </div>
            ) : (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3 style={{ fontWeight: 700, fontSize: '0.9375rem' }}>🛒 Auto-Generated Shopping List</h3>
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                            {data.items.filter((i) => i.to_buy > 0).length} items to buy
                        </span>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                        <thead>
                            <tr style={{ background: 'var(--color-bg-secondary)', textAlign: 'left' }}>
                                <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Ingredient</th>
                                <th style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>Needed</th>
                                <th style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>In Stock</th>
                                <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>To Buy</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.items.map((item, i: number) => (
                                <tr key={item.ingredient_id} style={{ borderTop: i > 0 ? '1px solid var(--color-border-light)' : 'none' }}>
                                    <td style={{ padding: '10px 20px' }}>
                                        <span style={{ fontWeight: 600 }}>{item.name}</span>
                                        <span style={{ marginLeft: 6, fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>({item.category || 'General'})</span>
                                    </td>
                                    <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 600 }}>{item.total_needed} {item.unit}</td>
                                    <td style={{ padding: '10px 16px', textAlign: 'right', color: item.in_stock > 0 ? '#2E7D32' : '#C62828', fontWeight: 600 }}>{item.in_stock} {item.unit}</td>
                                    <td style={{ padding: '10px 20px', textAlign: 'right', fontWeight: 800, color: item.to_buy > 0 ? '#C62828' : '#2E7D32', fontSize: '0.875rem' }}>
                                        {item.to_buy > 0 ? `${item.to_buy} ${item.unit}` : '✓'}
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

/* ===== Transactions Tab ===== */
function TransactionsTab({ transactions }: { transactions: StockTransaction[] }) {
    const typeConfig: Record<string, { label: string; color: string; icon: string }> = {
        in: { label: 'Stock In', color: '#2E7D32', icon: '📥' },
        out: { label: 'Used', color: '#E65100', icon: '📤' },
        waste: { label: 'Waste', color: '#C62828', icon: '🗑️' },
        adjustment: { label: 'Adjust', color: '#1565C0', icon: '🔄' },
    }

    if (transactions.length === 0) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                <ScrollText size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No transactions yet</h3>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Stock-in and stock-out activities will appear here.</p>
            </div>
        )
    }

    return (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                <thead>
                    <tr style={{ background: 'var(--color-bg-secondary)', textAlign: 'left' }}>
                        <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Date</th>
                        <th style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Type</th>
                        <th style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Ingredient</th>
                        <th style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>Qty</th>
                        <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>By</th>
                    </tr>
                </thead>
                <tbody>
                    {transactions.map((txn, i: number) => {
                        const tc = typeConfig[txn.type] || typeConfig.out
                        return (
                            <tr key={txn.id} style={{ borderTop: i > 0 ? '1px solid var(--color-border-light)' : 'none' }}>
                                <td style={{ padding: '10px 20px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                                    {format(new Date(txn.created_at), 'dd MMM, hh:mm a')}
                                </td>
                                <td style={{ padding: '10px 16px' }}>
                                    <span style={{ fontSize: '0.6875rem', fontWeight: 800, padding: '2px 8px', borderRadius: 4, color: tc.color, background: tc.color + '15' }}>
                                        {tc.icon} {tc.label}
                                    </span>
                                </td>
                                <td style={{ padding: '10px 16px', fontWeight: 600 }}>{txn.ingredient_name}</td>
                                <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: txn.type === 'in' ? '#2E7D32' : '#C62828' }}>
                                    {txn.type === 'in' ? '+' : '−'}{Number(txn.qty)} {txn.ingredient_unit}
                                </td>
                                <td style={{ padding: '10px 20px', color: 'var(--color-text-muted)', fontWeight: 500 }}>{txn.done_by_name || '—'}</td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}

/* ===== Suppliers Tab ===== */
function SuppliersTab({ suppliers, search, onEdit }: { suppliers: Supplier[]; search: string; onEdit: (s: Supplier) => void }) {
    const queryClient = useQueryClient()

    const deleteMutation = useMutation({
        mutationFn: suppliersApi.delete,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['suppliers'] })
            toast.success(data.message)
        },
        onError: (err) => toast.error(err.message || 'Failed to delete'),
    })

    const filtered = suppliers.filter((s) =>
        s.name?.toLowerCase().includes(search.toLowerCase()) ||
        s.items_supplied?.toLowerCase().includes(search.toLowerCase())
    )

    if (filtered.length === 0) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                <Truck size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No suppliers</h3>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Add your suppliers to manage procurement.</p>
            </div>
        )
    }

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
            {filtered.map((s) => (
                <div className="card" key={s.id} style={{ padding: '18px 20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <h4 style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{s.name}</h4>
                        <span className={`badge ${s.type === 'central' ? 'badge-accent' : 'badge-primary'}`}>{s.type || 'local'}</span>
                    </div>
                    {s.phone && (
                        <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                            <Phone size={12} /> {s.phone}
                        </p>
                    )}
                    {s.items_supplied && (
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                            <strong>Supplies:</strong> {s.items_supplied}
                        </p>
                    )}
                    {s.payment_terms && (
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Terms: {s.payment_terms}</p>
                    )}
                    <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-border-light)' }}>
                        <button onClick={() => onEdit(s)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 600, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Pencil size={12} /> Edit
                        </button>
                        <button onClick={() => { if (window.confirm(`Delete "${s.name}"?`)) deleteMutation.mutate(s.id) }}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', fontWeight: 600, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Trash2 size={12} /> Delete
                        </button>
                    </div>
                </div>
            ))}
        </div>
    )
}

/* ===== Add Ingredient Modal ===== */
function AddIngredientModal({ messId, onClose }: { messId: string; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [form, setForm] = useState({ name: '', unit: 'kg', category: 'Dry', reorder_threshold: 5 })
    const [submitting, setSubmitting] = useState(false)

    const createMutation = useMutation({
        mutationFn: async () => {
            const result = await ingredientsApi.create({ ...form, is_central: false })
            // Also create the mess_inventory record with threshold
            await inventoryApi.stockIn({ messId, ingredientId: result.id, qty: 0, notes: 'Initial setup' })
            return result
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['inventory'] })
            queryClient.invalidateQueries({ queryKey: ['ingredients'] })
            queryClient.invalidateQueries({ queryKey: ['shopping-list'] })
            toast.success('Ingredient added!')
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed')
            setSubmitting(false)
        },
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 480 }}>
                <div className="modal-header">
                    <h2>Add Ingredient</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="ingredient-form" onSubmit={(e) => { e.preventDefault(); setSubmitting(true); createMutation.mutate() }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Ingredient Name</label>
                                <input className="input-field" placeholder="e.g., Rice, Onions, Oil" required
                                    value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Unit</label>
                                <select className="input-field" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                                    <option value="kg">kg</option>
                                    <option value="g">g</option>
                                    <option value="L">L</option>
                                    <option value="ml">ml</option>
                                    <option value="pcs">pcs</option>
                                    <option value="pkt">pkt</option>
                                    <option value="dozen">dozen</option>
                                </select>
                            </div>
                            <div>
                                <label className="label">Category</label>
                                <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                                    {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="label">Reorder Threshold</label>
                                <input className="input-field" type="number" min="0"
                                    value={form.reorder_threshold} onChange={(e) => setForm({ ...form, reorder_threshold: parseInt(e.target.value) || 0 })} />
                            </div>
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="ingredient-form" disabled={submitting}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Add Ingredient'}
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Stock In / Out Modal ===== */
function StockModal({ mode, messId, stock, preselected, onClose }: { mode: 'in' | 'out'; messId: string; stock: StockItem[]; preselected?: StockItem; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [form, setForm] = useState({ ingredientId: preselected?.id || '', qty: '', type: mode === 'out' ? 'out' : 'in' })
    const [submitting, setSubmitting] = useState(false)

    const mutation = useMutation({
        mutationFn: () => {
            const data = { messId, ingredientId: form.ingredientId, qty: parseFloat(form.qty), type: form.type }
            return mode === 'in' ? inventoryApi.stockIn(data) : inventoryApi.stockOut(data)
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['inventory'] })
            queryClient.invalidateQueries({ queryKey: ['inventory-txns'] })
            queryClient.invalidateQueries({ queryKey: ['shopping-list'] })
            toast.success(data.message)
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed')
            setSubmitting(false)
        },
    })

    const selectedItem = stock.find((i) => i.id === form.ingredientId)

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 440 }}>
                <div className="modal-header">
                    <h2>{mode === 'in' ? '📥 Stock In' : '📤 Stock Out / Waste'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="stock-form" onSubmit={(e) => { e.preventDefault(); if (!form.ingredientId || !form.qty) return toast.error('Select ingredient and quantity'); setSubmitting(true); mutation.mutate() }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div>
                                <label className="label">Ingredient</label>
                                <select className="input-field" value={form.ingredientId} onChange={(e) => setForm({ ...form, ingredientId: e.target.value })}>
                                    <option value="">Select ingredient...</option>
                                    {stock.map((i) => (
                                        <option key={i.id} value={i.id}>{i.name} (Current: {i.current_stock} {i.unit})</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="label">Quantity ({selectedItem?.unit || 'units'})</label>
                                <input className="input-field" type="number" min="0.01" step="0.01" placeholder="e.g., 10" required
                                    value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
                            </div>
                            {mode === 'out' && (
                                <div>
                                    <label className="label">Reason</label>
                                    <select className="input-field" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                                        <option value="out">Used in cooking</option>
                                        <option value="waste">Waste / Spoiled</option>
                                        <option value="adjustment">Stock adjustment</option>
                                    </select>
                                </div>
                            )}
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className={mode === 'in' ? 'btn-primary' : 'btn-primary'} type="submit" form="stock-form" disabled={submitting}
                        style={mode === 'out' ? { background: 'linear-gradient(135deg, #E65100, #F57C00)' } : {}}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (mode === 'in' ? 'Add Stock' : 'Deduct Stock')}
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Supplier Modal (Create / Edit) ===== */
function SupplierModal({ editData, onClose }: { editData?: Supplier; onClose: () => void }) {
    const queryClient = useQueryClient()
    const isEdit = !!editData
    const [form, setForm] = useState({
        name: editData?.name || '', phone: editData?.phone || '',
        type: editData?.type || 'local', items_supplied: editData?.items_supplied || '',
        payment_terms: editData?.payment_terms || '',
    })
    const [submitting, setSubmitting] = useState(false)

    const mutation = useMutation({
        mutationFn: () => isEdit ? suppliersApi.update(editData.id, form) : suppliersApi.create(form),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['suppliers'] })
            toast.success(isEdit ? 'Supplier updated!' : 'Supplier added!')
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed')
            setSubmitting(false)
        },
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                    <h2>{isEdit ? 'Edit Supplier' : 'Add Supplier'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="supplier-form" onSubmit={(e) => { e.preventDefault(); if (!form.name) return toast.error('Name required'); setSubmitting(true); mutation.mutate() }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Supplier Name</label>
                                <input className="input-field" placeholder="e.g., Ramesh Traders" required
                                    value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Phone</label>
                                <input className="input-field" placeholder="9876543210"
                                    value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Type</label>
                                <select className="input-field" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                                    <option value="local">Local</option>
                                    <option value="central">Central / Wholesale</option>
                                </select>
                            </div>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Items Supplied</label>
                                <input className="input-field" placeholder="e.g., Rice, Pulses, Oils"
                                    value={form.items_supplied} onChange={(e) => setForm({ ...form, items_supplied: e.target.value })} />
                            </div>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Payment Terms</label>
                                <input className="input-field" placeholder="e.g., Weekly cash, Monthly credit"
                                    value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} />
                            </div>
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="supplier-form" disabled={submitting}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isEdit ? 'Save Changes' : 'Add Supplier')}
                    </button>
                </div>
            </div>
        </div>
    )
}
