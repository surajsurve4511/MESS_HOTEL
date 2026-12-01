/**
 * Transactional Event Outbox Worker Engine (OPS-11 / INT-01 / INT-03 / NFR-04).
 * Decouples external side effects from database transactions.
 * Guarantees that notification or dispatch failures do not roll back or recreate committed sales.
 */
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';

let isDraining = false;

/**
 * Publishes an event to the transactional outbox inside the caller's context.
 * Idempotent: repeated calls with the same (orgId, idempotencyKey) return the existing outbox entry.
 */
export async function publishOutbox({
    orgId,
    locationId = null,
    eventType,
    aggregateType,
    aggregateId,
    payload = {},
    idempotencyKey = null,
    correlationId = null
}) {
    const { data, error } = await supabaseAdmin.rpc('publish_outbox_event', {
        p_org_id: orgId,
        p_location_id: locationId,
        p_event_type: eventType,
        p_aggregate_type: aggregateType,
        p_aggregate_id: aggregateId,
        p_payload: payload,
        p_idempotency_key: idempotencyKey,
        p_correlation_id: correlationId
    });

    if (error) throw error;
    return data;
}

/**
 * Claims and dispatches a batch of ready outbox events.
 * Handlers are registered per eventType.
 * A failing handler backs off and dead-letters after max attempts without affecting the underlying business record.
 */
export async function drainEventOutbox(handlers = {}, options = {}) {
    if (isDraining) return true;
    isDraining = true;

    const batchSize = options.batchSize || 10;
    const leaseSeconds = options.leaseSeconds || 30;
    const workerId = options.workerId || `worker-${process.pid}`;

    try {
        const { data: events, error } = await supabaseAdmin.rpc('claim_event_outbox', {
            p_batch_size: batchSize,
            p_lease_seconds: leaseSeconds,
            p_worker_id: workerId
        });

        if (error) throw error;
        if (!Array.isArray(events) || events.length === 0) {
            return true;
        }

        let allSuccessful = true;

        for (const event of events) {
            const handler = handlers[event.eventType] || handlers['*'];

            if (!handler) {
                logger.warn({ eventId: event.id, eventType: event.eventType }, 'No outbox handler registered; completing as no-op');
                await supabaseAdmin.rpc('complete_event_outbox', {
                    p_id: event.id,
                    p_lease: event.leaseToken,
                    p_reconciliation_ref: 'NO_OP'
                });
                continue;
            }

            try {
                // Execute handler decoupled from database transaction
                const result = await handler(event);
                const reconciliationRef = result?.reconciliationRef || result?.ref || 'COMPLETED';

                const { error: completeErr } = await supabaseAdmin.rpc('complete_event_outbox', {
                    p_id: event.id,
                    p_lease: event.leaseToken,
                    p_reconciliation_ref: String(reconciliationRef)
                });

                if (completeErr) throw completeErr;
            } catch (err) {
                allSuccessful = false;
                const errMessage = err?.message || String(err);
                const backoffSeconds = Math.min(300, 15 * Math.pow(2, (event.attempts || 1) - 1));

                logger.error({
                    event: 'OUTBOX_DISPATCH_FAILED',
                    eventId: event.id,
                    eventType: event.eventType,
                    attempt: event.attempts,
                    error: errMessage
                }, 'Outbox dispatch failed; backoff or dead letter scheduled');

                await supabaseAdmin.rpc('fail_event_outbox', {
                    p_id: event.id,
                    p_lease: event.leaseToken,
                    p_error: errMessage.slice(0, 500),
                    p_backoff_seconds: backoffSeconds
                }).catch(failErr => {
                    logger.error({ event: 'OUTBOX_FAIL_RECORD_ERROR', error: failErr }, 'Could not record outbox failure');
                });
            }
        }

        return allSuccessful;
    } catch (err) {
        logger.error({ event: 'OUTBOX_DRAIN_ERROR', error: err?.message }, 'Failed to drain outbox queue');
        return false;
    } finally {
        isDraining = false;
    }
}

/**
 * Starts periodic background outbox draining worker.
 */
export function startOutboxWorker(handlers = {}, intervalMs = 10000) {
    void drainEventOutbox(handlers);
    const timer = setInterval(() => void drainEventOutbox(handlers), intervalMs);
    timer.unref();
    return () => clearInterval(timer);
}
