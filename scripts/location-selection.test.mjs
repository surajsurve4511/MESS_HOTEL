/** Location preference/store regressions; no browser or network. Codex, 2026-10-02. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileLocation, readLocationPreference } from '../apps/workspace/src/platform/locations/locationSelection.ts';

const values = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
} });
globalThis.window = { localStorage: globalThis.localStorage };
const { useAuthStore } = await import('../apps/workspace/src/stores/authStore.ts');
const location = (id, extra = {}) => ({ id, org_id: 'business-a', name: id, address: '', coords: null, capacity: 10, timezone: 'Asia/Kolkata', is_active: true, created_at: '2026-10-02', ...extra });
const preference = id => ({ organizationId: 'business-a', locationId: id });
function login(messes, business = 'business-a') {
  useAuthStore.getState().setAuth({ user: { id: 'owner' }, profile: { id: 'owner', org_id: business }, organization: { id: business, owner_id: 'owner', type: 'mess' }, roles: [], messes });
}

test('empty, removed and inactive locations never remain selected', () => {
  assert.equal(reconcileLocation([], 'business-a', preference('deleted')), null);
  assert.equal(reconcileLocation([location('inactive', { is_active: false })], 'business-a', preference('inactive')), null);
  assert.equal(reconcileLocation([location('live')], 'business-a', preference('deleted')).id, 'live');
});
test('a valid preference resolves to the fresh server object, including a renamed location', () => {
  const fresh = location('b', { name: 'Renamed branch' });
  assert.equal(reconcileLocation([location('a'), fresh], 'business-a', preference('b')), fresh);
});
test('cross-business records and preferences cannot grant a selection', () => {
  assert.equal(reconcileLocation([location('foreign', { org_id: 'business-b' })], 'business-a', preference('foreign')), null);
  assert.equal(reconcileLocation([location('a'), location('b')], 'business-a', { organizationId: 'business-b', locationId: 'b' }).id, 'a');
});
test('malformed preferences and legacy persisted location objects are discarded', () => {
  for (const value of [null, {}, { activeMess: location('deleted') }, { locationPreference: 'bad' }, { locationPreference: { organizationId: 5, locationId: 'a' } }]) assert.equal(readLocationPreference(value), null);
  assert.deepEqual(readLocationPreference({ locationPreference: preference('a'), activeMess: location('old') }), preference('a'));
});
test('refreshing the store clears a removed last location and its persisted preference', () => {
  login([location('a')]); useAuthStore.getState().setActiveMess(location('a'));
  useAuthStore.getState().setMesses([]);
  assert.equal(useAuthStore.getState().activeMess, null);
  assert.equal(useAuthStore.getState().locationPreference, null);
});
test('refresh keeps a valid selection but updates its server fields', () => {
  login([location('a'), location('b')]); useAuthStore.getState().setActiveMess(location('b'));
  useAuthStore.getState().setMesses([location('a'), location('b', { name: 'Updated' })]);
  assert.equal(useAuthStore.getState().activeMess.name, 'Updated');
});
test('callers cannot select unknown, inactive or foreign locations', () => {
  for (const candidate of [location('unknown'), location('off', { is_active: false }), location('foreign', { org_id: 'business-b' })]) {
    login([location('a'), location('off', { is_active: false }), location('foreign', { org_id: 'business-b' })]);
    useAuthStore.getState().setActiveMess(candidate);
    assert.equal(useAuthStore.getState().activeMess, null);
  }
});
test('only identifier preferences are persisted and rehydration never restores a usable object', async () => {
  login([location('a')]); useAuthStore.getState().setActiveMess(location('a'));
  const saved = JSON.parse(values.get('messmaster-auth'));
  assert.deepEqual(saved.state, { locationPreference: preference('a') });
  assert.equal(saved.version, 1);
  useAuthStore.setState({ activeMess: null, messes: [] });
  values.set('messmaster-auth', JSON.stringify(saved));
  await useAuthStore.persist.rehydrate();
  assert.equal(useAuthStore.getState().activeMess, null);
});
test('legacy storage is migrated without resurrecting the deleted location', async () => {
  useAuthStore.setState({ activeMess: null, messes: [] });
  values.set('messmaster-auth', JSON.stringify({ state: { activeMess: location('deleted') }, version: 0 }));
  await useAuthStore.persist.rehydrate();
  assert.equal(useAuthStore.getState().activeMess, null);
  assert.equal(useAuthStore.getState().locationPreference, null);
});
test('login revalidates preferences and logout clears every location context', () => {
  login([location('a')]); useAuthStore.getState().setActiveMess(location('a'));
  login([]);
  assert.equal(useAuthStore.getState().activeMess, null);
  useAuthStore.getState().logout();
  assert.equal(useAuthStore.getState().locationPreference, null);
  assert.deepEqual(useAuthStore.getState().messes, []);
});
test('changing the organization clears incompatible location records immediately', () => {
  login([location('a')]); useAuthStore.getState().setActiveMess(location('a'));
  useAuthStore.getState().setOrganization({ id: 'business-b', type: 'restaurant' });
  assert.equal(useAuthStore.getState().activeMess, null);
  assert.equal(useAuthStore.getState().locationPreference, null);
  assert.deepEqual(useAuthStore.getState().messes, []);
  assert.equal(useAuthStore.getState().orgType, 'restaurant');
});
