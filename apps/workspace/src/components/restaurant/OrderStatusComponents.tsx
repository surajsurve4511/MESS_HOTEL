import { errorMessage } from '@/lib/errorMessage'
import { downloadThermalJob } from '@/products/restaurant/downloadReceipt'
/** Server-authorized lifecycle controls and receipt display. Codex, 2026-10-08. */
import { useState } from 'react'
import { restaurantApi } from '@/lib/api'
import toast from 'react-hot-toast'
import {
    Check, X, ChefHat, Bell, UtensilsCrossed, Receipt,
    FileText, BadgeCheck, Archive, Ban, Trash2, Loader2,
    Download,
    type LucideIcon,
} from 'lucide-react'

// ================================================================
// ORDER STATUS TYPES & CONFIG
//
// Single source of truth for all order status display and actions.
// The backend drives WHICH transitions are shown via `allowedTransitions`;
// this config drives HOW they are shown.
// ================================================================

export type OrderStatus =
    | 'pending' | 'confirmed' | 'preparing' | 'partially_ready'
    | 'ready' | 'served' | 'bill_requested' | 'billed'
    | 'paid' | 'completed' | 'cancelled' | 'rejected' | 'voided'

// ────────────────── STATUS BADGE CONFIG ──────────────────

interface StatusConfig {
    label: string
    color: string       // background
    textColor: string   // text / border
    dot: string         // dot indicator color
}

const STATUS_CONFIG: Record<OrderStatus, StatusConfig> = {
    pending:          { label: 'Pending',         color: '#FFF7ED', textColor: '#B45309', dot: '#F59E0B' },
    confirmed:        { label: 'Confirmed',       color: '#EFF6FF', textColor: '#1D4ED8', dot: '#3B82F6' },
    preparing:        { label: 'Preparing',       color: '#FFF3E0', textColor: '#C2410C', dot: '#F97316' },
    partially_ready:  { label: 'Partially Ready', color: '#FEFCE8', textColor: '#A16207', dot: '#EAB308' },
    ready:            { label: 'Ready',           color: '#F0FDF4', textColor: '#15803D', dot: '#22C55E' },
    served:           { label: 'Served',          color: '#F0FDFA', textColor: '#0F766E', dot: '#14B8A6' },
    bill_requested:   { label: 'Bill Requested',  color: '#FAF5FF', textColor: '#7E22CE', dot: '#A855F7' },
    billed:           { label: 'Billed',          color: '#EEF2FF', textColor: '#4338CA', dot: '#6366F1' },
    paid:             { label: 'Paid',            color: '#ECFDF5', textColor: '#047857', dot: '#10B981' },
    completed:        { label: 'Completed',       color: '#F3F4F6', textColor: '#4B5563', dot: '#9CA3AF' },
    cancelled:        { label: 'Cancelled',       color: '#FEF2F2', textColor: '#B91C1C', dot: '#EF4444' },
    rejected:         { label: 'Rejected',        color: '#FEF2F2', textColor: '#B91C1C', dot: '#EF4444' },
    voided:           { label: 'Voided',          color: '#F8FAFC', textColor: '#475569', dot: '#64748B' },
}

// ────────────────── TRANSITION BUTTON CONFIG ──────────────────

interface TransitionConfig {
    label: string
    icon: LucideIcon
    variant: 'primary' | 'success' | 'danger' | 'secondary' | 'ghost'
    destructive: boolean  // if true, show confirmation modal
    priority: number      // lower = shown first in compact view (order list row)
}

const TRANSITION_CONFIG: Record<string, TransitionConfig> = {
    confirmed:      { label: 'Confirm',          icon: Check,             variant: 'primary',   destructive: false, priority: 1 },
    rejected:       { label: 'Reject',           icon: X,                 variant: 'danger',    destructive: true,  priority: 2 },
    preparing:      { label: 'Mark Preparing',   icon: ChefHat,           variant: 'secondary', destructive: false, priority: 3 },
    partially_ready:{ label: 'Partially Ready',  icon: Bell,              variant: 'secondary', destructive: false, priority: 5 },
    ready:          { label: 'Mark Ready',       icon: Bell,              variant: 'success',   destructive: false, priority: 4 },
    served:         { label: 'Mark Served',      icon: UtensilsCrossed,   variant: 'primary',   destructive: false, priority: 3 },
    bill_requested: { label: 'Request Bill',     icon: Receipt,           variant: 'secondary', destructive: false, priority: 4 },
    billed:         { label: 'Generate Bill',    icon: FileText,          variant: 'primary',   destructive: false, priority: 3 },
    paid:           { label: 'Mark Paid',        icon: BadgeCheck,        variant: 'success',   destructive: false, priority: 2 },
    completed:      { label: 'Complete',         icon: Archive,           variant: 'ghost',     destructive: false, priority: 6 },
    cancelled:      { label: 'Cancel Order',     icon: Ban,               variant: 'danger',    destructive: true,  priority: 7 },
    voided:         { label: 'Void Order',       icon: Trash2,            variant: 'danger',    destructive: true,  priority: 8 },
}

// Variant → inline styles
const VARIANT_STYLES: Record<string, React.CSSProperties> = {
    primary:   { background: '#3B82F6', color: '#fff', border: '1px solid #3B82F6' },
    success:   { background: '#22C55E', color: '#fff', border: '1px solid #22C55E' },
    danger:    { background: '#EF4444', color: '#fff', border: '1px solid #EF4444' },
    secondary: { background: '#F3F4F6', color: '#374151', border: '1px solid #E5E7EB' },
    ghost:     { background: 'transparent', color: '#6B7280', border: '1px solid #E5E7EB' },
}


// ================================================================
// <OrderStatusBadge /> — Color-coded status indicator
// ================================================================

interface StatusBadgeProps {
    status: OrderStatus | string
    size?: 'sm' | 'md'
}

export function OrderStatusBadge({ status, size = 'md' }: StatusBadgeProps) {
    const config = STATUS_CONFIG[status as OrderStatus] || STATUS_CONFIG.pending
    const isSmall = size === 'sm'

    return (
        <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: isSmall ? '4px' : '6px',
            padding: isSmall ? '2px 8px' : '4px 12px',
            borderRadius: '20px',
            fontSize: isSmall ? '11px' : '12px',
            fontWeight: 600,
            letterSpacing: '0.02em',
            background: config.color,
            color: config.textColor,
            border: `1px solid ${config.textColor}22`,
            whiteSpace: 'nowrap',
        }}>
            <span style={{
                width: isSmall ? '6px' : '7px',
                height: isSmall ? '6px' : '7px',
                borderRadius: '50%',
                background: config.dot,
                flexShrink: 0,
            }} />
            {config.label}
        </span>
    )
}


// ================================================================
// <ConfirmationModal /> — For destructive actions
// ================================================================

interface ConfirmModalProps {
    isOpen: boolean
    title: string
    message: string
    confirmLabel: string
    onConfirm: (reason: string) => void
    onCancel: () => void
    loading: boolean
    showReasonInput?: boolean
}

function ConfirmationModal({
    isOpen, title, message, confirmLabel,
    onConfirm, onCancel, loading, showReasonInput = true,
}: ConfirmModalProps) {
    const [reason, setReason] = useState('')

    if (!isOpen) return null

    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
        }} onClick={onCancel}>
            <div style={{
                background: '#fff', borderRadius: '16px', padding: '28px',
                maxWidth: '420px', width: '90%', boxShadow: '0 25px 50px rgba(0,0,0,0.25)',
                animation: 'fadeInScale 0.2s ease',
            }} onClick={e => e.stopPropagation()}>
                <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: '#111' }}>{title}</h3>
                <p style={{ margin: '0 0 20px', color: '#6B7280', fontSize: '14px', lineHeight: 1.5 }}>{message}</p>

                {showReasonInput && (
                    <textarea
                        value={reason}
                        onChange={e => setReason(e.target.value)}
                        placeholder="Reason (optional)"
                        rows={3}
                        style={{
                            width: '100%', padding: '10px 12px', borderRadius: '8px',
                            border: '1px solid #E5E7EB', fontSize: '14px', resize: 'vertical',
                            marginBottom: '20px', fontFamily: 'inherit',
                        }}
                    />
                )}

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button
                        onClick={onCancel}
                        disabled={loading}
                        style={{
                            padding: '8px 20px', borderRadius: '8px', fontSize: '14px',
                            fontWeight: 600, cursor: 'pointer', border: '1px solid #E5E7EB',
                            background: '#fff', color: '#374151',
                        }}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => onConfirm(reason)}
                        disabled={loading}
                        style={{
                            padding: '8px 20px', borderRadius: '8px', fontSize: '14px',
                            fontWeight: 600, cursor: loading ? 'wait' : 'pointer',
                            border: 'none', background: '#EF4444', color: '#fff',
                            display: 'flex', alignItems: 'center', gap: '6px',
                            opacity: loading ? 0.7 : 1,
                        }}
                    >
                        {loading && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    )
}


// ================================================================
// <OrderActionButtons /> — Dynamic buttons driven by allowedTransitions
// ================================================================

interface OrderActionButtonsProps {
    orderId: string
    orderNumber?: string
    currentStatus: OrderStatus | string
    allowedTransitions?: string[]
    onSuccess: () => void
    compact?: boolean        // true = order list row (max 2 primary actions)
    onPaymentClick?: () => void // special handler for payment modal
}

export function OrderActionButtons({
    orderId,
    orderNumber,
    currentStatus,
    allowedTransitions,
    onSuccess,
    compact = false,
    onPaymentClick,
}: OrderActionButtonsProps) {
    const [loading, setLoading] = useState<string | null>(null) // which transition is loading
    const [confirmModal, setConfirmModal] = useState<string | null>(null) // which destructive action

    // Missing server evidence cannot manufacture mutation authority from a lifecycle status.
    const transitions = Array.isArray(allowedTransitions) ? allowedTransitions.filter(value => typeof value === 'string') : []

    // Sort by priority and limit in compact mode
    const sortedTransitions = [...transitions]
        .filter(t => Object.hasOwn(TRANSITION_CONFIG, t)) // only explicitly known transitions
        .filter(t => t !== 'paid' || typeof onPaymentClick === 'function')
        .sort((a, b) => (TRANSITION_CONFIG[a]?.priority ?? 99) - (TRANSITION_CONFIG[b]?.priority ?? 99))

    const visibleTransitions = compact ? sortedTransitions.slice(0, 2) : sortedTransitions

    if (visibleTransitions.length === 0) return null

    // ── Handle transition ──
    const executeTransition = async (newStatus: string, reason?: string) => {
        setLoading(newStatus)
        try {
            // Special case: confirm/reject use dedicated endpoints
            if (newStatus === 'confirmed' && currentStatus === 'pending') {
                await restaurantApi.confirmOrder(orderId)
            } else if (newStatus === 'rejected' && currentStatus === 'pending') {
                await restaurantApi.rejectOrder(orderId, reason || '')
            } else if (newStatus === 'paid') {
                onPaymentClick?.()
                setLoading(null)
                return
            } else {
                await restaurantApi.updateOrderStatus(orderId, newStatus, reason)
            }

            const config = TRANSITION_CONFIG[newStatus]
            toast.success(`Order ${orderNumber || ''} → ${config?.label || newStatus}`)
            onSuccess()

            // Auto-download bill PDF when order transitions to 'billed'
            if (newStatus === 'billed') {
                try {
                    await restaurantApi.downloadBill(orderId, orderNumber || orderId)
                    toast.success('Receipt downloaded')
                } catch (dlErr) {
                    toast.error(`Bill download failed: ${errorMessage(dlErr)}`)
                }
            }
        } catch (err) {
            toast.error(errorMessage(err, `Failed to update order`))
        } finally {
            setLoading(null)
            setConfirmModal(null)
        }
    }

    const handleClick = (newStatus: string) => {
        const config = TRANSITION_CONFIG[newStatus]
        if (config?.destructive) {
            setConfirmModal(newStatus)
        } else {
            executeTransition(newStatus)
        }
    }

    return (
        <>
            <div style={{
                display: 'flex',
                gap: compact ? '6px' : '8px',
                flexWrap: 'wrap',
            }}>
                {visibleTransitions.map(transition => {
                    const config = TRANSITION_CONFIG[transition]
                    if (!config) return null
                    const Icon = config.icon
                    const isLoading = loading === transition
                    const isDisabled = loading !== null

                    return (
                        <button
                            key={transition}
                            onClick={() => handleClick(transition)}
                            disabled={isDisabled}
                            style={{
                                ...VARIANT_STYLES[config.variant],
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: compact ? '5px 10px' : '7px 14px',
                                borderRadius: '8px',
                                fontSize: compact ? '12px' : '13px',
                                fontWeight: 600,
                                cursor: isDisabled ? 'not-allowed' : 'pointer',
                                opacity: isDisabled && !isLoading ? 0.5 : 1,
                                transition: 'all 0.15s ease',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {isLoading
                                ? <Loader2 size={compact ? 12 : 14} style={{ animation: 'spin 1s linear infinite' }} />
                                : <Icon size={compact ? 12 : 14} />
                            }
                            {config.label}
                        </button>
                    )
                })}
            </div>

            {/* Confirmation modal for destructive actions */}
            {confirmModal && (
                <ConfirmationModal
                    isOpen={true}
                    title={`${TRANSITION_CONFIG[confirmModal]?.label}?`}
                    message={`Are you sure you want to ${TRANSITION_CONFIG[confirmModal]?.label.toLowerCase()} order ${orderNumber || orderId.slice(0, 8)}? This action cannot be undone.`}
                    confirmLabel={TRANSITION_CONFIG[confirmModal]?.label || 'Confirm'}
                    onConfirm={(reason) => executeTransition(confirmModal, reason)}
                    onCancel={() => setConfirmModal(null)}
                    loading={loading === confirmModal}
                    showReasonInput={['rejected', 'cancelled', 'voided'].includes(confirmModal)}
                />
            )}
        </>
    )
}


// ================================================================
// <DownloadReceiptButton /> — Standalone reprint button
//
// Shown on order detail views for orders already in
// billed / paid / completed state.
// ================================================================

const RECEIPT_STATUSES = ['billed', 'paid', 'completed']

interface DownloadReceiptProps {
    orderId: string
    orderNumber?: string
    currentStatus: OrderStatus | string
    compact?: boolean
}

export function DownloadReceiptButton({
    orderId,
    orderNumber,
    currentStatus,
    compact = false,
}: DownloadReceiptProps) {
    const [downloading, setDownloading] = useState(false)

    if (!RECEIPT_STATUSES.includes(currentStatus)) return null

    const handleDownload = async () => {
        setDownloading(true)
        try {
            await restaurantApi.downloadBill(orderId, orderNumber || orderId)
            toast.success('Receipt downloaded')
        } catch (err) {
            toast.error(errorMessage(err, 'Failed to download receipt'))
        } finally {
            setDownloading(false)
        }
    }

    return (
        <button
            onClick={handleDownload}
            disabled={downloading}
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: compact ? '5px 10px' : '8px 16px',
                borderRadius: '8px',
                fontSize: compact ? '12px' : '13px',
                fontWeight: 600,
                cursor: downloading ? 'wait' : 'pointer',
                background: '#EEF2FF',
                color: '#4338CA',
                border: '1px solid #C7D2FE',
                transition: 'all 0.15s ease',
                opacity: downloading ? 0.7 : 1,
                whiteSpace: 'nowrap' as const,
            }}
        >
            {downloading
                ? <Loader2 size={compact ? 12 : 14} style={{ animation: 'spin 1s linear infinite' }} />
                : <Download size={compact ? 12 : 14} />
            }
            {compact ? 'Receipt' : 'Download Receipt'}
        </button>
    )
}

/** Download a deliberate local printer job; do not equate byte generation with hardware delivery. */
export function ThermalJobButton({ orderId, kind }: { orderId: string; kind: 'receipt' | 'kot' }) {
    const [busy, setBusy] = useState(false)
    const download = async () => {
        setBusy(true)
        try { await downloadThermalJob(orderId, kind); toast.success('Printer job downloaded. Submit once to your configured printer; physical printing is unverified.') }
        catch (error) { toast.error(error instanceof Error ? error.message : 'Printer job unavailable') }
        finally { setBusy(false) }
    }
    return <button type="button" className="btn-secondary" disabled={busy} onClick={() => void download()}>{busy ? 'Preparing…' : kind === 'kot' ? 'Download thermal KOT' : 'Download thermal bill'}</button>
}
