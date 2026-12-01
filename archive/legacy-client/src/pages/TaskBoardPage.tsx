import React, { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, Plus, Play, CheckCircle2, Clock, AlertTriangle, X, Pencil, GripVertical, User, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { tasksApi, messesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const COLUMNS = [
    { key: 'open', label: 'Open', color: '#E65100', bg: '#FFF3E0', border: '#FFE0B2' },
    { key: 'in_progress', label: 'In Progress', color: '#F9A825', bg: '#FFFDE7', border: '#FFF59D' },
    { key: 'done', label: 'Done', color: '#2E7D32', bg: '#E8F5E9', border: '#A5D6A7' },
]

const PRIORITY_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    critical: { label: 'Critical', color: '#C62828', bg: '#FFEBEE' },
    high: { label: 'High', color: '#E65100', bg: '#FFF3E0' },
    normal: { label: 'Normal', color: '#1565C0', bg: '#E3F2FD' },
    low: { label: 'Low', color: '#8A8A8A', bg: '#F5F5F5' },
}

export default function TaskBoardPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()
    const [showModal, setShowModal] = useState<null | 'create' | { mode: 'edit'; task: any }>(null)
    const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
    const [dragOverColumn, setDragOverColumn] = useState<string | null>(null)

    const { data: messes } = useQuery({ queryKey: ['messes'], queryFn: messesApi.list })
    const messIdToUse = activeMess?.id || messes?.[0]?.id

    const { data: board, isLoading } = useQuery({
        queryKey: ['taskBoard', messIdToUse],
        queryFn: () => tasksApi.board(messIdToUse),
        enabled: !!messIdToUse,
        refetchInterval: 15000,
    })

    const updateStatusMutation = useMutation({
        mutationFn: ({ id, status }: { id: string; status: string }) => tasksApi.updateStatus(id, status),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
        },
        onError: (err: any) => toast.error(err.message || 'Failed to update'),
    })

    const deleteMutation = useMutation({
        mutationFn: tasksApi.delete,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
            toast.success('Task deleted')
        },
        onError: (err: any) => toast.error(err.message || 'Failed to delete'),
    })

    const handleDelete = (taskId: string, title: string) => {
        if (window.confirm(`Delete task "${title}"?`)) {
            deleteMutation.mutate(taskId)
        }
    }

    // Build flat task lists per column (merge 'assigned' into 'open')
    const getColumnTasks = (key: string) => {
        if (!board) return []
        if (key === 'open') return [...(board.open || []), ...(board.assigned || [])]
        if (key === 'in_progress') return board.in_progress || []
        if (key === 'done') return board.done || []
        return []
    }

    const totalTasks = board
        ? (board.open?.length || 0) + (board.assigned?.length || 0) + (board.in_progress?.length || 0) + (board.done?.length || 0)
        : 0

    /* ===== Drag & Drop Handlers ===== */
    const handleDragStart = (e: React.DragEvent, taskId: string) => {
        setDraggedTaskId(taskId)
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', taskId)
        // Make the drag image semi-transparent
        if (e.currentTarget instanceof HTMLElement) {
            e.currentTarget.style.opacity = '0.5'
        }
    }

    const handleDragEnd = (e: React.DragEvent) => {
        if (e.currentTarget instanceof HTMLElement) {
            e.currentTarget.style.opacity = '1'
        }
        setDraggedTaskId(null)
        setDragOverColumn(null)
    }

    const handleDragOver = (e: React.DragEvent, columnKey: string) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDragOverColumn(columnKey)
    }

    const handleDragLeave = () => {
        setDragOverColumn(null)
    }

    const handleDrop = (e: React.DragEvent, columnKey: string) => {
        e.preventDefault()
        setDragOverColumn(null)
        const taskId = e.dataTransfer.getData('text/plain')
        if (!taskId) return

        // Map column key to status
        const newStatus = columnKey // open, in_progress, done
        updateStatusMutation.mutate({ id: taskId, status: newStatus })
        toast.success(`Task moved to ${COLUMNS.find(c => c.key === columnKey)?.label}`)
    }

    return (
        <div className="page-container" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh)', overflow: 'hidden' }}>
            {/* Header */}
            <header className="page-header" style={{ flexShrink: 0 }}>
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <ClipboardList size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Task Board</h1>
                        <p className="page-subtitle">
                            {totalTasks} tasks • {activeMess?.name || 'your mess'} • Drag cards to move
                        </p>
                    </div>
                </div>
                <button className="btn-primary" onClick={() => setShowModal('create')}>
                    <Plus size={18} /> New Task
                </button>
            </header>

            {/* Board */}
            {isLoading ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div className="spinner spinner-dark spinner-lg" />
                </div>
            ) : (
                <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, overflow: 'auto', paddingBottom: 20 }}>
                    {COLUMNS.map(({ key, label, color, bg, border }) => {
                        const tasks = getColumnTasks(key)
                        const isDragOver = dragOverColumn === key

                        return (
                            <div
                                key={key}
                                style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}
                                onDragOver={(e) => handleDragOver(e, key)}
                                onDragLeave={handleDragLeave}
                                onDrop={(e) => handleDrop(e, key)}
                            >
                                {/* Column Header */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, padding: '10px 14px', background: bg, borderRadius: 'var(--radius-sm)', border: `1px solid ${border}` }}>
                                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: color }} />
                                    <span style={{ fontWeight: 700, fontSize: '0.875rem', color }}>{label}</span>
                                    <span style={{ marginLeft: 'auto', fontWeight: 800, fontSize: '0.8125rem', color, background: 'rgba(255,255,255,0.6)', padding: '2px 8px', borderRadius: 12 }}>
                                        {tasks.length}
                                    </span>
                                </div>

                                {/* Drop Zone */}
                                <div style={{
                                    flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10,
                                    padding: isDragOver ? 8 : 0,
                                    border: isDragOver ? `2px dashed ${color}` : '2px dashed transparent',
                                    borderRadius: 'var(--radius-sm)',
                                    background: isDragOver ? `${bg}88` : 'transparent',
                                    transition: 'all 0.15s ease',
                                    minHeight: 120,
                                }}>
                                    {tasks.length === 0 ? (
                                        <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.8125rem', border: '1.5px dashed var(--color-border)', borderRadius: 'var(--radius-sm)', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            {isDragOver ? 'Drop here' : 'No tasks'}
                                        </div>
                                    ) : tasks.map((task: any) => (
                                        <TaskCard
                                            key={task.id}
                                            task={task}
                                            columnKey={key}
                                            onStatusChange={(status) => updateStatusMutation.mutate({ id: task.id, status })}
                                            onEdit={() => setShowModal({ mode: 'edit', task })}
                                            onDelete={() => handleDelete(task.id, task.title)}
                                            onDragStart={handleDragStart}
                                            onDragEnd={handleDragEnd}
                                        />
                                    ))}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* Create / Edit Task Modal */}
            {showModal && messIdToUse && (
                <TaskModal
                    messId={messIdToUse}
                    editTask={showModal !== 'create' ? showModal.task : null}
                    onClose={() => setShowModal(null)}
                />
            )}
        </div>
    )
}

/* ===== Task Card ===== */
function TaskCard({ task, columnKey, onStatusChange, onEdit, onDelete, onDragStart, onDragEnd }: {
    task: any; columnKey: string;
    onStatusChange: (status: string) => void; onEdit: () => void; onDelete: () => void;
    onDragStart: (e: React.DragEvent, id: string) => void; onDragEnd: (e: React.DragEvent) => void;
}) {
    const priority = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.normal
    const isOverdue = task.due_at && new Date(task.due_at) < new Date() && task.status !== 'done'
    const colColor = COLUMNS.find(c => c.key === columnKey)?.color || '#E65100'

    return (
        <div
            draggable
            onDragStart={(e) => onDragStart(e, task.id)}
            onDragEnd={onDragEnd}
            className="card"
            style={{
                padding: '14px 16px', borderRadius: 'var(--radius-sm)',
                borderLeft: `3px solid ${colColor}`,
                cursor: 'grab', userSelect: 'none',
            }}
        >
            {/* Header Row: Drag + Title + Edit */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, marginBottom: 8 }}>
                <GripVertical size={14} style={{ color: 'var(--color-border)', marginTop: 2, flexShrink: 0, cursor: 'grab' }} />
                <h4 style={{ flex: 1, fontSize: '0.8125rem', fontWeight: 700, lineHeight: 1.3 }}>{task.title}</h4>
                <button onClick={onEdit} title="Edit task"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 2, flexShrink: 0 }}>
                    <Pencil size={13} />
                </button>
                <button onClick={onDelete} title="Delete task"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', padding: 2, flexShrink: 0, opacity: 0.6, transition: 'opacity 0.15s' }}
                    onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                    onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}>
                    <Trash2 size={13} />
                </button>
                <span style={{ fontSize: '0.5625rem', fontWeight: 800, padding: '2px 6px', borderRadius: 4, background: priority.bg, color: priority.color, flexShrink: 0, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    {priority.label}
                </span>
            </div>

            {/* Description */}
            {task.description && (
                <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: 8, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {task.description}
                </p>
            )}

            {/* Meta Row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.6875rem', color: 'var(--color-text-muted)', marginBottom: 10, flexWrap: 'wrap' }}>
                {task.due_at && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: isOverdue ? '#C62828' : 'var(--color-text-muted)', fontWeight: isOverdue ? 700 : 500 }}>
                        {isOverdue ? <AlertTriangle size={12} /> : <Clock size={12} />}
                        {format(new Date(task.due_at), 'EEE, MMM d · h:mm a')}
                    </div>
                )}
                {task.type && task.type !== 'manual' && (
                    <span style={{ fontSize: '0.5625rem', fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: 'var(--color-primary-50)', color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        {task.type.replace(/_/g, ' ')}
                    </span>
                )}
            </div>

            {/* Action Buttons — Simple Flow: Open → In Progress → Done */}
            <div style={{ display: 'flex', gap: 6 }}>
                {columnKey === 'open' && (
                    <button className="btn-primary" style={{ flex: 1, padding: '5px 10px', fontSize: '0.6875rem' }}
                        onClick={() => onStatusChange('in_progress')}>
                        <Play size={12} /> Start
                    </button>
                )}
                {columnKey === 'in_progress' && (
                    <button className="btn-primary" style={{ flex: 1, padding: '5px 10px', fontSize: '0.6875rem', background: 'linear-gradient(135deg, #2E7D32, #43A047)' }}
                        onClick={() => onStatusChange('done')}>
                        <CheckCircle2 size={12} /> Mark Done
                    </button>
                )}
                {columnKey === 'done' && (
                    <div style={{ fontSize: '0.6875rem', color: '#2E7D32', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={14} /> Completed
                        {task.completed_at && <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}> · {format(new Date(task.completed_at), 'MMM d')}</span>}
                    </div>
                )}
            </div>
        </div>
    )
}

/* ===== Create / Edit Task Modal ===== */
function TaskModal({ messId, editTask, onClose }: { messId: string; editTask: any | null; onClose: () => void }) {
    const queryClient = useQueryClient()
    const isEditMode = !!editTask
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        title: editTask?.title || '',
        description: editTask?.description || '',
        priority: editTask?.priority || 'normal',
        dueAt: editTask?.due_at ? editTask.due_at.slice(0, 16) : '', // datetime-local format
    })

    const createMutation = useMutation({
        mutationFn: tasksApi.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
            toast.success('Task created!')
            onClose()
        },
        onError: (err: any) => { toast.error(err.message || 'Failed'); setIsSubmitting(false) },
    })

    const editMutation = useMutation({
        mutationFn: (data: any) => tasksApi.update(editTask.id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['taskBoard'] })
            toast.success('Task updated!')
            onClose()
        },
        onError: (err: any) => { toast.error(err.message || 'Failed'); setIsSubmitting(false) },
    })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.title.trim()) return toast.error('Title is required')
        setIsSubmitting(true)

        const payload = {
            messId,
            type: 'manual',
            title: formData.title,
            description: formData.description,
            priority: formData.priority,
            dueAt: formData.dueAt || null,
        }

        if (isEditMode) {
            editMutation.mutate(payload)
        } else {
            createMutation.mutate(payload)
        }
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 520 }}>
                <div className="modal-header">
                    <h2>{isEditMode ? 'Edit Task' : 'Create Task'}</h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>

                <div className="modal-body">
                    <form id="task-form" onSubmit={handleSubmit}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div>
                                <label className="label">Task Title</label>
                                <input type="text" className="input-field" placeholder="e.g., Prepare Dal for 100 portions" required
                                    value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
                            </div>
                            <div>
                                <label className="label">Description</label>
                                <textarea className="input-field" rows={3} placeholder="Details, instructions..."
                                    value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                                <div>
                                    <label className="label">Priority</label>
                                    <select className="input-field" value={formData.priority}
                                        onChange={(e) => setFormData({ ...formData, priority: e.target.value })}>
                                        <option value="low">Low</option>
                                        <option value="normal">Normal</option>
                                        <option value="high">High</option>
                                        <option value="critical">Critical</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="label">Due Date & Time</label>
                                    <input type="datetime-local" className="input-field"
                                        value={formData.dueAt} onChange={(e) => setFormData({ ...formData, dueAt: e.target.value })} />
                                </div>
                            </div>
                        </div>
                    </form>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={isSubmitting}>Cancel</button>
                    <button className="btn-primary" type="submit" form="task-form" disabled={isSubmitting}>
                        {isSubmitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isEditMode ? 'Save Changes' : 'Create Task')}
                    </button>
                </div>
            </div>
        </div>
    )
}
