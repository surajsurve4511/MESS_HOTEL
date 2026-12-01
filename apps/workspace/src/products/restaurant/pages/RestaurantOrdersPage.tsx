import type { DishRecord, RestaurantTable } from '@/types/operations'
import type { DishForCustomize } from '@/components/restaurant/DishCustomizationModal'
import { errorMessage } from '@/lib/errorMessage'
/** Scoped restaurant orders with verified server action hints. Codex, 2026-10-08. */
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi, dishesApi } from '@/lib/api'
import { restaurantContextKey, useRestaurantFeed } from '@/hooks/useRestaurantFeed'
import { useRestaurantCapabilities } from '@/hooks/useRestaurantCapabilities'
import RestaurantFeedStatus from '@/hooks/RestaurantFeedStatus'
import { OrderStatusBadge, OrderActionButtons, DownloadReceiptButton, ThermalJobButton } from '@/components/restaurant/OrderStatusComponents'
import DishCustomizationModal from '@/components/restaurant/DishCustomizationModal'
import type { CustomizedItem } from '@/components/restaurant/DishCustomizationModal'
import toast from 'react-hot-toast'
import { StaffOrderClient, StaffOrderBusy, StaffOrderInputError, StaffOrderResponseError, StaleStaffOrderAttempt, type StaffOrderAuthority, type StaffOrderDraft, type StaffOrderPending, type StaffOrderInput } from '../staffOrderClient'
import type { StaffOrderReceipt } from '@hospitalityos/contracts/restaurant-actions'
import {
    ShoppingBag, Plus, Minus, Trash2, Search, X, Send,
    UtensilsCrossed, ShoppingCart, Truck, CreditCard,
    Banknote, Smartphone, Receipt, Check, Clock, Armchair, Users, MessageSquare,
} from 'lucide-react'


interface CartItem {
    dishId: string
    dishName: string
    category: string
    isVeg: boolean
    variantName?: string
    quantity: number
    unitPrice: number
    modifiers: { groupId?: string; optionId?: string; name: string; price: number }[]
    cookingNotes: string
}

interface OrderData {
    allowed_transitions?: string[]
    mess_id: string
    id: string
    order_number: string
    order_type: string
    status: string
    total_amount: number
    payment_status: string
    created_at: string
    covers: number
    customer_name: string | null
    items?: unknown[]
    restaurant_tables?: { table_number: string }
    waiter?: { name: string }
}

/** Display the same bill plus optional tip that the payment action collects. */
export function RestaurantPaymentTotal({ billTotal, tipAmount }: { billTotal: number; tipAmount: number }) {
    const payable = (Math.round(billTotal * 100) + Math.round(tipAmount * 100)) / 100
    return <>
        <div className="ro-pay-total" aria-label="Total to collect">₹{payable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        <p>Bill ₹{billTotal.toFixed(2)} + tip ₹{tipAmount.toFixed(2)}</p>
    </>
}

/** Recover only within the original account, business, location, and credential. */
function currentOrderAuthority(): StaffOrderAuthority | null {
    const { user, organization, activeMess } = useAuthStore.getState()
    let token: string | null = null
    try { token = localStorage.getItem('messmaster-token') } catch { return null }
    if (!user || !organization || !activeMess || !token) return null
    return { userId: user.id, organizationId: organization.id, locationId: activeMess.id, token, contextKey: restaurantContextKey() }
}

/** Keep the exact unresolved order visible even when the menu or live feed cannot be loaded. */
export function PendingStaffOrderPanel({ pending, busy, allowed, retry, cancel, recheck }: {
    pending: StaffOrderPending; busy: boolean; allowed: boolean; retry: () => void; cancel: () => void; recheck: () => void;
}) {
    if (pending.error) return <div className="ro-pending-order" role="alert"><p>{pending.error}</p><button className="btn" onClick={recheck}>Recheck saved request</button></div>
    if (!pending.draft) return null
    const draft = pending.draft
    return <section className="ro-pending-order" aria-label="Pending order request">
        <h2>Order awaiting confirmation</h2>
        <p>The order may already be in the kitchen. Retry the same order to recover its result before starting another order in this tab.</p>
        <p>{draft.orderType.replace('_', ' ')} · {draft.covers} cover{draft.covers === 1 ? '' : 's'}{draft.customerName ? ` · ${draft.customerName}` : ''}</p>
        <ul>{draft.items.map((item, index) => <li key={index}>{item.quantity} × {item.dishName}{item.variantName ? ` (${item.variantName})` : ''}{item.modifiers.length > 0 ? ` · ${item.modifiers.map(modifier => modifier.name).join(', ')}` : ''}{item.cookingNotes ? ` · ${item.cookingNotes}` : ''}</li>)}</ul>
        <p>Request reference: <code>{draft.requestId}</code></p>
        <p>Keep this tab open until resolved. Cancel pending request checks for an existing order first; it only unlocks editing when the server confirms this request cannot create an order.</p>
        <div className="ro-pending-actions">
            <button className="btn" disabled={busy || !allowed} onClick={retry}>{busy ? 'Checking order…' : 'Retry same order'}</button>
            <button className="btn" disabled={busy || !allowed} onClick={cancel}>Cancel pending request</button>
        </div>
    </section>
}

/** Remount retained local forms/catalog state when its actor or location context changes. */
export default function RestaurantOrdersPage() {
    const { user, organization, activeMess } = useAuthStore()
    if (!user || !organization || !activeMess) return <div role="status">Select a location to view orders.</div>
    let token: string | null = null
    try { token = localStorage.getItem('messmaster-token') } catch { /* Credentials are checked before submission. */ }
    return <RestaurantOrdersWorkspace key={JSON.stringify([restaurantContextKey(), token])} />
}

function RestaurantOrdersWorkspace() {
    const { user, organization, activeMess } = useAuthStore()
    const messId = activeMess?.id
    const capabilities = useRestaurantCapabilities(messId)
    const canCreateOrder = capabilities.value?.canCreateOrder === true
    const [orderClient] = useState(() => new StaffOrderClient({
        scope: { userId: user!.id, organizationId: organization!.id, locationId: activeMess!.id },
        storage: () => sessionStorage, authority: currentOrderAuthority,
    }))
    const [pendingOrder, setPendingOrder] = useState(() => orderClient.read())
    useEffect(() => { orderClient.activate(); return () => orderClient.dispose() }, [orderClient])

    // State
    const [dishes, setDishes] = useState<DishRecord[]>([])
    const [tables, setTables] = useState<RestaurantTable[]>([])
    const [view, setView] = useState<'orders' | 'new'>('orders')
    const [filterStatus, setFilterStatus] = useState<string>('active')

    // New order state
    const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in')
    const [selectedTable, setSelectedTable] = useState<string>('')
    const [customerName, setCustomerName] = useState('')
    const [customerPhone, setCustomerPhone] = useState('')
    const [covers, setCovers] = useState(1)
    const [cart, setCart] = useState<CartItem[]>([])
    const [searchQuery, setSearchQuery] = useState('')
    const [activeCategory, setActiveCategory] = useState('All')
    const [notesItem, setNotesItem] = useState<string | null>(null)
    const [tempNotes, setTempNotes] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [customizeDish, setCustomizeDish] = useState<(DishForCustomize & { category: string }) | null>(null)
    const draftLocked = submitting || !!pendingOrder.draft || !!pendingOrder.error
    const canEditDraft = () => { const pending = orderClient.read(); return !orderClient.isBusy && !pending.draft && !pending.error }

    // Payment modal
    const [payingOrder, setPayingOrder] = useState<OrderData | null>(null)
    const [payMethod, setPayMethod] = useState('cash')
    const [tipAmount, setTipAmount] = useState(0)

    const loadOrders = useCallback((signal: AbortSignal) => restaurantApi.getOrders({ messId, status: filterStatus || undefined }, signal), [messId, filterStatus])
    const { data: orders, loading, unavailable, refresh: fetchOrders } = useRestaurantFeed<OrderData>(messId, filterStatus, loadOrders)
    const paymentAllowed = !!payingOrder && orders.some(order => order.id === payingOrder.id && order.allowed_transitions?.includes('paid'))

    const fetchDishes = useCallback(async () => {
        try {
            const data = await dishesApi.list()
            setDishes(data || [])
        } catch { /* ignore */ }
    }, [])

    const fetchTables = useCallback(async () => {
        if (!messId) return
        try {
            const data = await restaurantApi.getTables(messId)
            setTables(data.tables || [])


        } catch { /* ignore */ }
    }, [messId])

    useEffect(() => { void fetchDishes(); void fetchTables() }, [fetchDishes, fetchTables])


    // Categories
    const categories = useMemo(() => {
        const cats = ['All', ...new Set(dishes.map((d) => d.category).filter(Boolean))]
        return cats
    }, [dishes])

    // Filtered dishes
    const filteredDishes = useMemo(() => {
        let result = dishes
        if (activeCategory !== 'All') result = result.filter((d) => d.category === activeCategory)
        if (searchQuery) {
            const q = searchQuery.toLowerCase()
            result = result.filter((d) => d.name.toLowerCase().includes(q) || d.category?.toLowerCase().includes(q))
        }
        return result
    }, [dishes, activeCategory, searchQuery])

    // Cart functions
    const addToCart = async (dish: DishRecord) => {
        if (!canEditDraft()) return
        const authority = currentOrderAuthority()
        if (!authority) return
        // Check if dish has variants or modifiers — if so, open customization modal
        try {
            const [variants, modifiers] = await Promise.all([
                dishesApi.getVariants(dish.id),
                dishesApi.getModifiers(dish.id),
            ])
            if (!orderClient.isCurrent(authority) || !canEditDraft()) return
            if ((variants && variants.length > 0) || (modifiers && modifiers.length > 0)) {
                setCustomizeDish({
                    id: dish.id, name: dish.name, is_veg: dish.is_veg,
                    price: Number(dish.price || dish.est_cost_per_portion || 0),
                    category: dish.category,
                    variants, modifierGroups: modifiers,
                })
                return
            }
        } catch { /* fallback to simple add */ }
        if (!orderClient.isCurrent(authority) || !canEditDraft()) return

        // Simple dish — add directly
        setCart(prev => {
            const existing = prev.find(c => c.dishId === dish.id && !c.variantName)
            if (existing) {
                return prev.map(c => c.dishId === dish.id && !c.variantName ? { ...c, quantity: c.quantity + 1 } : c)
            }
            return [...prev, {
                dishId: dish.id, dishName: dish.name, category: dish.category,
                isVeg: dish.is_veg, quantity: 1, unitPrice: Number(dish.price || dish.est_cost_per_portion || 0),
                modifiers: [], cookingNotes: '',
            }]
        })
    }

    const handleCustomizedAdd = (item: CustomizedItem) => {
        if (!canEditDraft()) return
        setCart(prev => [...prev, {
            dishId: item.dishId, dishName: item.dishName, category: '',
            isVeg: false, variantName: item.variantName || undefined,
            quantity: item.quantity, unitPrice: item.unitPrice,
            modifiers: item.modifiers.map(m => ({
                groupId: m.groupId,
                optionId: m.optionId,
                name: m.name,
                price: m.priceDelta,
            })),
            cookingNotes: item.notes,
        }])
        setCustomizeDish(null)
    }

    const updateQuantity = (dishId: string, delta: number) => {
        if (!canEditDraft()) return
        setCart(prev => prev.map(c => {
            if (c.dishId === dishId) {
                const newQty = c.quantity + delta
                return newQty > 0 ? { ...c, quantity: newQty } : c
            }
            return c
        }).filter(c => c.quantity > 0))
    }

    const removeFromCart = (dishId: string) => {
        if (!canEditDraft()) return
        setCart(prev => prev.filter(c => c.dishId !== dishId))
    }

    const cartSubtotal = cart.reduce((sum, c) => sum + (c.unitPrice * c.quantity), 0)
    const cartTax = Math.round(cartSubtotal * 0.05 * 100) / 100
    const cartTotal = cartSubtotal + cartTax

    /** Only a verified receipt can clear the editable form and announce a kitchen dispatch. */
    const receiveOrder = (result: StaffOrderReceipt) => {
        toast.success(result.deduplicated ? `Recovered existing order ${result.order.orderNumber}. KOT #${result.kotNumber}` : `Order ${result.order.orderNumber} created! KOT #${result.kotNumber}`)
        setCart([]); setCustomerName(''); setCustomerPhone(''); setSelectedTable(''); setCovers(1)
        setView('orders'); fetchOrders(); fetchTables()
    }

    /** A fenced cancellation restores the original payload for deliberate edits. */
    const restoreEditableOrder = (draft: StaffOrderDraft) => {
        setOrderType(draft.orderType); setSelectedTable(draft.tableId ?? '')
        setCustomerName(draft.customerName ?? ''); setCustomerPhone(draft.customerPhone ?? ''); setCovers(draft.covers)
        setCart(draft.items.map(item => ({ ...item, category: '', isVeg: false, variantName: item.variantName ?? undefined, cookingNotes: item.cookingNotes ?? '' })))
        setView('new'); toast.success('Pending request canceled. Review and edit the order before submitting again.')
    }

    const editableOrderInput = (): StaffOrderInput => ({
        messId: messId ?? '', orderType, tableId: orderType === 'dine_in' ? selectedTable : null,
        customerName: customerName || null, customerPhone: customerPhone || null, covers,
        items: cart.map(item => ({ dishId: item.dishId, dishName: item.dishName, variantName: item.variantName || null,
            quantity: item.quantity, unitPrice: item.unitPrice, modifiers: item.modifiers, cookingNotes: item.cookingNotes || null })),
    })
    const saveLocalOrder = () => {
        if (!messId || !cart.length || (orderType === 'dine_in' && !selectedTable)) return
        try {
            orderClient.saveOffline(editableOrderInput()); setPendingOrder(orderClient.read())
            toast.success('Order saved in this tab. Reconnect and retry the saved request; nothing has been sent to the kitchen.')
        } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the draft. Keep this tab open.') }
    }

    /** Serialize first, then use the saved request for every retry and cancellation. */
    const resolveOrder = async (cancelPending = false) => {
        if (orderClient.isBusy || !canCreateOrder || !messId) return
        const stored = orderClient.read()
        if (stored.error) { setPendingOrder(stored); return }
        if (!stored.draft && (cancelPending || cart.length === 0)) { toast.error('Add items to the order'); return }
        if (!stored.draft && orderType === 'dine_in' && !selectedTable) { toast.error('Select a table'); return }
        const authority = currentOrderAuthority()
        if (!authority) return
        setSubmitting(true)
        try {
            const operation = cancelPending ? orderClient.cancel() : orderClient.submit(stored.draft ? undefined : editableOrderInput())
            setPendingOrder(orderClient.read()); setCustomizeDish(null); setNotesItem(null)
            const outcome = await operation
            if (!orderClient.isCurrent(authority)) return
            if ('result' in outcome) {
                if (outcome.result.canceled) restoreEditableOrder(outcome.draft)
                else receiveOrder(outcome.result.receipt)
            } else receiveOrder(outcome)
        } catch (error: unknown) {
            if (orderClient.isCurrent(authority) && !(error instanceof StaffOrderBusy) && !(error instanceof StaleStaffOrderAttempt)) {
                toast.error(error instanceof StaffOrderInputError || error instanceof StaffOrderResponseError ? error.message : 'Order result is unconfirmed. Retry the same order or cancel the pending request to check its outcome.')
            }
        } finally {
            if (orderClient.isCurrent(authority)) { setSubmitting(false); setPendingOrder(orderClient.read()) }
        }
    }

    const handleSubmitOrder = () => resolveOrder()
    const pendingPanel = <PendingStaffOrderPanel pending={pendingOrder} busy={submitting} allowed={canCreateOrder && !capabilities.unavailable}
        retry={() => { void resolveOrder() }} cancel={() => { void resolveOrder(true) }} recheck={() => setPendingOrder(orderClient.read())} />

    // Order actions — refetch both orders and tables after any status change
    const handleOrderActionSuccess = () => {
        fetchOrders()
        fetchTables()
    }

    const handlePayment = async () => {
        if (!payingOrder || !paymentAllowed) { toast.error('Payment is not permitted in the current order state'); return }
        try {
            await restaurantApi.recordPayment(payingOrder.id, {
                method: payMethod, tipAmount, expectedTotal: payingOrder.total_amount,
            })
            toast.success('Payment recorded!')
            setPayingOrder(null)
            setTipAmount(0)
            fetchOrders()
            fetchTables()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const availableTables = tables.filter((t) => t.status === 'available')

    if (unavailable || capabilities.unavailable) return <>{pendingPanel}<div role="alert">Orders or permissions could not be verified. <button onClick={() => { fetchOrders(); capabilities.refresh() }}>Retry</button>{cart.length > 0 && !draftLocked && <button onClick={saveLocalOrder}>Save order locally for reconnection</button>}<p>Local drafts are not accepted orders. Reconnect and verify access before retrying; prices and availability are checked by the server.</p></div></>

    // ============ RENDER ============

    return (
        <div className="ro-page">
            {/* Header */}
            <div className="ro-header">
                <div className="ro-header-left">
                    <h1><ShoppingBag size={24} /> Orders</h1>
                    <span className="ro-header-outlet">{activeMess?.name || 'All Outlets'}</span>
                    <RestaurantFeedStatus loading={loading} unavailable={unavailable} />
                </div>
                <div className="ro-header-actions">
                    <button className={`btn ro-view-btn ${view === 'orders' ? 'active' : ''}`} onClick={() => setView('orders')}>
                        <Receipt size={16} /> All Orders
                    </button>
                    <button className={`btn ro-view-btn new ${view === 'new' ? 'active' : ''}`} disabled={!canCreateOrder || draftLocked} onClick={() => setView('new')}>
                        <Plus size={16} /> New Order
                    </button>
                </div>
            </div>
            {pendingPanel}

            {/* ============ ORDER LIST VIEW ============ */}
            {view === 'orders' && (
                <div className="ro-orders-view">
                    {/* Filters */}
                    <div className="ro-filters">
                        {['pending', 'confirmed', 'active', 'billed', 'paid', 'cancelled', ''].map(s => (
                            <button key={s || 'all'} className={`ro-filter-chip ${filterStatus === s ? 'active' : ''}`}
                                onClick={() => setFilterStatus(s)}>
                                {s === '' ? 'All' : s === 'pending' ? '⏳ Pending' : s === 'confirmed' ? '✅ Confirmed' : s === 'active' ? '🔥 Active' : s === 'billed' ? '📋 Billed' : s === 'paid' ? '✅ Paid' : '❌ Cancelled'}
                            </button>
                        ))}
                    </div>

                    {/* Order cards */}
                    {loading ? (
                        <div className="ro-loading">Loading orders...</div>
                    ) : orders.length === 0 ? (
                        <div className="ro-empty">
                            <ShoppingBag size={48} style={{ color: '#E0E0E0' }} />
                            <p>No orders found</p>
                            <button className="btn ro-new-order-btn" disabled={!canCreateOrder || draftLocked} onClick={() => setView('new')}>
                                <Plus size={16} /> Create First Order
                            </button>
                        </div>
                    ) : (
                        <div className="ro-orders-grid">
                            {orders.map(order => (
                                <div key={order.id} className={`ro-order-card ${order.status}`}>
                                    <div className="ro-order-top">
                                        <div className="ro-order-num">
                                            <strong>{order.order_number}</strong>
                                            <span className={`ro-order-type-badge ${order.order_type}`}>
                                                {order.order_type === 'dine_in' ? '🍽️ Dine-in' :
                                                    order.order_type === 'takeaway' ? '📦 Takeaway' : '🚚 Delivery'}
                                            </span>
                                        </div>
                                        <OrderStatusBadge status={order.status} size="sm" />
                                    </div>

                                    <div className="ro-order-meta">
                                        {order.restaurant_tables && (
                                            <span><Armchair size={13} /> {order.restaurant_tables.table_number}</span>
                                        )}
                                        {order.customer_name && <span><Users size={13} /> {order.customer_name}</span>}
                                        <span><Clock size={13} /> {new Date(order.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                                    </div>

                                    <div className="ro-order-total">
                                        <span>Total</span>
                                        <strong>₹{(order.total_amount || 0).toLocaleString()}</strong>
                                    </div>

                                    <div className="ro-order-actions">
                                        <OrderActionButtons
                                            orderId={order.id}
                                            orderNumber={order.order_number}
                                            currentStatus={order.status}
                                            allowedTransitions={order.allowed_transitions}
                                            onSuccess={handleOrderActionSuccess}
                                            compact={true}
                                            onPaymentClick={() => { setPayingOrder(order); setPayMethod('cash'); setTipAmount(0); }}
                                        />
                                        <ThermalJobButton orderId={order.id} kind="kot" />
                                        {['billed', 'paid', 'completed'].includes(order.status) && <ThermalJobButton orderId={order.id} kind="receipt" />}
                                        <DownloadReceiptButton
                                            orderId={order.id}
                                            orderNumber={order.order_number}
                                            currentStatus={order.status}
                                            compact={true}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ============ NEW ORDER VIEW ============ */}
            {view === 'new' && canCreateOrder && !draftLocked && (
                <div className="ro-new-order">
                    {/* Left: Menu */}
                    <div className="ro-menu-panel">
                        {/* Order type tabs */}
                        <div className="ro-type-tabs">
                            {[
                                { type: 'dine_in' as const, label: 'Dine-in', icon: UtensilsCrossed },
                                { type: 'takeaway' as const, label: 'Takeaway', icon: ShoppingCart },
                                { type: 'delivery' as const, label: 'Delivery', icon: Truck },
                            ].map(t => (
                                <button key={t.type} className={`ro-type-tab ${orderType === t.type ? 'active' : ''}`}
                                    onClick={() => setOrderType(t.type)}>
                                    <t.icon size={16} /> {t.label}
                                </button>
                            ))}
                        </div>

                        {/* Table selector for dine-in */}
                        {orderType === 'dine_in' && (
                            <div className="ro-table-select">
                                <label>Table</label>
                                <select value={selectedTable} onChange={e => setSelectedTable(e.target.value)} className="input ro-select">
                                    <option value="">Select table...</option>
                                    {availableTables.map((t) => (
                                        <option key={t.id} value={t.id}>{t.table_number} ({t.capacity} seats)</option>
                                    ))}
                                </select>
                                <div className="ro-covers">
                                    <label>Covers</label>
                                    <div className="ro-covers-ctrl">
                                        <button onClick={() => setCovers(Math.max(1, covers - 1))}><Minus size={14} /></button>
                                        <span>{covers}</span>
                                        <button onClick={() => setCovers(covers + 1)}><Plus size={14} /></button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Customer info for takeaway/delivery */}
                        {orderType !== 'dine_in' && (
                            <div className="ro-customer-row">
                                <input className="input" placeholder="Customer name" value={customerName}
                                    onChange={e => setCustomerName(e.target.value)} />
                                <input className="input" placeholder="Phone" value={customerPhone}
                                    onChange={e => setCustomerPhone(e.target.value)} />
                            </div>
                        )}

                        {/* Search */}
                        <div className="ro-search-bar">
                            <Search size={16} />
                            <input placeholder="Search menu..." value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)} />
                            {searchQuery && <button onClick={() => setSearchQuery('')}><X size={14} /></button>}
                        </div>

                        {/* Categories */}
                        <div className="ro-categories">
                            {categories.map(cat => (
                                <button key={cat} className={`ro-cat-chip ${activeCategory === cat ? 'active' : ''}`}
                                    onClick={() => setActiveCategory(cat)}>{cat}</button>
                            ))}
                        </div>

                        {/* Dishes grid */}
                        <div className="ro-dishes-grid">
                            {filteredDishes.map((dish: DishRecord) => {
                                const inCart = cart.find(c => c.dishId === dish.id)
                                return (
                                    <div key={dish.id} className={`ro-dish-card ${inCart ? 'in-cart' : ''}`} onClick={() => addToCart(dish)}>
                                        <div className="ro-dish-info">
                                            <span className={`ro-veg-badge ${dish.is_veg ? 'veg' : 'non-veg'}`}>
                                                {dish.is_veg ? '●' : '●'}
                                            </span>
                                            <span className="ro-dish-name">{dish.name}</span>
                                            <span className="ro-dish-cat">{dish.category}</span>
                                        </div>
                                        <div className="ro-dish-bottom">
                                            <span className="ro-dish-price">₹{dish.price}</span>
                                            {inCart && <span className="ro-dish-qty">{inCart.quantity}×</span>}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Right: Cart */}
                    <div className="ro-cart-panel">
                        <div className="ro-cart-header">
                            <h3><ShoppingCart size={18} /> Order Cart</h3>
                            <span className="ro-cart-count">{cart.length} items</span>
                        </div>

                        {cart.length === 0 ? (
                            <div className="ro-cart-empty">
                                <ShoppingCart size={36} style={{ color: '#E0E0E0' }} />
                                <p>Tap dishes to add</p>
                            </div>
                        ) : (
                            <>
                                <div className="ro-cart-items">
                                    {cart.map(item => (
                                        <div key={`${item.dishId}-${item.variantName || 'base'}`} className="ro-cart-item">
                                            <div className="ro-cart-item-top">
                                                <span className={`ro-veg-badge small ${item.isVeg ? 'veg' : 'non-veg'}`}>●</span>
                                                <span className="ro-cart-item-name">
                                                    {item.dishName}
                                                    {item.variantName && <span style={{ fontWeight: 500, color: '#888', fontSize: '0.75rem' }}> — {item.variantName}</span>}
                                                </span>
                                                <button className="ro-cart-remove" onClick={() => removeFromCart(item.dishId)}>
                                                    <Trash2 size={13} />
                                                </button>
                                            </div>
                                            {item.modifiers.length > 0 && (
                                                <div style={{ fontSize: '0.6875rem', color: '#888', marginBottom: 6, paddingLeft: 20 }}>
                                                    {item.modifiers.map(m => m.name + (m.price > 0 ? ` +₹${m.price}` : '')).join(', ')}
                                                </div>
                                            )}
                                            <div className="ro-cart-item-bottom">
                                                <div className="ro-qty-ctrl">
                                                    <button onClick={() => updateQuantity(item.dishId, -1)}><Minus size={12} /></button>
                                                    <span>{item.quantity}</span>
                                                    <button onClick={() => updateQuantity(item.dishId, 1)}><Plus size={12} /></button>
                                                </div>
                                                <span className="ro-cart-item-price">₹{(item.unitPrice * item.quantity).toLocaleString()}</span>
                                            </div>
                                            {item.cookingNotes && (
                                                <div className="ro-cart-notes">📝 {item.cookingNotes}</div>
                                            )}
                                            <button className="ro-notes-btn" onClick={() => { setNotesItem(item.dishId); setTempNotes(item.cookingNotes); }}>
                                                <MessageSquare size={11} /> {item.cookingNotes ? 'Edit note' : 'Add note'}
                                            </button>
                                        </div>
                                    ))}
                                </div>

                                {/* Bill summary */}
                                <div className="ro-cart-summary">
                                    <div className="ro-summary-line"><span>Subtotal</span><span>₹{cartSubtotal.toLocaleString()}</span></div>
                                    <div className="ro-summary-line"><span>GST (5%)</span><span>₹{cartTax.toLocaleString()}</span></div>
                                    <div className="ro-summary-line total"><span>Total</span><span>₹{cartTotal.toLocaleString()}</span></div>
                                </div>

                                <button className="btn" disabled={draftLocked || cart.length === 0} onClick={saveLocalOrder}>Save draft in this tab</button>
                                <button className="btn ro-submit-btn" onClick={handleSubmitOrder} disabled={submitting || cart.length === 0}>
                                    {submitting ? <div className="spinner" /> : <><Send size={16} /> Place Order & Send to Kitchen</>}
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ============ PAYMENT MODAL ============ */}
            {payingOrder && paymentAllowed && (
                <div className="ro-modal-overlay" onClick={() => setPayingOrder(null)}>
                    <div className="ro-modal" onClick={e => e.stopPropagation()}>
                        <h3>Collect Payment — {payingOrder.order_number}</h3>
                        <RestaurantPaymentTotal billTotal={Number(payingOrder.total_amount || 0)} tipAmount={tipAmount} />

                        <div className="ro-pay-methods">
                            {[
                                { key: 'cash', label: 'Cash', icon: Banknote },
                                { key: 'card', label: 'Card', icon: CreditCard },
                                { key: 'upi', label: 'UPI', icon: Smartphone },
                            ].map(m => (
                                <button key={m.key} className={`ro-pay-method-btn ${payMethod === m.key ? 'active' : ''}`}
                                    onClick={() => setPayMethod(m.key)}>
                                    <m.icon size={20} /> {m.label}
                                </button>
                            ))}
                        </div>

                        <div className="form-group" style={{ marginTop: 16 }}>
                            <label className="label">Tip Amount</label>
                            <input type="number" className="input" placeholder="0" value={tipAmount || ''}
                                onChange={e => setTipAmount(Number(e.target.value))} />
                        </div>

                        <div className="ro-modal-actions">
                            <button className="btn" onClick={() => setPayingOrder(null)}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handlePayment}>
                                <Check size={16} /> Confirm Payment
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ============ COOKING NOTES MODAL ============ */}
            {notesItem && !draftLocked && (
                <div className="ro-modal-overlay" onClick={() => setNotesItem(null)}>
                    <div className="ro-modal small" onClick={e => e.stopPropagation()}>
                        <h3>Cooking Notes</h3>
                        <textarea className="input" rows={3} placeholder="No onion, extra spicy, well done..."
                            value={tempNotes} onChange={e => setTempNotes(e.target.value)} />
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={() => setNotesItem(null)}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={() => {
                                if (!canEditDraft()) return
                                setCart(prev => prev.map(c => c.dishId === notesItem ? { ...c, cookingNotes: tempNotes } : c))
                                setNotesItem(null)
                            }}>
                                <Check size={16} /> Save
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .ro-page { padding: 24px 28px; max-width: 1500px; margin: 0 auto; }
                .ro-pending-order { padding: 20px; margin-bottom: 20px; border: 1px solid #e4b953; border-radius: 12px; background: var(--color-bg-card); }
                .ro-pending-order h2 { font-size: 1.125rem; margin-bottom: 10px; }
                .ro-pending-order p, .ro-pending-order ul { margin: 10px 0; }
                .ro-pending-order ul { padding-left: 24px; }
                .ro-pending-order code { overflow-wrap: anywhere; }
                .ro-pending-actions { display: flex; flex-wrap: wrap; gap: 12px; }

                .ro-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
                .ro-header-left { display: flex; align-items: center; gap: 16px; }
                .ro-header-left h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; }
                .ro-header-outlet { font-size: 0.8125rem; color: var(--color-text-muted); background: var(--color-bg-elevated); padding: 4px 12px; border-radius: 20px; font-weight: 600; }
                .ro-header-actions { display: flex; gap: 8px; }
                .ro-view-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; background: var(--color-bg-elevated); border: 1px solid var(--color-border-light); cursor: pointer; color: var(--color-text-secondary); font-family: inherit; transition: all 0.2s; }
                .ro-view-btn.active { background: var(--color-bg-card); border-color: var(--color-border); color: var(--color-text); box-shadow: var(--shadow-card); }
                .ro-view-btn.new.active { background: #D32F2F; color: white; border-color: #D32F2F; }

                /* Filters */
                .ro-filters { display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap; }
                .ro-filter-chip { padding: 6px 14px; border-radius: 20px; font-size: 0.8125rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); transition: all 0.2s; }
                .ro-filter-chip.active { background: var(--color-bg-card); border-color: #D32F2F; color: #D32F2F; }

                /* Order cards */
                .ro-orders-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
                .ro-order-card { background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); padding: 18px; transition: all 0.2s; }
                .ro-order-card:hover { box-shadow: var(--shadow-card); }
                .ro-order-card.pending { border-left: 4px solid #FF9800; background: #FFFBF0; animation: pendingPulse 2s infinite; }
                .ro-order-card.confirmed { border-left: 4px solid #1565C0; }
                .ro-order-card.active { border-left: 4px solid #D32F2F; }
                .ro-order-card.billed { border-left: 4px solid #FF9800; }
                .ro-order-card.paid { border-left: 4px solid #4CAF50; opacity: 0.8; }
                .ro-order-card.cancelled, .ro-order-card.rejected { border-left: 4px solid #9E9E9E; opacity: 0.5; }
                @keyframes pendingPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(255,152,0,0.15); } 50% { box-shadow: 0 0 0 6px rgba(255,152,0,0.08); } }

                .ro-order-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
                .ro-order-num { display: flex; align-items: center; gap: 10px; }
                .ro-order-num strong { font-size: 1rem; font-weight: 800; }
                .ro-order-type-badge { font-size: 0.6875rem; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: var(--color-bg-elevated); }
                .ro-status-badge { font-size: 0.6875rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
                .ro-status-badge.pending { background: #FFF3E0; color: #E65100; }
                .ro-status-badge.confirmed { background: #E3F2FD; color: #1565C0; }
                .ro-status-badge.active { background: #FFEBEE; color: #D32F2F; }
                .ro-status-badge.billed { background: #FFF3E0; color: #E65100; }
                .ro-status-badge.paid { background: #E8F5E9; color: #2E7D32; }
                .ro-status-badge.cancelled, .ro-status-badge.rejected { background: #F5F5F5; color: #757575; }

                .ro-order-meta { display: flex; gap: 14px; font-size: 0.8125rem; color: var(--color-text-muted); margin-bottom: 12px; }
                .ro-order-meta span { display: flex; align-items: center; gap: 4px; }
                .ro-order-total { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-top: 1px solid var(--color-border-light); margin-bottom: 10px; }
                .ro-order-total span { font-size: 0.8125rem; color: var(--color-text-muted); }
                .ro-order-total strong { font-size: 1.125rem; font-weight: 800; }

                .ro-order-actions { display: flex; gap: 8px; }
                .ro-order-actions .btn { font-size: 0.75rem; padding: 6px 12px; display: flex; align-items: center; gap: 4px; border-radius: 8px; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; font-weight: 600; }
                .ro-pay-btn { background: #E8F5E9 !important; color: #2E7D32 !important; border-color: #C8E6C9 !important; }
                .ro-cancel-btn { color: #D32F2F !important; }
                .ro-confirm-order-btn { background: #E8F5E9 !important; color: #2E7D32 !important; border-color: #C8E6C9 !important; font-weight: 700 !important; }
                .ro-reject-order-btn { background: #FFEBEE !important; color: #D32F2F !important; border-color: #FFCDD2 !important; }

                .ro-empty { display: flex; flex-direction: column; align-items: center; padding: 60px 20px; gap: 12px; text-align: center; }
                .ro-empty p { font-weight: 600; color: var(--color-text-muted); }
                .ro-new-order-btn { display: flex; align-items: center; gap: 6px; background: #D32F2F; color: white; border: none; padding: 10px 20px; border-radius: 10px; font-weight: 600; cursor: pointer; font-family: inherit; }
                .ro-loading { text-align: center; padding: 60px; color: var(--color-text-muted); }

                /* === NEW ORDER === */
                .ro-new-order { display: flex; gap: 20px; height: calc(100vh - 140px); }
                .ro-menu-panel { flex: 1; display: flex; flex-direction: column; gap: 12px; overflow: hidden; }
                .ro-cart-panel { width: 360px; min-width: 360px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); display: flex; flex-direction: column; overflow: hidden; }

                .ro-type-tabs { display: flex; gap: 6px; }
                .ro-type-tab { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; color: var(--color-text-secondary); transition: all 0.2s; }
                .ro-type-tab.active { background: #D32F2F; color: white; border-color: #D32F2F; }

                .ro-table-select { display: flex; gap: 12px; align-items: end; }
                .ro-table-select label { font-size: 0.75rem; font-weight: 600; color: var(--color-text-muted); margin-bottom: 4px; }
                .ro-select { padding: 8px 12px; border-radius: 8px; font-size: 0.8125rem; min-width: 200px; }
                .ro-covers { display: flex; flex-direction: column; }
                .ro-covers-ctrl { display: flex; align-items: center; gap: 8px; }
                .ro-covers-ctrl button { width: 28px; height: 28px; border-radius: 6px; border: 1px solid var(--color-border); background: var(--color-bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; }
                .ro-covers-ctrl span { font-weight: 700; min-width: 20px; text-align: center; }

                .ro-customer-row { display: flex; gap: 10px; }
                .ro-customer-row .input { flex: 1; padding: 8px 12px; font-size: 0.8125rem; }

                .ro-search-bar { display: flex; align-items: center; gap: 8px; padding: 8px 14px; background: var(--color-bg-elevated); border: 1px solid var(--color-border-light); border-radius: 10px; }
                .ro-search-bar input { flex: 1; border: none; background: none; outline: none; font-size: 0.875rem; font-family: inherit; }
                .ro-search-bar button { background: none; border: none; cursor: pointer; color: var(--color-text-muted); padding: 0; }

                .ro-categories { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
                .ro-cat-chip { padding: 5px 14px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; white-space: nowrap; font-family: inherit; color: var(--color-text-secondary); transition: all 0.2s; }
                .ro-cat-chip.active { background: #FBE9E7; color: #D32F2F; border-color: #FFCDD2; }

                .ro-dishes-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; overflow-y: auto; flex: 1; padding-right: 4px; }
                .ro-dish-card { padding: 14px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); cursor: pointer; transition: all 0.15s; display: flex; flex-direction: column; justify-content: space-between; min-height: 90px; }
                .ro-dish-card:hover { border-color: #FFCDD2; transform: translateY(-1px); }
                .ro-dish-card.in-cart { border-color: #D32F2F; background: #FFF8F8; }
                .ro-dish-info { display: flex; flex-direction: column; gap: 3px; }
                .ro-veg-badge { font-size: 0.625rem; width: 14px; height: 14px; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; }
                .ro-veg-badge.veg { color: #2E7D32; border: 1.5px solid #2E7D32; }
                .ro-veg-badge.non-veg { color: #D32F2F; border: 1.5px solid #D32F2F; }
                .ro-veg-badge.small { width: 12px; height: 12px; font-size: 0.5rem; }
                .ro-dish-name { font-size: 0.8125rem; font-weight: 700; line-height: 1.3; }
                .ro-dish-cat { font-size: 0.6875rem; color: var(--color-text-muted); }
                .ro-dish-bottom { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
                .ro-dish-price { font-size: 0.875rem; font-weight: 800; color: #D32F2F; }
                .ro-dish-qty { font-size: 0.75rem; font-weight: 700; background: #D32F2F; color: white; padding: 2px 8px; border-radius: 10px; }

                /* Cart */
                .ro-cart-header { display: flex; justify-content: space-between; align-items: center; padding: 18px 18px 14px; border-bottom: 1px solid var(--color-border-light); }
                .ro-cart-header h3 { font-size: 1rem; font-weight: 700; display: flex; align-items: center; gap: 8px; }
                .ro-cart-count { font-size: 0.75rem; font-weight: 600; color: var(--color-text-muted); background: var(--color-bg-elevated); padding: 2px 10px; border-radius: 10px; }
                .ro-cart-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 1; gap: 8px; }
                .ro-cart-empty p { font-size: 0.875rem; color: var(--color-text-muted); font-weight: 500; }

                .ro-cart-items { flex: 1; overflow-y: auto; padding: 12px 18px; display: flex; flex-direction: column; gap: 10px; }
                .ro-cart-item { padding: 10px; background: var(--color-bg-elevated); border-radius: var(--radius-md); }
                .ro-cart-item-top { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
                .ro-cart-item-name { flex: 1; font-size: 0.8125rem; font-weight: 600; }
                .ro-cart-remove { background: none; border: none; color: #D32F2F; cursor: pointer; padding: 2px; }
                .ro-cart-item-bottom { display: flex; justify-content: space-between; align-items: center; }
                .ro-qty-ctrl { display: flex; align-items: center; gap: 6px; background: var(--color-bg-card); border-radius: 8px; padding: 2px; }
                .ro-qty-ctrl button { width: 26px; height: 26px; border-radius: 6px; border: none; background: var(--color-bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; font-family: inherit; }
                .ro-qty-ctrl span { font-weight: 700; min-width: 20px; text-align: center; font-size: 0.875rem; }
                .ro-cart-item-price { font-weight: 700; font-size: 0.875rem; }
                .ro-cart-notes { font-size: 0.6875rem; color: var(--color-text-muted); margin-top: 6px; padding: 4px 8px; background: var(--color-bg-card); border-radius: 4px; }
                .ro-notes-btn { font-size: 0.6875rem; color: #1565C0; background: none; border: none; cursor: pointer; display: flex; align-items: center; gap: 4px; margin-top: 4px; font-family: inherit; font-weight: 600; }

                .ro-cart-summary { padding: 14px 18px; border-top: 1px solid var(--color-border-light); display: flex; flex-direction: column; gap: 6px; }
                .ro-summary-line { display: flex; justify-content: space-between; font-size: 0.8125rem; color: var(--color-text-secondary); }
                .ro-summary-line.total { font-size: 1rem; font-weight: 800; color: var(--color-text); padding-top: 8px; border-top: 1px solid var(--color-border-light); margin-top: 4px; }

                .ro-submit-btn { margin: 12px 18px 18px; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 14px; background: linear-gradient(135deg, #C62828, #EF5350); color: white; border: none; border-radius: var(--radius-md); font-weight: 700; font-size: 0.9375rem; cursor: pointer; font-family: inherit; transition: all 0.2s; }
                .ro-submit-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 16px rgba(211, 47, 47, 0.3); }
                .ro-submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }

                /* Modal */
                .ro-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
                .ro-modal { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: 28px; width: 420px; max-width: 90vw; }
                .ro-modal.small { width: 360px; }
                .ro-modal h3 { font-size: 1.125rem; font-weight: 700; margin-bottom: 16px; }
                .ro-pay-total { font-size: 2rem; font-weight: 800; text-align: center; padding: 16px 0; color: #2E7D32; }
                .ro-pay-methods { display: flex; gap: 8px; }
                .ro-pay-method-btn { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px; border-radius: 10px; border: 2px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; font-family: inherit; font-weight: 600; font-size: 0.8125rem; transition: all 0.2s; color: var(--color-text-secondary); }
                .ro-pay-method-btn.active { border-color: #2E7D32; color: #2E7D32; background: #E8F5E9; }
                .ro-modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
                .ro-modal-actions .btn { padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-family: inherit; border: 1px solid var(--color-border); background: var(--color-bg-elevated); font-size: 0.875rem; }
                .ro-confirm-pay { background: #2E7D32 !important; color: white !important; border-color: #2E7D32 !important; display: flex; align-items: center; gap: 6px; }

                @media (max-width: 1024px) {
                    .ro-new-order { flex-direction: column; height: auto; }
                    .ro-cart-panel { width: 100%; min-width: 100%; max-height: 400px; }
                }
            `}</style>

            {/* Dish Customization Modal */}
            {customizeDish && !draftLocked && (
                <DishCustomizationModal
                    dish={customizeDish}
                    onAdd={handleCustomizedAdd}
                    onClose={() => setCustomizeDish(null)}
                    mode="desktop"
                />
            )}
        </div>
    )
}
