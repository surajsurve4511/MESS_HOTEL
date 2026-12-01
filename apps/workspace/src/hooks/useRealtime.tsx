/** Session-bound guest status; staff feeds live in useRestaurantFeed. Codex, 2026-10-08. */
import { useEffect, useState } from 'react'
import { fetchGuestStatus, watchGuestStatus } from './guestOrderClient'

/**
 * Customer status uses a current session capability and serial API polling.
 * Changing order/token hides stale results immediately and cancels the old watcher.
 */
export function useOrderTracking(orderId: string | undefined, sessionToken: string | null) {
    const key = `${orderId || ''}:${sessionToken || ''}`
    const [state, setState] = useState<{ key: string; orderStatus: string | null; etaMins: number | null; unavailable: boolean }>({ key: '', orderStatus: null, etaMins: null, unavailable: false })
    useEffect(() => {
        if (!orderId || !sessionToken) return
        return watchGuestStatus(
            signal => fetchGuestStatus(orderId, sessionToken, signal),
            value => setState({ key, orderStatus: value.status, etaMins: value.etaMins, unavailable: false }),
            () => setState({ key, orderStatus: null, etaMins: null, unavailable: true }),
        )
    }, [orderId, sessionToken, key])
    if (state.key !== key || !orderId || !sessionToken) return { orderStatus: null, etaMins: null, unavailable: !sessionToken }
    return state
}
