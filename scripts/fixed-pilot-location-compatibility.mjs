/** Local harness assertions for the narrowly scoped migration 042. Codex, 2026-10-26. */
export function checkLocationCompatibility(sql, source) {
    const metadata = `SELECT p.oid,p.proowner,p.proacl FROM pg_proc p
      WHERE p.oid='public.protect_location_lifecycle()'::regprocedure;`;
    const otherFunctions = `SELECT p.oid,pg_get_functiondef(p.oid),p.proowner,p.proacl
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.prokind='f' AND p.proname<>'protect_location_lifecycle' ORDER BY p.oid;`;
    const before = sql(metadata), unrelated = sql(otherFunctions);
    const migration = source('../database/migrations/042_fixed_pilot_location_compatibility.sql');
    sql(migration);
    sql(migration); // A retry must preserve the same owner, ACL and behavior.
    if (before !== sql(metadata)) throw new Error('Migration 042 changed trigger identity, owner or permissions');
    if (unrelated !== sql(otherFunctions)) throw new Error('Migration 042 changed an unrelated function');
    sql(source('../apps/api/src/tests/locationCompatibility.rollback.sql'));
    console.log('PASS: migration 042 preserves function ownership/ACLs and unrelated functions; retry, pause/resume and archive guards pass.');
}
