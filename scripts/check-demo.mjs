/** Sequential, bounded-memory source checks. No app build, browser, database or provider calls. */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const steps = ['check:structure', 'docs:check', 'test:unit'].map(name => ({
  label: name, command: 'npm', args: ['run', name],
}));
for (const app of ['workspace', 'admin', 'website']) {
  const require = createRequire(new URL(`../apps/${app}/package.json`, import.meta.url));
  steps.push({ label: `${app} typecheck`, command: process.execPath,
    args: ['--max-old-space-size=512', require.resolve('typescript/bin/tsc'), '--noEmit', '--incremental', 'false',
      '-p', `apps/${app}/${app === 'website' ? 'tsconfig.json' : 'tsconfig.app.json'}`] });
}
for (const step of steps) {
  console.log(`\nChecking ${step.label}…`);
  const result = spawnSync(step.command, step.args, { cwd: root, stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=384' } });
  if (result.error || result.status !== 0) {
    console.error(`Stopped at ${step.label}. Demo checks did not pass.`);
    process.exit(result.status || 1);
  }
}
console.log('\nSource checks passed. Manual demo, production build, provider, security and restore acceptance remain separate release gates.');
