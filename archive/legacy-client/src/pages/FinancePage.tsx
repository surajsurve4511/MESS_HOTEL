import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { IndianRupee, FileText, CheckCircle, Clock, FileWarning, Search, CreditCard, ChevronDown, ChevronRight, Calculator } from 'lucide-react'
import toast from 'react-hot-toast'
import { format, startOfMonth, formatISO } from 'date-fns'
import { billingApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function FinancePage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [selectedMonth, setSelectedMonth] = useState(format(startOfMonth(new Date()), 'yyyy-MM-01'))
    const [search, setSearch] = useState('')
    const [showPayModal, setShowPayModal] = useState<any>(null)

    const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
    const messIdToUse = activeMess?.id || messes?.[0]?.id

    const { data: invoices = [], isLoading } = useQuery({
        queryKey: ['invoices', messIdToUse, selectedMonth],
        queryFn: () => billingApi.invoices(messIdToUse!, selectedMonth),
        enabled: !!messIdToUse,
    })

    const generateMutation = useMutation({
        mutationFn: () => billingApi.generate(messIdToUse!, selectedMonth),
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['invoices'] })
            toast.success(data.message || 'Invoices generated successfully')
        },
        onError: (err: any) => toast.error(err.message || 'Generation failed'),
    })

    const filtered = invoices.filter((inv: any) => 
        inv.subscriber_name?.toLowerCase().includes(search.toLowerCase()) ||
        inv.subscriber_phone?.includes(search)
    )

    const totalDue = invoices.reduce((sum: number, inv: any) => sum + (inv.status !== 'paid' ? parseFloat(inv.amount_due) : 0), 0)
    const totalCollected = invoices.reduce((sum: number, inv: any) => sum + (inv.status === 'paid' ? parseFloat(inv.amount_due) : 0), 0)
    const paidCount = invoices.filter((i: any) => i.status === 'paid').length
    const unpaidCount = invoices.filter((i: any) => i.status !== 'paid').length

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper" style={{ background: '#E8F5E9', color: '#2E7D32' }}>
                        <IndianRupee size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Finance & Billing</h1>
                        <p className="page-subtitle">Monthly invoices and payment collection</p>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 12 }}>
                    <input type="month" className="input-field" 
                        value={selectedMonth.substring(0, 7)}
                        onChange={(e) => setSelectedMonth(`${e.target.value}-01`)}
                        style={{ width: 'auto', paddingTop: 6, paddingBottom: 6 }}
                    />
                    <button className="btn-primary" onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending || !messIdToUse}>
                        <Calculator size={18} /> Auto-Generate Bills
                    </button>
                </div>
            </header>

            {invoices.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
                    <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div style={{ background: '#FFF3E0', color: '#E65100', width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <FileWarning size={24} />
                        </div>
                        <div>
                            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Pending Collection</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#E65100' }}>₹{totalDue.toLocaleString()}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>From {unpaidCount} invoices</div>
                        </div>
                    </div>
                    
                    <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div style={{ background: '#E8F5E9', color: '#2E7D32', width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <CheckCircle size={24} />
                        </div>
                        <div>
                            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Collected</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#2E7D32' }}>₹{totalCollected.toLocaleString()}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>From {paidCount} invoices</div>
                        </div>
                    </div>
                </div>
            )}

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border-light)', display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ position: 'relative', flex: 1, maxWidth: 400 }}>
                        <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                        <input type="text" className="input-field" placeholder="Search subscriber..." 
                            value={search} onChange={e => setSearch(e.target.value)}
                            style={{ paddingLeft: 38, paddingTop: 8, paddingBottom: 8 }} />
                    </div>
                </div>

                {isLoading ? (
                    <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner spinner-dark" /></div>
                ) : filtered.length === 0 ? (
                    <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                        <FileText size={48} style={{ opacity: 0.2, margin: '0 auto 16px' }} />
                        <h3 style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>No invoices found</h3>
                        <p style={{ fontSize: '0.875rem' }}>Click "Auto-Generate Bills" to calculate fees based on attendance for {format(new Date(selectedMonth), 'MMMM yyyy')}</p>
                    </div>
                ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                        <thead>
                            <tr style={{ background: 'var(--color-bg-secondary)', borderBottom: '1px solid var(--color-border-light)' }}>
                                <th style={{ padding: '12px 20px', textAlign: 'left', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Subscriber</th>
                                <th style={{ padding: '12px 20px', textAlign: 'left', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Plan details</th>
                                <th style={{ padding: '12px 20px', textAlign: 'center', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Attendance</th>
                                <th style={{ padding: '12px 20px', textAlign: 'right', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Amount Due</th>
                                <th style={{ padding: '12px 20px', textAlign: 'center', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Status</th>
                                <th style={{ padding: '12px 20px', textAlign: 'right', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((inv: any) => (
                                <tr key={inv.id} style={{ borderBottom: '1px solid var(--color-border-light)' }}>
                                    <td style={{ padding: '12px 20px' }}>
                                        <div style={{ fontWeight: 700, color: 'var(--color-text)' }}>{inv.subscriber_name}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{inv.subscriber_phone}</div>
                                    </td>
                                    <td style={{ padding: '12px 20px' }}>
                                        <div style={{ fontWeight: 600 }}>{inv.plan_name || 'Custom Plan'}</div>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'center' }}>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--color-bg-secondary)', padding: '4px 8px', borderRadius: 4 }}>
                                            <span style={{ color: '#2E7D32', fontWeight: 700 }} title="Present">{inv.present_count} P</span>
                                            <span style={{ color: '#C62828', fontWeight: 700 }} title="Absent">{inv.absent_count} A</span>
                                        </div>
                                        {parseFloat(inv.credits) > 0 && (
                                            <div style={{ fontSize: '0.6875rem', color: '#E65100', marginTop: 4 }}>-₹{inv.credits} (absence credit)</div>
                                        )}
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'right' }}>
                                        <div style={{ fontSize: '1.0625rem', fontWeight: 800 }}>₹{parseFloat(inv.amount_due).toLocaleString()}</div>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'center' }}>
                                        <span className={`badge ${inv.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>
                                            {inv.status.toUpperCase()}
                                        </span>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'right' }}>
                                        {inv.status !== 'paid' && (
                                            <button className="btn-primary" style={{ padding: '6px 14px', fontSize: '0.75rem', borderRadius: 6 }} 
                                                onClick={() => setShowPayModal(inv)}>
                                                Record Payment
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {showPayModal && (
                <PaymentModal invoice={showPayModal} onClose={() => setShowPayModal(null)} />
            )}
        </div>
    )
}

function PaymentModal({ invoice, onClose }: { invoice: any, onClose: () => void }) {
    const queryClient = useQueryClient()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        amount: parseFloat(invoice.amount_due),
        method: 'cash',
        reference: ''
    })

    const mutation = useMutation({
        mutationFn: billingApi.pay,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['invoices'] })
            toast.success(data.message || 'Payment recorded')
            onClose()
        },
        onError: (err: any) => {
            toast.error(err.message || 'Payment failed')
            setIsSubmitting(false)
        }
    })

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 400 }}>
                <div className="modal-header">
                    <h2>Record Payment</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}>✕</button>
                </div>
                <div className="modal-body">
                    <div style={{ background: 'var(--color-bg-secondary)', padding: 16, borderRadius: 'var(--radius-sm)', marginBottom: 20 }}>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>Collecting from</div>
                        <div style={{ fontWeight: 700, fontSize: '1.125rem' }}>{invoice.subscriber_name}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-border-light)' }}>
                            <span style={{ fontWeight: 600 }}>Total Due</span>
                            <span style={{ fontWeight: 800, color: '#E65100' }}>₹{invoice.amount_due}</span>
                        </div>
                    </div>

                    <form onSubmit={(e) => { e.preventDefault(); setIsSubmitting(true); mutation.mutate({ invoiceId: invoice.id, ...formData })}} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label className="label">Amount Received (₹)</label>
                            <input type="number" className="input-field" min="1" max={invoice.amount_due} step="0.01" required
                                value={formData.amount} onChange={e => setFormData({ ...formData, amount: parseFloat(e.target.value) || 0 })} />
                        </div>
                        <div>
                            <label className="label">Payment Method</label>
                            <select className="input-field" value={formData.method} onChange={e => setFormData({ ...formData, method: e.target.value })}>
                                <option value="cash">Cash</option>
                                <option value="upi">UPI / QR Scan</option>
                                <option value="card">Card POS</option>
                                <option value="bank_transfer">Bank Transfer</option>
                            </select>
                        </div>
                        {formData.method !== 'cash' && (
                            <div>
                                <label className="label">Transaction Reference (Optional)</label>
                                <input type="text" className="input-field" placeholder="UPI Ref / Txn ID"
                                    value={formData.reference} onChange={e => setFormData({ ...formData, reference: e.target.value })} />
                            </div>
                        )}
                        <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: 8 }} disabled={isSubmitting}>
                            {isSubmitting ? 'Recording...' : `Confirm ₹${formData.amount} Payment`}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    )
}
