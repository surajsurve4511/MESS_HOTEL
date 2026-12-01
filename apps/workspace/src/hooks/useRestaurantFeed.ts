/** Authenticated restaurant API feeds; browser database subscriptions are disabled. Codex, 2026-10-08. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { locationFeedRows, pendingFeedState, watchAuthorizedFeed, type FeedState, type ScopedFeedRow } from './authorizedFeed';

/** React keys clear legacy local forms/catalogs when the actor/business/location/grants change. */
export function restaurantContextKey() {
    const state = useAuthStore.getState();
    return JSON.stringify([state.user?.id, state.organization?.id, state.activeMess?.id, state.roles]);
}
/** A captured credential may authorize only this context; it is never logged or put in a URL. */
export function restaurantCredential() { try { return localStorage.getItem('messmaster-token'); } catch { return null; } }
/** Pending reads must still match both the retained actor context and the actual API credential. */
export function sameRestaurantAuthority(context: string, token: string) {
    return restaurantContextKey() === context && restaurantCredential() === token;
}

/** Consume only successful responses belonging to the current context, filter and credential. */
export function useRestaurantFeed<T extends ScopedFeedRow>(locationId: string | undefined, filter: string, load: (signal: AbortSignal) => Promise<unknown>) {
    useAuthStore();
    const context = restaurantContextKey(), token = restaurantCredential();
    const key = JSON.stringify([context, filter, token]);
    const [state, setState] = useState<FeedState<T>>({ key: '', data: [], loading: false, unavailable: false, lastRefresh: null });
    const watcher = useRef<ReturnType<typeof watchAuthorizedFeed<T[]>> | null>(null);
    useEffect(() => {
        if (!locationId || !token) return;
        const current = () => sameRestaurantAuthority(context, token);
        const created = watchAuthorizedFeed(async signal => locationFeedRows<T>(await load(signal), locationId), {
            current,
            pending: () => setState(prev => pendingFeedState(prev, key)),
            receive: data => setState({ key, data, loading: false, unavailable: false, lastRefresh: new Date() }),
            failure: () => setState({ key, data: [], loading: false, unavailable: true, lastRefresh: null }),
        });
        watcher.current = created;
        return () => { created.dispose(); if (watcher.current === created) watcher.current = null; };
    }, [locationId, key, context, token, load]);
    const refresh = useCallback(() => watcher.current?.refresh(), []);
    if (state.key !== key || !locationId || !token) return { data: [] as T[], loading: !!locationId && !!token, unavailable: !!locationId && !token, lastRefresh: null, refresh };
    return { ...state, refresh };
}
