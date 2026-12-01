/** Actual context/credential binding used by staff feed adoption, no browser. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ current: { user: { id: 'actor-a' }, organization: { id: 'business-a' }, activeMess: { id: 'site-a' }, roles: [{ mess_id: 'site-a', role: 'chef' }] } }));
vi.mock('../stores/authStore', () => ({ useAuthStore: Object.assign(vi.fn(), { getState: () => state.current }) }));
import { restaurantContextKey, sameRestaurantAuthority } from './useRestaurantFeed';
let token: string | null;
beforeEach(() => {
    state.current = { user: { id: 'actor-a' }, organization: { id: 'business-a' }, activeMess: { id: 'site-a' }, roles: [{ mess_id: 'site-a', role: 'chef' }] };
    token = 'synthetic-token'; vi.stubGlobal('localStorage', { getItem: () => token });
});
it('a current context and credential match', () => { expect(sameRestaurantAuthority(restaurantContextKey(), 'synthetic-token')).toBe(true); });
it.each(['actor', 'business', 'location', 'grant', 'token'])('actual %s replacement invalidates adoption', change => {
    const context = restaurantContextKey();
    if (change === 'actor') state.current.user.id = 'actor-b';
    if (change === 'business') state.current.organization.id = 'business-b';
    if (change === 'location') state.current.activeMess.id = 'site-b';
    if (change === 'grant') state.current.roles = [];
    if (change === 'token') token = 'replacement-token';
    expect(sameRestaurantAuthority(context, 'synthetic-token')).toBe(false);
});
it('signout invalidates an issued context even if the old scope was retained in memory', () => {
    const context = restaurantContextKey(); token = null;
    expect(sameRestaurantAuthority(context, 'synthetic-token')).toBe(false);
});
it('storage failure cannot become authority', () => {
    const context = restaurantContextKey(); vi.stubGlobal('localStorage', { getItem: () => { throw Error('unavailable'); } });
    expect(sameRestaurantAuthority(context, 'synthetic-token')).toBe(false);
});
