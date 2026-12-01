import type { Mess } from '@/types/database'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Truck, Plus, PackageOpen, CheckCircle, Clock, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { transportApi, messesApi } from '@/lib/api'

export default function TransportPage() {
    const queryClient = useQueryClient()
    const [showModal, setShowModal] = useState(false)

    const { data: dispatches = [], isLoading } = useQuery({
        queryKey: ['dispatches'],
        queryFn: transportApi.list,
    })

    const { data: messes = [] } = useQuery({
        queryKey: ['messes'],
        queryFn: messesApi.list,
    })

    const updateStatusMutation = useMutation({
        mutationFn: ({ id, status }: { id: string, status: string }) => transportApi.updateStatus(id, status),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dispatches'] })
            toast.success('Dispatch status updated')
        },
        onError: () => toast.error('Failed to update status')
    })

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <Truck size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Transport & Dispatch</h1>
                        <p className="page-subtitle">Manage material dispatches from central store</p>
                    </div>
                </div>
                <button className="btn-primary" onClick={() => setShowModal(true)}>
                    <Plus size={18} /> New Dispatch
                </button>
            </header>

            {isLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
                    <div className="spinner spinner-dark spinner-lg" />
                </div>
            ) : dispatches.length === 0 ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-primary-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                        <Truck size={32} style={{ color: 'var(--color-primary)', opacity: 0.5 }} />
                    </div>
                    <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: 4 }}>No dispatch trips</h3>
                    <p style={{ color: 'var(--color-text-muted)', maxWidth: 400, marginBottom: 20, fontSize: '0.875rem' }}>
                        Create a dispatch order to send materials from the central store to a mess location.
                    </p>
                    <button className="btn-primary" onClick={() => setShowModal(true)}>
                        <Plus size={18} /> Create Dispatch
                    </button>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {dispatches.map((dispatch) => (
                        <div className="card" key={dispatch.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 20 }}>
                            <div style={{ flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                                    <h3 style={{ fontSize: '1.125rem', fontWeight: 700 }}>To: {dispatch.dest_mess_name || 'Unknown Mess'}</h3>
                                    <span className={`badge ${dispatch.status === 'completed' ? 'badge-success' : dispatch.status === 'in_transit' ? 'badge-warning' : 'badge-primary'}`}>
                                        {dispatch.status.replace('_', ' ').toUpperCase()}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 16, color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><PackageOpen size={16} /> {dispatch.items ? JSON.parse(dispatch.items).length : 0} Items</span>
                                    {dispatch.scheduled_at && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={16} /> {new Date(dispatch.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
                                    {dispatch.driver_name && <span>Driver: {dispatch.driver_name}</span>}
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                                {dispatch.status === 'pending' && (
                                    <button className="btn-secondary" onClick={() => updateStatusMutation.mutate({ id: dispatch.id, status: 'in_transit' })}>
                                        Start Transit
                                    </button>
                                )}
                                {dispatch.status === 'in_transit' && (
                                    <button className="btn-primary" style={{ background: '#2E7D32' }} onClick={() => updateStatusMutation.mutate({ id: dispatch.id, status: 'completed' })}>
                                        <CheckCircle size={16} /> Mark Delivered
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showModal && (
                <NewDispatchModal messes={messes} onClose={() => setShowModal(false)} />
            )}
        </div>
    )
}

function NewDispatchModal({ messes, onClose }: { messes: Mess[], onClose: () => void }) {
    const queryClient = useQueryClient()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        to_mess_id: messes[0]?.id || '',
        items: [{ name: '', qty: 1 }],
        scheduled_at: ''
    })

    const mutation = useMutation({
        mutationFn: transportApi.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['dispatches'] })
            toast.success('Dispatch created')
            onClose()
        },
        onError: () => toast.error('Failed to create dispatch')
    })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.to_mess_id) return toast.error('Please select a destination mess')
        setIsSubmitting(true)
        mutation.mutate({
            ...formData,
            scheduled_at: formData.scheduled_at ? new Date(formData.scheduled_at).toISOString() : null
        })
    }

    const addItem = () => setFormData({ ...formData, items: [...formData.items, { name: '', qty: 1 }] })
    
    const updateItem = (index: number, field: string, value: string | number) => {
        const newItems = [...formData.items]
        newItems[index] = { ...newItems[index], [field]: value }
        setFormData({ ...formData, items: newItems })
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                    <h2>New Dispatch</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="dispatch-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label className="label">Destination Mess</label>
                            <select className="input-field" value={formData.to_mess_id} onChange={e => setFormData({ ...formData, to_mess_id: e.target.value })}>
                                <option value="">Select a mess</option>
                                {messes.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="label">Scheduled Time (Optional)</label>
                            <input type="datetime-local" className="input-field" 
                                value={formData.scheduled_at} onChange={e => setFormData({ ...formData, scheduled_at: e.target.value })} />
                        </div>
                        <div>
                            <label className="label">Items to Dispatch</label>
                            {formData.items.map((item, i) => (
                                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                                    <input type="text" className="input-field" placeholder="Item name" required
                                        value={item.name} onChange={e => updateItem(i, 'name', e.target.value)} style={{ flex: 1 }} />
                                    <input type="number" className="input-field" min="1" required
                                        value={item.qty} onChange={e => updateItem(i, 'qty', Number(e.target.value))} style={{ width: 80 }} />
                                </div>
                            ))}
                            <button type="button" onClick={addItem} style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', padding: 0, marginTop: 4 }}>
                                + Add another item
                            </button>
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={isSubmitting}>Cancel</button>
                    <button className="btn-primary" type="submit" form="dispatch-form" disabled={isSubmitting}>Create Dispatch</button>
                </div>
            </div>
        </div>
    )
}
