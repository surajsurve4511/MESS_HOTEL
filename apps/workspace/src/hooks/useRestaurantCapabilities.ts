/** Verified location capability hints with current actor/credential binding. Codex, 2026-10-08. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { restaurantCapabilitiesSchema, type RestaurantCapabilities } from '@hospitalityos/contracts/restaurant-actions';
import { restaurantApi } from '../lib/api';
import { useAuthStore } from '../stores/authStore';
import { watchAuthorizedFeed } from './authorizedFeed';
import { restaurantContextKey, restaurantCredential, sameRestaurantAuthority } from './useRestaurantFeed';

interface CapabilityState { key: string; value: RestaurantCapabilities | null; unavailable: boolean }
/** Malformed/foreign capability responses never expose a create action. */
export function capabilitiesForLocation(input: unknown, locationId: string) {
    const value = restaurantCapabilitiesSchema.parse(input);
    if (value.locationId !== locationId) throw Error('Capability scope mismatch');
    return value;
}
/** Poll current server hints independently; submitting an action always rechecks permission. */
export function useRestaurantCapabilities(locationId: string | undefined) {
    useAuthStore();
    const context = restaurantContextKey(), token = restaurantCredential();
    const key = JSON.stringify([context, token, locationId]);
    const [state, setState] = useState<CapabilityState>({ key: '', value: null, unavailable: false });
    const watcher = useRef<ReturnType<typeof watchAuthorizedFeed<RestaurantCapabilities>> | null>(null);
    useEffect(() => {
        if (!locationId || !token) return;
        const created = watchAuthorizedFeed(async signal => capabilitiesForLocation(await restaurantApi.getCapabilities(locationId, signal), locationId), {
            current: () => sameRestaurantAuthority(context, token),
            pending: () => setState(previous => previous.key === key ? previous : { key, value: null, unavailable: false }),
            receive: value => setState({ key, value, unavailable: false }),
            failure: () => setState({ key, value: null, unavailable: true }),
        });
        watcher.current = created;
        return () => { created.dispose(); if (watcher.current === created) watcher.current = null; };
    }, [key, context, token, locationId]);
    const refresh = useCallback(() => watcher.current?.refresh(), []);
    if (state.key !== key || !locationId || !token) return { value: null, unavailable: !!locationId && !token, refresh };
    return { ...state, refresh };
}
