/** Check publishable paths and recognizable credentials without printing values. Codex, 2026-10-14. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const privatePaths = /(?:^|\/)(?:node_modules|dist|dist-ssr|\.next|\.vercel|\.npm|uploads|coverage|test-results|playwright-report)(?:\/|$)|(?:^|\/)tests\/report\/|^docs\/generated\/|\.tsbuildinfo$|razorpay[^/]*keys[^/]*\.csv$/i;
const privateExports = new Set(['apps/workspace/messes.csv', 'apps/workspace/recovered_app_tsx.jsonl', 'apps/workspace/provision-pranit.js']);
const secretPatterns = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['provider secret', /\b(?:nvapi-[A-Za-z0-9_-]{20,}|sb_secret_[\w-]{20,}|sk_(?:live|test)_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|glpat-[A-Za-z0-9_-]{20,})\b/],
  ['credentialed database URL', /postgres(?:ql)?:\/\/[^\s:'"/]+:[^\s@'"${}]+@/],
];

/** Return path problems; environment templates and the public API base are intentional inputs. */
export function pathProblems(file) {
  const basename = path.posix.basename(file);
  const environmentFile = basename === '.env' || basename.startsWith('.env.');
  const allowedEnvironment = basename === '.env.example' || file === '.env.browser.hosted.example' || file === 'apps/workspace/.env.production';
  if (privatePaths.test(file) || privateExports.has(file)) return ['private data or generated artifact'];
  return environmentFile && !allowedEnvironment ? ['private environment file'] : [];
}

/** Detect literal JWT credentials, including Supabase anon keys that belong in host configuration. */
function hasJwtCredential(body) {
  return [...body.matchAll(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}\b/g)].some(match => {
    try {
      const header = JSON.parse(Buffer.from(match[0].split('.')[0], 'base64url').toString());
      return typeof header.alg === 'string';
    } catch { return false; }
  });
}

/** Return credential categories only; callers must never print matching text. */
export function contentProblems(file, body) {
  const problems = secretPatterns.filter(([, pattern]) => pattern.test(body)).map(([label]) => label);
  if (hasJwtCredential(body)) problems.push('literal JWT credential');
  if (file === '.env.browser.hosted.example' && /^[ \t]*E2E_(?:EMAIL|PASSWORD)[ \t]*=[ \t]*\S/m.test(body)) {
    problems.push('hosted template contains account credentials');
  }
  if (file === 'apps/workspace/.env.production') {
    const entries = body.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    if (entries.some(line => line !== 'VITE_API_URL=/api')) problems.push('unexpected committed environment value');
  }
  return problems;
}

/** List tracked and nonignored new files; deleted paths are omitted without altering the Git index. */
function candidateFiles() {
  const result = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { maxBuffer: 16 * 1024 * 1024 });
  return [...new Set(result.toString().split('\0').filter(Boolean))].filter(isPresent);
}

/** Keep dangling symlinks visible to the publication guard; omit only deleted paths. */
function isPresent(file) {
  try { fs.lstatSync(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

/** Inspect candidate files in place, reporting locations/categories but no credentials. */
function inspectFile(file) {
  const problems = pathProblems(file);
  if (fs.lstatSync(file).isSymbolicLink()) return [...problems, 'symbolic link requires explicit publication review'];
  if (!fs.statSync(file).isFile()) return problems;
  const bytes = fs.readFileSync(file);
  if (!bytes.includes(0)) problems.push(...contentProblems(file, bytes.toString('utf8')));
  return problems;
}

/** Fail publication checks on known credential/artifact categories; this is not a full history audit. */
function main() {
  const files = candidateFiles();
  const findings = files.flatMap(file => inspectFile(file).map(problem => `${JSON.stringify(file)}: ${problem}`));
  if (findings.length) {
    console.error(findings.join('\n'));
    process.exitCode = 1;
  } else console.log(`Repository check passed: ${files.length} candidate files; no recognized credentials or excluded artifacts.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
