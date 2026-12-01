import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Store, Plus, MapPin, Users, Edit2, ShieldAlert, CheckCircle, X, QrCode, ExternalLink } from 'lucide-react'
import toast from 'react-hot-toast'
import { messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function MessesPage() {
    const queryClient = useQueryClient()
    const { profile } = useAuthStore()
    const [showModal, setShowModal] = useState(false)
    const [editingMess, setEditingMess] = useState<any>(null)

    const { data: messes = [], isLoading } = useQuery({
        queryKey: ['messes'],
        queryFn: messesApi.list,
    })

    const handleEdit = (mess: any) => {
        setEditingMess(mess)
        setShowModal(true)
    }

    const handleAdd = () => {
        setEditingMess(null)
        setShowModal(true)
    }

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <Store size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Messes</h1>
                        <p className="page-subtitle">Manage all your branch locations</p>
                    </div>
                </div>
                <button className="btn-primary" onClick={handleAdd}>
                    <Plus size={18} /> Add Mess
                </button>
            </header>

            {isLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
                    <div className="spinner spinner-dark spinner-lg" />
                </div>
            ) : messes.length === 0 ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-primary-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                        <Store size={32} style={{ color: 'var(--color-primary)', opacity: 0.5 }} />
                    </div>
                    <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: 4 }}>No messes added yet</h3>
                    <p style={{ color: 'var(--color-text-muted)', maxWidth: 400, marginBottom: 20, fontSize: '0.875rem' }}>
                        Start by adding your first mess location. You can configure its name, address, and seating capacity.
                    </p>
                    <button className="btn-primary" onClick={handleAdd}>
                        <Plus size={18} /> Add First Mess
                    </button>
                </div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 24 }}>
                    {messes.map((mess: any) => (
                        <div className="glass-card glass-card-hover animate-fade-in" key={mess.id} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                            <div style={{ padding: '24px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                                    <div>
                                        <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-text)', letterSpacing: '-0.02em' }}>{mess.name}</h3>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: 6, fontWeight: 500 }}>
                                            <MapPin size={14} style={{ color: 'var(--color-primary)' }} />
                                            <span>{mess.address || 'No address set'}</span>
                                        </div>
                                    </div>
                                    <button className="btn-secondary" style={{ padding: '8px', borderRadius: '50%', background: 'transparent' }} onClick={() => handleEdit(mess)}>
                                        <Edit2 size={16} />
                                    </button>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20, marginTop: 'auto' }}>
                                    <div style={{ background: 'var(--color-bg)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-light)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-text-muted)', fontSize: '0.75rem', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 700 }}>
                                            <Users size={14} style={{ color: '#1565C0' }} /> Subscribers
                                        </div>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-text)' }}>{mess.subscriber_count || 0}</div>
                                    </div>
                                    <div style={{ background: 'var(--color-bg)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-light)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-text-muted)', fontSize: '0.75rem', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 700 }}>
                                            <ShieldAlert size={14} style={{ color: '#E65100' }} /> Capacity
                                        </div>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-text)' }}>{mess.capacity || '-'}</div>
                                    </div>
                                </div>
                            </div>
                            
                            <div style={{ background: 'var(--color-bg-elevated)', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--color-border-light)' }}>
                                <div style={{ display: 'flex', gap: 16 }}>
                                    <div className={`badge ${mess.is_active ? 'badge-accent' : 'badge-danger'}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                        {mess.is_active ? <CheckCircle size={14} /> : <X size={14} />} {mess.is_active ? 'Active' : 'Inactive'}
                                    </div>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center' }}>
                                        TZ: {mess.timezone || 'Asia/Kolkata'}
                                    </span>
                                </div>
                                
                                <button 
                                    onClick={() => window.open(`/m/${mess.id}`, '_blank')}
                                    className="btn-primary" 
                                    style={{ padding: '6px 12px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 6, background: '#E65100' }}
                                >
                                    <QrCode size={14} /> View QR Menu <ExternalLink size={12} style={{ opacity: 0.7 }} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showModal && (
                <MessModal 
                    mess={editingMess} 
                    orgId={profile?.org_id || undefined}
                    onClose={() => setShowModal(false)} 
                />
            )}
        </div>
    )
}

function MessModal({ mess, orgId, onClose }: { mess?: any, orgId?: string, onClose: () => void }) {
    const queryClient = useQueryClient()
    const isEdit = !!mess
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        name: mess?.name || '',
        address: mess?.address || '',
        capacity: mess?.capacity || 100,
        timezone: mess?.timezone || 'Asia/Kolkata',
        is_active: mess ? mess.is_active : true
    })

    const mutation = useMutation({
        mutationFn: (data: any) => isEdit ? messesApi.update(mess.id, data) : messesApi.create({ ...data, org_id: orgId }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['messes'] })
            toast.success(isEdit ? 'Mess updated successfully' : 'Mess created successfully')
            onClose()
        },
        onError: (err: any) => {
            toast.error(err.message || 'Failed to save mess')
            setIsSubmitting(false)
        }
    })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return toast.error('Name is required')
        setIsSubmitting(true)
        mutation.mutate(formData)
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 500 }}>
                <div className="modal-header">
                    <h2>{isEdit ? 'Edit Mess' : 'Add Mess'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>
                <div className="modal-body">
                    <form id="mess-form" onSubmit={handleSubmit}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div>
                                <label className="label">Mess Name</label>
                                <input type="text" className="input-field" placeholder="e.g., Downtown Hostel Mess" required
                                    value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Full Address</label>
                                <textarea className="input-field" rows={2} placeholder="Building, Street, City"
                                    value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                                <div>
                                    <label className="label">Seating Capacity</label>
                                    <input type="number" className="input-field" min="1" required
                                        value={formData.capacity} onChange={e => setFormData({ ...formData, capacity: parseInt(e.target.value) || 0 })} />
                                </div>
                                <div>
                                    <label className="label">Timezone</label>
                                    <select className="input-field" value={formData.timezone} onChange={e => setFormData({ ...formData, timezone: e.target.value })}>
                                        <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                                        <option value="UTC">UTC</option>
                                    </select>
                                </div>
                            </div>
                            {isEdit && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                                    <input type="checkbox" id="is_active" 
                                        checked={formData.is_active} 
                                        onChange={e => setFormData({ ...formData, is_active: e.target.checked })} 
                                        style={{ width: 16, height: 16 }} />
                                    <label htmlFor="is_active" style={{ fontSize: '0.875rem', fontWeight: 600 }}>Active (Open for business)</label>
                                </div>
                            )}
                        </div>
                    </form>
                </div>
                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={isSubmitting}>Cancel</button>
                    <button className="btn-primary" type="submit" form="mess-form" disabled={isSubmitting}>
                        {isSubmitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : isEdit ? 'Save Changes' : 'Create Mess'}
                    </button>
                </div>
            </div>
        </div>
    )
}
