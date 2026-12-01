/** Exact-artifact migration 033 rehearsal, guarded installation, and verification. Codex, 2026-10-13. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { billingOrderRolloutArtifact, billingOrderCatalogQuery, validateBillingOrderCatalog } from './billingOrderRollout.mjs';

const databaseRoot = new URL('../../../database/', import.meta.url);
const digest = value => createHash('sha256').update(value).digest('hex');
const psqlArgs = ['--quiet', '--tuples-only', '--no-align'];
const transactionSettings = "SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s'; SET LOCAL search_path=pg_catalog;";
const readOnly = `BEGIN READ ONLY; ${transactionSettings}\n${billingOrderCatalogQuery}\nCOMMIT;`;

/** Load only the reviewed migration; reject drift from either its SHA or the three combined proposals. */
export function billingOrderInstallationArtifact(read = readFileSync) {
    const manifest = JSON.parse(read(new URL('billing-order-installation.json', databaseRoot), 'utf8'));
    if (manifest.version !== 1 || manifest.migration !== '033_billing_order_atomicity.sql') throw Error('Unexpected billing/order installation artifact');
    const rollout = billingOrderRolloutArtifact();
    const sql = read(new URL(`migrations/${manifest.migration}`, databaseRoot), 'utf8');
    const body = sql.replace(/^(?:\s*--[^\n]*\n)*\s*BEGIN;\n/, '').replace(/\nCOMMIT;\s*$/, '');
    if (digest(sql) !== manifest.sha256 || body !== rollout.sql || manifest.combined_sha256 !== rollout.manifest.combined_sha256
        || manifest.baseline_sha256 !== rollout.manifest.baseline_sha256) throw Error('Numbered migration fingerprint changed; review and rehearsal required');
    return { manifest, sql, body, rollout };
}

/** Encode validated catalog metadata as a dollar-quoted JSON literal; reject delimiter collisions. */
function catalogLiteral(catalog) {
    const value = JSON.stringify(catalog);
    const delimiter = `$catalog_${digest(value)}$`;
    if (value.includes(delimiter)) throw Error('Catalog literal delimiter collision');
    return `${delimiter}${value}${delimiter}::jsonb`;
}

/**
 * Assert the full catalog inside the write transaction, without creating helper objects.
 * Sort unordered object collections and publication/tag sets from deepest to shallowest.
 * Preserve scalar arrays that encode order, including composite key columns and function config.
 */
export function billingOrderCatalogAssertion(catalog, phase) {
    if (!['baseline', 'result'].includes(phase)) throw Error('Unsupported installation catalog assertion');
    const body = `DECLARE snapshots jsonb[]; slot integer; item record; sorted jsonb;
BEGIN
 snapshots := ARRAY[(${billingOrderCatalogQuery.trim().replace(/;$/, '')})::jsonb, ${catalogLiteral(catalog)}];
 FOR slot IN 1..2 LOOP
  FOR item IN
   WITH RECURSIVE nodes(path,value) AS (
    SELECT ARRAY[]::text[], snapshots[slot]
    UNION ALL
    SELECT nodes.path || child.key, child.value FROM nodes
    CROSS JOIN LATERAL (
     SELECT key,value FROM jsonb_each(CASE WHEN jsonb_typeof(nodes.value)='object' THEN nodes.value ELSE '{}'::jsonb END)
     UNION ALL
     SELECT (ordinality-1)::text,value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(nodes.value)='array' THEN nodes.value ELSE '[]'::jsonb END) WITH ORDINALITY
    ) child
   )
   SELECT path FROM nodes WHERE jsonb_typeof(value)='array'
    AND (jsonb_typeof(value->0)='object' OR path[cardinality(path)] IN ('publications','tags'))
   ORDER BY cardinality(path) DESC
  LOOP
   SELECT coalesce(jsonb_agg(value ORDER BY value),'[]'::jsonb) INTO sorted FROM jsonb_array_elements(snapshots[slot] #> item.path);
   snapshots[slot] := jsonb_set(snapshots[slot],item.path,sorted);
  END LOOP;
 END LOOP;
 IF snapshots[1] IS DISTINCT FROM snapshots[2] THEN
  RAISE EXCEPTION 'BILLING_ORDER_${phase.toUpperCase()}_CATALOG_CHANGED';
 END IF;
END;`;
    const delimiter = `$installation_${digest(body)}$`;
    if (body.includes(delimiter)) throw Error('Installation block delimiter collision');
    return `DO ${delimiter}\n${body}\n${delimiter};`;
}

/** Read and validate metadata only; never return raw catalog bodies in an operator summary. */
function inspect(run, artifact, phase) {
    const catalog = JSON.parse(run(psqlArgs, readOnly).trim());
    return { catalog, summary: validateBillingOrderCatalog(catalog, artifact.rollout, phase) };
}

/** Rehearse the numbered body with an in-transaction baseline assertion and prove its rollback. */
function rehearsal(run, artifact) {
    const before = inspect(run, artifact, 'preflight');
    const sql = `BEGIN; ${transactionSettings}\n${billingOrderCatalogAssertion(before.catalog, 'baseline')}\n${artifact.body}\n${billingOrderCatalogQuery}\nROLLBACK;`;
    const catalog = JSON.parse(run(psqlArgs, sql).trim());
    const summary = validateBillingOrderCatalog(catalog, artifact.rollout, 'rehearsal');
    inspect(run, artifact, 'preflight');
    return { before: before.catalog, catalog, summary };
}

/**
 * The caller enforces project identity, verified TLS, ON_ERROR_STOP, and explicit operation flags.
 * Install additionally requires the exact approved numbered SHA and repeats validated catalog
 * assertions before DDL and before COMMIT. A failed assertion aborts the entire transaction.
 */
export function runBillingOrderInstallation(mode, run, expectedSha256) {
    if (!['rehearse', 'install', 'verify'].includes(mode)) throw Error('Unsupported numbered billing/order operation');
    const artifact = billingOrderInstallationArtifact();
    if (mode === 'install' && expectedSha256 !== artifact.manifest.sha256) throw Error('Installation requires the exact approved migration SHA');
    const identity = { migration: '033', sha256: artifact.manifest.sha256 };
    if (mode === 'verify') return { ...inspect(run, artifact, 'rehearsal').summary, ...identity, receiptTable: 'installed', installed: true };
    const rehearsed = rehearsal(run, artifact);
    const ending = mode === 'install' ? 'COMMIT' : 'ROLLBACK';
    const sql = `BEGIN; ${transactionSettings}\n${billingOrderCatalogAssertion(rehearsed.before, 'baseline')}\n${artifact.body}\n${billingOrderCatalogAssertion(rehearsed.catalog, 'result')}\n${ending};`;
    run(psqlArgs, sql);
    if (mode === 'rehearse') {
        inspect(run, artifact, 'preflight');
        return { ...rehearsed.summary, ...identity, rehearsal: 'rolled-back', rollbackVerified: true, catalogAssertionsRehearsed: true };
    }
    return { ...inspect(run, artifact, 'rehearsal').summary, ...identity, receiptTable: 'installed', installed: true, catalogValidatedBeforeCommit: true };
}
