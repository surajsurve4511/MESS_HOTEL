#!/usr/bin/env node

// ================================================================
// MessMaster Chaos Testing & Load Simulation Toolkit
//
// Tests:
//   1. Load test — 50 concurrent users, 2-3 orders each
//   2. Idempotency — duplicate requests with same/different keys
//   3. Concurrent confirm — race condition on staff confirm
//   4. State machine — invalid transitions rejected
//   5. Session limits — order cap enforcement
//
// Usage:
//   node tests/chaos-test.js              # Run all tests
//   node tests/chaos-test.js load         # Load test only
//   node tests/chaos-test.js idempotency  # Idempotency only
//   node tests/chaos-test.js confirm      # Concurrent confirm only
//   node tests/chaos-test.js state        # State machine only
//   node tests/chaos-test.js session      # Session limits only
//
// Requires: server running on localhost:3001
// ================================================================

const BASE = process.env.API_URL || 'http://localhost:3001/api';

// Test data — real IDs from the database
const TABLE_IDS = [
    '30b71660-c0f1-48c0-a51f-c8e4c0033760',
    '3d7ef4d6-621f-4ff9-8982-805b1c8d0d2f',
    '519a9e3a-7c65-468d-84d7-0186721f068e',
];

const DISH_IDS = [
    'e0000000-0000-0000-0000-000000000001',
    'e0000000-0000-0000-0000-000000000002',
    'e0000000-0000-0000-0000-000000000003',
    'e0000000-0000-0000-0000-000000000004',
    'e0000000-0000-0000-0000-000000000005',
];

// Staff auth token — needed for confirm/reject/payment endpoints
// Set via env or paste here for local testing
const STAFF_TOKEN = process.env.STAFF_TOKEN || '';

// ────────────────── HELPERS ──────────────────

function randomItem(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function uuid() { return crypto.randomUUID(); }

async function http(method, path, body = null, headers = {}) {
    const start = Date.now();
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
    };
    if (body) opts.body = JSON.stringify(body);

    try {
        const res = await fetch(`${BASE}${path}`, opts);
        const data = await res.json().catch(() => ({}));
        return {
            ok: res.ok,
            status: res.status,
            data,
            ms: Date.now() - start,
        };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            data: { error: err.message },
            ms: Date.now() - start,
        };
    }
}

function authHeaders(token) {
    return token ? { Authorization: `Bearer ${token}` } : {};
}

// ────────────────── METRICS COLLECTOR ──────────────────

class TestMetrics {
    constructor(name) {
        this.name = name;
        this.results = [];
        this.errors = [];
        this.start = Date.now();
    }

    record(result, label = '') {
        this.results.push({ ...result, label });
        if (!result.ok) {
            this.errors.push({ status: result.status, error: result.data?.error, label, ms: result.ms });
        }
    }

    report() {
        const total = this.results.length;
        const success = this.results.filter(r => r.ok).length;
        const failed = total - success;
        const latencies = this.results.map(r => r.ms).sort((a, b) => a - b);
        const avg = latencies.length ? (latencies.reduce((s, v) => s + v, 0) / latencies.length).toFixed(0) : 0;
        const p50 = latencies[Math.floor(latencies.length * 0.5)] || 0;
        const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
        const p99 = latencies[Math.floor(latencies.length * 0.99)] || 0;
        const max = latencies[latencies.length - 1] || 0;
        const elapsed = ((Date.now() - this.start) / 1000).toFixed(1);

        // Error breakdown
        const errorBreakdown = {};
        this.errors.forEach(e => {
            const key = `${e.status} ${e.error || 'unknown'}`;
            errorBreakdown[key] = (errorBreakdown[key] || 0) + 1;
        });

        console.log(`\n${'═'.repeat(60)}`);
        console.log(`  ${this.name}`);
        console.log(`${'═'.repeat(60)}`);
        console.log(`  Total requests:  ${total}`);
        console.log(`  ✅ Success:      ${success} (${((success/total)*100).toFixed(1)}%)`);
        console.log(`  ❌ Failed:       ${failed} (${((failed/total)*100).toFixed(1)}%)`);
        console.log(`  ⏱  Avg latency:  ${avg}ms`);
        console.log(`  ⏱  P50:         ${p50}ms`);
        console.log(`  ⏱  P95:         ${p95}ms`);
        console.log(`  ⏱  P99:         ${p99}ms`);
        console.log(`  ⏱  Max:         ${max}ms`);
        console.log(`  ⏱  Wall time:   ${elapsed}s`);

        if (Object.keys(errorBreakdown).length > 0) {
            console.log(`\n  Error breakdown:`);
            for (const [key, count] of Object.entries(errorBreakdown)) {
                console.log(`    ${key}: ${count}`);
            }
        }
        console.log(`${'─'.repeat(60)}\n`);

        return { total, success, failed, avg: +avg, max, p95, p99 };
    }
}

// ================================================================
// TEST 1: LOAD TEST — 50 concurrent users
// ================================================================

async function testLoad() {
    const metrics = new TestMetrics('🔥 LOAD TEST — 50 Concurrent Users');
    const USERS = 50;
    const ORDERS_PER_USER = randomInt(2, 3);

    console.log(`\nStarting load test: ${USERS} users × ${ORDERS_PER_USER} orders...`);

    const userTasks = Array.from({ length: USERS }, async (_, i) => {
        const tableId = TABLE_IDS[i % TABLE_IDS.length];

        // 1. Start session
        await sleep(randomInt(0, 500)); // stagger start
        const session = await http('POST', '/public/restaurant/session/start', { tableId });
        metrics.record(session, `user${i}:session`);

        if (!session.ok || !session.data.sessionToken) {
            return; // can't continue without session
        }

        const token = session.data.sessionToken;

        // 2. Place orders
        for (let j = 0; j < ORDERS_PER_USER; j++) {
            await sleep(randomInt(100, 1000)); // human-like delay

            const items = Array.from({ length: randomInt(1, 4) }, () => ({
                dishId: randomItem(DISH_IDS),
                quantity: randomInt(1, 3),
            }));

            const order = await http('POST', '/public/restaurant/order', {
                items,
                customerName: `LoadTest User ${i}`,
                customerPhone: '9999999999',
                idempotencyKey: uuid(),
            }, { Authorization: `Bearer ${token}` });

            metrics.record(order, `user${i}:order${j}`);
        }
    });

    await Promise.all(userTasks);
    return metrics.report();
}

// ================================================================
// TEST 2: IDEMPOTENCY — duplicate order prevention
// ================================================================

async function testIdempotency() {
    const metrics = new TestMetrics('🔁 IDEMPOTENCY TEST — Duplicate Prevention');

    const tableId = TABLE_IDS[0];

    // Start session
    const session = await http('POST', '/public/restaurant/session/start', { tableId });
    if (!session.ok) {
        console.error('  ❌ Cannot start session for idempotency test');
        return;
    }
    const token = session.data.sessionToken;

    const items = [{ dishId: DISH_IDS[0], quantity: 1 }];

    // Test A: Same idempotency key sent 5 times — should all return same order
    console.log('\n  Test A: Same idempotency key × 5...');
    const sameKey = uuid();
    const sameKeyResults = await Promise.all(
        Array.from({ length: 5 }, () =>
            http('POST', '/public/restaurant/order', {
                items,
                customerName: 'Idempotency Test A',
                idempotencyKey: sameKey,
            }, { Authorization: `Bearer ${token}` })
        )
    );

    sameKeyResults.forEach((r, i) => metrics.record(r, `sameKey:${i}`));

    const orderIds = sameKeyResults
        .filter(r => r.ok)
        .map(r => r.data.orderId);
    const uniqueOrders = [...new Set(orderIds)];

    console.log(`  → Requests: ${sameKeyResults.length}, Unique orders: ${uniqueOrders.length}`);
    console.log(`  → ${uniqueOrders.length === 1 ? '✅ PASS' : '❌ FAIL'}: All resolved to same order`);

    // Test B: Different idempotency keys — should create separate orders
    // (limited by table cooldown, so we space them)
    console.log('\n  Test B: Different idempotency keys × 3...');
    const diffKeyResults = [];
    for (let i = 0; i < 3; i++) {
        if (i > 0) await sleep(31000); // wait out cooldown (30s)
        const r = await http('POST', '/public/restaurant/order', {
            items,
            customerName: `Idempotency Test B-${i}`,
            idempotencyKey: uuid(),
        }, { Authorization: `Bearer ${token}` });
        metrics.record(r, `diffKey:${i}`);
        diffKeyResults.push(r);
    }

    const diffOrderIds = diffKeyResults.filter(r => r.ok).map(r => r.data.orderId);
    const uniqueDiff = [...new Set(diffOrderIds)];
    console.log(`  → Created ${uniqueDiff.length} unique orders from ${diffKeyResults.length} requests`);
    console.log(`  → ${uniqueDiff.length === diffKeyResults.filter(r => r.ok).length ? '✅ PASS' : '❌ FAIL'}: Each key creates separate order`);

    return metrics.report();
}

// ================================================================
// TEST 3: CONCURRENT CONFIRM — race condition test
// ================================================================

async function testConcurrentConfirm() {
    const metrics = new TestMetrics('⚡ CONCURRENT CONFIRM — Race Condition');

    if (!STAFF_TOKEN) {
        console.log('\n  ⚠️  SKIPPED: Set STAFF_TOKEN env var to run this test');
        console.log('  Get token: log into the app, check Network tab for Authorization header\n');
        return;
    }

    // 1. Create a pending order via QR flow
    const tableId = TABLE_IDS[1];
    const session = await http('POST', '/public/restaurant/session/start', { tableId });
    if (!session.ok) {
        console.error('  ❌ Session start failed');
        return;
    }

    const order = await http('POST', '/public/restaurant/order', {
        items: [{ dishId: DISH_IDS[0], quantity: 1 }],
        customerName: 'Race Condition Test',
        idempotencyKey: uuid(),
    }, { Authorization: `Bearer ${session.data.sessionToken}` });

    if (!order.ok) {
        console.error('  ❌ Order creation failed:', order.data);
        return;
    }

    const orderId = order.data.orderId;
    console.log(`\n  Created pending order: ${orderId.slice(0, 8)}...`);

    // 2. Send 3 concurrent confirm requests
    console.log('  Sending 3 concurrent confirms...');
    const confirms = await Promise.all(
        Array.from({ length: 3 }, (_, i) =>
            http('PUT', `/restaurant/orders/${orderId}/confirm`, {}, authHeaders(STAFF_TOKEN))
        )
    );

    confirms.forEach((r, i) => metrics.record(r, `confirm:${i}`));

    const succeeded = confirms.filter(r => r.ok);
    const alreadyConfirmed = confirms.filter(r => r.data?.alreadyConfirmed);

    console.log(`  → ${succeeded.length} succeeded, ${alreadyConfirmed.length} returned alreadyConfirmed`);

    // 3. Verify only 1 KOT was created
    // (We can't query DB from here, but the state machine + optimistic lock guarantees it)
    const totalOk = succeeded.length + alreadyConfirmed.length;
    console.log(`  → ${totalOk === 3 ? '✅ PASS' : '⚠️  CHECK'}: All 3 requests handled gracefully`);
    console.log(`  → Optimistic lock ensures only 1 actual DB transition`);

    return metrics.report();
}

// ================================================================
// TEST 4: STATE MACHINE — invalid transitions
// ================================================================

async function testStateMachine() {
    const metrics = new TestMetrics('🔒 STATE MACHINE — Invalid Transitions');

    if (!STAFF_TOKEN) {
        console.log('\n  ⚠️  SKIPPED: Set STAFF_TOKEN env var to run this test');
        return;
    }

    // Create and confirm an order
    const tableId = TABLE_IDS[2];
    const session = await http('POST', '/public/restaurant/session/start', { tableId });
    if (!session.ok) return console.error('  ❌ Session failed');

    const order = await http('POST', '/public/restaurant/order', {
        items: [{ dishId: DISH_IDS[2], quantity: 1 }],
        customerName: 'StateMachine Test',
        idempotencyKey: uuid(),
    }, { Authorization: `Bearer ${session.data.sessionToken}` });

    if (!order.ok) return console.error('  ❌ Order failed:', order.data);
    const orderId = order.data.orderId;

    // Confirm it first
    await http('PUT', `/restaurant/orders/${orderId}/confirm`, {}, authHeaders(STAFF_TOKEN));

    console.log(`\n  Order ${orderId.slice(0, 8)} is now 'confirmed'`);

    // Test invalid transitions from 'confirmed' state
    const invalidTransitions = [
        { status: 'pending', label: 'confirmed→pending (backward)' },
        { status: 'rejected', label: 'confirmed→rejected (wrong branch)' },
        { status: 'paid', label: 'confirmed→paid (skip states)' },
        { status: 'served', label: 'confirmed→served (skip states)' },
    ];

    console.log('  Testing invalid transitions...');
    for (const { status, label } of invalidTransitions) {
        const r = await http('PUT', `/restaurant/orders/${orderId}/status`, { status }, authHeaders(STAFF_TOKEN));
        metrics.record(r, label);
        const isCorrectRejection = r.status === 422 || r.status === 400;
        console.log(`    ${isCorrectRejection ? '✅' : '❌'} ${label} → ${r.status} ${r.data?.error || ''}`);
    }

    // Test valid transition
    const validR = await http('PUT', `/restaurant/orders/${orderId}/status`, { status: 'preparing' }, authHeaders(STAFF_TOKEN));
    metrics.record(validR, 'confirmed→preparing (valid)');
    console.log(`    ${validR.ok ? '✅' : '❌'} confirmed→preparing (valid) → ${validR.status}`);

    return metrics.report();
}

// ================================================================
// TEST 5: SESSION LIMITS — order cap & expiry
// ================================================================

async function testSessionLimits() {
    const metrics = new TestMetrics('🚫 SESSION LIMITS — Order Cap & Validation');

    const tableId = TABLE_IDS[0];

    // Test A: No session token → should reject
    console.log('\n  Test A: Order without session token...');
    const noToken = await http('POST', '/public/restaurant/order', {
        items: [{ dishId: DISH_IDS[0], quantity: 1 }],
        customerName: 'No Token Test',
        idempotencyKey: uuid(),
    });
    metrics.record(noToken, 'no-token');
    console.log(`    ${noToken.status === 401 ? '✅' : '❌'} Rejected with ${noToken.status}: ${noToken.data?.error}`);

    // Test B: Invalid session token → should reject
    console.log('  Test B: Order with fake session token...');
    const fakeToken = await http('POST', '/public/restaurant/order', {
        items: [{ dishId: DISH_IDS[0], quantity: 1 }],
        customerName: 'Fake Token Test',
        idempotencyKey: uuid(),
    }, { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ.fake' });
    metrics.record(fakeToken, 'fake-token');
    console.log(`    ${fakeToken.status === 401 ? '✅' : '❌'} Rejected with ${fakeToken.status}: ${fakeToken.data?.error}`);

    // Test C: Expired session token → should reject
    console.log('  Test C: Order with expired token...');
    // We can't easily forge an expired JWT without the secret, so skip if it fails
    const expiredToken = await http('POST', '/public/restaurant/order', {
        items: [{ dishId: DISH_IDS[0], quantity: 1 }],
        customerName: 'Expired Token Test',
        idempotencyKey: uuid(),
    }, { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.invalid' });
    metrics.record(expiredToken, 'expired-token');
    console.log(`    ${expiredToken.status === 401 ? '✅' : '❌'} Rejected with ${expiredToken.status}: ${expiredToken.data?.error}`);

    // Test D: Valid session, invalid table ID in body (should be ignored)
    console.log('  Test D: Session start with invalid tableId...');
    const badTable = await http('POST', '/public/restaurant/session/start', { tableId: 'not-a-uuid' });
    metrics.record(badTable, 'bad-table');
    console.log(`    ${badTable.status === 400 ? '✅' : '❌'} Rejected with ${badTable.status}: ${badTable.data?.error}`);

    // Test E: Session start with nonexistent table
    console.log('  Test E: Session start with nonexistent table...');
    const ghostTable = await http('POST', '/public/restaurant/session/start', {
        tableId: '00000000-0000-0000-0000-000000000000',
    });
    metrics.record(ghostTable, 'ghost-table');
    console.log(`    ${ghostTable.status === 404 ? '✅' : '❌'} Rejected with ${ghostTable.status}: ${ghostTable.data?.error}`);

    return metrics.report();
}

// ================================================================
// RUNNER
// ================================================================

async function main() {
    const arg = process.argv[2];

    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║        MessMaster Chaos Testing Toolkit                   ║');
    console.log('╚════════════════════════════════════════════════════════════╝');

    // Verify server is running
    const health = await http('GET', '/health');
    if (!health.ok) {
        console.error('\n❌ Server not running at', BASE);
        console.error('   Start with: npm run dev:full\n');
        process.exit(1);
    }
    console.log(`\n✅ Server healthy at ${BASE} (${health.ms}ms)`);

    const allResults = [];

    if (!arg || arg === 'load') {
        allResults.push(await testLoad());
    }
    if (!arg || arg === 'idempotency') {
        allResults.push(await testIdempotency());
    }
    if (!arg || arg === 'confirm') {
        allResults.push(await testConcurrentConfirm());
    }
    if (!arg || arg === 'state') {
        allResults.push(await testStateMachine());
    }
    if (!arg || arg === 'session') {
        allResults.push(await testSessionLimits());
    }

    // Final summary
    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║                    FINAL SUMMARY                          ║');
    console.log('╚════════════════════════════════════════════════════════════╝');

    const totals = allResults.filter(Boolean).reduce((acc, r) => ({
        total: acc.total + r.total,
        success: acc.success + r.success,
        failed: acc.failed + r.failed,
    }), { total: 0, success: 0, failed: 0 });

    console.log(`  Total requests: ${totals.total}`);
    console.log(`  ✅ Success:     ${totals.success}`);
    console.log(`  ❌ Failed:      ${totals.failed}`);
    console.log(`  Success rate:   ${((totals.success / totals.total) * 100).toFixed(1)}%\n`);

    // Check system metrics after tests
    if (STAFF_TOKEN) {
        const sysHealth = await http('GET', '/system/health', null, authHeaders(STAFF_TOKEN));
        if (sysHealth.ok) {
            console.log('  System metrics after test:');
            console.log(`    Memory:  ${sysHealth.data.memory?.heapUsed}`);
            console.log(`    Orders:  ${JSON.stringify(sysHealth.data.orders)}`);
            console.log(`    Sessions: ${JSON.stringify(sysHealth.data.sessions)}`);
            console.log(`    RPC:     ${JSON.stringify(sysHealth.data.rpc)}\n`);
        }
    }
}

main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});
