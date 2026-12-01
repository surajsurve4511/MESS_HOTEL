-- Migration 048: Safe data imports, opening balance cutover (DEC-13) and audited formula-neutralized exports (INT-06 / PLT-10 / ACC-08 / ACC-30).
-- Prepared by Antigravity, 2026-11-24.

BEGIN;

-- 1. Data import batches
CREATE TABLE public.data_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    mess_id UUID NOT NULL REFERENCES public.messes(id),
    actor_id UUID NOT NULL REFERENCES public.profiles(id),
    request_key UUID NOT NULL,
    batch_type TEXT NOT NULL CHECK (batch_type IN ('members', 'opening_balances')),
    status TEXT NOT NULL CHECK (status IN ('previewed', 'committed', 'failed')),
    cutover_date DATE,
    provenance TEXT NOT NULL,
    total_rows INT NOT NULL DEFAULT 0,
    valid_rows INT NOT NULL DEFAULT 0,
    invalid_rows INT NOT NULL DEFAULT 0,
    duplicate_rows INT NOT NULL DEFAULT 0,
    committed_rows INT NOT NULL DEFAULT 0,
    summary JSONB NOT NULL DEFAULT '{}'::JSONB,
    receipt JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    committed_at TIMESTAMPTZ,
    UNIQUE(org_id, request_key)
);

CREATE INDEX data_import_batches_mess_idx ON public.data_import_batches(mess_id);
CREATE INDEX data_import_batches_actor_idx ON public.data_import_batches(actor_id);

-- 2. Data import rows (staged rows during preview and commit)
CREATE TABLE public.data_import_rows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES public.data_import_batches(id) ON DELETE CASCADE,
    row_index INT NOT NULL,
    raw_data JSONB NOT NULL,
    normalized_data JSONB,
    validation_status TEXT NOT NULL CHECK (validation_status IN ('valid', 'invalid', 'duplicate', 'committed', 'rejected')),
    errors JSONB DEFAULT '[]'::JSONB,
    duplicate_of_id UUID,
    resolution TEXT CHECK (resolution IN ('skip', 'overwrite', 'create_new')),
    target_subscriber_id UUID REFERENCES public.subscribers(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE(batch_id, row_index)
);

CREATE INDEX data_import_rows_batch_idx ON public.data_import_rows(batch_id);

-- 3. Data export jobs
CREATE TABLE public.data_export_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    mess_id UUID NOT NULL REFERENCES public.messes(id),
    actor_id UUID NOT NULL REFERENCES public.profiles(id),
    export_type TEXT NOT NULL CHECK (export_type IN ('members', 'attendance', 'dues', 'audit')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'expired')),
    filter_params JSONB NOT NULL DEFAULT '{}'::JSONB,
    row_count INT NOT NULL DEFAULT 0,
    download_token UUID NOT NULL DEFAULT gen_random_uuid(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (clock_timestamp() + interval '1 hour'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX data_export_jobs_mess_idx ON public.data_export_jobs(mess_id);
CREATE INDEX data_export_jobs_token_idx ON public.data_export_jobs(download_token);

-- 4. Append-only data export audit log
CREATE TABLE public.data_export_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    export_job_id UUID NOT NULL REFERENCES public.data_export_jobs(id),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    mess_id UUID NOT NULL REFERENCES public.messes(id),
    actor_id UUID NOT NULL REFERENCES public.profiles(id),
    action TEXT NOT NULL CHECK (action IN ('requested', 'downloaded', 'denied', 'expired')),
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX data_export_audit_org_idx ON public.data_export_audit(org_id);
CREATE INDEX data_export_audit_mess_idx ON public.data_export_audit(mess_id);

-- 5. Immutability trigger for export audit
CREATE OR REPLACE FUNCTION public.reject_export_audit_mutation() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
    RAISE EXCEPTION 'DATA_EXPORT_AUDIT_IMMUTABLE';
END;
$$;

CREATE TRIGGER immutable_export_audit
BEFORE UPDATE OR DELETE ON public.data_export_audit
FOR EACH ROW EXECUTE FUNCTION public.reject_export_audit_mutation();

-- RLS setup
ALTER TABLE public.data_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_export_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.data_import_batches, public.data_import_rows, public.data_export_jobs, public.data_export_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_import_batches, public.data_import_rows, public.data_export_jobs TO service_role;
GRANT SELECT, INSERT ON public.data_export_audit TO service_role;

-- 6. RPC: Commit member import batch atomically (PLT-10 / DEC-13 / ACC-08)
CREATE OR REPLACE FUNCTION public.commit_member_import_batch(
    p_org UUID,
    p_actor UUID,
    p_mess UUID,
    p_batch UUID,
    p_key UUID,
    p_cutover_date DATE,
    p_resolutions JSONB DEFAULT '{}'::JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    v_batch public.data_import_batches;
    v_row RECORD;
    v_profile_id UUID;
    v_subscriber_id UUID;
    v_committed INT := 0;
    v_skipped INT := 0;
    v_resolution TEXT;
    v_name TEXT;
    v_phone TEXT;
    v_email TEXT;
    v_balance_paise INT;
    v_invoice_id UUID;
    v_receipt JSONB;
BEGIN
    -- Require active owner authority under DEC-13
    PERFORM 1 FROM public.organizations WHERE id = p_org AND owner_id = p_actor AND approval_status = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;

    -- Require active location
    PERFORM 1 FROM public.messes WHERE id = p_mess AND org_id = p_org AND is_active AND lifecycle_state = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_ACTIVE'; END IF;

    -- Validate input parameters
    IF p_key IS NULL OR p_cutover_date IS NULL THEN
        RAISE EXCEPTION 'COMMIT_INPUT_INVALID';
    END IF;

    -- Check idempotency: if this request_key was already committed for this org, return existing receipt
    SELECT * INTO v_batch FROM public.data_import_batches WHERE org_id = p_org AND request_key = p_key;
    IF FOUND THEN
        IF v_batch.id <> p_batch THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
        IF v_batch.status = 'committed' THEN
            RETURN v_batch.receipt || '{"replayed": true}'::JSONB;
        END IF;
    END IF;

    -- Lock the target batch
    SELECT * INTO v_batch FROM public.data_import_batches WHERE id = p_batch AND org_id = p_org AND mess_id = p_mess FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BATCH_NOT_FOUND'; END IF;
    IF v_batch.status = 'committed' THEN
        RETURN v_batch.receipt || '{"replayed": true}'::JSONB;
    END IF;
    IF v_batch.status <> 'previewed' THEN
        RAISE EXCEPTION 'BATCH_NOT_PREVIEWED';
    END IF;

    -- Process rows sequentially
    FOR v_row IN SELECT * FROM public.data_import_rows WHERE batch_id = p_batch ORDER BY row_index ASC FOR UPDATE LOOP
        IF v_row.validation_status = 'invalid' THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        IF v_row.validation_status = 'duplicate' THEN
            v_resolution := COALESCE(p_resolutions->>v_row.row_index::TEXT, 'skip');
            IF v_resolution = 'skip' THEN
                UPDATE public.data_import_rows SET validation_status = 'rejected', resolution = 'skip' WHERE id = v_row.id;
                v_skipped := v_skipped + 1;
                CONTINUE;
            END IF;
        END IF;

        -- Extract normalized fields
        v_name := btrim(v_row.normalized_data->>'name');
        v_phone := NULLIF(btrim(v_row.normalized_data->>'phone'), '');
        v_email := NULLIF(lower(btrim(v_row.normalized_data->>'email')), '');
        v_balance_paise := COALESCE((v_row.normalized_data->>'opening_balance_paise')::INT, 0);

        -- Find existing profile in this org or create new
        v_profile_id := NULL;
        IF v_phone IS NOT NULL THEN
            SELECT id INTO v_profile_id FROM public.profiles WHERE org_id = p_org AND phone = v_phone LIMIT 1;
        END IF;
        IF v_profile_id IS NULL AND v_email IS NOT NULL THEN
            SELECT id INTO v_profile_id FROM public.profiles WHERE org_id = p_org AND email = v_email LIMIT 1;
        END IF;

        IF v_profile_id IS NULL THEN
            v_profile_id := gen_random_uuid();
            INSERT INTO public.profiles(id, org_id, name, phone, email)
            VALUES (v_profile_id, p_org, v_name, v_phone, v_email);
        END IF;

        -- Create member in subscribers table (no customer message sent per PLT-10)
        v_subscriber_id := gen_random_uuid();
        INSERT INTO public.subscribers(id, mess_id, profile_id, status, billing_mode, balance_credits)
        VALUES (v_subscriber_id, p_mess, v_profile_id, 'active', 'fixed_period_v1', 0);

        -- If opening balance exists, record opening balance cutover invoice (DEC-13)
        IF v_balance_paise > 0 THEN
            v_invoice_id := gen_random_uuid();
            INSERT INTO public.invoices(id, mess_id, subscriber_id, amount_due, status)
            VALUES (v_invoice_id, p_mess, v_subscriber_id, v_balance_paise, 'unpaid');
        END IF;

        -- Mark row as committed
        UPDATE public.data_import_rows
        SET validation_status = 'committed', target_subscriber_id = v_subscriber_id, resolution = COALESCE(v_resolution, 'create_new')
        WHERE id = v_row.id;

        v_committed := v_committed + 1;
    END LOOP;

    -- Build receipt
    v_receipt := jsonb_build_object(
        'batchId', p_batch,
        'status', 'committed',
        'totalRows', v_batch.total_rows,
        'committedRows', v_committed,
        'skippedRows', v_skipped,
        'cutoverDate', p_cutover_date::TEXT,
        'replayed', false
    );

    -- Finalize batch
    UPDATE public.data_import_batches
    SET status = 'committed',
        cutover_date = p_cutover_date,
        committed_rows = v_committed,
        committed_at = clock_timestamp(),
        receipt = v_receipt
    WHERE id = p_batch;

    RETURN v_receipt;
END;
$$;

-- 7. RPC: Record export download (INT-06 / ACC-30)
CREATE OR REPLACE FUNCTION public.record_export_download(
    p_token UUID,
    p_ip TEXT,
    p_user_agent TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    v_job public.data_export_jobs;
BEGIN
    SELECT * INTO v_job FROM public.data_export_jobs WHERE download_token = p_token FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DOWNLOAD_TOKEN_INVALID';
    END IF;

    IF v_job.expires_at < clock_timestamp() THEN
        UPDATE public.data_export_jobs SET status = 'expired' WHERE id = v_job.id;
        INSERT INTO public.data_export_audit(export_job_id, org_id, mess_id, actor_id, action, ip_address, user_agent)
        VALUES (v_job.id, v_job.org_id, v_job.mess_id, v_job.actor_id, 'expired', p_ip, p_user_agent);
        RAISE EXCEPTION 'DOWNLOAD_TOKEN_EXPIRED';
    END IF;

    -- Record download in audit log
    INSERT INTO public.data_export_audit(export_job_id, org_id, mess_id, actor_id, action, ip_address, user_agent)
    VALUES (v_job.id, v_job.org_id, v_job.mess_id, v_job.actor_id, 'downloaded', p_ip, p_user_agent);

    UPDATE public.data_export_jobs SET status = 'completed' WHERE id = v_job.id;

    RETURN jsonb_build_object(
        'jobId', v_job.id,
        'exportType', v_job.export_type,
        'messId', v_job.mess_id,
        'orgId', v_job.org_id,
        'filterParams', v_job.filter_params
    );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_member_import_batch(UUID, UUID, UUID, UUID, UUID, DATE, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_member_import_batch(UUID, UUID, UUID, UUID, UUID, DATE, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.record_export_download(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_export_download(UUID, TEXT, TEXT) TO service_role;

COMMIT;
