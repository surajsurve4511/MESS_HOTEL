import type { DishRecord, MenuSlotRecord } from '@/types/operations'
import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Save, CheckCircle2, X, Info, ChevronLeft, ChevronRight, Clock, Settings2, Trash2, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'
import { addDays, format, startOfWeek, subWeeks, addWeeks, isSameDay, eachDayOfInterval, isToday as isTodayFn } from 'date-fns'
import { menuApi, dishesApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import { Link } from 'react-router-dom'
import { MEAL_TIMINGS, type MealType } from '@/types/database'

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'snacks', 'dinner']
const MEAL_COLORS: Record<MealType, string> = {
    breakfast: '#FF9800',
    lunch: '#E65100',
    snacks: '#8D6E63',
    dinner: '#1B2A4A',
}

export default function MenuPlannerPage() {
    const queryClient = useQueryClient()
    const { activeMess } = useAuthStore()

    const [currentWeekStart, setCurrentWeekStart] = useState<Date>(startOfWeek(new Date(), { weekStartsOn: 1 }))
    const [selectedSlot, setSelectedSlot] = useState<{ day: number; type: MealType; date: Date } | null>(null)
    const [showCalendar, setShowCalendar] = useState(false)
    const [showTimingEditor, setShowTimingEditor] = useState(false)
    const [mealTimings, setMealTimings] = useState({ ...MEAL_TIMINGS })

    const messIdToUse = activeMess?.id ?? ''
    const { data: dishes = [] } = useQuery({ queryKey: ['dishes'], queryFn: dishesApi.list })

    const { data: menuWeek, isLoading, isError, refetch } = useQuery({
        queryKey: ['menu', messIdToUse, format(currentWeekStart, 'yyyy-MM-dd')],
        queryFn: () => menuApi.getWeek(messIdToUse, format(currentWeekStart, 'yyyy-MM-dd')),
        enabled: !!messIdToUse,
    })

    const publishMutation = useMutation({
        mutationFn: () => menuApi.publish(messIdToUse, format(currentWeekStart, 'yyyy-MM-dd')),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['menu', messIdToUse] })
            toast.success('Menu published! Workers can now see it.')
        },
        onError: (err) => toast.error(err.message || 'Failed to publish'),
    })

    const unpublishMutation = useMutation({
        mutationFn: () => menuApi.unpublish(messIdToUse, format(currentWeekStart, 'yyyy-MM-dd')),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['menu', messIdToUse] })
            toast.success('Menu unpublished — you can now edit it.')
        },
        onError: (err) => toast.error(err.message || 'Failed to unpublish'),
    })

    const isPublished = menuWeek?.status === 'published'
    const getSlot = (day: number, type: string) => menuWeek?.slots?.find((s) => s.day_of_week === day && s.meal_type === type)
    const weekDays = eachDayOfInterval({ start: currentWeekStart, end: addDays(currentWeekStart, 6) })

    if (!messIdToUse) {
        return (
            <div className="page-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
                <div className="spinner spinner-dark spinner-lg" />
            </div>
        )
    }

    return (
        <div className="page-container" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 0px)', overflow: 'hidden' }}>
            {/* Header */}
            <header className="page-header" style={{ flexShrink: 0 }}>
                <div className="page-title-group">
                    <div className="page-icon-wrapper">
                        <CalendarDays size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Weekly Menu Planner</h1>
                        <p className="page-subtitle">Plan Monday to Sunday • 4 meals/day for {activeMess?.name || 'your mess'}</p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Link className="btn-secondary" to="/mess/dishes">Dish library</Link>
                    {/* Schedule Timings */}
                    <button className="btn-secondary" onClick={() => setShowTimingEditor(true)} style={{ padding: '8px 14px' }}>
                        <Clock size={16} /> Preview timings
                    </button>

                    {/* Week Navigation with Calendar */}
                    <div style={{ display: 'flex', alignItems: 'center', background: 'var(--color-bg-card)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', boxShadow: 'var(--shadow-xs)', position: 'relative' }}>
                        <button aria-label="Previous week" onClick={() => setCurrentWeekStart(prev => subWeeks(prev, 1))}
                            style={{ padding: '8px 12px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontFamily: 'inherit', fontWeight: 600, fontSize: '0.875rem', borderRadius: '8px 0 0 8px' }}>
                            <ChevronLeft size={18} />
                        </button>
                        <button
                            onClick={() => setShowCalendar(!showCalendar)}
                            style={{ padding: '8px 14px', fontWeight: 700, fontSize: '0.875rem', borderLeft: '1px solid var(--color-border-light)', borderRight: '1px solid var(--color-border-light)', minWidth: 170, textAlign: 'center', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
                            <CalendarDays size={14} style={{ color: 'var(--color-primary)' }} />
                            {format(currentWeekStart, 'MMM d')} – {format(addDays(currentWeekStart, 6), 'MMM d, yyyy')}
                        </button>
                        <button aria-label="Next week" onClick={() => setCurrentWeekStart(prev => addWeeks(prev, 1))}
                            style={{ padding: '8px 12px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontFamily: 'inherit', fontWeight: 600, fontSize: '0.875rem', borderRadius: '0 8px 8px 0' }}>
                            <ChevronRight size={18} />
                        </button>

                        {/* Mini Calendar Dropdown */}
                        {showCalendar && (
                            <MiniCalendar
                                currentWeekStart={currentWeekStart}
                                onSelectWeek={(date) => { setCurrentWeekStart(startOfWeek(date, { weekStartsOn: 1 })); setShowCalendar(false) }}
                                onClose={() => setShowCalendar(false)}
                            />
                        )}
                    </div>

                    {/* Menu Actions */}
                    {isPublished ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="badge badge-accent" style={{ padding: '8px 16px', fontSize: '0.8125rem', gap: 6 }}>
                                <CheckCircle2 size={16} /> Published
                            </div>
                            <button className="btn-secondary" onClick={() => unpublishMutation.mutate()}
                                disabled={unpublishMutation.isPending}
                                title="Unpublish to make edits"
                                style={{ padding: '8px 14px', fontSize: '0.8125rem', gap: 4 }}>
                                <RotateCcw size={14} /> Unpublish
                            </button>
                            <button
                                disabled
                                title="Menu history is retained; permanent deletion is disabled"
                                style={{ padding: '8px 12px', background: 'none', border: '1px solid #EF5350', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: '#C62828', display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: 600 }}>
                                <Trash2 size={14} /> Delete
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {menuWeek?.id && (
                                <button
                                    disabled
                                    title="Menu history is retained; permanent deletion is disabled"
                                    style={{ padding: '8px 12px', background: 'none', border: '1px solid #EF5350', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: '#C62828', display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: 600 }}>
                                    <Trash2 size={14} />
                                </button>
                            )}
                            <button className="btn-primary" onClick={() => publishMutation.mutate()}
                                disabled={isError || publishMutation.isPending || !menuWeek || (menuWeek?.slots?.length || 0) === 0}>
                                {publishMutation.isPending ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : <Save size={18} />}
                                <span>Publish</span>
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {/* Meal Schedule Bar */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexShrink: 0, flexWrap: 'wrap' }}>
                {MEAL_ORDER.map((meal) => (
                    <div key={meal} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', fontSize: '0.8125rem', fontWeight: 600 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: MEAL_COLORS[meal] }} />
                        <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>{mealTimings[meal].label}</span>
                        <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>{mealTimings[meal].start} – {mealTimings[meal].end}</span>
                    </div>
                ))}
            </div>

            {/* Published Banner */}
            {isPublished && (
                <div style={{ margin: '0 0 16px', padding: '12px 20px', background: '#E3F2FD', border: '1px solid #90CAF9', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    <Info size={18} style={{ color: '#1565C0', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.8125rem', color: '#1565C0', fontWeight: 600 }}>This week's menu is published. Workers and subscribers can now see it.</span>
                </div>
            )}

            {/* Grid */}
            <div style={{ flex: 1, overflow: 'auto', paddingBottom: 20 }}>
                {isError ? (<p role="alert">Menu could not be verified. <button onClick={() => void refetch()}>Retry menu</button></p>) : isLoading ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
                        <div className="spinner spinner-dark spinner-lg" />
                    </div>
                ) : (
                    <div className="card" style={{ overflow: 'hidden' }}>
                        {/* Day Headers */}
                        <div style={{ display: 'grid', gridTemplateColumns: '56px repeat(7, 1fr)', background: 'var(--color-bg-elevated)', borderBottom: '2px solid var(--color-border)' }}>
                            <div style={{ borderRight: '1px solid var(--color-border-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Clock size={14} style={{ color: 'var(--color-text-muted)' }} />
                            </div>
                            {weekDays.map((date, i) => {
                                const today = isTodayFn(date)
                                return (
                                    <div key={i} style={{ padding: '12px 8px', textAlign: 'center', borderRight: i < 6 ? '1px solid var(--color-border-light)' : 'none', background: today ? 'var(--color-primary-50)' : 'transparent' }}>
                                        <div style={{ fontSize: '0.625rem', fontWeight: 800, color: today ? 'var(--color-primary)' : 'var(--color-text-muted)', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 2 }}>
                                            {format(date, 'EEE')}
                                        </div>
                                        <div style={{ fontSize: '1.125rem', fontWeight: 800, color: today ? 'var(--color-primary)' : 'var(--color-text)' }}>
                                            {format(date, 'd')}
                                        </div>
                                        <div style={{ fontSize: '0.625rem', color: 'var(--color-text-muted)', marginTop: 1 }}>
                                            {format(date, 'MMM')}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>

                        {/* 4 Meal Rows */}
                        {MEAL_ORDER.map((mealType) => (
                            <div key={mealType} style={{ display: 'grid', gridTemplateColumns: '56px repeat(7, 1fr)', borderBottom: '1px solid var(--color-border-light)' }}>
                                {/* Meal Label */}
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg-elevated)', borderRight: '1px solid var(--color-border-light)', position: 'relative' }}>
                                    <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                        <span style={{ fontSize: '0.5625rem', fontWeight: 800, letterSpacing: 2, color: MEAL_COLORS[mealType], textTransform: 'uppercase' }}>
                                            {mealTimings[mealType].label}
                                        </span>
                                    </div>
                                    <div style={{ position: 'absolute', bottom: 6, left: '50%', fontSize: '0.5rem', color: 'var(--color-text-muted)', fontWeight: 600, whiteSpace: 'nowrap', writingMode: 'vertical-rl', transform: 'rotate(180deg) translateX(50%)' }}>
                                        {mealTimings[mealType].start}
                                    </div>
                                </div>

                                {/* 7 Day Slots */}
                                {weekDays.map((date, colIdx) => {
                                    const dayOfWeek = colIdx + 1
                                    const slot = getSlot(dayOfWeek, mealType)
                                    const today = isTodayFn(date)

                                    return (
                                        <div
                                            key={colIdx}
                                            role="button" tabIndex={isPublished ? -1 : 0} aria-disabled={isPublished}
                                            aria-label={`${format(date, 'EEEE')} ${mealType} menu`}
                                            onKeyDown={event => { if (!isPublished && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setSelectedSlot({ day: dayOfWeek, type: mealType, date }); } }}
                                            onClick={() => !isPublished && setSelectedSlot({ day: dayOfWeek, type: mealType, date })}
                                            style={{
                                                padding: 8, minHeight: 100, display: 'flex', flexDirection: 'column',
                                                borderRight: colIdx < 6 ? '1px solid var(--color-border-light)' : 'none',
                                                cursor: isPublished ? 'default' : 'pointer',
                                                background: today ? 'rgba(230, 81, 0, 0.02)' : 'transparent',
                                                transition: 'background 0.15s',
                                            }}
                                            onMouseEnter={(e) => !isPublished && (e.currentTarget.style.background = 'var(--color-primary-50)')}
                                            onMouseLeave={(e) => (e.currentTarget.style.background = today ? 'rgba(230, 81, 0, 0.02)' : 'transparent')}
                                        >
                                            {slot ? (
                                                <>
                                                    <div style={{ flex: 1 }}>
                                                        {slot.dishes?.slice(0, 2).map((d, idx: number) => (
                                                            <div key={idx} style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text)', marginBottom: 3, lineHeight: 1.2 }}>
                                                                • {dishes.find((dish: { id: string; name: string }) => dish.id === (typeof d === 'string' ? d : d.id))?.name ?? 'Unavailable dish'}
                                                            </div>
                                                        ))}
                                                        {(slot.dishes?.length || 0) > 2 && (
                                                            <div style={{ fontSize: '0.625rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                                                                +{slot.dishes.length - 2} more
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div style={{ marginTop: 'auto', display: 'inline-block', padding: '2px 6px', background: 'var(--color-bg-elevated)', borderRadius: 4, fontSize: '0.625rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                                                        {slot.portions} ptns
                                                    </div>
                                                </>
                                            ) : (
                                                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {!isPublished && (
                                                        <span style={{ fontSize: '0.6875rem', color: 'var(--color-border)', fontWeight: 500 }}>+</span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Slot Editor Panel */}
            {selectedSlot && (
                <SlotEditorPanel
                    messId={messIdToUse}
                    weekStartDate={format(currentWeekStart, 'yyyy-MM-dd')}
                    dayOfWeek={selectedSlot.day}
                    date={selectedSlot.date}
                    mealType={selectedSlot.type}
                    currentSlot={getSlot(selectedSlot.day, selectedSlot.type)}
                    dishes={dishes}
                    mealTimings={mealTimings}
                    onClose={() => setSelectedSlot(null)}
                />
            )}

            {/* Timing Editor Modal */}
            {showTimingEditor && (
                <TimingEditorModal
                    timings={mealTimings}
                    onSave={(t) => { setMealTimings(t); setShowTimingEditor(false); toast.success('Preview updated for this page only') }}
                    onClose={() => setShowTimingEditor(false)}
                />
            )}
        </div>
    )
}

/* ===== Mini Calendar Dropdown ===== */
function MiniCalendar({ currentWeekStart, onSelectWeek, onClose }: { currentWeekStart: Date; onSelectWeek: (d: Date) => void; onClose: () => void }) {
    const [viewMonth, setViewMonth] = useState(new Date(currentWeekStart))

    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const firstDayOfMonth = new Date(year, month, 1)
    const lastDayOfMonth = new Date(year, month + 1, 0)
    const startPad = (firstDayOfMonth.getDay() + 6) % 7 // Monday start
    const daysInMonth = lastDayOfMonth.getDate()

    const cells: (Date | null)[] = []
    for (let i = 0; i < startPad; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))

    return (
        <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={onClose} />
            <div style={{ position: 'absolute', top: '110%', right: 0, background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', padding: 16, zIndex: 100, width: 280, animation: 'fadeIn 0.15s ease-out' }}>
                {/* Month Nav */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <button onClick={() => setViewMonth(new Date(year, month - 1, 1))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-secondary)' }}><ChevronLeft size={16} /></button>
                    <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>{format(viewMonth, 'MMMM yyyy')}</span>
                    <button onClick={() => setViewMonth(new Date(year, month + 1, 1))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-secondary)' }}><ChevronRight size={16} /></button>
                </div>

                {/* Day Headers */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
                    {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                        <div key={d} style={{ textAlign: 'center', fontSize: '0.625rem', fontWeight: 700, color: 'var(--color-text-muted)', padding: 4, letterSpacing: 0.5 }}>{d}</div>
                    ))}
                </div>

                {/* Day Cells */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
                    {cells.map((date, i) => {
                        if (!date) return <div key={i} />
                        const isCurrentWeek = date >= currentWeekStart && date <= addDays(currentWeekStart, 6)
                        const isToday = isSameDay(date, new Date())
                        return (
                            <button
                                key={i}
                                onClick={() => onSelectWeek(date)}
                                style={{
                                    width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: '0.75rem', fontWeight: isToday ? 800 : 500, borderRadius: 8,
                                    border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                                    background: isCurrentWeek ? 'var(--color-primary-50)' : 'transparent',
                                    color: isToday ? 'var(--color-primary)' : isCurrentWeek ? 'var(--color-primary-dark)' : 'var(--color-text)',
                                    outline: isToday ? '2px solid var(--color-primary)' : 'none',
                                }}
                            >
                                {date.getDate()}
                            </button>
                        )
                    })}
                </div>

                {/* Today Button */}
                <button onClick={() => onSelectWeek(new Date())} style={{ width: '100%', marginTop: 10, padding: '6px 0', background: 'var(--color-primary-50)', border: '1px solid var(--color-primary-100)', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: '0.75rem', color: 'var(--color-primary)' }}>
                    Jump to Today
                </button>
            </div>
        </>
    )
}

/* ===== Timing Editor Modal ===== */
function TimingEditorModal({ timings, onSave, onClose }: { timings: typeof MEAL_TIMINGS; onSave: (t: typeof MEAL_TIMINGS) => void; onClose: () => void }) {
    const [local, setLocal] = useState({ ...timings })

    const update = (meal: MealType, field: 'start' | 'end', value: string) => {
        setLocal(prev => ({ ...prev, [meal]: { ...prev[meal], [field]: value } }))
    }

    return (
        <div className="modal-overlay">
            <div className="modal-panel" style={{ maxWidth: 520 }}>
                <div className="modal-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Settings2 size={20} style={{ color: 'var(--color-primary)' }} />
                        <h2>Meal Schedule Timings</h2>
                    </div>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><X size={20} /></button>
                </div>

                <div className="modal-body">
                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 20 }}>
                        Preview meal times on this page only; changes reset when you leave or reload. Configure real attendance windows in Attendance. This preview does not change worker scheduling.
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {MEAL_ORDER.map((meal) => (
                            <div key={meal} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 16px', background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-light)' }}>
                                <div style={{ width: 10, height: 10, borderRadius: '50%', background: MEAL_COLORS[meal], flexShrink: 0 }} />
                                <span style={{ fontWeight: 700, fontSize: '0.875rem', minWidth: 80, textTransform: 'capitalize' }}>{local[meal].label}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                                    <input type="time" className="input-field" style={{ width: 120, padding: '6px 10px', fontSize: '0.8125rem', fontWeight: 600 }}
                                        value={local[meal].start} onChange={(e) => update(meal, 'start', e.target.value)} />
                                    <span style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>to</span>
                                    <input type="time" className="input-field" style={{ width: 120, padding: '6px 10px', fontSize: '0.8125rem', fontWeight: 600 }}
                                        value={local[meal].end} onChange={(e) => update(meal, 'end', e.target.value)} />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" onClick={() => onSave(local)}>
                        <Save size={16} /> Apply preview
                    </button>
                </div>
            </div>
        </div>
    )
}

/* ===== Slot Editor Slide Panel ===== */
function SlotEditorPanel({ messId, weekStartDate, dayOfWeek, date, mealType, currentSlot, dishes, mealTimings, onClose }: { messId: string; weekStartDate: string; dayOfWeek: number; date: Date; mealType: MealType; currentSlot?: MenuSlotRecord; dishes: DishRecord[]; mealTimings: typeof MEAL_TIMINGS; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [portions, setPortions] = useState(currentSlot?.portions ?? 50)
    const [notes, setNotes] = useState(currentSlot?.notes || '')
    const [selectedDishes, setSelectedDishes] = useState<string[]>((currentSlot?.dishes || []).map((dish: string | { id: string }) => typeof dish === 'string' ? dish : dish.id))

    const saveMutation = useMutation({
        mutationFn: menuApi.saveSlot,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['menu', messId] })
            toast.success(`${mealTimings[mealType]?.label || mealType} updated!`)
            onClose()
        },
        onError: (err) => {
            toast.error(err.message || 'Failed to save')
            setIsSubmitting(false)
        },
    })

    const handleSave = () => {
        setIsSubmitting(true)
        saveMutation.mutate({ messId, weekStartDate, dayOfWeek, mealType, dishes: selectedDishes, portions, notes })
    }

    const toggleDish = (dish: DishRecord) => {
        if (selectedDishes.includes(dish.id)) {
            setSelectedDishes(selectedDishes.filter(id => id !== dish.id))
        } else {
            setSelectedDishes([...selectedDishes, dish.id])
        }
    }

    return (
        <div className="slide-panel">
            {/* Backdrop */}
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(27,42,74,0.2)', zIndex: -1 }} onClick={onClose} />

            <div className="slide-panel-header">
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: MEAL_COLORS[mealType as MealType] || 'var(--color-primary)' }} />
                        <h2 style={{ fontSize: '1.125rem', fontWeight: 700, textTransform: 'capitalize' }}>
                            {mealTimings[mealType]?.label || mealType}
                        </h2>
                    </div>
                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                        {format(date, 'EEEE, MMM d, yyyy')} • {mealTimings[mealType]?.start} – {mealTimings[mealType]?.end}
                    </p>
                </div>
                <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6, borderRadius: '50%' }}>
                    <X size={20} />
                </button>
            </div>

            <div className="slide-panel-body">
                {/* Portions */}
                <div style={{ marginBottom: 24 }}>
                    <label className="label" htmlFor="menu-portions">Expected Portions</label>
                    <input id="menu-portions" type="number" className="input-field" style={{ fontSize: '1.125rem', fontWeight: 700 }}
                        value={portions} onChange={(e) => setPortions(parseInt(e.target.value) || 0)} />
                    <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 6 }}>Drives auto-inventory and shopping list calculation.</p>
                </div>

                {/* Dish Selection */}
                <div style={{ marginBottom: 24 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <label className="label" style={{ marginBottom: 0 }}>Select Dishes</label>
                        <span className="badge badge-primary">{selectedDishes.length} selected</span>
                    </div>

                    <div style={{ maxHeight: '35vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {dishes.length === 0 ? (
                            <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: 20 }}>
                                No dishes yet. <Link to="/mess/dishes">Add dishes in the MessMaster dish library</Link> first.
                            </p>
                        ) : dishes.map((dish: DishRecord) => {
                            const isSelected = selectedDishes.includes(dish.id)
                            return (
                                <div key={dish.id} onClick={() => toggleDish(dish)} style={{
                                    padding: '10px 14px', borderRadius: 'var(--radius-sm)',
                                    border: `1.5px solid ${isSelected ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                    background: isSelected ? 'var(--color-primary-50)' : 'var(--color-bg-card)',
                                    display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', transition: 'all 0.15s ease',
                                }}>
                                    <div style={{
                                        width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                                        border: `2px solid ${isSelected ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                        background: isSelected ? 'var(--color-primary)' : 'white',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    }}>
                                        {isSelected && <CheckCircle2 size={10} style={{ color: 'white' }} />}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{dish.name}</div>
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>{dish.category}</div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>

                {/* Notes */}
                <div>
                    <label className="label">Chef Notes (Optional)</label>
                    <textarea className="input-field" rows={2} placeholder="e.g., Less spicy, VIP visit..."
                        value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
            </div>

            <div className="slide-panel-footer">
                <button className="btn-secondary" style={{ flex: 1 }} onClick={onClose} disabled={isSubmitting}>Cancel</button>
                <button className="btn-primary" style={{ flex: 1 }} onClick={handleSave} disabled={isSubmitting}>
                    {isSubmitting ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Save Slot'}
                </button>
            </div>
        </div>
    )
}
