/** Mocked onboarding and location authorization contracts. Codex, 2026-10-02. */
import { beforeEach, expect, it, vi } from 'vitest';
const { db, queries, fixtures } = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn(), auth: { getUser: vi.fn() } }, queries: [], fixtures: {} }));
vi.mock('../platform/data/supabase.js', () => ({ default: db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { warn: vi.fn() } }));
import locations from '../platform/locations/locations.routes.js';
import identity from '../platform/identity/auth.routes.js';
import { accessibleLocations } from '../platform/locations/locationAccess.js';
import { closureCountKeys } from '@hospitalityos/contracts/locations';
import { bootstrapFailure } from '../platform/identity/ownerBootstrap.js';
import { normalizeBusinessTag } from '../lib/businessTag.js';
import members from '../products/mess/members.routes.js';

const org = { id: 'business-a', owner_id: 'owner', approval_status: 'active', type: 'mess' };
const site = { id: '20000000-0000-4000-8000-000000000001', org_id: org.id, name: 'Real branch', is_active: true };
const profile = { id: 'owner', org_id: org.id, name: 'Test Owner', organizations: { approval_status: 'active' } };
const setupBody = { name:'Test Owner',businessName:'Test Business',businessTag:'test-business',product:'mess',phone:'',timezone:'Asia/Kolkata',billingEmail:'owner@example.invalid' };
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
async function invoke(router, method, path, extra = {}) {
  const req = { user: { id: 'owner', org_id: org.id, approval_status: 'active' }, params: { id: site.id }, body: {}, headers: { authorization: 'Bearer synthetic-test-token' }, ...extra };
  const res = response();
  const guards = router.stack.filter(layer => !layer.route).map(layer => layer.handle);
  const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
  for (const handler of [...guards, ...route.stack.map(layer => layer.handle)]) {
    let next = false; await handler(req, res, () => { next = true; }); if (!next) break;
  }
  return res;
}
function reply(entry) {
  if (fixtures.fail === entry.table) return { data: null, error: { code: 'offline' } };
  if (entry.table === 'saas_subscriptions' && fixtures.subscriptionSchema) {
    const selected = entry.ops.find(([method]) => method === 'select')?.[1];
    const fields = selected?.split(',').map(field => field.trim()) ?? [];
    if (fields.includes('notes') || fields.includes('*')) return { data: null, error: { code: '42703' } };
    return { data: fixtures.subscription ?? null, error: null };
  }
  const write = entry.ops.find(([method]) => ['insert', 'update', 'delete'].includes(method));
  if (entry.table === 'profiles') return { data: write ? profile : fixtures.newOwner ? null : profile };
  if (entry.table === 'organizations') return { data: entry.ops.some(([method]) => method === 'eq') && fixtures.newOwner && entry.ops.some(([, field]) => field === 'business_tag') ? null : org };
  if (entry.table === 'roles') return { data: [{ id: 'role-a', name: 'Owner' }] };
  if (entry.table === 'user_mess_roles') return { data: fixtures.grants ?? [] };
  if (entry.table === 'messes') return { data: write ? site : entry.ops.some(([, field]) => field === 'id') ? fixtures.site ?? site : fixtures.sites ?? [] };
  return { data: null, count: fixtures.counts?.[entry.table] ?? 0 };
}
beforeEach(() => {
  queries.length = 0; for (const key of Object.keys(fixtures)) delete fixtures[key];
  db.auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'owner@example.test', email_confirmed_at: '2026-10-02T00:00:00Z', user_metadata: { name: 'Test Owner', org_name: 'Test Business', business_tag: 'test-business' } } }, error: null });
  db.rpc.mockReset();
  db.rpc.mockImplementation(async name => {
    if (fixtures.rpcError) return { data: null, error: fixtures.rpcError };
    if (name === 'begin_location_closing') return { data: fixtures.closing ?? {
      locationId: site.id, state: 'closing', eventId: '30000000-0000-4000-8000-000000000001',
      closedAt: '2026-10-02T12:00:00Z', replayed: false, canArchive: false,
    } };
    if (name === 'bootstrap_owner_workspace') { fixtures.newOwner = false; return { data: { profile_id: profile.id, org_id: org.id, created: true } }; }
    return { data: fixtures.checklist ?? { locationId: site.id, generatedAt: '2026-10-02T12:00:00Z', canArchive: false, coverage: 'legacy_readiness_only', counts: Object.fromEntries(closureCountKeys.map(key => [key, 0])) } };
  });
  db.from.mockImplementation(table => {
    const entry = { table, ops: [] }; queries.push(entry); const builder = {};
    for (const method of ['select', 'eq', 'in', 'order', 'insert', 'update', 'delete']) builder[method] = (...args) => { entry.ops.push([method, ...args]); return builder; };
    builder.single = builder.maybeSingle = async () => reply(entry);
    builder.then = (resolve, reject) => Promise.resolve(reply(entry)).then(resolve, reject);
    return builder;
  });
});

it('clean location can be deleted by owner', async () => {
  const res = await invoke(locations, 'delete', '/:id');
  expect(res.statusCode).toBe(200);
  expect(res.body.deletedId).toBe(site.id);
  expect(queries.some(query => query.table === 'messes' && query.ops.some(([method]) => method === 'delete'))).toBe(true);
});

it('location with existing obligations returns conflict explaining remaining records', async () => {
  fixtures.counts = { subscribers: 2, invoices: 1 };
  const res = await invoke(locations, 'delete', '/:id');
  expect(res.statusCode).toBe(409);
  expect(res.body.code).toBe('LOCATION_HAS_OBLIGATIONS');
  expect(res.body.error).toContain('subscriber(s)');
  expect(res.body.error).toContain('invoice(s)');
  expect(queries.every(query => query.table !== 'messes' || query.ops.every(([method]) => method !== 'delete'))).toBe(true);
});

it('owner can pause and resume location with is_active', async () => {
  const pauseRes = await invoke(locations, 'put', '/:id', { body: { is_active: false } });
  expect(pauseRes.statusCode).toBe(200);
  const pauseWrite = queries.find(query => query.table === 'messes' && query.ops.some(([method]) => method === 'update'));
  expect(pauseWrite.ops).toContainEqual(['update', { is_active: false }]);

  queries.length = 0;
  const resumeRes = await invoke(locations, 'put', '/:id', { body: { is_active: true } });
  expect(resumeRes.statusCode).toBe(200);
  const resumeWrite = queries.find(query => query.table === 'messes' && query.ops.some(([method]) => method === 'update'));
  expect(resumeWrite.ops).toContainEqual(['update', { is_active: true }]);
});

it('archived location cannot be updated directly', async () => {
  fixtures.site = { ...site, lifecycle_state: 'archived' };
  const res = await invoke(locations, 'put', '/:id', { body: { is_active: true } });
  expect(res.statusCode).toBe(409);
  expect(res.body.code).toBe('LOCATION_ARCHIVED');
});
it('location updates retain tenant scope on the write itself', async () => {
  expect((await invoke(locations, 'put', '/:id', { body: { name: 'Renamed branch' } })).statusCode).toBe(200);
  const write = queries.find(query => query.ops.some(([method]) => method === 'update'));
  expect(write.ops).toContainEqual(['eq', 'org_id', org.id]);
});
it('selectors expose only explicit staff locations and never foreign tenant records', async () => {
  fixtures.sites = [site, { ...site, id: 'site-b' }, { ...site, id: 'foreign', org_id: 'business-b' }];
  fixtures.grants = [{ mess_id: site.id }, { mess_id: 'foreign' }];
  const res = await invoke(locations, 'get', '/', { user: { id: 'staff', org_id: org.id, approval_status: 'active' } });
  expect(res.statusCode).toBe(200); expect(res.body.map(item => item.id)).toEqual([site.id]);
  expect(queries.find(query => query.table === 'user_mess_roles').ops).toContainEqual(['eq', 'roles.org_id', org.id]);
});
it('an unassigned staff member cannot retrieve another location by ID', async () => {
  expect((await invoke(locations, 'get', '/:id', { user: { id: 'staff', org_id: org.id, approval_status: 'active' } })).statusCode).toBe(404);
});
it('authorization failures fail closed instead of granting owner or all-location access', async () => {
  fixtures.fail = 'organizations'; expect((await invoke(locations, 'post', '/')).statusCode).toBe(503);
  expect(queries.every(query => query.table !== 'messes')).toBe(true);
});
it('new-owner context reads require explicit setup and create no business or synthetic location', async () => {
  fixtures.newOwner = true;
  for (const org_type of ['mess', 'restaurant']) {
    fixtures.newOwner = true;
    db.auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'owner@example.test', email_confirmed_at: '2026-10-02T00:00:00Z', user_metadata: { org_type, org_name: 'Test Business', business_tag: 'test-business' } } } });
    const res = await invoke(identity, 'get', '/me');
    expect(res.statusCode).toBe(409); expect(res.body.code).toBe('BUSINESS_SETUP_REQUIRED');
  }
  expect(queries.filter(query => query.table === 'messes').every(query => query.ops.every(([method]) => method !== 'insert'))).toBe(true);
  expect(db.rpc).not.toHaveBeenCalled();
  expect(queries.every(query => query.ops.every(([method]) => !['insert', 'update'].includes(method)))).toBe(true);
});
it('staff signup cannot bootstrap an additional business', async () => {
  fixtures.newOwner = true;
  db.auth.getUser.mockResolvedValue({ data: { user: { id: 'staff', email: 'staff@example.invalid', email_confirmed_at: '2026-10-02T00:00:00Z', user_metadata: { staff_signup: true } } } });
  expect((await invoke(identity, 'get', '/me')).body.code).toBe('INVITATION_REQUIRED');
  expect(queries.every(query => query.ops.every(([method]) => method !== 'insert'))).toBe(true);
});
it('a failed profile read cannot be mistaken for a new owner needing provisioning', async () => {
  fixtures.fail = 'profiles'; expect((await invoke(identity, 'get', '/me')).statusCode).toBe(503);
  expect(queries).toHaveLength(1);
});
it('failed business reads return explicit unavailable errors, never fabricated empty contexts', async () => {
  for (const table of ['messes', 'organizations', 'user_mess_roles', 'saas_subscriptions']) {
    fixtures.fail = table; const res = await invoke(identity, 'get', '/me');
    expect(res.statusCode).toBe(503); expect(res.body.code).toBe('WORKSPACE_UNAVAILABLE'); expect(res.body.messes).toBeUndefined();
  }
});
it.each([
  { plan_name: 'starter', status: 'pending_approval', current_period_end: null },
  null,
])('login succeeds without a legacy notes column for subscription %j', async subscription => {
  fixtures.subscriptionSchema = true;
  fixtures.subscription = subscription;
  const res = await invoke(identity, 'get', '/me');
  expect(res.statusCode).toBe(200);
  expect(res.body.organization).toEqual(org);
  expect(res.body.subscription).toEqual(subscription);
  const query = queries.find(entry => entry.table === 'saas_subscriptions');
  expect(query.ops).toContainEqual(['select', 'plan_name, status, current_period_end']);
  expect(query.ops).toContainEqual(['eq', 'org_id', org.id]);
  expect(db.rpc).not.toHaveBeenCalled();
});
it('owner grants do not make foreign tenant locations visible', () => {
  expect(accessibleLocations([site, { ...site, org_id: 'business-b' }], org, 'owner', [])).toEqual([site]);
});

it('the account deletion path cannot bypass record-retention protection', async () => {
  const res = await invoke(identity, 'delete', '/account');
  expect(res.statusCode).toBe(409); expect(res.body.code).toBe('ACCOUNT_DELETION_DISABLED');
  expect(queries.every(query => query.ops.every(([method]) => !['insert', 'update', 'delete'].includes(method)))).toBe(true);
});
it('explicit owner setup RPC failure does not fall back to sequential provisioning', async () => {
  fixtures.newOwner = true; fixtures.rpcError = { code: 'PGRST202', message: 'private database details' };
  const res = await invoke(identity, 'post', '/business-setup', { body:setupBody });
  expect(res.statusCode).toBe(503); expect(res.body.code).toBe('BOOTSTRAP_UNAVAILABLE');
  expect(JSON.stringify(res.body)).not.toContain('private database details');
  expect(queries.every(query => query.ops.every(([method]) => method !== 'insert'))).toBe(true);
});
it('known bootstrap failures preserve safe status codes without exposing unknown SQL diagnostics', () => {
  for (const [code, status] of [['VERIFIED_IDENTITY_REQUIRED', 403], ['INVITATION_REQUIRED', 403], ['BUSINESS_SETUP_REQUIRED', 409], ['BUSINESS_TAG_TAKEN', 409], ['WORKSPACE_REPAIR_REQUIRED', 409]]) expect(bootstrapFailure({ message: code })).toMatchObject({ status, body: { code } });
  expect(bootstrapFailure({ message: 'unknown internal query', code: '23505' })).toMatchObject({ status: 503, body: { code: 'BOOTSTRAP_UNAVAILABLE' } });
});
it('thrown onboarding transport errors remain safely retryable without revealing diagnostics', async () => {
  fixtures.newOwner = true; db.rpc.mockRejectedValueOnce(new Error('private connection diagnostic'));
  const res = await invoke(identity, 'post', '/business-setup', { body:setupBody });
  expect(res.statusCode).toBe(503); expect(res.body.code).toBe('BOOTSTRAP_UNAVAILABLE');
  expect(JSON.stringify(res.body)).not.toContain('private connection diagnostic');
});
it('three-character business tags follow the same accepted bounds as the signup form', () => {
  expect(normalizeBusinessTag('abc')).toBe('abc'); expect(normalizeBusinessTag('ab')).toBeNull();
});
it('owner checklist routes bind RPC parameters to authenticated scope and never change status', async () => {
  const res = await invoke(locations, 'get', '/:id/closure-checklist');
  expect(res.statusCode).toBe(200); expect(res.body.canArchive).toBe(false);
  expect(db.rpc).toHaveBeenCalledWith('location_closure_checklist', { p_org: org.id, p_actor: 'owner', p_mess: site.id });
  expect(queries.every(query => query.ops.every(([method]) => !['delete', 'update', 'insert'].includes(method)))).toBe(true);
});
it('staff cannot request an owner-only obligation checklist', async () => {
  expect((await invoke(locations, 'get', '/:id/closure-checklist', { user: { id: 'staff', org_id: org.id, approval_status: 'active' } })).statusCode).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});
it('invalid checklist IDs are rejected before invoking the RPC', async () => {
  expect((await invoke(locations, 'get', '/:id/closure-checklist', { params: { id: 'invalid' } })).statusCode).toBe(400);
  expect(db.rpc).not.toHaveBeenCalled();
});
it('missing, partial or claimed archive permissions cannot produce a successful checklist', async () => {
  for (const data of [null, {}, { locationId: site.id, canArchive: true }, { locationId: site.id, generatedAt: '2026-10-02T12:00:00Z', canArchive: false, coverage: 'legacy_readiness_only', counts: {} }]) {
    db.rpc.mockResolvedValueOnce({ data });
    const res = await invoke(locations, 'get', '/:id/closure-checklist');
    expect(res.statusCode).toBe(503); expect(res.body.code).toBe('CHECKLIST_UNAVAILABLE');
  }
});
it('checklist database denial and unavailability return truthful errors', async () => {
  for (const [message, status] of [['OWNER_REQUIRED', 403], ['LOCATION_NOT_FOUND', 404], ['private SQL error', 503]]) {
    fixtures.rpcError = { message }; const res = await invoke(locations, 'get', '/:id/closure-checklist');
    expect(res.statusCode).toBe(status); expect(JSON.stringify(res.body)).not.toContain('private SQL error');
  }
});

const closeBody = { key: '40000000-0000-4000-8000-000000000001', reason: 'TEST ONLY end of operations' };
it('only persisted owners can close with server-owned tenant/actor and an explicit retry key', async () => {
  const res = await invoke(locations, 'post', '/:id/closing', { body: closeBody });
  expect(res.statusCode).toBe(200); expect(res.body).toMatchObject({ state: 'closing', canArchive: false });
  expect(db.rpc).toHaveBeenCalledWith('begin_location_closing', { p_org: org.id, p_actor: 'owner', p_mess: site.id, p_key: closeBody.key, p_reason: closeBody.reason });
  expect(queries.every(query => query.ops.every(([method]) => !['insert', 'update', 'delete'].includes(method)))).toBe(true);
});
it('staff cannot close a location', async () => {
  const res = await invoke(locations, 'post', '/:id/closing', { body: closeBody, user: { id: 'staff', org_id: org.id, approval_status: 'active' } });
  expect(res.statusCode).toBe(403); expect(db.rpc).not.toHaveBeenCalled();
});
it.each([{}, { ...closeBody, key: 'invalid' }, { ...closeBody, reason: 'no' }, { ...closeBody, actor: 'foreign' }])('invalid/forged closing requests never call the transaction: %j', async body => {
  expect((await invoke(locations, 'post', '/:id/closing', { body })).statusCode).toBe(400);
  expect(db.rpc).not.toHaveBeenCalled();
});
it.each(['LOCATION_INACTIVE', 'LOCATION_ALREADY_CLOSING', 'IDEMPOTENCY_CONFLICT', 'ORDER_SNAPSHOT_INCOMPLETE'])('known closing conflicts are recoverable: %s', async message => {
  fixtures.rpcError = { message };
  expect((await invoke(locations, 'post', '/:id/closing', { body: closeBody })).statusCode).toBe(409);
});
it('incomplete, archive-authorizing or missing migration responses cannot imply closure success', async () => {
  for (const data of [{}, { state: 'archived' }, { canArchive: true }, null]) {
    db.rpc.mockResolvedValueOnce({ data });
    expect((await invoke(locations, 'post', '/:id/closing', { body: closeBody })).body.code).toBe('CLOSURE_UNAVAILABLE');
  }
  db.rpc.mockResolvedValueOnce({ error: { code: 'PGRST202', message: 'private schema information' } });
  const res = await invoke(locations, 'post', '/:id/closing', { body: closeBody });
  expect(res.statusCode).toBe(503); expect(JSON.stringify(res.body)).not.toContain('private schema');
});
it('archival cannot be requested as a shortcut around contract/refund readiness', async () => {
  const res = await invoke(locations, 'post', '/:id/archive');
  expect(res.statusCode).toBe(401); expect(db.rpc).not.toHaveBeenCalledWith('archive_fixed_location', expect.anything()); expect(db.rpc).not.toHaveBeenCalled();
});
it('member deletion cannot erase attendance, credits, invoices, payments or profiles', async () => {
  const res = await invoke(members, 'delete', '/:id');
  expect(res.statusCode).toBe(409); expect(res.body.code).toBe('MEMBER_DELETION_DISABLED'); expect(queries).toHaveLength(0);
});
it('plan deletion cannot remove member contract definitions', async () => {
  const res = await invoke(members, 'delete', '/plans/:id');
  expect(res.statusCode).toBe(409); expect(res.body.code).toBe('PLAN_DELETION_DISABLED'); expect(queries).toHaveLength(0);
});

it.each(['subscribers', 'workers'])('does not present a failed %s count as zero people', async table => {
  fixtures.sites = [site]; fixtures.fail = table;
  const res = await invoke(locations, 'get', '/');
  expect(res.statusCode).toBe(500); expect(res.body).toEqual({ error: 'Failed to fetch messes' });
});
