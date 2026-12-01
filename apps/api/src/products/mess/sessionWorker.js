/** Bounded replay-safe preparation cutoff sweep. Codex, 2026-10-16. */
import db from '../../platform/data/supabase.js';
import {logger} from '../../platform/observability/logger.js';
/** Missing schema or failed freeze is observable; never publish an invented count. */
export async function freezeDueMealSessions() {
    try {
        const {error}=await db.rpc('freeze_due_fixed_meal_sessions');
        if(error)throw error;
        return true;
    } catch {
        logger.error({event:'MEAL_CUTOFF_SWEEP_FAILED'},'Preparation cutoff replay failed');
        return false;
    }
}
/** Persistent hosting uses a timer; serverless hosting invokes the authenticated replay endpoint. */
export function startMealSessionWorker() {
    void freezeDueMealSessions();
    const timer=setInterval(()=>void freezeDueMealSessions(),15000);
    timer.unref();return ()=>clearInterval(timer);
}
