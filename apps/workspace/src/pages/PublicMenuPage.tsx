import type { PublicDish, OrderReceipt } from '@/types/operations'
import { API_HOST } from '@/lib/apiBase'
import React, { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { publicApi } from '@/lib/api'
import DishARPreview from '@/features/ar/DishARPreview'
import {  ChevronLeft, Plus, Minus, UtensilsCrossed, AlertCircle, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'

// Use the same deployment origin as authenticated and guest requests.

export default function PublicMenuPage() {
    const { messId } = useParams()

    
    const [cart, setCart] = useState<{ dish: PublicDish; qty: number }[]>([])
    const [isCartOpen, setIsCartOpen] = useState(false)
    const [activeCategory, setActiveCategory] = useState('All')
    
    // Checkout form state
    const [tableName, setTableName] = useState('')
    const [customerName, setCustomerName] = useState('')

    const [orderPlaced, setOrderPlaced] = useState<OrderReceipt | null>(null)

    // Fetch Public Menu
    const { data, isLoading, isError } = useQuery({
        queryKey: ['public-menu', messId],
        queryFn: () => publicApi.getMenu(messId!),
        enabled: !!messId
    })

    const checkoutMutation = useMutation({
        mutationFn: publicApi.placeOrder,
        onSuccess: (res) => {
            setOrderPlaced(res)
            setCart([])
            setIsCartOpen(false)
            toast.success('Order sent to Kitchen!')
        },
        onError: (err) => toast.error(err.message || 'Failed to place order')
    })

    if (isLoading) {
        return (
            <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F9FAFB' }}>
                <div className="spinner spinner-dark" style={{ width: 40, height: 40 }} />
            </div>
        )
    }

    if (isError || !data?.messInfo) {
        return (
            <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#F9FAFB', padding: 24, textAlign: 'center' }}>
                <AlertCircle size={64} style={{ color: '#EF4444', marginBottom: 16 }} />
                <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#111827', marginBottom: 8 }}>Menu Not Found</h1>
                <p style={{ color: '#6B7280' }}>Please scan the QR code again or ask a staff member for assistance.</p>
            </div>
        )
    }

    if (orderPlaced) {
        return (
            <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#F9FAFB' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
                    <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#DEF7EC', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 24, animation: 'bounce 1s ease infinite' }}>
                        <CheckCircle size={40} style={{ color: '#059669' }} />
                    </div>
                    <h1 style={{ fontSize: '1.875rem', fontWeight: 900, color: '#111827', marginBottom: 16 }}>Order Placed!</h1>
                    <p style={{ color: '#4B5563', fontSize: '1.125rem', marginBottom: 32 }}>Your food is being prepared in the kitchen. We will bring it to you shortly.</p>
                    
                    <div style={{ background: 'white', padding: 24, borderRadius: 16, width: '100%', maxWidth: 400, boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
                        <div style={{ fontSize: '0.875rem', color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1, fontWeight: 700, marginBottom: 8 }}>Order Number</div>
                        <div style={{ fontSize: '2rem', fontWeight: 900, color: '#111827', fontFamily: 'monospace' }}>#{orderPlaced.orderId.split('-')[0].toUpperCase()}</div>
                    </div>
                    
                    <button 
                        onClick={() => setOrderPlaced(null)}
                        style={{ marginTop: 40, background: 'none', border: 'none', color: '#E65100', fontWeight: 700, fontSize: '1.125rem', padding: 16 }}
                    >
                        Order More Items
                    </button>
                </div>
            </div>
        )
    }

    const { messInfo, dishes } = data
    const categories = ['All', ...Array.from(new Set(dishes.map((d) => d.category)))]

    const filteredDishes = activeCategory === 'All' 
        ? dishes 
        : dishes.filter((d) => d.category === activeCategory)

    // Cart Logic
    const getQty = (id: string) => cart.find(i => i.dish.id === id)?.qty || 0
    
    const updateQty = (dish: PublicDish, delta: number) => {
        setCart(prev => {
            const existing = prev.find(i => i.dish.id === dish.id)
            if (existing) {
                const newQty = existing.qty + delta
                if (newQty <= 0) return prev.filter(i => i.dish.id !== dish.id)
                return prev.map(i => i.dish.id === dish.id ? { ...i, qty: newQty } : i)
            }
            if (delta > 0) return [...prev, { dish, qty: 1 }]
            return prev
        })
    }

    const cartTotal = cart.reduce((sum, item) => sum + (item.dish.price * item.qty), 0)
    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0)

    return (
        <div style={{ minHeight: '100vh', background: '#F3F4F6', paddingBottom: 100, fontFamily: 'sans-serif' }}>
            
            {/* Header */}
            <header style={{ background: '#FFFFFF', padding: '24px 20px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, zIndex: 40, boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                <h1 style={{ fontSize: '1.5rem', fontWeight: 900, color: '#111827', margin: '0 0 4px', letterSpacing: '-0.5px' }}>{messInfo.name}</h1>
                <p style={{ color: '#6B7280', fontSize: '0.875rem', margin: 0 }}>{messInfo.address || 'Digital Menu Ordering'}</p>
                
                {/* Categories */}
                <div style={{ display: 'flex', gap: 12, overflowX: 'auto', marginTop: 24, paddingBottom: 8, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
                    {categories.map((cat) => (
                        <button
                            key={cat}
                            onClick={() => setActiveCategory(cat)}
                            style={{
                                whiteSpace: 'nowrap',
                                padding: '8px 20px',
                                borderRadius: 24,
                                border: 'none',
                                fontWeight: 700,
                                fontSize: '0.9375rem',
                                background: activeCategory === cat ? '#E65100' : '#F3F4F6',
                                color: activeCategory === cat ? 'white' : '#4B5563',
                                boxShadow: activeCategory === cat ? '0 4px 10px rgba(230,81,0,0.3)' : 'none',
                                transition: 'all 0.2s'
                            }}
                        >
                            {cat}
                        </button>
                    ))}
                </div>
            </header>

            {/* Menu List */}
            <div style={{ padding: 20 }}>
                {categories.filter(c => c !== 'All' && (activeCategory === 'All' || activeCategory === c)).map((cat) => {
                    const categoryDishes = filteredDishes.filter((d) => d.category === cat)
                    if (categoryDishes.length === 0) return null
                    
                    return (
                        <div key={cat} style={{ marginBottom: 32 }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', margin: '0 0 16px' }}>{cat}</h2>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                {categoryDishes.map((dish: PublicDish) => {
                                    const qty = getQty(dish.id)
                                    return (
                                        <div key={dish.id} style={{ background: 'white', borderRadius: 16, padding: 16, display: 'flex', gap: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                                            
                                            {/* Dish Info */}
                                            <div style={{ flex: 1 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                                    <div style={{ width: 12, height: 12, borderRadius: 2, border: `1px solid ${dish.is_veg ? '#059669' : '#DC2626'}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: dish.is_veg ? '#059669' : '#DC2626' }} />
                                                    </div>
                                                    <h3 style={{ fontSize: '1.0625rem', fontWeight: 700, color: '#111827', margin: 0, lineHeight: 1.2 }}>{dish.name}</h3>
                                                </div>
                                                <div style={{ fontSize: '1.125rem', fontWeight: 800, color: '#374151', marginBottom: 8 }}>₹{dish.price}</div>
                                                <p style={{ fontSize: '0.8125rem', color: '#6B7280', margin: 0, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                    {dish.notes || 'Delicious freshly prepared dish.'}
                                                </p>
                                            </div>

                                            {/* Image & Controls */}
                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                                                <div style={{ width: 90, height: 90, borderRadius: 12, background: '#F3F4F6', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {dish.image_url ? (
                                                        <img src={dish.image_url.startsWith('http') ? dish.image_url : `${API_HOST}${dish.image_url}`} alt={dish.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    ) : (
                                                        <UtensilsCrossed size={24} color="#9CA3AF" />
                                                    )}
                                                </div>
                                                
                                                {import.meta.env.VITE_ENABLE_AR === 'true' && <DishARPreview dish={dish} onAdd={() => updateQty(dish, 1)} />}
                                                {/* Add Button */}
                                                {qty === 0 ? (
                                                    <button 
                                                        onClick={() => updateQty(dish, 1)}
                                                        style={{ width: '100%', padding: '6px 0', border: '1px solid #E65100', background: '#FFF3E0', color: '#E65100', borderRadius: 8, fontWeight: 700, fontSize: '0.875rem' }}
                                                    >
                                                        ADD
                                                    </button>
                                                ) : (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#E65100', borderRadius: 8, padding: '4px 8px', color: 'white' }}>
                                                        <button onClick={() => updateQty(dish, -1)} style={{ background: 'none', border: 'none', color: 'white', padding: 2, display: 'flex' }}><Minus size={16} /></button>
                                                        <span style={{ fontWeight: 800, fontSize: '0.9375rem', minWidth: 16, textAlign: 'center' }}>{qty}</span>
                                                        <button onClick={() => updateQty(dish, 1)} style={{ background: 'none', border: 'none', color: 'white', padding: 2, display: 'flex' }}><Plus size={16} /></button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )
                })}
            </div>

            {/* Shopping Cart Drawer Overlays */}
            {isCartOpen && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 90, animation: 'fadeIn 0.2s' }} onClick={() => setIsCartOpen(false)} />
            )}
            
            <div style={{ 
                position: 'fixed', left: 0, right: 0, bottom: 0, 
                background: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, 
                boxShadow: '0 -10px 40px rgba(0,0,0,0.1)', zIndex: 100,
                transform: isCartOpen ? 'translateY(0)' : 'translateY(100%)',
                transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                display: 'flex', flexDirection: 'column',
                maxHeight: '90vh'
            }}>
                <div style={{ padding: '24px 24px 16px', borderBottom: '1px solid #F3F4F6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 900, margin: 0 }}>Your Order</h2>
                    <button onClick={() => setIsCartOpen(false)} style={{ background: 'none', border: 'none', color: '#6B7280' }}><ChevronLeft size={24} style={{ transform: 'rotate(-90deg)' }} /></button>
                </div>
                
                <div style={{ overflowY: 'auto', padding: 24, flex: 1 }}>
                    {cart.map((item, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#111827' }}>{item.dish.name}</div>
                                <div style={{ fontSize: '0.875rem', color: '#6B7280' }}>₹{item.dish.price} x {item.qty}</div>
                            </div>
                            <div style={{ fontSize: '1.0625rem', fontWeight: 800, color: '#111827' }}>
                                ₹{item.dish.price * item.qty}
                            </div>
                        </div>
                    ))}
                    
                    <div style={{ borderTop: '1px dashed #E5E7EB', margin: '20px 0' }} />
                    
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                        <div style={{ fontSize: '1.125rem', fontWeight: 600, color: '#4B5563' }}>Total to Pay</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#E65100' }}>₹{cartTotal}</div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, marginBottom: 8, color: '#374151' }}>Table/Room Number (Required)</label>
                            <input 
                                type="text" 
                                placeholder="e.g. Table 4 or Room 102" 
                                style={{ width: '100%', padding: '12px 16px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: '1rem' }}
                                value={tableName} onChange={e => setTableName(e.target.value)}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, marginBottom: 8, color: '#374151' }}>Your Name (Optional)</label>
                            <input 
                                type="text" 
                                placeholder="Name" 
                                style={{ width: '100%', padding: '12px 16px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: '1rem' }}
                                value={customerName} onChange={e => setCustomerName(e.target.value)}
                            />
                        </div>
                    </div>
                </div>

                <div style={{ padding: 24, background: '#F9FAFB', borderTop: '1px solid #E5E7EB' }}>
                    <button 
                        style={{ width: '100%', padding: 18, background: '#E65100', color: 'white', borderRadius: 12, fontSize: '1.125rem', fontWeight: 800, display: 'flex', justifyContent: 'center', alignItems: 'center', border: 'none' }}
                        disabled={checkoutMutation.isPending || cartTotal === 0}
                        onClick={() => {
                            if (!tableName.trim()) return toast.error('Please enter your Table Number')
                            checkoutMutation.mutate({
                                messId,
                                customerName: customerName.trim(),
                                tableNumber: tableName.trim(),
                                items: cart.map(i => ({ dishId: i.dish.id, qty: i.qty, price: i.dish.price }))
                            })
                        }}
                    >
                        {checkoutMutation.isPending ? 'Sending to Kitchen...' : `Place Order • ₹${cartTotal}`}
                    </button>
                    <p style={{ textAlign: 'center', fontSize: '0.75rem', color: '#6B7280', marginTop: 12 }}>Pay at counter when finished</p>
                </div>
            </div>

            {/* Floating Cart Button (Visible when cart is closed and has items) */}
            {(!isCartOpen && totalItems > 0) && (
                <div style={{ position: 'fixed', bottom: 24, left: 24, right: 24, zIndex: 10 }}>
                    <button 
                        onClick={() => setIsCartOpen(true)}
                        style={{ width: '100%', padding: '16px 24px', background: '#E65100', color: 'white', borderRadius: 100, display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: 'none', boxShadow: '0 10px 25px rgba(230,81,0,0.4)', cursor: 'pointer' }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                                {totalItems}
                            </div>
                            <span style={{ fontWeight: 800, fontSize: '1.0625rem' }}>View Order</span>
                        </div>
                        <span style={{ fontWeight: 900, fontSize: '1.125rem' }}>₹{cartTotal}</span>
                    </button>
                </div>
            )}
        </div>
    )
}
