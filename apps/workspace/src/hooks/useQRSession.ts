import { useState, useEffect, useCallback } from 'react'

// ================================================================
// QR Session Persistence — sessionStorage (tab-scoped)
// Persists session token, table ID, orders, and cart across
// page reloads within the same browser tab.
// ================================================================

// Storage key constants
const QR_KEYS = {
    SESSION_TOKEN: 'qr_session_token',
    TABLE_ID: 'qr_session_table_id',
    ORDERS: 'qr_orders',
    CART: 'qr_cart',
    CUSTOMER_NAME: 'qr_customer_name',
    // Legacy keys (for migration from single-order format)
    ACTIVE_ORDER_ID: 'qr_active_order_id',
    ACTIVE_ORDER_NUM: 'qr_active_order_num',
    ACTIVE_ORDER_TOTAL: 'qr_active_order_total',
    ACTIVE_ORDER_STATUS: 'qr_active_order_status',
} as const

// ── Cart item shape ──
export interface QRCartItem {
    dishId: string
    dishName: string
    unitPrice: number
    totalPrice: number
    quantity: number
    notes: string
    variantName?: string
    modifiers?: Array<{ name: string; price: number }>
}

// ── Persisted order shape ──
export interface QRPersistedOrder {
    orderId: string
    orderNumber: string
    total: number
    itemCount: number
    placedAt: string
    status: string
}

// Terminal statuses — no live tracking needed
const TERMINAL_STATUSES = new Set([
    'served', 'completed', 'cancelled', 'rejected', 'voided', 'paid', 'billed',
])

export function isTerminalStatus(status: string): boolean {
    return TERMINAL_STATUSES.has(status)
}

// ── Helpers ──
function ssGet(key: string): string | null {
    try { return sessionStorage.getItem(key) }
    catch { return null }
}

function ssSet(key: string, value: string): void {
    try { sessionStorage.setItem(key, value) }
    catch { /* storage full or blocked — silently ignore */ }
}

function ssRemove(key: string): void {
    try { sessionStorage.removeItem(key) }
    catch { /* ignore */ }
}

function clearAllQRKeys(): void {
    Object.values(QR_KEYS).forEach(k => ssRemove(k))
}

/**
 * Checks if a JWT is expired by decoding the payload.
 * Returns true if expired or unparseable.
 */
function isTokenExpired(token: string): boolean {
    try {
        const parts = token.split('.')
        if (parts.length !== 3) return true
        const payload = JSON.parse(atob(parts[1]))
        if (!payload.exp) return false
        return Date.now() >= payload.exp * 1000
    } catch {
        return true
    }
}

/**
 * Migrate legacy single-order keys to the new orders array format.
 * Called once on initialization — handles the old qr_active_order_id key.
 */
function migrateLegacyOrder(): QRPersistedOrder[] {
    const oid = ssGet(QR_KEYS.ACTIVE_ORDER_ID)
    const onum = ssGet(QR_KEYS.ACTIVE_ORDER_NUM)
    if (oid && onum) {
        const order: QRPersistedOrder = {
            orderId: oid,
            orderNumber: onum,
            total: parseFloat(ssGet(QR_KEYS.ACTIVE_ORDER_TOTAL) || '0'),
            itemCount: 0,
            placedAt: new Date().toISOString(),
            status: ssGet(QR_KEYS.ACTIVE_ORDER_STATUS) || 'pending',
        }
        // Persist as array and clean up legacy keys
        ssSet(QR_KEYS.ORDERS, JSON.stringify([order]))
        ssRemove(QR_KEYS.ACTIVE_ORDER_ID)
        ssRemove(QR_KEYS.ACTIVE_ORDER_NUM)
        ssRemove(QR_KEYS.ACTIVE_ORDER_TOTAL)
        ssRemove(QR_KEYS.ACTIVE_ORDER_STATUS)
        return [order]
    }
    return []
}

function loadOrders(): QRPersistedOrder[] {
    try {
        const stored = ssGet(QR_KEYS.ORDERS)
        if (stored) {
            const parsed = JSON.parse(stored)
            if (Array.isArray(parsed)) return parsed
        }
    } catch { /* corrupt JSON */ }
    // Try migrating from legacy single-order format
    return migrateLegacyOrder()
}


export function useQRSession(tableId: string | undefined) {
    // ── Session token ──
    const [sessionToken, setSessionTokenState] = useState<string | null>(() => {
        if (!tableId) return null
        const stored = ssGet(QR_KEYS.SESSION_TOKEN)
        const storedTable = ssGet(QR_KEYS.TABLE_ID)
        if (stored && storedTable === tableId && !isTokenExpired(stored)) {
            return stored
        }
        if (storedTable && storedTable !== tableId) {
            clearAllQRKeys()
        }
        return null
    })

    // ── Cart ──
    const [cart, setCartState] = useState<QRCartItem[]>(() => {
        try {
            const stored = ssGet(QR_KEYS.CART)
            if (stored) return JSON.parse(stored)
        } catch { /* corrupt JSON */ }
        return []
    })

    // ── Orders array (newest first) ──
    const [orders, setOrdersState] = useState<QRPersistedOrder[]>(loadOrders)

    // ── Customer name ──
    const [customerName, setCustomerNameState] = useState<string>(() => {
        return ssGet(QR_KEYS.CUSTOMER_NAME) || ''
    })

    // ── Setters that sync to sessionStorage ──

    const setSessionToken = useCallback((token: string | null) => {
        setSessionTokenState(token)
        if (token) {
            ssSet(QR_KEYS.SESSION_TOKEN, token)
            if (tableId) ssSet(QR_KEYS.TABLE_ID, tableId)
        } else {
            clearAllQRKeys()
        }
    }, [tableId])

    const setCart = useCallback((updater: QRCartItem[] | ((prev: QRCartItem[]) => QRCartItem[])) => {
        setCartState(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater
            ssSet(QR_KEYS.CART, JSON.stringify(next))
            return next
        })
    }, [])

    /** Add a new order to the front of the array */
    const addOrder = useCallback((order: QRPersistedOrder) => {
        setOrdersState(prev => {
            // Prevent duplicates by orderId
            const filtered = prev.filter(o => o.orderId !== order.orderId)
            const next = [order, ...filtered]
            ssSet(QR_KEYS.ORDERS, JSON.stringify(next))
            return next
        })
    }, [])

    /** Update status of a specific order in the array */
    const updateOrderStatus = useCallback((orderId: string, status: string) => {
        setOrdersState(prev => {
            const next = prev.map(o =>
                o.orderId === orderId ? { ...o, status } : o
            )
            ssSet(QR_KEYS.ORDERS, JSON.stringify(next))
            return next
        })
    }, [])

    const setCustomerName = useCallback((name: string) => {
        setCustomerNameState(name)
        ssSet(QR_KEYS.CUSTOMER_NAME, name)
    }, [])

    // ── Check token expiry periodically ──
    useEffect(() => {
        if (!sessionToken) return
        const interval = setInterval(() => {
            if (isTokenExpired(sessionToken)) {
                clearAllQRKeys()
                setSessionTokenState(null)
                setOrdersState([])
                setCartState([])
            }
        }, 60_000)
        return () => clearInterval(interval)
    }, [sessionToken])

    // ── Derived state ──
    const hasRestoredSession = sessionToken !== null
    const latestOrder = orders.length > 0 ? orders[0] : null

    // Backward compatibility: placedOrder maps to latest order
    const placedOrder = latestOrder

    return {
        sessionToken,
        setSessionToken,
        cart,
        setCart,
        orders,
        addOrder,
        updateOrderStatus,
        // Backward compat — single-order accessor
        placedOrder,
        latestOrder,
        customerName,
        setCustomerName,
        hasRestoredSession,
        clearSession: clearAllQRKeys,
    }
}
