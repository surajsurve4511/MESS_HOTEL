import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ChefHat, Plus, Clock, LogIn, LogOut, Phone, X, Users, CircleDot, Award, IndianRupee, Trophy } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { workersApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const WORKER_TYPES = ['Cook', 'Helper', 'Chapati Maker', 'Cleaner', 'Supervisor']

const SHIFT_PRESETS: Record<string, { start: string; end: string }> = {
    'Morning Shift': { start: '07:00', end: '14:00' },
    'Evening Shift': { start: '16:00', end: '21:30' },
    'Full Day': { start: '07:00', end: '21:00' },
}

export default function WorkersPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [showAddModal, setShowAddModal] = useState(false)
    const [activeTab, setActiveTab] = useState<'attendance' | 'credits'>('attendance')

    const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
    const messIdToUse = activeMess?.id || messes?.[0]?.id

    const { data: workers = [], isLoading } = useQuery({
        queryKey: ['workers', messIdToUse],
        queryFn: () => workersApi.list(messIdToUse),
        enabled: !!messIdToUse,
        refetchInterval: 10000,
    })

    const { data: creditsData } = useQuery({
        queryKey: ['workerCredits', messIdToUse],
        queryFn: () => workersApi.credits(messIdToUse!),
        enabled: !!messIdToUse,
    })

    const punchInMutation = useMutation({
        mutationFn: workersApi.punchIn,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['workers'] })
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
            toast.success(`${data.message}${data.assignedTasks > 0 ? ` · ${data.assignedTasks} tasks auto-assigned` : ''}`)
        },
        onError: (err: any) => toast.error(err.message || 'Punch-in failed'),
    })

    const punchOutMutation = useMutation({
        mutationFn: workersApi.punchOut,
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['workers'] })
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
            toast.success(`${data.message}${data.tasksReassigned > 0 ? ` · ${data.tasksReassigned} tasks released` : ''}`)
        },
        onError: (err: any) => toast.error(err.message || 'Punch-out failed'),
    })

    const clockedIn = workers.filter((w: any) => w.today_check_in && !w.today_check_out)
    const clockedOut = workers.filter((w: any) => w.today_check_in && w.today_check_out)
    const absent = workers.filter((w: any) => !w.today_check_in)

    return (
        <div className="page-container">
            {/* Header */}
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <ChefHat size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Workers</h1>
                        <p className="page-subtitle">{workers.length} workers • {activeMess?.name || 'your mess'}</p>
                    </div>
                </div>
                <button className="btn-primary" onClick={() => setShowAddModal(true)}>
                    <Plus size={18} /> Add Worker
                </button>
            </header>

            {/* Tab Switcher */}
            <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderBottom: '2px solid var(--color-border-light)' }}>
                <TabButton label="👥 Attendance" active={activeTab === 'attendance'} onClick={() => setActiveTab('attendance')} />
                <TabButton label="🏆 Monthly Credits" active={activeTab === 'credits'} onClick={() => setActiveTab('credits')} />
            </div>

            {/* === ATTENDANCE TAB === */}
            {activeTab === 'attendance' && (
                <>
                    {/* Attendance Summary Bar */}
                    {workers.length > 0 && (
                        <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
                            <SummaryChip icon={<Users size={16} />} label="Total" value={workers.length} color="#1B2A4A" bg="#E8EDF4" />
                            <SummaryChip icon={<CircleDot size={16} />} label="Clocked In" value={clockedIn.length} color="#2E7D32" bg="#E8F5E9" />
                            <SummaryChip icon={<LogOut size={16} />} label="Clocked Out" value={clockedOut.length} color="#F9A825" bg="#FFFDE7" />
                            <SummaryChip icon={<Clock size={16} />} label="Not Arrived" value={absent.length} color="#C62828" bg="#FFEBEE" />
                        </div>
                    )}

                    {/* Worker Cards */}
                    {isLoading ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
                            <div className="spinner spinner-dark spinner-lg" />
                        </div>
                    ) : workers.length === 0 ? (
                        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                            <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--color-primary-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                                <ChefHat size={32} style={{ color: 'var(--color-primary)', opacity: 0.5 }} />
                            </div>
                            <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: 4 }}>No workers yet</h3>
                            <p style={{ color: 'var(--color-text-muted)', maxWidth: 400, marginBottom: 20, fontSize: '0.875rem' }}>
                                Add your cooks, helpers, and other staff. Once added, you can punch them in to auto-assign today's cooking tasks.
                            </p>
                            <button className="btn-primary" onClick={() => setShowAddModal(true)}>
                                <Plus size={18} /> Add First Worker
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
                            {workers.map((worker: any) => {
                                const isClockedIn = worker.today_check_in && !worker.today_check_out
                                const hasClockedOut = worker.today_check_in && worker.today_check_out
                                return (
                                    <div className="card" key={worker.id} style={{ padding: 0, overflow: 'hidden' }}>
                                        <div style={{ height: 4, background: isClockedIn ? '#2E7D32' : hasClockedOut ? '#F9A825' : 'var(--color-border)' }} />
                                        <div style={{ padding: '16px 20px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                                                <div style={{
                                                    width: 42, height: 42, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    background: isClockedIn ? '#E8F5E9' : 'var(--color-primary-50)',
                                                    color: isClockedIn ? '#2E7D32' : 'var(--color-primary)', fontWeight: 800, fontSize: '1rem',
                                                }}>
                                                    {worker.worker_name?.charAt(0)?.toUpperCase() || '?'}
                                                </div>
                                                <div style={{ flex: 1 }}>
                                                    <h3 style={{ fontSize: '0.9375rem', fontWeight: 700, marginBottom: 2 }}>{worker.worker_name}</h3>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                                                        <span className="badge badge-primary" style={{ fontSize: '0.625rem', padding: '1px 6px' }}>{worker.role_name || 'Staff'}</span>
                                                        {worker.worker_phone && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><Phone size={10} /> {worker.worker_phone}</span>}
                                                    </div>
                                                </div>
                                                <div style={{ width: 12, height: 12, borderRadius: '50%', flexShrink: 0, background: isClockedIn ? '#2E7D32' : hasClockedOut ? '#F9A825' : '#E0E0E0', boxShadow: isClockedIn ? '0 0 8px rgba(46,125,50,0.4)' : 'none' }} />
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                                                {worker.shift_start && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                        <Clock size={12} style={{ color: 'var(--color-primary)' }} />
                                                        <span style={{ fontWeight: 600 }}>{worker.shift_start?.slice(0, 5)} – {worker.shift_end?.slice(0, 5)}</span>
                                                    </div>
                                                )}
                                                {isClockedIn && worker.today_check_in && <div style={{ color: '#2E7D32', fontWeight: 600 }}>In since {format(new Date(worker.today_check_in), 'h:mm a')}</div>}
                                                {hasClockedOut && <div style={{ color: '#F9A825', fontWeight: 600 }}>{format(new Date(worker.today_check_in), 'h:mm a')} – {format(new Date(worker.today_check_out), 'h:mm a')}</div>}
                                            </div>
                                            <div style={{ display: 'flex', gap: 8 }}>
                                                {!isClockedIn ? (
                                                    <button className="btn-primary" style={{ flex: 1, padding: '8px 0', fontSize: '0.8125rem', background: 'linear-gradient(135deg, #2E7D32, #43A047)' }}
                                                        onClick={() => punchInMutation.mutate(worker.id)} disabled={punchInMutation.isPending}>
                                                        <LogIn size={14} /> Punch In
                                                    </button>
                                                ) : (
                                                    <button className="btn-secondary" style={{ flex: 1, padding: '8px 0', fontSize: '0.8125rem', borderColor: '#C62828', color: '#C62828' }}
                                                        onClick={() => punchOutMutation.mutate(worker.id)} disabled={punchOutMutation.isPending}>
                                                        <LogOut size={14} /> Punch Out
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            )}

            {/* === CREDITS TAB === */}
            {activeTab === 'credits' && (
                <div>
                    {/* Credit Info Bar */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: '#FFFDE7', border: '1px solid #FFF59D', borderRadius: 'var(--radius-sm)', marginBottom: 20, fontSize: '0.8125rem', color: '#F57F17' }}>
                        <Award size={18} />
                        <span><strong>Credit System:</strong> Workers earn credits when completing tasks — <strong>Meal Prep = 5</strong>, <strong>Meal Serve = 3</strong>, <strong>Manual = 2</strong> credits. Bonus: <strong>₹{creditsData?.bonusPerCredit || 10}/credit</strong>.</span>
                    </div>

                    {/* Credit Leaderboard Table */}
                    {creditsData?.workers && creditsData.workers.length > 0 ? (
                        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border-light)', display: 'flex', alignItems: 'center', gap: 10 }}>
                                <Trophy size={20} style={{ color: '#F9A825' }} />
                                <h3 style={{ fontSize: '0.9375rem', fontWeight: 700 }}>
                                    Credit Leaderboard — {format(new Date(creditsData.month), 'MMMM yyyy')}
                                </h3>
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                                <thead>
                                    <tr style={{ background: 'var(--color-bg-secondary)', borderBottom: '1px solid var(--color-border-light)' }}>
                                        <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>#</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Worker</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'center', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Tasks Done</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'center', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Credits</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Bonus</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Base Salary</th>
                                        <th style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>Est. Payout</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {creditsData.workers.map((w: any, idx: number) => {
                                        const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`
                                        return (
                                            <tr key={w.worker_id} style={{ borderBottom: '1px solid var(--color-border-light)', transition: 'background 0.15s' }}
                                                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-bg-secondary)')}
                                                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>
                                                <td style={{ padding: '12px 16px', fontWeight: 800, fontSize: '1rem' }}>{medal}</td>
                                                <td style={{ padding: '12px 16px' }}>
                                                    <div style={{ fontWeight: 700 }}>{w.worker_name}</div>
                                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>{w.role_name || 'Staff'}</div>
                                                </td>
                                                <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 700 }}>{w.tasks_completed}</td>
                                                <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                                                    <span style={{ fontWeight: 800, color: '#E65100', background: '#FFF3E0', padding: '3px 10px', borderRadius: 8, fontSize: '0.875rem' }}>
                                                        {w.total_credits}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 700, color: '#2E7D32' }}>
                                                    +₹{w.credit_bonus?.toLocaleString('en-IN') || 0}
                                                </td>
                                                <td style={{ padding: '12px 16px', textAlign: 'right', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                                    ₹{w.salary_monthly?.toLocaleString('en-IN') || 0}
                                                </td>
                                                <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 800, fontSize: '0.9375rem' }}>
                                                    ₹{w.estimated_payout?.toLocaleString('en-IN') || 0}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="card" style={{ padding: '40px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                            <Award size={40} style={{ color: 'var(--color-text-muted)', opacity: 0.3, marginBottom: 12 }} />
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 4 }}>No credits earned yet</h3>
                            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem' }}>
                                Credits are automatically awarded when workers complete tasks. Punch in workers and mark tasks as done to start earning.
                            </p>
                        </div>
                    )}
                </div>
            )}

            {/* Add Worker Modal */}
            {showAddModal && messIdToUse && (
                <AddWorkerModal messId={messIdToUse} onClose={() => setShowAddModal(false)} />
            )}
        </div>
    )
}

/* ===== Tab Button ===== */
function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
    return (
        <button onClick={onClick} style={{
            padding: '10px 20px', fontSize: '0.8125rem', fontWeight: active ? 800 : 600, border: 'none',
            borderBottom: active ? '2px solid var(--color-primary)' : '2px solid transparent',
            color: active ? 'var(--color-primary)' : 'var(--color-text-muted)',
            background: 'none', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
        }}>
            {label}
        </button>
    )
}

/* ===== Summary Chip ===== */
function SummaryChip({ icon, label, value, color, bg }: { icon: React.ReactNode; label: string; value: number; color: string; bg: string }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: bg, border: `1px solid ${color}22`, borderRadius: 'var(--radius-sm)', minWidth: 140 }}>
            <div style={{ color }}>{icon}</div>
            <div>
                <div style={{ fontSize: '1.125rem', fontWeight: 800, color }}>{value}</div>
                <div style={{ fontSize: '0.6875rem', fontWeight: 600, color: `${color}aa` }}>{label}</div>
            </div>
        </div>
    )
}

/* ===== Add Worker Modal ===== */
function AddWorkerModal({ messId, onClose }: { messId: string; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        name: '', phone: '', workerType: 'Cook', shiftStart: '07:00', shiftEnd: '14:00', salaryMonthly: 0,
    })

    const createMutation = useMutation({
        mutationFn: workersApi.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['workers'] })
            toast.success('Worker added!')
            onClose()
        },
        onError: (err: any) => { toast.error(err.message || 'Failed'); setIsSubmitting(false) },
    })

    const applyPreset = (preset: string) => {
        const p = SHIFT_PRESETS[preset]
        if (p) setFormData(prev => ({ ...prev, shiftStart: p.start, shiftEnd: p.end }))
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return toast.error('Name is required')
        setIsSubmitting(true)
        createMutation.mutate({ messId, ...formData })
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 520 }}>
                <div className="modal-header">
                    <h2>Add Worker</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>

                <div className="modal-body">
                    <form id="worker-form" onSubmit={handleSubmit}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                                <div>
                                    <label className="label">Full Name</label>
                                    <input type="text" className="input-field" placeholder="e.g., Ramesh Patil" required
                                        value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
                                </div>
                                <div>
                                    <label className="label">Phone Number</label>
                                    <input type="tel" className="input-field" placeholder="9876543210"
                                        value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
                                </div>
                            </div>

                            <div>
                                <label className="label">Worker Type</label>
                                <select className="input-field" value={formData.workerType}
                                    onChange={(e) => setFormData({ ...formData, workerType: e.target.value })}>
                                    {WORKER_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                            </div>

                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                                    <label className="label" style={{ marginBottom: 0 }}>Shift Timings</label>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        {Object.keys(SHIFT_PRESETS).map(preset => (
                                            <button key={preset} type="button" onClick={() => applyPreset(preset)}
                                                style={{ fontSize: '0.625rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--color-border)', background: 'var(--color-bg-card)', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--color-primary)' }}>
                                                {preset}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                    <div>
                                        <label style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Start</label>
                                        <input type="time" className="input-field" value={formData.shiftStart}
                                            onChange={(e) => setFormData({ ...formData, shiftStart: e.target.value })} />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>End</label>
                                        <input type="time" className="input-field" value={formData.shiftEnd}
                                            onChange={(e) => setFormData({ ...formData, shiftEnd: e.target.value })} />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <label className="label">Monthly Salary (₹)</label>
                                <input type="number" className="input-field" min="0" placeholder="e.g., 12000"
                                    value={formData.salaryMonthly} onChange={(e) => setFormData({ ...formData, salaryMonthly: parseInt(e.target.value) || 0 })} />
                            </div>
                        </div>
                    </form>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={isSubmitting}>Cancel</button>
                    <button className="btn-primary" type="submit" form="worker-form" disabled={isSubmitting}>
                        {isSubmitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Add Worker'}
                    </button>
                </div>
            </div>
        </div>
    )
}
