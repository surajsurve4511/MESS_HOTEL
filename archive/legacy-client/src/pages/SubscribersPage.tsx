import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
    Users, UserPlus, CreditCard, ClipboardList, Plus, X, Pencil, Trash2,
    Phone, Calendar, CheckCircle2, XCircle, Banknote, Search, Receipt
} from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { subscribersApi, billingApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const TABS = [
    { key: 'members', label: 'Members', icon: Users },
    { key: 'plans', label: 'Meal Plans', icon: CreditCard },
    { key: 'billing', label: 'Billing', icon: Receipt },
] as const
type TabKey = typeof TABS[number]['key']

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
    active: { bg: '#E8F5E9', color: '#2E7D32' },
    paused: { bg: '#FFF3E0', color: '#E65100' },
    cancelled: { bg: '#FFEBEE', color: '#C62828' },
    expired: { bg: '#ECEFF1', color: '#546E7A' },
}

export default function SubscribersPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [activeTab, setActiveTab] = useState<TabKey>('members')
    const [modalState, setModalState] = useState<any>(null)
    const [searchTerm, setSearchTerm] = useState('')

    const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
    const messId = activeMess?.id || messes?.[0]?.id

    const { data: subscribers = [], isLoading } = useQuery({
        queryKey: ['subscribers', messId],
        queryFn: () => subscribersApi.list(messId),
        enabled: !!messId,
    })

    const { data: plans = [] } = useQuery({
        queryKey: ['plans', messId],
        queryFn: () => subscribersApi.plans.list(messId),
        enabled: !!messId,
    })

    if (!messId) return <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}><div className="spinner spinner-dark spinner-lg" /></div>

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper"><Users size={28} /></div>
                    <div>
                        <h1 className="page-title">Subscribers</h1>
                        <p className="page-subtitle">{subscribers.length} members enrolled • {plans.length} plans</p>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    {activeTab === 'members' && (
                        <button className="btn-primary" onClick={() => setModalState({ type: 'addMember' })} style={{ gap: 6 }}><Plus size={16} /> Add Member</button>
                    )}
                    {activeTab === 'plans' && (
                        <button className="btn-primary" onClick={() => setModalState({ type: 'addPlan' })} style={{ gap: 6 }}><Plus size={16} /> New Plan</button>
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
                            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 16px', borderRadius: 'var(--radius-sm)', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: isActive ? 700 : 600, background: isActive ? 'var(--color-bg-card)' : 'transparent', color: isActive ? 'var(--color-primary)' : 'var(--color-text-muted)', boxShadow: isActive ? 'var(--shadow-xs)' : 'none', transition: 'all 0.15s' }}>
                            <Icon size={16} /> {tab.label}
                        </button>
                    )
                })}
            </div>

            {(activeTab === 'members') && (
                <div style={{ marginBottom: 20, maxWidth: 420, position: 'relative' }}>
                    <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
                    <input className="input-field" style={{ paddingLeft: 38, fontSize: '0.8125rem' }} placeholder="Search members..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                </div>
            )}

            {activeTab === 'members' && <MembersTab subscribers={subscribers} loading={isLoading} search={searchTerm} onEdit={(s: any) => setModalState({ type: 'editMember', subscriber: s })} plans={plans} />}
            {activeTab === 'plans' && <PlansTab plans={plans} messId={messId} />}
            {activeTab === 'billing' && <BillingTab messId={messId} />}

            {modalState?.type === 'addMember' && <MemberModal messId={messId} plans={plans} onClose={() => setModalState(null)} />}
            {modalState?.type === 'editMember' && <MemberModal messId={messId} plans={plans} editData={modalState.subscriber} onClose={() => setModalState(null)} />}
            {modalState?.type === 'addPlan' && <PlanModal messId={messId} onClose={() => setModalState(null)} />}
        </div>
    )
}

/* ===== Members Tab ===== */
function MembersTab({ subscribers, loading, search, onEdit, plans }: any) {
    const queryClient = useQueryClient()
    const deleteMutation = useMutation({
        mutationFn: subscribersApi.delete,
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['subscribers'] }); toast.success('Member removed') },
        onError: (err: any) => toast.error(err.message),
    })

    const filtered = subscribers.filter((s: any) => s.name?.toLowerCase().includes(search.toLowerCase()) || s.phone?.includes(search))

    if (loading) return <div style={{ textAlign: 'center', padding: 60 }}><div className="spinner spinner-dark spinner-lg" /></div>

    if (filtered.length === 0) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                <UserPlus size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No members yet</h3>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Add your first subscriber to get started.</p>
            </div>
        )
    }

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
            {filtered.map((sub: any) => {
                const st = STATUS_COLORS[sub.status] || STATUS_COLORS.active
                return (
                    <div className="card" key={sub.id} style={{ padding: '18px 20px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                            <h4 style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{sub.name}</h4>
                            <span style={{ fontSize: '0.625rem', fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: st.bg, color: st.color, textTransform: 'uppercase' }}>{sub.status}</span>
                        </div>
                        {sub.phone && <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}><Phone size={12} /> {sub.phone}</p>}
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginBottom: 2 }}>
                            <strong>Plan:</strong> {sub.plan_name || 'No plan'}
                            {sub.price_monthly > 0 && <span style={{ marginLeft: 6 }}>₹{sub.price_monthly}/mo</span>}
                        </p>
                        {sub.plan_name && sub.meals_included && (
                            <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                                {(typeof sub.meals_included === 'string' ? JSON.parse(sub.meals_included) : sub.meals_included).map((m: string) => (
                                    <span key={m} className="badge badge-primary" style={{ fontSize: '0.5625rem' }}>{m}</span>
                                ))}
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-border-light)' }}>
                            <button onClick={() => onEdit(sub)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 600, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}><Pencil size={12} /> Edit</button>
                            <button onClick={() => { if (window.confirm(`Remove "${sub.name}"?`)) deleteMutation.mutate(sub.id) }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', fontWeight: 600, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}><Trash2 size={12} /> Remove</button>
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

/* ===== Plans Tab ===== */
function PlansTab({ plans, messId }: { plans: any[]; messId: string }) {
    const queryClient = useQueryClient()
    const deleteMutation = useMutation({
        mutationFn: subscribersApi.plans.delete,
        onSuccess: (data) => { queryClient.invalidateQueries({ queryKey: ['plans'] }); toast.success(data.message) },
        onError: (err: any) => toast.error(err.message),
    })

    if (plans.length === 0) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                <CreditCard size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No meal plans</h3>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Create plans like "Full Day", "Lunch Only", etc.</p>
            </div>
        )
    }

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
            {plans.map((plan: any) => {
                const meals = typeof plan.meals_included === 'string' ? JSON.parse(plan.meals_included) : (plan.meals_included || [])
                return (
                    <div className="card" key={plan.id} style={{ padding: '20px' }}>
                        <h4 style={{ fontWeight: 700, fontSize: '1rem', marginBottom: 8 }}>{plan.name}</h4>
                        <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                            {meals.map((m: string) => <span key={m} className="badge badge-primary">{m}</span>)}
                        </div>
                        <div style={{ display: 'flex', gap: 20, marginBottom: 8 }}>
                            <div><span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Monthly</span><p style={{ fontWeight: 800, fontSize: '1.125rem', color: 'var(--color-primary)' }}>₹{plan.price_monthly}</p></div>
                            <div><span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Per Meal</span><p style={{ fontWeight: 800, fontSize: '1.125rem' }}>₹{plan.price_per_meal}</p></div>
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Absence credits: {plan.absence_credit ? '✅ Yes' : '❌ No'}</p>
                        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-border-light)' }}>
                            <button onClick={() => { if (window.confirm(`Delete "${plan.name}"?`)) deleteMutation.mutate(plan.id) }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', fontWeight: 600, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}><Trash2 size={12} /> Delete</button>
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

/* ===== Billing Tab ===== */
function BillingTab({ messId }: { messId: string }) {
    const queryClient = useQueryClient()
    const now = new Date()
    const [selectedMonth, setSelectedMonth] = useState(format(now, 'yyyy-MM') + '-01')
    const [payModal, setPayModal] = useState<any>(null)

    const { data: invoices = [], isLoading } = useQuery({
        queryKey: ['invoices', messId, selectedMonth],
        queryFn: () => billingApi.invoices(messId, selectedMonth),
        enabled: !!messId,
    })

    const generateMutation = useMutation({
        mutationFn: () => billingApi.generate(messId, selectedMonth),
        onSuccess: (data) => { queryClient.invalidateQueries({ queryKey: ['invoices'] }); toast.success(data.message) },
        onError: (err: any) => toast.error(err.message),
    })

    const invoiceStatusColors: Record<string, { bg: string; color: string }> = {
        generated: { bg: '#E3F2FD', color: '#1565C0' },
        paid: { bg: '#E8F5E9', color: '#2E7D32' },
        overdue: { bg: '#FFEBEE', color: '#C62828' },
    }

    return (
        <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <label className="label" style={{ marginBottom: 0 }}>Month:</label>
                <input type="month" className="input-field" style={{ width: 180 }}
                    value={selectedMonth.slice(0, 7)} onChange={(e) => setSelectedMonth(e.target.value + '-01')} />
                <button className="btn-primary" onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending} style={{ gap: 6 }}>
                    <Receipt size={16} /> Generate Invoices
                </button>
            </div>

            {isLoading ? (
                <div style={{ textAlign: 'center', padding: 60 }}><div className="spinner spinner-dark spinner-lg" /></div>
            ) : invoices.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                    <Receipt size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                    <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No invoices</h3>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Click "Generate Invoices" to create invoices from this month's attendance data.</p>
                </div>
            ) : (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                        <thead>
                            <tr style={{ background: 'var(--color-bg-secondary)', textAlign: 'left' }}>
                                <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Member</th>
                                <th style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Plan</th>
                                <th style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'center' }}>Present</th>
                                <th style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'center' }}>Absent</th>
                                <th style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>Amount</th>
                                <th style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Status</th>
                                <th style={{ padding: '10px 20px', fontWeight: 700, color: 'var(--color-text-secondary)' }}></th>
                            </tr>
                        </thead>
                        <tbody>
                            {invoices.map((inv: any, i: number) => {
                                const sc = invoiceStatusColors[inv.status] || invoiceStatusColors.generated
                                return (
                                    <tr key={inv.id} style={{ borderTop: i > 0 ? '1px solid var(--color-border-light)' : 'none' }}>
                                        <td style={{ padding: '10px 20px', fontWeight: 600 }}>{inv.subscriber_name}</td>
                                        <td style={{ padding: '10px 12px', color: 'var(--color-text-muted)' }}>{inv.plan_name || '—'}</td>
                                        <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#2E7D32' }}>{inv.present_count}</td>
                                        <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#C62828' }}>{inv.absent_count}</td>
                                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: '0.875rem' }}>₹{parseFloat(inv.amount_due).toFixed(0)}</td>
                                        <td style={{ padding: '10px 12px' }}>
                                            <span style={{ fontSize: '0.625rem', fontWeight: 800, padding: '3px 8px', borderRadius: 4, background: sc.bg, color: sc.color, textTransform: 'uppercase' }}>{inv.status}</span>
                                        </td>
                                        <td style={{ padding: '10px 20px' }}>
                                            {inv.status !== 'paid' && (
                                                <button onClick={() => setPayModal(inv)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 700, fontSize: '0.75rem', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
                                                    <Banknote size={14} /> Pay
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {payModal && <PaymentModal invoice={payModal} onClose={() => setPayModal(null)} />}
        </div>
    )
}

/* ===== Payment Modal ===== */
function PaymentModal({ invoice, onClose }: { invoice: any; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [form, setForm] = useState({ amount: parseFloat(invoice.amount_due).toFixed(0), method: 'cash', reference: '' })
    const [submitting, setSubmitting] = useState(false)

    const mutation = useMutation({
        mutationFn: () => billingApi.pay({ invoiceId: invoice.id, amount: parseFloat(form.amount), method: form.method, reference: form.reference }),
        onSuccess: (data) => { queryClient.invalidateQueries({ queryKey: ['invoices'] }); toast.success(data.message); onClose() },
        onError: (err: any) => { toast.error(err.message); setSubmitting(false) },
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 420 }}>
                <div className="modal-header">
                    <h2>💰 Record Payment</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 16 }}>
                        <strong>{invoice.subscriber_name}</strong> — ₹{parseFloat(invoice.amount_due).toFixed(0)} due
                    </p>
                    <form id="pay-form" onSubmit={(e) => { e.preventDefault(); setSubmitting(true); mutation.mutate() }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div>
                                <label className="label">Amount (₹)</label>
                                <input className="input-field" type="number" min="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Method</label>
                                <select className="input-field" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                                    <option value="cash">Cash</option>
                                    <option value="upi">UPI</option>
                                    <option value="card">Card</option>
                                    <option value="bank_transfer">Bank Transfer</option>
                                </select>
                            </div>
                            <div>
                                <label className="label">Reference / Transaction ID</label>
                                <input className="input-field" placeholder="Optional" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
                            </div>
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="pay-form" disabled={submitting}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Record Payment'}
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Add/Edit Member Modal ===== */
function MemberModal({ messId, plans, editData, onClose }: { messId: string; plans: any[]; editData?: any; onClose: () => void }) {
    const queryClient = useQueryClient()
    const isEdit = !!editData
    const [form, setForm] = useState({
        name: editData?.name || '', phone: editData?.phone || '',
        planId: editData?.plan_id || '', status: editData?.status || 'active',
    })
    const [submitting, setSubmitting] = useState(false)

    const mutation = useMutation({
        mutationFn: () => isEdit
            ? subscribersApi.update(editData.id, { name: form.name, phone: form.phone, planId: form.planId, status: form.status })
            : subscribersApi.create({ messId, name: form.name, phone: form.phone, planId: form.planId || null }),
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['subscribers'] }); toast.success(isEdit ? 'Updated!' : 'Member added!'); onClose() },
        onError: (err: any) => { toast.error(err.message); setSubmitting(false) },
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 480 }}>
                <div className="modal-header">
                    <h2>{isEdit ? 'Edit Member' : 'Add Member'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="member-form" onSubmit={(e) => { e.preventDefault(); if (!form.name) return toast.error('Name required'); setSubmitting(true); mutation.mutate() }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                            <div style={{ gridColumn: 'span 2' }}>
                                <label className="label">Full Name</label>
                                <input className="input-field" placeholder="e.g., Rahul Sharma" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Phone</label>
                                <input className="input-field" placeholder="9876543210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Meal Plan</label>
                                <select className="input-field" value={form.planId} onChange={(e) => setForm({ ...form, planId: e.target.value })}>
                                    <option value="">No plan</option>
                                    {plans.map((p: any) => <option key={p.id} value={p.id}>{p.name} — ₹{p.price_monthly}/mo</option>)}
                                </select>
                            </div>
                            {isEdit && (
                                <div>
                                    <label className="label">Status</label>
                                    <select className="input-field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                                        <option value="active">Active</option>
                                        <option value="paused">Paused</option>
                                        <option value="cancelled">Cancelled</option>
                                    </select>
                                </div>
                            )}
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="member-form" disabled={submitting}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isEdit ? 'Save Changes' : 'Add Member')}
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Add Plan Modal ===== */
function PlanModal({ messId, onClose }: { messId: string; onClose: () => void }) {
    const queryClient = useQueryClient()
    const MEAL_OPTIONS = ['breakfast', 'lunch', 'snacks', 'dinner']
    const [form, setForm] = useState({ name: '', meals_included: ['breakfast', 'lunch', 'dinner'], price_monthly: '', price_per_meal: '', absence_credit: false })
    const [submitting, setSubmitting] = useState(false)

    const toggleMeal = (meal: string) => {
        setForm(prev => ({
            ...prev,
            meals_included: prev.meals_included.includes(meal)
                ? prev.meals_included.filter(m => m !== meal)
                : [...prev.meals_included, meal]
        }))
    }

    const mutation = useMutation({
        mutationFn: () => subscribersApi.plans.create({ messId, ...form, price_monthly: parseFloat(form.price_monthly) || 0, price_per_meal: parseFloat(form.price_per_meal) || 0 }),
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['plans'] }); toast.success('Plan created!'); onClose() },
        onError: (err: any) => { toast.error(err.message); setSubmitting(false) },
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                    <h2>New Meal Plan</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="plan-form" onSubmit={(e) => { e.preventDefault(); if (!form.name) return toast.error('Name required'); setSubmitting(true); mutation.mutate() }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div><label className="label">Plan Name</label><input className="input-field" placeholder="e.g., Full Day, Lunch Only" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                            <div>
                                <label className="label">Meals Included</label>
                                <div style={{ display: 'flex', gap: 8 }}>
                                    {MEAL_OPTIONS.map(meal => (
                                        <button key={meal} type="button" onClick={() => toggleMeal(meal)}
                                            style={{
                                                padding: '6px 14px', borderRadius: 'var(--radius-sm)', border: '1.5px solid', cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.75rem', fontWeight: 700, textTransform: 'capitalize',
                                                borderColor: form.meals_included.includes(meal) ? 'var(--color-primary)' : 'var(--color-border)',
                                                background: form.meals_included.includes(meal) ? 'var(--color-primary-50)' : 'transparent',
                                                color: form.meals_included.includes(meal) ? 'var(--color-primary)' : 'var(--color-text-muted)'
                                            }}>
                                            {meal}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                                <div><label className="label">Monthly Price (₹)</label><input className="input-field" type="number" min="0" placeholder="3000" value={form.price_monthly} onChange={(e) => setForm({ ...form, price_monthly: e.target.value })} /></div>
                                <div><label className="label">Per Meal Price (₹)</label><input className="input-field" type="number" min="0" placeholder="50" value={form.price_per_meal} onChange={(e) => setForm({ ...form, price_per_meal: e.target.value })} /></div>
                            </div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' }}>
                                <input type="checkbox" checked={form.absence_credit} onChange={(e) => setForm({ ...form, absence_credit: e.target.checked })} />
                                Give absence credits (deduct per-meal price for absent days)
                            </label>
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
                    <button className="btn-primary" type="submit" form="plan-form" disabled={submitting}>
                        {submitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Create Plan'}
                    </button>
                </div>
            </div>
        </div>
    )
}
