import type { RestaurantCustomer } from '@/types/operations'
import { errorMessage } from '@/lib/errorMessage'
import { useState, useEffect } from 'react'
import { restaurantApi } from '@/lib/api'
import toast from 'react-hot-toast'
import {
    Star, Plus, Search, X, Users, Phone, Mail, Calendar,
    Heart, IndianRupee, Check, Award,
} from 'lucide-react'

export default function RestaurantCustomersPage() {

    const [customers, setCustomers] = useState<RestaurantCustomer[]>([])
    const [loading, setLoading] = useState(true)
    const [searchQuery, setSearchQuery] = useState('')
    const [showAddModal, setShowAddModal] = useState(false)

    // Form state
    const [name, setName] = useState('')
    const [phone, setPhone] = useState('')
    const [email, setEmail] = useState('')
    const [dob, setDob] = useState('')
    const [anniversary, setAnniversary] = useState('')
    const [tags, setTags] = useState<string[]>([])
    const [tagInput, setTagInput] = useState('')

    useEffect(() => { fetchCustomers() }, [])

    const fetchCustomers = async () => {
        try {
            setLoading(true)
            const data = await restaurantApi.getCustomers()
            setCustomers(data)
        } catch { /* ignore */ }
        finally { setLoading(false) }
    }

    const handleAdd = async () => {
        if (!name.trim()) { toast.error('Name is required'); return }
        try {
            await restaurantApi.createCustomer({
                name, phone: phone || null, email: email || null,
                dateOfBirth: dob || null, anniversary: anniversary || null, tags,
            })
            toast.success('Customer added!')
            resetForm()
            fetchCustomers()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const resetForm = () => {
        setShowAddModal(false)
        setName(''); setPhone(''); setEmail(''); setDob(''); setAnniversary(''); setTags([]); setTagInput('')
    }

    const addTag = () => {
        if (tagInput.trim() && !tags.includes(tagInput.trim())) {
            setTags([...tags, tagInput.trim()])
            setTagInput('')
        }
    }

    const filtered = searchQuery
        ? customers.filter((c) =>
            c.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            c.phone?.includes(searchQuery) ||
            c.email?.toLowerCase().includes(searchQuery.toLowerCase())
        )
        : customers

    // Stats
    const totalCustomers = customers.length
    const totalSpent = customers.reduce((s: number, c) => s + (c.total_spent || 0), 0)
    const avgVisits = totalCustomers > 0
        ? Math.round(customers.reduce((s: number, c) => s + (c.total_visits || 0), 0) / totalCustomers)
        : 0

    const tierColor = (points: number) => {
        if (points >= 1000) return { label: 'Platinum', color: '#6A1B9A', bg: '#F3E5F5' }
        if (points >= 500) return { label: 'Gold', color: '#E65100', bg: '#FFF3E0' }
        if (points >= 100) return { label: 'Silver', color: '#546E7A', bg: '#ECEFF1' }
        return { label: 'Standard', color: '#78909C', bg: '#F5F5F5' }
    }

    return (
        <div className="rc-page">
            <div className="rc-header">
                <div>
                    <h1><Star size={24} /> Customers & Loyalty</h1>
                    <p className="rc-subtitle">{totalCustomers} customers registered</p>
                </div>
                <button className="btn rc-add-btn" onClick={() => setShowAddModal(true)}>
                    <Plus size={16} /> Add Customer
                </button>
            </div>

            {/* Stats */}
            <div className="rc-stats">
                <div className="rc-stat-card">
                    <Users size={18} style={{ color: '#1565C0' }} />
                    <div><span className="rc-stat-val">{totalCustomers}</span><span className="rc-stat-label">Total Customers</span></div>
                </div>
                <div className="rc-stat-card">
                    <IndianRupee size={18} style={{ color: '#2E7D32' }} />
                    <div><span className="rc-stat-val">₹{totalSpent.toLocaleString()}</span><span className="rc-stat-label">Total Revenue</span></div>
                </div>
                <div className="rc-stat-card">
                    <Heart size={18} style={{ color: '#D32F2F' }} />
                    <div><span className="rc-stat-val">{avgVisits}</span><span className="rc-stat-label">Avg Visits</span></div>
                </div>
            </div>

            {/* Search */}
            <div className="rc-search">
                <Search size={16} />
                <input placeholder="Search by name, phone, or email..." value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)} />
                {searchQuery && <button onClick={() => setSearchQuery('')}><X size={14} /></button>}
            </div>

            {/* Customer List */}
            {loading ? (
                <div className="rc-empty">Loading customers...</div>
            ) : filtered.length === 0 ? (
                <div className="rc-empty">
                    <Users size={48} style={{ color: '#E0E0E0' }} />
                    <p>{searchQuery ? 'No matching customers' : 'No customers yet'}</p>
                    {!searchQuery && <span>Add your first customer to start tracking loyalty</span>}
                </div>
            ) : (
                <div className="rc-list">
                    {filtered.map((customer) => {
                        const tier = tierColor(customer.loyalty_points || 0)
                        return (
                            <div key={customer.id} className="rc-card">
                                <div className="rc-card-left">
                                    <div className="rc-avatar" style={{ background: tier.bg, color: tier.color }}>
                                        {customer.name?.charAt(0)?.toUpperCase()}
                                    </div>
                                    <div className="rc-card-info">
                                        <div className="rc-card-name-row">
                                            <span className="rc-card-name">{customer.name}</span>
                                            <span className="rc-tier-badge" style={{ color: tier.color, background: tier.bg }}>
                                                <Award size={11} /> {tier.label}
                                            </span>
                                            {(customer.tags || []).map((tag: string) => (
                                                <span key={tag} className="rc-tag">{tag}</span>
                                            ))}
                                        </div>
                                        <div className="rc-card-meta">
                                            {customer.phone && <span><Phone size={12} /> {customer.phone}</span>}
                                            {customer.email && <span><Mail size={12} /> {customer.email}</span>}
                                            {customer.last_visit_at && (
                                                <span><Calendar size={12} /> Last: {new Date(customer.last_visit_at).toLocaleDateString('en-IN')}</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="rc-card-right">
                                    <div className="rc-card-stat">
                                        <span className="rc-cs-val">{customer.total_visits || 0}</span>
                                        <span className="rc-cs-label">Visits</span>
                                    </div>
                                    <div className="rc-card-stat">
                                        <span className="rc-cs-val">₹{(customer.total_spent || 0).toLocaleString()}</span>
                                        <span className="rc-cs-label">Spent</span>
                                    </div>
                                    <div className="rc-card-stat">
                                        <span className="rc-cs-val" style={{ color: '#E65100' }}>{customer.loyalty_points || 0}</span>
                                        <span className="rc-cs-label">Points</span>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* Add Modal */}
            {showAddModal && (
                <div className="ro-modal-overlay" onClick={resetForm}>
                    <div className="ro-modal" onClick={e => e.stopPropagation()}>
                        <h3>Add Customer</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div className="form-group">
                                <label className="label">Name *</label>
                                <input className="input" placeholder="Customer name" value={name} onChange={e => setName(e.target.value)} />
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Phone</label>
                                    <input className="input" placeholder="+91 98765 43210" value={phone} onChange={e => setPhone(e.target.value)} />
                                </div>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Email</label>
                                    <input className="input" placeholder="email@example.com" value={email} onChange={e => setEmail(e.target.value)} />
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Birthday</label>
                                    <input type="date" className="input" value={dob} onChange={e => setDob(e.target.value)} />
                                </div>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Anniversary</label>
                                    <input type="date" className="input" value={anniversary} onChange={e => setAnniversary(e.target.value)} />
                                </div>
                            </div>
                            <div className="form-group">
                                <label className="label">Tags</label>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                                    {tags.map(t => (
                                        <span key={t} className="rc-tag" style={{ cursor: 'pointer' }} onClick={() => setTags(tags.filter(x => x !== t))}>
                                            {t} ×
                                        </span>
                                    ))}
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input className="input" placeholder="VIP, Corporate, Food Blogger..." value={tagInput}
                                        onChange={e => setTagInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTag())} />
                                    <button className="btn" style={{ padding: '6px 12px', fontSize: '0.8125rem' }} onClick={addTag}>Add</button>
                                </div>
                            </div>
                        </div>
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={resetForm}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handleAdd}><Check size={16} /> Save Customer</button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .rc-page { padding: 24px 28px; max-width: 1200px; margin: 0 auto; }
                .rc-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
                .rc-header h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
                .rc-subtitle { font-size: 0.8125rem; color: var(--color-text-muted); }
                .rc-add-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; background: #D32F2F; color: white; border: none; cursor: pointer; font-family: inherit; }

                .rc-stats { display: flex; gap: 14px; margin-bottom: 20px; }
                .rc-stat-card { display: flex; align-items: center; gap: 12px; padding: 16px 20px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); flex: 1; }
                .rc-stat-val { font-size: 1.25rem; font-weight: 800; display: block; }
                .rc-stat-label { font-size: 0.6875rem; color: var(--color-text-muted); font-weight: 600; text-transform: uppercase; }

                .rc-search { display: flex; align-items: center; gap: 8px; padding: 10px 16px; background: var(--color-bg-elevated); border: 1px solid var(--color-border-light); border-radius: 10px; margin-bottom: 20px; }
                .rc-search input { flex: 1; border: none; background: none; outline: none; font-size: 0.875rem; font-family: inherit; }
                .rc-search button { background: none; border: none; cursor: pointer; color: var(--color-text-muted); }

                .rc-list { display: flex; flex-direction: column; gap: 10px; }
                .rc-card { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); transition: all 0.2s; }
                .rc-card:hover { box-shadow: var(--shadow-card); transform: translateY(-1px); }
                .rc-card-left { display: flex; align-items: center; gap: 14px; flex: 1; }
                .rc-avatar { width: 44px; height: 44px; min-width: 44px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 1.125rem; font-weight: 800; }
                .rc-card-info { flex: 1; }
                .rc-card-name-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
                .rc-card-name { font-weight: 700; font-size: 0.9375rem; }
                .rc-tier-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 0.625rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px; }
                .rc-tag { font-size: 0.625rem; font-weight: 600; padding: 2px 8px; border-radius: 4px; background: var(--color-bg-elevated); color: var(--color-text-secondary); }
                .rc-card-meta { display: flex; gap: 14px; flex-wrap: wrap; }
                .rc-card-meta span { font-size: 0.75rem; color: var(--color-text-muted); display: flex; align-items: center; gap: 4px; }

                .rc-card-right { display: flex; gap: 20px; }
                .rc-card-stat { display: flex; flex-direction: column; align-items: center; min-width: 60px; }
                .rc-cs-val { font-size: 1rem; font-weight: 800; }
                .rc-cs-label { font-size: 0.625rem; color: var(--color-text-muted); font-weight: 600; text-transform: uppercase; }

                .rc-empty { display: flex; flex-direction: column; align-items: center; padding: 60px; gap: 8px; text-align: center; }
                .rc-empty p { font-weight: 600; color: var(--color-text-muted); }
                .rc-empty span { font-size: 0.8125rem; color: var(--color-text-muted); }

                .ro-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
                .ro-modal { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: 28px; width: 480px; max-width: 90vw; }
                .ro-modal h3 { font-size: 1.125rem; font-weight: 700; margin-bottom: 16px; }
                .ro-modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
                .ro-modal-actions .btn { padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-family: inherit; border: 1px solid var(--color-border); background: var(--color-bg-elevated); font-size: 0.875rem; }
                .ro-confirm-pay { background: #2E7D32 !important; color: white !important; border-color: #2E7D32 !important; display: flex; align-items: center; gap: 6px; }

                @media (max-width: 768px) {
                    .rc-stats { flex-direction: column; }
                    .rc-card { flex-direction: column; gap: 14px; align-items: flex-start; }
                    .rc-card-right { width: 100%; justify-content: space-around; }
                }
            `}</style>
        </div>
    )
}
