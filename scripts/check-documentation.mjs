/** Read-only active documentation and requirement-reference checks; Codex, 2026-10-02. */
import fs from 'node:fs';
import path from 'node:path';
import { closureCountKeys } from '../packages/contracts/src/locations.js';
const failures = [];

/** Enumerate maintained Markdown, excluding historical/generated artifacts. */
function documents(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['archive', 'generated'].includes(entry.name) ? [] : documents(file);
    return file.endsWith('.md') ? [file] : [];
  });
}
const files = documents('docs');
for (const file of files) {
  const body = fs.readFileSync(file, 'utf8');
  for (const match of body.matchAll(/\]\(([^\s)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    if (!fs.existsSync(path.resolve(path.dirname(file), target))) failures.push(`${file}: broken link ${target}`);
  }
}
const srs = fs.readFileSync('docs/requirements/HOSPITALITYOS_SRS.md', 'utf8');
const definitions = [...srs.matchAll(/^\| ([A-Z]+-\d{2}) \|/gm)].map(match => match[1]);
const known = new Set(definitions);
if (known.size !== definitions.length) failures.push('SRS requirement/acceptance/decision IDs are duplicated');
for (const reference of new Set([...srs.matchAll(/\b[A-Z]+-\d{2}\b/g)].map(match => match[0]))) {
  if (!known.has(reference)) failures.push(`Undefined SRS reference: ${reference}`);
}
const typedoc = JSON.parse(fs.readFileSync('typedoc.json', 'utf8'));
for (const file of [...typedoc.entryPoints, ...typedoc.projectDocuments, typedoc.readme, typedoc.tsconfig]) {
  if (!fs.existsSync(file)) failures.push(`Missing documentation input: ${file}`);
}
const api = JSON.parse(fs.readFileSync('docs/api/foundation.openapi.json', 'utf8'));
const checklist = api.components.schemas.ClosureChecklist;
const expectedCounters = [...closureCountKeys].sort();
for (const keys of [checklist.properties.counts.required, Object.keys(checklist.properties.counts.properties)]) {
  if (JSON.stringify([...keys].sort()) !== JSON.stringify(expectedCounters)) failures.push('OpenAPI checklist counters differ from the runtime contract');
}
if (api.openapi !== '3.0.3' || JSON.stringify(checklist.properties.canArchive.enum) !== '[false]') failures.push('OpenAPI checklist incorrectly describes archival permission');
/** Check local JSON references without loading or executing API entrypoints. */
function checkApiReferences(value, document) {
  if (!value || typeof value !== 'object') return;
  if (typeof value.$ref === 'string') {
    const target = value.$ref.slice(2).split('/').reduce((parent, key) => parent?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], document);
    if (!value.$ref.startsWith('#/') || !target) failures.push(`Invalid OpenAPI reference: ${value.$ref}`);
  }
  Object.values(value).forEach(child => checkApiReferences(child, document));
}
for (const name of fs.readdirSync('docs/api').filter(name => name.endsWith('.openapi.json'))) {
  const document = JSON.parse(fs.readFileSync(path.join('docs/api', name), 'utf8'));
  if (document.openapi !== '3.0.3') failures.push(`Unsupported OpenAPI version in ${name}`);
  checkApiReferences(document, document);
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log(`Documentation check passed: ${files.length} active documents and ${known.size} SRS IDs.`);
