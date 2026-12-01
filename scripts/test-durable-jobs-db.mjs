/**
 * Isolated PostgreSQL Durable Jobs, Event Outbox, Idempotency, and Replay Tests.
 * Requirements: OPS-11, INT-01, INT-02, INT-03, NFR-04, ACC-30, ACC-31.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-durable-jobs-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55471',
  PGDATABASE: 'postgres',
  PGUSER: userInfo().username,
  PGPASSWORD: '',
  PGSSLMODE: 'disable',
  PGOPTIONS: '-c statement_timeout=10000 -c lock_timeout=5000'
};

function command(name, args, input) {
  const r = spawnSync(path.join(binaries, name), args, { env, input, encoding: 'utf8', timeout: 20000 });
  if (r.error || r.status !== 0) throw Error(r.stderr || r.error?.message || 'Native command failed');
  return r.stdout.trim();
}

const args = ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'];
const sql = input => command('psql', args, input);
let checks = 0;

function asserts(input, want, label) {
  const got = sql(input);
  if (got !== want) throw Error(`${label}: expected '${want}', got '${got}'`);
  checks++;
  console.log(`PASS: ${label}`);
}

function assertValue(got, want, label) {
  if (got !== want) throw Error(`${label}: expected '${want}', got '${got}'`);
  checks++;
  console.log(`PASS: ${label}`);
}

function rejects(input, code) {
  try {
    sql(input);
  } catch (e) {
    if (e.message.includes(code)) {
      checks++;
      console.log(`PASS: ${code}`);
      return;
    }
    throw e;
  }
  throw Error(`Expected rejection with code: ${code}`);
}

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55471 -h ''`, 'start']);

  // Load baseline schema
  sql(readFileSync(new URL('../apps/api/src/tests/foundation.schema.sql', import.meta.url), 'utf8'));
  sql(`
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Kolkata';
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS lifecycle_state TEXT DEFAULT 'active';
  `);

  // Load migration 054
  sql(readFileSync(new URL('../database/migrations/054_durable_jobs_and_event_outbox.sql', import.meta.url), 'utf8'));

  console.log('Database initialized with migration 054. Running IMP-12 tests...');

  // Setup test organization & location
  const orgA = sql(`
    INSERT INTO public.organizations (name, approval_status)
    VALUES ('Durable Jobs Test Mess', 'active')
    RETURNING id;
  `);

  const locA = sql(`
    INSERT INTO public.messes (org_id, name)
    VALUES ('${orgA}', 'Main Campus Kitchen')
    RETURNING id;
  `);

  const operatorId = '90000000-0000-4000-8000-000000000001';

  // Test 1: Publish Outbox Event (OPS-11 / INT-01 / NFR-04)
  const pub1 = JSON.parse(sql(`
    SELECT public.publish_outbox_event(
      '${orgA}'::UUID,
      '${locA}'::UUID,
      'order.created',
      'order',
      'ORD-1001',
      '{"totalPaise": 25000, "items": 2}'::JSONB,
      'idemp_order_1001',
      'corr_1001'
    )::TEXT;
  `));
  assertValue(pub1.status, 'pending', 'publish_outbox_event creates pending record');
  assertValue(pub1.duplicate, false, 'publish_outbox_event first call is not duplicate');

  // Test 2: Idempotent Publish Replay (INT-01 / NFR-04)
  const pub2 = JSON.parse(sql(`
    SELECT public.publish_outbox_event(
      '${orgA}'::UUID,
      '${locA}'::UUID,
      'order.created',
      'order',
      'ORD-1001',
      '{"totalPaise": 25000, "items": 2}'::JSONB,
      'idemp_order_1001',
      'corr_1001'
    )::TEXT;
  `));
  assertValue(pub2.id, pub1.id, 'publish_outbox_event returns existing ID on replayed idempotency key');
  assertValue(pub2.duplicate, true, 'publish_outbox_event returns duplicate: true on replay');

  asserts(
    `SELECT count(*)::TEXT FROM public.event_outbox WHERE org_id = '${orgA}' AND idempotency_key = 'idemp_order_1001';`,
    '1',
    'idempotent publish did not create duplicate row'
  );

  // Test 3: Claim Outbox Event with SKIP LOCKED (INT-03 / OPS-11)
  const claimed = JSON.parse(sql(`
    SELECT public.claim_event_outbox(5, 30, 'worker-alpha')::TEXT;
  `));
  assertValue(claimed.length, 1, 'claim_event_outbox claimed 1 pending event');
  assertValue(claimed[0].id, pub1.id, 'claimed event matches pub1 ID');
  assertValue(claimed[0].attempts, 1, 'claim_event_outbox increments attempts to 1');
  assertValue(typeof claimed[0].leaseToken, 'string', 'claim_event_outbox assigned lease token');

  const leaseTokenA = claimed[0].leaseToken;

  // Verify status is now 'leased' in database
  asserts(
    `SELECT status FROM public.event_outbox WHERE id = '${pub1.id}';`,
    'leased',
    'event status transitioned to leased'
  );

  // Test 4: Concurrent Worker Collision Protection (SKIP LOCKED)
  const claimedWorkerB = JSON.parse(sql(`
    SELECT public.claim_event_outbox(5, 30, 'worker-beta')::TEXT;
  `));
  assertValue(claimedWorkerB.length, 0, 'second concurrent worker gets 0 events while first has active lease');

  // Test 5: Complete Outbox Event with Correct Lease (INT-01 / OPS-11)
  const completed = JSON.parse(sql(`
    SELECT public.complete_event_outbox(
      '${pub1.id}'::UUID,
      '${leaseTokenA}'::UUID,
      'PRN_ACK_5544'
    )::TEXT;
  `));
  assertValue(completed.status, 'dispatched', 'complete_event_outbox marked event dispatched');
  assertValue(completed.reconciliationRef, 'PRN_ACK_5544', 'complete_event_outbox recorded reconciliation ref');

  asserts(
    `SELECT status FROM public.event_outbox WHERE id = '${pub1.id}';`,
    'dispatched',
    'event is marked dispatched in database'
  );

  // Test 6: Kill-Worker Replay / Stale Lease Fence
  // Publish second event
  const pubEvent2 = JSON.parse(sql(`
    SELECT public.publish_outbox_event(
      '${orgA}'::UUID,
      '${locA}'::UUID,
      'notification.dispatch',
      'member',
      'MEM-2002',
      '{"phone": "9988776655", "type": "renewal_reminder"}'::JSONB,
      'idemp_notif_2002',
      'corr_2002'
    )::TEXT;
  `));

  const claim2 = JSON.parse(sql(`
    SELECT public.claim_event_outbox(5, 30, 'worker-gamma')::TEXT;
  `));
  const leaseToken2 = claim2[0].leaseToken;

  // Stale worker tries to complete with wrong lease token
  rejects(
    `SELECT public.complete_event_outbox('${pubEvent2.id}'::UUID, gen_random_uuid(), 'REF_WRONG');`,
    'INVALID_OR_EXPIRED_LEASE'
  );

  // Test 7: Expired Lease Reclamation (Worker crash / timeout)
  // Simulate lease timeout by expiring lease_until
  sql(`
    UPDATE public.event_outbox
    SET lease_until = clock_timestamp() - interval '1 second'
    WHERE id = '${pubEvent2.id}';
  `);

  // Original worker tries to complete after lease expired -> rejected!
  rejects(
    `SELECT public.complete_event_outbox('${pubEvent2.id}'::UUID, '${leaseToken2}'::UUID, 'REF_STALE');`,
    'INVALID_OR_EXPIRED_LEASE'
  );

  // Recovery worker claims the expired event
  const reclaimed = JSON.parse(sql(`
    SELECT public.claim_event_outbox(5, 30, 'worker-recovery')::TEXT;
  `));
  assertValue(reclaimed.length, 1, 'recovery worker reclaimed timed-out event');
  assertValue(reclaimed[0].id, pubEvent2.id, 'reclaimed event ID matches');
  assertValue(reclaimed[0].attempts, 2, 'reclaimed event attempts incremented to 2');

  const recoveryLeaseToken = reclaimed[0].leaseToken;

  // Test 8: Fail Outbox Event with Backoff (INT-03 / OPS-11)
  const failed = JSON.parse(sql(`
    SELECT public.fail_event_outbox(
      '${pubEvent2.id}'::UUID,
      '${recoveryLeaseToken}'::UUID,
      'Printer host connection refused',
      60
    )::TEXT;
  `));
  assertValue(failed.status, 'failed', 'fail_event_outbox marked event failed');

  asserts(
    `SELECT status FROM public.event_outbox WHERE id = '${pubEvent2.id}';`,
    'failed',
    'status is failed in DB'
  );

  asserts(
    `SELECT (next_attempt_at > clock_timestamp() + interval '30 seconds')::TEXT FROM public.event_outbox WHERE id = '${pubEvent2.id}';`,
    'true',
    'fail_event_outbox scheduled backoff in the future'
  );

  // Test 9: Dead Letter Progression after Max Attempts
  // Fast forward attempts to 4, next_attempt_at to past
  sql(`
    UPDATE public.event_outbox
    SET attempts = 4, next_attempt_at = clock_timestamp() - interval '1 second'
    WHERE id = '${pubEvent2.id}';
  `);

  const claimAttempt5 = JSON.parse(sql(`
    SELECT public.claim_event_outbox(5, 30, 'worker-delta')::TEXT;
  `));
  assertValue(claimAttempt5[0].attempts, 5, 'claim increments to max_attempts (5)');

  const deadLetterResult = JSON.parse(sql(`
    SELECT public.fail_event_outbox(
      '${pubEvent2.id}'::UUID,
      '${claimAttempt5[0].leaseToken}'::UUID,
      'Persistent network unreachable error',
      60
    )::TEXT;
  `));
  assertValue(deadLetterResult.status, 'dead_letter', 'event transitioned to dead_letter on 5th failure');

  asserts(
    `SELECT status FROM public.event_outbox WHERE id = '${pubEvent2.id}';`,
    'dead_letter',
    'event is in dead_letter status in DB'
  );

  // Test 10: Operator Retry Authority (INT-03 / ACC-31)
  const retried = JSON.parse(sql(`
    SELECT public.operator_retry_dead_letter_event(
      '${pubEvent2.id}'::UUID,
      '${operatorId}'::UUID
    )::TEXT;
  `));
  assertValue(retried.status, 'pending', 'operator_retry_dead_letter_event reset status to pending');

  asserts(
    `SELECT attempts FROM public.event_outbox WHERE id = '${pubEvent2.id}';`,
    '0',
    'attempts reset to 0 upon operator retry'
  );

  // Test 11: Durable Scheduled Jobs (INT-03 / ACC-31)
  const jobLease1 = JSON.parse(sql(`
    SELECT public.acquire_job_lease('meal_cutoff_sweep', 60, 'cron-worker-1')::TEXT;
  `));
  assertValue(jobLease1.acquired, true, 'acquire_job_lease acquired lease on meal_cutoff_sweep');
  assertValue(jobLease1.attempts, 1, 'acquire_job_lease attempts is 1');

  // Test 12: Concurrent Scheduled Job Collision Protection
  const jobLease2 = JSON.parse(sql(`
    SELECT public.acquire_job_lease('meal_cutoff_sweep', 60, 'cron-worker-2')::TEXT;
  `));
  assertValue(jobLease2.acquired, false, 'second worker denied lease while job is active');
  assertValue(jobLease2.reason, 'ALREADY_LEASED', 'denial reason is ALREADY_LEASED');

  // Test 13: Release Job Lease on Success
  const releaseSuccess = JSON.parse(sql(`
    SELECT public.release_job_lease('meal_cutoff_sweep', '${jobLease1.leaseToken}'::UUID, true, NULL)::TEXT;
  `));
  assertValue(releaseSuccess.status, 'idle', 'release_job_lease reset job to idle on success');

  asserts(
    `SELECT status FROM public.scheduled_jobs WHERE job_name = 'meal_cutoff_sweep';`,
    'idle',
    'scheduled job is idle in DB'
  );

  // Test 14: Job Failure and Dead-Lettering
  const jobFailLease = JSON.parse(sql(`
    SELECT public.acquire_job_lease('subscription_expiry_sweep', 60, 'cron-worker-fail')::TEXT;
  `));
  const failJobResult = JSON.parse(sql(`
    SELECT public.release_job_lease('subscription_expiry_sweep', '${jobFailLease.leaseToken}'::UUID, false, 'Database connection timeout')::TEXT;
  `));
  assertValue(failJobResult.status, 'failed', 'release_job_lease marked job failed on error');

  // Fast forward attempts to 5
  sql(`
    UPDATE public.scheduled_jobs
    SET attempts = 4, next_run_at = clock_timestamp() - interval '1 second'
    WHERE job_name = 'subscription_expiry_sweep';
  `);

  const jobDeadLease = JSON.parse(sql(`
    SELECT public.acquire_job_lease('subscription_expiry_sweep', 60, 'cron-worker-dead')::TEXT;
  `));
  const deadJobResult = JSON.parse(sql(`
    SELECT public.release_job_lease('subscription_expiry_sweep', '${jobDeadLease.leaseToken}'::UUID, false, 'Deadlock during expiry sweep')::TEXT;
  `));
  assertValue(deadJobResult.status, 'dead_letter', 'scheduled job dead-lettered after 5th failure');

  // Test 15: Operator Retry Scheduled Job
  const resetJob = JSON.parse(sql(`
    SELECT public.operator_retry_scheduled_job('subscription_expiry_sweep', '${operatorId}'::UUID)::TEXT;
  `));
  assertValue(resetJob.status, 'idle', 'operator_retry_scheduled_job reset job to idle');

  // Test 16: API Idempotency Check and Record (INT-01 / INT-02)
  const reqHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const idemp1 = JSON.parse(sql(`
    SELECT public.check_or_record_idempotency(
      '${orgA}'::UUID,
      '${operatorId}'::UUID,
      'req_pay_8888',
      '/api/billing/charge',
      '${reqHash}'
    )::TEXT;
  `));
  assertValue(idemp1.state, 'new', 'check_or_record_idempotency returns new on first invocation');

  // Test 17: Concurrent in-flight call returns in_flight
  const idemp2 = JSON.parse(sql(`
    SELECT public.check_or_record_idempotency(
      '${orgA}'::UUID,
      '${operatorId}'::UUID,
      'req_pay_8888',
      '/api/billing/charge',
      '${reqHash}'
    )::TEXT;
  `));
  assertValue(idemp2.state, 'in_flight', 'check_or_record_idempotency returns in_flight for concurrent call');

  // Test 18: Differing Payload Hash Rejection (IDEMPOTENCY_PAYLOAD_MISMATCH)
  const diffHash = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
  rejects(
    `SELECT public.check_or_record_idempotency('${orgA}'::UUID, '${operatorId}'::UUID, 'req_pay_8888', '/api/billing/charge', '${diffHash}');`,
    'IDEMPOTENCY_PAYLOAD_MISMATCH'
  );

  // Test 19: Complete Idempotency and Cached Response Replay
  sql(`
    SELECT public.complete_idempotency(
      '${orgA}'::UUID,
      'req_pay_8888',
      201,
      '{"chargeId": "ch_9999", "status": "paid"}'::JSONB
    );
  `);

  const idempReplay = JSON.parse(sql(`
    SELECT public.check_or_record_idempotency(
      '${orgA}'::UUID,
      '${operatorId}'::UUID,
      'req_pay_8888',
      '/api/billing/charge',
      '${reqHash}'
    )::TEXT;
  `));
  assertValue(idempReplay.state, 'completed', 'check_or_record_idempotency returns completed on replay');
  assertValue(idempReplay.statusCode, 201, 'cached status code is 201');
  assertValue(idempReplay.body.chargeId, 'ch_9999', 'cached response body returned');

  // Test 20: Decoupling Guarantee (OPS-11)
  // Verify that outbox failure has zero rollback side effect on committed business entities
  const memberA = sql(`
    INSERT INTO public.subscribers (mess_id, status, balance_credits)
    VALUES ('${locA}', 'active', 100)
    RETURNING id;
  `);

  // Outbox event created for this member
  const memberOutbox = JSON.parse(sql(`
    SELECT public.publish_outbox_event(
      '${orgA}'::UUID,
      '${locA}'::UUID,
      'member.created',
      'member',
      '${memberA}',
      '{"status": "active"}'::JSONB,
      'idemp_mem_commit_1',
      'corr_mem_1'
    )::TEXT;
  `));

  // Claim and fail outbox event until dead-letter
  const claimMem = JSON.parse(sql(`SELECT public.claim_event_outbox(5, 30, 'worker-outbox-fail')::TEXT;`));
  const memItem = claimMem.find(x => x.id === memberOutbox.id);
  sql(`
    UPDATE public.event_outbox SET attempts = 5 WHERE id = '${memberOutbox.id}';
  `);
  sql(`
    SELECT public.fail_event_outbox('${memberOutbox.id}'::UUID, '${memItem.leaseToken}'::UUID, 'SMS Gateway Timeout', 30);
  `);

  // Verify outbox is dead_lettered
  asserts(
    `SELECT status FROM public.event_outbox WHERE id = '${memberOutbox.id}';`,
    'dead_letter',
    'outbox event is dead_lettered'
  );

  // CRITICAL (OPS-11): The member in public.subscribers is STILL ACTIVE AND UNTOUCHED!
  asserts(
    `SELECT status FROM public.subscribers WHERE id = '${memberA}';`,
    'active',
    'OPS-11 decoupled: dispatch failure did not roll back or delete committed member'
  );

  console.log(`\nAll ${checks} native PostgreSQL durable jobs and event outbox assertions passed cleanly.`);
} finally {
  command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
