import type { RestaurantExpense } from '@/types/operations'
import { errorMessage } from '@/lib/errorMessage'
import { businessDate } from '@hospitalityos/contracts/business-date'
import { useState, useCallback, useEffect, useRef } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { restaurantApi } from '@/lib/api'
import toast from 'react-hot-toast'
import {
    Receipt, Plus,
    Check, ChevronLeft, ChevronRight, Tag,
    TrendingDown, CreditCard, Banknote,
} from 'lucide-react'

const EXPENSE_CATEGORIES = [
    'Groceries & Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Spices & Condiments',
    'Beverages', 'Packaging', 'Gas & Fuel', 'Electricity', 'Water',
    'Rent', 'Staff Wages', 'Repairs & Maintenance', 'Cleaning Supplies',
    'Marketing', 'Delivery', 'Miscellaneous',
]

export default function RestaurantExpensesPage() {
    const { activeMess } = useAuthStore()
    const messId = activeMess?.id

    const [expenses, setExpenses] = useState<RestaurantExpense[]>([])
    const [loading, setLoading] = useState(true)
    const [selectedDate, setSelectedDate] = useState(() => businessDate(activeMess?.timezone || 'Asia/Kolkata'))
    const [loadError, setLoadError] = useState(false)
    const generation = useRef(0)
    const [showAddModal, setShowAddModal] = useState(false)
    const [filterCat, setFilterCat] = useState('')

    // Form state
    const [category, setCategory] = useState(EXPENSE_CATEGORIES[0])
    const [description, setDescription] = useState('')
    const [amount, setAmount] = useState<number>(0)
    const [payMethod, setPayMethod] = useState('cash')
    const [vendorName, setVendorName] = useState('')

    const invalidateExpenses = useCallback(() => { generation.current++ }, [])
    const fetchExpenses = useCallback(async () => {
        if (!messId) return
        const run = ++generation.current
        try {
            setLoading(true); setLoadError(false)
            const data = await restaurantApi.getExpenses({ messId, date: selectedDate })
            if (run === generation.current) setExpenses(data)
        } catch { if (run === generation.current) { setExpenses([]); setLoadError(true) } }
        finally { if (run === generation.current) setLoading(false) }
    }, [messId, selectedDate])

    useEffect(() => {
        void fetchExpenses()
        return invalidateExpenses
    }, [fetchExpenses, invalidateExpenses])


    const handleAdd = async () => {
        if (!amount || amount <= 0) { toast.error('Enter a valid amount'); return }
        try {
            const recorded = await restaurantApi.createExpense({
                messId, category, description: description || null,
                amount, paymentMethod: payMethod, vendorName: vendorName || null,
            })
            toast.success('Expense recorded!')
            resetForm()
            if (recorded.date !== selectedDate) setSelectedDate(recorded.date)
            else void fetchExpenses()
        } catch (err) { toast.error(errorMessage(err)) }
    }

    const resetForm = () => {
        setShowAddModal(false)
        setCategory(EXPENSE_CATEGORIES[0]); setDescription(''); setAmount(0)
        setPayMethod('cash'); setVendorName('')
    }

    const changeDate = (offset: number) => {
        const d = new Date(selectedDate)
        d.setDate(d.getDate() + offset)
        setSelectedDate(d.toISOString().split('T')[0])
    }

    const isToday = selectedDate === businessDate(activeMess?.timezone || 'Asia/Kolkata')

    const filtered = filterCat
        ? expenses.filter((e) => e.category === filterCat)
        : expenses

    const totalAmount = filtered.reduce((s: number, e) => s + (e.amount || 0), 0)
    const cashTotal = filtered.filter((e) => e.payment_method === 'cash').reduce((s: number, e) => s + (e.amount || 0), 0)
    const digitalTotal = totalAmount - cashTotal

    // Category breakdown
    const catBreakdown = EXPENSE_CATEGORIES.map(cat => ({
        category: cat,
        total: expenses.filter((e) => e.category === cat).reduce((s: number, e) => s + (e.amount || 0), 0),
        count: expenses.filter((e) => e.category === cat).length,
    })).filter(c => c.count > 0).sort((a, b) => b.total - a.total)

    return (
        <div className="re-page">
            <div className="re-header">
                <div>
                    <h1><Receipt size={24} /> Daily Expenses</h1>
                    <p className="re-sub">{activeMess?.name || 'All Outlets'}</p>
                </div>
                <button className="btn re-add-btn" onClick={() => setShowAddModal(true)}>
                    <Plus size={16} /> Record Expense
                </button>
            </div>

            {loadError && <p role="alert">Expenses could not be loaded. <button onClick={() => void fetchExpenses()}>Retry expenses</button></p>}
            {/* Date Nav */}
            <div className="re-date-nav">
                <button onClick={() => changeDate(-1)}><ChevronLeft size={18} /></button>
                <div className="re-date-label">
                    <span className="re-date-text">
                        {isToday ? 'Today' : new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                    </span>
                    <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} className="re-date-input" />
                </div>
                <button onClick={() => changeDate(1)}><ChevronRight size={18} /></button>
            </div>

            {/* Stats */}
            <div className="re-stats">
                <div className="re-stat-card red">
                    <TrendingDown size={18} />
                    <div><span className="re-stat-val">₹{totalAmount.toLocaleString()}</span><span className="re-stat-label">Total Expenses</span></div>
                </div>
                <div className="re-stat-card">
                    <Banknote size={18} />
                    <div><span className="re-stat-val">₹{cashTotal.toLocaleString()}</span><span className="re-stat-label">Cash Paid</span></div>
                </div>
                <div className="re-stat-card">
                    <CreditCard size={18} />
                    <div><span className="re-stat-val">₹{digitalTotal.toLocaleString()}</span><span className="re-stat-label">Digital Paid</span></div>
                </div>
                <div className="re-stat-card">
                    <Receipt size={18} />
                    <div><span className="re-stat-val">{filtered.length}</span><span className="re-stat-label">Entries</span></div>
                </div>
            </div>

            {/* Category breakdown + expense list layout */}
            <div className="re-content">
                {/* Left: Category breakdown */}
                <div className="re-categories">
                    <h3>By Category</h3>
                    <div className="re-cat-list">
                        <button className={`re-cat-item ${filterCat === '' ? 'active' : ''}`} onClick={() => setFilterCat('')}>
                            <span>All</span><strong>₹{totalAmount.toLocaleString()}</strong>
                        </button>
                        {catBreakdown.map(c => (
                            <button key={c.category} className={`re-cat-item ${filterCat === c.category ? 'active' : ''}`}
                                onClick={() => setFilterCat(c.category)}>
                                <span>{c.category} <small>({c.count})</small></span>
                                <strong>₹{c.total.toLocaleString()}</strong>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Right: Expense list */}
                <div className="re-list-panel">
                    {loading ? (
                        <div className="re-empty">Loading...</div>
                    ) : loadError ? null : filtered.length === 0 ? (
                        <div className="re-empty">
                            <Receipt size={48} style={{ color: '#E0E0E0' }} />
                            <p>No expenses recorded</p>
                            <button className="btn re-add-btn" onClick={() => setShowAddModal(true)}>
                                <Plus size={16} /> Add Expense
                            </button>
                        </div>
                    ) : (
                        <div className="re-list">
                            {filtered.map((exp) => (
                                <div key={exp.id} className="re-expense-card">
                                    <div className="re-exp-left">
                                        <span className="re-exp-cat"><Tag size={12} /> {exp.category}</span>
                                        {exp.description && <span className="re-exp-desc">{exp.description}</span>}
                                        <div className="re-exp-meta">
                                            {exp.vendor_name && <span>{exp.vendor_name}</span>}
                                            <span className="re-exp-method">{exp.payment_method}</span>
                                            <span>{new Date(exp.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                                        </div>
                                    </div>
                                    <div className="re-exp-amount">₹{(exp.amount || 0).toLocaleString()}</div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Add Modal */}
            {showAddModal && (
                <div className="ro-modal-overlay" onClick={resetForm}>
                    <div className="ro-modal" onClick={e => e.stopPropagation()}>
                        <h3>Record Expense</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div className="form-group">
                                <label className="label">Category</label>
                                <select className="input" value={category} onChange={e => setCategory(e.target.value)}>
                                    {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                            <div style={{ display: 'flex', gap: 12 }}>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Amount (₹) *</label>
                                    <input type="number" className="input" value={amount || ''} min={0} placeholder="0"
                                        onChange={e => setAmount(Number(e.target.value))} />
                                </div>
                                <div className="form-group" style={{ flex: 1 }}>
                                    <label className="label">Payment Method</label>
                                    <select className="input" value={payMethod} onChange={e => setPayMethod(e.target.value)}>
                                        <option value="cash">Cash</option>
                                        <option value="upi">UPI</option>
                                        <option value="card">Card</option>
                                        <option value="bank_transfer">Bank Transfer</option>
                                        <option value="credit">Credit (On-Account)</option>
                                    </select>
                                </div>
                            </div>
                            <div className="form-group">
                                <label className="label">Description</label>
                                <input className="input" placeholder="e.g. 5kg tomatoes, LPG cylinder refill..." value={description}
                                    onChange={e => setDescription(e.target.value)} />
                            </div>
                            <div className="form-group">
                                <label className="label">Vendor / Supplier</label>
                                <input className="input" placeholder="Vendor name (optional)" value={vendorName}
                                    onChange={e => setVendorName(e.target.value)} />
                            </div>
                        </div>
                        <div className="ro-modal-actions">
                            <button className="btn" onClick={resetForm}>Cancel</button>
                            <button className="btn ro-confirm-pay" onClick={handleAdd}>
                                <Check size={16} /> Save Expense
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .re-page { padding: 24px 28px; max-width: 1300px; margin: 0 auto; }
                .re-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
                .re-header h1 { font-size: 1.5rem; font-weight: 800; display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
                .re-sub { font-size: 0.8125rem; color: var(--color-text-muted); }
                .re-add-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 10px; font-size: 0.8125rem; font-weight: 600; background: #D32F2F; color: white; border: none; cursor: pointer; font-family: inherit; }

                .re-date-nav { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
                .re-date-nav > button { width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--color-border-light); background: var(--color-bg-elevated); cursor: pointer; display: flex; align-items: center; justify-content: center; }
                .re-date-label { display: flex; align-items: center; gap: 8px; }
                .re-date-text { font-weight: 700; font-size: 1rem; }
                .re-date-input { font-size: 0.8125rem; border: 1px solid var(--color-border-light); border-radius: 6px; padding: 4px 8px; font-family: inherit; }

                .re-stats { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
                .re-stat-card { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); flex: 1; min-width: 150px; }
                .re-stat-card.red svg { color: #D32F2F; }
                .re-stat-val { font-size: 1.125rem; font-weight: 800; display: block; }
                .re-stat-label { font-size: 0.625rem; color: var(--color-text-muted); font-weight: 600; text-transform: uppercase; }

                .re-content { display: flex; gap: 20px; }
                .re-categories { width: 260px; min-width: 260px; }
                .re-categories h3 { font-size: 0.875rem; font-weight: 700; margin-bottom: 10px; color: var(--color-text-secondary); }
                .re-cat-list { display: flex; flex-direction: column; gap: 4px; }
                .re-cat-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-radius: 8px; border: 1px solid transparent; background: none; cursor: pointer; font-family: inherit; font-size: 0.8125rem; color: var(--color-text-secondary); transition: all 0.15s; text-align: left; }
                .re-cat-item:hover { background: var(--color-bg-elevated); }
                .re-cat-item.active { background: #FBE9E7; border-color: #FFCDD2; color: #D32F2F; }
                .re-cat-item strong { font-weight: 700; font-size: 0.8125rem; }
                .re-cat-item small { color: var(--color-text-muted); }

                .re-list-panel { flex: 1; }
                .re-list { display: flex; flex-direction: column; gap: 8px; }
                .re-expense-card { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; background: var(--color-bg-card); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); transition: all 0.15s; }
                .re-expense-card:hover { box-shadow: var(--shadow-card); }
                .re-exp-left { display: flex; flex-direction: column; gap: 4px; }
                .re-exp-cat { font-size: 0.8125rem; font-weight: 700; display: flex; align-items: center; gap: 6px; }
                .re-exp-desc { font-size: 0.8125rem; color: var(--color-text-secondary); }
                .re-exp-meta { display: flex; gap: 10px; font-size: 0.6875rem; color: var(--color-text-muted); }
                .re-exp-method { text-transform: uppercase; font-weight: 600; background: var(--color-bg-elevated); padding: 1px 6px; border-radius: 3px; }
                .re-exp-amount { font-size: 1.125rem; font-weight: 800; color: #D32F2F; white-space: nowrap; }

                .re-empty { display: flex; flex-direction: column; align-items: center; padding: 60px; gap: 12px; text-align: center; }
                .re-empty p { font-weight: 600; color: var(--color-text-muted); }

                .ro-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
                .ro-modal { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: 28px; width: 480px; max-width: 90vw; }
                .ro-modal h3 { font-size: 1.125rem; font-weight: 700; margin-bottom: 16px; }
                .ro-modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
                .ro-modal-actions .btn { padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-family: inherit; border: 1px solid var(--color-border); background: var(--color-bg-elevated); font-size: 0.875rem; }
                .ro-confirm-pay { background: #2E7D32 !important; color: white !important; border-color: #2E7D32 !important; display: flex; align-items: center; gap: 6px; }

                @media (max-width: 768px) {
                    .re-content { flex-direction: column; }
                    .re-categories { width: 100%; min-width: 100%; }
                    .re-cat-list { flex-direction: row; overflow-x: auto; gap: 6px; }
                    .re-cat-item { white-space: nowrap; }
                }
            `}</style>
        </div>
    )
}
