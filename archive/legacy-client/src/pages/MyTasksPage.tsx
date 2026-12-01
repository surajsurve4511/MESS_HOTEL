import React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, Play, CheckCircle2, Clock, AlertTriangle, ChefHat } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { workersApi, tasksApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const PRIORITY_COLOR: Record<string, string> = {
    critical: '#C62828', high: '#E65100', normal: '#1565C0', low: '#8A8A8A',
}

export default function MyTasksPage() {
    const queryClient = useQueryClient()
    const { user } = useAuthStore()

    const { data: tasks = [], isLoading } = useQuery({
        queryKey: ['myTasks'],
        queryFn: workersApi.myTasks,
        refetchInterval: 10000,
    })

    const updateStatusMutation = useMutation({
        mutationFn: ({ id, status }: { id: string; status: string }) => tasksApi.updateStatus(id, status),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['myTasks'] })
            toast.success('Task updated!')
        },
        onError: (err: any) => toast.error(err.message || 'Failed'),
    })

    const activeTasks = tasks.filter((t: any) => t.status === 'in_progress')
    const pendingTasks = tasks.filter((t: any) => t.status === 'open' || t.status === 'assigned')
    const doneTasks = tasks.filter((t: any) => t.status === 'done')

    return (
        <div className="page-container" style={{ maxWidth: 720 }}>
            {/* Header */}
            <header style={{ marginBottom: 28 }}>
                <div className="page-title-group">
                    <div className="page-icon-wrapper" style={{ background: '#E8F5E9' }}>
                        <ChefHat size={28} style={{ color: '#2E7D32' }} />
                    </div>
                    <div>
                        <h1 className="page-title">My Tasks</h1>
                        <p className="page-subtitle">{tasks.length} tasks assigned • auto-refreshes every 10s</p>
                    </div>
                </div>
            </header>

            {isLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
                    <div className="spinner spinner-dark spinner-lg" />
                </div>
            ) : tasks.length === 0 ? (
                <div className="card" style={{ padding: '60px 32px', textAlign: 'center', borderStyle: 'dashed' }}>
                    <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#E8F5E9', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                        <CheckCircle2 size={32} style={{ color: '#2E7D32', opacity: 0.5 }} />
                    </div>
                    <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: 4 }}>No tasks right now</h3>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                        Wait for your manager to assign tasks or punch in to get today's meal tasks.
                    </p>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                    {/* Active Tasks */}
                    {activeTasks.length > 0 && (
                        <TaskSection title="🔥 In Progress" count={activeTasks.length} color="#F9A825" tasks={activeTasks}
                            actionLabel="Mark Done" actionColor="#2E7D32"
                            onAction={(id) => updateStatusMutation.mutate({ id, status: 'done' })}
                        />
                    )}

                    {/* Pending Tasks */}
                    {pendingTasks.length > 0 && (
                        <TaskSection title="📋 Pending" count={pendingTasks.length} color="#E65100" tasks={pendingTasks}
                            actionLabel="Start" actionColor="#E65100"
                            onAction={(id) => updateStatusMutation.mutate({ id, status: 'in_progress' })}
                        />
                    )}

                    {/* Done Tasks */}
                    {doneTasks.length > 0 && (
                        <TaskSection title="✅ Completed" count={doneTasks.length} color="#2E7D32" tasks={doneTasks} />
                    )}
                </div>
            )}
        </div>
    )
}

/* ===== Task Section ===== */
function TaskSection({ title, count, color, tasks, actionLabel, actionColor, onAction }: {
    title: string; count: number; color: string; tasks: any[];
    actionLabel?: string; actionColor?: string; onAction?: (id: string) => void;
}) {
    return (
        <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <h2 style={{ fontSize: '0.9375rem', fontWeight: 700 }}>{title}</h2>
                <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: 12, background: `${color}18`, color }}>{count}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {tasks.map((task: any) => {
                    const isOverdue = task.due_at && new Date(task.due_at) < new Date() && task.status !== 'done'
                    return (
                        <div className="card" key={task.id} style={{ padding: '14px 18px', borderRadius: 'var(--radius-sm)', borderLeft: `3px solid ${color}` }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
                                <h4 style={{ flex: 1, fontSize: '0.9375rem', fontWeight: 700 }}>{task.title}</h4>
                                <span style={{
                                    fontSize: '0.5625rem', fontWeight: 800, padding: '2px 6px', borderRadius: 4,
                                    background: `${PRIORITY_COLOR[task.priority] || '#8A8A8A'}18`,
                                    color: PRIORITY_COLOR[task.priority] || '#8A8A8A',
                                    textTransform: 'uppercase', letterSpacing: 0.5,
                                }}>{task.priority}</span>
                            </div>

                            {task.description && (
                                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 8, lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                                    {task.description}
                                </p>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                                {task.due_at && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: isOverdue ? '#C62828' : 'var(--color-text-muted)', fontWeight: isOverdue ? 700 : 500 }}>
                                        {isOverdue ? <AlertTriangle size={13} /> : <Clock size={13} />}
                                        {format(new Date(task.due_at), 'EEE, MMM d · h:mm a')}
                                    </div>
                                )}

                                {actionLabel && onAction && (
                                    <button className="btn-primary"
                                        style={{ padding: '6px 16px', fontSize: '0.8125rem', background: `linear-gradient(135deg, ${actionColor}, ${actionColor}cc)` }}
                                        onClick={() => onAction(task.id)}>
                                        {actionLabel === 'Start' ? <Play size={13} /> : <CheckCircle2 size={13} />}
                                        {actionLabel}
                                    </button>
                                )}

                                {task.status === 'done' && task.completed_at && (
                                    <div style={{ fontSize: '0.75rem', color: '#2E7D32', fontWeight: 600 }}>
                                        <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                                        Done · {format(new Date(task.completed_at), 'h:mm a')}
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
