/**
 * Durable Scheduled Job Worker Engine (INT-03 / ACC-31).
 * Serializes scheduled task execution across distributed workers using atomic leases and bounding retries.
 */
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';

/**
 * Runs a single scheduled job iteration if eligible.
 * Returns true if executed or false if skipped (already leased or backoff active).
 */
export async function runScheduledJob(jobName, handler, options = {}) {
    const leaseSeconds = options.leaseSeconds || 60;
    const workerId = options.workerId || `worker-${process.pid}`;

    try {
        const { data: lease, error: leaseErr } = await supabaseAdmin.rpc('acquire_job_lease', {
            p_job_name: jobName,
            p_lease_seconds: leaseSeconds,
            p_worker_id: workerId
        });

        if (leaseErr) throw leaseErr;
        if (!lease?.acquired) {
            // Job is not due, currently running on another worker, or dead lettered
            return false;
        }

        const leaseToken = lease.leaseToken;

        try {
            await handler({ jobName, attempts: lease.attempts });

            const { error: releaseErr } = await supabaseAdmin.rpc('release_job_lease', {
                p_job_name: jobName,
                p_lease: leaseToken,
                p_success: true,
                p_error: null
            });

            if (releaseErr) throw releaseErr;
            return true;
        } catch (err) {
            const errMessage = err?.message || String(err);
            logger.error({
                event: 'SCHEDULED_JOB_FAILED',
                jobName,
                attempt: lease.attempts,
                error: errMessage
            }, 'Scheduled job execution failed');

            await supabaseAdmin.rpc('release_job_lease', {
                p_job_name: jobName,
                p_lease: leaseToken,
                p_success: false,
                p_error: errMessage.slice(0, 500)
            }).catch(relErr => {
                logger.error({ event: 'JOB_RELEASE_FAIL_ERROR', error: relErr }, 'Could not record job failure');
            });

            return false;
        }
    } catch (err) {
        logger.error({ event: 'JOB_LEASE_ERROR', jobName, error: err?.message }, 'Failed to acquire or process scheduled job lease');
        return false;
    }
}
