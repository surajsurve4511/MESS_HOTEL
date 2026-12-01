import type { PublicDish } from '@/types/operations'
import React, { useState, useCallback, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import toast, { Toaster } from 'react-hot-toast'
import { useOrderTracking } from '@/hooks/useRealtime'
import { GUEST_API_BASE } from '@/hooks/guestOrderClient'
import { useQRSession } from '@/hooks/useQRSession'
import type { QRPersistedOrder } from '@/hooks/useQRSession'
import DishCustomizationModal from '@/components/restaurant/DishCustomizationModal'
import DishARPreview from '@/features/ar/DishARPreview'
import type { CustomizedItem } from '@/components/restaurant/DishCustomizationModal'
import {
     ChevronLeft, Plus, Minus, Coffee, Utensils,
    Info, ChevronRight, ChevronDown, X
} from 'lucide-react'

// ── Tracking status config ──
const TRACKING_STATES: Record<string, { emoji: string; label: string; sub: string; progress: number; barColor: string }> = {
    pending:         { emoji: '⏳', label: 'Waiting for confirmation...', sub: 'Staff will review your order shortly.', progress: 20, barColor: '#FF9800' },
    confirmed:       { emoji: '✅', label: 'Order confirmed!',            sub: 'Kitchen has been notified.',           progress: 40, barColor: '#43A047' },
    preparing:       { emoji: '👨‍🍳', label: 'Your food is being prepared...', sub: 'The kitchen is working on it.',    progress: 60, barColor: '#43A047' },
    partially_ready: { emoji: '🔔', label: 'Some items are ready!',       sub: 'Rest are on the way.',                progress: 70, barColor: '#43A047' },
    ready:           { emoji: '🎉', label: 'Your food is ready!',         sub: 'Waiter is on the way to your table.',  progress: 85, barColor: '#2E7D32' },
    served:          { emoji: '✨', label: 'Enjoy your meal!',            sub: 'Bon appétit 🍽️',                       progress: 100, barColor: '#2E7D32' },
    paid:            { emoji: '✅', label: 'Payment recorded', sub: 'Thank you for dining with us.', progress: 100, barColor: '#2E7D32' },
    completed:       { emoji: '✅', label: 'Order completed', sub: 'Thank you for dining with us.', progress: 100, barColor: '#2E7D32' },
    billed:          { emoji: '🧾', label: 'Bill ready', sub: 'Please settle with staff.', progress: 100, barColor: '#2E7D32' },
    bill_requested:  { emoji: '🧾', label: 'Bill requested', sub: 'Staff will bring your bill.', progress: 100, barColor: '#2E7D32' },
    rejected:        { emoji: '❌', label: 'Order was not accepted.',     sub: 'Please call your waiter or try again.', progress: 0, barColor: '#D32F2F' },
}

// ── Status badge for collapsed orders ──
const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
    pending:         { bg: '#FFF3E0', color: '#E65100', label: 'Pending' },
    confirmed:       { bg: '#E3F2FD', color: '#1565C0', label: 'Confirmed' },
    preparing:       { bg: '#FFF3E0', color: '#E65100', label: 'Preparing' },
    partially_ready: { bg: '#FFF8E1', color: '#F57C00', label: 'Partial' },
    ready:           { bg: '#E8F5E9', color: '#2E7D32', label: 'Ready' },
    served:          { bg: '#E8F5E9', color: '#2E7D32', label: 'Served' },
    completed:       { bg: '#F5F5F5', color: '#757575', label: 'Done' },
    cancelled:       { bg: '#FFEBEE', color: '#C62828', label: 'Cancelled' },
    rejected:        { bg: '#FFEBEE', color: '#C62828', label: 'Rejected' },
    paid:            { bg: '#E8F5E9', color: '#2E7D32', label: 'Paid' },
    billed:          { bg: '#FFF3E0', color: '#E65100', label: 'Billed' },
}

// ── Expanded live-tracking card for the active order ──
function OrderTrackingCard({ order, tableNumber, sessionToken, onStatusChange }: {
    order: QRPersistedOrder
    sessionToken: string | null
    tableNumber: string
    onStatusChange: (status: string) => void
}) {
    const { orderStatus, etaMins, unavailable } = useOrderTracking(order.orderId, sessionToken)
    const [showFeedback, setShowFeedback] = useState(false)
    const [feedbackRating, setFeedbackRating] = useState(0)
    const [feedbackSent, setFeedbackSent] = useState(false)
    const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const currentStatus = orderStatus || order.status || 'pending'
    const config = TRACKING_STATES[currentStatus] || TRACKING_STATES.pending
    const isRejected = currentStatus === 'rejected'
    const isServed = ['served', 'bill_requested', 'billed', 'paid', 'completed'].includes(currentStatus)

    // Propagate status changes up to session storage
    useEffect(() => {
        if (orderStatus && orderStatus !== order.status) {
            onStatusChange(orderStatus)
        }
    }, [orderStatus, order.status, onStatusChange])

    // Toast on meaningful transitions
    const lastToastedRef = useRef(order.status)
    useEffect(() => {
        if (currentStatus === lastToastedRef.current) return
        lastToastedRef.current = currentStatus
        if (currentStatus === 'confirmed') toast.success('Your order has been confirmed!')
        else if (currentStatus === 'ready') toast('🎉 Your food is ready!', { duration: 5000 })
        else if (currentStatus === 'rejected') toast.error('Order was not accepted. Please speak to staff.')
    }, [currentStatus])

    // Show feedback 30s after served
    useEffect(() => {
        if (isServed && !feedbackSent) {
            feedbackTimerRef.current = setTimeout(() => setShowFeedback(true), 30000)
            const autoHide = setTimeout(() => setShowFeedback(false), 150000)
            return () => { clearTimeout(feedbackTimerRef.current!); clearTimeout(autoHide) }
        }
    }, [isServed, feedbackSent])

    const submitFeedback = async () => {
        if (feedbackRating === 0) return
        if (!sessionToken) { toast.error('Please scan the QR code again before sending feedback.'); return }
        try {
            const apiUrl = GUEST_API_BASE
            const response = await fetch(`${apiUrl}/public/restaurant/feedback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
                body: JSON.stringify({ orderId: order.orderId, rating: feedbackRating }),
            })
            if (!response.ok) throw new Error('Feedback unavailable')
        } catch { toast.error('Feedback could not be saved. Please try again.'); return }
        setFeedbackSent(true)
        setShowFeedback(false)
        toast.success('Thank you for your feedback! 🙏')
    }

    return (
        <div style={{ background: '#fff', borderRadius: 16, padding: 20, boxShadow: '0 4px 15px rgba(0,0,0,0.05)', border: '1px solid #eee' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <span style={{ fontSize: '1.5rem' }}>{config.emoji}</span>
                <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9375rem' }}>{order.orderNumber}</div>
                    <div style={{ fontSize: '0.75rem', color: '#888' }}>Table {tableNumber} · ₹{order.total}</div>
                </div>
                <span style={{ fontSize: '0.625rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#43A047', background: '#E8F5E9', padding: '3px 8px', borderRadius: 6 }}>Latest</span>
            </div>

            {etaMins && currentStatus === 'preparing' && (
                <div style={{ background: '#e3f2fd', padding: '12px 16px', borderRadius: 12, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ fontSize: '1.5rem' }}>⏱️</div>
                    <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1565c0', textTransform: 'uppercase' }}>Smart ETA</div>
                        <div style={{ fontSize: '0.875rem', color: '#0d47a1', fontWeight: 600 }}>~{etaMins} mins until ready</div>
                    </div>
                </div>
            )}

            {unavailable && <div role="status" style={{ marginBottom: 12 }}>Live status is unavailable. Last known status is shown; please speak to staff.</div>}

            {!isRejected && (
                <div style={{ height: 6, background: '#eee', borderRadius: 3, marginBottom: 16, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${config.progress}%`, background: config.barColor, transition: 'width 0.5s ease' }} />
                </div>
            )}

            <div style={{ color: isRejected ? '#C62828' : '#333', fontWeight: 700, textAlign: 'center', marginBottom: 4 }}>
                {config.label}
            </div>
            <div style={{ fontSize: '0.8125rem', color: '#888', textAlign: 'center' }}>
                {config.sub}
            </div>

            {showFeedback && !feedbackSent && (
                <div style={{ padding: 12, background: '#f9f9f9', borderRadius: 12, textAlign: 'center', marginTop: 16 }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: 8 }}>How was your experience? ⭐</div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 4 }}>
                        {[1, 2, 3, 4, 5].map(n => (
                            <button key={n} onClick={() => setFeedbackRating(n)} style={{
                                background: 'none', border: 'none', cursor: 'pointer', padding: 4,
                                color: n <= feedbackRating ? '#F59E0B' : '#D1D5DB', fontSize: '1.5rem', transition: 'all 0.15s',
                                transform: n <= feedbackRating ? 'scale(1.15)' : 'scale(1)',
                            }}>★</button>
                        ))}
                    </div>
                    {feedbackRating > 0 && (
                        <button onClick={submitFeedback} style={{ marginTop: 10, padding: '6px 20px', background: '#333', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.8125rem', fontWeight: 600 }}>Submit</button>
                    )}
                </div>
            )}
        </div>
    )
}

// ── Collapsed past-order row ──
function PastOrderRow({ order }: { order: QRPersistedOrder }) {
    const [expanded, setExpanded] = useState(false)
    const badge = STATUS_BADGE[order.status] || STATUS_BADGE.completed
    const time = new Date(order.placedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })

    return (
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #f0f0f0', overflow: 'hidden' }}>
            <button
                onClick={() => setExpanded(!expanded)}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
            >
                <div style={{ flex: 1 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>{order.orderNumber}</span>
                    <span style={{ color: '#aaa', fontSize: '0.75rem', marginLeft: 8 }}>{time}</span>
                    {order.itemCount > 0 && (
                        <span style={{ color: '#aaa', fontSize: '0.75rem', marginLeft: 4 }}>· {order.itemCount} item{order.itemCount !== 1 ? 's' : ''}</span>
                    )}
                </div>
                <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.6875rem', fontWeight: 700, background: badge.bg, color: badge.color }}>
                    {badge.label}
                </span>
                <ChevronDown size={14} style={{ color: '#bbb', transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'rotate(0)' }} />
            </button>
            {expanded && (
                <div style={{ padding: '0 14px 12px', borderTop: '1px solid #f5f5f5' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: '#666', paddingTop: 10 }}>
                        <span>Total</span>
                        <span style={{ fontWeight: 700 }}>₹{order.total}</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#aaa', marginTop: 4 }}>
                        Status: {order.status}
                    </div>
                </div>
            )}
        </div>
    )
}

// ── Order history panel showing all session orders ──
export function CustomerOrderHistory({ orders, tableNumber, sessionToken, onStatusChange, onNewOrder }: {
    orders: QRPersistedOrder[]
    sessionToken: string | null
    tableNumber: string
    onStatusChange: (orderId: string, status: string) => void
    onNewOrder: () => void
}) {
    if (orders.length === 0) return null

    const latestOrder = orders[0]
    const pastOrders = orders.slice(1)
    const latestIsActive = !['cancelled', 'rejected', 'voided'].includes(latestOrder.status)

    return (
        <div style={{ padding: '20px 20px 0' }}>
            {/* Section header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h2 style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>Your Orders</h2>
                <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: '#888' }}>{orders.length} order{orders.length !== 1 ? 's' : ''}</span>
            </div>

            {/* Latest order — expanded if active, collapsed if terminal */}
            {latestIsActive ? (
                <OrderTrackingCard
                    key={latestOrder.orderId}
                    order={latestOrder}
                    sessionToken={sessionToken}
                    tableNumber={tableNumber}
                    onStatusChange={(status) => onStatusChange(latestOrder.orderId, status)}
                />
            ) : (
                <PastOrderRow order={latestOrder} />
            )}

            {/* Past orders — collapsed rows */}
            {pastOrders.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {pastOrders.map(o => (
                        <PastOrderRow key={o.orderId} order={o} />
                    ))}
                </div>
            )}

            {/* Add more items button */}
            <button
                onClick={onNewOrder}
                style={{
                    width: '100%', marginTop: 12, padding: 12, background: '#f5f5f5',
                    border: 'none', borderRadius: 12, fontWeight: 700, fontSize: '0.875rem',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
            >
                <Plus size={16} /> Add More Items
            </button>
        </div>
    )
}

// Basic layout wrapping
const MobileWrapper = ({ children }: { children: React.ReactNode }) => (
    <div style={{ maxWidth: 480, margin: '0 auto', minHeight: '100vh', background: '#f8f9fa', position: 'relative', overflowX: 'hidden' }}>
        {children}
        <Toaster position="top-center" />
    </div>
)

export default function QRMenuPage() {
    const { tableId } = useParams()
    const [loading, setLoading] = useState(true)
    const [tableInfo, setTableInfo] = useState<{ tableNumber: string; restaurantName?: string; messName?: string } | null>(null)
    const [dishes, setDishes] = useState<PublicDish[]>([])
    const [sessionError, setSessionError] = useState<string | null>(null)
    
    // Persisted state via sessionStorage
    const {
        sessionToken, setSessionToken,
        cart, setCart,
        orders, addOrder, updateOrderStatus,

        customerName, setCustomerName,
    } = useQRSession(tableId)
    const [, setShowMenu] = useState(true)

    const [isCartOpen, setIsCartOpen] = useState(false)
    const [customerPhone] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [customizeDish, setCustomizeDish] = useState<PublicDish | null>(null)

    // Filters and Search
    const [searchQuery, setSearchQuery] = useState('')
    const [activeCategory, setActiveCategory] = useState<string>('All')
    const [vegOnly, setVegOnly] = useState(false)

    // Service Hub
    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false)

    const apiUrl = GUEST_API_BASE

    const startSession = useCallback(async () => {
        try {
            setLoading(true)
            setSessionError(null)

            const res = await fetch(`${apiUrl}/public/restaurant/session/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tableId }),
            })

            const data = await res.json()

            if (!res.ok) {
                setSessionError(data.message || 'Could not start session')
                return
            }

            setSessionToken(data.sessionToken)
            setTableInfo(data.table)
            setDishes(data.menu?.dishes || [])
        } catch (err) {
            console.error('Session start error:', err)
            setSessionError('Failed to connect. Check your network.')
            toast.error('Failed to load menu')
        } finally {
            setLoading(false)
        }
    }, [tableId, apiUrl, setSessionToken])

    useEffect(() => {
        if (tableId) void startSession()
    }, [tableId, startSession])

    const MAX_QTY_PER_ITEM = 20

    const addToCart = (dish: PublicDish) => {
        // If dish has variants or modifiers, open customization bottom sheet
        const hasVariants = dish.variants && dish.variants.length > 0
        const hasMods = dish.modifierGroups && dish.modifierGroups.length > 0
        if (hasVariants || hasMods) {
            setCustomizeDish(dish)
            return
        }

        // Simple dish — add directly
        setCart(prev => {
            const existing = prev.find(item => item.dishId === dish.id && !item.variantName)
            if (existing) {
                if (existing.quantity >= MAX_QTY_PER_ITEM) {
                    toast.error(`Maximum ${MAX_QTY_PER_ITEM} per item`, { duration: 2000 })
                    return prev
                }
                return prev.map(item => item.dishId === dish.id && !item.variantName
                    ? { ...item, quantity: item.quantity + 1, totalPrice: (item.quantity + 1) * item.unitPrice } 
                    : item
                )
            }
            return [...prev, {
                dishId: dish.id,
                dishName: dish.name,
                unitPrice: dish.price,
                totalPrice: dish.price,
                quantity: 1,
                notes: ''
            }]
        })
        toast.success(`Added ${dish.name} to cart`, { duration: 2000 })
    }

    const handleCustomizedAdd = (item: CustomizedItem) => {
        setCart(prev => [...prev, {
            dishId: item.dishId,
            dishName: item.dishName,
            variantName: item.variantName || undefined,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
            quantity: item.quantity,
            modifiers: item.modifiers.map(m => ({ name: m.name, price: m.priceDelta })),
            notes: item.notes,
        }])
        setCustomizeDish(null)
        toast.success(`Added ${item.variantName ? `${item.dishName} (${item.variantName})` : item.dishName}`, { duration: 2000 })
    }

    const updateCartQty = (dishId: string, delta: number) => {
        setCart(prev => prev.map(item => {
            if (item.dishId === dishId) {
                const newQty = item.quantity + delta
                if (newQty <= 0) return null
                if (newQty > MAX_QTY_PER_ITEM) {
                    toast.error(`Maximum ${MAX_QTY_PER_ITEM} per item`, { duration: 2000 })
                    return item
                }
                return { ...item, quantity: newQty, totalPrice: newQty * item.unitPrice }
            }
            return item
        }).filter(item => item !== null))
    }

    const cartTotal = cart.reduce((sum, item) => sum + item.totalPrice, 0)
    const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)

    const handleCallWaiter = async (serviceType: string) => {
        setIsServiceModalOpen(false)
        try {
            await fetch(`${apiUrl}/public/restaurant/service-request`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sessionToken,
                    serviceType
                })
            })
            alert(`${serviceType} request sent to staff!`)
        } catch (error) {
            console.error('Failed to send service request', error)
        }
    }

    const handlePlaceOrder = async () => {
        if (cart.length === 0) return toast.error('Cart is empty')
        if (!customerName.trim()) return toast.error('Please enter your name to complete the order')
        
        if (!sessionToken) {
            toast.error('Session expired. Please rescan the QR code.')
            return
        }
        
        try {
            setSubmitting(true)

            const idempotencyKey = (window.crypto && crypto.randomUUID) 
                ? crypto.randomUUID() 
                : Date.now().toString(36) + Math.random().toString(36).substring(2)

            const res = await fetch(`${apiUrl}/public/restaurant/order`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${sessionToken}`,
                },
                body: JSON.stringify({
                    items: cart.map(item => ({
                        dishId: item.dishId,
                        quantity: item.quantity,
                        variantName: item.variantName || null,
                        modifiers: item.modifiers || [],
                        notes: item.notes || null,
                    })),
                    customerName: customerName.trim() || 'Guest',
                    customerPhone: customerPhone.trim() || '',
                    idempotencyKey,
                })
            })
            
            const data = await res.json()

            if (res.status === 401) {
                setSessionToken(null)
                toast.error(data.message || 'Session expired. Rescan the QR code.')
                return
            }

            if (!res.ok) throw new Error(data.message || data.error || 'Order failed')

            toast.success(data.deduplicated
                ? 'Order already submitted — showing your existing order'
                : 'Order placed! Staff will review shortly.'
            )

            const newOrder: QRPersistedOrder = {
                orderNumber: data.orderNumber,
                orderId: data.orderId,
                total: data.totalAmount || cartTotal,
                itemCount: cart.reduce((s, i) => s + i.quantity, 0),
                placedAt: new Date().toISOString(),
                status: data.status || 'pending',
            }
            addOrder(newOrder)
            setCart([])
            setIsCartOpen(false)
            setShowMenu(false)
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to place order'
            toast.error(message)
        } finally {
            setSubmitting(false)
        }
    }

    // "Add More Items" — go back to menu, keep order tracking visible
    const handleNewOrder = () => {
        setShowMenu(true)
    }

    if (loading) {
        return (
            <MobileWrapper>
                <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <Utensils size={48} style={{ color: '#D32F2F', opacity: 0.5, marginBottom: 16, animation: 'pulse 1.5s infinite' }} />
                    <p style={{ color: '#666', fontWeight: 600 }}>Loading digital menu...</p>
                </div>
            </MobileWrapper>
        )
    }

    if (sessionError || !tableInfo) {
        return (
            <MobileWrapper>
                <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
                    <div style={{ width: 80, height: 80, background: '#FFEBEE', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                        <X size={40} color="#C62828" />
                    </div>
                    <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: 8 }}>
                        {sessionError ? 'Session Error' : 'Invalid QR Code'}
                    </h2>
                    <p style={{ color: '#666', marginBottom: 24 }}>
                        {sessionError || 'This table does not exist or the URL is malformed. Please rescan the QR code on your table.'}
                    </p>
                    {sessionError && (
                        <button onClick={startSession} style={{
                            padding: '12px 24px', borderRadius: 12, border: 'none',
                            background: '#D32F2F', color: 'white', fontWeight: 700,
                            fontSize: '0.9375rem', cursor: 'pointer',
                        }}>
                            Try Again
                        </button>
                    )}
                </div>
            </MobileWrapper>
        )
    }

    const categories = ['All', ...Array.from(new Set(dishes.map(d => d.category || 'Specials')))]

    // Filter Dishes
    const filteredDishes = dishes.filter(dish => {
        const matchesCategory = activeCategory === 'All' || dish.category === activeCategory;
        const matchesVeg = !vegOnly || dish.is_veg;
        const matchesSearch = !searchQuery || dish.name.toLowerCase().includes(searchQuery.toLowerCase()) || (dish.notes && dish.notes.toLowerCase().includes(searchQuery.toLowerCase()));
        return matchesCategory && matchesVeg && matchesSearch;
    });

    return (
        <MobileWrapper>
            {/* Header */}
            <div style={{ position: 'sticky', top: 0, background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(10px)', zIndex: 10, borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                <div style={{ padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                        <div style={{ fontSize: '0.75rem', color: '#D32F2F', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Table {tableInfo?.tableNumber}</div>
                        <h1 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>{tableInfo?.restaurantName || 'DineMaster'}</h1>
                    </div>
                    <div style={{ background: '#f5f5f5', width: 40, height: 40, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Utensils size={20} color="#333" />
                    </div>
                </div>
                
                <div style={{ padding: '0 20px 12px' }}>
                    <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                        <input
                            type="text"
                            placeholder="Search menu..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ flex: 1, padding: '10px 16px', borderRadius: 12, border: '1px solid #ddd', outline: 'none', fontSize: '0.875rem' }}
                        />
                        <button 
                            onClick={() => setVegOnly(!vegOnly)}
                            style={{ 
                                padding: '10px 16px', borderRadius: 12, border: `1px solid ${vegOnly ? '#2E7D32' : '#ddd'}`, 
                                background: vegOnly ? '#E8F5E9' : '#fff', color: vegOnly ? '#2E7D32' : '#666', 
                                fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: 6
                            }}
                        >
                            <div style={{ width: 12, height: 12, border: `1px solid ${vegOnly ? '#2E7D32' : '#ccc'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 2 }}>
                                <div style={{ width: 6, height: 6, borderRadius: '50%', background: vegOnly ? '#2E7D32' : '#ccc' }} />
                            </div>
                            Veg Only
                        </button>
                    </div>

                    {/* Categories Scroll */}
                    <div style={{ display: 'flex', overflowX: 'auto', gap: 12, scrollbarWidth: 'none', paddingBottom: 4 }}>
                        {categories.map(cat => (
                            <button 
                                key={cat} 
                                onClick={() => setActiveCategory(cat)}
                                style={{ 
                                    whiteSpace: 'nowrap', padding: '6px 16px', 
                                    background: activeCategory === cat ? '#333' : '#f5f5f5', 
                                    color: activeCategory === cat ? '#fff' : '#666', 
                                    border: 'none', borderRadius: 20, fontWeight: 600, fontSize: '0.875rem',
                                    transition: 'all 0.2s'
                                }}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Order tracking — shows all orders in this session */}
            {orders.length > 0 && (
                <CustomerOrderHistory
                    orders={orders}
                    sessionToken={sessionToken}
                    tableNumber={tableInfo?.tableNumber || '—'}
                    onStatusChange={updateOrderStatus}
                    onNewOrder={handleNewOrder}
                />
            )}

            {/* Menu List */}
            <div style={{ padding: '20px', paddingBottom: 100 }}>
                {filteredDishes.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: '#888' }}>
                        No dishes found matching your criteria.
                    </div>
                )}
                {filteredDishes.map(dish => (
                    <div key={dish.id} style={{ background: '#fff', borderRadius: 16, padding: 16, marginBottom: 16, display: 'flex', gap: 16, boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
                        <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                <div style={{ width: 14, height: 14, border: `1px solid ${dish.is_veg ? '#2E7D32' : '#C62828'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 2 }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: dish.is_veg ? '#2E7D32' : '#C62828' }} />
                                </div>
                            </div>
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 4px 0' }}>{dish.name}</h3>
                            <div style={{ fontWeight: 800, fontSize: '0.9375rem', marginBottom: 6 }}>₹{dish.price}</div>
                            {dish.notes && <p style={{ fontSize: '0.75rem', color: '#666', margin: '0 0 10px 0', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{dish.notes}</p>}
                        </div>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between' }}>
                            {/* Dish image and optional owner-configured AR preview */}
                            <div style={{ width: 90, height: 90, borderRadius: 12, background: dish.image_url ? `url(${dish.image_url}) center/cover` : '#f0f0f0', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {!dish.image_url && <Coffee color="#ccc" size={32} />}
                                
                            </div>
                            {import.meta.env.VITE_ENABLE_AR === 'true' && <DishARPreview dish={dish} onAdd={() => addToCart(dish)} />}
                            
                            {/* Add Button */}
                            <div style={{ marginTop: 16 }}>
                                {cart.find(c => c.dishId === dish.id) ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#FFF3E0', color: '#E65100', padding: '4px 8px', borderRadius: 8, fontWeight: 800 }}>
                                        <button onClick={() => updateCartQty(dish.id, -1)} style={{ background: 'none', border: 'none', color: 'inherit', display: 'flex', padding: 2 }}><Minus size={14} /></button>
                                        <span>{cart.find(c => c.dishId === dish.id)?.quantity}</span>
                                        <button onClick={() => updateCartQty(dish.id, 1)} style={{ background: 'none', border: 'none', color: 'inherit', display: 'flex', padding: 2 }}><Plus size={14} /></button>
                                    </div>
                                ) : (
                                    <button onClick={() => addToCart(dish)} style={{ background: '#FFF3E0', color: '#E65100', border: '1px solid #FFCC80', padding: '6px 20px', borderRadius: 8, fontWeight: 800, fontSize: '0.8125rem' }}>
                                        ADD
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {/* Floating Cart Button */}
            {cartCount > 0 && (
                <div style={{ position: 'fixed', bottom: 20, left: 20, right: 20, zIndex: 40 }}>
                    <button onClick={() => setIsCartOpen(true)} 
                        style={{ width: '100%', background: '#D32F2F', color: '#fff', border: 'none', borderRadius: 16, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 8px 25px rgba(211, 47, 47, 0.4)', cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ background: 'rgba(255,255,255,0.2)', width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{cartCount}</div>
                            <span style={{ fontWeight: 700, fontSize: '1rem' }}>View Cart</span>
                        </div>
                        <div style={{ fontWeight: 800, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                            ₹{cartTotal} <ChevronRight size={18} />
                        </div>
                    </button>
                </div>
            )}

            {/* Cart Slide-up Panel */}
            {isCartOpen && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'rgba(0,0,0,0.5)' }}>
                    <div style={{ flex: 1 }} onClick={() => setIsCartOpen(false)} />
                    <div style={{ background: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>Your Order</h2>
                            <button onClick={() => setIsCartOpen(false)} style={{ background: '#f5f5f5', border: 'none', width: 32, height: 32, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <ChevronLeft size={20} />
                            </button>
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', marginBottom: 20 }}>
                            {cart.map((item, idx) => (
                                <div key={`${item.dishId}-${item.variantName || idx}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px dashed #eee' }}>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 700 }}>
                                            {item.dishName}
                                            {item.variantName && <span style={{ fontWeight: 500, color: '#888', fontSize: '0.8125rem' }}> — {item.variantName}</span>}
                                        </div>
                                        {item.modifiers && item.modifiers.length > 0 && (
                                            <div style={{ fontSize: '0.6875rem', color: '#888', marginTop: 2 }}>
                                                {item.modifiers.map((m) => m.name + (m.price > 0 ? ` +₹${m.price}` : '')).join(', ')}
                                            </div>
                                        )}
                                        <div style={{ fontSize: '0.8125rem', color: '#666' }}>₹{item.unitPrice}</div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#f5f5f5', padding: '6px 8px', borderRadius: 8, fontWeight: 700 }}>
                                            <button onClick={() => updateCartQty(item.dishId, -1)} style={{ background: 'none', border: 'none', color: 'inherit', display: 'flex', padding: 2 }}><Minus size={14} /></button>
                                            <span style={{ minWidth: 16, textAlign: 'center' }}>{item.quantity}</span>
                                            <button onClick={() => updateCartQty(item.dishId, 1)} style={{ background: 'none', border: 'none', color: 'inherit', display: 'flex', padding: 2 }}><Plus size={14} /></button>
                                        </div>
                                        <div style={{ fontWeight: 800, minWidth: 60, textAlign: 'right' }}>₹{item.totalPrice}</div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <input 
                                placeholder="Your Name (Required for order)" 
                                value={customerName} onChange={e => setCustomerName(e.target.value)}
                                style={{ width: '100%', padding: '12px 16px', background: '#fff', border: '1px solid #ddd', borderRadius: 12, marginBottom: 12, outline: 'none', fontFamily: 'inherit', fontWeight: 600 }} 
                            />
                            <div style={{ background: '#E8F5E9', padding: '12px 16px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 10, color: '#2E7D32', fontSize: '0.8125rem', fontWeight: 600 }}>
                                <Info size={16} /> Pay via Tab when you leave.
                            </div>
                        </div>

                        <button 
                            onClick={handlePlaceOrder}
                            disabled={submitting}
                            style={{ width: '100%', padding: 18, background: '#111', color: '#fff', border: 'none', borderRadius: 16, fontWeight: 700, fontSize: '1.125rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                            <span>{submitting ? 'Sending...' : 'Complete Order'}</span>
                            <span>₹{cartTotal}</span>
                        </button>
                    </div>
                </div>
            )}
            {/* Dish Customization Bottom Sheet */}
            {customizeDish && (
                <DishCustomizationModal
                    dish={customizeDish}
                    onAdd={handleCustomizedAdd}
                    onClose={() => setCustomizeDish(null)}
                    mode="mobile"
                />
            )}

            {/* Service FAB */}
            <button
                onClick={() => setIsServiceModalOpen(true)}
                style={{
                    position: 'fixed',
                    bottom: (orders.length > 0 || cart.length > 0) ? 100 : 20,
                    right: 20,
                    background: '#1976d2',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '50%',
                    width: 56,
                    height: 56,
                    boxShadow: '0 4px 12px rgba(25,118,210,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 90
                }}
            >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                </svg>
            </button>

            {/* Service Modal */}
            {isServiceModalOpen && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end' }}>
                    <div style={{ background: '#fff', width: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h3 style={{ margin: 0, fontSize: '1.25rem' }}>Service Request</h3>
                            <button onClick={() => setIsServiceModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer' }}>&times;</button>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <button onClick={() => handleCallWaiter('Call Waiter')} style={{ padding: '16px', background: '#f5f5f5', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: '1rem', cursor: 'pointer' }}>
                                Call Waiter
                            </button>
                            <button onClick={() => handleCallWaiter('Water')} style={{ padding: '16px', background: '#e3f2fd', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: '1rem', color: '#1976d2', cursor: 'pointer' }}>
                                Water
                            </button>
                            <button onClick={() => handleCallWaiter('Cutlery')} style={{ padding: '16px', background: '#f5f5f5', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: '1rem', cursor: 'pointer' }}>
                                Cutlery
                            </button>
                            <button onClick={() => handleCallWaiter('Bill')} style={{ padding: '16px', background: '#e8f5e9', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: '1rem', color: '#2e7d32', cursor: 'pointer' }}>
                                Request Bill
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </MobileWrapper>
    )
}
