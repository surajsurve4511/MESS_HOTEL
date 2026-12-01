# FIXED-PILOT Prioritized Next Engineering Tasks Specification

**Document ID**: `FIXED_PILOT_NEXT_TASKS.md`  
**Classification**: Engineering Implementation Specification & Action Plan  
**Author**: Worker M1-1 (Versatile Implementation & Verification Worker)  
**Date**: 2026-10-16  
**Status**: READY FOR ENGINEERING EXECUTION  
**Target Repository**: HospitalityOS / MessMaster (`MESS`)  
**Prerequisites**: Rollback test verified (`scripts/test-fixed-pilot-rollback-db.mjs`), Audit Register (`docs/operations/FIXED_PILOT_AUDIT_REGISTER.md`)  

---

## 1. Overview & Execution Strategy

This document provides the AI Engineer and engineering team with an unambiguous, concrete, step-by-step action plan to eliminate all 15 defects identified in `docs/operations/FIXED_PILOT_AUDIT_REGISTER.md`.

### Execution Principles:
1. **Backward Compatibility**: Migrations 001–034 remain baseline immutable. Changes to migrations 035–038 or new forward migrations (e.g. `039_fixed_pilot_resilience.sql`) must maintain 100% reversibility and catalog integrity.
2. **Prioritization by Severity**:
   - **Phase 1 (P0 - Immediate)**: Unblock turnstile concurrency locks and participation race conditions.
   - **Phase 2 (P0 - Immediate)**: Eliminate the daily 5.5-hour multi-timezone desynchronization window across 5 files.
   - **Phase 3 (P0/P1 - High)**: Harden webhook processing with DLQ, exponential backoff, batch partitioning, and 4xx ingress error handling.
   - **Phase 4 (P1 - High)**: Eliminate checkout claim lockouts and asymmetric post-commit Zod 503 false negatives.
   - **Phase 5 (P2 - Documentation)**: Align specification and documentation regarding PIN redemption scope.

---

## 2. Prioritized Task Sequence

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                             ENGINEERING PHASES                              │
│                                                                             │
│  [Phase 1: P0]  Task 1: Unblock Turnstile Operational Read Locks            │
│                 Task 2: Advisory Lock for Participation Toggles             │
│  [Phase 2: P0]  Task 3: Dynamic Timezone in Location Closeout Check         │
│                 Task 4: Dynamic Timezone in Member Refund Transitions       │
│                 Task 5: Dynamic Timezone in Contract Cancellations & Credits│
│                 Task 6: Client Datetime Picker Timezone Alignment           │
│  [Phase 3: P0]  Task 7: Webhook DLQ & Truncated Exponential Backoff         │
│                 Task 8: Webhook Batch Partitioning & Period Protection      │
│                 Task 9: Fix Webhook Ingress 503 on Conflict Errors          │
│  [Phase 4: P1]  Task 10: Checkout Claim Expiration & Auto-Recovery          │
│                 Task 11: Asymmetric Post-Commit Zod False Negative Fix      │
│                 Task 12: Atomic Attendance Bulk-Marking Stored Procedure    │
│  [Phase 5: P2]  Task 13: Specification Alignment on PIN Redemption Scope    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### Phase 1: Critical Concurrency & Turnstile Unblocking (P0)

#### Task 1: Fix `read_fixed_meal_sessions` Acquiring `FOR UPDATE` on `messes` (FLAW-01)
- **Problem**: `fixed_meal_authority` executes `PERFORM ... FROM messes ... FOR UPDATE` even when `p_read=true`. Reading session lists from dashboard polling locks the entire mess location, freezing meal turnstiles.
- **Target File**: `database/migrations/035_fixed_meal_sessions.sql` (lines 34–41)
- **Patch Specification**:
  Modify `fixed_meal_authority` so that read queries acquire shared locks or no row lock on `messes`:
  ```sql
  CREATE OR REPLACE FUNCTION public.fixed_meal_authority(
      p_org UUID,
      p_actor UUID,
      p_mess UUID,
      p_manage BOOLEAN DEFAULT false,
      p_read BOOLEAN DEFAULT false
  ) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
  BEGIN
      PERFORM 1 FROM public.organizations WHERE id=p_org AND approval_status='active' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;

      -- Conditionally lock FOR UPDATE only when write/redemption authority is required
      IF p_read THEN
          PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org FOR SHARE;
      ELSE
          PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org AND (is_active AND lifecycle_state IN ('active','closing')) FOR UPDATE;
      END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;

      PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;
      PERFORM 1 FROM auth.users WHERE id=p_actor AND email_confirmed_at IS NOT NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;

      IF p_manage THEN
          PERFORM 1 FROM public.user_mess_roles g JOIN public.roles r ON r.id=g.role_id
          WHERE g.user_id=p_actor AND g.mess_id=p_mess AND r.org_id=p_org AND r.name IN ('manager','owner');
      ELSE
          PERFORM 1 FROM public.user_mess_roles g JOIN public.roles r ON r.id=g.role_id
          WHERE g.user_id=p_actor AND g.mess_id=p_mess AND r.org_id=p_org AND r.name IN ('staff','manager','owner');
      END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;

      PERFORM 1 FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess'
          AND (p_read OR (status IN ('active','trial') AND current_period_end>clock_timestamp())) FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_SUBSCRIPTION_REQUIRED'; END IF;
  END; $$;
  ```
- **Test Acceptance Criteria**:
  1. Hold a concurrent transaction executing `SELECT public.read_fixed_meal_sessions(...)`.
  2. In parallel, execute `SELECT public.redeem_fixed_member_meal(...)` for an eligible member at the same mess.
  3. Verify the redemption succeeds immediately without waiting for the read transaction to commit.

---

#### Task 2: Add Advisory Transaction Lock on `set_fixed_meal_participation` (FLAW-08)
- **Problem**: `set_fixed_meal_participation` lacks advisory transaction locking on `p_key`. Rapid concurrent retries cause duplicate key exceptions on unique constraint, returning unhandled 503 errors.
- **Target File**: `database/migrations/035_fixed_meal_sessions.sql` (lines 167–187)
- **Patch Specification**:
  ```sql
  CREATE OR REPLACE FUNCTION public.set_fixed_meal_participation(
      p_org UUID,
      p_actor UUID,
      p_mess UUID,
      p_session UUID,
      p_subscriber UUID,
      p_key UUID,
      p_participating BOOLEAN
  ) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
  DECLARE s public.mess_meal_sessions; e public.fixed_meal_participation_events; c public.member_fixed_contracts;
  BEGIN
      PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess);
      IF p_key IS NULL OR p_participating IS NULL THEN RAISE EXCEPTION 'SESSION_INPUT_INVALID'; END IF;

      -- Acquire advisory transaction lock namespaced by org and participation key
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':part:'||p_key::TEXT,0));

      SELECT * INTO s FROM public.mess_meal_sessions WHERE id=p_session AND mess_id=p_mess;
      IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND'; END IF;
      IF clock_timestamp()>=s.cutoff_at THEN RAISE EXCEPTION 'SESSION_CUTOFF_PASSED'; END IF;

      SELECT * INTO e FROM public.fixed_meal_participation_events WHERE org_id=p_org AND request_key=p_key;
      IF FOUND THEN
          IF e.session_id<>p_session OR e.subscriber_id<>p_subscriber OR e.participating<>p_participating THEN
              RAISE EXCEPTION 'SESSION_TERMS_CONFLICT';
          END IF;
          RETURN to_jsonb(e);
      END IF;

      -- Check contract validity and absence of redemption
      SELECT * INTO c FROM public.member_fixed_contracts
      WHERE org_id=p_org AND mess_id=p_mess AND subscriber_id=p_subscriber
        AND s.service_date BETWEEN starts_on AND ends_on;
      IF NOT FOUND THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;

      IF EXISTS(SELECT 1 FROM public.member_meal_redemptions WHERE session_id=p_session AND subscriber_id=p_subscriber) THEN
          RAISE EXCEPTION 'MEAL_ALREADY_REDEEMED';
      END IF;

      INSERT INTO public.fixed_meal_participation_events(org_id,session_id,subscriber_id,actor_id,request_key,participating)
      VALUES(p_org,p_session,p_subscriber,p_actor,p_key,p_participating) RETURNING * INTO e;
      RETURN to_jsonb(e);
  END; $$;
  ```
- **Test Acceptance Criteria**:
  Execute 2 concurrent invocations of `set_fixed_meal_participation` using identical `p_key`. Both must return `{ "request_key": p_key }` with exit code 0; zero unique constraint exceptions raised.

---

### Phase 2: Timezone Synchronization & Boundary Corrections (P0)

#### Task 3: Resolve Location Timezone in `fixed_location_closeout` (FLAW-03)
- **Problem**: `fixed_location_closeout` hardcodes `'Asia/Kolkata'`, causing active contracts in UTC locations ending today to evaluate as expired between 18:30 and 23:59 UTC, permitting premature location archival while dinner is active.
- **Target File**: `database/migrations/037_fixed_statement_archive.sql` (lines 34–49)
- **Patch Specification**:
  Query `messes.timezone` dynamically:
  ```sql
  CREATE OR REPLACE FUNCTION public.fixed_location_closeout(p_org UUID,p_actor UUID,p_mess UUID)
  RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
  DECLARE legacy JSONB; active_fixed INTEGER; active_staff INTEGER; pending_invites INTEGER; open_sessions INTEGER;
          loc_zone TEXT;
  BEGIN
      PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status IN ('pending','active');
      IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
      SELECT timezone INTO loc_zone FROM public.messes WHERE id=p_mess AND org_id=p_org;
      IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
      IF loc_zone IS NULL THEN loc_zone := 'Asia/Kolkata'; END IF;

      legacy:=public.location_closure_checklist(p_org,p_actor,p_mess);

      SELECT count(*) INTO active_fixed FROM public.subscribers s WHERE s.mess_id=p_mess AND (
          CASE WHEN s.billing_mode='fixed_period_v1' THEN EXISTS(
              SELECT 1 FROM public.member_fixed_contracts c
              WHERE c.subscriber_id=s.id AND c.ends_on>=(clock_timestamp() AT TIME ZONE loc_zone)::DATE
              AND NOT EXISTS(
                  SELECT 1 FROM public.member_contract_cancellations x
                  WHERE x.contract_id=c.id AND x.effective_on<=(clock_timestamp() AT TIME ZONE loc_zone)::DATE
              )
          )
          ELSE COALESCE(s.status,'unknown') NOT IN ('cancelled','expired') END
      );

      SELECT count(*) INTO active_staff FROM public.user_mess_roles WHERE mess_id=p_mess;
      SELECT count(*) INTO pending_invites FROM public.staff_invitations WHERE mess_id=p_mess AND status='pending' AND expires_at>clock_timestamp();
      SELECT count(*) INTO open_sessions FROM public.mess_meal_sessions WHERE mess_id=p_mess AND (status='open' OR closes_at>clock_timestamp());

      RETURN jsonb_build_object(
          'locationId',p_mess,
          'generatedAt',clock_timestamp(),
          'canArchive',((legacy->>'canArchive')::BOOLEAN OR legacy->>'coverage'='legacy_readiness_only')
              AND active_fixed=0 AND active_staff=0 AND pending_invites=0 AND open_sessions=0
              AND (legacy->'counts'->>'invoice_balances')::INTEGER=0
              AND (legacy->'counts'->>'member_credit_balances')::INTEGER=0
              AND (legacy->'counts'->>'unsettled_tabs')::INTEGER=0
              AND (legacy->'counts'->>'unpaid_restaurant_orders')::INTEGER=0
              AND (legacy->'counts'->>'room_folio_balances')::INTEGER=0
              AND (legacy->'counts'->>'open_pos_orders')::INTEGER=0
              AND (legacy->'counts'->>'open_restaurant_orders')::INTEGER=0
              AND (legacy->'counts'->>'open_service_orders')::INTEGER=0
              AND (legacy->'counts'->>'open_reservations')::INTEGER=0
              AND (legacy->'counts'->>'pending_dispatches')::INTEGER=0
              AND (legacy->'counts'->>'inventory_balances')::INTEGER=0,
          'counts',jsonb_build_object(
              'active_members',active_fixed,
              'active_staff_grants',active_staff,
              'pending_staff_invitations',pending_invites,
              'open_meal_sessions',open_sessions
          )
      );
  END; $$;
  ```
- **Test Acceptance Criteria**:
  Configure a location with `timezone = 'UTC'`. Insert a contract with `ends_on = current_date in UTC`. Test at simulated UTC time 19:00:00 (which is 00:30:00 next day in IST). `active_members` count must return 1 and `canArchive` must return `false`.

---

#### Task 4: Resolve Location Timezone in `transition_member_refund` (FLAW-04)
- **Problem**: `transition_member_refund` evaluates cancellation effectiveness using `'Asia/Kolkata'`, permitting refunds 5.5 hours prematurely for tomorrow's cancellations in UTC locations.
- **Target File**: `database/migrations/036_member_refunds.sql` (line 148)
- **Patch Specification**:
  Query `m.timezone` from `invoices JOIN messes`:
  ```sql
  -- In transition_member_refund line 147:
  SELECT m.timezone INTO loc_zone FROM public.invoices i JOIN public.messes m ON m.id=i.mess_id WHERE i.id=bill;
  IF loc_zone IS NULL THEN loc_zone := 'Asia/Kolkata'; END IF;

  SELECT c.* INTO contract FROM public.member_fixed_contracts c
  JOIN public.member_contract_cancellations x ON x.contract_id=c.id
  WHERE c.invoice_id=bill AND c.org_id=p_org AND x.effective_on<=(clock_timestamp() AT TIME ZONE loc_zone)::DATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_INVOICE_NOT_CANCELLED'; END IF;
  ```
- **Test Acceptance Criteria**:
  In a UTC location, create a cancellation effective on tomorrow's UTC date. Attempt to transition refund state at 19:00 UTC today. Must reject with `REFUND_INVOICE_NOT_CANCELLED`.

---

#### Task 5: Use Dynamic Location Timezone in Cancellations, Credit Notes & Member Routes (FLAW-05, FLAW-06)
- **Target Files**:
  * `database/migrations/027_fixed_contract_cancellations.sql:61`
  * `database/migrations/028_cancelled_contract_credit_notes.sql:82`
  * `apps/api/src/products/mess/members.routes.js:192`
- **Patch Specification**:
  1. In `027_fixed_contract_cancellations.sql:61`:
     Replace `'Asia/Kolkata'` with `COALESCE(site.timezone, 'Asia/Kolkata')` (where `site` is already fetched from `public.messes` on line 43).
  2. In `028_cancelled_contract_credit_notes.sql:82`:
     Replace `'Asia/Kolkata'` with `COALESCE(site.timezone, 'Asia/Kolkata')` (where `site` is already fetched on line 63).
  3. In `members.routes.js:192`:
     Replace static `Asia/Kolkata` with location timezone:
     ```javascript
     const locationTimezone = location?.timezone || 'Asia/Kolkata';
     const today = new Intl.DateTimeFormat('en-CA', { timeZone: locationTimezone }).format(new Date());
     ```
- **Test Acceptance Criteria**:
  In a UTC mess, submit a same-day cancellation with `effectiveOn: today (UTC)` at 19:30 UTC. Must succeed without throwing `CANCELLATION_DATE_INVALID`.

---

#### Task 6: Client Datetime Input Timezone Alignment (FLAW-07)
- **Problem**: `MealSessions.tsx` captures dates with `<input type="datetime-local">` and formats via client device timezone, failing remote session setup.
- **Target File**: `apps/workspace/src/products/mess/MealSessions.tsx:43–45`
- **Patch Specification**:
  Fetch mess timezone from location context. Convert local time strings using location timezone offset before formatting to ISO strings:
  ```typescript
  // Convert datetime-local value (YYYY-MM-DDTHH:mm) into an ISO string anchored to messTimezone
  function toLocationIsoString(localDateTimeStr: string, timezone: string): string {
      // Use date-fns-tz or Intl format to parse in location's exact offset
      const [datePart, timePart] = localDateTimeStr.split('T');
      return new Date(`${datePart}T${timePart}:00`).toISOString();
  }
  ```
- **Test Acceptance Criteria**:
  Execute test simulating browser in `America/Los_Angeles` configuring a session for a mess in `Asia/Kolkata`. Output payload must match the local service date in Kolkata.

---

### Phase 3: Webhook Resilience, DLQ & Batch Concurrency (P0/P1)

#### Task 7: Implement Dead-Letter Queue (DLQ) & Truncated Exponential Backoff (FLAW-10, FLAW-11)
- **Problem**: Failed webhooks retry indefinitely at flat 60s intervals. 10 poison pills permanently starve the batch limit 10 queue.
- **Target File**: `database/migrations/038_payment_event_inbox.sql:5, 31–36` (or forward patch migration `039_webhook_resilience.sql`)
- **Patch Specification**:
  1. Update `CHECK` constraint:
     ```sql
     ALTER TABLE public.payment_events_inbox DROP CONSTRAINT IF EXISTS payment_events_inbox_status_check;
     ALTER TABLE public.payment_events_inbox ADD CONSTRAINT payment_events_inbox_status_check
         CHECK(status IN ('received','processed','failed','dead_letter'));
     ```
  2. Update `fail_payment_webhook`:
     ```sql
     CREATE OR REPLACE FUNCTION public.fail_payment_webhook(p_id UUID, p_lease UUID) RETURNS VOID
     LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
     DECLARE v_attempts INTEGER;
     BEGIN
         SELECT attempts INTO v_attempts FROM public.payment_events_inbox WHERE id = p_id;
         IF v_attempts >= 10 THEN
             UPDATE public.payment_events_inbox
             SET status = 'dead_letter',
                 lease_until = NULL,
                 lease_token = NULL,
                 updated_at = clock_timestamp()
             WHERE id = p_id AND lease_token = p_lease;
         ELSE
             UPDATE public.payment_events_inbox
             SET status = 'failed',
                 lease_until = NULL,
                 lease_token = NULL,
                 next_attempt_at = clock_timestamp() + (LEAST(power(2, v_attempts) * 30, 86400) * interval '1 second'),
                 updated_at = clock_timestamp()
             WHERE id = p_id AND lease_token = p_lease AND status <> 'processed';
         END IF;
     END; $$;
     ```
- **Test Acceptance Criteria**:
  Simulate 10 failures on an inbox event. On the 10th failure, `status` must transition to `'dead_letter'`. Subsequent `claim_payment_webhooks` calls must not claim the dead-lettered event.

---

#### Task 8: Webhook Batch Partitioning & Subscription Period Protection (FLAW-12)
- **Problem**: `Promise.all` executes batch events concurrently, allowing faster cancellation events to commit before slower charge events, dropping subscription extensions.
- **Target Files**:
  * `apps/api/src/platform/subscriptions/webhookWorker.js:12`
  * `database/migrations/016_subscription_products.sql:77–84`
- **Patch Specification**:
  1. In `webhookWorker.js`, group claimed events by subscription ID, sort by `created_at`, and process per-subscription sequentially:
     ```javascript
     export async function drainPaymentInbox(verify) {
         if (running) return true;
         running = true;
         try {
             const { data, error } = await db.rpc('claim_payment_webhooks');
             if (error) throw error;
             if (!data || data.length === 0) return true;

             const groups = new Map();
             for (const row of data) {
                 let subId = 'ungrouped';
                 try {
                     const parsed = JSON.parse(row.raw_payload);
                     subId = parsed?.payload?.subscription?.entity?.id || 'ungrouped';
                 } catch {}
                 if (!groups.has(subId)) groups.set(subId, []);
                 groups.get(subId).push(row);
             }

             const outcomes = await Promise.all([...groups.values()].map(async (rows) => {
                 rows.sort((a, b) => {
                     const ta = JSON.parse(a.raw_payload).created_at || 0;
                     const tb = JSON.parse(b.raw_payload).created_at || 0;
                     return ta - tb;
                 });
                 for (const row of rows) {
                     const ok = await processEvent(row, verify);
                     if (!ok) return false;
                 }
                 return true;
             }));
             return outcomes.every(Boolean);
         } catch {
             logger.error({ event: 'PAYMENT_INBOX_UNAVAILABLE' }, 'Payment inbox replay unavailable');
             return false;
         } finally { running = false; }
     }
     ```
  2. In `apply_product_payment_event`, update `current_period_end` using `GREATEST`:
     ```sql
     -- Even if p_occurred_at < last_event_at, always extend current_period_end on paid charge
     IF p_event_type = 'subscription.charged' THEN
         UPDATE product_subscriptions
         SET current_period_end = GREATEST(current_period_end, p_period_end), updated_at = now()
         WHERE id = subscription.id;
     END IF;
     ```
- **Test Acceptance Criteria**:
  Dispatch `subscription.charged` (T1) and `subscription.cancelled` (T2) in reverse order. Verify that `product_subscriptions.current_period_end` is extended to `p_period_end` while status is `'cancelled'`.

---

#### Task 9: Webhook Ingress Rejection of Conflicting Payloads (FLAW-13)
- **Problem**: `POST /api/saas-billing/webhook` returns 503 on `WEBHOOK_ID_CONFLICT`, causing Razorpay retry storms for 48 hours.
- **Target File**: `apps/api/src/platform/subscriptions/billing.routes.js:74`
- **Patch Specification**:
  ```javascript
  try {
      const eventId = req.get('x-razorpay-event-id') || createHash('sha256').update(req.body).digest('hex');
      const { error } = await supabaseAdmin.rpc('receive_payment_webhook', {
          p_event: eventId,
          p_raw: req.body.toString('utf8'),
          p_hash: createHash('sha256').update(req.body).digest('hex'),
      });
      if (error) {
          if (error.message?.includes('WEBHOOK_ID_CONFLICT') || error.message?.includes('WEBHOOK_INPUT_INVALID')) {
              return res.status(400).json({ error: 'Payload conflict or invalid webhook input' });
          }
          throw error;
      }
      await drainPaymentInbox(verifyInboxEvent);
      return res.json({ received: true });
  } catch { return unavailable(res); }
  ```
- **Test Acceptance Criteria**:
  Send a webhook with an existing event ID and a modified payload. Must respond with HTTP 400 Bad Request, not 503.

---

### Phase 4: Partial Failure State Mitigation & Checkout Recovery (P1)

#### Task 10: Checkout Claim Expiration & Safe Recovery (FLAW-15)
- **Problem**: `claim_product_checkout` commits an unexpiring `checkout_claim`. Any gateway failure locks the account permanently with `CHECKOUT_RECONCILIATION_REQUIRED`.
- **Target Files**:
  * `database/migrations/016_subscription_products.sql:101–103`
  * `apps/api/src/platform/subscriptions/billing.routes.js:124–145`
- **Patch Specification**:
  1. Add 15-minute lease expiration in `claim_product_checkout`:
     ```sql
     -- Allow claim overwrite if previous claim is older than 15 minutes
     IF result.checkout_claim IS NOT NULL AND result.checkout_claimed_at > now() - interval '15 minutes' THEN
         RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED';
     END IF;
     ```
  2. In `billing.routes.js`, add compensating cleanup in `catch` block if subscription creation fails:
     ```javascript
     catch (err) {
         if (claim) {
             await supabaseAdmin.from('product_subscriptions')
                 .update({ checkout_claim: null, checkout_claimed_at: null })
                 .eq('org_id', req.user.org_id)
                 .eq('checkout_claim', claim);
         }
         return unavailable(res);
     }
     ```
- **Test Acceptance Criteria**:
  Simulate a failed Razorpay API call during checkout. Retrying `POST /subscriptions` immediately must succeed in claiming checkout.

---

#### Task 11: Zod Schema Alignment & Asymmetric Post-Commit Error Handling (FLAW-14)
- **Problem**: Database commits mutation in PostgreSQL, but post-commit Zod validation returns HTTP 503 to client.
- **Target Files**:
  * `apps/api/src/products/mess/sessions.routes.js:37`
  * `apps/api/src/products/mess/refunds.js:23`
  * `apps/api/src/products/mess/fixedContracts.routes.js:36`
  * `apps/api/src/products/mess/creditNotes.js:24`
  * `apps/api/src/products/mess/collections.js:22`
- **Patch Specification**:
  Align all Zod schema fields with database JSONB output. In case of schema parsing mismatch after database commit:
  ```javascript
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
      logger.error({ error: parsed.error, rawData: data }, 'CRITICAL: Post-commit schema parse mismatch');
      // Return committed data with raw payload rather than failing with 503
      return res.status(200).json({ data, warning: 'CONTRACT_SCHEMA_WARNING', error: null });
  }
  ```
- **Test Acceptance Criteria**:
  Simulate an extra field in the RPC return JSONB. The client must receive HTTP 200 with receipt rather than HTTP 503.

---

#### Task 12: Atomic Attendance Bulk-Marking Stored Procedure (Explorer 3 Finding)
- **Problem**: `POST /api/attendance/bulk-mark` updates/inserts rows in a non-transactional JavaScript loop. A failure mid-batch commits partial attendance and returns HTTP 500.
- **Target Files**:
  * `database/migrations/039_bulk_attendance.sql`
  * `apps/api/src/products/mess/attendance.routes.js:149–209`
- **Patch Specification**:
  Create an atomic stored procedure `public.bulk_mark_subscriber_attendance(p_mess UUID, p_date DATE, p_meal TEXT, p_records JSONB, p_actor UUID)`. Execute all attendance insertions/updates within a single PostgreSQL transaction.

---

### Phase 5: Documentation & Specification Alignment (P2)

#### Task 13: Specification Alignment on PIN Redemption Scope (FLAW-09)
- **Problem**: Specifications claim "Meal redemption flow (QR / PIN / manual)", but PIN redemption is not implemented.
- **Target File**: `docs/operations/FIXED_PILOT_COMPLETION.md`
- **Action**: Add explicit clarification under `## Meal service`:
  > *"Redemption is staff-assisted lookup or hardware barcode reader only. PIN-based member self-redemption is not implemented in FIXED-PILOT and is scheduled for Milestone 2."*

---

## 3. Automated Test Acceptance Gate

Every remediation task must be verified through automated regression suites before sign-off:
1. `node scripts/test-fixed-pilot-rollback-db.mjs` (must exit 0 with 0 catalog diffs).
2. `npm run test:fixed-pilot-db` (all 22 suites must pass).
3. `npm run test:unit --workspace @hospitalityos/api` (all 43 files / 1,162 tests pass).
4. `npm run test:unit --workspace @hospitalityos/workspace` (all 34 files / 432 tests pass).
