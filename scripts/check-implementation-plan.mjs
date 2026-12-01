/** Read-only SRS coverage, dependency and execution-evidence checks. Codex, 2026-10-08. */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const file = 'docs/implementation/traceability.json';
const register = JSON.parse(readFileSync(file, 'utf8'));
const srs = readFileSync(path.resolve(path.dirname(file), register.authority), 'utf8');
const requirements = new Set([...srs.matchAll(/^\| ([A-Z]+-\d{2}) \| (F0|M1|D1|S1|M2|X) \|/gm)].map(match => match[1]));
const defined = new Set([...srs.matchAll(/^\| ([A-Z]+-\d{2}) \|/gm)].map(match => match[1]));
const statuses = new Set(['needs-verification', 'ready', 'in-progress', 'implemented-unverified', 'accepted', 'blocked', 'deferred']);
const failures = [], assignments = new Map(), tasks = new Map();

/** Accept evidence references to existing authored/source files; do not certify their content. */
function checkEvidence(reference, label) {
    if (typeof reference !== 'string' || !existsSync(path.resolve(path.dirname(file), reference.split('#')[0]))) failures.push(`${label}: missing evidence ${reference}`);
}
for (const task of register.tasks) {
    if (tasks.has(task.id)) failures.push(`Duplicate task ${task.id}`);
    tasks.set(task.id, task);
    if (!statuses.has(task.status)) failures.push(`Invalid status for ${task.id}`);
    for (const id of task.requirements) assignments.set(id, [...(assignments.get(id) ?? []), task.id]);
    for (const id of [...task.acceptance_scenarios, ...task.decision_gates]) if (!defined.has(id)) failures.push(`Unknown ${id} in ${task.id}`);
    for (const evidence of task.evidence) checkEvidence(evidence, task.id);
    if (task.status === 'accepted' && !task.evidence.length) failures.push(`${task.id}: acceptance has no evidence`);
    for (const slice of task.implementation_slices ?? []) {
        if (!statuses.has(slice.status)) failures.push(`${task.id}/${slice.id}: invalid slice status`);
        for (const evidence of slice.evidence) checkEvidence(evidence, `${task.id}/${slice.id}`);
        if (slice.status === 'accepted' && !slice.evidence.length) failures.push(`${task.id}/${slice.id}: acceptance has no evidence`);
    }
}
for (const id of requirements) if (assignments.get(id)?.length !== 1) failures.push(`${id}: expected one task, found ${(assignments.get(id) ?? []).join(', ')}`);
for (const id of assignments.keys()) if (!requirements.has(id)) failures.push(`Unknown requirement assignment ${id}`);

/** Detect dependency cycles without executing a task or changing any status. */
function visit(id, stack = [], visited = new Set()) {
    if (stack.includes(id)) { failures.push(`Dependency cycle: ${[...stack, id].join(' -> ')}`); return; }
    if (visited.has(id)) return;
    const task = tasks.get(id);
    if (!task) { failures.push(`Missing dependency ${id}`); return; }
    for (const dependency of task.depends_on) visit(dependency, [...stack, id], visited);
    visited.add(id);
}
for (const id of tasks.keys()) visit(id);
if (requirements.size !== 123 || tasks.size !== 35) failures.push('Expected current baseline of 123 requirements and 35 tasks; revise the validator deliberately if the SRS changes');
if (register.production_certified !== false && !register.release_signoffs?.length) failures.push('Production certification requires explicit scoped release signoff evidence');
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log(`Implementation register passed: ${requirements.size} requirements, ${tasks.size} tasks; coverage, references and dependency DAG valid. No acceptance is granted by this check.`);
