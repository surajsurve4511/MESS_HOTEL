import type { InvoiceRecord } from '@/types/operations'
import PaymentModal from '../CollectionModal'
import InvoiceLedger from '../InvoiceLedger'
import { invoiceSettlementLabel } from '../invoiceSettlement'
import CreditNoteControl from '../CreditNoteControl'
import RefundControl from '../RefundControl'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { IndianRupee, FileText, CheckCircle, FileWarning, Search, Calculator } from 'lucide-react'
import toast from 'react-hot-toast'
import { format, startOfMonth } from 'date-fns'
import { billingApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function FinancePage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [selectedMonth, setSelectedMonth] = useState(format(startOfMonth(new Date()), 'yyyy-MM-01'))
    const [search, setSearch] = useState('')
    const [showPayModal, setShowPayModal] = useState<InvoiceRecord | null>(null)

    const messIdToUse = activeMess?.id ?? ''

    const { data: invoiceResponse, isLoading, isError, refetch } = useQuery({
        queryKey: ['invoices', messIdToUse, selectedMonth],
        queryFn: () => billingApi.invoices(messIdToUse!, selectedMonth),
        enabled: !!messIdToUse,
    })
    // The shared transport unwraps the server data envelope.
    const invoices = invoiceResponse ?? []

    const generateMutation = useMutation({
        mutationFn: () => billingApi.generate(messIdToUse!, selectedMonth),
        onSuccess: (data) => {
            toast.success(data.message || 'Invoices generated successfully')
        },
        onError: (err) => toast.error(err.message || 'Generation failed'),
        // Each member commits separately; refresh also after an interrupted batch.
        onSettled: () => queryClient.invalidateQueries({ queryKey: ['invoices'] }),
    })

    const filtered = invoices.filter((inv) => 
        inv.subscriber_name?.toLowerCase().includes(search.toLowerCase()) ||
        inv.subscriber_phone?.includes(search)
    )

    const needsReview=invoices.some(invoice=>invoice.balanceReviewRequired||invoice.remainingPaise==null||invoice.paidPaise==null)
    const totalDue = invoices.reduce((sum,inv)=>sum+(inv.remainingPaise??0),0)/100
    const totalCollected = invoices.reduce((sum,inv)=>sum+(inv.paidPaise??0),0)/100
    const paidCount = invoices.filter(invoice=>(invoice.paidPaise??0)>0).length
    const unpaidCount = invoices.filter(invoice=>(invoice.remainingPaise??0)>0).length

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper" style={{ background: '#E8F5E9', color: '#2E7D32' }}>
                        <IndianRupee size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Finance & Billing</h1>
                        <p className="page-subtitle">Shown bills, recorded collections and fee adjustments. Summaries cover the displayed list.</p>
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

            {needsReview&&<p role="alert">Some balances need review. Totals are unavailable until reconciled.</p>}
            {invoices.length > 0 && !needsReview && !isError && (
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

                {isError ? (
                    <div role="alert" style={{ padding: 32 }}>
                        <p>Invoices could not be loaded. Refresh before recording a collection.</p>
                        <button className="btn-secondary" onClick={() => void refetch()}>Retry</button>
                    </div>
                ) : isLoading ? (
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
                            {filtered.map((inv) => (
                                <tr key={inv.id} style={{ borderBottom: '1px solid var(--color-border-light)' }}>
                                    <td style={{ padding: '12px 20px' }}>
                                        <div style={{ fontWeight: 700, color: 'var(--color-text)' }}>{inv.subscriber_name}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{inv.subscriber_phone}</div>
                                    </td>
                                    <td style={{ padding: '12px 20px' }}>
                                        <div style={{ fontWeight: 600 }}>{inv.plan_name || 'Custom Plan'}</div>
                                        <InvoiceLedger invoice={inv}/>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'center' }}>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--color-bg-secondary)', padding: '4px 8px', borderRadius: 4 }}>
                                            <span style={{ color: '#2E7D32', fontWeight: 700 }} title="Present">{inv.present_count} P</span>
                                            <span style={{ color: '#C62828', fontWeight: 700 }} title="Absent">{inv.absent_count} A</span>
                                        </div>
                                        {Number(inv.credits) > 0 && (
                                            <div style={{ fontSize: '0.6875rem', color: '#E65100', marginTop: 4 }}>-₹{inv.credits} (absence credit)</div>
                                        )}
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'right' }}>
                                        <div style={{ fontSize: '1.0625rem', fontWeight: 800 }}>{inv.remainingPaise==null?'Needs review':`₹${(inv.remainingPaise/100).toFixed(2)}`}</div>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'center' }}>
                                        <span className={`badge ${inv.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>
                                            {invoiceSettlementLabel(inv)}
                                        </span>
                                    </td>
                                    <td style={{ padding: '12px 20px', textAlign: 'right' }}>
                                        {(
                                            <button className="btn-primary" style={{ padding: '6px 14px', fontSize: '0.75rem', borderRadius: 6 }} 
                                                onClick={() => setShowPayModal(inv)}>
                                                Record Payment
                                            </button>
                                        )}
                                        <CreditNoteControl invoice={inv}/>
                                        <RefundControl invoice={inv}/>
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
