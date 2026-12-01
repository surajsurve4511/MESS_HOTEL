import MealSessions from '../MealSessions'
import '../forms.css'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, CheckCircle2, XCircle, Users, Calendar } from 'lucide-react'
import toast from 'react-hot-toast'
import { format, addDays, subDays } from 'date-fns'
import { attendanceApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'] as const
const MEAL_EMOJI: Record<string, string> = { breakfast: '🌅', lunch: '☀️', snacks: '🍪', dinner: '🌙' }

export default function AttendancePage() {
    const queryClient = useQueryClient()
    const { activeMess, user, organization } = useAuthStore()
    const [date, setDate] = useState(new Date())
    const dateKey = format(date, 'yyyy-MM-dd')

    const messId = activeMess?.id ?? ''

    const { data, isLoading } = useQuery({
        queryKey: ['attendance-grid', messId, dateKey],
        queryFn: () => attendanceApi.grid(messId, dateKey),
        enabled: !!messId,
    })

    const markMutation = useMutation({
        mutationFn: attendanceApi.mark,
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['attendance-grid'] }) },
        onError: (err) => toast.error(err.message),
    })

    const bulkMarkMutation = useMutation({
        mutationFn: attendanceApi.bulkMark,
        onSuccess: (data) => { queryClient.invalidateQueries({ queryKey: ['attendance-grid'] }); toast.success(data.message) },
        onError: (err) => toast.error(err.message),
    })

    const toggleAttendance = (subscriberId: string, mealType: string, currentStatus: string | null) => {
        const newStatus = currentStatus === 'present' ? 'absent' : 'present'
        markMutation.mutate({ messId, subscriberId, mealType, date: dateKey, status: newStatus })
    }

    const bulkMark = (mealType: string, status: string) => {
        bulkMarkMutation.mutate({ messId, mealType, date: dateKey, status })
    }

    if (!messId) return <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}><div className="spinner spinner-dark spinner-lg" /></div>

    const grid = data?.grid || []
    const isToday = format(new Date(), 'yyyy-MM-dd') === dateKey

    return (
        <div className="page-container">
            <header className="page-header">
                <div className="page-title-group">
                    <div className="page-icon-wrapper"><ClipboardList size={28} /></div>
                    <div>
                        <h1 className="page-title">Attendance</h1>
                        <p className="page-subtitle">
                            {isToday ? 'Today' : format(date, 'EEEE')} — {format(date, 'dd MMM yyyy')}
                            {data && <span style={{ marginLeft: 12, fontWeight: 700 }}>
                                <span style={{ color: '#2E7D32' }}>✅ {data.presentCount}</span>
                                <span style={{ color: '#C62828', marginLeft: 8 }}>❌ {data.absentCount}</span>
                                <span style={{ color: 'var(--color-text-muted)', marginLeft: 8 }}>/ {data.totalSubscribers} members</span>
                            </span>}
                        </p>
                    </div>
                </div>
            </header>

            {/* Date Navigation */}
            <div className="mess-attendance-date-nav">
                <button className="btn-secondary" onClick={() => setDate(prev => subDays(prev, 1))} style={{ padding: '6px 12px' }}>← Prev</button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calendar size={16} style={{ color: 'var(--color-primary)' }} />
                    <input type="date" className="input-field" style={{ width: 160, fontSize: '0.8125rem' }}
                        value={dateKey} onChange={(e) => setDate(new Date(e.target.value + 'T12:00:00'))} />
                </div>
                <button className="btn-secondary" onClick={() => setDate(prev => addDays(prev, 1))} style={{ padding: '6px 12px' }}>Next →</button>
                {!isToday && <button className="btn-primary" onClick={() => setDate(new Date())} style={{ padding: '6px 14px', fontSize: '0.75rem' }}>Today</button>}
            </div>

            <MealSessions key={`${organization?.id}:${user?.id}:${messId}:${dateKey}`} messId={messId} date={dateKey} members={data?.grid??[]}/>
            {/* Attendance Grid */}
            {isLoading ? (
                <div style={{ textAlign: 'center', padding: 60 }}><div className="spinner spinner-dark spinner-lg" /></div>
            ) : grid.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '60px 32px', borderStyle: 'dashed' }}>
                    <Users size={40} style={{ color: 'var(--color-primary)', opacity: 0.3, marginBottom: 12 }} />
                    <h3 style={{ fontWeight: 700, marginBottom: 4 }}>No active subscribers</h3>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Add subscribers first to start marking attendance.</p>
                </div>
            ) : (
                <div className="card" style={{ padding: 0, overflow: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem', minWidth: 600 }}>
                        <thead>
                            <tr style={{ background: 'var(--color-bg-elevated)' }}>
                                <th style={{ padding: '12px 20px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'left', position: 'sticky', left: 0, background: 'var(--color-bg-elevated)', zIndex: 1 }}>Member</th>
                                {MEALS.map(meal => (
                                    <th key={meal} style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'center', minWidth: 100 }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                                            <span>{MEAL_EMOJI[meal]} {meal.charAt(0).toUpperCase() + meal.slice(1)}</span>
                                            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                                                <button disabled={grid.some((row:{billing_mode?:string})=>row.billing_mode==='fixed_period_v1')} onClick={() => bulkMark(meal, 'present')} title="Mark all present"
                                                    style={{ padding: '2px 6px', background: '#E8F5E9', border: '1px solid #A5D6A7', borderRadius: 4, cursor: 'pointer', fontSize: '0.5625rem', fontWeight: 700, color: '#2E7D32', fontFamily: 'inherit' }}>
                                                    All ✅
                                                </button>
                                            </div>
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {grid.map((row, i: number) => (
                                <tr key={row.subscriber_id} style={{ borderTop: i > 0 ? '1px solid var(--color-border-light)' : 'none' }}>
                                    <td style={{ padding: '10px 20px', position: 'sticky', left: 0, background: 'var(--color-bg-card)', zIndex: 1 }}>
                                        <div style={{ fontWeight: 600 }}>{row.name}</div>
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>{row.plan_name || 'No plan'}</div>
                                    </td>
                                    {MEALS.map(meal => {
                                        const mealData = row.meals[meal]
                                        if (!mealData.included) {
                                            return (
                                                <td key={meal} className="mess-attendance-cell">
                                                    <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>—</span>
                                                </td>
                                            )
                                        }
                                        if(row.billing_mode==='fixed_period_v1')return <td key={meal} className="mess-attendance-cell"> {mealData.status==='present'?'Served':'Use meal service above'} </td>
                                        const isPresent = mealData.status === 'present'
                                        const isAbsent = mealData.status === 'absent'
                                        const isUnmarked = !mealData.status
                                        return (
                                            <td key={meal} className="mess-attendance-cell">
                                                <button onClick={() => toggleAttendance(row.subscriber_id, meal, mealData.status)}
                                                    style={{
                                                        width: 44, height: 44, borderRadius: 'var(--radius-md)', border: '2px solid',
                                                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        margin: '0 auto', transition: 'all 0.15s',
                                                        background: isPresent ? '#E8F5E9' : isAbsent ? '#FFEBEE' : 'var(--color-bg-elevated)',
                                                        borderColor: isPresent ? '#4CAF50' : isAbsent ? '#EF5350' : 'var(--color-border)',
                                                    }}>
                                                    {isPresent && <CheckCircle2 size={22} color="#2E7D32" />}
                                                    {isAbsent && <XCircle size={22} color="#C62828" />}
                                                    {isUnmarked && <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--color-border)' }} />}
                                                </button>
                                            </td>
                                        )
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
