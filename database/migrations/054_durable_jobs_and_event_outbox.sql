-- Migration 054: API Contracts, Durable Jobs, and Event Outbox
-- Requirements: OPS-11, INT-01, INT-02, INT-03, NFR-04, F0-07.
-- Author: HospitalityOS Team
-- Date: 2026-11-24

-- 1. Transactional Event Outbox (OPS-11 / INT-01 / NFR-04)
CREATE TABLE IF NOT EXISTS public.event_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    location_id UUID REFERENCES public.messes(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    aggregate_type TEXT NOT NULL,
    aggregate_id TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key TEXT,
    correlation_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    lease_token UUID,
    lease_until TIMESTAMPTZ,
    last_error TEXT,
    reconciliation_ref TEXT,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    dispatched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT event_outbox_status_check CHECK (status IN ('pending', 'leased', 'dispatched', 'failed', 'dead_letter')),
    CONSTRAINT event_outbox_attempts_check CHECK (attempts >= 0),
    CONSTRAINT event_outbox_max_attempts_check CHECK (max_attempts >= 1)
);

CREATE INDEX IF NOT EXISTS event_outbox_queue_idx ON public.event_outbox (status, next_attempt_at) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS event_outbox_org_event_idx ON public.event_outbox (org_id, event_type);
CREATE INDEX IF NOT EXISTS event_outbox_correlation_idx ON public.event_outbox (correlation_id);
CREATE UNIQUE INDEX IF NOT EXISTS event_outbox_idempotency_idx ON public.event_outbox (org_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 2. Durable Scheduled Jobs (INT-03 / ACC-31)
CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_name TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'idle',
    lease_token UUID,
    lease_until TIMESTAMPTZ,
    worker_id TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    interval_seconds INTEGER NOT NULL DEFAULT 60,
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_run_at TIMESTAMPTZ,
    last_success_at TIMESTAMPTZ,
    last_error TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT scheduled_jobs_status_check CHECK (status IN ('idle', 'leased', 'failed', 'dead_letter')),
    CONSTRAINT scheduled_jobs_attempts_check CHECK (attempts >= 0),
    CONSTRAINT scheduled_jobs_interval_check CHECK (interval_seconds >= 1)
);

INSERT INTO public.scheduled_jobs (job_name, interval_seconds, metadata)
VALUES
    ('meal_cutoff_sweep', 15, '{"description": "Automated meal session preparation freeze"}'::jsonb),
    ('subscription_expiry_sweep', 60, '{"description": "SaaS subscription grace & expiry closeout"}'::jsonb),
    ('payment_reconciliation_sweep', 300, '{"description": "Discrepancy and overdue settlement scan"}'::jsonb),
    ('event_outbox_sweep', 10, '{"description": "Decoupled transactional event dispatch"}'::jsonb)
ON CONFLICT (job_name) DO NOTHING;

-- 3. API Idempotency Keys (INT-01 / INT-02)
CREATE TABLE IF NOT EXISTS public.api_idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID,
    idempotency_key TEXT NOT NULL,
    request_path TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    response_status INTEGER,
    response_body JSONB,
    status TEXT NOT NULL DEFAULT 'in_flight',
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
    CONSTRAINT api_idempotency_keys_status_check CHECK (status IN ('in_flight', 'completed', 'failed')),
    CONSTRAINT api_idempotency_keys_org_key_unique UNIQUE (org_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS api_idempotency_expires_idx ON public.api_idempotency_keys (expires_at);

-- 4. Enable Row Level Security and Service Role Access
ALTER TABLE public.event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_idempotency_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_outbox, public.scheduled_jobs, public.api_idempotency_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_outbox, public.scheduled_jobs, public.api_idempotency_keys TO service_role;

-- 5. Outbox Publishing RPC (Race-Safe / Idempotent)
CREATE OR REPLACE FUNCTION public.publish_outbox_event(
    p_org_id UUID,
    p_location_id UUID,
    p_event_type TEXT,
    p_aggregate_type TEXT,
    p_aggregate_id TEXT,
    p_payload JSONB,
    p_idempotency_key TEXT,
    p_correlation_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_existing RECORD;
    v_new_id UUID;
BEGIN
    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT id, status INTO v_existing
        FROM public.event_outbox
        WHERE org_id = p_org_id AND idempotency_key = p_idempotency_key;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'id', v_existing.id,
                'status', v_existing.status,
                'duplicate', true
            );
        END IF;
    END IF;

    INSERT INTO public.event_outbox (
        org_id,
        location_id,
        event_type,
        aggregate_type,
        aggregate_id,
        payload,
        idempotency_key,
        correlation_id,
        status
    ) VALUES (
        p_org_id,
        p_location_id,
        p_event_type,
        p_aggregate_type,
        p_aggregate_id,
        COALESCE(p_payload, '{}'::jsonb),
        NULLIF(trim(p_idempotency_key), ''),
        COALESCE(p_correlation_id, gen_random_uuid()::TEXT),
        'pending'
    )
    RETURNING id INTO v_new_id;

    RETURN jsonb_build_object(
        'id', v_new_id,
        'status', 'pending',
        'duplicate', false
    );
END;
$$;

-- 6. Claim Outbox Events (SKIP LOCKED / Leased Batch)
CREATE OR REPLACE FUNCTION public.claim_event_outbox(
    p_batch_size INT DEFAULT 10,
    p_lease_seconds INT DEFAULT 30,
    p_worker_id TEXT DEFAULT 'worker-default'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_lease_token UUID := gen_random_uuid();
    v_claimed JSONB;
BEGIN
    WITH ready AS (
        SELECT id
        FROM public.event_outbox
        WHERE (status = 'pending' OR (status = 'failed' AND next_attempt_at <= clock_timestamp())
               OR (status = 'leased' AND lease_until <= clock_timestamp()))
        ORDER BY created_at ASC
        LIMIT COALESCE(p_batch_size, 10)
        FOR UPDATE SKIP LOCKED
    ),
    updated AS (
        UPDATE public.event_outbox o
        SET status = 'leased',
            lease_token = v_lease_token,
            lease_until = clock_timestamp() + (COALESCE(p_lease_seconds, 30) * interval '1 second'),
            attempts = o.attempts + 1,
            updated_at = clock_timestamp()
        FROM ready r
        WHERE o.id = r.id
        RETURNING jsonb_build_object(
            'id', o.id,
            'orgId', o.org_id,
            'locationId', o.location_id,
            'eventType', o.event_type,
            'aggregateType', o.aggregate_type,
            'aggregateId', o.aggregate_id,
            'payload', o.payload,
            'idempotencyKey', o.idempotency_key,
            'correlationId', o.correlation_id,
            'attempts', o.attempts,
            'maxAttempts', o.max_attempts,
            'leaseToken', o.lease_token,
            'leaseUntil', o.lease_until
        ) AS item
    )
    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_claimed FROM updated;

    RETURN v_claimed;
END;
$$;

-- 7. Complete Outbox Event (Atomic Verification & Reconciliation Ref)
CREATE OR REPLACE FUNCTION public.complete_event_outbox(
    p_id UUID,
    p_lease UUID,
    p_reconciliation_ref TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.event_outbox;
BEGIN
    SELECT * INTO v_row
    FROM public.event_outbox
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'OUTBOX_EVENT_NOT_FOUND';
    END IF;

    IF v_row.lease_token IS DISTINCT FROM p_lease OR v_row.lease_until <= clock_timestamp() OR v_row.status <> 'leased' THEN
        RAISE EXCEPTION 'INVALID_OR_EXPIRED_LEASE';
    END IF;

    UPDATE public.event_outbox
    SET status = 'dispatched',
        dispatched_at = clock_timestamp(),
        lease_token = NULL,
        lease_until = NULL,
        reconciliation_ref = p_reconciliation_ref,
        updated_at = clock_timestamp()
    WHERE id = p_id;

    RETURN jsonb_build_object(
        'id', p_id,
        'status', 'dispatched',
        'reconciliationRef', p_reconciliation_ref
    );
END;
$$;

-- 8. Fail Outbox Event (Backoff & Dead Letter Bounding)
CREATE OR REPLACE FUNCTION public.fail_event_outbox(
    p_id UUID,
    p_lease UUID,
    p_error TEXT,
    p_backoff_seconds INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.event_outbox;
    v_new_status TEXT;
BEGIN
    SELECT * INTO v_row
    FROM public.event_outbox
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'OUTBOX_EVENT_NOT_FOUND';
    END IF;

    IF v_row.lease_token IS DISTINCT FROM p_lease THEN
        RAISE EXCEPTION 'INVALID_OR_EXPIRED_LEASE';
    END IF;

    IF v_row.attempts >= v_row.max_attempts THEN
        v_new_status := 'dead_letter';
        UPDATE public.event_outbox
        SET status = 'dead_letter',
            lease_token = NULL,
            lease_until = NULL,
            last_error = p_error,
            updated_at = clock_timestamp()
        WHERE id = p_id;
    ELSE
        v_new_status := 'failed';
        UPDATE public.event_outbox
        SET status = 'failed',
            lease_token = NULL,
            lease_until = NULL,
            last_error = p_error,
            next_attempt_at = clock_timestamp() + (COALESCE(p_backoff_seconds, 30) * interval '1 second'),
            updated_at = clock_timestamp()
        WHERE id = p_id;
    END IF;

    RETURN jsonb_build_object(
        'id', p_id,
        'status', v_new_status,
        'attempts', v_row.attempts,
        'maxAttempts', v_row.max_attempts
    );
END;
$$;

-- 9. Operator Retry of Dead-Letter Outbox Event (Super Admin / Platform Owner)
CREATE OR REPLACE FUNCTION public.operator_retry_dead_letter_event(
    p_id UUID,
    p_operator_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.event_outbox;
BEGIN
    SELECT * INTO v_row
    FROM public.event_outbox
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'OUTBOX_EVENT_NOT_FOUND';
    END IF;

    IF v_row.status <> 'dead_letter' THEN
        RAISE EXCEPTION 'EVENT_NOT_DEAD_LETTERED';
    END IF;

    UPDATE public.event_outbox
    SET status = 'pending',
        attempts = 0,
        last_error = NULL,
        next_attempt_at = clock_timestamp(),
        lease_token = NULL,
        lease_until = NULL,
        updated_at = clock_timestamp()
    WHERE id = p_id;

    RETURN jsonb_build_object(
        'id', p_id,
        'status', 'pending',
        'operatorId', p_operator_id
    );
END;
$$;

-- 10. Acquire Scheduled Job Lease
CREATE OR REPLACE FUNCTION public.acquire_job_lease(
    p_job_name TEXT,
    p_lease_seconds INT DEFAULT 60,
    p_worker_id TEXT DEFAULT 'worker-default'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_job public.scheduled_jobs;
    v_token UUID;
BEGIN
    SELECT * INTO v_job
    FROM public.scheduled_jobs
    WHERE job_name = p_job_name
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    IF v_job.status = 'leased' AND v_job.lease_until > clock_timestamp() THEN
        RETURN jsonb_build_object(
            'acquired', false,
            'jobName', p_job_name,
            'reason', 'ALREADY_LEASED'
        );
    END IF;

    IF v_job.status = 'failed' AND v_job.next_run_at > clock_timestamp() THEN
        RETURN jsonb_build_object(
            'acquired', false,
            'jobName', p_job_name,
            'reason', 'BACKOFF_ACTIVE'
        );
    END IF;

    IF v_job.status = 'dead_letter' THEN
        RETURN jsonb_build_object(
            'acquired', false,
            'jobName', p_job_name,
            'reason', 'DEAD_LETTERED'
        );
    END IF;

    v_token := gen_random_uuid();

    UPDATE public.scheduled_jobs
    SET status = 'leased',
        lease_token = v_token,
        lease_until = clock_timestamp() + (COALESCE(p_lease_seconds, 60) * interval '1 second'),
        worker_id = p_worker_id,
        attempts = attempts + 1,
        updated_at = clock_timestamp()
    WHERE job_name = p_job_name;

    RETURN jsonb_build_object(
        'acquired', true,
        'leaseToken', v_token,
        'jobName', p_job_name,
        'attempts', v_job.attempts + 1
    );
END;
$$;

-- 11. Release Scheduled Job Lease
CREATE OR REPLACE FUNCTION public.release_job_lease(
    p_job_name TEXT,
    p_lease UUID,
    p_success BOOLEAN,
    p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_job public.scheduled_jobs;
BEGIN
    SELECT * INTO v_job
    FROM public.scheduled_jobs
    WHERE job_name = p_job_name
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    IF v_job.lease_token IS DISTINCT FROM p_lease THEN
        RAISE EXCEPTION 'INVALID_JOB_LEASE';
    END IF;

    IF p_success THEN
        UPDATE public.scheduled_jobs
        SET status = 'idle',
            lease_token = NULL,
            lease_until = NULL,
            attempts = 0,
            last_error = NULL,
            last_success_at = clock_timestamp(),
            last_run_at = clock_timestamp(),
            next_run_at = clock_timestamp() + (interval_seconds * interval '1 second'),
            updated_at = clock_timestamp()
        WHERE job_name = p_job_name;

        RETURN jsonb_build_object('jobName', p_job_name, 'status', 'idle');
    ELSE
        IF v_job.attempts >= v_job.max_attempts THEN
            UPDATE public.scheduled_jobs
            SET status = 'dead_letter',
                lease_token = NULL,
                lease_until = NULL,
                last_error = p_error,
                last_run_at = clock_timestamp(),
                updated_at = clock_timestamp()
            WHERE job_name = p_job_name;

            RETURN jsonb_build_object('jobName', p_job_name, 'status', 'dead_letter');
        ELSE
            UPDATE public.scheduled_jobs
            SET status = 'failed',
                lease_token = NULL,
                lease_until = NULL,
                last_error = p_error,
                last_run_at = clock_timestamp(),
                next_run_at = clock_timestamp() + interval '30 seconds',
                updated_at = clock_timestamp()
            WHERE job_name = p_job_name;

            RETURN jsonb_build_object('jobName', p_job_name, 'status', 'failed');
        END IF;
    END IF;
END;
$$;

-- 12. Operator Retry Scheduled Job
CREATE OR REPLACE FUNCTION public.operator_retry_scheduled_job(
    p_job_name TEXT,
    p_operator_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE public.scheduled_jobs
    SET status = 'idle',
        attempts = 0,
        last_error = NULL,
        next_run_at = clock_timestamp(),
        lease_token = NULL,
        lease_until = NULL,
        updated_at = clock_timestamp()
    WHERE job_name = p_job_name;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    RETURN jsonb_build_object(
        'jobName', p_job_name,
        'status', 'idle',
        'operatorId', p_operator_id
    );
END;
$$;

-- 13. Idempotency Check or Record
CREATE OR REPLACE FUNCTION public.check_or_record_idempotency(
    p_org_id UUID,
    p_user_id UUID,
    p_key TEXT,
    p_path TEXT,
    p_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rec public.api_idempotency_keys;
BEGIN
    SELECT * INTO v_rec
    FROM public.api_idempotency_keys
    WHERE org_id = p_org_id AND idempotency_key = p_key
    FOR UPDATE;

    IF FOUND THEN
        IF v_rec.request_hash <> p_hash THEN
            RAISE EXCEPTION 'IDEMPOTENCY_PAYLOAD_MISMATCH';
        END IF;

        IF v_rec.status = 'completed' THEN
            RETURN jsonb_build_object(
                'state', 'completed',
                'statusCode', v_rec.response_status,
                'body', v_rec.response_body
            );
        ELSIF v_rec.status = 'in_flight' THEN
            RETURN jsonb_build_object(
                'state', 'in_flight'
            );
        ELSE
            RETURN jsonb_build_object(
                'state', 'failed',
                'statusCode', v_rec.response_status,
                'body', v_rec.response_body
            );
        END IF;
    END IF;

    INSERT INTO public.api_idempotency_keys (
        org_id,
        user_id,
        idempotency_key,
        request_path,
        request_hash,
        status
    ) VALUES (
        p_org_id,
        p_user_id,
        p_key,
        p_path,
        p_hash,
        'in_flight'
    );

    RETURN jsonb_build_object('state', 'new');
END;
$$;

-- 14. Complete Idempotency
CREATE OR REPLACE FUNCTION public.complete_idempotency(
    p_org_id UUID,
    p_key TEXT,
    p_status INT,
    p_body JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE public.api_idempotency_keys
    SET status = CASE WHEN p_status >= 200 AND p_status < 400 THEN 'completed' ELSE 'failed' END,
        response_status = p_status,
        response_body = p_body
    WHERE org_id = p_org_id AND idempotency_key = p_key;

    RETURN jsonb_build_object('completed', true);
END;
$$;

-- Grant execution to service_role
GRANT EXECUTE ON FUNCTION public.publish_outbox_event(UUID, UUID, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_event_outbox(INT, INT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_event_outbox(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_event_outbox(UUID, UUID, TEXT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.operator_retry_dead_letter_event(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.acquire_job_lease(TEXT, INT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_job_lease(TEXT, UUID, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.operator_retry_scheduled_job(TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_or_record_idempotency(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_idempotency(UUID, TEXT, INT, JSONB) TO service_role;
