import React, { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Calculator, Plus, Minus, Search, Trash2, CheckCircle, Receipt, User, IndianRupee, CreditCard, Smartphone } from 'lucide-react'
import toast from 'react-hot-toast'
import { dishesApi, posApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const API_HOST = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:3001'

interface CartItem {
    dish: any;
    qty: number;
}

export default function POSPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    
    // POS State
    const [searchTerm, setSearchTerm] = useState('')
    const [activeCategory, setActiveCategory] = useState('All Categories')
    const [cart, setCart] = useState<CartItem[]>([])
    const [customerName, setCustomerName] = useState('')
    const [customerPhone, setCustomerPhone] = useState('')
    const [paymentMethod, setPaymentMethod] = useState<'cash'|'upi'|'card'|'tab'>('cash')
    const [isCheckingOut, setIsCheckingOut] = useState(false)

    // Data Fetching
    const { data: dishes = [], isLoading } = useQuery({
        queryKey: ['dishes'],
        queryFn: dishesApi.list,
    })

    // Filter Logic
    const categories = ['All Categories', ...Array.from(new Set(dishes.map((d: any) => d.category)))]

    const filteredDishes = useMemo(() => {
        return dishes.filter((d: any) => {
            const matchesSearch = d.name.toLowerCase().includes(searchTerm.toLowerCase())
            const matchesCat = activeCategory === 'All Categories' || d.category === activeCategory
            return matchesSearch && matchesCat
        })
    }, [dishes, searchTerm, activeCategory])

    // Cart Logic
    const addToCart = (dish: any) => {
        setCart(prev => {
            const existing = prev.find(item => item.dish.id === dish.id)
            if (existing) {
                return prev.map(item => item.dish.id === dish.id ? { ...item, qty: item.qty + 1 } : item)
            }
            return [...prev, { dish, qty: 1 }]
        })
    }

    const updateQty = (dishId: string, delta: number) => {
        setCart(prev => {
            return prev.map(item => {
                if (item.dish.id === dishId) {
                    const newQty = item.qty + delta
                    return newQty > 0 ? { ...item, qty: newQty } : item
                }
                return item
            }).filter(item => item.qty > 0)
        })
    }

    const removeFromCart = (dishId: string) => {
        setCart(prev => prev.filter(item => item.dish.id !== dishId))
    }

    const cartTotal = cart.reduce((sum, item) => sum + (item.dish.est_cost_per_portion * item.qty), 0)

    // Checkout Mutation
    const checkoutMutation = useMutation({
        mutationFn: posApi.create,
        onSuccess: (data) => {
            toast.success(`Order #${data.orderId.split('-')[0]} placed successfully!`)
            // Print KOT Simulation
            setTimeout(() => {
                toast.success('KOT Printed to Kitchen')
            }, 600)
            
            // Clear Cart
            setCart([])
            setCustomerName('')
            setCustomerPhone('')
            
            // Refresh dashboard data
            queryClient.invalidateQueries({ queryKey: ['analytics'] })
            queryClient.invalidateQueries({ queryKey: ['pos-history'] })
        },
        onError: (err: any) => toast.error(err.message || 'Checkout failed')
    })

    const handleCheckout = () => {
        if (!activeMess?.id) return toast.error('No mess selected')
        if (cart.length === 0) return toast.error('Cart is empty')
        
        const payload = {
            messId: activeMess.id,
            customerName: customerName.trim() || 'Walk-in Customer',
            customerPhone,
            paymentMethod,
            items: cart.map(item => ({
                dishId: item.dish.id,
                qty: item.qty,
                unitPrice: item.dish.est_cost_per_portion
            }))
        }
        
        checkoutMutation.mutate(payload)
    }

    if (!activeMess) {
        return (
            <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
                <div className="card" style={{ textAlign: 'center', padding: '60px 40px' }}>
                    <Calculator size={48} style={{ color: 'var(--color-text-muted)', opacity: 0.3, marginBottom: 16 }} />
                    <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: 8 }}>No Mess Selected</h2>
                    <p style={{ color: 'var(--color-text-muted)' }}>Please select a mess from the top bar to open the POS register.</p>
                </div>
            </div>
        )
    }

    return (
        <div style={{ display: 'flex', height: 'calc(100vh - 64px)', overflow: 'hidden', background: 'var(--color-bg-elevated)' }}>
            
            {/* LEFT SIDE: Menu Grid */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                
                {/* Search & Categories */}
                <div style={{ padding: '20px 24px', background: 'var(--color-bg-card)', borderBottom: '1px solid var(--color-border-light)', zIndex: 10, boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                            <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                            <input 
                                type="text" 
                                placeholder="Search menu items..." 
                                className="input-field" 
                                style={{ paddingLeft: 42, background: 'var(--color-bg)', border: 'none', height: 44, borderRadius: 'var(--radius-lg)' }}
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                    
                    {/* Category Pills */}
                    <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
                        {categories.map((cat: any) => (
                            <button 
                                key={cat}
                                onClick={() => setActiveCategory(cat)}
                                style={{
                                    whiteSpace: 'nowrap',
                                    padding: '8px 16px',
                                    borderRadius: 20,
                                    fontSize: '0.8125rem',
                                    fontWeight: 700,
                                    border: 'none',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease',
                                    background: activeCategory === cat ? 'var(--color-primary)' : 'var(--color-bg)',
                                    color: activeCategory === cat ? 'white' : 'var(--color-text-secondary)',
                                    boxShadow: activeCategory === cat ? 'var(--shadow-glow-primary)' : 'none',
                                }}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Dish Grid */}
                <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
                    {isLoading ? (
                        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 80 }}><div className="spinner spinner-dark" /></div>
                    ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
                            {filteredDishes.map((dish: any) => (
                                <div 
                                    key={dish.id} 
                                    className="glass-card glass-card-hover" 
                                    style={{ cursor: 'pointer', padding: 0, overflow: 'hidden', border: '1px solid var(--color-border)', userSelect: 'none' }}
                                    onClick={() => addToCart(dish)}
                                >
                                    <div style={{ height: 120, background: dish.image_url ? 'transparent' : 'var(--color-primary-50)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        {dish.image_url ? (
                                            <img 
                                                src={dish.image_url.startsWith('http') ? dish.image_url : `${API_HOST}${dish.image_url}`} 
                                                alt={dish.name} 
                                                style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                                            />
                                        ) : (
                                            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: 1 }}>{dish.category}</span>
                                        )}
                                    </div>
                                    <div style={{ padding: 14 }}>
                                        <h4 style={{ fontSize: '0.9375rem', fontWeight: 700, marginBottom: 4, lineHeight: 1.2 }}>{dish.name}</h4>
                                        <div style={{ color: 'var(--color-primary)', fontWeight: 800, fontSize: '0.875rem' }}>₹{dish.est_cost_per_portion}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

            </div>

            {/* RIGHT SIDE: Cart & Checkout */}
            <div style={{ width: 440, background: 'var(--color-bg-card)', borderLeft: '1px solid var(--color-border-light)', display: 'flex', flexDirection: 'column', height: '100%', zIndex: 20, boxShadow: '-4px 0 24px rgba(0,0,0,0.03)' }}>
                
                <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--color-border-light)', background: 'linear-gradient(to right, rgba(230,81,0,0.05), transparent)' }}>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Receipt size={22} style={{ color: 'var(--color-primary)' }} />
                        Current Order
                    </h2>
                </div>

                {/* Cart Items Area */}
                <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {cart.length === 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--color-text-muted)', opacity: 0.5 }}>
                            <Calculator size={48} style={{ marginBottom: 16 }} />
                            <p style={{ fontWeight: 600 }}>Tap items to add to cart</p>
                        </div>
                    ) : (
                        cart.map(item => (
                            <div key={item.dish.id} className="animate-fade-in" style={{ display: 'flex', gap: 12, padding: 12, border: '1px solid var(--color-border-light)', borderRadius: 'var(--radius-md)', background: 'var(--color-bg)' }}>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.9375rem', marginBottom: 4 }}>{item.dish.name}</div>
                                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem' }}>₹{item.dish.est_cost_per_portion} x {item.qty}</div>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                                    <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--color-text)' }}>₹{item.dish.est_cost_per_portion * item.qty}</div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--color-bg-card)', borderRadius: 20, padding: 2, border: '1px solid var(--color-border)' }}>
                                        <button onClick={() => updateQty(item.dish.id, -1)} style={{ background: 'none', border: 'none', cursor: 'pointer', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%' }}>
                                            <Minus size={14} />
                                        </button>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: 700, minWidth: 16, textAlign: 'center' }}>{item.qty}</span>
                                        <button onClick={() => updateQty(item.dish.id, 1)} style={{ background: 'var(--color-primary-100)', color: 'var(--color-primary-dark)', border: 'none', cursor: 'pointer', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%' }}>
                                            <Plus size={14} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {/* Checkout Panel Area */}
                <div style={{ padding: 24, borderTop: '1px solid var(--color-border-light)', background: 'var(--color-bg-elevated)' }}>
                    
                    {/* Customer Info (Optional) */}
                    <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                        <div style={{ flex: 1, position: 'relative' }}>
                            <User size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                            <input 
                                type="text" 
                                placeholder={paymentMethod === 'tab' ? "Room Number (e.g. 104)" : "Customer Name"} 
                                className="input-field" 
                                style={{ paddingLeft: 34, fontSize: '0.8125rem', height: 36, background: 'var(--color-bg-card)', borderColor: paymentMethod === 'tab' && !customerName ? 'var(--color-danger)' : 'var(--color-border)' }}
                                value={customerName}
                                onChange={e => setCustomerName(e.target.value)}
                            />
                        </div>
                        <div style={{ flex: 1 }}>
                            <input 
                                type="text" 
                                placeholder="Phone (Optional)" 
                                className="input-field" 
                                style={{ fontSize: '0.8125rem', height: 36, background: 'var(--color-bg-card)' }}
                                value={customerPhone}
                                onChange={e => setCustomerPhone(e.target.value)}
                            />
                        </div>
                    </div>

                    {/* Payment Method Toggle */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 20 }}>
                        <button onClick={() => setPaymentMethod('cash')} style={{ padding: '8px 0', borderRadius: 'var(--radius-sm)', fontSize: '0.8125rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'all 0.2s', border: paymentMethod === 'cash' ? '2px solid var(--color-success)' : '1px solid var(--color-border)', background: paymentMethod === 'cash' ? 'var(--color-success-50)' : 'var(--color-bg-card)', color: paymentMethod === 'cash' ? 'var(--color-success)' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                            <IndianRupee size={16} /> Cash
                        </button>
                        <button onClick={() => setPaymentMethod('upi')} style={{ padding: '8px 0', borderRadius: 'var(--radius-sm)', fontSize: '0.8125rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'all 0.2s', border: paymentMethod === 'upi' ? '2px solid #1976D2' : '1px solid var(--color-border)', background: paymentMethod === 'upi' ? '#E3F2FD' : 'var(--color-bg-card)', color: paymentMethod === 'upi' ? '#1976D2' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                            <Smartphone size={16} /> UPI
                        </button>
                        <button onClick={() => setPaymentMethod('card')} style={{ padding: '8px 0', borderRadius: 'var(--radius-sm)', fontSize: '0.8125rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'all 0.2s', border: paymentMethod === 'card' ? '2px solid #7B1FA2' : '1px solid var(--color-border)', background: paymentMethod === 'card' ? '#F3E5F5' : 'var(--color-bg-card)', color: paymentMethod === 'card' ? '#7B1FA2' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                            <CreditCard size={16} /> Card
                        </button>
                        <button onClick={() => setPaymentMethod('tab')} style={{ padding: '8px 0', borderRadius: 'var(--radius-sm)', fontSize: '0.8125rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'all 0.2s', border: paymentMethod === 'tab' ? '2px solid #E65100' : '1px solid var(--color-border)', background: paymentMethod === 'tab' ? '#FFF3E0' : 'var(--color-bg-card)', color: paymentMethod === 'tab' ? '#E65100' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
                            <Receipt size={16} /> Room Tab
                        </button>
                    </div>

                    {/* Totals */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
                        <div style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>Total Payable</div>
                        <div style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--color-primary)', lineHeight: 1 }}>₹{cartTotal}</div>
                    </div>

                    <button 
                        className="btn-primary" 
                        style={{ width: '100%', height: 56, fontSize: '1.125rem', borderRadius: 'var(--radius-md)', display: 'flex', gap: 12, letterSpacing: '0.5px' }}
                        disabled={cart.length === 0 || checkoutMutation.isPending}
                        onClick={handleCheckout}
                    >
                        {checkoutMutation.isPending ? <div className="spinner" style={{ borderWidth: 3 }} /> : (
                            <>
                                <CheckCircle size={22} />
                                {paymentMethod === 'tab' ? `CHARGE ₹${cartTotal} TO ROOM` : `RECEIVE ₹${cartTotal}`}
                            </>
                        )}
                    </button>
                </div>
            </div>

        </div>
    )
}
