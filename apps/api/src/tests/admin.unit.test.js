/** Admin approval/auth contracts with isolated Supabase mocks. Codex, 2026-10-02. */
import { beforeEach, expect, it, vi } from 'vitest';
const { db, replies, queries } = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: db }));
vi.mock('../platform/observability/logger.js', () => ({
  logger: { warn: vi.fn() },
  getMetrics: vi.fn(() => ({ uptime: { ms: 1000, human: '1s' }, memory: { rss: '50MB', heapUsed: '20MB' }, requests: { total: 100 } })),
}));
import router from '../platform/admin/admin.routes.js';
import { requireSuperAdmin } from '../platform/security/security.js';
import { businessAccessActions, businessAccessTarget } from '@hospitalityos/contracts/admin-transitions';
const id = '10000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000002', key = '10000000-0000-4000-8000-000000000003';
const details = { key, expectedStatus: 'pending', reason: 'TEST ONLY reviewed application' };
const result = { organizationId: id, actorId: actor, key, action: 'approve', previousStatus: 'pending', status: 'active', occurredAt: '2026-10-08T00:00:00Z', replayed: false };
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
async function invoke(path, params = { id }, body = details, query = {}) {
  const route = router.stack.find(layer => layer.route?.path === path).route;
  const res = response();
  const req = { params, body, query, user: { id: actor } };
  for (const layer of route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
  return res;
}
beforeEach(() => {
  replies.length = 0; queries.length = 0;
  vi.clearAllMocks(); db.rpc.mockResolvedValue({ data: result });
  db.from.mockImplementation(table => {
    const entry = { table }; queries.push(entry); const builder = {};
    for (const method of ['update', 'eq', 'select']) builder[method] = (...args) => { entry[method] = args; return builder; };
    builder.maybeSingle = async () => replies.shift(); return builder;
  });
});
it('only persisted platform administrators pass the admin guard', () => {
  for (const flag of [false, undefined, 'true', 'false', 1]) { const res = response(); const next = vi.fn(); requireSuperAdmin({ user: { is_super_admin: flag } }, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled(); }
  const next = vi.fn(); requireSuperAdmin({ user: { is_super_admin: true } }, response(), next); expect(next).toHaveBeenCalledOnce();
});
it('approval uses the audited actor-bound RPC without independent payment/subscription writes', async () => {
  const res = await invoke('/organizations/:id/approve');
  expect(res.statusCode).toBe(200); expect(res.body).toEqual(result); expect(queries).toEqual([]);
  expect(db.rpc).toHaveBeenCalledWith('transition_business_access', { p_actor: actor, p_organization: id, p_action: 'approve', p_details: details });
});
it('legacy manual paid activation cannot approve a business or fabricate a paid period',async()=>{
  const res=await invoke('/organizations/:id/activate-plan',{id},{plan:'pro',months:12,notes:'TEST ONLY'});
  expect(res.statusCode).toBe(409);expect(res.body.code).toBe('MANUAL_PAID_ACTIVATION_DISABLED');
  expect(queries).toHaveLength(0);
});
it('malformed organisation IDs never reach the database', async () => {
  expect((await invoke('/organizations/:id/approve', { id: 'invalid' })).statusCode).toBe(400); expect(db.rpc).not.toHaveBeenCalled();
});
it.each([{}, { ...details, plan: 'pro' }, { ...details, actorId: actor }, { ...details, reason: 'short' }, { ...details, expectedStatus: 'paid' }])('invalid or authority-bearing transition is rejected: %j', async body => {
  expect((await invoke('/organizations/:id/approve', { id }, body)).statusCode).toBe(400); expect(db.rpc).not.toHaveBeenCalled();
});
it.each([['ORGANIZATION_NOT_FOUND', 404], ['ACCESS_STATE_CHANGED', 409], ['IDEMPOTENCY_CONFLICT', 409], ['PLATFORM_ADMIN_REQUIRED', 403]])('safe transaction error %s is mapped to %i', async (message, status) => {
  db.rpc.mockResolvedValue({ error: { message } }); expect((await invoke('/organizations/:id/approve')).statusCode).toBe(status);
});
it.each(['suspend', 'restore', 'reject'])('server supplies the %s action; no legacy paid update occurs', async action => {
  const expectedStatus = action === 'restore' ? 'suspended' : action === 'reject' ? 'pending' : 'active';
  db.rpc.mockResolvedValue({ data: { ...result, action, previousStatus: expectedStatus, status: businessAccessTarget(action) } });
  expect((await invoke(`/organizations/:id/${action}`, { id }, { ...details, expectedStatus })).statusCode).toBe(200);
  expect(db.rpc.mock.calls[0][1].p_action).toBe(action); expect(queries).toEqual([]);
});
it.each([null, {}, { ...result, actorId: id }, { ...result, organizationId: actor }, { ...result, key: actor }, { ...result, action: 'restore' },
  { ...result, previousStatus: 'suspended' }, { ...result, status: 'suspended' }])('missing/misbound result is an uncertain outcome: %j', async data => {
  db.rpc.mockResolvedValue({ data }); const res = await invoke('/organizations/:id/approve'); expect(res.statusCode).toBe(503); expect(res.body.code).toBe('ACCESS_OUTCOME_UNVERIFIED');
});
it('business ID changes cannot bypass the new audited workflow', async () => {
  const res = await invoke('/organizations/:id/business-tag', { id }, { business_tag: 'replacement' });
  expect(res.statusCode).toBe(409); expect(db.rpc).not.toHaveBeenCalled(); expect(queries).toEqual([]);
});
it('every admin route is behind the recent-MFA router guard', () => {
  expect(router.stack[0].handle.name).toBe('requireRecentMfa');
});
it('directory query is validated and bound to the administrator, with whole-dataset totals', async () => {
  const page = { page: 2, limit: 25, total: 251, counts: { all: 251, pending: 210, pending_approval: 0, active: 41, suspended: 0, rejected: 0 }, clients: [] };
  db.rpc.mockResolvedValue({ data: page });
  const res = await invoke('/organizations', {}, {}, { search: ' TEST ONLY ', page: '2' });
  expect(res.statusCode).toBe(200); expect(res.body.total).toBe(251);
  expect(db.rpc).toHaveBeenCalledWith('admin_business_directory', { p_actor: actor, p_search: 'TEST ONLY', p_status: 'all', p_page: 2, p_limit: 25 });
});
it.each([{ limit: 101 }, { page: 0 }, { search: 'x'.repeat(101) }, { status: 'paid' }, { actorId: actor }])('invalid directory query %j never reaches SQL', async query => {
  expect((await invoke('/organizations', {}, {}, query)).statusCode).toBe(400); expect(db.rpc).not.toHaveBeenCalled();
});
it('unknown directory results or inconsistent totals never become a successful empty list', async () => {
  for (const data of [null, {}, { page: 1, limit: 25, total: 0, counts: { all: 251, pending: 210, pending_approval: 0, active: 41, suspended: 0, rejected: 0 }, clients: [] }]) {
    db.rpc.mockResolvedValue({ data }); expect((await invoke('/organizations', {}, {})).statusCode).toBe(503);
  }
});
it('revoked platform access is denied again at the directory transaction', async () => {
  db.rpc.mockResolvedValue({ error: { message: 'PLATFORM_ADMIN_REQUIRED' } }); expect((await invoke('/organizations', {}, {})).statusCode).toBe(403);
});
it.each(['pending','pending_approval','active','suspended','rejected','unknown','__proto__'])('UI and API share the explicit allowed-action matrix for %s', async status => {
  for (const action of ['approve','restore','suspend','reject']) {
    if (!businessAccessActions(status).includes(action)) {
      db.rpc.mockClear();
      const res = await invoke(`/organizations/:id/${action}`, {id}, {...details,expectedStatus:status});
      expect([400,409]).toContain(res.statusCode); expect(db.rpc).not.toHaveBeenCalled();
    }
  }
});
it.each([['pending_approval','approve'],['pending_approval','reject'],['rejected','restore']])('reviewed %s → %s returns a bound receipt', async (expectedStatus,action) => {
  db.rpc.mockResolvedValue({data:{...result,action,previousStatus:expectedStatus,status:businessAccessTarget(action)}});
  expect((await invoke(`/organizations/:id/${action}`,{id},{...details,expectedStatus})).statusCode).toBe(200);
});
it.each(['pending_approval','rejected'])('directory accepts and checks full-dataset %s counts', async status => {
  const counts={all:1,pending:0,pending_approval:0,active:0,suspended:0,rejected:0,[status]:1};
  db.rpc.mockResolvedValue({data:{page:1,limit:25,total:1,counts,clients:[]}});
  expect((await invoke('/organizations',{},{},{status})).statusCode).toBe(200);
  db.rpc.mockResolvedValue({data:{page:1,limit:25,total:0,counts,clients:[]}});
  expect((await invoke('/organizations',{},{},{status})).statusCode).toBe(503);
});
it('telemetry reports system metrics, billing health and webhook backlog without secrets', async () => {
  db.from.mockImplementation(table => {
    const builder = {
      select: () => builder,
      limit: () => Promise.resolve({ data: [{ id: 'org-1' }], error: null }),
      then: resolve => Promise.resolve(table === 'payment_events_inbox' ? { data: [{ status: 'received' }], error: null } : { data: [], error: null }).then(resolve),
    };
    return builder;
  });
  const res = await invoke('/telemetry');
  expect(res.statusCode).toBe(200);
  expect(res.body.database.status).toBe('connected');
  expect(res.body.metrics).toBeDefined();
  expect(res.body.billing).toBeDefined();
  expect(res.body.billing.mode).toBeDefined();
  expect(res.body.billing.providerHealth).toBeDefined();
  expect(res.body.billing.providerHealth.verifiedWorking).toBe(false);
  expect(res.body.backlog).toBeDefined();
  expect(res.body.backupEvidence).toBeDefined();
  expect(res.body.incidentStatus).toBeDefined();
  expect(JSON.stringify(res.body)).not.toMatch(/secret|key|token|password/i);
});
it('telemetry handles database outage honestly without reporting false healthy', async () => {
  db.from.mockImplementation(() => {
    const builder = {
      select: () => builder,
      limit: () => Promise.resolve({ data: null, error: { message: 'Connection refused' } }),
      then: resolve => Promise.resolve({ data: null, error: { message: 'Connection refused' } }).then(resolve),
    };
    return builder;
  });
  const res = await invoke('/telemetry');
  expect(res.statusCode).toBe(200);
  expect(res.body.database.status).toBe('unhealthy');
  expect(res.body.incidentStatus.status).toBe('outage');
});
it('platform reporting aggregates metrics with explicit denominators and excludes test orgs', async () => {
  const reportingData = {
    time: new Date().toISOString(),
    tenants: { total: 210, approvedActive: 180, pendingReview: 20, suspended: 5, rejected: 5, testOrDemo: 10 },
    activation: { numerator: 150, denominator: 170, ratePercentage: 88.24, description: 'Approved non-test merchants with at least one active location' },
    paidConversion: { numerator: 120, denominator: 170, ratePercentage: 70.59, description: 'Approved non-test merchants with at least one paid active subscription' },
    mrr: { paidMrrPaise: 29990000, paidMrrRupees: 299900, activePaidSubscriptionsCount: 120, courtesyGrantsCount: 3, excludedTestOrDemoCount: 10, description: 'Monthly recurring revenue strictly excluding test/demo organizations and courtesy grants' },
    overdueCollections: { count: 4, overduePaise: 400000, description: 'Past-due uncollected customer invoices' },
    cancellations: { activeCancellationsCount: 2, description: 'Subscriptions set to cancel at end of period' },
    supportEffort: { activeGrantsCount: 1, totalDurationHours: 1.5, description: 'Active time-bounded support grants currently open' },
  };
  db.rpc.mockResolvedValueOnce({ data: reportingData });
  const res = await invoke('/reporting');
  expect(res.statusCode).toBe(200);
  expect(res.body.tenants.total).toBe(210);
  expect(res.body.activation.denominator).toBe(170);
  expect(res.body.mrr.excludedTestOrDemoCount).toBe(10);
  expect(res.body.mrr.courtesyGrantsCount).toBe(3);
  expect(db.rpc).toHaveBeenCalledWith('admin_platform_reporting', { p_actor: actor });
});
it('platform reporting rejects unverified or unauthorized actors', async () => {
  db.rpc.mockResolvedValueOnce({ error: { message: 'PLATFORM_ADMIN_REQUIRED' } });
  const res = await invoke('/reporting');
  expect(res.statusCode).toBe(403);
  expect(res.body.code).toBe('PLATFORM_ADMIN_REQUIRED');
});
it('courtesy access grant is time-bounded, reasoned, and returns a valid receipt', async () => {
  const grantReceipt = {
    grantId: '20000000-0000-4000-8000-000000000001',
    organizationId: id,
    productId: 'mess',
    planId: 'starter',
    purpose: 'Assisted troubleshooting for location migration',
    durationDays: 14,
    startsAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
    isCourtesy: true,
  };
  db.rpc.mockResolvedValueOnce({ data: grantReceipt });
  const res = await invoke(`/organizations/:id/courtesy-grant`, { id }, {
    key: '30000000-0000-4000-8000-000000000001',
    productId: 'mess',
    planId: 'starter',
    purpose: 'Assisted troubleshooting for location migration',
    durationDays: 14,
  });
  expect(res.statusCode).toBe(201);
  expect(res.body.isCourtesy).toBe(true);
  expect(res.body.durationDays).toBe(14);
  expect(db.rpc).toHaveBeenCalledWith('grant_courtesy_access', {
    p_actor: actor,
    p_org_id: id,
    p_product_id: 'mess',
    p_plan_id: 'starter',
    p_purpose: 'Assisted troubleshooting for location migration',
    p_duration_days: 14,
  });
});
it('revoking courtesy grant sets terminal status and records reason', async () => {
  const revokeReceipt = {
    grantId: '20000000-0000-4000-8000-000000000001',
    revokedAt: new Date().toISOString(),
    reason: 'Troubleshooting completed successfully',
  };
  db.rpc.mockResolvedValueOnce({ data: revokeReceipt });
  const res = await invoke('/courtesy-grants/:id/revoke', { id: '20000000-0000-4000-8000-000000000001' }, {
    reason: 'Troubleshooting completed successfully',
  });
  expect(res.statusCode).toBe(200);
  expect(res.body.reason).toBe('Troubleshooting completed successfully');
  expect(db.rpc).toHaveBeenCalledWith('revoke_courtesy_access', {
    p_actor: actor,
    p_grant_id: '20000000-0000-4000-8000-000000000001',
    p_reason: 'Troubleshooting completed successfully',
  });
});
